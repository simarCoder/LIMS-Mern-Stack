from flask import Blueprint, current_app, jsonify, request
import sqlite3
from database import get_db
from services.auth_middleware import login_required
from services.common import api_error, parse_int, utc_now, local_date_range_to_utc_bounds
from services.patients_service import get_patient
from services.orders_service import create_order_for_patient, order_to_dict, orders_to_dicts

bp = Blueprint("orders", __name__)


@bp.post("/api/orders")
@login_required
def create_order():
    connection = get_db()
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return api_error("A valid JSON object is required.")
    try:
        patient_id = parse_int(data.get("patient_record_id"), "Patient ID", 1)
        patient = get_patient(connection, patient_id)
        if patient is None:
            return api_error("Patient not found.", 404)
        order = create_order_for_patient(
            connection, patient, data.get("head_test_ids"), data.get("discount", 0),
            sample_collected=data.get("sample_collected", False),
            referring_doctor_id=data.get("referring_doctor_id"),
            referring_doctor_name=data.get("referring_doctor_name"),
        )
        connection.commit()
        return jsonify({"message": "Order created.", "order": order}), 201
    except ValueError as exc:
        connection.rollback()
        return api_error(str(exc))
    except sqlite3.Error:
        connection.rollback()
        current_app.logger.exception("Order creation failed")
        return api_error("Could not save the order.", 500)


@bp.get("/api/orders/<int:order_id>")
@login_required
def get_order_by_id(order_id):
    connection = get_db()
    row = connection.execute("SELECT * FROM lab_orders WHERE id = ?", (order_id,)).fetchone()
    if row is None:
        return api_error("Order not found.", 404)
    return jsonify({"order": order_to_dict(connection, row)})


@bp.get("/api/orders")
@login_required
def list_orders():
    """List lab orders, optionally filtered by patient_id."""
    connection = get_db()
    patient_id_raw = request.args.get("patient_id")
    if patient_id_raw:
        try:
            patient_id = int(patient_id_raw)
            rows = connection.execute(
                "SELECT * FROM lab_orders WHERE patient_record_id = ? ORDER BY id DESC",
                (patient_id,),
            ).fetchall()
        except ValueError:
            return api_error("Invalid patient_id parameter.")
    else:
        rows = connection.execute(
            "SELECT * FROM lab_orders ORDER BY id DESC LIMIT 100"
        ).fetchall()
    return jsonify(orders_to_dicts(connection, rows))


@bp.get("/api/patients/<int:patient_id>/receipt")
@login_required
def get_patient_receipt(patient_id):
    """Retrieve the receipt for a patient: their latest lab order if exists,

    otherwise their demographic admission slip.
    """
    connection = get_db()
    patient = get_patient(connection, patient_id)
    if patient is None:
        return api_error("Patient not found.", 404)

    # Check for the latest order first
    row = connection.execute(
        "SELECT * FROM lab_orders WHERE patient_record_id = ? ORDER BY id DESC LIMIT 1",
        (patient_id,),
    ).fetchone()

    if row:
        return jsonify({"receipt": order_to_dict(connection, row), "has_order": True})

    # No test order placed yet: return demographic admission slip
    from services.patients_service import patient_to_dict
    patient_dict = patient_to_dict(patient)
    receipt_data = {
        "id": f"REC-{patient_dict['patientId']}",
        "order_no": patient_dict["patientId"],
        "created_at": patient_dict["patient_created_at"],
        "patient": patient_dict,
        "subtotal": 0.0,
        "discount": 0.0,
        "total": 0.0,
        "sample_collected": bool(patient_dict.get("sample_collected", False)),
        "items": [],
    }
    return jsonify({"receipt": receipt_data, "has_order": False})


