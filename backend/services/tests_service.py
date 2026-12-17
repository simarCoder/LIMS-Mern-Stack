"""
Test Catalogue Service — validation, serialization, and sub-test persistence.

In a LIMS, the "test catalogue" is the master list of laboratory tests offered
by the diagnostic centre.  It has two levels:

  Head Test (Test Panel)
  ──────────────────────
  A billable laboratory test ordered by a doctor.
  Examples: CBC (₹350, Haematology), LFT (₹650, Biochemistry),
            TFT (₹550, Endocrinology), Lipid Profile (₹500).

  Sub-Test (Test Parameter)
  ─────────────────────────
  An individual measurable parameter WITHIN a head test.  These are the
  actual reportable values that appear on a patient's lab report.
  Example sub-tests for CBC:
    • Haemoglobin (Hb)   — g/dL   — Cyanmethemoglobin — M 13–17, F 12–16
    • RBC Count          — M/µL   — Electrical Impedance
    • WBC Count          — /µL    — Electrical Impedance — 4000–11000
    • Platelet Count     — L/µL   — Electrical Impedance — 1.5–4.0
    • PCV / Hematocrit   — %      — Male 40–50, Female 36–44
    • MCV                — fL     — 80–100
    • MCH                — pg     — 27–31
    • MCHC               — g/dL   — 32–36

Editing the catalogue does NOT retroactively change results that have already
been entered for existing lab orders — those use snapshot copies taken at
order-creation time (see lab_order_subtests table).
"""

import re
from datetime import date, datetime
from decimal import Decimal, InvalidOperation
from .common import parse_int

QUICK_TEST_DECAY_HALF_LIFE_DAYS = 30.0

_BAD_BETWEEN_OP_RE = re.compile(r"(\d+(?:\.\d+)?)\s*(>=|<=|>|<)\s*(\d+(?:\.\d+)?)")
_DOUBLE_DASH_RE = re.compile(r"(\d+(?:\.\d+)?)\s*[-–—]{2,}\s*(\d+(?:\.\d+)?)")
_TO_WORD_RE = re.compile(r"(\d+(?:\.\d+)?)\s+to\s+(\d+(?:\.\d+)?)", re.IGNORECASE)
_MIN_MAX_RE = re.compile(r"(\d[\d,]*(?:\.\d+)?)\s*-\s*(\d[\d,]*(?:\.\d+)?)")
_DANGLING_END_DASH_RE = re.compile(r"(?:^|[:;,|\s])\d+(?:\.\d+)?\s*-\s*(?:$|[,;|])")
_DANGLING_START_DASH_RE = re.compile(r"(?:^|[:;,|]\s*)-\s*\d+(?:\.\d+)?(?:\s|$|[,;|])")
_GENDER_MALE_RE = re.compile(r"^(?:male|males|men|m)\s*[:\-]\s*(.+)$", re.IGNORECASE)
_GENDER_FEMALE_RE = re.compile(r"^(?:female|females|women|f)\s*[:\-]\s*(.+)$", re.IGNORECASE)


def normalize_reference_range(raw):
    """Collapse extra whitespace and standardize colons/hyphens in reference ranges."""
    if raw is None:
        return ""
    text = re.sub(r"\s+", " ", str(raw)).strip()
    if not text:
        return ""
    text = re.sub(r"\s*:\s*", ": ", text)
    text = re.sub(r"(\d+(?:\.\d+)?)\s*[-–—]\s*(\d+(?:\.\d+)?)", r"\1 - \2", text)
    text = re.sub(r"\s*,\s*", ", ", text)
    return text.strip()


def validate_reference_range(raw, label="Reference range"):
    """Normalize and validate reference range format (e.g. 'Male: 1.3 - 5.0').

    Rejects malformed operators like '1.3 > 5.0', inverted bounds like '17.0 - 13.0',
    double dashes, or incomplete dashes so downstream parsers never misread ranges.
    """
    normalized = normalize_reference_range(raw)
    if not normalized:
        return ""

    bad = _BAD_BETWEEN_OP_RE.search(normalized)
    if bad:
        raise ValueError(
            f"{label}: invalid format '{bad.group(0)}'. Use 'Min - Max' (e.g. 'Male: {bad.group(1)} - {bad.group(3)}'), not '{bad.group(2)}'."
        )

    dd = _DOUBLE_DASH_RE.search(normalized)
    if dd:
        raise ValueError(
            f"{label}: invalid dash in '{dd.group(0)}'. Use a single hyphen (e.g. '{dd.group(1)} - {dd.group(2)}')."
        )

    to_m = _TO_WORD_RE.search(normalized)
    if to_m:
        raise ValueError(
            f"{label}: use '-' instead of 'to' in '{to_m.group(0)}' (e.g. '{to_m.group(1)} - {to_m.group(2)}')."
        )

    for mm in _MIN_MAX_RE.finditer(normalized):
        try:
            low = float(mm.group(1).replace(",", ""))
            high = float(mm.group(2).replace(",", ""))
        except ValueError:
            continue
        if low > high:
            raise ValueError(
                f"{label}: lower limit ({mm.group(1)}) cannot exceed upper limit ({mm.group(2)}). Use 'Min - Max'."
            )

    if _DANGLING_END_DASH_RE.search(normalized) or _DANGLING_START_DASH_RE.search(normalized):
        raise ValueError(
            f"{label}: incomplete range '-'. Enter both limits in 'Min - Max' format (e.g. '1.3 - 5.0')."
        )

    return normalized


