"""Test Package Routes — CRUD endpoints for bundled diagnostic health packages."""

from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation
import sqlite3
from flask import Blueprint, current_app, jsonify, request

from database import get_db
from services.auth_middleware import login_required, role_required
from services.common import api_error, parse_int

bp = Blueprint("packages", __name__)


def _serialize_packages(connection, pkg_rows):
    if not pkg_rows:
        return []

    status_rows = connection.execute("SELECT status_id, status FROM status").fetchall()
    status_map = {r["status_id"]: r["status"] for r in status_rows}

    pkg_ids = [r["package_id"] for r in pkg_rows]
    ph = ",".join("?" for _ in pkg_ids)
    item_rows = connection.execute(
        f"""
        SELECT tpi.package_id, ht.head_test_id, ht.ht_code, ht.ht_name,
               ht.ht_heading, ht.ht_amount, ht.ht_specimen_type
        FROM test_package_items tpi
        JOIN head_tests ht ON ht.head_test_id = tpi.head_test_id
        WHERE tpi.package_id IN ({ph})
        ORDER BY tpi.id
        """,
        pkg_ids,
    ).fetchall()

    items_by_pkg = {}
    for row in item_rows:
        items_by_pkg.setdefault(row["package_id"], []).append(
            {
                "head_test_id": row["head_test_id"],
                "ht_code": row["ht_code"],
                "ht_name": row["ht_name"],
                "ht_heading": row["ht_heading"] or "",
                "ht_amount": float(row["ht_amount"] or 0),
                "ht_specimen_type": row["ht_specimen_type"] or "",
            }
        )

    out = []
    for pkg in pkg_rows:
        pid = pkg["package_id"]
        tests_list = items_by_pkg.get(pid, [])
        individual_total = sum(t["ht_amount"] for t in tests_list)
        pkg_amount = float(pkg["pkg_amount"] or 0)
        savings = max(0.0, individual_total - pkg_amount)
        out.append(
            {
                "package_id": pid,
                "pkg_code": pkg["pkg_code"],
                "pkg_name": pkg["pkg_name"],
                "pkg_description": pkg["pkg_description"] or "",
                "pkg_amount": pkg_amount,
                "pkg_status_id": pkg["pkg_status"],
                "pkg_status": status_map.get(pkg["pkg_status"], "Active"),
                "individual_total": individual_total,
                "savings": savings,
                "test_ids": [t["head_test_id"] for t in tests_list],
                "tests": tests_list,
                "created_at": pkg["created_at"],
            }
        )
    return out


def _validate_package_payload(connection, data, existing=None):
    if not isinstance(data, dict):
        raise ValueError("A valid JSON object is required.")

    code = (data.get("pkg_code") or (existing["pkg_code"] if existing else "")).strip().upper()
    name = (data.get("pkg_name") or (existing["pkg_name"] if existing else "")).strip()
    if not code:
        raise ValueError("Package code is required.")
    if not name:
        raise ValueError("Package name is required.")

    try:
        amount_dec = Decimal(str(data.get("pkg_amount", existing["pkg_amount"] if existing else 0)))
        if not amount_dec.is_finite() or amount_dec < 0 or amount_dec != amount_dec.to_integral_value():
            raise InvalidOperation
    except (InvalidOperation, ValueError, TypeError):
        raise ValueError("Package price must be a whole non-negative amount in rupees.")

    status_id = parse_int(
        data.get("pkg_status_id", existing["pkg_status"] if existing else 1),
        "Status ID",
        1,
    )
    test_ids = data.get("test_ids", [])
    if not isinstance(test_ids, list) or len(test_ids) == 0:
        raise ValueError("Select at least one test to include in the package.")

    cleaned_ids = []
    seen = set()
    for tid in test_ids:
        parsed_tid = parse_int(tid, "Test ID", 1)
        if parsed_tid not in seen:
            seen.add(parsed_tid)
            cleaned_ids.append(parsed_tid)

    return {
        "pkg_code": code,
        "pkg_name": name,
        "pkg_description": (data.get("pkg_description") or "").strip() or None,
        "pkg_amount": int(amount_dec),
        "pkg_status": status_id,
    }, cleaned_ids