@bp.put("/api/orders/<int:order_id>/specimens")
@login_required
def update_order_specimens(order_id):
    """Save or update sample collection verification & tube specimens for an order."""
    import json
    connection = get_db()
    row = connection.execute("SELECT * FROM lab_orders WHERE id = ?", (order_id,)).fetchone()
    if row is None:
        return api_error("Order not found.", 404)

    data = request.get_json(silent=True) or {}
    specimens = data.get("specimens", [])
    sample_collected = data.get("sample_collected", True)
    sample_val = 1 if sample_collected in {True, 1, "1", "true", "True"} else 0
    specimens_json = json.dumps(specimens) if specimens else None

    try:
        connection.execute(
            """
            UPDATE lab_orders
            SET specimens_data = ?, sample_collected = ?
            WHERE id = ?
            """,
            (specimens_json, sample_val, order_id),
        )
        # Synchronize patient record's sample_collected flag
        connection.execute(
            "UPDATE patients SET sample_collected = ? WHERE id = ?",
            (sample_val, row["patient_record_id"]),
        )
        connection.commit()
        include_subtests = request.args.get("lite") != "1"
        updated_row = connection.execute("SELECT * FROM lab_orders WHERE id = ?", (order_id,)).fetchone()
        return jsonify({
            "message": "Specimens and sample collection updated.",
            "order": orders_to_dicts(connection, [updated_row], include_subtests=include_subtests)[0],
        })
    except sqlite3.Error:
        connection.rollback()
        current_app.logger.exception("Specimens update failed")
        return api_error("Could not update specimen data.", 500)


def _classify_payment_mode(mode_str):
    m = (mode_str or "cash").strip().lower()
    if "card" in m:
        return "card"
    if "online" in m or "upi" in m or ("credit" in m and "pay later" not in m and "due" not in m):
        return "online"
    if "pay later" in m or "due" in m:
        return "credit_due"
    return "cash"


def _build_order_date_search_where(search, date_from, date_to, tz_offset):
    where = ["1=1"]
    params = []

    start_iso, end_iso = local_date_range_to_utc_bounds(date_from, date_to, tz_offset)
    if start_iso:
        where.append("created_at >= ?")
        params.append(start_iso)
    if end_iso:
        where.append("created_at <= ?")
        params.append(end_iso)

    if search:
        q = f"%{search.lower()}%"
        where.append(
            """(
                LOWER(COALESCE(order_no, '')) LIKE ?
                OR LOWER(COALESCE(patient_name_snapshot, '')) LIKE ?
                OR LOWER(COALESCE(patient_code_snapshot, '')) LIKE ?
            )"""
        )
        params.extend([q, q, q])

    return " AND ".join(where), params


def _empty_collection_summary():
    return {
        "total_orders": 0,
        "paid_count": 0,
        "due_count": 0,
        "total_subtotal": 0.0,
        "total_discount": 0.0,
        "total_billed": 0.0,
        "total_collected": 0.0,
        "total_due": 0.0,
        "cash_collected": 0.0,
        "online_collected": 0.0,
        "card_collected": 0.0,
    }


def _apply_status_and_mode_clauses(clauses, params, status_filter, mode_filter):
    if status_filter == "due":
        clauses.append("COALESCE(due_amount, 0) > 0.009")
    elif status_filter == "paid":
        clauses.append("COALESCE(due_amount, 0) <= 0.009")

    if mode_filter == "cash":
        clauses.append(
            "(LOWER(COALESCE(payment_mode, 'cash')) LIKE ? OR (LOWER(COALESCE(payment_mode, '')) NOT LIKE ? AND LOWER(COALESCE(payment_mode, '')) NOT LIKE ? AND LOWER(COALESCE(payment_mode, '')) NOT LIKE ? AND LOWER(COALESCE(payment_mode, '')) NOT LIKE ?))"
        )
        params.extend(["%cash%", "%online%", "%upi%", "%card%", "%pay later%"])
    elif mode_filter == "online":
        clauses.append(
            "(LOWER(COALESCE(payment_mode, '')) LIKE ? OR LOWER(COALESCE(payment_mode, '')) LIKE ? OR (LOWER(COALESCE(payment_mode, '')) LIKE ? AND LOWER(COALESCE(payment_mode, '')) NOT LIKE ? AND LOWER(COALESCE(payment_mode, '')) NOT LIKE ?))"
        )
        params.extend(["%online%", "%upi%", "%credit%", "%pay later%", "%due%"])
    elif mode_filter == "card":
        clauses.append("LOWER(COALESCE(payment_mode, '')) LIKE ?")
        params.append("%card%")
    elif mode_filter == "credit_due":
        clauses.append(
            "(LOWER(COALESCE(payment_mode, '')) LIKE ? OR COALESCE(due_amount, 0) > 0.009)"
        )
        params.append("%pay later%")