def resolve_gender_reference_range(raw, patient_gender):
    """Return only the Male or Female range segment when gender is known."""
    normalized = normalize_reference_range(raw)
    if not normalized:
        return ""

    g = str(patient_gender or "").strip().lower()
    target = "female" if g.startswith("f") else ("male" if g.startswith("m") else None)
    if not target:
        return normalized

    segments = [s.strip() for s in re.split(r"\s*[,;|\n]\s*|\s+/\s+", normalized) if s.strip()]
    male_val = None
    female_val = None
    for seg in segments:
        fm = _GENDER_FEMALE_RE.match(seg)
        if fm:
            female_val = fm.group(1).strip()
            continue
        mm = _GENDER_MALE_RE.match(seg)
        if mm:
            male_val = mm.group(1).strip()

    if target == "female" and female_val:
        return female_val
    if target == "male" and male_val:
        return male_val
    return normalized


def compute_test_usage_scores(connection, head_test_ids):
    """Compute Exponential Time-Decay Frequency scores for head tests.

    Each historical order of a test contributes ``0.5 ** (days_ago / 30)``
    to its score, balancing total lifetime volume with recent lab activity.
    Returns ``(scores_by_id, counts_by_id)``.
    """
    if not head_test_ids:
        return {}, {}

    placeholders = ",".join("?" for _ in head_test_ids)
    try:
        rows = connection.execute(
            f"""
            SELECT loi.head_test_id,
                   substr(lo.created_at, 1, 10) AS order_date,
                   COUNT(*) AS order_count
            FROM lab_order_items loi
            JOIN lab_orders lo ON lo.id = loi.order_id
            WHERE loi.head_test_id IN ({placeholders})
            GROUP BY loi.head_test_id, substr(lo.created_at, 1, 10)
            """,
            head_test_ids,
        ).fetchall()
    except Exception:
        return {}, {}

    today = date.today()
    scores = {}
    counts = {}

    for row in rows:
        tid = row["head_test_id"]
        cnt = int(row["order_count"] or 0)
        counts[tid] = counts.get(tid, 0) + cnt

        raw_date = (row["order_date"] or "").strip()
        weight = 0.5
        if raw_date:
            try:
                parsed = datetime.strptime(raw_date[:10], "%Y-%m-%d").date()
                days_ago = max(0, (today - parsed).days)
                weight = 0.5 ** (days_ago / QUICK_TEST_DECAY_HALF_LIFE_DAYS)
            except ValueError:
                weight = 0.25

        scores[tid] = scores.get(tid, 0.0) + cnt * weight

    return scores, counts


# ──────────────────────────────────────────────────────────────
# Lookup helpers
# ──────────────────────────────────────────────────────────────

def status_exists(connection, status_id):
    """Return True if *status_id* is present in the status reference table.

    Used during validation to ensure only valid statuses (Active / Inactive)
    are assigned to a head test.
    """
    return connection.execute(
        "SELECT status_id FROM status WHERE status_id = ?", (status_id,)
    ).fetchone() is not None


# ──────────────────────────────────────────────────────────────
# Serialization
# ──────────────────────────────────────────────────────────────

