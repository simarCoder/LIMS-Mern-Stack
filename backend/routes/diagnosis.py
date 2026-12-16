from flask import Blueprint, current_app, g, jsonify, request, session
import sqlite3
from database import get_db
from services.auth_middleware import login_required, role_required
from services.common import api_error, utc_now, local_date_range_to_utc_bounds
from services.orders_service import order_to_dict, orders_to_dicts
from services.lis_service import get_latest_cbc_report_context
from services.tests_service import validate_reference_range

bp = Blueprint("diagnosis", __name__)

_HAS_ENTERED_SUBTEST_SQL = """
EXISTS (
    SELECT 1 FROM lab_order_items i
    JOIN lab_order_subtests s ON s.order_item_id = i.id
    WHERE i.order_id = lab_orders.id
      AND LOWER(COALESCE(s.type_snapshot, '')) != 'heading'
      AND COALESCE(TRIM(s.result_value), '') != ''
)
"""

_VERIFIED_SUBTESTS_ALL_SQL = """
EXISTS (
    SELECT 1 FROM lab_order_items i
    JOIN lab_order_subtests s ON s.order_item_id = i.id
    WHERE i.order_id = lab_orders.id
      AND LOWER(COALESCE(s.type_snapshot, '')) != 'heading'
) AND NOT EXISTS (
    SELECT 1 FROM lab_order_items i
    JOIN lab_order_subtests s ON s.order_item_id = i.id
    WHERE i.order_id = lab_orders.id
      AND LOWER(COALESCE(s.type_snapshot, '')) != 'heading'
      AND COALESCE(s.result_status, 'Pending') != 'Verified'
)
"""


