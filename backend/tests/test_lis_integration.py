"""Integration & end-to-end connectivity tests for Erba H560 <-> Labora+ LIMS LIS Bridge."""
import importlib
import json
import os
import sys
import threading
from pathlib import Path

import pytest
from werkzeug.serving import make_server

BACKEND_DIR = Path(__file__).resolve().parent.parent
ERBA_DIR = Path(r"d:\MY SOFTWARES\LAB SOFTWARE CBC ERBA - Copy")
sys.path.insert(0, str(BACKEND_DIR))
sys.path.insert(0, str(ERBA_DIR))


SAMPLE_HL7 = """MSH|^~\\&|H560|Erba|||20251229145248||ORU^R01|20251229_145139_215|P|2.3.1||||||UNICODE
PID|1||||^HARVINDER KAUR
PV1|1
OBR|1||2559|01001^Automated Count^99MRC||20251229145117|20251229145139|||||||20251229145117||||||||||HM||||||||admin
OBX|1|NM|30525-0^Age^LN||50|yr|||||F
OBX|2|NM|6690-2^WBC^LN||6.67|10*3/uL|3.50-9.50|~N|||F
OBX|3|NM|770-8^NEU%^LN||62.0|%|40.0-75.0|~N|||F
OBX|4|NM|736-9^LYM%^LN||28.3|%|20.0-50.0|~N|||F
OBX|5|NM|5905-5^MON%^LN||7.0|%|3.0-10.0|~N|||F
OBX|6|NM|713-8^EOS%^LN||2.1|%|0.4-8.0|~N|||F
OBX|7|NM|706-2^BAS%^LN||0.6|%|0.0-1.0|~N|||F
OBX|8|NM|751-8^NEU#^LN||4.13|10*3/uL|1.80-6.30|~N|||F
OBX|9|NM|731-0^LYM#^LN||1.89|10*3/uL|1.10-3.20|~N|||F
OBX|10|NM|789-8^RBC^LN||4.03|10*6/uL|3.80-5.80|~N|||F
OBX|11|NM|718-7^HGB^LN||10.1|g/dL|11.5-17.5|L~A|||F
OBX|12|NM|4544-3^HCT^LN||31.0|%|35.0-50.0|L~A|||F
OBX|13|NM|787-2^MCV^LN||76.9|fL|82.0-100.0|L~A|||F
OBX|14|NM|785-6^MCH^LN||24.9|pg|27.0-34.0|L~A|||F
OBX|15|NM|786-4^MCHC^LN||32.4|g/dL|31.6-35.4|~N|||F
OBX|16|NM|788-0^RDW-CV^LN||13.3|%|11.0-16.0|~N|||F
OBX|17|NM|777-3^PLT^LN||270|10*3/uL|125-350|~N|||F
OBX|18|NM|32623-1^MPV^LN||9.7|fL|6.5-12.0|~N|||F
"""


@pytest.fixture()
def isolated_lims_app(tmp_path, monkeypatch):
    db_file = tmp_path / "test_lims.db"
    monkeypatch.setenv("DATABASE_URL", "")
    monkeypatch.setenv("LIMS_DB_PATH", str(db_file))
    monkeypatch.setenv("LIS_API_KEY", "test_lis_key_123")

    import database as lims_db
    import app as lims_app_mod

    lims_db.DATABASE_URL = ""
    lims_db.SQLITE_PATH = db_file
    lims_db.DATABASE_PATH = db_file

    flask_app = lims_app_mod.create_app()
    with flask_app.app_context():
        lims_db.init_db()
        conn = lims_db.get_db()
        cbc_row = conn.execute("SELECT head_test_id FROM head_tests WHERE ht_code = 'CBC'").fetchone()
        from services.patients_service import insert_patient
        from services.orders_service import create_order_for_patient

        p = insert_patient(
            conn,
            {
                "honorific_title": "Mrs.",
                "patient_name": "Harvinder Kaur",
                "patient_age": 50,
                "patient_age_type": "Years",
                "patient_gender": "Female",
                "patient_phone": "9999999999",
                "patient_email": None,
                "patient_address": None,
                "machine_id": None,
                "patient_relation": None,
                "patient_relation_name": None,
                "sample_collected": 1,
            },
        )
        p_row = conn.execute("SELECT * FROM patients WHERE id = ?", (p["id"],)).fetchone()
        order = create_order_for_patient(conn, p_row, [cbc_row["head_test_id"]], 0, sample_collected=True)
        conn.commit()

    return flask_app, p, order


