"""LIS Machine Bridge service for Erba H560 CBC ingestion and patient/order lookup."""
import json
import re
from .common import utc_now
from .orders_service import order_to_dict
from .patients_service import patient_to_dict


# Canonical Erba parameter key -> ordered alias phrases for matching LIMS subtest names
PARAM_ALIAS_MAP = {
    "HGB": ["haemoglobin (hb)", "haemoglobin", "hemoglobin", "hgb", "hb"],
    "RBC": ["total rbc count", "rbc count", "erythrocyte count", "rbc"],
    "WBC": ["total leukocyte count (wbc)", "total leukocyte count", "total leucocyte count", "tlc", "wbc"],
    "PLT": ["platelet count", "platelets", "plt"],
    "HCT": ["packed cell volume (pcv)", "packed cell volume", "pcv", "hct", "hematocrit", "haematocrit"],
    "MCV": ["mean corpuscular volume (mcv)", "mean corpuscular volume", "mcv"],
    "MCH": ["mean corpuscular hemoglobin (mch)", "mean corpuscular haemoglobin (mch)", "mean corpuscular hemoglobin", "mch"],
    "MCHC": ["mchc", "mean corpuscular hemoglobin concentration", "mean corpuscular haemoglobin concentration"],
    "RDW-CV": ["rdw-cv", "rdw cv", "rdw"],
    "RDW-SD": ["rdw-sd", "rdw sd"],
    "NEU%": ["neutrophils", "neutrophil", "neu%", "polymorphs"],
    "LYM%": ["lymphocytes", "lymphocyte", "lym%"],
    "MON%": ["monocytes", "monocyte", "mon%"],
    "EOS%": ["eosinophils", "eosinophil", "eos%"],
    "BAS%": ["basophils", "basophil", "bas%"],
    "NEU#": ["absolute neutrophil count", "neu#", "anc"],
    "LYM#": ["absolute lymphocyte count", "lym#", "alc"],
    "MON#": ["absolute monocyte count", "mon#", "amc"],
    "EOS#": ["absolute eosinophil count", "eos#", "aec"],
    "BAS#": ["absolute basophil count", "bas#", "abc"],
    "ALY#": ["aly#", "atypical lymphocytes #"],
    "LIC#": ["lic#", "large immature cells #"],
    "NRBC#": ["nrbc#", "nucleated rbc #"],
    "ALY%": ["aly%", "atypical lymphocytes %"],
    "LIC%": ["lic%", "large immature cells %"],
    "NRBC%": ["nrbc%", "nucleated rbc %"],
    "MPV": ["mpv", "mean platelet volume"],
    "PDW-CV": ["pdw-cv", "pdw cv", "pdw"],
    "PDW-SD": ["pdw-sd", "pdw sd"],
    "PCT": ["plateletcrit", "pct"],
    "P-LCR": ["p-lcr", "plcr"],
    "P-LCC": ["p-lcc", "plcc"],
}

COUNT_THOUSANDS_KEYS = {"WBC", "NEU#", "LYM#", "MON#", "EOS#", "BAS#", "ALY#", "LIC#", "NRBC#", "PLT"}


def _normalize_unit(unit_str):
    if not unit_str:
        return ""
    u = str(unit_str).strip().lower()
    u = u.replace("μ", "u").replace("µ", "u").replace("³", "3").replace("^", "").replace("*", "").replace(" ", "")
    if u in {"103/ul", "k/ul", "thousands/ul", "10^3/ul", "x103/ul", "10e3/ul"}:
        return "10^3/ul"
    if u in {"cells/ul", "cell/ul", "/cumm", "cumm", "/mm3", "mm3"}:
        return "cells/ul"
    if u in {"lakhs/ul", "lakh/ul", "lac/ul", "lacs/ul", "105/ul", "10^5/ul"}:
        return "lakhs/ul"
    if u in {"106/ul", "million/ul", "mill/ul", "m/ul", "10^6/ul"}:
        return "10^6/ul"
    return u