def _compute_sql_collection_summary(connection, where_sql, params):
    """Compute exact billing & payment mode totals cleanly in 2 lightweight aggregate queries."""
    paid_expr = (
        "COALESCE(paid_amount, CASE WHEN LOWER(COALESCE(payment_status, 'Paid')) = 'paid' THEN total ELSE 0 END)"
    )
    due_expr = (
        "COALESCE(due_amount, CASE WHEN LOWER(COALESCE(payment_status, 'Paid')) = 'paid' THEN 0 ELSE total END)"
    )

    agg_params = [
        "%card%", "%online%", "%upi%", "%credit%", "%pay later%", "%due%",
        "%card%", "%online%", "%upi%", "%credit%", "%pay later%", "%due%",
        "%card%",
        *params,
    ]
    agg_row = connection.execute(
        f"""
        SELECT
            COUNT(*) AS total_orders,
            COALESCE(SUM(CASE WHEN {due_expr} <= 0.009 THEN 1 ELSE 0 END), 0) AS paid_count,
            COALESCE(SUM(CASE WHEN {due_expr} > 0.009 THEN 1 ELSE 0 END), 0) AS due_count,
            COALESCE(SUM(subtotal), 0) AS total_subtotal,
            COALESCE(SUM(discount), 0) AS total_discount,
            COALESCE(SUM(total), 0) AS total_billed,
            COALESCE(SUM({paid_expr}), 0) AS total_collected,
            COALESCE(SUM(CASE WHEN {due_expr} > 0.009 THEN {due_expr} ELSE 0 END), 0) AS total_due,
            COALESCE(SUM(CASE
                WHEN NOT EXISTS (SELECT 1 FROM payments_ledger pl WHERE pl.order_id = lab_orders.id)
                     AND LOWER(COALESCE(payment_mode, 'cash')) NOT LIKE ?
                     AND NOT (
                         LOWER(COALESCE(payment_mode, '')) LIKE ?
                         OR LOWER(COALESCE(payment_mode, '')) LIKE ?
                         OR (LOWER(COALESCE(payment_mode, '')) LIKE ? AND LOWER(COALESCE(payment_mode, '')) NOT LIKE ? AND LOWER(COALESCE(payment_mode, '')) NOT LIKE ?)
                     )
                THEN {paid_expr}
                ELSE 0 END), 0) AS nolv_cash,
            COALESCE(SUM(CASE
                WHEN NOT EXISTS (SELECT 1 FROM payments_ledger pl WHERE pl.order_id = lab_orders.id)
                     AND LOWER(COALESCE(payment_mode, '')) NOT LIKE ?
                     AND (
                         LOWER(COALESCE(payment_mode, '')) LIKE ?
                         OR LOWER(COALESCE(payment_mode, '')) LIKE ?
                         OR (LOWER(COALESCE(payment_mode, '')) LIKE ? AND LOWER(COALESCE(payment_mode, '')) NOT LIKE ? AND LOWER(COALESCE(payment_mode, '')) NOT LIKE ?)
                     )
                THEN {paid_expr}
                ELSE 0 END), 0) AS nolv_online,
            COALESCE(SUM(CASE
                WHEN NOT EXISTS (SELECT 1 FROM payments_ledger pl WHERE pl.order_id = lab_orders.id)
                     AND LOWER(COALESCE(payment_mode, '')) LIKE ?
                THEN {paid_expr}
                ELSE 0 END), 0) AS nolv_card
        FROM lab_orders
        WHERE {where_sql}
        """,
        agg_params,
    ).fetchone()

    ledger_params = [
        "%card%",
        "%card%", "%online%", "%upi%", "%credit%", "%pay later%", "%due%",
        "%card%", "%online%", "%upi%", "%credit%", "%pay later%", "%due%",
        *params,
    ]
    ledger_row = connection.execute(
        f"""
        SELECT
            COALESCE(SUM(CASE WHEN LOWER(COALESCE(pl.payment_mode, '')) LIKE ? THEN pl.amount ELSE 0 END), 0) AS led_card,
            COALESCE(SUM(CASE
                WHEN LOWER(COALESCE(pl.payment_mode, '')) NOT LIKE ?
                     AND (
                         LOWER(COALESCE(pl.payment_mode, '')) LIKE ?
                         OR LOWER(COALESCE(pl.payment_mode, '')) LIKE ?
                         OR (LOWER(COALESCE(pl.payment_mode, '')) LIKE ? AND LOWER(COALESCE(pl.payment_mode, '')) NOT LIKE ? AND LOWER(COALESCE(pl.payment_mode, '')) NOT LIKE ?)
                     )
                THEN pl.amount ELSE 0 END), 0) AS led_online,
            COALESCE(SUM(CASE
                WHEN LOWER(COALESCE(pl.payment_mode, 'cash')) NOT LIKE ?
                     AND NOT (
                         LOWER(COALESCE(pl.payment_mode, '')) LIKE ?
                         OR LOWER(COALESCE(pl.payment_mode, '')) LIKE ?
                         OR (LOWER(COALESCE(pl.payment_mode, '')) LIKE ? AND LOWER(COALESCE(pl.payment_mode, '')) NOT LIKE ? AND LOWER(COALESCE(pl.payment_mode, '')) NOT LIKE ?)
                     )
                THEN pl.amount ELSE 0 END), 0) AS led_cash
        FROM payments_ledger pl
        WHERE pl.order_id IN (SELECT id FROM lab_orders WHERE {where_sql})
        """,
        ledger_params,
    ).fetchone()

    if not agg_row:
        return _empty_collection_summary()

    cash_collected = float(agg_row["nolv_cash"] or 0) + float((ledger_row or {}).get("led_cash") or 0)
    online_collected = float(agg_row["nolv_online"] or 0) + float((ledger_row or {}).get("led_online") or 0)
    card_collected = float(agg_row["nolv_card"] or 0) + float((ledger_row or {}).get("led_card") or 0)

    return {
        "total_orders": int(agg_row["total_orders"] or 0),
        "paid_count": int(agg_row["paid_count"] or 0),
        "due_count": int(agg_row["due_count"] or 0),
        "total_subtotal": round(float(agg_row["total_subtotal"] or 0), 2),
        "total_discount": round(float(agg_row["total_discount"] or 0), 2),
        "total_billed": round(float(agg_row["total_billed"] or 0), 2),
        "total_collected": round(float(agg_row["total_collected"] or 0), 2),
        "total_due": round(float(agg_row["total_due"] or 0), 2),
        "cash_collected": round(cash_collected, 2),
        "online_collected": round(online_collected, 2),
        "card_collected": round(card_collected, 2),
    }