def tests_to_dicts(connection, test_rows):
    """Batch-serialize multiple head_tests and their sub_tests in 2 queries."""
    if not test_rows:
        return []

    status_rows = connection.execute("SELECT status_id, status FROM status").fetchall()
    status_map = {r["status_id"]: r["status"] for r in status_rows}

    ht_codes = [r["ht_code"] for r in test_rows]
    placeholders = ",".join("?" for _ in ht_codes)
    sub_rows = connection.execute(
        f"""
        SELECT sub_test_id, ht_code, st_name, st_method, st_print_seq, st_default_value,
               st_ref_ranges, st_type, st_unit, st_interpretation, st_formula
        FROM sub_tests
        WHERE ht_code IN ({placeholders})
        ORDER BY st_print_seq, sub_test_id
        """,
        ht_codes,
    ).fetchall()

    subs_by_code = {}
    for row in sub_rows:
        subs_by_code.setdefault(row["ht_code"], []).append(
            {
                "sub_test_id": row["sub_test_id"],
                "st_name": row["st_name"],
                "st_method": row["st_method"] or "",
                "st_print_seq": row["st_print_seq"],
                "st_default_value": row["st_default_value"] or "",
                "st_ref_ranges": row["st_ref_ranges"] or "",
                "st_type": row["st_type"] or "",
                "st_unit": row["st_unit"] or "",
                "st_interpretation": row["st_interpretation"] or "",
                "st_formula": row["st_formula"] or "",
            }
        )

    head_test_ids = [r["head_test_id"] for r in test_rows]
    usage_scores, order_counts = compute_test_usage_scores(connection, head_test_ids)

    return [
        {
            "head_test_id": test_row["head_test_id"],
            "ht_code": test_row["ht_code"],
            "ht_name": test_row["ht_name"],
            "ht_heading": test_row["ht_heading"] or "",
            "ht_status": status_map.get(test_row["ht_status"]),
            "ht_status_id": test_row["ht_status"],
            "ht_amount": float(test_row["ht_amount"] or 0),
            "ht_type": test_row["ht_type"] or "",
            "ht_ref_ranges": test_row["ht_ref_ranges"] or "",
            "ht_interpretation": test_row["ht_interpretation"] or "",
            "ht_specimen_type": test_row.get("ht_specimen_type") or "" if isinstance(test_row, dict) else (test_row["ht_specimen_type"] if "ht_specimen_type" in test_row.keys() else "") or "",
            "ht_sample_volume": test_row.get("ht_sample_volume") or "" if isinstance(test_row, dict) else (test_row["ht_sample_volume"] if "ht_sample_volume" in test_row.keys() else "") or "",
            "ht_tat": test_row.get("ht_tat") or "" if isinstance(test_row, dict) else (test_row["ht_tat"] if "ht_tat" in test_row.keys() else "") or "",
            "ht_fasting_required": bool(test_row.get("ht_fasting_required") if isinstance(test_row, dict) else (test_row["ht_fasting_required"] if "ht_fasting_required" in test_row.keys() else 0)),
            "ht_notes": test_row.get("ht_notes") or "" if isinstance(test_row, dict) else (test_row["ht_notes"] if "ht_notes" in test_row.keys() else "") or "",
            "usage_score": round(usage_scores.get(test_row["head_test_id"], 0.0), 4),
            "order_count": order_counts.get(test_row["head_test_id"], 0),
            "sub_tests": subs_by_code.get(test_row["ht_code"], []),
        }
        for test_row in test_rows
    ]


def test_to_dict(connection, test_row):
    if test_row is None:
        return None
    return tests_to_dicts(connection, [test_row])[0]


# ──────────────────────────────────────────────────────────────
# Payload validation
# ──────────────────────────────────────────────────────────────

