"""Database abstraction layer supporting PostgreSQL (primary/production) and SQLite (fallback).
Maintains identical table schemas, column names, constraints, and dictionary-like row
access across both database engines.
"""
from pathlib import Path
import os
import re
import sqlite3
import threading
from flask import g
from dotenv import load_dotenv

# Load local environment variables (.env)
load_dotenv()

BASE_DIR = Path(__file__).resolve().parent.parent
_env_db_path = os.environ.get("LIMS_DB_PATH", "").strip().strip('"').strip("'")
SQLITE_PATH = Path(_env_db_path).resolve() if _env_db_path else (BASE_DIR / "db" / "lims_local.db")
DATABASE_PATH = SQLITE_PATH

DATABASE_URL = os.environ.get("DATABASE_URL", "").strip().strip('"').strip("'")

# Primary key mapping for PostgreSQL automatic RETURNING clauses
TABLE_PK_MAP = {
    "patients": "id",
    "labs": "lab_id",
    "users": "user_id",
    "status": "status_id",
    "head_tests": "head_test_id",
    "sub_tests": "sub_test_id",
    "lab_orders": "id",
    "lab_order_items": "id",
    "lab_order_subtests": "id",
    "payments_ledger": "id",
    "referring_doctors": "doctor_id",
    "lab_settings": "lab_id",
    "lis_ingestions": "id",
    "test_packages": "package_id",
    "test_package_items": "id",
}

# -----------------------------------------------------------------------------
# SQLITE DDL SCHEMA
# -----------------------------------------------------------------------------
SQLITE_SCHEMA = """
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS patients (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    patient_id TEXT UNIQUE,
    honorific_title TEXT NOT NULL,
    patient_name TEXT NOT NULL,
    patient_age INTEGER NOT NULL,
    patient_age_type TEXT NOT NULL DEFAULT 'Years',
    patient_gender TEXT NOT NULL,
    patient_phone TEXT,
    patient_email TEXT,
    patient_address TEXT,
    machine_id TEXT,
    patient_relation TEXT,
    patient_relation_name TEXT,
    sample_collected INTEGER NOT NULL DEFAULT 0,
    is_active INTEGER NOT NULL DEFAULT 1,
    patient_created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS labs (
    lab_id INTEGER PRIMARY KEY AUTOINCREMENT,
    lab_code TEXT NOT NULL UNIQUE,
    lab_name TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
    user_id INTEGER PRIMARY KEY AUTOINCREMENT,
    lab_id INTEGER NOT NULL REFERENCES labs(lab_id),
    username TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user' CHECK(role IN ('developer', 'admin', 'user')),
    display_name TEXT,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    UNIQUE(lab_id, username)
);

CREATE TABLE IF NOT EXISTS status (
    status_id INTEGER PRIMARY KEY AUTOINCREMENT,
    status TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS head_tests (
    head_test_id INTEGER PRIMARY KEY AUTOINCREMENT,
    ht_code TEXT NOT NULL UNIQUE,
    ht_name TEXT NOT NULL,
    ht_heading TEXT,
    ht_status INTEGER NOT NULL,
    ht_amount INTEGER NOT NULL DEFAULT 0,
    ht_type TEXT,
    ht_ref_ranges TEXT,
    ht_interpretation TEXT,
    ht_specimen_type TEXT,
    ht_sample_volume TEXT,
    ht_tat TEXT,
    ht_fasting_required INTEGER NOT NULL DEFAULT 0,
    ht_notes TEXT,
    FOREIGN KEY (ht_status) REFERENCES status(status_id)
);

CREATE TABLE IF NOT EXISTS test_packages (
    package_id INTEGER PRIMARY KEY AUTOINCREMENT,
    pkg_code TEXT NOT NULL UNIQUE,
    pkg_name TEXT NOT NULL,
    pkg_description TEXT,
    pkg_amount INTEGER NOT NULL DEFAULT 0,
    pkg_status INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    FOREIGN KEY (pkg_status) REFERENCES status(status_id)
);

CREATE TABLE IF NOT EXISTS test_package_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    package_id INTEGER NOT NULL,
    head_test_id INTEGER NOT NULL,
    FOREIGN KEY (package_id) REFERENCES test_packages(package_id) ON DELETE CASCADE,
    FOREIGN KEY (head_test_id) REFERENCES head_tests(head_test_id) ON DELETE CASCADE,
    UNIQUE(package_id, head_test_id)
);

CREATE TABLE IF NOT EXISTS sub_tests (
    sub_test_id INTEGER PRIMARY KEY AUTOINCREMENT,
    ht_code TEXT NOT NULL,
    st_name TEXT NOT NULL,
    st_method TEXT,
    st_print_seq INTEGER NOT NULL DEFAULT 1,
    st_default_value TEXT,
    st_ref_ranges TEXT,
    st_type TEXT,
    st_unit TEXT,
    st_interpretation TEXT,
    st_formula TEXT,
    FOREIGN KEY (ht_code) REFERENCES head_tests(ht_code) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS lab_orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_no TEXT UNIQUE,
    patient_record_id INTEGER NOT NULL,
    patient_code_snapshot TEXT,
    patient_name_snapshot TEXT NOT NULL,
    patient_age_snapshot TEXT,
    patient_gender_snapshot TEXT,
    subtotal NUMERIC NOT NULL,
    discount NUMERIC NOT NULL DEFAULT 0,
    total NUMERIC NOT NULL,
    sample_collected INTEGER NOT NULL DEFAULT 0,
    paid_amount NUMERIC NOT NULL DEFAULT 0,
    due_amount NUMERIC NOT NULL DEFAULT 0,
    payment_mode TEXT NOT NULL DEFAULT 'Cash',
    payment_status TEXT NOT NULL DEFAULT 'Paid',
    doctor_remarks TEXT,
    verified_by TEXT,
    verified_at TEXT,
    order_status TEXT NOT NULL DEFAULT 'Pending',
    specimens_data TEXT,
    referring_doctor_id INTEGER,
    referring_doctor_name TEXT,
    referring_commission_pct NUMERIC NOT NULL DEFAULT 0,
    referring_commission_amt NUMERIC NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY (patient_record_id) REFERENCES patients(id)
);

CREATE TABLE IF NOT EXISTS lab_order_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL,
    head_test_id INTEGER NOT NULL,
    test_code_snapshot TEXT NOT NULL,
    test_name_snapshot TEXT NOT NULL,
    test_heading_snapshot TEXT,
    unit_price NUMERIC NOT NULL,
    FOREIGN KEY (order_id) REFERENCES lab_orders(id) ON DELETE CASCADE,
    FOREIGN KEY (head_test_id) REFERENCES head_tests(head_test_id)
);

CREATE TABLE IF NOT EXISTS lab_order_subtests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_item_id INTEGER NOT NULL,
    sub_test_id INTEGER,
    name_snapshot TEXT NOT NULL,
    type_snapshot TEXT,
    unit_snapshot TEXT,
    method_snapshot TEXT,
    default_value_snapshot TEXT,
    ref_ranges_snapshot TEXT,
    interpretation_snapshot TEXT,
    formula_snapshot TEXT,
    print_seq INTEGER NOT NULL DEFAULT 1,
    result_value TEXT,
    result_notes TEXT,
    result_status TEXT NOT NULL DEFAULT 'Pending',
    updated_at TEXT,
    FOREIGN KEY (order_item_id) REFERENCES lab_order_items(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS payments_ledger (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL,
    amount NUMERIC NOT NULL,
    payment_mode TEXT NOT NULL DEFAULT 'Cash',
    notes TEXT,
    created_at TEXT NOT NULL,
    FOREIGN KEY (order_id) REFERENCES lab_orders(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS referring_doctors (
    doctor_id INTEGER PRIMARY KEY AUTOINCREMENT,
    doctor_name TEXT NOT NULL,
    clinic_name TEXT,
    phone TEXT,
    commission_pct NUMERIC NOT NULL DEFAULT 0,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS lab_settings (
    lab_id INTEGER PRIMARY KEY REFERENCES labs(lab_id) ON DELETE CASCADE,
    report_config_json TEXT,
    receipt_config_json TEXT,
    updated_at TEXT
);

CREATE TABLE IF NOT EXISTS lis_ingestions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    lims_patient_id TEXT NOT NULL,
    patient_record_id INTEGER,
    order_id INTEGER,
    order_no TEXT,
    machine_sample_id TEXT,
    analyzer_model TEXT NOT NULL DEFAULT 'Erba H560',
    erba_record_id INTEGER,
    abs_unit TEXT,
    raw_payload_json TEXT NOT NULL,
    mapped_results_json TEXT,
    status TEXT NOT NULL DEFAULT 'Processed',
    created_at TEXT NOT NULL,
    FOREIGN KEY (patient_record_id) REFERENCES patients(id) ON DELETE SET NULL,
    FOREIGN KEY (order_id) REFERENCES lab_orders(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_lab_orders_patient ON lab_orders(patient_record_id);
CREATE INDEX IF NOT EXISTS idx_lab_orders_created ON lab_orders(created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_lab_orders_sample_created ON lab_orders(sample_collected, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_lab_orders_status_created ON lab_orders(order_status, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_patients_active_id ON patients(is_active, id DESC);
CREATE INDEX IF NOT EXISTS idx_patients_active_created ON patients(is_active, patient_created_at DESC);
CREATE INDEX IF NOT EXISTS idx_patients_machine_id ON patients(machine_id);
CREATE INDEX IF NOT EXISTS idx_order_items_order ON lab_order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_order_subtests_item ON lab_order_subtests(order_item_id);
CREATE INDEX IF NOT EXISTS idx_sub_tests_code ON sub_tests(ht_code);
CREATE INDEX IF NOT EXISTS idx_payments_ledger_order ON payments_ledger(order_id);
CREATE INDEX IF NOT EXISTS idx_lis_ingestions_order ON lis_ingestions(order_id);
CREATE INDEX IF NOT EXISTS idx_lis_ingestions_patient ON lis_ingestions(patient_record_id);
CREATE INDEX IF NOT EXISTS idx_lis_ingestions_sample ON lis_ingestions(machine_sample_id);
CREATE INDEX IF NOT EXISTS idx_lab_orders_order_no_lower ON lab_orders(LOWER(order_no));
CREATE INDEX IF NOT EXISTS idx_patients_patient_id_lower ON patients(LOWER(patient_id));
CREATE INDEX IF NOT EXISTS idx_patients_machine_id_lower ON patients(LOWER(machine_id));
"""

