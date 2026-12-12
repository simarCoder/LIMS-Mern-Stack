"""Referring Doctors Directory and Commission Ledger routes."""
from decimal import Decimal, InvalidOperation
import sqlite3
from flask import Blueprint, current_app, jsonify, request
from database import get_db
from services.auth_middleware import login_required, role_required
from services.common import api_error, local_date_range_to_utc_bounds, utc_now

bp = Blueprint("doctors", __name__)


def _validate_doctor_payload(data, existing=None):
    if not isinstance(data, dict):
        raise ValueError("A valid JSON object is required.")

    name = str(data.get("doctor_name", existing["doctor_name"] if existing else "") or "").strip()
    if not name:
        raise ValueError("Doctor name is required.")
    if len(name) > 200:
        raise ValueError("Doctor name cannot exceed 200 characters.")

    clinic = str(data.get("clinic_name", existing["clinic_name"] if existing else "") or "").strip() or None
    phone = str(data.get("phone", existing["phone"] if existing else "") or "").strip() or None

    raw_pct = data.get("commission_pct", existing["commission_pct"] if existing else 0)
    try:
        pct = Decimal(str(raw_pct if raw_pct not in (None, "") else 0))
        if not pct.is_finite() or pct < 0 or pct > 100:
            raise InvalidOperation
    except (InvalidOperation, ValueError, TypeError):
        raise ValueError("Commission percentage must be between 0 and 100.")

    raw_active = data.get("is_active", existing["is_active"] if existing else 1)
    is_active = 1 if raw_active in (True, 1, "1", "true", "True") else 0

    return {
        "doctor_name": name,
        "clinic_name": clinic,
        "phone": phone,
        "commission_pct": str(pct.quantize(Decimal("0.01"))),
        "is_active": is_active,
    }


def _doctor_to_dict(row):
    return {
        "doctor_id": row["doctor_id"],
        "doctor_name": row["doctor_name"],
        "clinic_name": row["clinic_name"] or "",
        "phone": row["phone"] or "",
        "commission_pct": float(row["commission_pct"] or 0),
        "is_active": bool(row["is_active"]),
        "created_at": row["created_at"],
    }


@bp.get("/api/doctors")
@login_required
def list_doctors():
    """Return active referring doctors (or all when ?all=1)."""
    connection = get_db()
    include_all = request.args.get("all", "0") == "1"
    if include_all:
        rows = connection.execute(
            "SELECT * FROM referring_doctors ORDER BY is_active DESC, doctor_name ASC"
        ).fetchall()
    else:
        rows = connection.execute(
            "SELECT * FROM referring_doctors WHERE is_active = 1 ORDER BY doctor_name ASC"
        ).fetchall()
    return jsonify([_doctor_to_dict(r) for r in rows]), 200


@bp.post("/api/doctors")
@role_required(["admin", "developer"])
def create_doctor():
    """Add a new referring doctor to the lab directory."""
    connection = get_db()
    data = request.get_json(silent=True) or {}
    try:
        vals = _validate_doctor_payload(data)
        now = utc_now()
        cur = connection.execute(
            """
            INSERT INTO referring_doctors (
                doctor_name, clinic_name, phone, commission_pct, is_active, created_at
            ) VALUES (?, ?, ?, ?, ?, ?)
            """,
            (
                vals["doctor_name"],
                vals["clinic_name"],
                vals["phone"],
                vals["commission_pct"],
                vals["is_active"],
                now,
            ),
        )
        doc_id = cur.lastrowid
        connection.commit()
        row = connection.execute(
            "SELECT * FROM referring_doctors WHERE doctor_id = ?", (doc_id,)
        ).fetchone()
        return jsonify({
            "message": "Referring doctor added.",
            "doctor": _doctor_to_dict(row),
        }), 201
    except ValueError as exc:
        connection.rollback()
        return api_error(str(exc), 400)
    except sqlite3.Error:
        connection.rollback()
        current_app.logger.exception("Failed to create referring doctor")
        return api_error("Could not add referring doctor.", 500)