def test_lis_auth_and_end_to_end_ingestion(isolated_lims_app, tmp_path):
    flask_app, patient, order = isolated_lims_app
    client = flask_app.test_client()
    headers = {"X-LIS-API-Key": "test_lis_key_123"}

    # 1. Auth enforcement
    assert client.get("/api/lis/ping").status_code == 401
    assert client.get("/api/lis/ping", headers={"X-LIS-API-Key": "wrong"}).status_code == 401
    assert client.get("/api/lis/ping", headers=headers).status_code == 200

    # 2. Lookup by Patient ID, bare number, and Order No
    for q in (patient["patientId"], str(patient["id"]), order["order_no"]):
        res = client.get(f"/api/lis/lookup?query={q}", headers=headers)
        assert res.status_code == 200
        body = res.get_json()
        assert body["patient"]["patientId"] == patient["patientId"]
        assert body["has_cbc_item"] is True
        assert body["order"]["order_no"] == order["order_no"]

    # 3. Parse HL7 using actual Erba parserModule + build full payload via lims_sync
    import importlib.util
    import parserModule
    import lims_sync

    spec = importlib.util.spec_from_file_location("erba_database", ERBA_DIR / "database.py")
    erba_db_mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(erba_db_mod)

    parsed = parserModule.parse_hl7_data(SAMPLE_HL7)
    parsed["LIMS_PATIENT_ID"] = patient["patientId"]

    erba_db_path = tmp_path / "erba_test.db"
    erba_db = erba_db_mod.DatabaseManager(str(erba_db_path))
    rec_id, _ = erba_db.add_record(parsed, raw_data=SAMPLE_HL7)
    erba_db.queue_for_lims_sync(rec_id, patient["patientId"])

    cfg = {
        "abs_unit": "cells/μL",
        "ref_ranges_general": {"WBC": "4.5 - 10.0"},
        "ref_ranges_10_3": {"NEU#": "1.80 - 6.30"},
        "ref_ranges_cells": {"NEU#": "1800 - 6300"},
    }
    full_payload = lims_sync.build_cbc_sync_payload(
        record_id=rec_id,
        cbc_data=parsed,
        lims_patient_id=patient["patientId"],
        raw_hl7=SAMPLE_HL7,
        config_data=cfg,
    )

    ingest_res = client.post("/api/lis/cbc-results", json=full_payload, headers=headers)
    assert ingest_res.status_code == 200, ingest_res.get_json()
    ingest_data = ingest_res.get_json()["result"]
    assert ingest_data["order_no"] == order["order_no"]
    assert ingest_data["updated_count"] == 8  # All 8 standard CBC subtests populated
    assert "NEU%" in ingest_data["unmapped_keys"]  # Extra parameters preserved in raw ingestion

    # 4. Verify unit conversions in LIMS order (via authenticated LIMS web session)
    web_client = flask_app.test_client()
    login_res = web_client.post("/api/auth/login", json={
        "lab_code": "LAB01", "username": "admin", "password": "admin123"
    })
    assert login_res.status_code == 200
    diag_res = web_client.get(f"/api/diagnosis/orders/{order['id']}")
    assert diag_res.status_code == 200
    diag_order = diag_res.get_json()
    assert diag_order["order_status"] == "In Progress"
    assert diag_order["patient"]["machine_id"] == "2559"

    sub_by_name = {st["st_name"]: st for st in diag_order["items"][0]["sub_tests"]}
    assert sub_by_name["Haemoglobin (Hb)"]["result_value"] == "10.1"
    assert sub_by_name["Total RBC Count"]["result_value"] == "4.03"
    assert sub_by_name["Total Leukocyte Count (WBC)"]["result_value"] == "6670"
    assert sub_by_name["Platelet Count"]["result_value"] == "2.70"
    assert sub_by_name["Packed Cell Volume (PCV)"]["result_value"] == "31.0"
    assert sub_by_name["Mean Corpuscular Volume (MCV)"]["result_value"] == "76.9"
    assert sub_by_name["Mean Corpuscular Hemoglobin (MCH)"]["result_value"] == "24.9"
    assert sub_by_name["MCHC"]["result_value"] == "32.4"

    # 5. Verify full raw payload stored in lis_ingestions for later inspection
    hist_res = client.get(f"/api/lis/orders/{order['id']}/ingestions", headers=headers)
    assert hist_res.status_code == 200
    ingestions = hist_res.get_json()["ingestions"]
    assert len(ingestions) == 1
    assert ingestions[0]["abs_unit"] == "cells/μL"
    assert ingestions[0]["raw_payload"]["cbc_data"]["WBC"]["NEU%"]["value"] == "62.0"
    assert ingestions[0]["raw_payload"]["config_snapshot"]["abs_unit"] == "cells/μL"

    # 6. Verify live HTTP connectivity with LimsClient over real TCP socket
    server = make_server("127.0.0.1", 0, flask_app)
    port = server.server_port
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        live_client = lims_sync.LimsClient(f"http://127.0.0.1:{port}", "test_lis_key_123")
        ok_ping, _ = live_client.ping()
        assert ok_ping is True

        ok_lookup, lookup_data = live_client.lookup_patient(patient["patientId"])
        assert ok_lookup is True
        assert lookup_data["order"]["order_no"] == order["order_no"]

        ok_push, push_data = live_client.push_cbc_record(full_payload)
        assert ok_push is True
        assert push_data["result"]["order_no"] == order["order_no"]
    finally:
        server.shutdown()

    # 7. Verify protection: verified subtests are NOT overwritten by analyzer re-push
    verify_res = web_client.post(f"/api/diagnosis/orders/{order['id']}/verify")
    assert verify_res.status_code == 200
    repush_res = client.post("/api/lis/cbc-results", json=full_payload, headers=headers)
    assert repush_res.status_code == 200
    repush_result = repush_res.get_json()["result"]
    assert repush_result["updated_count"] == 0
    assert len(repush_result["skipped_verified"]) == 8