# -----------------------------------------------------------------------------
# POSTGRESQL DDL SCHEMA (100% Identical Column Names, Types & Constraints)
# -----------------------------------------------------------------------------
POSTGRES_SCHEMA = """
CREATE TABLE IF NOT EXISTS patients (
    id SERIAL PRIMARY KEY,
    patient_id VARCHAR(64) UNIQUE,
    honorific_title VARCHAR(32) NOT NULL,
    patient_name VARCHAR(255) NOT NULL,
    patient_age INTEGER NOT NULL,
    patient_age_type VARCHAR(32) NOT NULL DEFAULT 'Years',
    patient_gender VARCHAR(32) NOT NULL,
    patient_phone VARCHAR(64),
    patient_email VARCHAR(255),
    patient_address TEXT,
    machine_id VARCHAR(128),
    patient_relation VARCHAR(64),
    patient_relation_name VARCHAR(255),
    sample_collected INTEGER NOT NULL DEFAULT 0,
    is_active INTEGER NOT NULL DEFAULT 1,
    patient_created_at VARCHAR(64) NOT NULL
);

CREATE TABLE IF NOT EXISTS labs (
    lab_id SERIAL PRIMARY KEY,
    lab_code VARCHAR(64) NOT NULL UNIQUE,
    lab_name VARCHAR(255) NOT NULL,
    created_at VARCHAR(64) NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
    user_id SERIAL PRIMARY KEY,
    lab_id INTEGER NOT NULL REFERENCES labs(lab_id),
    username VARCHAR(128) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(32) NOT NULL DEFAULT 'user' CHECK(role IN ('developer', 'admin', 'user')),
    display_name VARCHAR(255),
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at VARCHAR(64) NOT NULL,
    CONSTRAINT uq_lab_user UNIQUE(lab_id, username)
);

CREATE TABLE IF NOT EXISTS status (
    status_id SERIAL PRIMARY KEY,
    status VARCHAR(64) NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS head_tests (
    head_test_id SERIAL PRIMARY KEY,
    ht_code VARCHAR(64) NOT NULL UNIQUE,
    ht_name VARCHAR(255) NOT NULL,
    ht_heading VARCHAR(255),
    ht_status INTEGER NOT NULL REFERENCES status(status_id),
    ht_amount INTEGER NOT NULL DEFAULT 0,
    ht_type VARCHAR(64),
    ht_ref_ranges TEXT,
    ht_interpretation TEXT,
    ht_specimen_type VARCHAR(100),
    ht_sample_volume VARCHAR(64),
    ht_tat VARCHAR(64),
    ht_fasting_required INTEGER NOT NULL DEFAULT 0,
    ht_notes TEXT
);

CREATE TABLE IF NOT EXISTS test_packages (
    package_id SERIAL PRIMARY KEY,
    pkg_code VARCHAR(64) NOT NULL UNIQUE,
    pkg_name VARCHAR(255) NOT NULL,
    pkg_description TEXT,
    pkg_amount INTEGER NOT NULL DEFAULT 0,
    pkg_status INTEGER NOT NULL DEFAULT 1 REFERENCES status(status_id),
    created_at VARCHAR(64) NOT NULL
);

CREATE TABLE IF NOT EXISTS test_package_items (
    id SERIAL PRIMARY KEY,
    package_id INTEGER NOT NULL REFERENCES test_packages(package_id) ON DELETE CASCADE,
    head_test_id INTEGER NOT NULL REFERENCES head_tests(head_test_id) ON DELETE CASCADE,
    UNIQUE(package_id, head_test_id)
);

CREATE TABLE IF NOT EXISTS sub_tests (
    sub_test_id SERIAL PRIMARY KEY,
    ht_code VARCHAR(64) NOT NULL REFERENCES head_tests(ht_code) ON DELETE CASCADE,
    st_name VARCHAR(255) NOT NULL,
    st_method VARCHAR(255),
    st_print_seq INTEGER NOT NULL DEFAULT 1,
    st_default_value VARCHAR(255),
    st_ref_ranges TEXT,
    st_type VARCHAR(64),
    st_unit VARCHAR(64),
    st_interpretation TEXT,
    st_formula TEXT
);

CREATE TABLE IF NOT EXISTS lab_orders (
    id SERIAL PRIMARY KEY,
    order_no VARCHAR(64) UNIQUE,
    patient_record_id INTEGER NOT NULL REFERENCES patients(id),
    patient_code_snapshot VARCHAR(64),
    patient_name_snapshot VARCHAR(255) NOT NULL,
    patient_age_snapshot VARCHAR(64),
    patient_gender_snapshot VARCHAR(32),
    subtotal NUMERIC(12, 2) NOT NULL,
    discount NUMERIC(12, 2) NOT NULL DEFAULT 0,
    total NUMERIC(12, 2) NOT NULL,
    sample_collected INTEGER NOT NULL DEFAULT 0,
    paid_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
    due_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
    payment_mode VARCHAR(64) NOT NULL DEFAULT 'Cash',
    payment_status VARCHAR(64) NOT NULL DEFAULT 'Paid',
    doctor_remarks TEXT,
    verified_by VARCHAR(255),
    verified_at VARCHAR(64),
    order_status VARCHAR(64) NOT NULL DEFAULT 'Pending',
    specimens_data TEXT,
    referring_doctor_id INTEGER,
    referring_doctor_name VARCHAR(255),
    referring_commission_pct NUMERIC(5, 2) NOT NULL DEFAULT 0,
    referring_commission_amt NUMERIC(12, 2) NOT NULL DEFAULT 0,
    created_at VARCHAR(64) NOT NULL
);

CREATE TABLE IF NOT EXISTS lab_order_items (
    id SERIAL PRIMARY KEY,
    order_id INTEGER NOT NULL REFERENCES lab_orders(id) ON DELETE CASCADE,
    head_test_id INTEGER NOT NULL REFERENCES head_tests(head_test_id),
    test_code_snapshot VARCHAR(64) NOT NULL,
    test_name_snapshot VARCHAR(255) NOT NULL,
    test_heading_snapshot VARCHAR(255),
    unit_price NUMERIC(12, 2) NOT NULL
);

CREATE TABLE IF NOT EXISTS lab_order_subtests (
    id SERIAL PRIMARY KEY,
    order_item_id INTEGER NOT NULL REFERENCES lab_order_items(id) ON DELETE CASCADE,
    sub_test_id INTEGER,
    name_snapshot VARCHAR(255) NOT NULL,
    type_snapshot VARCHAR(64),
    unit_snapshot VARCHAR(64),
    method_snapshot VARCHAR(255),
    default_value_snapshot VARCHAR(255),
    ref_ranges_snapshot TEXT,
    interpretation_snapshot TEXT,
    formula_snapshot TEXT,
    print_seq INTEGER NOT NULL DEFAULT 1,
    result_value VARCHAR(255),
    result_notes TEXT,
    result_status VARCHAR(64) NOT NULL DEFAULT 'Pending',
    updated_at VARCHAR(64)
);

CREATE TABLE IF NOT EXISTS payments_ledger (
    id SERIAL PRIMARY KEY,
    order_id INTEGER NOT NULL REFERENCES lab_orders(id) ON DELETE CASCADE,
    amount NUMERIC(12, 2) NOT NULL,
    payment_mode VARCHAR(64) NOT NULL DEFAULT 'Cash',
    notes TEXT,
    created_at VARCHAR(64) NOT NULL
);

CREATE TABLE IF NOT EXISTS referring_doctors (
    doctor_id SERIAL PRIMARY KEY,
    doctor_name VARCHAR(255) NOT NULL,
    clinic_name VARCHAR(255),
    phone VARCHAR(64),
    commission_pct NUMERIC(5, 2) NOT NULL DEFAULT 0,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at VARCHAR(64) NOT NULL
);

CREATE TABLE IF NOT EXISTS lab_settings (
    lab_id INTEGER PRIMARY KEY REFERENCES labs(lab_id) ON DELETE CASCADE,
    report_config_json TEXT,
    receipt_config_json TEXT,
    updated_at VARCHAR(64)
);

CREATE TABLE IF NOT EXISTS lis_ingestions (
    id SERIAL PRIMARY KEY,
    lims_patient_id VARCHAR(64) NOT NULL,
    patient_record_id INTEGER REFERENCES patients(id) ON DELETE SET NULL,
    order_id INTEGER REFERENCES lab_orders(id) ON DELETE SET NULL,
    order_no VARCHAR(64),
    machine_sample_id VARCHAR(128),
    analyzer_model VARCHAR(64) NOT NULL DEFAULT 'Erba H560',
    erba_record_id INTEGER,
    abs_unit VARCHAR(64),
    raw_payload_json TEXT NOT NULL,
    mapped_results_json TEXT,
    status VARCHAR(64) NOT NULL DEFAULT 'Processed',
    created_at VARCHAR(64) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_pg_lab_orders_patient ON lab_orders(patient_record_id);
CREATE INDEX IF NOT EXISTS idx_pg_lab_orders_created ON lab_orders(created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_pg_lab_orders_due ON lab_orders(due_amount);
CREATE INDEX IF NOT EXISTS idx_pg_lab_orders_sample_created ON lab_orders(sample_collected, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_pg_lab_orders_status_created ON lab_orders(order_status, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_pg_patients_active_id ON patients(is_active, id DESC);
CREATE INDEX IF NOT EXISTS idx_pg_patients_active_created ON patients(is_active, patient_created_at DESC);
CREATE INDEX IF NOT EXISTS idx_pg_patients_machine_id ON patients(machine_id);
CREATE INDEX IF NOT EXISTS idx_pg_order_items_order ON lab_order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_pg_order_subtests_item ON lab_order_subtests(order_item_id);
CREATE INDEX IF NOT EXISTS idx_pg_sub_tests_code ON sub_tests(ht_code);
CREATE INDEX IF NOT EXISTS idx_pg_payments_ledger_order ON payments_ledger(order_id);
CREATE INDEX IF NOT EXISTS idx_pg_lis_ingestions_order ON lis_ingestions(order_id);
CREATE INDEX IF NOT EXISTS idx_pg_lis_ingestions_patient ON lis_ingestions(patient_record_id);
"""


# -----------------------------------------------------------------------------
# POSTGRESQL CONNECTION & CURSOR WRAPPER
# -----------------------------------------------------------------------------
class PostgresCursorWrapper:
    """Wraps a psycopg2 RealDictCursor to match SQLite's interface seamlessly."""

    def __init__(self, raw_cursor, parent_conn):
        self._cur = raw_cursor
        self._conn = parent_conn
        self.lastrowid = None

    def execute(self, sql, params=None):
        cleaned_sql = sql
        # Translate SQLite '?' parameter placeholders to '%s' for psycopg2,
        # escaping any literal '%' (e.g. LIKE '%cash%') first so psycopg2
        # never misinterprets literal percent signs when params are passed.
        if "?" in cleaned_sql:
            cleaned_sql = re.sub(r"%(?!s\b)", "%%", cleaned_sql)
            cleaned_sql = cleaned_sql.replace("?", "%s")
        elif params is not None and "%" in cleaned_sql:
            cleaned_sql = re.sub(r"%(?!s\b)", "%%", cleaned_sql)

        # Automatically capture generated primary keys on INSERT if not present
        is_insert = bool(re.match(r"^\s*INSERT\s+INTO\s+(\w+)", cleaned_sql, re.IGNORECASE))
        table_name = None
        if is_insert and "RETURNING" not in cleaned_sql.upper():
            m = re.match(r"^\s*INSERT\s+INTO\s+(\w+)", cleaned_sql, re.IGNORECASE)
            if m:
                table_name = m.group(1).lower()
                pk_col = TABLE_PK_MAP.get(table_name, "id")
                cleaned_sql = f"{cleaned_sql} RETURNING {pk_col}"

        try:
            if params is not None:
                self._cur.execute(cleaned_sql, params)
            else:
                self._cur.execute(cleaned_sql)
        except Exception:
            if self._conn is not None and not getattr(self._conn, "_has_executed", True) and self._conn._pool is not None:
                self._conn.reconnect_pooled()
                import psycopg2.extras
                self._cur = self._conn._conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor)
                if params is not None:
                    self._cur.execute(cleaned_sql, params)
                else:
                    self._cur.execute(cleaned_sql)
            else:
                raise

        if self._conn is not None:
            self._conn._has_executed = True

        if is_insert and "RETURNING" in cleaned_sql.upper():
            try:
                row = self._cur.fetchone()
                if row:
                    val = next(iter(row.values()), None)
                    self.lastrowid = val
            except Exception:
                self.lastrowid = None

        return self

    def executemany(self, sql, seq_of_params):
        cleaned_sql = re.sub(r"%(?!s\b)", "%%", sql).replace("?", "%s")
        self._cur.executemany(cleaned_sql, seq_of_params)
        return self

    def fetchone(self):
        row = self._cur.fetchone()
        return dict(row) if row is not None else None

    def fetchall(self):
        rows = self._cur.fetchall()
        return [dict(r) for r in rows]

    @property
    def rowcount(self):
        return self._cur.rowcount

    def close(self):
        self._cur.close()