@bp.get("/api/collections")
@login_required
def list_collections():
    """Paginated billing & money collection list with fast SQL mode/balance summarization."""
    connection = get_db()
    search = request.args.get("q", "").strip()
    status_filter = request.args.get("status", "all").strip().lower()
    mode_filter = request.args.get("mode", "all").strip().lower()
    card_scope = request.args.get("card_scope", "period").strip().lower()
    date_from = request.args.get("date_from")
    date_to = request.args.get("date_to")
    tz_offset = request.args.get("tz_offset", 330)

    try:
        page = max(1, int(request.args.get("page", 1)))
    except (TypeError, ValueError):
        page = 1
    try:
        limit = max(1, min(200, int(request.args.get("limit", 100))))
    except (TypeError, ValueError):
        limit = 100

    base_where, base_params = _build_order_date_search_where(search, date_from, date_to, tz_offset)

    # 1. Build status + mode clauses safely with parameterized queries
    filtered_clauses = [base_where]
    filtered_params = list(base_params)
    _apply_status_and_mode_clauses(filtered_clauses, filtered_params, status_filter, mode_filter)
    final_where = " AND ".join(f"({c})" for c in filtered_clauses)

    # 2. Compute summary cards for either the whole selected time chunk ("period") or filtered rows ("filtered")
    has_sub_filters = (status_filter != "all" or mode_filter != "all")
    summary_where = final_where if (card_scope == "filtered" and has_sub_filters) else base_where
    summary_params = filtered_params if (card_scope == "filtered" and has_sub_filters) else base_params
    summary = _compute_sql_collection_summary(connection, summary_where, summary_params)

    # 3. Determine total matching rows (reuse summary total when no extra status/mode filters apply)
    if not has_sub_filters or (card_scope == "filtered"):
        total_matching = summary["total_orders"]
    elif status_filter in ("due", "paid") and mode_filter == "all":
        total_matching = summary["due_count"] if status_filter == "due" else summary["paid_count"]
    else:
        total_row = connection.execute(
            f"SELECT COUNT(*) AS cnt FROM lab_orders WHERE {final_where}",
            filtered_params,
        ).fetchone()
        total_matching = int(total_row["cnt"]) if total_row else 0

    offset = (page - 1) * limit
    rows = connection.execute(
        f"SELECT * FROM lab_orders WHERE {final_where} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?",
        [*filtered_params, limit, offset],
    ).fetchall()
    # Skip heavy lab_order_subtests query since ledger table only displays test codes & billing totals
    items = orders_to_dicts(connection, rows, include_subtests=False)

    return jsonify({
        "items": items,
        "total": total_matching,
        "page": page,
        "limit": limit,
        "has_more": (offset + len(items)) < total_matching,
        "summary": summary,
    }), 200


