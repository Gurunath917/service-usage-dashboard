"""Load, validate, clean, and summarize service usage records."""

from __future__ import annotations

import json
import logging
import math
from collections import Counter, defaultdict
from datetime import date, timedelta
from pathlib import Path
from typing import Any

logger = logging.getLogger(__name__)
DATA_FILE = Path(__file__).resolve().parent.parent / "service-usage.json"
REQUIRED_FIELDS = {"date", "service", "region", "requests", "errors", "cost_usd"}
NUMERIC_FIELDS = ("requests", "errors", "cost_usd")


class DataFileError(Exception):
    """Raised when the source file cannot be read or parsed."""


def _valid_number(value: Any) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)


def _normalize_name(value: str) -> str:
    """Use lowercase, trimmed names so capitalization variants group together."""
    return value.strip().lower()


def load_usage_data(path: Path | str = DATA_FILE) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """Read the source JSON, report data-quality issues, and remove exact duplicates."""
    source_path = Path(path)
    try:
        with source_path.open("r", encoding="utf-8") as source:
            raw_records = json.load(source)
    except FileNotFoundError as exc:
        logger.error("Usage data file is missing: %s", source_path)
        raise DataFileError("The service usage data file is missing.") from exc
    except (OSError, json.JSONDecodeError) as exc:
        logger.exception("Could not read or parse usage data: %s", source_path)
        raise DataFileError("The service usage data file could not be read or parsed.") from exc

    if not isinstance(raw_records, list):
        raise DataFileError("The service usage data must be a JSON list.")

    # Compare the original values, before normalization, to identify exact source duplicates.
    seen: set[str] = set()
    unique_records: list[dict[str, Any]] = []
    invalid_shapes = 0
    duplicate_count = 0
    for record in raw_records:
        try:
            fingerprint = json.dumps(record, sort_keys=True, separators=(",", ":"), allow_nan=False)
        except (TypeError, ValueError):
            fingerprint = f"unserializable:{len(unique_records)}"
        if fingerprint in seen:
            duplicate_count += 1
            continue
        seen.add(fingerprint)
        if isinstance(record, dict):
            unique_records.append(record)
        else:
            invalid_shapes += 1

    validation_counts: Counter[str] = Counter()
    normalized: list[dict[str, Any]] = []
    missing_p95 = 0
    negative_costs = 0
    invalid_records = invalid_shapes
    if invalid_shapes:
        validation_counts["invalid_record_shapes"] = invalid_shapes
    missing_p95_records: list[dict[str, Any]] = []
    suspicious_cost_records: list[dict[str, Any]] = []
    normalized_key_groups: dict[tuple[str, str, str], list[dict[str, Any]]] = defaultdict(list)

    for index, record in enumerate(unique_records):
        if not REQUIRED_FIELDS.issubset(record):
            validation_counts["missing_required_fields"] += 1
            invalid_records += 1
            logger.warning("Skipping record %d because required fields are missing", index)
            continue
        raw_date = record["date"]
        raw_service = record["service"]
        raw_region = record["region"]
        try:
            parsed_date = date.fromisoformat(raw_date) if isinstance(raw_date, str) else None
            if parsed_date is not None and parsed_date.isoformat() != raw_date:
                parsed_date = None
        except ValueError:
            parsed_date = None
        if parsed_date is None:
            validation_counts["invalid_dates"] += 1
        if not isinstance(raw_service, str) or not raw_service.strip():
            validation_counts["invalid_services"] += 1
        if not isinstance(raw_region, str) or not raw_region.strip():
            validation_counts["invalid_regions"] += 1
        invalid_numeric = False
        for field in NUMERIC_FIELDS:
            value = record[field]
            if field in ("requests", "errors") and (not isinstance(value, int) or isinstance(value, bool)):
                validation_counts[f"invalid_{field}"] += 1
                invalid_numeric = True
            elif not _valid_number(value):
                validation_counts[f"invalid_{field}"] += 1
                invalid_numeric = True
            elif field in ("requests", "errors") and value < 0:
                validation_counts[f"negative_{field}"] += 1
                invalid_numeric = True
        # A missing latency field has the same meaning as an explicit JSON null.
        p95 = record.get("p95_ms")
        if p95 is None:
            missing_p95 += 1
            missing_p95_records.append({
                "date": raw_date,
                "service": _normalize_name(raw_service) if isinstance(raw_service, str) else raw_service,
                "region": _normalize_name(raw_region) if isinstance(raw_region, str) else raw_region,
            })
        elif not _valid_number(p95) or p95 < 0:
            validation_counts["invalid_p95_ms"] += 1
            invalid_numeric = True
        if not _valid_number(record["cost_usd"]):
            invalid_numeric = True
        elif record["cost_usd"] < 0:
            negative_costs += 1
            suspicious_cost_records.append({
                "date": raw_date,
                "service": _normalize_name(raw_service) if isinstance(raw_service, str) else raw_service,
                "region": _normalize_name(raw_region) if isinstance(raw_region, str) else raw_region,
                "cost_usd": record["cost_usd"],
            })
        if not invalid_numeric and _valid_number(record["requests"]) and _valid_number(record["errors"]) and record["errors"] > record["requests"]:
            validation_counts["errors_exceed_requests"] += 1
            invalid_numeric = True
        if parsed_date is None or not isinstance(raw_service, str) or not raw_service.strip() or not isinstance(raw_region, str) or not raw_region.strip() or invalid_numeric:
            invalid_records += 1
            logger.warning("Skipping invalid record %d", index)
            continue
        normalized_row = {
            "date": parsed_date.isoformat(),
            "service": _normalize_name(raw_service),
            "region": _normalize_name(raw_region),
            "requests": record["requests"],
            "errors": record["errors"],
            "p95_ms": p95,
            "cost_usd": record["cost_usd"],
        }
        normalized.append(normalized_row)
        normalized_key_groups[(
            normalized_row["date"], normalized_row["service"], normalized_row["region"]
        )].append({
            "original_service": raw_service,
            "metrics": {
                "requests": record["requests"],
                "errors": record["errors"],
                "p95_ms": p95,
                "cost_usd": record["cost_usd"],
            },
        })

    # Keep non-identical source rows, but report collisions caused by name normalization.
    normalized_service_collisions: list[dict[str, Any]] = []
    for (record_date, service, region), candidates in sorted(normalized_key_groups.items()):
        original_names = sorted({candidate["original_service"] for candidate in candidates})
        metric_values = {
            (
                candidate["metrics"]["requests"],
                candidate["metrics"]["errors"],
                candidate["metrics"]["p95_ms"],
                candidate["metrics"]["cost_usd"],
            )
            for candidate in candidates
        }
        if len(original_names) > 1 and len(metric_values) > 1:
            normalized_service_collisions.append({
                "date": record_date,
                "service": service,
                "region": region,
                "original_service_names": original_names,
                "records": candidates,
            })

    observed_dates = sorted({date.fromisoformat(row["date"]) for row in normalized})
    missing_dates: list[str] = []
    missing_dates_by_service: dict[str, dict[str, Any]] = {}
    if observed_dates:
        observed_date_set = set(observed_dates)
        current = observed_dates[0]
        while current <= observed_dates[-1]:
            if current not in observed_date_set:
                missing_dates.append(current.isoformat())
            current += timedelta(days=1)

        coverage_dates = {
            observed_dates[0] + timedelta(days=offset)
            for offset in range((observed_dates[-1] - observed_dates[0]).days + 1)
        }
        for service in sorted({row["service"] for row in normalized}):
            service_dates = {date.fromisoformat(row["date"]) for row in normalized if row["service"] == service}
            service_missing_dates = sorted((coverage_dates - service_dates))
            missing_dates_by_service[service] = {
                "missing_dates": [day.isoformat() for day in service_missing_dates],
                "missing_date_count": len(service_missing_dates),
            }

    quality = {
        "source_records": len(raw_records),
        "duplicate_records": duplicate_count,
        "records_after_deduplication": len(raw_records) - duplicate_count,
        "valid_records": len(normalized),
        "invalid_records": invalid_records,
        "missing_p95_values": missing_p95,
        "suspicious_negative_costs": negative_costs,
        "suspicious_cost_records": suspicious_cost_records,
        "missing_p95_records": missing_p95_records,
        "normalized_service_collisions": {
            "count": len(normalized_service_collisions),
            "records": normalized_service_collisions,
        },
        "missing_date_coverage": {
            "start_date": observed_dates[0].isoformat() if observed_dates else None,
            "end_date": observed_dates[-1].isoformat() if observed_dates else None,
            "window_basis": "Earliest and latest valid record dates in the dataset.",
            "missing_dates": missing_dates,
            "missing_date_count": len(missing_dates),
            "by_service": missing_dates_by_service,
            "service_missing_date_count": sum(item["missing_date_count"] for item in missing_dates_by_service.values()),
            "scope": "Coverage is checked only between the earliest and latest valid record dates; dates outside that range are not inferred.",
        },
        "validation_issues": dict(validation_counts),
    }
    logger.info("Loaded %d valid records (%d exact duplicates removed)", len(normalized), duplicate_count)
    return normalized, quality


def summarize_usage(records: list[dict[str, Any]], quality: dict[str, Any]) -> dict[str, Any]:
    """Calculate totals and averages from already validated, deduplicated rows."""
    requests = sum(row["requests"] for row in records)
    errors = sum(row["errors"] for row in records)
    cost = sum(row["cost_usd"] for row in records)
    latencies = [row["p95_ms"] for row in records if row["p95_ms"] is not None]
    return {
        "total_requests": requests,
        "total_errors": errors,
        "overall_error_rate": (errors / requests * 100) if requests else 0,
        "total_net_cost_usd": round(cost, 2),
        "cost_per_1000_requests_usd": round(cost / requests * 1000, 6) if requests else 0,
        "average_p95_latency_ms": round(sum(latencies) / len(latencies), 2) if latencies else None,
        "data_quality_counts": {
            key: quality[key]
            for key in ("duplicate_records", "missing_p95_values", "suspicious_negative_costs", "invalid_records")
        } | {
            "missing_date_coverage": quality["missing_date_coverage"]["missing_date_count"],
            "service_missing_date_coverage": quality["missing_date_coverage"]["service_missing_date_count"],
            "normalized_service_collisions": quality["normalized_service_collisions"]["count"],
        },
    }