class PostgresConnectionWrapper:
    """Wraps a psycopg2 connection (optionally pooled) providing execute(), commit(), close()."""

    def __init__(self, raw_conn, pool=None):
        self._conn = raw_conn
        self._pool = pool
        self._has_executed = False
        self.is_postgres = True

    def reconnect_pooled(self):
        """Discard a stale/dropped pooled connection and acquire a fresh one."""
        if self._pool is None:
            return
        old = self._conn
        try:
            self._pool.putconn(old, close=True)
        except Exception:
            try:
                old.close()
            except Exception:
                pass
        self._conn = self._pool.getconn()
        self._has_executed = False

    def cursor(self):
        import psycopg2.extras
        raw_cur = self._conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor)
        return PostgresCursorWrapper(raw_cur, self)

    def execute(self, sql, params=None):
        cur = self.cursor()
        cur.execute(sql, params)
        return cur

    def executemany(self, sql, seq_of_params):
        cur = self.cursor()
        cur.executemany(sql, seq_of_params)
        return cur

    def executescript(self, script):
        with self._conn.cursor() as cur:
            cur.execute(script)
        self.commit()

    def commit(self):
        self._conn.commit()

    def rollback(self):
        self._conn.rollback()

    def close(self):
        if self._conn is None:
            return
        raw_conn = self._conn
        self._conn = None
        if self._pool is not None:
            is_closed = bool(getattr(raw_conn, "closed", 0))
            if not is_closed:
                try:
                    raw_conn.rollback()
                except Exception:
                    is_closed = True
            try:
                self._pool.putconn(raw_conn, close=is_closed)
            except Exception:
                try:
                    raw_conn.close()
                except Exception:
                    pass
        else:
            raw_conn.close()


# -----------------------------------------------------------------------------
# DATABASE CONNECTION FACTORY & POSTGRESQL POOL
# -----------------------------------------------------------------------------
_pg_pools = {}
_pg_pool_lock = threading.Lock()


def _get_pg_pool(dsn):
    pool = _pg_pools.get(dsn)
    if pool is not None:
        return pool
    with _pg_pool_lock:
        pool = _pg_pools.get(dsn)
        if pool is None:
            from psycopg2.pool import ThreadedConnectionPool
            pool = ThreadedConnectionPool(
                minconn=1,
                maxconn=int(os.environ.get("PG_POOL_MAX", "10")),
                dsn=dsn,
                connect_timeout=5,
                keepalives=1,
                keepalives_idle=30,
                keepalives_interval=10,
                keepalives_count=3,
            )
            _pg_pools[dsn] = pool
    return pool


def is_postgres_configured():
    """Return True if DATABASE_URL points to PostgreSQL."""
    return bool(DATABASE_URL and (DATABASE_URL.startswith("postgresql://") or DATABASE_URL.startswith("postgres://")))


def open_database():
    """Connect to PostgreSQL (via thread-safe pool) if DATABASE_URL is set, otherwise use local SQLite."""
    if is_postgres_configured():
        try:
            pool = _get_pg_pool(DATABASE_URL)
            raw_conn = pool.getconn()
            if getattr(raw_conn, "closed", 0):
                pool.putconn(raw_conn, close=True)
                raw_conn = pool.getconn()
            return PostgresConnectionWrapper(raw_conn, pool=pool)
        except Exception as err:
            print(f"[LIMS Database] PostgreSQL connection error ({err}). Falling back to SQLite WAL mode.")

    # SQLite Fallback Connection
    SQLITE_PATH.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(str(SQLITE_PATH), timeout=15)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    connection.execute("PRAGMA busy_timeout = 15000")
    try:
        connection.execute("PRAGMA journal_mode = WAL")
        connection.execute("PRAGMA synchronous = NORMAL")
        connection.execute("PRAGMA temp_store = MEMORY")
        connection.execute("PRAGMA cache_size = -16000")
    except sqlite3.Error:
        pass
    return connection


# -----------------------------------------------------------------------------
# STANDARD CLINICAL TEST CATALOG SEED DATA
# -----------------------------------------------------------------------------
CLINICAL_CATALOG = [
    {
        "ht_code": "CBC",
        "ht_name": "Complete Blood Count (CBC)",
        "ht_heading": "Haematology",
        "ht_status": 1,
        "ht_amount": 350,
        "ht_type": "Profile",
        "ht_ref_ranges": "Age & sex specific ranges apply",
        "ht_interpretation": "Screening test for anemia, infection, and hematologic disorders",
        "sub_tests": [
            ("DIFFERENTIAL LEUCOCYTE COUNT (DLC)", "Heading", "", "", "", 1),
            ("Total Leukocyte Count (WBC)", "Numeric", "10^3/uL", "Automated Impedance", "3.50 - 9.50", 2),
            ("Neutrophils (%)", "Numeric", "%", "Automated Flow Cytometry", "40.0 - 75.0", 3),
            ("Lymphocytes (%)", "Numeric", "%", "Automated Flow Cytometry", "20.0 - 50.0", 4),
            ("Monocytes (%)", "Numeric", "%", "Automated Flow Cytometry", "3.0 - 10.0", 5),
            ("Eosinophils (%)", "Numeric", "%", "Automated Flow Cytometry", "0.4 - 8.0", 6),
            ("Basophils (%)", "Numeric", "%", "Automated Flow Cytometry", "0.0 - 1.0", 7),
            ("ABSOLUTE LEUCOCYTE COUNT (ALC)", "Heading", "", "", "", 8),
            ("Absolute Neutrophil Count (NEU#)", "Numeric", "10^3/uL", "Calculated", "1.80 - 6.30", 9),
            ("Absolute Lymphocyte Count (LYM#)", "Numeric", "10^3/uL", "Calculated", "1.10 - 3.20", 10),
            ("Absolute Monocyte Count (MON#)", "Numeric", "10^3/uL", "Calculated", "0.10 - 0.60", 11),
            ("Absolute Eosinophil Count (EOS#)", "Numeric", "10^3/uL", "Calculated", "0.02 - 0.52", 12),
            ("Absolute Basophil Count (BAS#)", "Numeric", "10^3/uL", "Calculated", "0.00 - 0.06", 13),
            ("EXTENDED LEUCOCYTE & NRBC INDICES", "Heading", "", "", "", 14),
            ("Atypical Lymphocytes Count (ALY#)", "Numeric", "10^3/uL", "Automated Flow Cytometry", "0.00 - 0.20", 15),
            ("Atypical Lymphocytes Percentage (ALY%)", "Numeric", "%", "Automated Flow Cytometry", "0.0 - 2.0", 16),
            ("Large Immature Cells Count (LIC#)", "Numeric", "10^3/uL", "Automated Flow Cytometry", "0.00 - 0.20", 17),
            ("Large Immature Cells Percentage (LIC%)", "Numeric", "%", "Automated Flow Cytometry", "0.0 - 2.5", 18),
            ("Nucleated Red Blood Cells Count (NRBC#)", "Numeric", "10^3/uL", "Automated Flow Cytometry", "0.000 - 9999.999", 19),
            ("Nucleated Red Blood Cells Percentage (NRBC%)", "Numeric", "%", "Automated Flow Cytometry", "0.00 - 9999.99", 20),
            ("COMPLETE BLOOD COUNT; CBC (RBC & INDICES)", "Heading", "", "", "", 21),
            ("Haemoglobin (Hb)", "Numeric", "g/dL", "Cyanmethemoglobin", "11.5 - 17.5", 22),
            ("Total RBC Count", "Numeric", "10^6/uL", "Automated Impedance", "3.80 - 5.80", 23),
            ("Packed Cell Volume (PCV / HCT)", "Numeric", "%", "Calculated", "35.0 - 50.0", 24),
            ("Mean Corpuscular Volume (MCV)", "Numeric", "fL", "Calculated", "82.0 - 100.0", 25),
            ("Mean Corpuscular Hemoglobin (MCH)", "Numeric", "pg", "Calculated", "27.0 - 34.0", 26),
            ("Mean Corpuscular Hemoglobin Concentration (MCHC)", "Numeric", "g/dL", "Calculated", "31.6 - 35.4", 27),
            ("Red Cell Distribution Width - CV (RDW-CV)", "Numeric", "%", "Calculated", "11.0 - 16.0", 28),
            ("Red Cell Distribution Width - SD (RDW-SD)", "Numeric", "fL", "Calculated", "35.0 - 56.0", 29),
            ("Mentzer Index", "Numeric", "Index", "Calculated", "", 30),
            ("Red Cell Distribution Width Index (RDWI)", "Numeric", "Index", "Calculated", "", 31),
            ("PLATELETS COUNT", "Heading", "", "", "", 32),
            ("Platelet Count (PLT)", "Numeric", "10^3/uL", "Automated Impedance", "125 - 350", 33),
            ("Mean Platelet Volume (MPV)", "Numeric", "fL", "Calculated", "6.5 - 12.0", 34),
            ("Platelet Distribution Width - SD (PDW-SD)", "Numeric", "fL", "Calculated", "9.0 - 17.0", 35),
            ("Platelet Distribution Width - CV (PDW-CV)", "Numeric", "%", "Calculated", "10.0 - 17.9", 36),
            ("Plateletcrit (PCT)", "Numeric", "%", "Calculated", "0.108 - 0.282", 37),
            ("Platelet Larger Cell Ratio (P-LCR)", "Numeric", "%", "Calculated", "11.0 - 45.0", 38),
            ("Platelet Larger Cell Count (P-LCC)", "Numeric", "10^3/uL", "Calculated", "30 - 90", 39),
        ],
    },
    {
        "ht_code": "LIPID",
        "ht_name": "Lipid Profile",
        "ht_heading": "Biochemistry",
        "ht_status": 1,
        "ht_amount": 550,
        "ht_type": "Profile",
        "ht_ref_ranges": "NCEP Adult Treatment Panel III guidelines",
        "ht_interpretation": "Cardiovascular risk stratification assessment",
        "sub_tests": [
            ("Total Cholesterol", "Numeric", "mg/dL", "Enzymatic CHOD-PAP", "Desirable: < 200, Borderline: 200-239", 1),
            ("HDL Cholesterol", "Numeric", "mg/dL", "Direct Enzymatic", "Male: > 40, Female: > 50", 2),
            ("LDL Cholesterol", "Numeric", "mg/dL", "Calculated", "Optimal: < 100, Near optimal: 100-129", 3),
            ("Triglycerides", "Numeric", "mg/dL", "Enzymatic GPO-PAP", "Normal: < 150, Borderline: 150-199", 4),
            ("VLDL Cholesterol", "Numeric", "mg/dL", "Calculated", "Normal: 10 - 30", 5),
            ("Total Cholesterol / HDL Ratio", "Numeric", "Ratio", "Calculated", "Desirable: < 4.5", 6),
        ],
    },
    {
        "ht_code": "LFT",
        "ht_name": "Liver Function Test (LFT)",
        "ht_heading": "Biochemistry",
        "ht_status": 1,
        "ht_amount": 650,
        "ht_type": "Profile",
        "ht_ref_ranges": "Standard clinical biochemistry reference intervals",
        "ht_interpretation": "Assessment of hepatic synthetic function and cellular integrity",
        "sub_tests": [
            ("Bilirubin (Total)", "Numeric", "mg/dL", "Jendrassik-Grof", "0.2 - 1.2", 1),
            ("Bilirubin (Direct)", "Numeric", "mg/dL", "Diazotization", "0.0 - 0.3", 2),
            ("Bilirubin (Indirect)", "Numeric", "mg/dL", "Calculated", "0.2 - 0.9", 3),
            ("SGOT / AST", "Numeric", "U/L", "UV with P5P", "5 - 40", 4),
            ("SGPT / ALT", "Numeric", "U/L", "UV with P5P", "7 - 56", 5),
            ("Alkaline Phosphatase (ALP)", "Numeric", "U/L", "IFCC kinetic", "44 - 147", 6),
            ("Total Protein", "Numeric", "g/dL", "Biuret", "6.4 - 8.3", 7),
            ("Albumin", "Numeric", "g/dL", "BCG dye binding", "3.5 - 5.2", 8),
            ("A/G Ratio", "Numeric", "Ratio", "Calculated", "1.1 - 2.2", 9),
        ],
    },
    {
        "ht_code": "KFT",
        "ht_name": "Kidney Function Test (KFT / RFT)",
        "ht_heading": "Biochemistry",
        "ht_status": 1,
        "ht_amount": 600,
        "ht_type": "Profile",
        "ht_ref_ranges": "Renal metabolic reference intervals",
        "ht_interpretation": "Assessment of glomerular filtration rate and nitrogenous waste clearance",
        "sub_tests": [
            ("Blood Urea", "Numeric", "mg/dL", "GLDH kinetic", "15 - 45", 1),
            ("Blood Urea Nitrogen (BUN)", "Numeric", "mg/dL", "Calculated", "7 - 20", 2),
            ("Serum Creatinine", "Numeric", "mg/dL", "Modified Jaffe", "Male: 0.7 - 1.3, Female: 0.6 - 1.1", 3),
            ("Serum Uric Acid", "Numeric", "mg/dL", "Uricase enzymatic", "Male: 3.5 - 7.2, Female: 2.6 - 6.0", 4),
            ("Serum Calcium", "Numeric", "mg/dL", "Arsenazo III", "8.5 - 10.5", 5),
        ],
    },
    {
        "ht_code": "TFT",
        "ht_name": "Thyroid Profile (T3, T4, TSH)",
        "ht_heading": "Endocrinology",
        "ht_status": 1,
        "ht_amount": 550,
        "ht_type": "Profile",
        "ht_ref_ranges": "Chemiluminescence Immunoassay reference values",
        "ht_interpretation": "Screening and monitoring of thyroid axis dysfunctions",
        "sub_tests": [
            ("Total Triiodothyronine (T3)", "Numeric", "ng/dL", "CLIA", "80 - 200", 1),
            ("Total Thyroxine (T4)", "Numeric", "µg/dL", "CLIA", "4.8 - 11.6", 2),
            ("Thyroid Stimulating Hormone (TSH)", "Numeric", "µIU/mL", "ECLIA", "0.40 - 4.20", 3),
        ],
    },
    {
        "ht_code": "FBS",
        "ht_name": "Fasting Blood Sugar (Glucose)",
        "ht_heading": "Biochemistry",
        "ht_status": 1,
        "ht_amount": 100,
        "ht_type": "Single",
        "ht_ref_ranges": "ADA Criteria: Normal: 70 - 99 mg/dL; Prediabetes: 100 - 125 mg/dL",
        "ht_interpretation": (
            "Interpretation (In accordance with the American Diabetes Association guidelines):\n"
            "• A fasting plasma glucose level below 100 mg/dl is considered normal.\n"
            "• A fasting plasma glucose level between 100-126 mg/dl is considered as glucose intolerant or pre-diabetic. "
            "A fasting and post-prandial blood sugar test (after consumption of 75 gm of glucose) is recommended for all such patients.\n"
            "• A fasting plasma glucose level of above 126 mg/dl is highly suggestive of a diabetic state. "
            "A repeat fasting test is strongly recommended for all such patients. "
            "A fasting plasma glucose level in excess of 126 mg/dl on both occasions is confirmatory of a diabetic state."
        ),
        "sub_tests": [
            ("Fasting Plasma Glucose", "Numeric", "mg/dL", "GOD-POD Enzymatic", "70 - 100", 1),
        ],
    },
    {
        "ht_code": "URINE_RE",
        "ht_name": "Urine Routine & Microscopic Examination",
        "ht_heading": "Clinical Pathology",
        "ht_status": 1,
        "ht_amount": 150,
        "ht_type": "Profile",
        "ht_ref_ranges": "Routine clinical urinalysis ranges",
        "ht_interpretation": "Physical, chemical, and microscopic urinary tract evaluation",
        "sub_tests": [
            ("Color & Appearance", "Text", "", "Visual", "Pale Yellow, Clear", 1),
            ("Specific Gravity", "Numeric", "", "Refractometry", "1.005 - 1.030", 2),
            ("pH", "Numeric", "", "Dipstick", "4.5 - 8.0", 3),
            ("Urine Protein / Albumin", "Text", "", "Sulfosalicylic acid", "Nil / Negative", 4),
            ("Urine Glucose / Sugar", "Text", "", "Glucose oxidase", "Nil / Negative", 5),
            ("Pus Cells (WBC)", "Numeric", "/HPF", "Microscopy (40x)", "0 - 5", 6),
            ("Epithelial Cells", "Numeric", "/HPF", "Microscopy (40x)", "1 - 4", 7),
            ("RBCs", "Numeric", "/HPF", "Microscopy (40x)", "Nil / Absent", 8),
        ],
    },
]