def convert_value_for_target_unit(param_key, raw_value, src_unit, target_unit):
    """Convert numeric CBC values between Erba units and LIMS sub-test unit_snapshot."""
    val_str = str(raw_value or "").strip()
    if not val_str:
        return ""
    if param_key not in COUNT_THOUSANDS_KEYS:
        return val_str

    src_norm = _normalize_unit(src_unit)
    dst_norm = _normalize_unit(target_unit)
    if not dst_norm or src_norm == dst_norm:
        return val_str

    try:
        num = float(val_str.replace(",", ""))
    except ValueError:
        return val_str

    # Default Erba raw units if source unit is omitted
    if not src_norm:
        src_norm = "10^3/ul"

    if param_key == "PLT":
        if src_norm == "10^3/ul" and dst_norm == "lakhs/ul":
            return f"{num / 100.0:.2f}"
        if src_norm == "cells/ul" and dst_norm == "lakhs/ul":
            return f"{num / 100000.0:.2f}"
        if src_norm == "lakhs/ul" and dst_norm == "10^3/ul":
            return str(int(round(num * 100.0)))
        if src_norm == "10^3/ul" and dst_norm == "cells/ul":
            return str(int(round(num * 1000.0)))
        if src_norm == "cells/ul" and dst_norm == "10^3/ul":
            return f"{num / 1000.0:.2f}"
    else:
        if src_norm == "10^3/ul" and dst_norm == "cells/ul":
            return str(int(round(num * 1000.0)))
        if src_norm == "cells/ul" and dst_norm == "10^3/ul":
            return f"{num / 1000.0:.2f}"

    return val_str


def _is_cbc_order_item(item_dict):
    code = (item_dict.get("ht_code") or "").strip().lower()
    name = (item_dict.get("ht_name") or "").strip().lower()
    return code == "cbc" or "cbc" in code or "complete blood count" in name or "cbc" in name


def lookup_patient_for_lis(connection, query):
    """Find an active LIMS patient and their latest CBC order by Patient ID (P1), Order No (R1), or Machine ID."""
    raw = (query or "").strip()
    if not raw:
        raise ValueError("A Patient ID or Order No is required.")

    q_lower = raw.lower()
    patient_row = None
    explicit_order_row = None

    # 1. Match explicit Order No (e.g. R1, R25)
    explicit_order_row = connection.execute(
        "SELECT * FROM lab_orders WHERE LOWER(COALESCE(order_no, '')) = ? ORDER BY id DESC LIMIT 1",
        (q_lower,),
    ).fetchone()
    if explicit_order_row is not None:
        patient_row = connection.execute(
            "SELECT * FROM patients WHERE id = ? AND is_active = 1",
            (explicit_order_row["patient_record_id"],),
        ).fetchone()

    # 2. Match Patient ID (P1 or bare numeric 1 -> P1) or Machine ID
    if patient_row is None:
        candidates = [q_lower]
        if raw.isdigit():
            candidates.append(f"p{raw}")
        placeholders = ",".join("?" for _ in candidates)
        patient_row = connection.execute(
            f"""
            SELECT * FROM patients
            WHERE is_active = 1
              AND (LOWER(COALESCE(patient_id, '')) IN ({placeholders})
                   OR LOWER(COALESCE(machine_id, '')) = ?)
            ORDER BY id DESC LIMIT 1
            """,
            [*candidates, q_lower],
        ).fetchone()

    if patient_row is None:
        return None

    patient_dict = patient_to_dict(patient_row)

    # 3. Pick target order: explicit order_no match, else newest order containing CBC, else newest order
    if explicit_order_row is not None:
        target_order = order_to_dict(connection, explicit_order_row)
    else:
        order_rows = connection.execute(
            "SELECT * FROM lab_orders WHERE patient_record_id = ? ORDER BY id DESC LIMIT 10",
            (patient_row["id"],),
        ).fetchall()
        target_order = None
        if order_rows:
            from .orders_service import orders_to_dicts
            serialized = orders_to_dicts(connection, order_rows)
            for o in serialized:
                if any(_is_cbc_order_item(it) for it in o.get("items", [])):
                    target_order = o
                    break
            if target_order is None:
                target_order = serialized[0]

    cbc_items = []
    if target_order:
        cbc_items = [it for it in target_order.get("items", []) if _is_cbc_order_item(it)]

    return {
        "patient": patient_dict,
        "order": target_order,
        "has_cbc_item": len(cbc_items) > 0,
        "cbc_items": cbc_items,
    }