@bp.get("/api/packages")
@login_required
def list_packages():
    connection = get_db()
    query = """
        SELECT tp.* FROM test_packages tp
        JOIN status s ON s.status_id = tp.pkg_status
    """
    if request.args.get("all", "0") != "1":
        query += " WHERE lower(s.status) = 'active'"
    query += " ORDER BY lower(tp.pkg_name), tp.package_id"

    rows = connection.execute(query).fetchall()
    return jsonify(_serialize_packages(connection, rows))


@bp.post("/api/packages")
@role_required(["admin", "developer"])
def create_package():
    connection = get_db()
    try:
        values, test_ids = _validate_package_payload(connection, request.get_json(silent=True))
        dup = connection.execute(
            "SELECT 1 FROM test_packages WHERE lower(pkg_code) = lower(?)",
            (values["pkg_code"],),
        ).fetchone()
        if dup:
            return api_error("That package code already exists.", 409)

        now = datetime.now(timezone.utc).isoformat(timespec="seconds")
        cursor = connection.execute(
            """
            INSERT INTO test_packages (pkg_code, pkg_name, pkg_description, pkg_amount, pkg_status, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (
                values["pkg_code"],
                values["pkg_name"],
                values["pkg_description"],
                values["pkg_amount"],
                values["pkg_status"],
                now,
            ),
        )
        package_id = cursor.lastrowid
        for tid in test_ids:
            connection.execute(
                "INSERT INTO test_package_items (package_id, head_test_id) VALUES (?, ?)",
                (package_id, tid),
            )
        connection.commit()

        row = connection.execute(
            "SELECT * FROM test_packages WHERE package_id = ?", (package_id,)
        ).fetchone()
        return jsonify({
            "message": "Package created.",
            "package": _serialize_packages(connection, [row])[0],
        }), 201
    except ValueError as exc:
        connection.rollback()
        return api_error(str(exc))
    except sqlite3.IntegrityError:
        connection.rollback()
        return api_error("Duplicate package code or invalid test selection.", 409)
    except Exception:
        connection.rollback()
        current_app.logger.exception("Package creation failed")
        return api_error("Could not create package.", 500)


@bp.put("/api/packages/<int:package_id>")
@role_required(["admin", "developer"])
def update_package(package_id):
    connection = get_db()
    existing = connection.execute(
        "SELECT * FROM test_packages WHERE package_id = ?", (package_id,)
    ).fetchone()
    if existing is None:
        return api_error("Package not found.", 404)

    try:
        values, test_ids = _validate_package_payload(connection, request.get_json(silent=True), existing)
        dup = connection.execute(
            "SELECT 1 FROM test_packages WHERE upper(pkg_code) = upper(?) AND package_id != ?",
            (values["pkg_code"], package_id),
        ).fetchone()
        if dup:
            return api_error("That package code is already in use.", 409)

        connection.execute(
            """
            UPDATE test_packages
            SET pkg_code = ?, pkg_name = ?, pkg_description = ?, pkg_amount = ?, pkg_status = ?
            WHERE package_id = ?
            """,
            (
                values["pkg_code"],
                values["pkg_name"],
                values["pkg_description"],
                values["pkg_amount"],
                values["pkg_status"],
                package_id,
            ),
        )
        connection.execute("DELETE FROM test_package_items WHERE package_id = ?", (package_id,))
        for tid in test_ids:
            connection.execute(
                "INSERT INTO test_package_items (package_id, head_test_id) VALUES (?, ?)",
                (package_id, tid),
            )
        connection.commit()

        row = connection.execute(
            "SELECT * FROM test_packages WHERE package_id = ?", (package_id,)
        ).fetchone()
        return jsonify({
            "message": "Package updated.",
            "package": _serialize_packages(connection, [row])[0],
        })
    except ValueError as exc:
        connection.rollback()
        return api_error(str(exc))
    except Exception:
        connection.rollback()
        current_app.logger.exception("Package update failed")
        return api_error("Could not update package.", 500)


@bp.delete("/api/packages/<int:package_id>")
@role_required(["admin", "developer"])
def delete_package(package_id):
    connection = get_db()
    existing = connection.execute(
        "SELECT * FROM test_packages WHERE package_id = ?", (package_id,)
    ).fetchone()
    if existing is None:
        return api_error("Package not found.", 404)
    connection.execute("DELETE FROM test_packages WHERE package_id = ?", (package_id,))
    connection.commit()
    return jsonify({"message": "Package deleted."})
