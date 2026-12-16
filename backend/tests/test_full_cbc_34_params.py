"""Verify all 34 Erba H560 CBC parameters (including *ALY, *LIC, *NRBC, *Mentzr, *RDWI) ingest cleanly."""
import os
import sys
import tempfile
from pathlib import Path

_TMP_DIR = tempfile.TemporaryDirectory()
_TMP_DB = str(Path(_TMP_DIR.name) / "test_cbc_34.db")
os.environ["DATABASE_URL"] = "sqlite"
os.environ["LIMS_DB_PATH"] = _TMP_DB
os.environ["LIS_API_KEY"] = "test_key_34"

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

import database as lims_db  # noqa: E402
lims_db.DATABASE_URL = ""
lims_db.SQLITE_PATH = Path(_TMP_DB)
lims_db.DATABASE_PATH = Path(_TMP_DB)

from app import create_app  # noqa: E402
from services.patients_service import insert_patient  # noqa: E402
from services.orders_service import create_order_for_patient  # noqa: E402


def test_full_34_cbc_parameter_ingestion():
    app = create_app()
    with app.app_context():
        lims_db.init_db()
        conn = lims_db.get_db()
        cbc_row = conn.execute("SELECT head_test_id FROM head_tests WHERE ht_code = 'CBC'").fetchone()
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

    # Exact 34-parameter payload matching the user's HL7 machine output
    payload = {
        "lims_patient_id": p["patientId"],
        "machine_sample_id": "2559",
        "analyzer_model": "Erba H560",
        "cbc_data": {
            "WBC": {
                "WBC": {"value": "6.67", "unit": "10*3/uL", "range": "3.50-9.50"},
                "NEU%": {"value": "62.0", "unit": "%", "range": "40.0-75.0"},
                "LYM%": {"value": "28.3", "unit": "%", "range": "20.0-50.0"},
                "MON%": {"value": "7.0", "unit": "%", "range": "3.0-10.0"},
                "EOS%": {"value": "2.1", "unit": "%", "range": "0.4-8.0"},
                "BAS%": {"value": "0.6", "unit": "%", "range": "0.0-1.0"},
            },
            "WBC_ABSOLUTE": {
                "NEU#": {"value": "4.13", "unit": "10*3/uL", "range": "1.80-6.30"},
                "LYM#": {"value": "1.89", "unit": "10*3/uL", "range": "1.10-3.20"},
                "MON#": {"value": "0.47", "unit": "10*3/uL", "range": "0.10-0.60"},
                "EOS#": {"value": "0.14", "unit": "10*3/uL", "range": "0.02-0.52"},
                "BAS#": {"value": "0.04", "unit": "10*3/uL", "range": "0.00-0.06"},
                "*ALY#": {"value": "0.03", "unit": "10*3/uL", "range": "0.00-0.20"},
                "*LIC#": {"value": "0.02", "unit": "10*3/uL", "range": "0.00-0.20"},
                "*NRBC#": {"value": "0.000", "unit": "10*3/uL", "range": "0.000-9999.999"},
            },
            "WBC_EXTRA": {
                "*ALY%": {"value": "0.4", "unit": "%", "range": "0.0-2.0"},
                "*LIC%": {"value": "0.3", "unit": "%", "range": "0.0-2.5"},
                "*NRBC%": {"value": "0.00", "unit": "%", "range": "0.00-9999.99"},
            },
            "RBC": {
                "RBC": {"value": "4.03", "unit": "10*6/uL", "range": "3.80-5.80"},
                "HGB": {"value": "10.1", "unit": "g/dL", "range": "11.5-17.5"},
                "HCT": {"value": "31.0", "unit": "%", "range": "35.0-50.0"},
                "MCV": {"value": "76.9", "unit": "fL", "range": "82.0-100.0"},
                "MCH": {"value": "24.9", "unit": "pg", "range": "27.0-34.0"},
                "MCHC": {"value": "32.4", "unit": "g/dL", "range": "31.6-35.4"},
                "RDW-CV": {"value": "13.3", "unit": "%", "range": "11.0-16.0"},
                "RDW-SD": {"value": "42.2", "unit": "fL", "range": "35.0-56.0"},
                "*Mentzr": {"value": "19.05", "unit": "", "range": ""},
                "*RDWI": {"value": "254.07", "unit": "", "range": ""},
            },
            "PLATELET": {
                "PLT": {"value": "270", "unit": "10*3/uL", "range": "125-350"},
                "MPV": {"value": "9.7", "unit": "fL", "range": "6.5-12.0"},
                "PDW-SD": {"value": "13.1", "unit": "fL", "range": "9.0-17.0"},
                "PDW-CV": {"value": "16.1", "unit": "%", "range": "10.0-17.9"},
                "PCT": {"value": "0.264", "unit": "%", "range": "0.108-0.282"},
                "P-LCR": {"value": "35.7", "unit": "%", "range": "11.0-45.0"},
                "P-LCC": {"value": "96", "unit": "10*3/uL", "range": "30-90"},
            },
        },
    }

    client = app.test_client()
    res = client.post("/api/lis/cbc-results", json=payload, headers={"X-LIS-API-Key": "test_key_34"})
    assert res.status_code == 200, res.get_json()
    result = res.get_json()["result"]
    assert result["updated_count"] == 34, f"Expected 34 updated, got {result['updated_count']}, unmapped={result['unmapped_keys']}"
    assert result["unmapped_keys"] == []
    assert result["order_no"] == order["order_no"]


if __name__ == "__main__":
    test_full_34_cbc_parameter_ingestion()
    _TMP_DIR.cleanup()
    print("FULL 34-PARAMETER CBC INGESTION TEST PASSED!")
