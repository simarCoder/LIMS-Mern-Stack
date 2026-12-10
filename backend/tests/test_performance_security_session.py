"""Tests for 6-hour inactivity session timeout, keep-alive non-refresh, fast samples queue, gzip & security headers."""
import os
import sys
import tempfile
import time
from pathlib import Path

_TMP_DIR = tempfile.TemporaryDirectory()
_TMP_DB = str(Path(_TMP_DIR.name) / "test_perf_sec.db")
os.environ["DATABASE_URL"] = "sqlite"
os.environ["LIMS_DB_PATH"] = _TMP_DB

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

import database as lims_db  # noqa: E402
lims_db.DATABASE_URL = ""
lims_db.SQLITE_PATH = Path(_TMP_DB)
lims_db.DATABASE_PATH = Path(_TMP_DB)

from app import create_app  # noqa: E402


def test_session_inactivity_samples_fast_and_security():
    app = create_app()
    with app.app_context():
        lims_db.init_db()

    client = app.test_client()

    # 1. Login and verify 6-hour session lifetime + no password leaked in session or response
    res = client.post("/api/auth/login", json={
        "lab_code": "LAB01",
        "username": "admin",
        "password": "admin123",
    })
    assert res.status_code == 200
    user = res.get_json()["user"]
    assert "password" not in user and "password_hash" not in user
    assert app.config["PERMANENT_SESSION_LIFETIME"].total_seconds() == 6 * 3600
    assert app.config["SESSION_REFRESH_EACH_REQUEST"] is False

    # Verify security headers
    assert res.headers.get("X-Content-Type-Options") == "nosniff"
    assert res.headers.get("X-Frame-Options") == "DENY"
    assert "no-store" in (res.headers.get("Cache-Control") or "")

    # 2. Seed a patient + order and verify /api/samples fast path (no sub_tests)
    tests = client.get("/api/tests").get_json()
    assert len(tests) > 0
    reg = client.post("/api/registrations", json={
        "patient": {
            "honorific_title": "Mr.",
            "patient_name": "Speed Test Patient",
            "patient_age": 31,
            "patient_age_type": "Years",
            "patient_gender": "Male",
        },
        "head_test_ids": [tests[0]["head_test_id"]],
        "discount": 0,
        "sample_collected": False,
    })
    assert reg.status_code == 201
    order_id = reg.get_json()["order"]["id"]

    samples_res = client.get("/api/samples?page=1&limit=100")
    assert samples_res.status_code == 200
    samples_data = samples_res.get_json()
    assert len(samples_data["items"]) >= 1
    first_item = samples_data["items"][0]
    assert first_item["items"][0]["sub_tests"] == []
    assert samples_data["counts"]["pending"] >= 1

    # 3. Verify ?lite=1 on PUT /api/orders/<id>/specimens
    spec_res = client.put(
        f"/api/orders/{order_id}/specimens?lite=1",
        json={"specimens": [{"specimenId": "edta_purple", "collected": True}], "sample_collected": True},
    )
    assert spec_res.status_code == 200
    updated_order = spec_res.get_json()["order"]
    assert updated_order["sample_collected"] is True
    assert updated_order["items"][0]["sub_tests"] == []

    # 4. Verify /api/health does NOT refresh session last_active
    with client.session_transaction() as sess:
        old_ts = int(time.time()) - 3600  # 1 hour ago
        sess["last_active"] = old_ts

    health_res = client.get("/api/health?ping=1")
    assert health_res.status_code == 200
    with client.session_transaction() as sess:
        assert sess["last_active"] == old_ts, "/api/health must not refresh user inactivity clock"

    # 5. Simulate > 6 hours of inactivity -> session is terminated and 401 returned
    with client.session_transaction() as sess:
        sess["last_active"] = int(time.time()) - (6 * 3600 + 5)

    me_res = client.get("/api/auth/me")
    assert me_res.status_code == 401
    set_cookie_hdr = me_res.headers.get("Set-Cookie") or ""
    assert "lims_session=" in set_cookie_hdr

    # Verify session was wiped
    with client.session_transaction() as sess:
        assert "user_id" not in sess

    # 6. Log back in and verify gzip compression triggers for >= 512 byte JSON responses
    relogin = client.post("/api/auth/login", json={
        "lab_code": "LAB01",
        "username": "admin",
        "password": "admin123",
    })
    assert relogin.status_code == 200
    big_res = client.get("/api/tests?all=1", headers={"Accept-Encoding": "gzip"})
    assert big_res.status_code == 200
    assert big_res.headers.get("Content-Encoding") == "gzip"


if __name__ == "__main__":
    test_session_inactivity_samples_fast_and_security()
    _TMP_DIR.cleanup()
    print("ALL PERFORMANCE, SESSION, COOKIE & SECURITY TESTS PASSED!")