EM200_CATALOG_TESTS = [
    {
        "ht_code": "HBA1C",
        "ht_name": "HbA1c (Glycated Hemoglobin & MBG)",
        "ht_heading": "Biochemistry",
        "ht_status": 1,
        "ht_amount": 450,
        "ht_type": "Profile",
        "ht_ref_ranges": "ADA: Normal < 5.7%, Prediabetes 5.7 - 6.4%, Diabetes >= 6.5%",
        "ht_interpretation": (
            "The test is approved by NGSP for patient sample testing.\n"
            "Interpretation:\n"
            "• Metabolically normal patients: < 5.7 %\n"
            "• Pre-diabetic: 5.7 - 6.4 %\n"
            "• Diabetic: > 6.4 %\n\n"
            "Glycosylated hemoglobin or HbA1C is a reliable indicator of mean plasma glucose levels for a period of 8-12 weeks "
            "preceding the date on which the test is performed and is a more reliable indicator of overall blood sugar control in known "
            "diabetic patients than blood sugar levels. A value of less than 5.7 % is usually seen in metabolically normal patients, "
            "however diabetics with very good control can also yield similar values. The HbA1c test, thus cannot be used to differentiate "
            "between diabetic patients with very good control over the plasma glucose levels from metabolically normal, non-diabetic subjects "
            "as both groups may reveal very similar values in the assay."
        ),
        "sub_tests": [
            ("HbA1c (Glycated Hemoglobin)", "Numeric", "%", "Turbidimetric Immunoassay", "Normal: < 5.7, Prediabetes: 5.7 - 6.4, Diabetes: >= 6.5", 1),
            ("Mean Blood Glucose (MBG)", "Numeric", "%", "Calculated (EM200)", "70 - 126", 2),
        ],
    },
    {
        "ht_code": "IRON_PROFILE",
        "ht_name": "Iron Profile (Serum Iron & UIBC)",
        "ht_heading": "Biochemistry",
        "ht_status": 1,
        "ht_amount": 550,
        "ht_type": "Profile",
        "ht_ref_ranges": "Serum Iron: 50-175 ug/dL, UIBC: 110-370 ug/dL",
        "ht_interpretation": "Evaluation of iron deficiency or iron overload states",
        "sub_tests": [
            ("Serum Iron", "Numeric", "ug/dL", "Ferrozine", "Male: 65 - 175, Female: 50 - 170", 1),
            ("UIBC (Unsaturated Iron Binding Capacity)", "Numeric", "ug/dL", "Ferrozine", "110 - 370", 2),
            ("TIBC (Total Iron Binding Capacity)", "Numeric", "ug/dL", "Calculated", "250 - 450", 3),
        ],
    },
    {
        "ht_code": "RBS",
        "ht_name": "Random Blood Sugar (Glucose)",
        "ht_heading": "Biochemistry",
        "ht_status": 1,
        "ht_amount": 80,
        "ht_type": "Single",
        "ht_ref_ranges": "70 - 140 mg/dL",
        "ht_interpretation": "Random plasma glucose measurement",
        "sub_tests": [
            ("Random Blood Sugar", "Numeric", "mg/dL", "GOD-POD Enzymatic", "70 - 140", 1),
        ],
    },
    {
        "ht_code": "PPBS",
        "ht_name": "Post Prandial Blood Sugar (PPBS)",
        "ht_heading": "Biochemistry",
        "ht_status": 1,
        "ht_amount": 80,
        "ht_type": "Single",
        "ht_ref_ranges": "70 - 140 mg/dL (2h post meal)",
        "ht_interpretation": "2-hour post-meal plasma glucose evaluation",
        "sub_tests": [
            ("Post Prandial Blood Sugar", "Numeric", "mg/dL", "GOD-POD Enzymatic", "70 - 140", 1),
        ],
    },
    {
        "ht_code": "CREAT",
        "ht_name": "Serum Creatinine",
        "ht_heading": "Biochemistry",
        "ht_status": 1,
        "ht_amount": 150,
        "ht_type": "Single",
        "ht_ref_ranges": "Male: 0.7 - 1.3 mg/dL, Female: 0.6 - 1.1 mg/dL",
        "ht_interpretation": "Renal filtration marker",
        "sub_tests": [
            ("Serum Creatinine", "Numeric", "mg/dL", "Modified Jaffe", "Male: 0.7 - 1.3, Female: 0.6 - 1.1", 1),
        ],
    },
    {
        "ht_code": "UREA",
        "ht_name": "Blood Urea",
        "ht_heading": "Biochemistry",
        "ht_status": 1,
        "ht_amount": 150,
        "ht_type": "Single",
        "ht_ref_ranges": "15 - 45 mg/dL",
        "ht_interpretation": "Nitrogenous waste clearance marker",
        "sub_tests": [
            ("Blood Urea", "Numeric", "mg/dL", "GLDH Kinetic", "15 - 45", 1),
        ],
    },
    {
        "ht_code": "URIC_ACID",
        "ht_name": "Serum Uric Acid",
        "ht_heading": "Biochemistry",
        "ht_status": 1,
        "ht_amount": 150,
        "ht_type": "Single",
        "ht_ref_ranges": "Male: 3.5 - 7.2 mg/dL, Female: 2.6 - 6.0 mg/dL",
        "ht_interpretation": "Purine metabolism & gout screening",
        "sub_tests": [
            ("Serum Uric Acid", "Numeric", "mg/dL", "Uricase Enzymatic", "Male: 3.5 - 7.2, Female: 2.6 - 6.0", 1),
        ],
    },
    {
        "ht_code": "CALCIUM",
        "ht_name": "Serum Calcium",
        "ht_heading": "Biochemistry",
        "ht_status": 1,
        "ht_amount": 180,
        "ht_type": "Single",
        "ht_ref_ranges": "8.5 - 10.5 mg/dL",
        "ht_interpretation": "Serum total calcium measurement",
        "sub_tests": [
            ("Serum Calcium", "Numeric", "mg/dL", "Arsenazo III", "8.5 - 10.5", 1),
        ],
    },
    {
        "ht_code": "SGOT",
        "ht_name": "SGOT / AST",
        "ht_heading": "Biochemistry",
        "ht_status": 1,
        "ht_amount": 150,
        "ht_type": "Single",
        "ht_ref_ranges": "5 - 40 U/L",
        "ht_interpretation": "Aspartate aminotransferase hepatic/cardiac enzyme",
        "sub_tests": [
            ("SGOT / AST", "Numeric", "U/L", "UV with P5P", "5 - 40", 1),
        ],
    },
    {
        "ht_code": "SGPT",
        "ht_name": "SGPT / ALT",
        "ht_heading": "Biochemistry",
        "ht_status": 1,
        "ht_amount": 150,
        "ht_type": "Single",
        "ht_ref_ranges": "7 - 56 U/L",
        "ht_interpretation": "Alanine aminotransferase hepatocellular enzyme",
        "sub_tests": [
            ("SGPT / ALT", "Numeric", "U/L", "UV with P5P", "7 - 56", 1),
        ],
    },
    {
        "ht_code": "ALP",
        "ht_name": "Alkaline Phosphatase (ALP)",
        "ht_heading": "Biochemistry",
        "ht_status": 1,
        "ht_amount": 150,
        "ht_type": "Single",
        "ht_ref_ranges": "44 - 147 U/L",
        "ht_interpretation": "Cholestatic and bone turnover enzyme",
        "sub_tests": [
            ("Alkaline Phosphatase (ALP)", "Numeric", "U/L", "IFCC Kinetic", "44 - 147", 1),
        ],
    },
    {
        "ht_code": "BIL_TOTAL",
        "ht_name": "Bilirubin (Total)",
        "ht_heading": "Biochemistry",
        "ht_status": 1,
        "ht_amount": 150,
        "ht_type": "Single",
        "ht_ref_ranges": "0.2 - 1.2 mg/dL",
        "ht_interpretation": "Total serum bilirubin",
        "sub_tests": [
            ("Bilirubin (Total)", "Numeric", "mg/dL", "Jendrassik-Grof", "0.2 - 1.2", 1),
        ],
    },
    {
        "ht_code": "BIL_DIRECT",
        "ht_name": "Bilirubin (Direct)",
        "ht_heading": "Biochemistry",
        "ht_status": 1,
        "ht_amount": 150,
        "ht_type": "Single",
        "ht_ref_ranges": "0.0 - 0.3 mg/dL",
        "ht_interpretation": "Conjugated serum bilirubin",
        "sub_tests": [
            ("Bilirubin (Direct)", "Numeric", "mg/dL", "Diazotization", "0.0 - 0.3", 1),
        ],
    },
    {
        "ht_code": "TOTAL_PROTEIN",
        "ht_name": "Total Protein",
        "ht_heading": "Biochemistry",
        "ht_status": 1,
        "ht_amount": 150,
        "ht_type": "Single",
        "ht_ref_ranges": "6.4 - 8.3 g/dL",
        "ht_interpretation": "Serum total protein concentration",
        "sub_tests": [
            ("Total Protein", "Numeric", "g/dL", "Biuret", "6.4 - 8.3", 1),
        ],
    },
    {
        "ht_code": "ALBUMIN",
        "ht_name": "Serum Albumin",
        "ht_heading": "Biochemistry",
        "ht_status": 1,
        "ht_amount": 150,
        "ht_type": "Single",
        "ht_ref_ranges": "3.5 - 5.2 g/dL",
        "ht_interpretation": "Hepatic synthetic function & nutritional protein",
        "sub_tests": [
            ("Albumin", "Numeric", "g/dL", "BCG Dye Binding", "3.5 - 5.2", 1),
        ],
    },
    {
        "ht_code": "CHOL",
        "ht_name": "Total Cholesterol",
        "ht_heading": "Biochemistry",
        "ht_status": 1,
        "ht_amount": 150,
        "ht_type": "Single",
        "ht_ref_ranges": "Desirable: < 200 mg/dL",
        "ht_interpretation": "Serum total cholesterol",
        "sub_tests": [
            ("Total Cholesterol", "Numeric", "mg/dL", "Enzymatic CHOD-PAP", "Desirable: < 200", 1),
        ],
    },
    {
        "ht_code": "TRIG",
        "ht_name": "Triglycerides",
        "ht_heading": "Biochemistry",
        "ht_status": 1,
        "ht_amount": 180,
        "ht_type": "Single",
        "ht_ref_ranges": "Normal: < 150 mg/dL",
        "ht_interpretation": "Serum triglycerides",
        "sub_tests": [
            ("Triglycerides", "Numeric", "mg/dL", "Enzymatic GPO-PAP", "Normal: < 150", 1),
        ],
    },
    {
        "ht_code": "HDL",
        "ht_name": "HDL Cholesterol",
        "ht_heading": "Biochemistry",
        "ht_status": 1,
        "ht_amount": 200,
        "ht_type": "Single",
        "ht_ref_ranges": "Male: > 40 mg/dL, Female: > 50 mg/dL",
        "ht_interpretation": "High-density lipoprotein cholesterol",
        "sub_tests": [
            ("HDL Cholesterol", "Numeric", "mg/dL", "Direct Enzymatic", "Male: > 40, Female: > 50", 1),
        ],
    },
    {
        "ht_code": "IRON",
        "ht_name": "Serum Iron",
        "ht_heading": "Biochemistry",
        "ht_status": 1,
        "ht_amount": 250,
        "ht_type": "Single",
        "ht_ref_ranges": "Male: 65 - 175 ug/dL, Female: 50 - 170 ug/dL",
        "ht_interpretation": "Circulating serum iron level",
        "sub_tests": [
            ("Serum Iron", "Numeric", "ug/dL", "Ferrozine", "Male: 65 - 175, Female: 50 - 170", 1),
        ],
    },
    {
        "ht_code": "UIBC",
        "ht_name": "UIBC (Unsaturated Iron Binding Capacity)",
        "ht_heading": "Biochemistry",
        "ht_status": 1,
        "ht_amount": 300,
        "ht_type": "Single",
        "ht_ref_ranges": "110 - 370 ug/dL",
        "ht_interpretation": "Reserve iron-binding capacity of transferrin",
        "sub_tests": [
            ("UIBC", "Numeric", "ug/dL", "Ferrozine", "110 - 370", 1),
        ],
    },
]


