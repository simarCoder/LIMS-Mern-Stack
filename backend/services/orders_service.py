"""Order creation and serialization with immutable patient/test snapshots."""
import json
from decimal import Decimal, InvalidOperation
from .common import parse_int, utc_now


def _assemble_order_dict(order_row, patient, item_dicts):
    """Assemble an order response dictionary from preloaded patient and item trees."""
    keys = order_row.keys() if hasattr(order_row, "keys") else []
    sample_collected = bool(order_row["sample_collected"]) if "sample_collected" in keys else False

    specimens_raw = order_row["specimens_data"] if "specimens_data" in keys else None
    specimens = []
    if specimens_raw:
        try:
            specimens = json.loads(specimens_raw) if isinstance(specimens_raw, str) else specimens_raw
        except Exception:
            specimens = []

    payment_mode = order_row["payment_mode"] if "payment_mode" in keys else "Cash"
    payment_status = order_row["payment_status"] if "payment_status" in keys else "Paid"
    doctor_remarks = (order_row["doctor_remarks"] or "") if "doctor_remarks" in keys else ""
    verified_by = order_row["verified_by"] if "verified_by" in keys else None
    verified_at = order_row["verified_at"] if "verified_at" in keys else None

    total_val = float(order_row["total"] or 0)
    if "paid_amount" in keys and order_row["paid_amount"] is not None:
        paid_amount = float(order_row["paid_amount"])
    else:
        paid_amount = total_val if (payment_status or "").lower() == "paid" else 0.0

    if "due_amount" in keys and order_row["due_amount"] is not None:
        due_amount = float(order_row["due_amount"])
    else:
        due_amount = max(0.0, total_val - paid_amount)

    # Compute overall diagnostic status from reportable sub-tests (excluding Headings)
    raw_status = (order_row["order_status"] or "Pending") if "order_status" in keys else "Pending"
    all_subtests = [
        st
        for it in item_dicts
        for st in it.get("sub_tests", [])
        if (st.get("st_type") or "").strip().lower() != "heading"
    ]
    if all_subtests:
        if all(st.get("result_status") == "Verified" for st in all_subtests):
            computed_status = "Verified"
        elif any(bool(st.get("result_value")) for st in all_subtests):
            computed_status = "In Progress"
        else:
            computed_status = "Pending"
        clinical_status = raw_status if raw_status == "Verified" else computed_status
    else:
        clinical_status = raw_status

    return {
        "id": order_row["id"],
        "order_no": order_row["order_no"],
        "created_at": order_row["created_at"],
        "patient": patient,
        "subtotal": float(order_row["subtotal"] or 0),
        "discount": float(order_row["discount"] or 0),
        "total": total_val,
        "paid_amount": paid_amount,
        "due_amount": due_amount,
        "sample_collected": sample_collected,
        "payment_mode": payment_mode or "Cash",
        "payment_status": payment_status or "Paid",
        "doctor_remarks": doctor_remarks,
        "verified_by": verified_by,
        "verified_at": verified_at,
        "order_status": clinical_status,
        "referring_doctor_id": order_row["referring_doctor_id"] if "referring_doctor_id" in keys else None,
        "referring_doctor_name": (order_row["referring_doctor_name"] or "") if "referring_doctor_name" in keys else "",
        "referring_commission_pct": float(order_row["referring_commission_pct"] or 0) if "referring_commission_pct" in keys else 0.0,
        "referring_commission_amt": float(order_row["referring_commission_amt"] or 0) if "referring_commission_amt" in keys else 0.0,
        "specimens": specimens,
        "items": item_dicts,
    }


