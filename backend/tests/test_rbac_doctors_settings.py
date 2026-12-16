"""Integration tests for RBAC, Production Cookie/CORS hardening, Referring Doctors & Commissions, and Lab Settings DB persistence."""
import os
import sys
import tempfile
from pathlib import Path

# Use an isolated temporary SQLite DB so production/cloud data is untouched
_TMP_DIR = tempfile.TemporaryDirectory()
_TMP_DB = str(Path(_TMP_DIR.name) / "test_lims_rbac.db")
os.environ["DATABASE_URL"] = ""
os.environ["LIMS_DB_PATH"] = _TMP_DB

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

from app import create_app  # noqa: E402
from database import init_db  # noqa: E402


def run_suite():
    app = create_app()
    with app.app_context():
        init_db()

    client = app.test_client()

    # 1. Unauthenticated requests must receive 401 across all protected modules
    for path in (
        "/api/patients",
        "/api/tests",
        "/api/orders",
        "/api/collections",
        "/api/samples",
        "/api/diagnosis/orders",
        "/api/doctors",
        "/api/doctors/commissions",
        "/api/settings/lab",
    ):
        r = client.get(path)
        assert r.status_code == 401, f"Expected 401 for unauthenticated {path}, got {r.status_code}"
    print("[1] Unauthenticated RBAC 401 checks passed across 9 routes.")

    # 2. Staff (user) role permissions vs restrictions
    r = client.post("/api/auth/login", json={"lab_code": "LAB01", "username": "staff", "password": "staff123"})
    assert r.status_code == 200
    assert client.get("/api/tests").status_code == 200
    assert client.get("/api/doctors").status_code == 200
    assert client.get("/api/settings/lab").status_code == 200

    # Staff blocked from Admin/Developer operations (403)
    assert client.post("/api/tests", json={"ht_code": "X", "ht_name": "X", "ht_status_id": 1}).status_code == 403
    assert client.post("/api/doctors", json={"doctor_name": "Dr. Block"}).status_code == 403
    assert client.get("/api/doctors/commissions").status_code == 403
    assert client.put("/api/settings/report", json={"report_config": {}}).status_code == 403
    assert client.put("/api/settings/receipt", json={"receipt_config": {}}).status_code == 403
    assert client.post("/api/diagnosis/orders/1/verify").status_code == 403
    assert client.delete("/api/patients/1").status_code == 403
    print("[2] Staff role read access & 403 Forbidden gates passed.")

    # 3. Admin role: Blocked from Developer-only Settings, allowed Referring Doctors + Verification
    client.post("/api/auth/logout")
    r = client.post("/api/auth/login", json={"lab_code": "LAB01", "username": "admin", "password": "admin123"})
    assert r.status_code == 200
    assert client.put("/api/settings/report", json={"report_config": {}}).status_code == 403
    assert client.put("/api/settings/receipt", json={"receipt_config": {}}).status_code == 403
    assert client.get("/api/settings/users").status_code == 403

    # Developer role: Lab Settings DB persistence + User Password management
    client.post("/api/auth/logout")
    r_dev = client.post("/api/auth/login", json={"lab_code": "LAB01", "username": "developer", "password": "dev123"})
    assert r_dev.status_code == 200

    # Save report & receipt configs to DB and verify retrieval
    r_rep = client.put("/api/settings/report", json={"report_config": {"page": {"marginTopMm": 12}, "toggles": {"warnOnDueReportRelease": True}}})
    assert r_rep.status_code == 200
    r_rec = client.put("/api/settings/receipt", json={"receipt_config": {"facility": {"name": "Labora+ Test DB Lab"}, "styling": {"receiptWidth": "180mm"}}})
    assert r_rec.status_code == 200

    r_cfg = client.get("/api/settings/lab")
    assert r_cfg.status_code == 200
    cfg_json = r_cfg.get_json()
    assert cfg_json["report_config"]["page"]["marginTopMm"] == 12
    assert cfg_json["receipt_config"]["facility"]["name"] == "Labora+ Test DB Lab"
    assert cfg_json["lab"]["lab_name"] == "Labora+ Test DB Lab"

    # Developer lists users and changes staff password
    r_users = client.get("/api/settings/users")
    assert r_users.status_code == 200
    users_list = r_users.get_json()["users"]
    staff_u = next(u for u in users_list if u["role"] == "user")
    assert client.put(f"/api/settings/users/{staff_u['user_id']}/password", json={"new_password": "newstaff99"}).status_code == 200
    client.post("/api/auth/logout")
    assert client.post("/api/auth/login", json={"lab_code": "LAB01", "username": staff_u["username"], "password": "newstaff99"}).status_code == 200

    # Switch back to Admin for Doctors & Verification checks
    client.post("/api/auth/logout")
    assert client.post("/api/auth/login", json={"lab_code": "LAB01", "username": "admin", "password": "admin123"}).status_code == 200
    print("[3] Developer-only settings, user password updates & Admin 403 gates passed.")

    # Create Referring Doctor (15% commission)
    r_doc = client.post("/api/doctors", json={
        "doctor_name": "Dr. Kavita Mehta",
        "clinic_name": "Mehta Heart Care",
        "phone": "9811122233",
        "commission_pct": 15,
    })
    assert r_doc.status_code == 201
    doc_id = r_doc.get_json()["doctor"]["doctor_id"]

    # Fetch active test IDs
    tests = client.get("/api/tests").get_json()
    assert len(tests) > 0
    t_id = tests[0]["head_test_id"]

    # Register patient + order with custom rate 1000 -> expected commission 150.00
    r_reg = client.post("/api/registrations", json={
        "patient": {
            "honorific_title": "Mr.",
            "patient_name": "Commission Patient",
            "patient_age": 38,
            "patient_age_type": "Years",
            "patient_gender": "Male",
        },
        "head_test_ids": [t_id],
        "test_rates": {str(t_id): 1000},
        "discount": 0,
        "paid_amount": 400,
        "payment_mode": "Cash",
        "referring_doctor_id": doc_id,
        "referring_doctor_name": "Dr. Kavita Mehta",
    })
    assert r_reg.status_code == 201, r_reg.get_json()
    order = r_reg.get_json()["order"]
    assert order["referring_doctor_id"] == doc_id
    assert order["referring_doctor_name"] == "Dr. Kavita Mehta"
    assert order["referring_commission_amt"] == 150.0
    assert order["due_amount"] == 600.0

    # Commission Ledger endpoint check
    r_comm = client.get("/api/doctors/commissions")
    assert r_comm.status_code == 200
    comm_data = r_comm.get_json()
    assert comm_data["summary"]["total_commission"] == 150.0
    assert len(comm_data["doctors"]) == 1
    assert comm_data["doctors"][0]["doctor_name"] == "Dr. Kavita Mehta"
    print("[4] Referring Doctor registration, order snapshot, and commission ledger passed.")

    # Admin can verify diagnostic order & delete doctor (soft-deactivate since linked to order)
    r_verify = client.post(f"/api/diagnosis/orders/{order['id']}/verify")
    assert r_verify.status_code == 200
    assert r_verify.get_json()["order"]["verified_by"] in ("Lab Administrator", "admin")

    r_del_doc = client.delete(f"/api/doctors/{doc_id}")
    assert r_del_doc.status_code == 200
    assert r_del_doc.get_json()["soft_deleted"] is True
    print("[5] Admin verify signature & doctor soft-deactivation passed.")

    # 4. Production Cookie & CORS configuration test
    os.environ["FLASK_ENV"] = "production"
    try:
        prod_app = create_app()
        assert prod_app.config["SESSION_COOKIE_SECURE"] is True
        assert prod_app.config["SESSION_COOKIE_SAMESITE"] == "None"
        print("[6] Production HTTPS session cookie hardening passed.")
    finally:
        os.environ.pop("FLASK_ENV", None)
        _TMP_DIR.cleanup()

    print("\nALL RBAC, DOCTORS, SETTINGS & SECURITY TESTS PASSED!")


if __name__ == "__main__":
    run_suite()