def ensure_em200_catalog(connection):
    """Idempotently ensure all Erba EM200 biochemistry tests & parameters exist in head_tests/sub_tests."""
    for item in EM200_CATALOG_TESTS:
        existing_ht = connection.execute(
            "SELECT head_test_id FROM head_tests WHERE UPPER(ht_code) = UPPER(?)",
            (item["ht_code"],),
        ).fetchone()
        if existing_ht is None:
            connection.execute(
                """
                INSERT INTO head_tests (
                    ht_code, ht_name, ht_heading, ht_status, ht_amount,
                    ht_type, ht_ref_ranges, ht_interpretation
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    item["ht_code"], item["ht_name"], item["ht_heading"],
                    item["ht_status"], item["ht_amount"], item["ht_type"],
                    item["ht_ref_ranges"], item["ht_interpretation"],
                ),
            )

        existing_sts = connection.execute(
            "SELECT sub_test_id, st_name, st_unit, st_ref_ranges FROM sub_tests WHERE UPPER(ht_code) = UPPER(?)",
            (item["ht_code"],),
        ).fetchall()
        existing_names = {str(r["st_name"]).strip().lower() for r in existing_sts}

        # Populate missing unit on existing HBA1C subtest if blank
        if item["ht_code"] == "HBA1C":
            for r in existing_sts:
                if str(r["st_name"]).strip().lower() in ("hba1c", "hba1c (glycated hemoglobin)"):
                    if not str(r["st_unit"] or "").strip():
                        connection.execute(
                            "UPDATE sub_tests SET st_unit = '%', st_method = COALESCE(NULLIF(st_method, ''), 'Turbidimetric Immunoassay'), st_ref_ranges = COALESCE(NULLIF(st_ref_ranges, ''), 'Normal: < 5.7, Prediabetes: 5.7 - 6.4, Diabetes: >= 6.5') WHERE sub_test_id = ?",
                            (r["sub_test_id"],),
                        )

        for st in item["sub_tests"]:
            if st[0].strip().lower() in existing_names:
                continue
            # Avoid duplicating HbA1c if already present as "HBA1C"
            if item["ht_code"] == "HBA1C" and "hba1c" in st[0].lower() and any("hba1c" in n for n in existing_names):
                continue
            connection.execute(
                """
                INSERT INTO sub_tests (
                    ht_code, st_name, st_type, st_unit, st_method,
                    st_ref_ranges, st_print_seq
                ) VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (item["ht_code"], st[0], st[1], st[2], st[3], st[4], st[5]),
            )

    # Set default specimen tube types only where unset (preserves admin overrides)
    default_tubes = {
        "CBC": "edta",
        "HBA1C": "edta",
        "FBS": "fluoride",
        "RBS": "fluoride",
        "PPBS": "fluoride",
        "URINE_RE": "urine",
    }
    rows = connection.execute(
        "SELECT head_test_id, ht_code, ht_heading, ht_specimen_type FROM head_tests"
    ).fetchall()
    for r in rows:
        if (r["ht_specimen_type"] or "").strip():
            continue
        code_up = (r["ht_code"] or "").strip().upper()
        heading_lo = (r["ht_heading"] or "").strip().lower()
        tube_id = default_tubes.get(code_up)
        if not tube_id:
            if "haematology" in heading_lo or "hematology" in heading_lo:
                tube_id = "edta"
            elif "clinical pathology" in heading_lo or "urine" in code_up.lower():
                tube_id = "urine"
            elif "serology" in heading_lo or "immunology" in heading_lo:
                tube_id = "plain_serum"
            else:
                tube_id = "serum_sst"
        connection.execute(
            "UPDATE head_tests SET ht_specimen_type = ? WHERE head_test_id = ?",
            (tube_id, r["head_test_id"]),
        )


