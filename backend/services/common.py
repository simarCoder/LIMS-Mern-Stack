"""Small shared helpers used by route and service modules."""
from datetime import datetime, timedelta, timezone
from flask import jsonify


def utc_now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def local_date_range_to_utc_bounds(date_from=None, date_to=None, tz_offset_minutes=330):
    """Convert YYYY-MM-DD local calendar dates to UTC ISO-8601 bounds for DB filtering."""
    start_iso = None
    end_iso = None
    try:
        offset_mins = int(tz_offset_minutes) if tz_offset_minutes is not None else 330
    except (TypeError, ValueError):
        offset_mins = 330
    delta = timedelta(minutes=offset_mins)

    if date_from and str(date_from).strip():
        try:
            d = datetime.strptime(str(date_from).strip()[:10], "%Y-%m-%d")
            start_utc = (d - delta).replace(tzinfo=timezone.utc)
            start_iso = start_utc.isoformat(timespec="seconds")
        except ValueError:
            pass

    if date_to and str(date_to).strip():
        try:
            d = datetime.strptime(str(date_to).strip()[:10], "%Y-%m-%d").replace(
                hour=23, minute=59, second=59
            )
            end_utc = (d - delta).replace(tzinfo=timezone.utc)
            end_iso = end_utc.isoformat(timespec="seconds")
        except ValueError:
            pass

    return start_iso, end_iso


def api_error(message, status_code=400):
    return jsonify({"error": message}), status_code

def parse_int(value, field_name, minimum=None, maximum=None):
    if isinstance(value, bool):
        raise ValueError(f"{field_name} must be a whole number.")
    try:
        parsed = int(value)
    except (TypeError, ValueError):
        raise ValueError(f"{field_name} must be a whole number.")
    if isinstance(value, float) and not value.is_integer():
        raise ValueError(f"{field_name} must be a whole number.")
    if isinstance(value, str) and value.strip() != str(parsed):
        raise ValueError(f"{field_name} must be a whole number.")
    if minimum is not None and parsed < minimum:
        raise ValueError(f"{field_name} must be at least {minimum}.")
    if maximum is not None and parsed > maximum:
        raise ValueError(f"{field_name} must be at most {maximum}.")
    return parsed
