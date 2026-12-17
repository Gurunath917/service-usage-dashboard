"""API checks using the real project dataset."""

import asyncio
import sys
from pathlib import Path

import httpx
import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))
import main  # noqa: E402
from data_processor import DataFileError  # noqa: E402

def request(method: str, path: str, **kwargs) -> httpx.Response:
    """Send a request directly to the ASGI app without opening a network port."""
    async def send() -> httpx.Response:
        transport = httpx.ASGITransport(app=main.app)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
            return await client.request(method, path, **kwargs)

    return asyncio.run(send())


def test_health_endpoint():
    response = request("GET", "/api/health")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"
    assert response.json()["records_available"] == 240


def test_services_and_regions_endpoints():
    service_response = request("GET", "/api/services")
    region_response = request("GET", "/api/regions")
    assert service_response.status_code == 200
    assert "payments-api" in service_response.json()["services"]
    assert "Payments-API" not in service_response.json()["services"]
    assert region_response.status_code == 200
    assert len(region_response.json()["regions"]) == 4


def test_summary_and_quality_endpoints():
    summary = request("GET", "/api/summary")
    quality = request("GET", "/api/data-quality")
    assert summary.status_code == 200
    assert summary.json()["total_requests"] == 44817354
    assert summary.json()["total_errors"] == 168255
    assert summary.json()["overall_error_rate"] == pytest.approx(168255 / 44817354 * 100)
    assert summary.json()["total_net_cost_usd"] == 16730.00
    assert summary.json()["cost_per_1000_requests_usd"] == pytest.approx(16730 / 44817354 * 1000)
    assert summary.json()["average_p95_latency_ms"] == 294.87
    assert summary.json()["data_quality_counts"]["duplicate_records"] == 1
    assert summary.json()["data_quality_counts"]["normalized_service_collisions"] == 1
    assert quality.status_code == 200
    assert quality.json()["duplicate_records"] == 1
    assert quality.json()["missing_p95_values"] == 2
    assert quality.json()["suspicious_negative_costs"] == 1
    assert quality.json()["suspicious_cost_records"][0]["cost_usd"] == -130.28
    assert len(quality.json()["missing_p95_records"]) == 2
    assert quality.json()["missing_date_coverage"]["missing_date_count"] == 0
    assert quality.json()["missing_date_coverage"]["start_date"] == "2026-10-01"
    assert quality.json()["missing_date_coverage"]["end_date"] == "2026-10-30"
    assert quality.json()["missing_date_coverage"]["by_service"]["web-gateway"]["missing_dates"] == ["2026-10-19"]
    assert quality.json()["normalized_service_collisions"]["count"] == 1
    collision = quality.json()["normalized_service_collisions"]["records"][0]
    assert collision["service"] == "payments-api"
    assert collision["date"] == "2026-10-19"
    assert set(collision["original_service_names"]) == {"Payments-API", "payments-api"}
    assert len(collision["records"]) == 2  # Neither non-identical source row is removed.


def test_usage_endpoint_and_filters():
    all_usage = request("GET", "/api/usage")
    assert all_usage.status_code == 200
    assert all_usage.json()["count"] == 240
    assert all_usage.json()["records"][0]["service"] == "auth-api"
    assert sum(row["p95_ms"] is None for row in all_usage.json()["records"]) == 2
    assert any(row["cost_usd"] == -130.28 for row in all_usage.json()["records"])

    filtered = request("GET", "/api/usage", params={
        "service": "Payments-API", "region": "ap-south-1",
        "start_date": "2026-10-12", "end_date": "2026-10-12",
    })
    assert filtered.status_code == 200
    assert filtered.json()["count"] == 1  # The duplicate source row is counted once.
    assert filtered.json()["records"][0]["service"] == "payments-api"

    collision_rows = request("GET", "/api/usage", params={
        "service": "payments-api", "region": "ap-south-1",
        "start_date": "2026-10-19", "end_date": "2026-10-19",
    }).json()["records"]
    assert len(collision_rows) == 2
    assert sum(row["requests"] for row in collision_rows) == 683433


def test_usage_rejects_invalid_filters():
    assert request("GET", "/api/usage", params={"service": "unknown"}).status_code == 400
    assert request("GET", "/api/usage", params={"start_date": "not-a-date"}).status_code == 400
    assert request("GET", "/api/usage", params={"start_date": "2026-10-20", "end_date": "2026-10-01"}).status_code == 400


def test_missing_data_is_handled_gracefully(monkeypatch):
    def missing_file():
        raise DataFileError("The service usage data file is missing.")

    monkeypatch.setattr(main, "load_usage_data", missing_file)
    health = request("GET", "/api/health")
    assert health.status_code == 200
    assert health.json()["status"] == "degraded"
    assert request("GET", "/api/data-quality").status_code == 503


def test_react_development_origin_is_allowed():
    response = request(
        "OPTIONS",
        "/api/health",
        headers={"Origin": "http://localhost:5173", "Access-Control-Request-Method": "GET"},
    )
    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == "http://localhost:5173"
