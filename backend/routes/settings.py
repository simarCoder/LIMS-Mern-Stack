"""Laboratory Settings Persistence routes (Report Canvas & Receipt configs stored in DB)."""
import json
import sqlite3
from flask import Blueprint, current_app, g, jsonify, request
from database import get_db
from services.auth_middleware import invalidate_user_cache, login_required, role_required
from services.auth_service import hash_password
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
@role_required(["developer"])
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
@role_required(["developer"])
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


# ──────────────────────────────────────────────────────────────
# Developer-Only User & Password Management
# ──────────────────────────────────────────────────────────────

@bp.get("/api/settings/users")
@role_required(["developer"])
def list_lab_users():
    """Return all user accounts (developer, admin, user) for the active lab."""
    connection = get_db()
    lab_id = g.current_user["lab_id"]
    rows = connection.execute(
        """
        SELECT user_id, lab_id, username, role, display_name, is_active, created_at
        FROM users
        WHERE lab_id = ?
        ORDER BY
            CASE lower(role)
                WHEN 'developer' THEN 1
                WHEN 'admin' THEN 2
                ELSE 3
            END,
            lower(username)
        """,
        (lab_id,),
    ).fetchall()
    return jsonify({
        "users": [
            {
                "user_id": r["user_id"],
                "lab_id": r["lab_id"],
                "username": r["username"],
                "role": (r["role"] or "user").lower(),
                "display_name": r["display_name"] or r["username"],
                "is_active": bool(r["is_active"]),
                "created_at": r["created_at"],
            }
            for r in rows
        ]
    }), 200


@bp.put("/api/settings/users/<int:target_user_id>/password")
@role_required(["developer"])
def update_lab_user_password(target_user_id):
    """Allow Developer to reset/change the password of any lab account (admin, user, developer)."""
    connection = get_db()
    lab_id = g.current_user["lab_id"]
    data = request.get_json(silent=True) or {}
    new_password = data.get("new_password") or ""

    if not isinstance(new_password, str) or len(new_password) < 4:
        return api_error("New password must be at least 4 characters.", 400)

    target = connection.execute(
        "SELECT user_id, username, role FROM users WHERE user_id = ? AND lab_id = ?",
        (target_user_id, lab_id),
    ).fetchone()
    if target is None:
        return api_error("User account not found for this laboratory.", 404)

    try:
        connection.execute(
            "UPDATE users SET password_hash = ? WHERE user_id = ? AND lab_id = ?",
            (hash_password(new_password), target_user_id, lab_id),
        )
        connection.commit()
        invalidate_user_cache(lab_id=lab_id)
        return jsonify({
            "message": f"Password updated for {target['username']} ({target['role']}).",
            "user_id": target_user_id,
        }), 200
    except sqlite3.Error:
        connection.rollback()
        current_app.logger.exception("Failed updating user password")
        return api_error("Could not update user password.", 500)


@bp.post("/api/settings/users")
@role_required(["developer"])
def create_lab_user():
    """Allow Developer to add a new user/admin/developer account to the active lab."""
    connection = get_db()
    lab_id = g.current_user["lab_id"]
    data = request.get_json(silent=True) or {}

    username = (data.get("username") or "").strip().lower()
    display_name = (data.get("display_name") or "").strip()
    role = (data.get("role") or "user").strip().lower()
    password = data.get("password") or ""

    if len(username) < 3:
        return api_error("Username must be at least 3 characters.", 400)
    if role not in {"developer", "admin", "user"}:
        return api_error("Role must be developer, admin, or user.", 400)
    if not isinstance(password, str) or len(password) < 4:
        return api_error("Password must be at least 4 characters.", 400)

    existing = connection.execute(
        "SELECT user_id FROM users WHERE lab_id = ? AND lower(username) = lower(?)",
        (lab_id, username),
    ).fetchone()
    if existing is not None:
        return api_error(f"Username '{username}' already exists in this lab.", 409)

    now = utc_now()
    try:
        cursor = connection.execute(
            """
            INSERT INTO users (lab_id, username, password_hash, role, display_name, is_active, created_at)
            VALUES (?, ?, ?, ?, ?, 1, ?)
            """,
            (lab_id, username, hash_password(password), role, display_name or username, now),
        )
        connection.commit()
        return jsonify({
            "message": f"Created {role} account '@{username}'.",
            "user": {
                "user_id": cursor.lastrowid,
                "lab_id": lab_id,
                "username": username,
                "role": role,
                "display_name": display_name or username,
                "is_active": True,
                "created_at": now,
            },
        }), 201
    except sqlite3.Error:
        connection.rollback()
        current_app.logger.exception("Failed creating lab user")
        return api_error("Could not create user account.", 500)