@bp.put("/api/doctors/<int:doctor_id>")
@role_required(["admin", "developer"])
def update_doctor(doctor_id):
    """Update referring doctor details or default commission percentage."""
    connection = get_db()
    existing = connection.execute(
        "SELECT * FROM referring_doctors WHERE doctor_id = ?", (doctor_id,)
    ).fetchone()
    if existing is None:
        return api_error("Referring doctor not found.", 404)

    data = request.get_json(silent=True) or {}
    try:
        vals = _validate_doctor_payload(data, existing=existing)
        connection.execute(
            """
            UPDATE referring_doctors
            SET doctor_name = ?, clinic_name = ?, phone = ?, commission_pct = ?, is_active = ?
            WHERE doctor_id = ?
            """,
            (
                vals["doctor_name"],
                vals["clinic_name"],
                vals["phone"],
                vals["commission_pct"],
                vals["is_active"],
                doctor_id,
            ),
        )
        connection.commit()
        row = connection.execute(
            "SELECT * FROM referring_doctors WHERE doctor_id = ?", (doctor_id,)
        ).fetchone()
        return jsonify({
            "message": "Referring doctor updated.",
            "doctor": _doctor_to_dict(row),
        }), 200
    except ValueError as exc:
        connection.rollback()
        return api_error(str(exc), 400)
    except sqlite3.Error:
        connection.rollback()
        current_app.logger.exception("Failed to update referring doctor")
        return api_error("Could not update referring doctor.", 500)


@bp.delete("/api/doctors/<int:doctor_id>")
@role_required(["admin", "developer"])
def delete_doctor(doctor_id):
    """Delete or deactivate a referring doctor depending on historical order links."""
    connection = get_db()
    existing = connection.execute(
        "SELECT * FROM referring_doctors WHERE doctor_id = ?", (doctor_id,)
    ).fetchone()
    if existing is None:
        return api_error("Referring doctor not found.", 404)

    has_orders = connection.execute(
        "SELECT 1 FROM lab_orders WHERE referring_doctor_id = ? LIMIT 1", (doctor_id,)
    ).fetchone()
    try:
        if has_orders:
            connection.execute(
                "UPDATE referring_doctors SET is_active = 0 WHERE doctor_id = ?", (doctor_id,)
            )
            connection.commit()
            return jsonify({
                "message": "Doctor marked inactive (historical referral bills preserved).",
                "soft_deleted": True,
            }), 200
        connection.execute(
            "DELETE FROM referring_doctors WHERE doctor_id = ?", (doctor_id,)
        )
        connection.commit()
        return jsonify({"message": "Referring doctor deleted.", "soft_deleted": False}), 200
    except sqlite3.Error:
        connection.rollback()
        current_app.logger.exception("Failed to delete referring doctor")
        return api_error("Could not remove referring doctor.", 500)


