"""Integration tests for Erba EM200 Biochemistry ASTM parser, barcode lookup, and ingestion."""
import json
import sys
from pathlib import Path

import pytest

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))


SAMPLE_EM200_ASTM_PANEL = """<STX>1H|`^&||||||||||P|E 1394-97|20261211141941<CR>
P|1|0|||archana|||F||||||||0|0<CR>
O|1|104043274326||^^^ALBD`^^^ALPU`^^^BIDD`^^^BIT`^^^CA`^^^CHOL`^^^HDLC`^^^SGOTD`^^^SGPTD`^^^TRIG`^^^UA`^^^CRENZ`^^^UREA`^^^GLU|||||||||||SERUM<CR>
R|1|^^^ALBD|3.44|g/dL|DEFAULT|A|A|F||||20261211121522<CR>
R|2|^^^ALPU|85|U/L|DEFAULT|A|A|F||||20261211120809<CR>
R|3|^^^BIDD|0.68|mg/dL|DEFAULT|A|A|F||||20261211120845<CR>
R|4|^^^BIT|1.44|mg/dL|DEFAULT|A|A|F||||20261211120921<CR>
R|5|^^^CA|7.4|mg/dL|DEFAULT|A|A|F||||20261211121446<CR>
R|6|^^^CHOL|133|mg/dL|DEFAULT|N|N|F||||20261211121222<CR>
R|7|^^^HDLC|34.9|mg/dL|DEFAULT|A|A|F||||20261211121316<CR>
R|8|^^^SGOTD|38.6|U/L|DEFAULT|N|N|F||||20261211120733<CR>
R|9|^^^SGPTD|37.6|U/L|DEFAULT|A|A|F||||20261211120657<CR>
R|10|^^^TRIG|124.1|mg/dL|DEFAULT|N|N|F||||20261211121146<CR>
R|11|^^^UA|5.3|mg/dL|DEFAULT|N|N|F||||20261211121352<CR>
R|12|^^^CRENZ|4.55|mg/dL|^DEFAULT|H|H|F||||20261211133007<CR>
R|13|^^^UREA|117.1|mg/dL|^DEFAULT|H|H|F||||20261211132949<CR>
R|14|^^^GLU|122.2|mg/dL|^DEFAULT|H|H|F||||20261211132913<CR>
L|1|N<CR>
<ETX>23<CR>
<LF>"""


@pytest.fixture()
def isolated_em200_app(tmp_path, monkeypatch):
    db_file = tmp_path / "test_em200_lims.db"
    monkeypatch.setenv("DATABASE_URL", "")
    monkeypatch.setenv("LIMS_DB_PATH", str(db_file))
    monkeypatch.setenv("LIS_API_KEY", "test_em200_key")

    import database as lims_db
    import app as lims_app_mod

    lims_db.DATABASE_URL = ""
    lims_db.SQLITE_PATH = db_file
    lims_db.DATABASE_PATH = db_file

    flask_app = lims_app_mod.create_app()
    with flask_app.app_context():
        lims_db.init_db()
        conn = lims_db.get_db()
        head_rows = conn.execute(
            "SELECT head_test_id, ht_code FROM head_tests WHERE LOWER(ht_code) IN ('fbs', 'kft', 'lft', 'lipid')"
        ).fetchall()
        head_ids = [r["head_test_id"] for r in head_rows]
        assert len(head_ids) == 4

        from services.patients_service import insert_patient
        from services.orders_service import create_order_for_patient

        p = insert_patient(
            conn,
            {
                "honorific_title": "Mrs.",
                "patient_name": "Archana Devi",
                "patient_age": 42,
                "patient_age_type": "Years",
                "patient_gender": "Female",
                "patient_phone": "9876543210",
                "patient_email": None,
                "patient_address": None,
                "machine_id": None,
                "patient_relation": None,
                "patient_relation_name": None,
                "sample_collected": 1,
            },
        )
        p_row = conn.execute("SELECT * FROM patients WHERE id = ?", (p["id"],)).fetchone()
        order = create_order_for_patient(conn, p_row, head_ids, 0, sample_collected=True)
        conn.execute(
            "UPDATE lab_orders SET specimens_data = ? WHERE id = ?",
            (
                json.dumps([
                    {
                        "specimenId": "serum_sst",
                        "specimenName": "Yellow Cap (Serum)",
                        "barcode": "104043274326",
                        "collected": True,
                        "status": "Collected",
                    }
                ]),
                order["id"],
            ),
        )
        conn.commit()

    return flask_app, p, order


def test_em200_lookup_by_barcode_and_astm_ingestion(isolated_em200_app):
    flask_app, patient, order = isolated_em200_app
    client = flask_app.test_client()
    headers = {"X-LIS-API-Key": "test_em200_key"}

    # 1. Lookup by specimen barcode
    lookup_res = client.get("/api/lis/em200-lookup?query=104043274326", headers=headers)
    assert lookup_res.status_code == 200
    lookup_body = lookup_res.get_json()
    assert lookup_body["patient"]["patientId"] == patient["patientId"]
    assert lookup_body["order"]["order_no"] == order["order_no"]
    assert lookup_body["has_em200_item"] is True
    assert set(["GLU", "CRENZ", "UREA", "BIT", "BIDD", "SGOTD", "SGPTD", "ALPU", "ALBD", "CHOL", "HDLC", "TRIG", "UA", "CA"]).issubset(
        set(lookup_body["em200_test_codes"])
    )

    # 2. Ingest raw ASTM message from EM200
    ingest_res = client.post(
        "/api/lis/em200-results",
        headers=headers,
        json={"astm_message": SAMPLE_EM200_ASTM_PANEL},
    )
    assert ingest_res.status_code == 200
    ingest_body = ingest_res.get_json()
    result = ingest_body["result"]
    assert result["sample_barcode"] == "104043274326"
    assert result["analyzer_model"] == "Erba EM200"
    assert result["updated_count"] == 14
    assert result["unmapped_keys"] == []

    # 3. Verify values landed in DB subtests
    mapped_by_key = {u["erba_key"]: u["raw_value"] for u in result["updated_subtests"]}
    assert mapped_by_key["GLU"] == "122.2"
    assert mapped_by_key["CRENZ"] == "4.55"
    assert mapped_by_key["UREA"] == "117.1"
    assert mapped_by_key["SGOTD"] == "38.6"
    assert mapped_by_key["SGPTD"] == "37.6"
    assert mapped_by_key["CHOL"] == "133"
    assert mapped_by_key["HDLC"] == "34.9"
    assert mapped_by_key["TRIG"] == "124.1"

    # 4. Verify ingestion history is stored
    hist_res = client.get(f"/api/lis/orders/{order['id']}/ingestions", headers=headers)
    assert hist_res.status_code == 200
    ingestions = hist_res.get_json()["ingestions"]
    assert len(ingestions) == 1
    assert ingestions[0]["analyzer_model"] == "Erba EM200"
    assert ingestions[0]["machine_sample_id"] == "104043274326"