def _extract_erba_parameters(payload):
    """Flatten all CBC sections and optional flat metrics into {PARAM_KEY: {value, unit, range, flag}}."""
    extracted = {}
    cbc_data = payload.get("cbc_data") if isinstance(payload.get("cbc_data"), dict) else payload
    cfg_snapshot = payload.get("config_snapshot") if isinstance(payload.get("config_snapshot"), dict) else {}
    default_abs_unit = cfg_snapshot.get("abs_unit") or payload.get("abs_unit") or "10^3/uL"

    section_names = ("WBC", "WBC_ABSOLUTE", "WBC_EXTRA", "RBC", "PLATELET")
    for sec in section_names:
        sec_dict = cbc_data.get(sec)
        if not isinstance(sec_dict, dict):
            continue
        for key, item in sec_dict.items():
            if not isinstance(item, dict):
                continue
            val = str(item.get("value", "") or "").strip()
            if not val:
                continue
            unit = str(item.get("unit", "") or "").strip()
            if sec == "WBC_ABSOLUTE" and not unit:
                unit = default_abs_unit
            extracted[key.upper()] = {
                "value": val,
                "unit": unit,
                "range": str(item.get("range") or item.get("ref_range") or "").strip(),
                "flag": str(item.get("flag") or "").strip(),
                "section": sec,
            }

    # Also accept flat metrics dict if sent
    flat = payload.get("metrics")
    if isinstance(flat, dict):
        for key, item in flat.items():
            if isinstance(item, dict):
                val = str(item.get("value", "") or "").strip()
                if val:
                    extracted[key.upper()] = {
                        "value": val,
                        "unit": str(item.get("unit", "") or "").strip(),
                        "range": str(item.get("range", "") or "").strip(),
                        "flag": str(item.get("flag", "") or "").strip(),
                        "section": "METRICS",
                    }
            elif item is not None and str(item).strip():
                extracted[key.upper()] = {
                    "value": str(item).strip(),
                    "unit": "",
                    "range": "",
                    "flag": "",
                    "section": "METRICS",
                }

    return extracted


def _match_subtest_to_erba_key(subtest_name, extracted_params):
    """Find best matching Erba parameter key for a LIMS lab_order_subtests.name_snapshot."""
    name_clean = re.sub(r"\s+", " ", (subtest_name or "").strip().lower())
    if not name_clean:
        return None

    # 1. Exact key match first (e.g. subtest named "MCHC" or "RDW-CV")
    for key in extracted_params:
        if name_clean == key.lower():
            return key

    # 2. Exact alias match across all keys before trying substring matches
    for key, aliases in PARAM_ALIAS_MAP.items():
        if key not in extracted_params:
            continue
        if name_clean in aliases:
            return key

    # 3. Longest word-boundary alias match (prevents "hemoglobin" matching "mean corpuscular hemoglobin (mch)")
    candidates = []
    for key, aliases in PARAM_ALIAS_MAP.items():
        if key not in extracted_params:
            continue
        if "%" in key and "absolute" in name_clean:
            continue
        if "#" in key and "%" in name_clean:
            continue
        for alias in aliases:
            pattern = r"(?<![a-z0-9])" + re.escape(alias) + r"(?![a-z0-9])"
            if re.search(pattern, name_clean):
                candidates.append((len(alias), key))

    if candidates:
        candidates.sort(key=lambda pair: pair[0], reverse=True)
        return candidates[0][1]

    return None


