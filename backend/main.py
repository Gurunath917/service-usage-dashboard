"""FastAPI routes for the operations service usage dashboard."""

from __future__ import annotations

import logging
from datetime import date
from typing import Any

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware

from data_processor import DataFileError, load_usage_data, summarize_usage

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
logger = logging.getLogger(__name__)

app = FastAPI(title="Operations Service Usage API", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["GET"],
    allow_headers=["*"],
)


def _get_data() -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """Load the source per request so a missing/broken file becomes a clear API error."""
    try:
        return load_usage_data()
    except DataFileError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


def _parse_date_filter(value: str | None, name: str) -> date | None:
    if value is None:
        return None
    try:
        parsed = date.fromisoformat(value)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=f"{name} must be a valid date in YYYY-MM-DD format.") from exc
    if parsed.isoformat() != value:
        raise HTTPException(status_code=400, detail=f"{name} must use YYYY-MM-DD format.")
    return parsed


@app.get("/api/health")
def health() -> dict[str, Any]:
    """Report whether the API can load its data source."""
    try:
        records, _ = load_usage_data()
    except DataFileError as exc:
        return {"status": "degraded", "data_available": False, "message": str(exc)}
    return {"status": "ok", "data_available": True, "records_available": len(records)}


@app.get("/api/services")
def services() -> dict[str, list[str]]:
    records, _ = _get_data()
    return {"services": sorted({row["service"] for row in records})}


@app.get("/api/regions")
def regions() -> dict[str, list[str]]:
    records, _ = _get_data()
    return {"regions": sorted({row["region"] for row in records})}


@app.get("/api/summary")
def summary() -> dict[str, Any]:
    records, quality = _get_data()
    return summarize_usage(records, quality)


@app.get("/api/usage")
def usage(
    service: str | None = Query(default=None),
    region: str | None = Query(default=None),
    start_date: str | None = Query(default=None),
    end_date: str | None = Query(default=None),
) -> dict[str, Any]:
    """Return deduplicated usage rows, optionally narrowed by known dimensions and dates."""
    records, _ = _get_data()
    normalized_service = service.strip().lower() if service is not None else None
    normalized_region = region.strip().lower() if region is not None else None
    if service is not None and not normalized_service:
        raise HTTPException(status_code=400, detail="service cannot be empty.")
    if region is not None and not normalized_region:
        raise HTTPException(status_code=400, detail="region cannot be empty.")
    if normalized_service and normalized_service not in {row["service"] for row in records}:
        raise HTTPException(status_code=400, detail=f"Unknown service: {service}.")
    if normalized_region and normalized_region not in {row["region"] for row in records}:
        raise HTTPException(status_code=400, detail=f"Unknown region: {region}.")
    start = _parse_date_filter(start_date, "start_date")
    end = _parse_date_filter(end_date, "end_date")
    if start and end and start > end:
        raise HTTPException(status_code=400, detail="start_date must be on or before end_date.")

    filtered = [
        row for row in records
        if (normalized_service is None or row["service"] == normalized_service)
        and (normalized_region is None or row["region"] == normalized_region)
        and (start is None or date.fromisoformat(row["date"]) >= start)
        and (end is None or date.fromisoformat(row["date"]) <= end)
    ]
    return {
        "count": len(filtered),
        "filters": {"service": normalized_service, "region": normalized_region, "start_date": start_date, "end_date": end_date},
        "records": filtered,
    }


@app.get("/api/data-quality")
def data_quality() -> dict[str, Any]:
    _, quality = _get_data()
    return quality