EXTRA_CLINICAL_TESTS = [
    {
        "ht_code": "ESR",
        "ht_name": "Erythrocyte Sedimentation Rate (ESR)",
        "ht_heading": "Haematology",
        "ht_status": 1,
        "ht_amount": 100,
        "ht_type": "Single",
        "ht_ref_ranges": "2 - 12 mm",
        "ht_specimen_type": "edta",
        "ht_interpretation": (
            "Erythrocyte Sedimentation Rate (ESR):\n"
            "ESR is a test that indirectly measures the degree of inflammation present in the body. "
            "The test actually measures the rate of fall of erythrocytes (Red blood cells) in a sample of blood. "
            "Results are reported as millimeters.\n"
            "The red blood cells normally settle out relatively slowly, leaving little clear plasma. "
            "Faster rate in the presence of an increased level of proteins, particularly proteins called acute phase reactants. "
            "The level of acute phase reactants such as C-reactive proteins (CRP) & fibrinogen increases in the blood in response to inflammation. "
            "Inflammation is part of the body's immune response. It can be acute, developing rapidly after trauma, injury or infection, "
            "or can occur over an extended time (Chronic) with conditions such as autoimmune diseases or cancer.\n"
            "The ESR is not diagnostic, it is a non-specific test that may be elevated in a number of these different conditions. "
            "It provides general information about the presence or absence of an inflammatory condition."
        ),
        "sub_tests": [
            ("Erythrocyte Sedimentation Rate (ESR)", "Numeric", "mm", "Westergren / Automated", "2 - 12", 1),
        ],
    },
    {
        "ht_code": "VIT_D",
        "ht_name": "Vitamin D (25 Hydroxy)",
        "ht_heading": "Immunology",
        "ht_status": 1,
        "ht_amount": 950,
        "ht_type": "Single",
        "ht_ref_ranges": "30 - 100 ng/mL",
        "ht_specimen_type": "plain_serum",
        "ht_interpretation": (
            "Reference Categories (ng/mL):\n"
            "• Deficiency: < 20\n"
            "• Insufficiency: 21 - 29\n"
            "• Sufficiency: 30 - 100\n"
            "• Intoxication: > 150\n\n"
            "Vitamin D compounds are derived from dietary ergocalciferol (from plants, VitD2) or cholecalciferol (from animals, VitD3), "
            "or by conversion of 7-dihydrocholesterol to VitD3 in the skin upon ultraviolet exposure. VitD2 and VitD3 are subsequently "
            "25-hydroxylated in the liver to 25-OH-VitD. 25-OH-VitD represents the main body reservoir and transport form of vitamin D, "
            "being stored in adipose tissue and tightly bound by a transport protein while in circulation. A fraction of circulating 25-OH-VitD "
            "is converted to its active metabolites 1,25-dihydroxy vitamin D2 and D3 (1,25-OH-VitD), mainly by the kidneys. This process is "
            "regulated by parathyroid hormone (PTH). VitD plays a primary role in the maintenance of calcium homeostasis. Mild-to-modest deficiency "
            "can be associated with osteoporosis or secondary hyperparathyroidism. Severe deficiency may lead to failure to mineralize newly formed "
            "osteoid in bone, resulting in rickets in children and osteomalacia in adults. Reasons for suboptimal 25-OH-VitD levels include lack of "
            "sunshine exposure, a particular problem in India; inadequate intake; malabsorption (eg, due to Celiac disease); depressed hepatic vitamin D "
            "25-hydroxylase activity, secondary to advanced liver disease; and enzyme-inducing drugs, in particular many antiepileptic drugs, including "
            "phenytoin, phenobarbital, and carbamazepine, that increase 25-OH-VitD metabolism. Hypervitaminosis D is rare, and is only seen after "
            "prolonged exposure to extremely high doses of vitamin D. When it occurs, it can result in severe hypercalcemia and hyperphosphatemia.\n"
            "Caution: Replacement therapy in deficient individuals must be monitored by periodic assessment of Vitamin D levels in order to prevent hypervitaminosis D."
        ),
        "sub_tests": [
            ("Vitamin D (25 Hydroxy)", "Numeric", "ng/mL", "CLIA", "30 - 100", 1),
        ],
    },
    {
        "ht_code": "VIT_B12",
        "ht_name": "Vitamin B12",
        "ht_heading": "Immunology",
        "ht_status": 1,
        "ht_amount": 650,
        "ht_type": "Single",
        "ht_ref_ranges": "206 - 765 pg/ml",
        "ht_specimen_type": "plain_serum",
        "ht_interpretation": (
            "Please note change in biological reference interval.\n"
            "Interpretation: Vitamin B12 (cobalamin) is necessary for hematopoiesis and normal neuronal function. "
            "In humans, it is obtained only from animal proteins and requires intrinsic factor (IF) for absorption. "
            "The body uses its vitamin B12 stores very economically, reabsorbing vitamin B12 from the ileum and returning it to the liver; very little is excreted.\n"
            "Increased Serum B12: Ingestion of vitamin C, Ingestion of estrogens, Ingestion of vitamin A, Hepatocellular injury, Myeloproliferative disorder, Uremia.\n"
            "Decreased Serum B12: Pregnancy, Aspirin, Anticonvulsants, Colchicine, Ethanol ingestion, Contraceptive hormones, Smoking, Hemodialysis, Multiple myeloma."
        ),
        "sub_tests": [
            ("Vitamin B12", "Numeric", "pg/ml", "CLIA", "206 - 765", 1),
        ],
    },
]

STANDARD_INTERPRETATIONS = {
    "FBS": (
        "Interpretation (In accordance with the American Diabetes Association guidelines):\n"
        "• A fasting plasma glucose level below 100 mg/dl is considered normal.\n"
        "• A fasting plasma glucose level between 100-126 mg/dl is considered as glucose intolerant or pre-diabetic. "
        "A fasting and post-prandial blood sugar test (after consumption of 75 gm of glucose) is recommended for all such patients.\n"
        "• A fasting plasma glucose level of above 126 mg/dl is highly suggestive of a diabetic state. "
        "A repeat fasting test is strongly recommended for all such patients. "
        "A fasting plasma glucose level in excess of 126 mg/dl on both occasions is confirmatory of a diabetic state."
    ),
    "HBA1C": (
        "The test is approved by NGSP for patient sample testing.\n"
        "Interpretation:\n"
        "• Metabolically normal patients: < 5.7 %\n"
        "• Pre-diabetic: 5.7 - 6.4 %\n"
        "• Diabetic: > 6.4 %\n\n"
        "Glycosylated hemoglobin or HbA1C is a reliable indicator of mean plasma glucose levels for a period of 8-12 weeks "
        "preceding the date on which the test is performed and is a more reliable indicator of overall blood sugar control in known "
        "diabetic patients than blood sugar levels. A value of less than 5.7 % is usually seen in metabolically normal patients, "
        "however diabetics with very good control can also yield similar values. The HbA1c test, thus cannot be used to differentiate "
        "between diabetic patients with very good control over the plasma glucose levels from metabolically normal, non-diabetic subjects "
        "as both groups may reveal very similar values in the assay."
    ),
    "ESR": EXTRA_CLINICAL_TESTS[0]["ht_interpretation"],
    "VIT_D": EXTRA_CLINICAL_TESTS[1]["ht_interpretation"],
    "VIT_B12": EXTRA_CLINICAL_TESTS[2]["ht_interpretation"],
}

_LEGACY_PLACEHOLDER_INTERPRETATIONS = {
    "fasting plasma glucose measurement",
    "standard plasma glucose determination after 8-10h fast",
    "long-term glycemic control (3-month average)",
    "long-term glycemic control & estimated average glucose",
    "3-month average glycemic control assessment",
}


def ensure_clinical_interpretations(connection):
    """Idempotently ensure ESR, Vitamin D, Vitamin B12 exist and populate standard clinical interpretations."""
    for item in EXTRA_CLINICAL_TESTS:
        existing_ht = connection.execute(
            "SELECT head_test_id FROM head_tests WHERE UPPER(ht_code) = UPPER(?)",
            (item["ht_code"],),
        ).fetchone()
        if existing_ht is None:
            connection.execute(
                """
                INSERT INTO head_tests (
                    ht_code, ht_name, ht_heading, ht_status, ht_amount,
                    ht_type, ht_ref_ranges, ht_interpretation, ht_specimen_type
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    item["ht_code"], item["ht_name"], item["ht_heading"],
                    item["ht_status"], item["ht_amount"], item["ht_type"],
                    item["ht_ref_ranges"], item["ht_interpretation"], item["ht_specimen_type"],
                ),
            )
        existing_sts = connection.execute(
            "SELECT st_name FROM sub_tests WHERE UPPER(ht_code) = UPPER(?)",
            (item["ht_code"],),
        ).fetchall()
        existing_names = {str(r["st_name"]).strip().lower() for r in existing_sts}
        for st in item["sub_tests"]:
            if st[0].strip().lower() in existing_names:
                continue
            connection.execute(
                """
                INSERT INTO sub_tests (
                    ht_code, st_name, st_type, st_unit, st_method,
                    st_ref_ranges, st_print_seq
                ) VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (item["ht_code"], st[0], st[1], st[2], st[3], st[4], st[5]),
            )

    code_aliases = {
        "FBS": ("FBS", "FASTING_BLOOD_SUGAR", "GLUCOSE_FASTING"),
        "HBA1C": ("HBA1C", "GLYCOSYLATED_HAEMOGLOBIN"),
        "ESR": ("ESR",),
        "VIT_D": ("VIT_D", "VITAMIN_D", "VITD", "25_OH_VITAMIN_D"),
        "VIT_B12": ("VIT_B12", "VITAMIN_B12", "B12"),
    }
    rows = connection.execute(
        "SELECT head_test_id, ht_code, ht_name, ht_interpretation FROM head_tests"
    ).fetchall()
    for r in rows:
        code_up = (r["ht_code"] or "").strip().upper()
        name_lo = (r["ht_name"] or "").strip().lower()
        current_interp = (r["ht_interpretation"] or "").strip()
        if current_interp and current_interp.lower() not in _LEGACY_PLACEHOLDER_INTERPRETATIONS:
            continue

        target_key = None
        for canonical, aliases in code_aliases.items():
            if code_up in aliases:
                target_key = canonical
                break
        if not target_key:
            if "vitamin d" in name_lo or "25 hydroxy" in name_lo:
                target_key = "VIT_D"
            elif "vitamin b12" in name_lo or "b12" in name_lo:
                target_key = "VIT_B12"
            elif "sedimentation rate" in name_lo or name_lo == "esr":
                target_key = "ESR"
            elif "glucose fasting" in name_lo or "fasting blood sugar" in name_lo:
                target_key = "FBS"
            elif "hba1c" in name_lo or "glycosylated haemoglobin" in name_lo or "glycated hemoglobin" in name_lo:
                target_key = "HBA1C"

        if target_key and target_key in STANDARD_INTERPRETATIONS:
            connection.execute(
                "UPDATE head_tests SET ht_interpretation = ? WHERE head_test_id = ?",
                (STANDARD_INTERPRETATIONS[target_key], r["head_test_id"]),
            )