def validate_test_payload(connection, data, existing=None):
    """Validate and normalise a JSON payload for creating or updating a test.

    Parameters
    ----------
    connection : sqlite3.Connection
        Used to verify that the chosen status ID exists.
    data : dict | None
        Raw JSON body from the request.
    existing : sqlite3.Row | None
        If updating, the current head_tests row (used to fill in defaults
        for any fields omitted by the client).

    Returns
    -------
    tuple[dict, list]
        ``(values, sub_tests)`` where *values* is a dict of cleaned
        head_test column values and *sub_tests* is the validated list
        of sub-test dicts (may be empty).

    Raises
    ------
    ValueError
        With a user-friendly message for any validation failure.
    """
    if not isinstance(data, dict):
        raise ValueError("A valid JSON object is required.")

    # --- Test code & name (required) ---
    code = data.get("ht_code", existing["ht_code"] if existing else "")
    name = data.get("ht_name", existing["ht_name"] if existing else "")
    if not isinstance(code, str) or not code.strip():
        raise ValueError("Test code is required.")
    if not isinstance(name, str) or not name.strip():
        raise ValueError("Test name is required.")

    # --- Price validation (must be a non-negative whole number in ₹) ---
    try:
        amount_decimal = Decimal(str(
            data.get("ht_amount", existing["ht_amount"] if existing else 0)
        ))
        if (not amount_decimal.is_finite()
                or amount_decimal < 0
                or amount_decimal != amount_decimal.to_integral_value()):
            raise InvalidOperation
    except (InvalidOperation, ValueError, TypeError):
        raise ValueError("Price must be a whole non-negative amount in rupees.")

    # --- Status validation (must reference a valid status row) ---
    status_raw = data.get("ht_status_id", existing["ht_status"] if existing else None)
    status_id = parse_int(status_raw, "Status ID", 1)
    if not status_exists(connection, status_id):
        raise ValueError("Choose a valid test status.")

    # --- Sub-tests list validation ---
    sub_tests = data.get("sub_tests", [])
    if not isinstance(sub_tests, list):
        raise ValueError("sub_tests must be a list.")
    cleaned_sub_tests = []
    for sub_test in sub_tests:
        if (not isinstance(sub_test, dict)
                or not isinstance(sub_test.get("st_name"), str)
                or not sub_test["st_name"].strip()):
            raise ValueError("Every sub-test must have a name.")
        st_copy = dict(sub_test)
        st_type = (st_copy.get("st_type") or "").strip().lower()
        if st_type != "heading" and st_copy.get("st_ref_ranges") is not None:
            st_copy["st_ref_ranges"] = validate_reference_range(
                st_copy.get("st_ref_ranges"),
                label=f"Reference range for '{st_copy['st_name'].strip()}'",
            )
        cleaned_sub_tests.append(st_copy)

    # --- Build cleaned values dict ---
    fasting_raw = data.get(
        "ht_fasting_required",
        existing["ht_fasting_required"] if existing and "ht_fasting_required" in existing.keys() else 0,
    )
    cleaned_ht_ref = validate_reference_range(
        data.get("ht_ref_ranges") or "",
        label="Panel reference summary",
    )
    values = {
        "ht_name":           name.strip(),
        "ht_heading":        (data.get("ht_heading") or "").strip() or None,
        "ht_status":         status_id,
        "ht_amount":         int(amount_decimal),
        "ht_type":           (data.get("ht_type") or "").strip() or None,
        "ht_ref_ranges":     cleaned_ht_ref or None,
        "ht_interpretation": (data.get("ht_interpretation") or "").strip() or None,
        "ht_specimen_type":  (data.get("ht_specimen_type") or "").strip() or None,
        "ht_sample_volume":  (data.get("ht_sample_volume") or "").strip() or None,
        "ht_tat":            (data.get("ht_tat") or "").strip() or None,
        "ht_fasting_required": 1 if bool(fasting_raw) else 0,
        "ht_notes":          (data.get("ht_notes") or "").strip() or None,
    }

    # Normalise test code to uppercase
    values["ht_code"] = code.strip().upper()

    return values, cleaned_sub_tests


# ──────────────────────────────────────────────────────────────
# Sub-test (parameter) persistence
# ──────────────────────────────────────────────────────────────