def orders_to_dicts(connection, order_rows, include_subtests=True):
    """Batch-serialize multiple lab_orders in 2–3 bulk queries instead of N+1 loops."""
    if not order_rows:
        return []

    from .patients_service import patient_to_dict

    order_ids = [row["id"] for row in order_rows]
    patient_ids = list({row["patient_record_id"] for row in order_rows if row["patient_record_id"] is not None})

    # 1. Batch fetch patients
    patients_by_id = {}
    if patient_ids:
        p_placeholders = ",".join("?" for _ in patient_ids)
        p_rows = connection.execute(
            f"SELECT * FROM patients WHERE id IN ({p_placeholders})",
            patient_ids,
        ).fetchall()
        for p_row in p_rows:
            patients_by_id[p_row["id"]] = patient_to_dict(p_row)

    # 2. Batch fetch order items
    o_placeholders = ",".join("?" for _ in order_ids)
    all_items = connection.execute(
        f"SELECT * FROM lab_order_items WHERE order_id IN ({o_placeholders}) ORDER BY id",
        order_ids,
    ).fetchall()

    # Batch fetch head_tests metadata (interpretation, configured specimen tube, notes)
    ht_meta_by_id = {}
    head_test_ids = list({it["head_test_id"] for it in all_items if it["head_test_id"] is not None})
    if head_test_ids:
        ht_ph = ",".join("?" for _ in head_test_ids)
        ht_rows = connection.execute(
            f"SELECT head_test_id, ht_interpretation, ht_specimen_type, ht_notes FROM head_tests WHERE head_test_id IN ({ht_ph})",
            head_test_ids,
        ).fetchall()
        for hr in ht_rows:
            ht_meta_by_id[hr["head_test_id"]] = hr

    # 3. Batch fetch sub-test results for all items (optional for summary/ledger views)
    subtests_by_item_id = {}
    item_ids = [item["id"] for item in all_items] if include_subtests else []
    if item_ids:
        i_placeholders = ",".join("?" for _ in item_ids)
        all_subtests = connection.execute(
            f"""
            SELECT id, order_item_id, sub_test_id, name_snapshot, type_snapshot, unit_snapshot,
                   method_snapshot, default_value_snapshot, ref_ranges_snapshot,
                   interpretation_snapshot, formula_snapshot, print_seq, result_value, result_notes,
                   result_status, updated_at
            FROM lab_order_subtests
            WHERE order_item_id IN ({i_placeholders})
            ORDER BY print_seq, id
            """,
            item_ids,
        ).fetchall()
        for st in all_subtests:
            subtests_by_item_id.setdefault(st["order_item_id"], []).append(
                {
                    "id": st["id"],
                    "sub_test_id": st["sub_test_id"],
                    "st_name": st["name_snapshot"],
                    "st_type": st["type_snapshot"] or "",
                    "st_unit": st["unit_snapshot"] or "",
                    "st_method": st["method_snapshot"] or "",
                    "st_default_value": st["default_value_snapshot"] or "",
                    "st_ref_ranges": st["ref_ranges_snapshot"] or "",
                    "st_interpretation": st["interpretation_snapshot"] or "",
                    "st_formula": st["formula_snapshot"] or "",
                    "st_print_seq": st["print_seq"],
                    "result_value": st["result_value"] or "",
                    "result_notes": st["result_notes"] or "",
                    "result_status": st["result_status"] or "Pending",
                    "updated_at": st["updated_at"],
                }
            )

    items_by_order_id = {}
    for item in all_items:
        ht_meta = ht_meta_by_id.get(item["head_test_id"])
        items_by_order_id.setdefault(item["order_id"], []).append(
            {
                "id": item["id"],
                "head_test_id": item["head_test_id"],
                "ht_code": item["test_code_snapshot"],
                "ht_name": item["test_name_snapshot"],
                "ht_heading": item["test_heading_snapshot"] or "",
                "ht_interpretation": (ht_meta["ht_interpretation"] if ht_meta else "") or "",
                "ht_specimen_type": (ht_meta["ht_specimen_type"] if ht_meta else "") or "",
                "ht_notes": (ht_meta["ht_notes"] if ht_meta else "") or "",
                "unit_price": float(item["unit_price"] or 0),
                "sub_tests": subtests_by_item_id.get(item["id"], []),
            }
        )

    results = []
    for order_row in order_rows:
        pid = order_row["patient_record_id"]
        patient = patients_by_id.get(pid) or {
            "id": pid,
            "patientId": order_row["patient_code_snapshot"] or "",
            "patient_name": order_row["patient_name_snapshot"],
            "patient_age": order_row["patient_age_snapshot"] or "",
            "patient_gender": order_row["patient_gender_snapshot"] or "",
        }
        results.append(
            _assemble_order_dict(
                order_row,
                patient,
                items_by_order_id.get(order_row["id"], []),
            )
        )
    return results


def order_to_dict(connection, order_row):
    if order_row is None:
        return None
    return orders_to_dicts(connection, [order_row])[0]

def _resolve_referring_doctor(connection, referring_doctor_id, referring_doctor_name, net_total):
    """Resolve referring doctor snapshot and commission amount from master directory."""
    doc_id = None
    doc_name = str(referring_doctor_name or "").strip() or None
    comm_pct = Decimal("0.00")

    if referring_doctor_id not in (None, "", 0, "0"):
        doc_id = parse_int(referring_doctor_id, "Referring Doctor ID", 1)
        doc_row = connection.execute(
            "SELECT * FROM referring_doctors WHERE doctor_id = ?", (doc_id,)
        ).fetchone()
        if doc_row is not None:
            doc_name = doc_row["doctor_name"]
            comm_pct = Decimal(str(doc_row["commission_pct"] or 0))
        else:
            doc_id = None

    comm_amt = ((net_total * comm_pct) / Decimal("100")).quantize(Decimal("0.01"))
    return doc_id, doc_name, comm_pct, comm_amt