# Additional standard clinical sub-tests & calculation formulas per head test code.
# Tuple format: (st_name, st_type, st_unit, st_method, st_ref_ranges, st_print_seq, st_formula)
ADDITIONAL_PANEL_SUBTESTS = {
    "IRON_PROFILE": [
        (
            "Transferrin Saturation (%)",
            "Calculated",
            "%",
            "Calculated",
            "Male: 20 - 50, Female: 15 - 50",
            4,
            "({Serum Iron} / {TIBC (Total Iron Binding Capacity)}) * 100",
        ),
    ],
    "LFT": [
        (
            "Globulin",
            "Calculated",
            "g/dL",
            "Calculated",
            "2.0 - 3.5",
            9,
            "{Total Protein} - {Albumin}",
        ),
        (
            "SGOT / SGPT Ratio",
            "Calculated",
            "Ratio",
            "Calculated",
            "0.8 - 1.5",
            11,
            "{SGOT / AST} / {SGPT / ALT}",
        ),
        (
            "SERUM GGT (Gamma Glutamyl Transpeptidase)",
            "Numeric",
            "U/L",
            "Szaz Kinetic",
            "12.0 - 64.0",
            12,
            "",
        ),
    ],
    "LIPID": [
        (
            "Non-HDL Cholesterol",
            "Calculated",
            "mg/dL",
            "Calculated",
            "< 130",
            7,
            "{Total Cholesterol} - {HDL Cholesterol}",
        ),
        (
            "LDL / HDL Ratio",
            "Calculated",
            "Ratio",
            "Calculated",
            "< 3.5",
            8,
            "{LDL Cholesterol} / {HDL Cholesterol}",
        ),
    ],
    "KFT": [
        (
            "BUN / Creatinine Ratio",
            "Calculated",
            "Ratio",
            "Calculated",
            "10 - 20",
            6,
            "{Blood Urea Nitrogen (BUN)} / {Serum Creatinine}",
        ),
        (
            "Urea / Creatinine Ratio",
            "Calculated",
            "Ratio",
            "Calculated",
            "20 - 35",
            7,
            "{Blood Urea} / {Serum Creatinine}",
        ),
        (
            "Serum Sodium (Na+)",
            "Numeric",
            "mmol/L",
            "ISE Direct",
            "136 - 145",
            8,
            "",
        ),
        (
            "Serum Potassium (K+)",
            "Numeric",
            "mmol/L",
            "ISE Direct",
            "3.5 - 5.1",
            9,
            "",
        ),
        (
            "Serum Chloride (Cl-)",
            "Numeric",
            "mmol/L",
            "ISE Direct",
            "98 - 107",
            10,
            "",
        ),
        (
            "Serum Phosphorus",
            "Numeric",
            "mg/dL",
            "Phosphomolybdate",
            "2.5 - 4.5",
            11,
            "",
        ),
    ],
}

# Standard calculation formulas keyed by (UPPER(ht_code), LOWER(st_name))
STANDARD_SUBTEST_FORMULAS = {
    ("IRON_PROFILE", "tibc (total iron binding capacity)"): "{Serum Iron} + {UIBC (Unsaturated Iron Binding Capacity)}",
    ("IRON_PROFILE", "transferrin saturation (%)"): "({Serum Iron} / {TIBC (Total Iron Binding Capacity)}) * 100",
    ("LFT", "bilirubin (indirect)"): "{Bilirubin (Total)} - {Bilirubin (Direct)}",
    ("LFT", "globulin"): "{Total Protein} - {Albumin}",
    ("LFT", "a/g ratio"): "{Albumin} / {Globulin}",
    ("LFT", "sgot / sgpt ratio"): "{SGOT / AST} / {SGPT / ALT}",
    ("LIPID", "vldl cholesterol"): "{Triglycerides} / 5",
    ("LIPID", "ldl cholesterol"): "{Total Cholesterol} - {HDL Cholesterol} - {VLDL Cholesterol}",
    ("LIPID", "total cholesterol / hdl ratio"): "{Total Cholesterol} / {HDL Cholesterol}",
    ("LIPID", "non-hdl cholesterol"): "{Total Cholesterol} - {HDL Cholesterol}",
    ("LIPID", "ldl / hdl ratio"): "{LDL Cholesterol} / {HDL Cholesterol}",
    ("KFT", "blood urea nitrogen (bun)"): "{Blood Urea} / 2.1428",
    ("KFT", "bun / creatinine ratio"): "{Blood Urea Nitrogen (BUN)} / {Serum Creatinine}",
    ("KFT", "urea / creatinine ratio"): "{Blood Urea} / {Serum Creatinine}",
    ("HBA1C", "mean blood glucose (mbg)"): "28.7 * {HbA1c (Glycated Hemoglobin)} - 46.7",
    ("CBC", "absolute neutrophil count (neu#)"): "({Total Leukocyte Count (WBC)} * {Neutrophils (%)}) / 100",
    ("CBC", "absolute lymphocyte count (lym#)"): "({Total Leukocyte Count (WBC)} * {Lymphocytes (%)}) / 100",
    ("CBC", "absolute monocyte count (mon#)"): "({Total Leukocyte Count (WBC)} * {Monocytes (%)}) / 100",
    ("CBC", "absolute eosinophil count (eos#)"): "({Total Leukocyte Count (WBC)} * {Eosinophils (%)}) / 100",
    ("CBC", "absolute basophil count (bas#)"): "({Total Leukocyte Count (WBC)} * {Basophils (%)}) / 100",
    ("CBC", "mch (mean corpuscular hemoglobin)"): "({Haemoglobin (Hb)} * 10) / {Total RBC Count}",
    ("CBC", "mean corpuscular hemoglobin (mch)"): "({Haemoglobin (Hb)} * 10) / {Total RBC Count}",
    ("CBC", "mean corpuscular hemoglobin concentration (mchc)"): "({Haemoglobin (Hb)} * 100) / {Packed Cell Volume (PCV / HCT)}",
    ("CBC", "mentzer index"): "{Mean Corpuscular Volume (MCV)} / {Total RBC Count}",
}