def replace_catalogue_subtests(connection, ht_code, sub_tests):
    """Delete-and-reinsert all catalogue sub-tests for a head test.

    This uses a simple "replace" strategy: remove all existing sub-test
    rows for the given ``ht_code``, then insert the new set.  This is safe
    because historical lab orders store **snapshot copies** of the sub-test
    definitions at order-creation time (in ``lab_order_subtests``), so
    editing the catalogue never alters previously entered results.

    Parameters
    ----------
    connection : sqlite3.Connection
        Active connection (caller is responsible for committing).
    ht_code : str
        The head test code that owns these sub-tests.
    sub_tests : list[dict]
        Each dict must have at least ``st_name``.  Optional keys:
        ``st_method``, ``st_print_seq``, ``st_default_value``,
        ``st_ref_ranges``, ``st_type``, ``st_unit``, ``st_interpretation``, ``st_formula``.
    """
    # Wipe existing catalogue sub-tests for this panel
    connection.execute("DELETE FROM sub_tests WHERE ht_code = ?", (ht_code,))

    for index, item in enumerate(sub_tests, start=1):
        # Use the provided print sequence, falling back to insertion order
        try:
            print_seq = parse_int(
                item.get("st_print_seq", index), "Sub-test print order", 1
            )
        except ValueError:
            print_seq = index

        connection.execute(
            """
            INSERT INTO sub_tests (
                ht_code, st_name, st_method, st_print_seq, st_default_value,
                st_ref_ranges, st_type, st_unit, st_interpretation, st_formula
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                ht_code,
                item["st_name"].strip(),
                (item.get("st_method") or "").strip() or None,
                print_seq,
                (item.get("st_default_value") or "").strip() or None,
                (item.get("st_ref_ranges") or "").strip() or None,
                (item.get("st_type") or "").strip() or None,
                (item.get("st_unit") or "").strip() or None,
                (item.get("st_interpretation") or "").strip() or None,
                (item.get("st_formula") or "").strip() or None,
            ),
        )


def propagate_catalogue_changes_to_orders(connection, head_test_id, ht_code=None):
    """Propagate updated head test and sub-test definitions (reference ranges, units, methods, etc.)
    to existing patient lab orders, preserving all entered result values, notes, and statuses.
    """
    ht = connection.execute(
        "SELECT * FROM head_tests WHERE head_test_id = ?", (head_test_id,)
    ).fetchone()
    if not ht:
        return

    code = ht["ht_code"]
    test_name = ht["ht_name"]
    test_heading = ht["ht_heading"] or ""

    cat_subtests = connection.execute(
        """
        SELECT * FROM sub_tests
        WHERE ht_code = ?
        ORDER BY st_print_seq, sub_test_id
        """,
        (code,),
    ).fetchall()

    # Find all order line items for this head test
    items = connection.execute(
        """
        SELECT id, order_id, head_test_id, test_code_snapshot
        FROM lab_order_items
        WHERE head_test_id = ? OR UPPER(test_code_snapshot) = UPPER(?)
        """,
        (head_test_id, code if not ht_code else ht_code),
    ).fetchall()

    for item in items:
        # 1. Update line item metadata
        connection.execute(
            """
            UPDATE lab_order_items
            SET head_test_id = ?, test_code_snapshot = ?, test_name_snapshot = ?, test_heading_snapshot = ?
            WHERE id = ?
            """,
            (head_test_id, code, test_name, test_heading, item["id"]),
        )

        # 2. Get existing order subtests for this item
        order_subtests = connection.execute(
            """
            SELECT id, sub_test_id, name_snapshot, print_seq, result_value, result_notes, result_status
            FROM lab_order_subtests
            WHERE order_item_id = ?
            ORDER BY print_seq, id
            """,
            (item["id"],),
        ).fetchall()

        matched_order_st_ids = set()

        for cst in cat_subtests:
            cst_name = (cst["st_name"] or "").strip()
            cst_name_lower = cst_name.lower()
            cst_seq = cst["st_print_seq"]

            # Try to match an existing order subtest:
            # First match: by exact name (case-insensitive)
            matched = None
            for ost in order_subtests:
                if ost["id"] not in matched_order_st_ids and (ost["name_snapshot"] or "").strip().lower() == cst_name_lower:
                    matched = ost
                    break

            # Second match: by print_seq if count and position match
            if not matched:
                for ost in order_subtests:
                    if ost["id"] not in matched_order_st_ids and ost["print_seq"] == cst_seq:
                        matched = ost
                        break

            if matched:
                matched_order_st_ids.add(matched["id"])
                connection.execute(
                    """
                    UPDATE lab_order_subtests
                    SET sub_test_id = ?,
                        name_snapshot = ?,
                        type_snapshot = ?,
                        unit_snapshot = ?,
                        method_snapshot = ?,
                        default_value_snapshot = ?,
                        ref_ranges_snapshot = ?,
                        interpretation_snapshot = ?,
                        formula_snapshot = ?,
                        print_seq = ?
                    WHERE id = ?
                    """,
                    (
                        cst["sub_test_id"],
                        cst_name,
                        cst["st_type"],
                        cst["st_unit"],
                        cst["st_method"],
                        cst["st_default_value"],
                        cst["st_ref_ranges"],
                        cst["st_interpretation"],
                        cst["st_formula"],
                        cst_seq,
                        matched["id"],
                    ),
                )
            else:
                # New sub-test added to the catalogue: insert as Pending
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
                        item["id"],
                        cst["sub_test_id"],
                        cst_name,
                        cst["st_type"],
                        cst["st_unit"],
                        cst["st_method"],
                        cst["st_default_value"],
                        cst["st_ref_ranges"],
                        cst["st_interpretation"],
                        cst["st_formula"],
                        cst_seq,
                    ),
                )

        # For remaining unmatched order subtests that were deleted from catalogue:
        for ost in order_subtests:
            if ost["id"] not in matched_order_st_ids:
                # Only delete if no result was recorded yet
                if not (ost["result_value"] or "").strip():
                    connection.execute(
                        "DELETE FROM lab_order_subtests WHERE id = ?", (ost["id"],)
                    )


def sync_all_orders_with_catalogue(connection):
    """Synchronize all existing patient orders with the latest test catalogue."""
    head_tests = connection.execute("SELECT head_test_id, ht_code FROM head_tests").fetchall()
    for ht in head_tests:
        propagate_catalogue_changes_to_orders(connection, ht["head_test_id"], ht["ht_code"])