def _build_diagnosis_filters(search, date_from, date_to, tz_offset):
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
                OR EXISTS (
                    SELECT 1 FROM lab_order_items it
                    WHERE it.order_id = lab_orders.id
                      AND LOWER(COALESCE(it.test_name_snapshot, '')) LIKE ?
                )
            )"""
        )
        params.extend([q, q, q, q])

    return " AND ".join(where), params


@bp.get("/api/diagnosis/orders")
@login_required
def list_diagnosis_orders():
    """List orders for clinical diagnosis with SQL search, date filter, status, and pagination."""
    connection = get_db()
    search = request.args.get("search", "").strip()
    status_filter = request.args.get("status", "all").strip().lower()

    if request.args.get("paginated") == "1":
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

        base_where, base_params = _build_diagnosis_filters(search, date_from, date_to, tz_offset)

        is_verified_expr = f"(order_status = 'Verified' OR ({_VERIFIED_SUBTESTS_ALL_SQL}))"
        is_in_progress_expr = f"(NOT {is_verified_expr} AND {_HAS_ENTERED_SUBTEST_SQL})"

        counts_row = connection.execute(
            f"""
            SELECT
                COUNT(*) AS all_cnt,
                SUM(CASE WHEN {is_verified_expr} THEN 1 ELSE 0 END) AS verified_cnt,
                SUM(CASE WHEN {is_in_progress_expr} THEN 1 ELSE 0 END) AS in_progress_cnt
            FROM lab_orders
            WHERE {base_where}
            """,
            base_params,
        ).fetchone()

        all_cnt = int(counts_row["all_cnt"] or 0) if counts_row else 0
        verified_cnt = int(counts_row["verified_cnt"] or 0) if counts_row else 0
        in_progress_cnt = int(counts_row["in_progress_cnt"] or 0) if counts_row else 0
        pending_cnt = max(0, all_cnt - verified_cnt - in_progress_cnt)

        counts = {
            "all": all_cnt,
            "pending": pending_cnt,
            "in_progress": in_progress_cnt,
            "verified": verified_cnt,
        }

        status_where = base_where
        if status_filter == "verified":
            status_where = f"({base_where}) AND ({is_verified_expr})"
            total_for_status = verified_cnt
        elif status_filter in {"in_progress", "in progress"}:
            status_where = f"({base_where}) AND ({is_in_progress_expr})"
            total_for_status = in_progress_cnt
        elif status_filter == "pending":
            status_where = f"({base_where}) AND NOT ({is_verified_expr}) AND NOT ({is_in_progress_expr})"
            total_for_status = pending_cnt
        else:
            total_for_status = all_cnt

        offset = (page - 1) * limit
        rows = connection.execute(
            f"""
            SELECT lab_orders.*,
                CASE
                    WHEN {is_verified_expr} THEN 'Verified'
                    WHEN {is_in_progress_expr} THEN 'In Progress'
                    ELSE 'Pending'
                END AS computed_clinical_status
            FROM lab_orders
            WHERE {status_where}
            ORDER BY created_at DESC, id DESC
            LIMIT ? OFFSET ?
            """,
            [*base_params, limit, offset],
        ).fetchall()
        # Queue view only needs patient, test codes, and status; full sub_tests load on open via /api/diagnosis/orders/:id
        orders = orders_to_dicts(connection, rows, include_subtests=False)
        for o, row in zip(orders, rows):
            computed_status = row["computed_clinical_status"] if "computed_clinical_status" in row.keys() else None
            if computed_status:
                o["order_status"] = computed_status
        return jsonify({
            "items": orders,
            "total": total_for_status,
            "page": page,
            "limit": limit,
            "has_more": (offset + len(orders)) < total_for_status,
            "counts": counts,
        }), 200

    rows = connection.execute(
        "SELECT * FROM lab_orders ORDER BY created_at DESC, id DESC LIMIT 200"
    ).fetchall()

    orders = orders_to_dicts(connection, rows)
    search_lower = search.lower()

    if search_lower:
        orders = [
            o for o in orders
            if (
                search_lower in (o.get("order_no") or "").lower()
                or search_lower in (o.get("patient", {}).get("patient_name") or "").lower()
                or search_lower in (o.get("patient", {}).get("patientId") or "").lower()
                or any(search_lower in (item.get("ht_name") or "").lower() for item in o.get("items", []))
            )
        ]

    if status_filter in {"pending", "in_progress", "in progress", "verified"}:
        target = "In Progress" if status_filter in {"in_progress", "in progress"} else status_filter.capitalize()
        orders = [o for o in orders if (o.get("order_status") or "Pending") == target]

    return jsonify(orders)


@bp.get("/api/diagnosis/orders/<int:order_id>")
@login_required
def get_diagnosis_order(order_id):
    """Retrieve full diagnostic details for a specific order."""
    connection = get_db()
    row = connection.execute(
        "SELECT * FROM lab_orders WHERE id = ?", (order_id,)
    ).fetchone()
    if row is None:
        return api_error("Diagnostic order not found.", 404)
    order_dict = order_to_dict(connection, row)
    lis_cbc = get_latest_cbc_report_context(connection, order_dict["id"])
    if lis_cbc is not None:
        order_dict["lis_cbc"] = lis_cbc
    return jsonify(order_dict)


@bp.get("/api/diagnosis/patient/<int:patient_id>")
@login_required
def get_diagnosis_by_patient(patient_id):
    """Retrieve full diagnostic details for a specific patient's latest order."""
    connection = get_db()
    row = connection.execute(
        "SELECT * FROM lab_orders WHERE patient_record_id = ? ORDER BY id DESC LIMIT 1",
        (patient_id,),
    ).fetchone()
    if row is None:
        return api_error("No diagnostic laboratory order found for this patient.", 404)
    order_dict = order_to_dict(connection, row)
    lis_cbc = get_latest_cbc_report_context(connection, order_dict["id"])
    if lis_cbc is not None:
        order_dict["lis_cbc"] = lis_cbc
    return jsonify(order_dict)