def ensure_medical_subtests_and_formulas(connection):
    """Idempotently add missing clinical sub-tests and populate default calculation formulas."""
    for ht_code, extra_sts in ADDITIONAL_PANEL_SUBTESTS.items():
        ht_exists = connection.execute(
            "SELECT 1 FROM head_tests WHERE UPPER(ht_code) = UPPER(?)",
            (ht_code,),
        ).fetchone()
        if not ht_exists:
            continue
        existing_rows = connection.execute(
            "SELECT st_name FROM sub_tests WHERE UPPER(ht_code) = UPPER(?)",
            (ht_code,),
        ).fetchall()
        existing_names = {str(r["st_name"]).strip().lower() for r in existing_rows}
        for st_name, st_type, st_unit, st_method, st_ref_ranges, st_seq, st_formula in extra_sts:
            if st_name.strip().lower() in existing_names:
                continue
            if "ggt" in st_name.lower() and any("ggt" in n for n in existing_names):
                continue
            connection.execute(
                """
                INSERT INTO sub_tests (
                    ht_code, st_name, st_type, st_unit, st_method,
                    st_ref_ranges, st_print_seq, st_formula
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (ht_code, st_name, st_type, st_unit, st_method, st_ref_ranges, st_seq, st_formula or None),
            )

    # Fix HBA1C Mean Blood Glucose unit if still '%'
    connection.execute(
        """
        UPDATE sub_tests
        SET st_unit = 'mg/dL'
        WHERE UPPER(ht_code) = 'HBA1C'
          AND LOWER(st_name) LIKE '%mean blood glucose%'
          AND TRIM(COALESCE(st_unit, '')) = '%'
        """
    )

    # Populate st_formula where blank for standard calculated parameters
    all_sts = connection.execute(
        "SELECT sub_test_id, ht_code, st_name, st_type, st_formula FROM sub_tests"
    ).fetchall()
    for r in all_sts:
        if (r["st_formula"] or "").strip():
            continue
        key = ((r["ht_code"] or "").strip().upper(), (r["st_name"] or "").strip().lower())
        formula = STANDARD_SUBTEST_FORMULAS.get(key)
        if not formula:
            continue
        new_type = "Calculated" if (r["st_type"] or "").strip().lower() in ("", "numeric", "calculated") else r["st_type"]
        connection.execute(
            "UPDATE sub_tests SET st_formula = ?, st_type = ? WHERE sub_test_id = ?",
            (formula, new_type, r["sub_test_id"]),
        )


def seed_initial_catalog(connection):
    """Seed comprehensive clinical laboratory head tests and sub-tests."""
    for item in CLINICAL_CATALOG:
        connection.execute(
            """
            INSERT INTO head_tests (
                ht_code, ht_name, ht_heading, ht_status, ht_amount,
                ht_type, ht_ref_ranges, ht_interpretation
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                item["ht_code"], item["ht_name"], item["ht_heading"],
                item["ht_status"], item["ht_amount"], item["ht_type"],
                item["ht_ref_ranges"], item["ht_interpretation"],
            ),
        )
        for st in item["sub_tests"]:
            connection.execute(
                """
                INSERT INTO sub_tests (
                    ht_code, st_name, st_type, st_unit, st_method,
                    st_ref_ranges, st_print_seq
                ) VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (item["ht_code"], st[0], st[1], st[2], st[3], st[4], st[5]),
            )

    # Set default specimen tube types only where unset (preserves admin overrides)
    default_tubes = {
        "CBC": "edta",
        "HBA1C": "edta",
        "FBS": "fluoride",
        "RBS": "fluoride",
        "PPBS": "fluoride",
        "URINE_RE": "urine",
    }
    rows = connection.execute(
        "SELECT head_test_id, ht_code, ht_heading, ht_specimen_type FROM head_tests"
    ).fetchall()
    for r in rows:
        if (r["ht_specimen_type"] or "").strip():
            continue
        code_up = (r["ht_code"] or "").strip().upper()
        heading_lo = (r["ht_heading"] or "").strip().lower()
        tube_id = default_tubes.get(code_up)
        if not tube_id:
            if "haematology" in heading_lo or "hematology" in heading_lo:
                tube_id = "edta"
            elif "clinical pathology" in heading_lo or "urine" in code_up.lower():
                tube_id = "urine"
            elif "serology" in heading_lo or "immunology" in heading_lo:
                tube_id = "plain_serum"
            else:
                tube_id = "serum_sst"
        connection.execute(
            "UPDATE head_tests SET ht_specimen_type = ? WHERE head_test_id = ?",
            (tube_id, r["head_test_id"]),
        )


def init_db():
    """Create missing tables, seed initial records, and auto-migrate schema additions."""
    connection = open_database()
    try:
        is_pg = isinstance(connection, PostgresConnectionWrapper)

        if is_pg:
            # PostgreSQL DDL Initialization
            connection.executescript(POSTGRES_SCHEMA)
            connection.execute("ALTER TABLE lab_orders ADD COLUMN IF NOT EXISTS referring_doctor_id INTEGER")
            connection.execute("ALTER TABLE lab_orders ADD COLUMN IF NOT EXISTS referring_doctor_name VARCHAR(255)")
            connection.execute("ALTER TABLE lab_orders ADD COLUMN IF NOT EXISTS referring_commission_pct NUMERIC(5, 2) NOT NULL DEFAULT 0")
            connection.execute("ALTER TABLE lab_orders ADD COLUMN IF NOT EXISTS referring_commission_amt NUMERIC(12, 2) NOT NULL DEFAULT 0")
            connection.execute("ALTER TABLE head_tests ADD COLUMN IF NOT EXISTS ht_specimen_type VARCHAR(100)")
            connection.execute("ALTER TABLE head_tests ADD COLUMN IF NOT EXISTS ht_sample_volume VARCHAR(64)")
            connection.execute("ALTER TABLE head_tests ADD COLUMN IF NOT EXISTS ht_tat VARCHAR(64)")
            connection.execute("ALTER TABLE head_tests ADD COLUMN IF NOT EXISTS ht_fasting_required INTEGER NOT NULL DEFAULT 0")
            connection.execute("ALTER TABLE head_tests ADD COLUMN IF NOT EXISTS ht_notes TEXT")
            connection.execute("ALTER TABLE sub_tests ADD COLUMN IF NOT EXISTS st_formula TEXT")
            connection.execute("ALTER TABLE lab_order_subtests ADD COLUMN IF NOT EXISTS formula_snapshot TEXT")
            connection.execute("CREATE INDEX IF NOT EXISTS idx_pg_lab_orders_ref_doc ON lab_orders(referring_doctor_id)")
            connection.execute("CREATE INDEX IF NOT EXISTS idx_pg_lab_orders_sample_created ON lab_orders(sample_collected, created_at DESC, id DESC)")
            connection.execute("CREATE INDEX IF NOT EXISTS idx_pg_lab_orders_status_created ON lab_orders(order_status, created_at DESC, id DESC)")
            connection.execute("CREATE INDEX IF NOT EXISTS idx_pg_patients_active_id ON patients(is_active, id DESC)")
            connection.execute("CREATE INDEX IF NOT EXISTS idx_pg_patients_active_created ON patients(is_active, patient_created_at DESC)")
            connection.execute("CREATE INDEX IF NOT EXISTS idx_pg_patients_machine_id ON patients(machine_id)")
            connection.execute("CREATE INDEX IF NOT EXISTS idx_pg_lab_orders_order_no_lower ON lab_orders(LOWER(order_no))")
            connection.execute("CREATE INDEX IF NOT EXISTS idx_pg_patients_patient_id_lower ON patients(LOWER(patient_id))")
            connection.execute("CREATE INDEX IF NOT EXISTS idx_pg_patients_machine_id_lower ON patients(LOWER(machine_id))")
            connection.execute("CREATE INDEX IF NOT EXISTS idx_pg_lis_ingestions_sample ON lis_ingestions(machine_sample_id)")
            connection.execute(
                """
                INSERT INTO status (status_id, status)
                VALUES (1, 'Active'), (2, 'Inactive')
                ON CONFLICT (status) DO NOTHING
                """
            )
        else:
            # SQLite DDL Initialization
            connection.executescript(SQLITE_SCHEMA)
            connection.executemany(
                "INSERT OR IGNORE INTO status (status_id, status) VALUES (?, ?)",
                [(1, "Active"), (2, "Inactive")],
            )

            # Non-destructive migrations for existing SQLite databases
            patient_cols = [row["name"] for row in connection.execute("PRAGMA table_info(patients)").fetchall()]
            if "patient_relation_name" not in patient_cols:
                connection.execute("ALTER TABLE patients ADD COLUMN patient_relation_name TEXT")
            if "is_active" not in patient_cols:
                connection.execute("ALTER TABLE patients ADD COLUMN is_active INTEGER NOT NULL DEFAULT 1")
            if "sample_collected" not in patient_cols:
                connection.execute("ALTER TABLE patients ADD COLUMN sample_collected INTEGER NOT NULL DEFAULT 0")

            order_cols = [row["name"] for row in connection.execute("PRAGMA table_info(lab_orders)").fetchall()]
            if "sample_collected" not in order_cols:
                connection.execute("ALTER TABLE lab_orders ADD COLUMN sample_collected INTEGER NOT NULL DEFAULT 0")
            if "specimens_data" not in order_cols:
                connection.execute("ALTER TABLE lab_orders ADD COLUMN specimens_data TEXT")
            if "payment_mode" not in order_cols:
                connection.execute("ALTER TABLE lab_orders ADD COLUMN payment_mode TEXT NOT NULL DEFAULT 'Cash'")
            if "payment_status" not in order_cols:
                connection.execute("ALTER TABLE lab_orders ADD COLUMN payment_status TEXT NOT NULL DEFAULT 'Paid'")
            if "doctor_remarks" not in order_cols:
                connection.execute("ALTER TABLE lab_orders ADD COLUMN doctor_remarks TEXT")
            if "verified_by" not in order_cols:
                connection.execute("ALTER TABLE lab_orders ADD COLUMN verified_by TEXT")
            if "verified_at" not in order_cols:
                connection.execute("ALTER TABLE lab_orders ADD COLUMN verified_at TEXT")
            if "order_status" not in order_cols:
                connection.execute("ALTER TABLE lab_orders ADD COLUMN order_status TEXT NOT NULL DEFAULT 'Pending'")
            if "paid_amount" not in order_cols:
                connection.execute("ALTER TABLE lab_orders ADD COLUMN paid_amount NUMERIC NOT NULL DEFAULT 0")
                connection.execute("UPDATE lab_orders SET paid_amount = total WHERE payment_status = 'Paid'")
            if "due_amount" not in order_cols:
                connection.execute("ALTER TABLE lab_orders ADD COLUMN due_amount NUMERIC NOT NULL DEFAULT 0")
                connection.execute("UPDATE lab_orders SET due_amount = total - paid_amount")
            if "referring_doctor_id" not in order_cols:
                connection.execute("ALTER TABLE lab_orders ADD COLUMN referring_doctor_id INTEGER")
            if "referring_doctor_name" not in order_cols:
                connection.execute("ALTER TABLE lab_orders ADD COLUMN referring_doctor_name TEXT")
            if "referring_commission_pct" not in order_cols:
                connection.execute("ALTER TABLE lab_orders ADD COLUMN referring_commission_pct NUMERIC NOT NULL DEFAULT 0")
            if "referring_commission_amt" not in order_cols:
                connection.execute("ALTER TABLE lab_orders ADD COLUMN referring_commission_amt NUMERIC NOT NULL DEFAULT 0")

            ht_cols = [row["name"] for row in connection.execute("PRAGMA table_info(head_tests)").fetchall()]
            if "ht_specimen_type" not in ht_cols:
                connection.execute("ALTER TABLE head_tests ADD COLUMN ht_specimen_type TEXT")
            if "ht_sample_volume" not in ht_cols:
                connection.execute("ALTER TABLE head_tests ADD COLUMN ht_sample_volume TEXT")
            if "ht_tat" not in ht_cols:
                connection.execute("ALTER TABLE head_tests ADD COLUMN ht_tat TEXT")
            if "ht_fasting_required" not in ht_cols:
                connection.execute("ALTER TABLE head_tests ADD COLUMN ht_fasting_required INTEGER NOT NULL DEFAULT 0")
            if "ht_notes" not in ht_cols:
                connection.execute("ALTER TABLE head_tests ADD COLUMN ht_notes TEXT")

            st_cols = [row["name"] for row in connection.execute("PRAGMA table_info(sub_tests)").fetchall()]
            if "st_formula" not in st_cols:
                connection.execute("ALTER TABLE sub_tests ADD COLUMN st_formula TEXT")

            ost_cols = [row["name"] for row in connection.execute("PRAGMA table_info(lab_order_subtests)").fetchall()]
            if "formula_snapshot" not in ost_cols:
                connection.execute("ALTER TABLE lab_order_subtests ADD COLUMN formula_snapshot TEXT")

            connection.execute("CREATE INDEX IF NOT EXISTS idx_pg_lab_orders_created ON lab_orders(created_at DESC, id DESC)")
            connection.execute("CREATE INDEX IF NOT EXISTS idx_pg_lab_orders_due ON lab_orders(due_amount)")
            connection.execute("CREATE INDEX IF NOT EXISTS idx_lab_orders_ref_doc ON lab_orders(referring_doctor_id)")
            connection.execute("CREATE INDEX IF NOT EXISTS idx_lab_orders_sample_created ON lab_orders(sample_collected, created_at DESC, id DESC)")
            connection.execute("CREATE INDEX IF NOT EXISTS idx_lab_orders_status_created ON lab_orders(order_status, created_at DESC, id DESC)")
            connection.execute("CREATE INDEX IF NOT EXISTS idx_patients_active_id ON patients(is_active, id DESC)")
            connection.execute("CREATE INDEX IF NOT EXISTS idx_patients_active_created ON patients(is_active, patient_created_at DESC)")
            connection.execute("CREATE INDEX IF NOT EXISTS idx_patients_machine_id ON patients(machine_id)")
            connection.execute("CREATE INDEX IF NOT EXISTS idx_lab_orders_order_no_lower ON lab_orders(LOWER(order_no))")
            connection.execute("CREATE INDEX IF NOT EXISTS idx_patients_patient_id_lower ON patients(LOWER(patient_id))")
            connection.execute("CREATE INDEX IF NOT EXISTS idx_patients_machine_id_lower ON patients(LOWER(machine_id))")
            connection.execute("CREATE INDEX IF NOT EXISTS idx_lis_ingestions_sample ON lis_ingestions(machine_sample_id)")

            # Normalize any legacy PT-XXXXXX IDs to simple P1, P2 format
            connection.execute("UPDATE patients SET patient_id = 'P' || id WHERE patient_id LIKE 'PT-%'")

            # Normalize legacy ORD-XXXXXX and REC-XXXXXX to R1, R2, R3 format
            connection.execute("UPDATE lab_orders SET order_no = 'R' || id WHERE order_no LIKE 'ORD-%' OR order_no LIKE 'REC-%'")

        # Seed standard laboratory test panels if catalog is empty
        test_count = connection.execute("SELECT COUNT(*) AS c FROM head_tests").fetchone()["c"]
        if test_count == 0:
            seed_initial_catalog(connection)
        ensure_em200_catalog(connection)
        ensure_clinical_interpretations(connection)
        ensure_medical_subtests_and_formulas(connection)

        # Seed initial lab and default roles if empty
        lab_count = connection.execute("SELECT COUNT(*) AS c FROM labs").fetchone()["c"]
        if lab_count == 0:
            from werkzeug.security import generate_password_hash
            from datetime import datetime, timezone
            now = datetime.now(timezone.utc).isoformat(timespec="seconds")

            cursor = connection.execute(
                "INSERT INTO labs (lab_code, lab_name, created_at) VALUES (?, ?, ?)",
                ("LAB01", "Labora+ Pathology & Diagnostics", now),
            )
            lab_id = cursor.lastrowid or 1

            users_seed = [
                ("developer", generate_password_hash("dev123"), "developer", "Lead Developer"),
                ("admin", generate_password_hash("admin123"), "admin", "Lab Administrator"),
                ("staff", generate_password_hash("staff123"), "user", "Phlebotomy Staff"),
            ]
            for uname, phash, role, dname in users_seed:
                connection.execute(
                    """
                    INSERT INTO users (lab_id, username, password_hash, role, display_name, is_active, created_at)
                    VALUES (?, ?, ?, ?, ?, 1, ?)
                    """,
                    (lab_id, uname, phash, role, dname, now),
                )

        connection.commit()
    finally:
        connection.close()


def get_db():
    """Return one connection per Flask application/request context."""
    if "db" not in g:
        g.db = open_database()
    return g.db


def close_db(_error=None):
    connection = g.pop("db", None)
    if connection is not None:
        connection.close()


def init_app(app):
    """Register the connection cleanup hook and initialize the database."""
    app.teardown_appcontext(close_db)
    init_db()
