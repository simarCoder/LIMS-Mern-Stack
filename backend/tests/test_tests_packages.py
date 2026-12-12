"""Tests for per-test customizations (specimen tube, interpretation, TAT, fasting) and Test Packages API."""

import sys
import tempfile
from pathlib import Path

import pytest

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

import app as app_module
import database as db_module


@pytest.fixture()
def isolated_lims_client(monkeypatch):
    with tempfile.TemporaryDirectory() as tmpdir:
        tmp_db = Path(tmpdir) / "test_tests_pkg.db"
        monkeypatch.setattr(db_module, "DATABASE_URL", "")
        monkeypatch.setattr(db_module, "SQLITE_PATH", tmp_db)
        monkeypatch.setattr(db_module, "DATABASE_PATH", tmp_db)

        flask_app = app_module.create_app()
        flask_app.config["TESTING"] = True
        client = flask_app.test_client()

        # Login as seeded developer user
        res = client.post(
            "/api/auth/login",
            json={"lab_code": "LAB01", "username": "developer", "password": "dev123"},
        )
        assert res.status_code == 200
        yield client


def test_per_test_tube_customization_and_packages_crud(isolated_lims_client):
    client = isolated_lims_client

    # 1. Fetch catalog & verify HBA1C has default edta tube
    tests_res = client.get("/api/tests?all=1")
    assert tests_res.status_code == 200
    tests = tests_res.get_json()
    hba1c = next(t for t in tests if t["ht_code"] == "HBA1C")
    assert hba1c["ht_specimen_type"] == "edta"

    # 2. Switch HBA1C tube to serum_sst (Yellow Cap) + add interpretation & customizations
    upd_res = client.put(
        f"/api/tests/{hba1c['head_test_id']}",
        json={
            "ht_code": "HBA1C",
            "ht_name": hba1c["ht_name"],
            "ht_heading": "Biochemistry",
            "ht_type": "Panel",
            "ht_amount": 500,
            "ht_status_id": hba1c["ht_status_id"],
            "ht_specimen_type": "serum_sst",
            "ht_sample_volume": "3 mL",
            "ht_tat": "Same Day",
            "ht_fasting_required": False,
            "ht_notes": "Now processed in Yellow Cap Serum tube",
            "ht_interpretation": "Normal < 5.7%, Prediabetes 5.7-6.4%, Diabetes >= 6.5%",
            "sub_tests": hba1c["sub_tests"],
        },
    )
    assert upd_res.status_code == 200
    updated = upd_res.get_json()["test"]
    assert updated["ht_specimen_type"] == "serum_sst"
    assert updated["ht_sample_volume"] == "3 mL"
    assert updated["ht_tat"] == "Same Day"
    assert "Diabetes" in updated["ht_interpretation"]

    # 3. Create a Package bundling CBC + HBA1C
    cbc = next(t for t in tests if t["ht_code"] == "CBC")
    pkg_res = client.post(
        "/api/packages",
        json={
            "pkg_code": "DIAB_BASIC",
            "pkg_name": "Diabetes Care Basic",
            "pkg_description": "CBC + HbA1c screening",
            "pkg_amount": 650,
            "pkg_status_id": 1,
            "test_ids": [cbc["head_test_id"], hba1c["head_test_id"]],
        },
    )
    assert pkg_res.status_code == 201
    pkg = pkg_res.get_json()["package"]
    assert pkg["pkg_code"] == "DIAB_BASIC"
    assert pkg["individual_total"] == 850.0
    assert pkg["savings"] == 200.0
    assert len(pkg["tests"]) == 2

    # 4. List packages
    list_res = client.get("/api/packages?all=1")
    assert list_res.status_code == 200
    assert len(list_res.get_json()) == 1

    # 5. Delete package
    del_res = client.delete(f"/api/packages/{pkg['package_id']}")
    assert del_res.status_code == 200