@bp.put("/api/diagnosis/orders/<int:order_id>/results")
@login_required
def update_diagnosis_order_results(order_id):
    """Batch-save sub-test results, doctor remarks, and diagnostic progress."""
    connection = get_db()
    row = connection.execute(
        "SELECT * FROM lab_orders WHERE id = ?", (order_id,)
    ).fetchone()
    if row is None:
        return api_error("Order not found.", 404)

    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return api_error("A valid JSON object is required.")

    sub_tests = data.get("sub_tests", [])
    doctor_remarks = data.get("doctor_remarks")

    try:
        now = utc_now()
        # 1. Update individual sub-tests
        if isinstance(sub_tests, list):
            for st in sub_tests:
                st_id = st.get("id")
                if not st_id:
                    continue
                val = str(st.get("result_value", "") or "").strip()
                notes = str(st.get("result_notes", "") or "").strip() or None
                ref_ranges = st.get("st_ref_ranges")
                unit = st.get("st_unit")
                st_status = st.get("result_status", "Entered" if val else "Pending")
                if st_status not in {"Pending", "Entered", "Verified"}:
                    st_status = "Entered" if val else "Pending"

                updates = ["result_value = ?", "result_notes = ?", "result_status = ?", "updated_at = ?"]
                params = [val, notes, st_status, now]
                if ref_ranges is not None:
                    cleaned_ref = validate_reference_range(ref_ranges, label="Reference range")
                    updates.append("ref_ranges_snapshot = ?")
                    params.append(cleaned_ref)
                if unit is not None:
                    updates.append("unit_snapshot = ?")
                    params.append(str(unit).strip())
                params.append(st_id)

                connection.execute(
                    f"UPDATE lab_order_subtests SET {', '.join(updates)} WHERE id = ?",
                    params,
                )

        # 2. Update order-level doctor remarks and order_status
        if doctor_remarks is not None:
            connection.execute(
                "UPDATE lab_orders SET doctor_remarks = ? WHERE id = ?",
                (str(doctor_remarks).strip(), order_id),
            )
        if row["order_status"] != "Verified":
            has_entered = connection.execute(
                f"SELECT 1 FROM lab_orders WHERE id = ? AND ({_HAS_ENTERED_SUBTEST_SQL})",
                (order_id,),
            ).fetchone()
            next_order_status = "In Progress" if has_entered else "Pending"
            connection.execute(
                "UPDATE lab_orders SET order_status = ? WHERE id = ? AND order_status != 'Verified'",
                (next_order_status, order_id),
            )

        connection.commit()
        updated_row = connection.execute("SELECT * FROM lab_orders WHERE id = ?", (order_id,)).fetchone()
        order_dict = order_to_dict(connection, updated_row)
        lis_cbc = get_latest_cbc_report_context(connection, order_dict["id"])
        if lis_cbc is not None:
            order_dict["lis_cbc"] = lis_cbc
        return jsonify({
            "message": "Diagnostic results saved successfully.",
            "order": order_dict,
        }), 200
    except ValueError as exc:
        connection.rollback()
        return api_error(str(exc), 400)
    except (sqlite3.Error, Exception) as exc:
        connection.rollback()
        current_app.logger.exception("Diagnostic results batch update failed")
        return api_error("Could not save diagnostic results.", 500)


@bp.post("/api/diagnosis/orders/<int:order_id>/sync-catalogue")
@login_required
def sync_diagnosis_order_catalogue(order_id):
    """Synchronize an order's tests, parameters, and reference ranges with current catalogue."""
    from services.tests_service import propagate_catalogue_changes_to_orders
    connection = get_db()
    row = connection.execute("SELECT * FROM lab_orders WHERE id = ?", (order_id,)).fetchone()
    if row is None:
        return api_error("Order not found.", 404)

    items = connection.execute(
        "SELECT head_test_id, test_code_snapshot FROM lab_order_items WHERE order_id = ?",
        (order_id,),
    ).fetchall()
    for it in items:
        propagate_catalogue_changes_to_orders(connection, it["head_test_id"], it["test_code_snapshot"])
    connection.commit()

    updated_row = connection.execute("SELECT * FROM lab_orders WHERE id = ?", (order_id,)).fetchone()
    order_dict = order_to_dict(connection, updated_row)
    lis_cbc = get_latest_cbc_report_context(connection, order_dict["id"])
    if lis_cbc is not None:
        order_dict["lis_cbc"] = lis_cbc
    return jsonify({
        "message": "Reference ranges and test parameters synchronized with catalogue.",
        "order": order_dict,
    }), 200