def create_order_for_patient(
    connection,
    patient_row,
    test_ids,
    raw_discount,
    sample_collected=False,
    payment_mode="Cash",
    payment_status="Paid",
    paid_amount=None,
    test_rates=None,
    referring_doctor_id=None,
    referring_doctor_name=None,
):
    if not isinstance(test_ids, list) or not test_ids:
        raise ValueError("Select at least one head test.")
    normalized_ids = [parse_int(value, "Test ID", 1) for value in test_ids]
    if len(set(normalized_ids)) != len(normalized_ids):
        raise ValueError("A head test cannot be selected more than once.")

    try:
        discount = Decimal(str(raw_discount if raw_discount is not None else 0))
        if not discount.is_finite() or discount < 0:
            raise InvalidOperation
    except (InvalidOperation, ValueError, TypeError):
        raise ValueError("Discount must be a valid non-negative amount.")

    placeholders = ",".join("?" for _ in normalized_ids)
    rows = connection.execute(
        f"""
        SELECT ht.*
        FROM head_tests ht
        JOIN status s ON s.status_id = ht.ht_status
        WHERE ht.head_test_id IN ({placeholders})
          AND lower(s.status) = 'active'
        """,
        normalized_ids,
    ).fetchall()
    by_id = {row["head_test_id"]: row for row in rows}
    if len(by_id) != len(normalized_ids):
        raise ValueError("One or more selected head tests are unavailable or inactive.")

    test_rates_map = test_rates if isinstance(test_rates, dict) else {}
    ordered_tests = [by_id[test_id] for test_id in normalized_ids]

    # Calculate subtotal using custom rate if provided, else catalog rate
    subtotal = Decimal("0.00")
    for test in ordered_tests:
        tid = test["head_test_id"]
        custom_rate = test_rates_map.get(tid) or test_rates_map.get(str(tid))
        if custom_rate is not None:
            subtotal += Decimal(str(custom_rate))
        else:
            subtotal += Decimal(str(test["ht_amount"] or 0))

    if discount > subtotal:
        raise ValueError("Discount cannot exceed the subtotal.")
    total = subtotal - discount

    # Calculate paid and due amounts
    if paid_amount is not None:
        try:
            paid = Decimal(str(paid_amount))
            if paid < 0:
                paid = Decimal("0.00")
        except Exception:
            paid = total
    else:
        if (payment_status or "").lower() in {"pending", "unpaid"}:
            paid = Decimal("0.00")
        else:
            paid = total

    due = max(Decimal("0.00"), total - paid)

    if due == Decimal("0.00"):
        actual_payment_status = "Paid"
    elif paid > Decimal("0.00"):
        actual_payment_status = "Partial"
    else:
        actual_payment_status = "Pending"

    patient_code = patient_row["patient_id"]
    patient_name = f'{patient_row["honorific_title"] or ""} {patient_row["patient_name"]}'.strip()
    patient_age = f'{patient_row["patient_age"]} {patient_row["patient_age_type"]}'
    patient_gender = patient_row["patient_gender"]
    created_at = utc_now()

    sample_collected_val = 1 if sample_collected in {True, 1, "1", "true", "True"} else 0
    ref_doc_id, ref_doc_name, ref_comm_pct, ref_comm_amt = _resolve_referring_doctor(
        connection, referring_doctor_id, referring_doctor_name, total
    )

    cursor = connection.execute(
        """
        INSERT INTO lab_orders (
            order_no, patient_record_id, patient_code_snapshot, patient_name_snapshot,
            patient_age_snapshot, patient_gender_snapshot, subtotal, discount, total,
            paid_amount, due_amount,
            sample_collected, payment_mode, payment_status,
            referring_doctor_id, referring_doctor_name, referring_commission_pct, referring_commission_amt,
            created_at
        ) VALUES (NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            patient_row["id"], patient_code, patient_name, patient_age,
            patient_gender, str(subtotal), str(discount), str(total),
            str(paid), str(due),
            sample_collected_val, payment_mode or "Cash", actual_payment_status,
            ref_doc_id, ref_doc_name, str(ref_comm_pct), str(ref_comm_amt),
            created_at,
        ),
    )
    order_id = cursor.lastrowid
    order_no = f"R{order_id}"
    connection.execute("UPDATE lab_orders SET order_no = ? WHERE id = ?", (order_no, order_id))

    if paid > Decimal("0.00"):
        connection.execute(
            """
            INSERT INTO payments_ledger (order_id, amount, payment_mode, notes, created_at)
            VALUES (?, ?, ?, 'Initial registration payment', ?)
            """,
            (order_id, str(paid), payment_mode or "Cash", created_at),
        )

    for test in ordered_tests:
        tid = test["head_test_id"]
        custom_rate = test_rates_map.get(tid) or test_rates_map.get(str(tid))
        unit_price = Decimal(str(custom_rate)) if custom_rate is not None else Decimal(str(test["ht_amount"] or 0))

        item_cursor = connection.execute(
            """
            INSERT INTO lab_order_items (
                order_id, head_test_id, test_code_snapshot, test_name_snapshot,
                test_heading_snapshot, unit_price
            ) VALUES (?, ?, ?, ?, ?, ?)
            """,
            (
                order_id, test["head_test_id"], test["ht_code"], test["ht_name"],
                test["ht_heading"], str(unit_price),
            ),
        )
        item_id = item_cursor.lastrowid
        sub_tests = connection.execute(
            """
            SELECT * FROM sub_tests WHERE ht_code = ?
            ORDER BY st_print_seq, sub_test_id
            """,
            (test["ht_code"],),
        ).fetchall()
        for sub_test in sub_tests:
            connection.execute(
                """
                INSERT INTO lab_order_subtests (
                    order_item_id, sub_test_id, name_snapshot, type_snapshot,
                    unit_snapshot, method_snapshot, default_value_snapshot,
                    ref_ranges_snapshot, interpretation_snapshot, formula_snapshot,
                    print_seq, result_status
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending')
                """,
                (
                    item_id, sub_test["sub_test_id"], sub_test["st_name"],
                    sub_test["st_type"], sub_test["st_unit"], sub_test["st_method"],
                    sub_test["st_default_value"], sub_test["st_ref_ranges"],
                    sub_test["st_interpretation"], sub_test["st_formula"],
                    sub_test["st_print_seq"],
                ),
            )
    return order_to_dict(connection, connection.execute(
        "SELECT * FROM lab_orders WHERE id = ?", (order_id,)
    ).fetchone())


def sync_order_for_patient(
    connection,
    patient_row,
    test_ids,
    raw_discount,
    sample_collected=False,
    payment_mode="Cash",
    payment_status="Paid",
    paid_amount=None,
    test_rates=None,
    referring_doctor_id=None,
    referring_doctor_name=None,
):
    """Update or create the patient's lab order with new tests, discount, payment mode, and referring doctor."""
    existing_order = connection.execute(
        "SELECT * FROM lab_orders WHERE patient_record_id = ? ORDER BY id DESC LIMIT 1",
        (patient_row["id"],),
    ).fetchone()

    if existing_order is None:
        if test_ids and len(test_ids) > 0:
            return create_order_for_patient(
                connection, patient_row, test_ids, raw_discount,
                sample_collected=sample_collected,
                payment_mode=payment_mode,
                payment_status=payment_status,
                paid_amount=paid_amount,
                test_rates=test_rates,
                referring_doctor_id=referring_doctor_id,
                referring_doctor_name=referring_doctor_name,
            )
        return None

    order_id = existing_order["id"]

    if not test_ids or len(test_ids) == 0:
        # Wipe line items if all tests were removed
        connection.execute("DELETE FROM lab_order_items WHERE order_id = ?", (order_id,))
        connection.execute(
            """
            UPDATE lab_orders
            SET subtotal = 0, discount = 0, total = 0, paid_amount = 0, due_amount = 0,
                payment_mode = ?, payment_status = ?
            WHERE id = ?
            """,
            (payment_mode or "Cash", payment_status or "Paid", order_id),
        )
        return order_to_dict(connection, connection.execute(
            "SELECT * FROM lab_orders WHERE id = ?", (order_id,)
        ).fetchone())

    # Tests provided: validate and rebuild line items
    normalized_ids = [parse_int(value, "Test ID", 1) for value in test_ids]
    placeholders = ",".join("?" for _ in normalized_ids)
    rows = connection.execute(
        f"""
        SELECT ht.*
        FROM head_tests ht
        JOIN status s ON s.status_id = ht.ht_status
        WHERE ht.head_test_id IN ({placeholders})
          AND lower(s.status) = 'active'
        """,
        normalized_ids,
    ).fetchall()
    by_id = {row["head_test_id"]: row for row in rows}
    if len(by_id) != len(normalized_ids):
        raise ValueError("One or more selected head tests are unavailable or inactive.")

    test_rates_map = test_rates if isinstance(test_rates, dict) else {}
    ordered_tests = [by_id[test_id] for test_id in normalized_ids]

    discount = Decimal(str(raw_discount if raw_discount is not None else 0))
    subtotal = Decimal("0.00")
    for test in ordered_tests:
        tid = test["head_test_id"]
        custom_rate = test_rates_map.get(tid) or test_rates_map.get(str(tid))
        if custom_rate is not None:
            subtotal += Decimal(str(custom_rate))
        else:
            subtotal += Decimal(str(test["ht_amount"] or 0))

    if discount > subtotal:
        raise ValueError("Discount cannot exceed the subtotal.")
    total = subtotal - discount

    if paid_amount is not None:
        try:
            paid = Decimal(str(paid_amount))
            if paid < 0:
                paid = Decimal("0.00")
        except Exception:
            paid = total
    else:
        if (payment_status or "").lower() in {"pending", "unpaid"}:
            paid = Decimal("0.00")
        else:
            paid = total

    due = max(Decimal("0.00"), total - paid)

    if due == Decimal("0.00"):
        actual_payment_status = "Paid"
    elif paid > Decimal("0.00"):
        actual_payment_status = "Partial"
    else:
        actual_payment_status = "Pending"

    sample_val = 1 if sample_collected in {True, 1, "1", "true", "True"} else 0
    ref_doc_id, ref_doc_name, ref_comm_pct, ref_comm_amt = _resolve_referring_doctor(
        connection, referring_doctor_id, referring_doctor_name, total
    )

    # Replace line items
    connection.execute("DELETE FROM lab_order_items WHERE order_id = ?", (order_id,))

    patient_name = f'{patient_row["honorific_title"] or ""} {patient_row["patient_name"]}'.strip()
    patient_age = f'{patient_row["patient_age"]} {patient_row["patient_age_type"]}'
    patient_gender = patient_row["patient_gender"]

    connection.execute(
        """
        UPDATE lab_orders
        SET patient_name_snapshot = ?, patient_age_snapshot = ?, patient_gender_snapshot = ?,
            subtotal = ?, discount = ?, total = ?, paid_amount = ?, due_amount = ?,
            sample_collected = ?, payment_mode = ?, payment_status = ?,
            referring_doctor_id = ?, referring_doctor_name = ?,
            referring_commission_pct = ?, referring_commission_amt = ?
        WHERE id = ?
        """,
        (
            patient_name, patient_age, patient_gender,
            str(subtotal), str(discount), str(total), str(paid), str(due), sample_val,
            payment_mode or "Cash", actual_payment_status,
            ref_doc_id, ref_doc_name, str(ref_comm_pct), str(ref_comm_amt),
            order_id,
        ),
    )

    for test in ordered_tests:
        tid = test["head_test_id"]
        custom_rate = test_rates_map.get(tid) or test_rates_map.get(str(tid))
        unit_price = Decimal(str(custom_rate)) if custom_rate is not None else Decimal(str(test["ht_amount"] or 0))

        item_cursor = connection.execute(
            """
            INSERT INTO lab_order_items (
                order_id, head_test_id, test_code_snapshot, test_name_snapshot,
                test_heading_snapshot, unit_price
            ) VALUES (?, ?, ?, ?, ?, ?)
            """,
            (
                order_id, test["head_test_id"], test["ht_code"], test["ht_name"],
                test["ht_heading"], str(unit_price),
            ),
        )
        item_id = item_cursor.lastrowid
        sub_tests = connection.execute(
            """
            SELECT * FROM sub_tests WHERE ht_code = ?
            ORDER BY st_print_seq, sub_test_id
            """,
            (test["ht_code"],),
        ).fetchall()
        for sub_test in sub_tests:
            connection.execute(
                """
                INSERT INTO lab_order_subtests (
                    order_item_id, sub_test_id, name_snapshot, type_snapshot,
                    unit_snapshot, method_snapshot, default_value_snapshot,
                    ref_ranges_snapshot, interpretation_snapshot, formula_snapshot,
                    print_seq, result_status
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending')
                """,
                (
                    item_id, sub_test["sub_test_id"], sub_test["st_name"],
                    sub_test["st_type"], sub_test["st_unit"], sub_test["st_method"],
                    sub_test["st_default_value"], sub_test["st_ref_ranges"],
                    sub_test["st_interpretation"], sub_test["st_formula"],
                    sub_test["st_print_seq"],
                ),
            )

    return order_to_dict(connection, connection.execute(
        "SELECT * FROM lab_orders WHERE id = ?", (order_id,)
    ).fetchone())