@bp.get("/api/collections/periods")
@login_required
def collections_period_breakdown():
    """Return money summaries across quick time chunks (Today, Yesterday, This Month, Last Month, All) & month-wise buckets."""
    from datetime import datetime, timedelta, timezone
    import calendar

    connection = get_db()
    search = request.args.get("q", "").strip()
    tz_offset_raw = request.args.get("tz_offset", 330)
    try:
        offset_mins = int(tz_offset_raw)
    except (TypeError, ValueError):
        offset_mins = 330

    delta = timedelta(minutes=offset_mins)
    local_now = datetime.now(timezone.utc) + delta
    today_date = local_now.date()
    yesterday_date = today_date - timedelta(days=1)
    this_month_start = today_date.replace(day=1)
    last_month_end = this_month_start - timedelta(days=1)
    last_month_start = last_month_end.replace(day=1)

    today_str = today_date.isoformat()
    yesterday_str = yesterday_date.isoformat()
    this_month_key = this_month_start.strftime("%Y-%m")
    last_month_key = last_month_start.strftime("%Y-%m")

    where_clauses = ["1=1"]
    params = []
    if search:
        q = f"%{search.lower()}%"
        where_clauses.append(
            "(LOWER(COALESCE(order_no, '')) LIKE ? OR LOWER(COALESCE(patient_name_snapshot, '')) LIKE ? OR LOWER(COALESCE(patient_code_snapshot, '')) LIKE ?)"
        )
        params.extend([q, q, q])
    where_sql = " AND ".join(where_clauses)

    rows = connection.execute(
        f"""
        SELECT id, created_at, subtotal, discount, total, paid_amount, due_amount, payment_mode, payment_status
        FROM lab_orders
        WHERE {where_sql}
        ORDER BY created_at DESC
        """,
        params,
    ).fetchall()

    ledger_by_order = {}
    if rows:
        ledger_rows = connection.execute(
            f"""
            SELECT pl.order_id, pl.amount, pl.payment_mode
            FROM payments_ledger pl
            WHERE pl.order_id IN (SELECT id FROM lab_orders WHERE {where_sql})
            """,
            params,
        ).fetchall()
        for lr in ledger_rows:
            ledger_by_order.setdefault(lr["order_id"], []).append(lr)

    periods = {
        "all": _empty_collection_summary(),
        "today": _empty_collection_summary(),
        "yesterday": _empty_collection_summary(),
        "this_month": _empty_collection_summary(),
        "last_month": _empty_collection_summary(),
    }
    months_map = {}

    def _add_to_bucket(bucket, r):
        t_val = float(r["total"] or 0)
        s_val = float(r["subtotal"] or 0)
        d_val = float(r["discount"] or 0)
        p_status = (r["payment_status"] or "Paid").lower()
        paid_val = float(r["paid_amount"]) if r["paid_amount"] is not None else (t_val if p_status == "paid" else 0.0)
        due_val = float(r["due_amount"]) if r["due_amount"] is not None else max(0.0, t_val - paid_val)

        bucket["total_orders"] += 1
        if due_val > 0.009:
            bucket["due_count"] += 1
        else:
            bucket["paid_count"] += 1
        bucket["total_subtotal"] += s_val
        bucket["total_discount"] += d_val
        bucket["total_billed"] += t_val
        bucket["total_collected"] += paid_val
        bucket["total_due"] += max(0.0, due_val)

        entries = ledger_by_order.get(r["id"])
        if entries:
            for e in entries:
                mode_key = _classify_payment_mode(e["payment_mode"])
                amt = float(e["amount"] or 0)
                if mode_key == "online":
                    bucket["online_collected"] += amt
                elif mode_key == "card":
                    bucket["card_collected"] += amt
                else:
                    bucket["cash_collected"] += amt
        elif paid_val > 0:
            mode_key = _classify_payment_mode(r["payment_mode"])
            if mode_key == "online":
                bucket["online_collected"] += paid_val
            elif mode_key == "card":
                bucket["card_collected"] += paid_val
            else:
                bucket["cash_collected"] += paid_val

    for r in rows:
        _add_to_bucket(periods["all"], r)
        raw_ts = str(r["created_at"] or "").strip()
        if not raw_ts:
            continue
        try:
            iso_clean = raw_ts.replace("Z", "+00:00")
            dt = datetime.fromisoformat(iso_clean)
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=timezone.utc)
            local_dt = dt.astimezone(timezone(delta))
            local_day = local_dt.date().isoformat()
            local_month = local_dt.strftime("%Y-%m")
        except ValueError:
            continue

        if local_day == today_str:
            _add_to_bucket(periods["today"], r)
        elif local_day == yesterday_str:
            _add_to_bucket(periods["yesterday"], r)
        if local_month == this_month_key:
            _add_to_bucket(periods["this_month"], r)
        elif local_month == last_month_key:
            _add_to_bucket(periods["last_month"], r)

        if local_month not in months_map:
            y_int, m_int = int(local_month[:4]), int(local_month[5:7])
            last_day = calendar.monthrange(y_int, m_int)[1]
            m_bucket = _empty_collection_summary()
            m_bucket["month_key"] = local_month
            m_bucket["label"] = local_dt.strftime("%b %Y")
            m_bucket["fromDate"] = f"{local_month}-01"
            m_bucket["toDate"] = f"{local_month}-{last_day:02d}"
            months_map[local_month] = m_bucket
        _add_to_bucket(months_map[local_month], r)

    money_keys = (
        "total_subtotal", "total_discount", "total_billed",
        "total_collected", "total_due", "cash_collected",
        "online_collected", "card_collected",
    )
    for b in list(periods.values()) + list(months_map.values()):
        for mk in money_keys:
            b[mk] = round(float(b[mk]), 2)

    months_list = sorted(months_map.values(), key=lambda x: x["month_key"], reverse=True)
    return jsonify({
        "periods": periods,
        "months": months_list,
    }), 200


