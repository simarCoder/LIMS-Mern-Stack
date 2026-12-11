import os
import sys
import tempfile
from pathlib import Path

_TMP_DIR = tempfile.TemporaryDirectory()
_TMP_DB = str(Path(_TMP_DIR.name) / "test_code_update.db")
os.environ["DATABASE_URL"] = "sqlite"
os.environ["LIMS_DB_PATH"] = _TMP_DB

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

import database as lims_db  # noqa: E402
lims_db.DATABASE_URL = ""
lims_db.SQLITE_PATH = Path(_TMP_DB)
lims_db.DATABASE_PATH = Path(_TMP_DB)

from app import create_app  # noqa: E402


def test_head_code_update():
    app = create_app()
    with app.app_context():
        lims_db.init_db()

    client = app.test_client()
    login_res = client.post(
        "/api/auth/login",
        json={"lab_code": "LAB01", "username": "admin", "password": "admin123"},
    )
    assert login_res.status_code == 200

    tests = client.get("/api/tests").get_json()
    t1 = tests[0]
    tid = t1["head_test_id"]
    old_code = t1["ht_code"]

    # Test updating code to CBC_EDITED in isolated test DB
    res = client.put(f"/api/tests/{tid}", json={**t1, "ht_code": "CBC_EDITED"})
    assert res.status_code == 200, res.get_json()
    new_code = res.get_json()["test"]["ht_code"]
    assert new_code == "CBC_EDITED"

    # Revert back
    res_rev = client.put(f"/api/tests/{tid}", json={**t1, "ht_code": old_code})
    assert res_rev.status_code == 200
    assert res_rev.get_json()["test"]["ht_code"] == old_code


if __name__ == "__main__":
    test_head_code_update()
    _TMP_DIR.cleanup()
    print("Head code update test passed successfully!")