def ingest_cbc_results(connection, payload):
    """Store full Erba CBC payload in lis_ingestions and populate matching LIMS CBC subtests."""
    if not isinstance(payload, dict):
        raise ValueError("A valid JSON object is required.")

    cbc_data = payload.get("cbc_data") if isinstance(payload.get("cbc_data"), dict) else payload
    lims_query = (
        payload.get("lims_patient_id")
        or cbc_data.get("LIMS_PATIENT_ID")
        or payload.get("order_no")
        or ""
    ).strip()
    if not lims_query:
        raise ValueError("lims_patient_id (or order_no) is required.")

    machine_sample_id = str(
        payload.get("machine_sample_id") or cbc_data.get("PATIENT_ID") or ""
    ).strip()
    analyzer_model = str(payload.get("analyzer_model") or "Erba H560").strip() or "Erba H560"
    erba_record_id = payload.get("erba_record_id")
    cfg_snapshot = payload.get("config_snapshot") if isinstance(payload.get("config_snapshot"), dict) else {}
    abs_unit = str(cfg_snapshot.get("abs_unit") or payload.get("abs_unit") or "").strip()

    lookup = lookup_patient_for_lis(connection, lims_query)
    if lookup is None:
        raise LookupError(f"Patient or Order '{lims_query}' was not found in LIMS.")

    patient = lookup["patient"]
    order = lookup["order"]
    if order is None:
        raise LookupError(f"Patient {patient['patientId']} ({patient['patient_name']}) has no lab orders in LIMS.")

    cbc_items = lookup["cbc_items"]
    if not cbc_items:
        raise ValueError(
            f"Order {order['order_no']} for {patient['patientId']} ({patient['patient_name']}) does not include a CBC test."
        )

    extracted = _extract_erba_parameters(payload)
    if not extracted:
        raise ValueError("No CBC parameter values were found in the payload.")

    now = utc_now()
    updated_subtests = []
    skipped_verified = []
    matched_erba_keys = set()

    for item in cbc_items:
        for st in item.get("sub_tests", []):
            if (st.get("st_type") or "").strip().lower() == "heading":
                continue

            matched_key = _match_subtest_to_erba_key(st.get("st_name"), extracted)
            if not matched_key:
                continue

            matched_erba_keys.add(matched_key)
            if st.get("result_status") == "Verified":
                skipped_verified.append({
                    "subtest_id": st["id"],
                    "st_name": st["st_name"],
                    "erba_key": matched_key,
                })
                continue

            src = extracted[matched_key]
            converted_val = convert_value_for_target_unit(
                matched_key, src["value"], src["unit"], st.get("st_unit", "")
            )
            flag_note = f"Analyzer {analyzer_model} ({matched_key}: {src['value']} {src['unit']})".strip()

            connection.execute(
                """
                UPDATE lab_order_subtests
                SET result_value = ?, result_notes = COALESCE(NULLIF(TRIM(result_notes), ''), ?),
                    result_status = 'Entered', updated_at = ?
                WHERE id = ?
                """,
                (converted_val, flag_note, now, st["id"]),
            )
            updated_subtests.append({
                "subtest_id": st["id"],
                "st_name": st["st_name"],
                "erba_key": matched_key,
                "raw_value": src["value"],
                "raw_unit": src["unit"],
                "converted_value": converted_val,
                "lims_unit": st.get("st_unit", ""),
            })

    # Advance order_status from Pending -> In Progress if results were entered
    if updated_subtests and order.get("order_status") == "Pending":
        connection.execute(
            "UPDATE lab_orders SET order_status = 'In Progress' WHERE id = ? AND order_status = 'Pending'",
            (order["id"],),
        )

    # Save machine_sample_id on patient record if blank
    if machine_sample_id and not (patient.get("machine_id") or "").strip():
        connection.execute(
            "UPDATE patients SET machine_id = ? WHERE id = ? AND COALESCE(TRIM(machine_id), '') = ''",
            (machine_sample_id, patient["id"]),
        )

    unmapped_params = {
        k: v for k, v in extracted.items() if k not in matched_erba_keys
    }

    ingestion_cursor = connection.execute(
        """
        INSERT INTO lis_ingestions (
            lims_patient_id, patient_record_id, order_id, order_no,
            machine_sample_id, analyzer_model, erba_record_id, abs_unit,
            raw_payload_json, mapped_results_json, status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            patient["patientId"],
            patient["id"],
            order["id"],
            order["order_no"],
            machine_sample_id or None,
            analyzer_model,
            erba_record_id,
            abs_unit or None,
            json.dumps(payload),
            json.dumps({
                "updated_subtests": updated_subtests,
                "skipped_verified": skipped_verified,
                "unmapped_params": unmapped_params,
            }),
            "Processed" if updated_subtests else "StoredOnly",
            now,
        ),
    )

    return {
        "ingestion_id": ingestion_cursor.lastrowid,
        "patient_id": patient["patientId"],
        "patient_record_id": patient["id"],
        "patient_name": patient["patient_name"],
        "order_id": order["id"],
        "order_no": order["order_no"],
        "machine_sample_id": machine_sample_id,
        "updated_count": len(updated_subtests),
        "updated_subtests": updated_subtests,
        "skipped_verified": skipped_verified,
        "unmapped_keys": sorted(unmapped_params.keys()),
        "total_received_params": len(extracted),
    }