@bp.post("/api/orders/<int:order_id>/settle-payment")
@login_required
def settle_order_payment(order_id):
    """Record a balance payment collection against a lab order."""
    from decimal import Decimal, InvalidOperation
    connection = get_db()
    row = connection.execute("SELECT * FROM lab_orders WHERE id = ?", (order_id,)).fetchone()
    if row is None:
        return api_error("Order not found.", 404)

    data = request.get_json(silent=True) or {}
    payment_mode = str(data.get("payment_mode") or "Cash").strip()
    notes = str(data.get("notes") or "Balance due settled").strip()

    try:
        amt = Decimal(str(data.get("amount", 0)))
        if not amt.is_finite() or amt <= 0:
            raise InvalidOperation
    except (InvalidOperation, ValueError, TypeError):
        return api_error("Collected amount must be greater than 0.", 400)

    total_val = Decimal(str(row["total"] or 0))
    cur_paid = Decimal(str(row["paid_amount"] if row["paid_amount"] is not None else 0))
    cur_due = Decimal(str(row["due_amount"] if row["due_amount"] is not None else max(Decimal("0.00"), total_val - cur_paid)))

    if amt > cur_due + Decimal("0.01"):
        return api_error(f"Collected amount cannot exceed due balance ({cur_due}).", 400)

    new_paid = min(total_val, cur_paid + amt)
    new_due = max(Decimal("0.00"), total_val - new_paid)
    new_status = "Paid" if new_due == Decimal("0.00") else "Partial"
    now = utc_now()

    try:
        connection.execute(
            """
            INSERT INTO payments_ledger (order_id, amount, payment_mode, notes, created_at)
            VALUES (?, ?, ?, ?, ?)
            """,
            (order_id, str(amt), payment_mode, notes, now),
        )
        # Update order payment mode if it was pay-later or unpaid before
        updated_mode = payment_mode if "pay later" in (row["payment_mode"] or "").lower() or cur_paid == 0 else row["payment_mode"]
        connection.execute(
            """
            UPDATE lab_orders
            SET paid_amount = ?, due_amount = ?, payment_status = ?, payment_mode = ?
            WHERE id = ?
            """,
            (str(new_paid), str(new_due), new_status, updated_mode, order_id),
        )
        connection.commit()
        updated_row = connection.execute("SELECT * FROM lab_orders WHERE id = ?", (order_id,)).fetchone()
        return jsonify({
            "message": "Balance payment recorded successfully.",
            "order": order_to_dict(connection, updated_row),
        }), 200
    except sqlite3.Error:
        connection.rollback()
        current_app.logger.exception("Balance settlement failed")
        return api_error("Could not record payment settlement.", 500)


