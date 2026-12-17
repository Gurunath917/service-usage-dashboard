"""Focused processor tests using small temporary datasets."""

import json

import pytest

from backend.data_processor import DataFileError, load_usage_data, summarize_usage


def record(**overrides):
    """Return one valid usage record, with selected values replaced."""
    result = {
        "date": "2026-10-01",
        "service": "auth-api",
        "region": "ap-south-1",
        "requests": 1000,
        "errors": 10,
        "p95_ms": 100,
        "cost_usd": 10.0,
    }
    result.update(overrides)
    return result


def save_records(tmp_path, records):
    path = tmp_path / "usage.json"
    path.write_text(json.dumps(records), encoding="utf-8")
    return path


def test_summary_calculates_all_requested_metrics_and_skips_missing_latency():
    rows = [
        {"requests": 1000, "errors": 25, "cost_usd": 12.5, "p95_ms": 100},
        {"requests": 300, "errors": 15, "cost_usd": -2.5, "p95_ms": 300},
        {"requests": 200, "errors": 0, "cost_usd": 1.0, "p95_ms": None},
    ]
    quality = {
        "duplicate_records": 0,
        "missing_p95_values": 1,
        "suspicious_negative_costs": 1,
        "invalid_records": 0,
        "missing_date_coverage": {"missing_date_count": 0, "service_missing_date_count": 0},
        "normalized_service_collisions": {"count": 0},
    }

    result = summarize_usage(rows, quality)

    assert result["total_requests"] == 1500
    assert result["total_errors"] == 40
    assert result["overall_error_rate"] == pytest.approx(40 / 1500 * 100)
    assert result["total_net_cost_usd"] == 11.00
    assert result["cost_per_1000_requests_usd"] == pytest.approx(11 / 1500 * 1000)
    assert result["average_p95_latency_ms"] == 200


def test_exact_duplicate_is_removed_but_case_variant_collision_is_retained(tmp_path):
    lower = record(service="payments-api", requests=100)
    upper = record(service="Payments-API", requests=250)
    rows, quality = load_usage_data(save_records(tmp_path, [lower, lower.copy(), upper]))

    assert len(rows) == 2
    assert quality["duplicate_records"] == 1
    assert [row["service"] for row in rows] == ["payments-api", "payments-api"]
    assert quality["normalized_service_collisions"]["count"] == 1
    collision = quality["normalized_service_collisions"]["records"][0]
    assert set(collision["original_service_names"]) == {"Payments-API", "payments-api"}
    assert [item["metrics"]["requests"] for item in collision["records"]] == [100, 250]


def test_missing_p95_is_null_whether_key_is_absent_or_explicit_null(tmp_path):
    absent = record()
    absent.pop("p95_ms")
    explicit_null = record(date="2026-10-02", p95_ms=None)
    rows, quality = load_usage_data(save_records(tmp_path, [absent, explicit_null]))

    assert len(rows) == 2
    assert [row["p95_ms"] for row in rows] == [None, None]
    assert quality["missing_p95_values"] == 2


def test_negative_cost_is_preserved_and_flagged(tmp_path):
    rows, quality = load_usage_data(save_records(tmp_path, [record(cost_usd=-3.75)]))

    assert rows[0]["cost_usd"] == -3.75
    assert quality["suspicious_negative_costs"] == 1
    assert quality["suspicious_cost_records"][0]["cost_usd"] == -3.75


def test_service_missing_dates_use_observed_dataset_window(tmp_path):
    rows = [
        record(service="alpha", date="2026-10-01"),
        record(service="alpha", date="2026-10-03"),
        record(service="beta", date="2026-10-01"),
        record(service="beta", date="2026-10-02"),
        record(service="beta", date="2026-10-03"),
    ]
    _, quality = load_usage_data(save_records(tmp_path, rows))
    coverage = quality["missing_date_coverage"]

    assert coverage["start_date"] == "2026-10-01"
    assert coverage["end_date"] == "2026-10-03"
    assert coverage["by_service"]["alpha"]["missing_dates"] == ["2026-10-02"]
    assert coverage["by_service"]["beta"]["missing_dates"] == []
    assert coverage["service_missing_date_count"] == 1
    assert coverage["missing_dates"] == []


def test_invalid_records_follow_validation_policy_and_are_counted(tmp_path):
    missing_required = record()
    missing_required.pop("region")
    invalid_date = record(date="10/02/2026")
    fractional_requests = record(date="2026-10-03", requests=3.5)
    too_many_errors = record(date="2026-10-04", requests=2, errors=3)
    valid = record(date="2026-10-05", p95_ms=None)
    rows, quality = load_usage_data(save_records(
        tmp_path,
        ["not a record", missing_required, invalid_date, fractional_requests, too_many_errors, valid],
    ))

    assert len(rows) == 1
    assert rows[0]["date"] == "2026-10-05"
    assert quality["invalid_records"] == 5
    assert quality["validation_issues"]["invalid_record_shapes"] == 1
    assert quality["validation_issues"]["missing_required_fields"] == 1
    assert quality["validation_issues"]["invalid_dates"] == 1
    assert quality["validation_issues"]["invalid_requests"] == 1
    assert quality["validation_issues"]["errors_exceed_requests"] == 1
    assert quality["missing_p95_values"] == 1


def test_malformed_json_is_reported_as_a_data_file_error(tmp_path):
    path = tmp_path / "usage.json"
    path.write_text("{not valid json", encoding="utf-8")

    with pytest.raises(DataFileError, match="could not be read or parsed"):
        load_usage_data(path)
