"""Laboratory Settings Persistence routes (Report Canvas & Receipt configs stored in DB)."""
import json
import sqlite3
from flask import Blueprint, current_app, g, jsonify, request
from database import get_db
from services.auth_middleware import invalidate_user_cache, login_required, role_required
from services.common import api_error, utc_now

bp = Blueprint("settings", __name__)


def _parse_json_or_none(raw):
    if not raw:
        return None
    try:
        parsed = json.loads(raw)
        return parsed if isinstance(parsed, dict) else None
    except Exception:
        return None


@bp.get("/api/settings/lab")
@login_required
def get_lab_settings():
    """Return report and receipt layouts stored for the logged-in user's lab."""
    connection = get_db()
    lab_id = g.current_user["lab_id"]

    row = connection.execute(
        "SELECT report_config_json, receipt_config_json, updated_at FROM lab_settings WHERE lab_id = ?",
        (lab_id,),
    ).fetchone()
    lab_row = connection.execute(
        "SELECT lab_id, lab_code, lab_name FROM labs WHERE lab_id = ?",
        (lab_id,),
    ).fetchone()

    return jsonify({
        "lab": {
            "lab_id": lab_row["lab_id"] if lab_row else lab_id,
            "lab_code": lab_row["lab_code"] if lab_row else "",
            "lab_name": lab_row["lab_name"] if lab_row else "",
        },
        "report_config": _parse_json_or_none(row["report_config_json"]) if row else None,
        "receipt_config": _parse_json_or_none(row["receipt_config_json"]) if row else None,
        "updated_at": row["updated_at"] if row else None,
    }), 200


@bp.put("/api/settings/report")
@role_required(["admin", "developer"])
def save_lab_report_settings():
    """Persist A4 report designer configuration into PostgreSQL/SQLite for the whole lab."""
    connection = get_db()
    lab_id = g.current_user["lab_id"]
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return api_error("A valid report configuration object is required.", 400)

    config_payload = data.get("report_config") if "report_config" in data else data
    if not isinstance(config_payload, dict):
        return api_error("report_config must be a JSON object.", 400)

    now = utc_now()
    encoded = json.dumps(config_payload)

    try:
        existing = connection.execute(
            "SELECT lab_id FROM lab_settings WHERE lab_id = ?", (lab_id,)
        ).fetchone()
        if existing:
            connection.execute(
                "UPDATE lab_settings SET report_config_json = ?, updated_at = ? WHERE lab_id = ?",
                (encoded, now, lab_id),
            )
        else:
            connection.execute(
                "INSERT INTO lab_settings (lab_id, report_config_json, updated_at) VALUES (?, ?, ?)",
                (lab_id, encoded, now),
            )
        connection.commit()
        return jsonify({
            "message": "Report layout saved to database.",
            "report_config": config_payload,
            "updated_at": now,
        }), 200
    except sqlite3.Error:
        connection.rollback()
        current_app.logger.exception("Failed saving report settings")
        return api_error("Could not save report configuration.", 500)


@bp.put("/api/settings/receipt")
@role_required(["admin", "developer"])
def save_lab_receipt_settings():
    """Persist half-A4 receipt configuration (and optional lab name) into PostgreSQL/SQLite."""
    connection = get_db()
    lab_id = g.current_user["lab_id"]
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return api_error("A valid receipt configuration object is required.", 400)

    config_payload = data.get("receipt_config") if "receipt_config" in data else data
    if not isinstance(config_payload, dict):
        return api_error("receipt_config must be a JSON object.", 400)

    now = utc_now()
    encoded = json.dumps(config_payload)

    try:
        existing = connection.execute(
            "SELECT lab_id FROM lab_settings WHERE lab_id = ?", (lab_id,)
        ).fetchone()
        if existing:
            connection.execute(
                "UPDATE lab_settings SET receipt_config_json = ?, updated_at = ? WHERE lab_id = ?",
                (encoded, now, lab_id),
            )
        else:
            connection.execute(
                "INSERT INTO lab_settings (lab_id, receipt_config_json, updated_at) VALUES (?, ?, ?)",
                (lab_id, encoded, now),
            )

        lab_name_new = str(config_payload.get("facility", {}).get("name") or "").strip()
        if lab_name_new:
            connection.execute(
                "UPDATE labs SET lab_name = ? WHERE lab_id = ?",
                (lab_name_new[:200], lab_id),
            )
            invalidate_user_cache(lab_id=lab_id)

        connection.commit()
        return jsonify({
            "message": "Receipt & facility settings saved to database.",
            "receipt_config": config_payload,
            "updated_at": now,
        }), 200
    except sqlite3.Error:
        connection.rollback()
        current_app.logger.exception("Failed saving receipt settings")
        return api_error("Could not save receipt configuration.", 500)