@bp.get("/api/doctors/commissions")
@role_required(["admin", "developer"])
def doctor_commissions_report():
    """Date-filtered referring doctor commission ledger and recent referred orders."""
    connection = get_db()
    date_from = request.args.get("date_from")
    date_to = request.args.get("date_to")
    tz_offset = request.args.get("tz_offset", 330)
    doctor_id_raw = request.args.get("doctor_id", "").strip()
    search = request.args.get("q", "").strip().lower()

    where = ["COALESCE(lo.referring_doctor_id, 0) > 0"]
    params = []

    start_iso, end_iso = local_date_range_to_utc_bounds(date_from, date_to, tz_offset)
    if start_iso:
        where.append("lo.created_at >= ?")
        params.append(start_iso)
    if end_iso:
        where.append("lo.created_at <= ?")
        params.append(end_iso)

    if doctor_id_raw and doctor_id_raw.isdigit():
        where.append("lo.referring_doctor_id = ?")
        params.append(int(doctor_id_raw))

    if search:
        q = f"%{search}%"
        where.append(
            "(LOWER(COALESCE(lo.referring_doctor_name, '')) LIKE ? OR LOWER(COALESCE(d.clinic_name, '')) LIKE ?)"
        )
        params.extend([q, q])

    where_sql = " AND ".join(where)

    ledger_rows = connection.execute(
        f"""
        SELECT
            lo.referring_doctor_id AS doctor_id,
            COALESCE(d.doctor_name, lo.referring_doctor_name, 'Unknown Doctor') AS doctor_name,
            COALESCE(d.clinic_name, '') AS clinic_name,
            COALESCE(d.phone, '') AS phone,
            COALESCE(d.commission_pct, MAX(lo.referring_commission_pct), 0) AS current_pct,
            COUNT(*) AS order_count,
            COALESCE(SUM(lo.total), 0) AS total_billed,
            COALESCE(SUM(COALESCE(lo.paid_amount, 0)), 0) AS total_collected,
            COALESCE(SUM(COALESCE(lo.due_amount, 0)), 0) AS total_due,
            COALESCE(SUM(COALESCE(lo.referring_commission_amt, 0)), 0) AS total_commission
        FROM lab_orders lo
        LEFT JOIN referring_doctors d ON d.doctor_id = lo.referring_doctor_id
        WHERE {where_sql}
        GROUP BY lo.referring_doctor_id, d.doctor_name, lo.referring_doctor_name, d.clinic_name, d.phone, d.commission_pct
        ORDER BY total_commission DESC, total_billed DESC
        """,
        params,
    ).fetchall()

    recent_orders = connection.execute(
        f"""
        SELECT
            lo.id, lo.order_no, lo.patient_name_snapshot, lo.patient_code_snapshot,
            lo.referring_doctor_id, lo.referring_doctor_name,
            lo.referring_commission_pct, lo.referring_commission_amt,
            lo.total, lo.paid_amount, lo.due_amount, lo.created_at
        FROM lab_orders lo
        LEFT JOIN referring_doctors d ON d.doctor_id = lo.referring_doctor_id
        WHERE {where_sql}
        ORDER BY lo.created_at DESC, lo.id DESC
        LIMIT 100
        """,
        params,
    ).fetchall()

    doctors_summary = []
    grand_orders = 0
    grand_billed = 0.0
    grand_collected = 0.0
    grand_commission = 0.0

    for r in ledger_rows:
        cnt = int(r["order_count"] or 0)
        billed = round(float(r["total_billed"] or 0), 2)
        collected = round(float(r["total_collected"] or 0), 2)
        due = round(float(r["total_due"] or 0), 2)
        comm = round(float(r["total_commission"] or 0), 2)

        grand_orders += cnt
        grand_billed += billed
        grand_collected += collected
        grand_commission += comm

        doctors_summary.append({
            "doctor_id": r["doctor_id"],
            "doctor_name": r["doctor_name"],
            "clinic_name": r["clinic_name"],
            "phone": r["phone"],
            "commission_pct": float(r["current_pct"] or 0),
            "order_count": cnt,
            "total_billed": billed,
            "total_collected": collected,
            "total_due": due,
            "total_commission": comm,
        })

    orders_list = [
        {
            "id": o["id"],
            "order_no": o["order_no"],
            "patient_name": o["patient_name_snapshot"],
            "patient_code": o["patient_code_snapshot"] or "",
            "referring_doctor_id": o["referring_doctor_id"],
            "referring_doctor_name": o["referring_doctor_name"] or "",
            "commission_pct": float(o["referring_commission_pct"] or 0),
            "commission_amt": round(float(o["referring_commission_amt"] or 0), 2),
            "total": round(float(o["total"] or 0), 2),
            "paid_amount": round(float(o["paid_amount"] or 0), 2),
            "due_amount": round(float(o["due_amount"] or 0), 2),
            "created_at": o["created_at"],
        }
        for o in recent_orders
    ]

    return jsonify({
        "summary": {
            "total_doctors": len(doctors_summary),
            "total_referred_orders": grand_orders,
            "total_billed": round(grand_billed, 2),
            "total_collected": round(grand_collected, 2),
            "total_commission": round(grand_commission, 2),
        },
        "doctors": doctors_summary,
        "orders": orders_list,
    }), 200