@bp.get("/api/samples")
@login_required
def list_samples_queue():
    """Paginated sample & tube collection queue with SQL status counts."""
    connection = get_db()
    search = request.args.get("q", "").strip()
    status_filter = request.args.get("status", "all").strip().lower()
    date_from = request.args.get("date_from")
    date_to = request.args.get("date_to")
    tz_offset = request.args.get("tz_offset", 330)

    try:
        page = max(1, int(request.args.get("page", 1)))
    except (TypeError, ValueError):
        page = 1
    try:
        limit = max(1, min(200, int(request.args.get("limit", 100))))
    except (TypeError, ValueError):
        limit = 100

    base_where, base_params = _build_order_date_search_where(search, date_from, date_to, tz_offset)

    counts_row = connection.execute(
        f"""
        SELECT
            COUNT(*) AS all_cnt,
            SUM(CASE WHEN sample_collected = 1 THEN 1 ELSE 0 END) AS collected_cnt
        FROM lab_orders
        WHERE {base_where}
        """,
        base_params,
    ).fetchone()

    all_cnt = int(counts_row["all_cnt"] or 0) if counts_row else 0
    collected_cnt = int(counts_row["collected_cnt"] or 0) if counts_row else 0
    pending_cnt = max(0, all_cnt - collected_cnt)
    counts = {"all": all_cnt, "pending": pending_cnt, "collected": collected_cnt}

    status_where = base_where
    total_matching = all_cnt
    if status_filter == "collected":
        status_where = f"({base_where}) AND sample_collected = 1"
        total_matching = collected_cnt
    elif status_filter == "pending":
        status_where = f"({base_where}) AND sample_collected = 0"
        total_matching = pending_cnt

    offset = (page - 1) * limit
    rows = connection.execute(
        f"SELECT * FROM lab_orders WHERE {status_where} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?",
        [*base_params, limit, offset],
    ).fetchall()
    # Skip heavy lab_order_subtests query since sample queue only needs order, patient, tests & specimens
    items = orders_to_dicts(connection, rows, include_subtests=False)

    return jsonify({
        "items": items,
        "total": total_matching,
        "page": page,
        "limit": limit,
        "has_more": (offset + len(items)) < total_matching,
        "counts": counts,
    }), 200