@bp.post("/api/diagnosis/orders/<int:order_id>/verify")
@role_required(["admin", "developer"])
def verify_diagnosis_order(order_id):
    """Sign-off and verify all sub-tests for an order, marking it ready for printing."""
    connection = get_db()
    row = connection.execute(
        "SELECT * FROM lab_orders WHERE id = ?", (order_id,)
    ).fetchone()
    if row is None:
        return api_error("Order not found.", 404)

    try:
        now = utc_now()
        user_obj = getattr(g, "current_user", None) or {}
        verifier = user_obj.get("display_name") or user_obj.get("username") or session.get("username", "Staff Pathologist")

        # Mark all sub-tests under this order's items as Verified
        connection.execute(
            """
            UPDATE lab_order_subtests
            SET result_status = 'Verified', updated_at = ?
            WHERE order_item_id IN (SELECT id FROM lab_order_items WHERE order_id = ?)
            """,
            (now, order_id),
        )

        # Update order status
        connection.execute(
            """
            UPDATE lab_orders
            SET order_status = 'Verified', verified_by = ?, verified_at = ?
            WHERE id = ?
            """,
            (verifier, now, order_id),
        )

        connection.commit()
        updated_row = connection.execute("SELECT * FROM lab_orders WHERE id = ?", (order_id,)).fetchone()
        order_dict = order_to_dict(connection, updated_row)
        lis_cbc = get_latest_cbc_report_context(connection, order_dict["id"])
        if lis_cbc is not None:
            order_dict["lis_cbc"] = lis_cbc
        return jsonify({
            "message": "Diagnostic report verified and signed off.",
            "order": order_dict,
        }), 200
    except (sqlite3.Error, Exception) as exc:
        connection.rollback()
        current_app.logger.exception("Order verification failed")
        return api_error("Could not verify diagnostic order.", 500)


@bp.put("/api/order-subtests/<int:row_id>/result")
@login_required
def save_subtest_result(row_id):
    connection = get_db()
    row = connection.execute(
        "SELECT id FROM lab_order_subtests WHERE id = ?", (row_id,)
    ).fetchone()
    if row is None:
        return api_error("Ordered sub-test not found.", 404)
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return api_error("A valid JSON object is required.")
    value = data.get("result_value", "")
    notes = data.get("result_notes", "")
    status_value = data.get("result_status", "Pending")
    if value is None:
        value = ""
    if notes is None:
        notes = ""
    if not isinstance(value, str) or len(value) > 5000:
        return api_error("Result value must be text (maximum 5000 characters).")
    if not isinstance(notes, str) or len(notes) > 10000:
        return api_error("Result notes must be text (maximum 10000 characters).")
    if status_value not in {"Pending", "Entered", "Verified"}:
        return api_error("Result status must be Pending, Entered, or Verified.")
    try:
        connection.execute(
            """
            UPDATE lab_order_subtests
            SET result_value = ?, result_notes = ?, result_status = ?, updated_at = ?
            WHERE id = ?
            """,
            (value.strip(), notes.strip() or None, status_value, utc_now(), row_id),
        )
        parent_row = connection.execute(
            """
            SELECT o.id, o.order_status
            FROM lab_orders o
            JOIN lab_order_items i ON i.order_id = o.id
            JOIN lab_order_subtests s ON s.order_item_id = i.id
            WHERE s.id = ?
            LIMIT 1
            """,
            (row_id,),
        ).fetchone()
        if parent_row and parent_row["order_status"] != "Verified":
            has_entered = connection.execute(
                f"SELECT 1 FROM lab_orders WHERE id = ? AND ({_HAS_ENTERED_SUBTEST_SQL})",
                (parent_row["id"],),
            ).fetchone()
            next_status = "In Progress" if has_entered else "Pending"
            connection.execute(
                "UPDATE lab_orders SET order_status = ? WHERE id = ? AND order_status != 'Verified'",
                (next_status, parent_row["id"]),
            )
        connection.commit()
        return jsonify({"message": "Result saved."})
    except sqlite3.Error:
        connection.rollback()
        current_app.logger.exception("Result save failed")
        return api_error("Could not save the result.", 500)
