"""LIS Machine Bridge service for Erba H560 CBC ingestion and patient/order lookup."""
import json
import re
from .common import utc_now
from .orders_service import order_to_dict
from .patients_service import patient_to_dict
from .tests_service import normalize_reference_range


# Canonical Erba parameter key -> ordered alias phrases for matching LIMS subtest names
PARAM_ALIAS_MAP = {
    "HGB": ["haemoglobin (hb)", "haemoglobin", "hemoglobin", "hgb", "hb"],
    "RBC": ["total rbc count", "rbc count", "erythrocyte count", "rbc"],
    "WBC": ["total leukocyte count (wbc)", "total leukocyte count", "total leucocyte count", "tlc count", "tlc", "wbc"],
    "PLT": ["platelet count (plt)", "platelet count", "platelets count", "platelets", "plt"],
    "HCT": ["packed cell volume (pcv / hct)", "packed cell volume (pcv)", "packed cell volume", "packed cell vol.", "pcv", "hct", "hematocrit", "haematocrit"],
    "MCV": ["mean corpuscular volume (mcv)", "mean corpuscular volume", "mcv"],
    "MCH": ["mean corpuscular hemoglobin (mch)", "mean corpuscular haemoglobin (mch)", "mean corpuscular hemoglobin", "mch"],
    "MCHC": ["mean corpuscular hemoglobin concentration (mchc)", "mean corpuscular haemoglobin concentration", "mchc"],
    "RDW-CV": ["red cell distribution width - cv (rdw-cv)", "rdw-cv", "rdw cv", "rdw"],
    "RDW-SD": ["red cell distribution width - sd (rdw-sd)", "rdw-sd", "rdw sd"],
    "MENTZR": ["mentzer index", "mentzr", "*mentzr", "mentzer"],
    "RDWI": ["red cell distribution width index (rdwi)", "rdw index (rdwi)", "rdwi", "*rdwi"],
    "NEU%": ["neutrophils (%)", "neutrophils%", "neutrophils", "neutrophil", "neu%", "polymorphs"],
    "LYM%": ["lymphocytes (%)", "lymphocytes%", "lymphocytes", "lymphocyte", "lym%"],
    "MON%": ["monocytes (%)", "monocytes%", "monocytes", "monocyte", "mon%"],
    "EOS%": ["eosinophils (%)", "eosinophils %", "eosinophils", "eosinophil", "eos%"],
    "BAS%": ["basophils (%)", "basophils %", "basophils", "basophil", "bas%"],
    "NEU#": ["absolute neutrophil count (neu#)", "absolute neutrophil count", "neutrophils#", "neu#", "anc"],
    "LYM#": ["absolute lymphocyte count (lym#)", "absolute lymphocyte count", "lymphocytes#", "lym#", "alc"],
    "MON#": ["absolute monocyte count (mon#)", "absolute monocyte count", "monocytes#", "mon#", "amc"],
    "EOS#": ["absolute eosinophil count (eos#)", "absolute eosinophil count", "eosinophils#", "eos#", "aec"],
    "BAS#": ["absolute basophil count (bas#)", "absolute basophil count", "basophils#", "bas#", "abc"],
    "ALY#": ["atypical lymphocytes count (aly#)", "aly#", "atypical lymphocytes #"],
    "LIC#": ["large immature cells count (lic#)", "lic#", "large immature cells #"],
    "NRBC#": ["nucleated red blood cells count (nrbc#)", "nrbc#", "nucleated rbc #"],
    "ALY%": ["atypical lymphocytes percentage (aly%)", "aly%", "atypical lymphocytes %"],
    "LIC%": ["large immature cells percentage (lic%)", "lic%", "large immature cells %"],
    "NRBC%": ["nucleated red blood cells percentage (nrbc%)", "nrbc%", "nucleated rbc %"],
    "MPV": ["mean platelet volume (mpv)", "mean platelet volume", "mpv"],
    "PDW-CV": ["platelet distribution width - cv (pdw-cv)", "pdw-cv", "pdw cv", "pdw"],
    "PDW-SD": ["platelet distribution width - sd (pdw-sd)", "pdw-sd", "pdw sd"],
    "PCT": ["plateletcrit (pct)", "plateletcrit", "pct"],
    "P-LCR": ["platelet larger cell ratio (p-lcr)", "p-lcr", "plcr"],
    "P-LCC": ["platelet larger cell count (p-lcc)", "p-lcc", "plcc"],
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
    explicit_order_row = _find_order_by_barcode(connection, raw)

    # 1. Match Specimen Barcode or explicit Order No (e.g. R1, R25)
    if explicit_order_row is None:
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
            extracted[key.lstrip("*").upper()] = {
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
        if "%" in key and ("absolute" in name_clean or "count (" in name_clean):
            continue
        if "#" in key and ("%" in name_clean or "percentage" in name_clean):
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
    unit_selections = (
        payload.get("unit_selections")
        if isinstance(payload.get("unit_selections"), dict)
        else (cfg_snapshot.get("unit_selections") if isinstance(cfg_snapshot.get("unit_selections"), dict) else {})
    )
    calc_mode = str(payload.get("calc_mode") or cfg_snapshot.get("calc_mode") or "analyzer").strip().lower() or "analyzer"
    raw_include_graphs = payload.get("include_graphs")
    if raw_include_graphs is None:
        raw_include_graphs = cfg_snapshot.get("include_graphs")
    if raw_include_graphs is None:
        raw_include_graphs = bool(isinstance(cbc_data.get("IMAGES"), dict) and len(cbc_data.get("IMAGES")) > 0)
    include_graphs = bool(raw_include_graphs)

    raw_apply_cbc = payload.get("apply_cbc_selections")
    if raw_apply_cbc is None:
        raw_apply_cbc = cfg_snapshot.get("apply_cbc_selections")
    if raw_apply_cbc is None:
        raw_apply_cbc = bool(
            "calc_mode" in payload
            or "calc_mode" in cfg_snapshot
            or "unit_selections" in payload
            or "unit_selections" in cfg_snapshot
            or "include_graphs" in payload
            or "include_graphs" in cfg_snapshot
        )
    apply_cbc_selections = bool(raw_apply_cbc)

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
            src_unit = (src.get("unit") or "").strip()
            src_range = normalize_reference_range(src.get("range") or "")

            # Honor explicit CBC Software unit & calculation selections automatically
            use_cbc_unit = False
            if apply_cbc_selections and src_unit:
                use_cbc_unit = True
            elif src.get("section") == "WBC_ABSOLUTE" and (abs_unit or src_unit):
                use_cbc_unit = True
                if not src_unit:
                    src_unit = abs_unit

            if use_cbc_unit:
                final_val = src["value"]
                final_unit = src_unit or st.get("st_unit", "")
                set_clauses = [
                    "result_value = ?",
                    "result_notes = COALESCE(NULLIF(TRIM(result_notes), ''), ?)",
                    "result_status = 'Entered'",
                    "updated_at = ?",
                ]
                flag_note = (
                    f"Analyzer {analyzer_model} [{calc_mode}] ({matched_key}: {src['value']} {final_unit})".strip()
                )
                params = [final_val, flag_note, now]
                if final_unit:
                    set_clauses.append("unit_snapshot = ?")
                    params.append(final_unit)
                if src_range:
                    set_clauses.append("ref_ranges_snapshot = ?")
                    params.append(src_range)
                params.append(st["id"])
                connection.execute(
                    f"UPDATE lab_order_subtests SET {', '.join(set_clauses)} WHERE id = ?",
                    params,
                )
                converted_val = final_val
                effective_lims_unit = final_unit
            else:
                converted_val = convert_value_for_target_unit(
                    matched_key, src["value"], src_unit, st.get("st_unit", "")
                )
                effective_lims_unit = st.get("st_unit", "")
                flag_note = f"Analyzer {analyzer_model} ({matched_key}: {src['value']} {src_unit})".strip()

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
                "raw_unit": src_unit,
                "converted_value": converted_val,
                "lims_unit": effective_lims_unit,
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
                "include_graphs": include_graphs,
                "calc_mode": calc_mode,
                "abs_unit": abs_unit,
                "unit_selections": unit_selections,
                "apply_cbc_selections": apply_cbc_selections,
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
        "include_graphs": include_graphs,
        "calc_mode": calc_mode,
        "abs_unit": abs_unit,
        "unit_selections": unit_selections,
        "updated_count": len(updated_subtests),
        "updated_subtests": updated_subtests,
        "skipped_verified": skipped_verified,
        "unmapped_keys": sorted(unmapped_params.keys()),
        "total_received_params": len(extracted),
    }


def get_latest_cbc_report_context(connection, order_id):
    """Return latest CBC analyzer options & graphs (if enabled) for an order."""
    if not order_id:
        return None
    try:
        row = connection.execute(
            """
            SELECT id, analyzer_model, abs_unit, raw_payload_json, mapped_results_json, created_at
            FROM lis_ingestions
            WHERE order_id = ? AND LOWER(COALESCE(analyzer_model, '')) LIKE '%erba%'
            ORDER BY id DESC LIMIT 1
            """,
            (order_id,),
        ).fetchone()
    except Exception:
        return None

    if row is None:
        return None

    try:
        raw_payload = json.loads(row["raw_payload_json"]) if row["raw_payload_json"] else {}
    except Exception:
        raw_payload = {}
    try:
        mapped = json.loads(row["mapped_results_json"]) if row["mapped_results_json"] else {}
    except Exception:
        mapped = {}

    cbc_data = raw_payload.get("cbc_data") if isinstance(raw_payload.get("cbc_data"), dict) else raw_payload
    cfg = raw_payload.get("config_snapshot") if isinstance(raw_payload.get("config_snapshot"), dict) else {}
    images = cbc_data.get("IMAGES") if isinstance(cbc_data.get("IMAGES"), dict) else {}

    include_graphs = mapped.get("include_graphs")
    if include_graphs is None:
        include_graphs = raw_payload.get("include_graphs")
    if include_graphs is None:
        include_graphs = cfg.get("include_graphs")
    if include_graphs is None:
        include_graphs = bool(images)
    include_graphs = bool(include_graphs)

    calc_mode = (
        mapped.get("calc_mode")
        or raw_payload.get("calc_mode")
        or cfg.get("calc_mode")
        or "analyzer"
    )
    unit_selections = (
        mapped.get("unit_selections")
        or raw_payload.get("unit_selections")
        or cfg.get("unit_selections")
        or {}
    )

    return {
        "ingestion_id": row["id"],
        "analyzer_model": row["analyzer_model"],
        "include_graphs": include_graphs,
        "calc_mode": calc_mode,
        "abs_unit": row["abs_unit"] or mapped.get("abs_unit") or "",
        "unit_selections": unit_selections,
        "images": images if include_graphs else {},
        "synced_at": row["created_at"],
    }


# ---------------------------------------------------------------------------
# Erba EM200 Biochemistry Analyzer (ASTM E1394-97) Support
# ---------------------------------------------------------------------------

EM200_PARAM_ALIAS_MAP = {
    "HA1cD": ["hba1c", "hb a1c", "glycated hemoglobin", "glycated haemoglobin", "glycosylated hemoglobin", "ha1cd", "a1c"],
    "MBG": ["mean blood glucose", "estimated average glucose", "average blood glucose", "eag", "mbg"],
    "GLU": ["fasting plasma glucose", "fasting blood sugar", "random blood sugar", "post prandial blood sugar", "blood glucose", "plasma glucose", "glucose", "fbs", "rbs", "ppbs", "glu"],
    "CRENZ": ["serum creatinine", "creatinine", "crenz", "creat"],
    "UREA": ["blood urea", "serum urea", "urea"],
    "ALBD": ["serum albumin", "albumin", "albd", "alb"],
    "ALPU": ["alkaline phosphatase (alp)", "alkaline phosphatase", "alp", "alpu"],
    "BIDD": ["bilirubin (direct)", "direct bilirubin", "bilirubin direct", "bidd", "d.bil", "dbil"],
    "BIT": ["bilirubin (total)", "total bilirubin", "bilirubin total", "bit", "t.bil", "tbil"],
    "CA": ["serum calcium", "calcium", "ca"],
    "CHOL": ["total cholesterol", "serum cholesterol", "cholesterol", "chol"],
    "FED": ["serum iron", "iron (fe)", "iron", "fed", "fe"],
    "HDLC": ["hdl cholesterol", "hdl-c", "hdl", "hdlc"],
    "PRO": ["total protein", "serum protein", "protein (total)", "protein total", "tp", "pro"],
    "SGOTD": ["sgot / ast", "sgot/ast", "ast (sgot)", "sgot", "ast", "sgotd"],
    "SGPTD": ["sgpt / alt", "sgpt/alt", "alt (sgpt)", "sgpt", "alt", "sgptd"],
    "TRIG": ["triglycerides", "triglyceride", "tg", "trig"],
    "UA": ["serum uric acid", "uric acid", "ua"],
    "UIBC": ["uibc", "unsaturated iron binding capacity"],
}


def _is_em200_order_item(item_dict):
    """Return True if an order item belongs to EM200 biochemistry / HbA1c / serology."""
    if _is_cbc_order_item(item_dict):
        return False
    code = (item_dict.get("ht_code") or "").strip().lower()
    heading = (item_dict.get("ht_heading") or "").strip().lower()
    name = (item_dict.get("ht_name") or "").strip().lower()
    if any(k in heading for k in ("biochemistry", "lipid", "liver", "kidney", "renal", "sugar", "glucose", "hba1c", "iron")):
        return True
    if code in {
        "fbs", "rbs", "ppbs", "kft", "rft", "lft", "lipid", "hba1c", "iron", "iron_profile",
        "glucose", "sugar", "creat", "urea", "uric_acid", "calcium", "sgot", "sgpt", "alp",
        "bil_total", "bil_direct", "total_protein", "albumin", "chol", "trig", "hdl", "uibc",
    }:
        return True
    if any(k in name for k in (
        "glucose", "sugar", "kidney", "renal", "liver", "lipid", "cholesterol", "hba1c",
        "iron", "urea", "creatinine", "bilirubin", "uric acid", "calcium", "protein",
        "albumin", "sgot", "sgpt", "alkaline phosphatase", "triglyceride", "uibc", "hdl",
    )):
        return True
    for st in item_dict.get("sub_tests", []):
        if _match_subtest_to_em200_key(st.get("st_name"), EM200_PARAM_ALIAS_MAP):
            return True
    return False


def _match_subtest_to_em200_key(subtest_name, available_keys):
    """Find best matching EM200 assay key for a LIMS lab_order_subtests.name_snapshot."""
    name_clean = re.sub(r"\s+", " ", (subtest_name or "").strip().lower())
    if not name_clean:
        return None

    # 1. Exact key match
    for key in available_keys:
        if name_clean == key.lower():
            return key

    # 2. Exact alias match
    for key, aliases in EM200_PARAM_ALIAS_MAP.items():
        if key not in available_keys:
            continue
        if name_clean in aliases:
            return key

    # 3. Longest word-boundary alias match
    candidates = []
    for key, aliases in EM200_PARAM_ALIAS_MAP.items():
        if key not in available_keys:
            continue
        # Guard: avoid matching "cholesterol" to "HDL Cholesterol" / "LDL Cholesterol" / "VLDL Cholesterol" / "Ratio"
        if key == "CHOL" and any(w in name_clean for w in ("hdl", "ldl", "vldl", "ratio")):
            continue
        if key == "HDLC" and ("ratio" in name_clean or "non-hdl" in name_clean):
            continue
        if key == "GLU" and "mean" in name_clean:
            continue
        if key == "UREA" and ("nitrogen" in name_clean or "bun" in name_clean):
            continue
        if key == "BIT" and ("direct" in name_clean or "indirect" in name_clean):
            continue
        if key == "BIDD" and "indirect" in name_clean:
            continue
        if key == "PRO" and any(w in name_clean for w in ("urine", "lipoprotein", "c-reactive", "crp")):
            continue
        for alias in aliases:
            pattern = r"(?<![a-z0-9])" + re.escape(alias) + r"(?![a-z0-9])"
            if re.search(pattern, name_clean):
                candidates.append((len(alias), key))

    if candidates:
        candidates.sort(key=lambda pair: pair[0], reverse=True)
        return candidates[0][1]

    return None


def parse_em200_astm_message(raw_text):
    """Parse an Erba EM200/EM360 ASTM E1394-97 message into structured sample & result records."""
    if not raw_text or not str(raw_text).strip():
        raise ValueError("Empty ASTM message.")

    cleaned = str(raw_text)
    cleaned = cleaned.replace("<STX>", "").replace("<ETX>", "\n").replace("<CR>", "\r").replace("<LF>", "\n")
    cleaned = cleaned.replace("\x02", "").replace("\x03", "\n").replace("\x05", "").replace("\x04", "")

    lines = [ln.strip() for ln in re.split(r"[\r\n]+", cleaned) if ln.strip()]

    header_time = ""
    patient_name = ""
    patient_id_field = ""
    sample_barcode = ""
    sample_type = ""
    requested_tests = []
    results = {}
    comments = []

    for line in lines:
        # Strip optional leading frame number on H record (e.g. "1H|`^&|...")
        if re.match(r"^\d+H\|", line):
            line = line[1:]
        # Strip trailing checksum lines like "23"
        if re.match(r"^[0-9A-Fa-f]{2}$", line):
            continue

        parts = line.split("|")
        rec_type = parts[0].strip().upper() if parts else ""

        if rec_type == "H":
            if len(parts) > 13:
                header_time = parts[13].strip()
        elif rec_type == "P":
            if len(parts) > 2:
                patient_id_field = parts[2].strip()
            if len(parts) > 5:
                patient_name = parts[5].strip()
        elif rec_type == "O":
            if len(parts) > 2:
                sample_barcode = parts[2].strip()
            if len(parts) > 4 and parts[4].strip():
                for t_token in parts[4].split("`"):
                    t_code = t_token.replace("^", "").strip()
                    if t_code:
                        requested_tests.append(t_code)
            if len(parts) > 15:
                sample_type = parts[15].strip()
        elif rec_type == "R":
            if len(parts) >= 4:
                raw_test = parts[2].strip()
                test_code = raw_test.split("^")[-1].strip() if "^" in raw_test else raw_test
                val = parts[3].strip()
                unit = parts[4].strip() if len(parts) > 4 else ""
                ref_range = parts[5].strip() if len(parts) > 5 else ""
                flag = parts[6].strip() if len(parts) > 6 else ""
                status = parts[8].strip() if len(parts) > 8 else ""
                timestamp = parts[12].strip() if len(parts) > 12 else ""
                if test_code and val:
                    results[test_code] = {
                        "value": val,
                        "unit": unit,
                        "range": ref_range,
                        "flag": flag,
                        "status": status,
                        "timestamp": timestamp,
                    }
        elif rec_type == "C":
            if len(parts) > 3 and parts[3].strip():
                comments.append(parts[3].strip())

    return {
        "analyzer_model": "Erba EM200",
        "header_time": header_time,
        "patient_name": patient_name,
        "patient_id_field": patient_id_field,
        "sample_barcode": sample_barcode,
        "sample_type": sample_type or "SERUM",
        "requested_tests": requested_tests,
        "results": results,
        "comments": comments,
    }


def _find_order_by_barcode(connection, barcode):
    """Find a lab_order whose specimens_data JSON contains the given barcode."""
    code_clean = (barcode or "").strip()
    if not code_clean:
        return None
    code_lower = code_clean.lower()

    rows = connection.execute(
        """
        SELECT * FROM lab_orders
        WHERE specimens_data IS NOT NULL AND specimens_data LIKE ?
        ORDER BY id DESC LIMIT 20
        """,
        (f"%{code_clean}%",),
    ).fetchall()

    for row in rows:
        raw_spec = row["specimens_data"]
        try:
            specs = json.loads(raw_spec) if isinstance(raw_spec, str) else raw_spec
        except Exception:
            continue
        if not isinstance(specs, list):
            continue
        for sp in specs:
            if isinstance(sp, dict) and str(sp.get("barcode") or "").strip().lower() == code_lower:
                return row
    return None


def lookup_order_for_em200(connection, query):
    """Find an active LIMS patient & order by specimen barcode, Order No (R1), Patient ID (P1), or Machine ID."""
    raw = (query or "").strip()
    if not raw:
        raise ValueError("A Barcode, Order No, or Patient ID is required.")

    q_lower = raw.lower()
    patient_row = None
    explicit_order_row = _find_order_by_barcode(connection, raw)

    if explicit_order_row is not None:
        patient_row = connection.execute(
            "SELECT * FROM patients WHERE id = ? AND is_active = 1",
            (explicit_order_row["patient_record_id"],),
        ).fetchone()
    else:
        explicit_order_row = connection.execute(
            "SELECT * FROM lab_orders WHERE LOWER(COALESCE(order_no, '')) = ? ORDER BY id DESC LIMIT 1",
            (q_lower,),
        ).fetchone()
        if explicit_order_row is not None:
            patient_row = connection.execute(
                "SELECT * FROM patients WHERE id = ? AND is_active = 1",
                (explicit_order_row["patient_record_id"],),
            ).fetchone()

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

    target_order = None
    if explicit_order_row is not None:
        target_order = order_to_dict(connection, explicit_order_row)
    else:
        order_rows = connection.execute(
            "SELECT * FROM lab_orders WHERE patient_record_id = ? ORDER BY id DESC LIMIT 10",
            (patient_row["id"],),
        ).fetchall()
        if order_rows:
            from .orders_service import orders_to_dicts
            serialized = orders_to_dicts(connection, order_rows)
            for o in serialized:
                if any(_is_em200_order_item(it) for it in o.get("items", [])):
                    target_order = o
                    break
            if target_order is None:
                target_order = serialized[0]

    em200_items = []
    em200_test_codes = []
    if target_order:
        em200_items = [it for it in target_order.get("items", []) if _is_em200_order_item(it)]
        seen_codes = set()
        for it in em200_items:
            for st in it.get("sub_tests", []):
                if (st.get("st_type") or "").strip().lower() == "heading":
                    continue
                k = _match_subtest_to_em200_key(st.get("st_name"), EM200_PARAM_ALIAS_MAP)
                if k and k not in seen_codes:
                    seen_codes.add(k)
                    em200_test_codes.append(k)

    return {
        "patient": patient_dict,
        "order": target_order,
        "has_em200_item": len(em200_items) > 0,
        "em200_items": em200_items,
        "em200_test_codes": em200_test_codes,
    }


def ingest_em200_results(connection, payload):
    """Store Erba EM200 payload (JSON or raw ASTM) in lis_ingestions and populate matching LIMS subtests."""
    if not isinstance(payload, dict):
        raise ValueError("A valid JSON object is required.")

    raw_astm = payload.get("astm_message") or payload.get("raw_astm")
    parsed_astm = None
    if raw_astm and isinstance(raw_astm, str):
        parsed_astm = parse_em200_astm_message(raw_astm)

    sample_barcode = str(
        payload.get("sample_barcode")
        or payload.get("barcode")
        or payload.get("machine_sample_id")
        or (parsed_astm or {}).get("sample_barcode")
        or ""
    ).strip()

    lims_query = str(
        sample_barcode
        or payload.get("order_no")
        or payload.get("lims_patient_id")
        or ""
    ).strip()

    if not lims_query:
        raise ValueError("sample_barcode (or order_no / lims_patient_id) is required.")

    analyzer_model = str(payload.get("analyzer_model") or "Erba EM200").strip() or "Erba EM200"

    raw_results = (
        payload.get("results")
        or payload.get("metrics")
        or (parsed_astm or {}).get("results")
        or {}
    )
    if not isinstance(raw_results, dict) or not raw_results:
        raise ValueError("No EM200 test results were found in the payload.")

    # Normalize keys preserving case of canonical EM200 codes (e.g. HA1cD)
    canonical_by_lower = {k.lower(): k for k in EM200_PARAM_ALIAS_MAP}
    extracted = {}
    for k, item in raw_results.items():
        k_str = str(k).strip()
        canon_key = canonical_by_lower.get(k_str.lower(), k_str.upper())
        if isinstance(item, dict):
            val = str(item.get("value", "") or "").strip()
            if val:
                extracted[canon_key] = {
                    "value": val,
                    "unit": str(item.get("unit", "") or "").strip(),
                    "range": str(item.get("range") or item.get("ref_range") or "").strip(),
                    "flag": str(item.get("flag") or "").strip(),
                }
        elif item is not None and str(item).strip():
            extracted[canon_key] = {
                "value": str(item).strip(),
                "unit": "",
                "range": "",
                "flag": "",
            }

    if not extracted:
        raise ValueError("No valid EM200 result values were found in the payload.")

    lookup = lookup_order_for_em200(connection, lims_query)
    if lookup is None:
        raise LookupError(f"No patient or order found matching barcode/ID '{lims_query}'.")

    patient = lookup["patient"]
    order = lookup["order"]
    if order is None:
        raise LookupError(f"Patient {patient['patientId']} ({patient['patient_name']}) has no lab orders in LIMS.")

    target_items = lookup["em200_items"] or order.get("items", [])
    now = utc_now()
    updated_subtests = []
    skipped_verified = []
    matched_keys = set()

    for item in target_items:
        for st in item.get("sub_tests", []):
            if (st.get("st_type") or "").strip().lower() == "heading":
                continue

            matched_key = _match_subtest_to_em200_key(st.get("st_name"), extracted)
            if not matched_key:
                continue

            matched_keys.add(matched_key)
            if st.get("result_status") == "Verified":
                skipped_verified.append({
                    "subtest_id": st["id"],
                    "st_name": st["st_name"],
                    "erba_key": matched_key,
                })
                continue

            src = extracted[matched_key]
            flag_note = f"Analyzer {analyzer_model} ({matched_key}: {src['value']} {src['unit']})".strip()

            connection.execute(
                """
                UPDATE lab_order_subtests
                SET result_value = ?, result_notes = COALESCE(NULLIF(TRIM(result_notes), ''), ?),
                    result_status = 'Entered', updated_at = ?
                WHERE id = ?
                """,
                (src["value"], flag_note, now, st["id"]),
            )
            updated_subtests.append({
                "subtest_id": st["id"],
                "st_name": st["st_name"],
                "erba_key": matched_key,
                "raw_value": src["value"],
                "raw_unit": src["unit"],
                "lims_unit": st.get("st_unit", ""),
            })

    if updated_subtests and order.get("order_status") == "Pending":
        connection.execute(
            "UPDATE lab_orders SET order_status = 'In Progress' WHERE id = ? AND order_status = 'Pending'",
            (order["id"],),
        )

    unmapped_params = {k: v for k, v in extracted.items() if k not in matched_keys}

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
            sample_barcode or None,
            analyzer_model,
            None,
            None,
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
        "sample_barcode": sample_barcode,
        "analyzer_model": analyzer_model,
        "updated_count": len(updated_subtests),
        "updated_subtests": updated_subtests,
        "skipped_verified": skipped_verified,
        "unmapped_keys": sorted(unmapped_params.keys()),
        "total_received_params": len(extracted),
    }
