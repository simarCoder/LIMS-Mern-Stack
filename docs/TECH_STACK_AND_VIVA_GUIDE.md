# Labora+ LIMS — Complete Tech Stack, Architecture & Viva / Interview Mastery Guide

> **Repository:** `D:\My Softwares\LIMS engine\LIMS`  
> **System:** Labora+ Laboratory Information Management System (LIMS)  
> **Architecture Style:** Modular 3-Tier Web Application + Edge Desktop LIS Hardware Bridges

---

## 1. The 30-Second Elevator Pitch (How to Explain Your Project Confidently)

> *"I built **Labora+ LIMS**, a full-stack clinical Laboratory Information Management System for pathology and diagnostic centres.  
> The **frontend** is a Single-Page Application built with **React 19, Vite 8, and Tailwind CSS 4**, deployed on **Vercel**.  
> The **backend** is a modular **Python Flask** application exposing **RESTful JSON APIs**, served via **Gunicorn** on **Render**.  
> For persistence, it uses **Neon Serverless PostgreSQL** in production with a thread-safe `psycopg2` connection pool, and automatically falls back to **SQLite in WAL mode** for local offline development through a custom database abstraction layer.  
> On the hardware side, I also built Python TCP bridge services for clinical analyzers—specifically **ASTM E1394-97** for the Erba EM200 biochemistry analyzer and **HL7 MLLP** for the Erba H560 CBC analyzer—complete with local SQLite offline retry queues."*

---

## 2. Exact Tech Stack Inventory

| Layer | Technology / Library | Exact Version / Source | Role in Labora+ LIMS |
| :--- | :--- | :--- | :--- |
| **Frontend UI** | **React** (`react`, `react-dom`) | `^19.2.8` (`package.json`) | Component-based Single-Page Application (SPA) with lazy-loaded pages and hooks |
| **Build Tool & Dev Proxy** | **Vite** (`vite`, `@vitejs/plugin-react`) | `^8.3.0` (`vite.config.js`) | Fast HMR bundler; proxies `/api/*` to `http://127.0.0.1:5000` locally |
| **Styling & Icons** | **Tailwind CSS v4** (`@tailwindcss/vite`), **Lucide React** | `^4.3.3`, `^1.52.0` | Utility-first responsive UI styling and print-ready A4/thermal layouts |
| **Frontend Hosting** | **Vercel** | `vercel.json` | Hosts static SPA + edge rewrites `/api/*` to Render backend + `/api/keepalive.js` |
| **Backend Web Framework** | **Python Flask** | `>=3.0.0` (`backend/requirements.txt`) | WSGI backend server exposing modular RESTful JSON APIs via 11 Blueprints |
| **WSGI Production Server** | **Gunicorn** | `>=21.2.0` | Multi-worker production HTTP server on **Render** |
| **Security & Middleware** | **Werkzeug**, **Flask-CORS**, **python-dotenv** | `>=3.0.0`, `>=4.0.0`, `>=1.0.0` | Password hashing (`scrypt`/`pbkdf2`), strict CORS origin allowlists, env config |
| **Primary Database (Cloud)** | **PostgreSQL (Neon)** via **`psycopg2-binary`** | `>=2.9.9` | Relational cloud database with `ThreadedConnectionPool` & TCP keepalives |
| **Fallback Database (Local)** | **SQLite 3 (WAL mode)** | Python stdlib (`db/lims_local.db`) | Automatic zero-config offline fallback when `DATABASE_URL` is absent/unreachable |
| **Hardware Analyzer Bridges** | **Python Sockets (`socket`), SQLite queue, `urllib`** | `backend/scripts/em200_astm_bridge.py` | Receives ASTM E1394-97 / HL7 MLLP over TCP, verifies checksums, posts via API |
| **Testing** | **pytest** | `backend/tests/` | Automated integration, auth, RBAC, LIS, and Postgres-adapter test suites |

---

## 3. Clearing Up the Examiner's Traps (What You Must Know Cold)

### Trap A: *"Flask is NOT used for APIs — what is an API, and what does Flask do?"*
Why did the examiner react badly when you said *"Flask is used to create APIs that connect with backend"*?
1. **The wording trap:** Flask **IS** the backend. You don't say *"Flask connects to the backend"*—Flask **runs on the server as the backend** and **exposes REST APIs** over HTTP so the React frontend (and analyzer bridges) can talk to the server and database.
2. **Is Flask used for APIs?** **YES — 100%.** Flask is a Python **WSGI web microframework** (built on **Werkzeug** for HTTP/WSGI routing and **Jinja2** for optional templating). While Flask *can* render server-side HTML templates, in modern architectures it is overwhelmingly used as a **JSON REST API backend** (returning `jsonify(...)` responses with HTTP status codes) consumed by SPAs like React.
3. **What is an API (Application Programming Interface)?**
   - An API is a **formal contract** between two software components defining what requests can be sent, in what format, and what responses come back.
   - In our LIMS, it is a **RESTful HTTP + JSON API**:
     - **Client** (React `src/services/api.js` or desktop LIS bridge) sends an HTTP request (`GET`, `POST`, `PUT`, `DELETE`) to an endpoint URL like `POST /api/registrations`.
     - **Server** (Flask route in `backend/routes/*.py`) validates authentication/permissions, calls the service layer (`backend/services/*.py`), queries/commits to PostgreSQL/SQLite, and returns a **JSON response** with a standard HTTP status code (`200 OK`, `201 Created`, `400 Bad Request`, `401 Unauthorized`, `403 Forbidden`, `404 Not Found`, `500 Internal Server Error`).

### Trap B: *"What is `.NET` in `ASP.NET`?"* (For your Cetec Certificate)
- **`.NET`** is Microsoft's managed **software development platform and runtime ecosystem**. It consists of:
  1. **CLR (Common Language Runtime):** Executes compiled Intermediate Language (IL) bytecode via **JIT (Just-In-Time)** compilation and handles **memory management / garbage collection**, type safety, and exception handling.
  2. **BCL (Base Class Library):** Standard libraries for collections, file I/O, networking, LINQ, database access (ADO.NET / Entity Framework), etc.
  3. **Language Compilers (Roslyn):** Primarily **C#** (plus VB.NET, F#).
- **`ASP.NET`** stands for **Active Server Pages .NET**. It is the **web application framework built on top of `.NET`** used to build dynamic web apps (WebForms `.aspx`, MVC) and REST APIs (Web API / ASP.NET Core).

### Trap C: *"When you open Visual Studio, what do you select 1st BEFORE a Solution (`.sln`) file?"*
Know the exact **Visual Studio project hierarchy** and startup flow so you never freeze on this:
1. **Opening Visual Studio (Start Window):** You first choose an action — **"Create a new project"** or **"Open a project or solution"**.
2. **Creating a new application:** Before a Solution (`.sln`) is even created, you first select a **Project Template** (filtering by **Language** e.g. C#, **Platform** e.g. Windows/Linux, and **Project Type** e.g. Web — such as *ASP.NET Core Web API* or *ASP.NET Web Application (.NET Framework)*, where you then pick MVC / Web Forms / Web API).
3. **Why `.sln` is NOT the code itself:**
   - **Solution (`.sln`)**: Top-level **container / workspace file** that groups one or more related Projects, build configurations (`Debug`/`Release`), and inter-project dependencies.
   - **Project (`.csproj` / `.vbproj`)**: Lives *inside* a Solution; defines a single deployable assembly/app, its NuGet packages, target `.NET` version, and source files (`.cs`, `.aspx`, `Web.config` / `appsettings.json`).
   - **Summary order:** `Start Window` -> `Project Template` -> `Project (.csproj)` -> `Solution (.sln)` container.

### Trap D: How to Frame Your Cetec Support Role Honestly & Professionally
Never claim you architected an ASP.NET system from scratch if you did support/troubleshooting. Own it like an engineer:
> *"At Cetec, I worked in the support and troubleshooting team maintaining existing ASP.NET healthcare management applications. My day-to-day work involved diagnosing production issues—checking IIS logs, Windows Event Viewer, `Web.config` / `appsettings.json` configuration, SQL Server connection/query issues, and HTTP 4xx/5xx application errors—while collaborating with developers on fixes. My own end-to-end architecture experience comes from building **Labora+ LIMS** from the ground up."*

---

## 4. Industry-Level Concepts & Standards Implemented in Labora+ LIMS

Everything below exists in your actual codebase. Use these exact concepts and file locations when explaining your engineering depth:

### 4.1 Application Factory & Modular Monolith (Blueprints + Service Layer)
- **File:** `backend/app.py` (`create_app()`), `backend/routes/*.py` (11 Blueprints), `backend/services/*.py`
- **Concept:**
  - **Application Factory Pattern (`create_app()`):** Allows creating isolated Flask instances for production (`Gunicorn`), local development, and automated `pytest` suites without global state collisions.
  - **Separation of Concerns (3-Layer Backend):**
    1. **Routes (`backend/routes/`):** Thin HTTP controllers using Flask `Blueprint`s (`auth`, `patients`, `tests`, `packages`, `registrations`, `orders`, `diagnosis`, `doctors`, `settings`, `lis`, `health`). Responsible only for parsing HTTP inputs, invoking services, managing transaction `commit()`/`rollback()`, and returning HTTP JSON/status codes.
    2. **Services (`backend/services/`):** Pure domain/business logic, payload validation, SQL queries, and DTO serialization.
    3. **Database Layer (`backend/database.py`):** Connection management, schema initialization, pooling, and engine abstraction.

### 4.2 Dual-Database Abstraction Layer & Connection Pooling (No Heavy ORM)
- **File:** `backend/database.py`
- **Concepts Implemented:**
  - **Adapter / Wrapper Pattern (`PostgresCursorWrapper`, `PostgresConnectionWrapper`):** Translates SQLite `?` placeholders to `psycopg2` `%s`, escapes literal `%` in `LIKE` clauses, automatically appends `RETURNING <pk>` on `INSERT` statements via `TABLE_PK_MAP` to populate `lastrowid`, and converts `RealDictCursor` rows to `dict` so the exact same SQL works identically on **PostgreSQL (Neon)** and **SQLite**.
  - **Thread-Safe Connection Pooling (`ThreadedConnectionPool`):** Reuses PostgreSQL connections (`minconn=1`, `maxconn=10` configurable via `PG_POOL_MAX`) with TCP keepalives (`keepalives_idle=30`, `keepalives_interval=10`, `keepalives_count=3`) and automatic stale-connection recovery (`reconnect_pooled()`).
  - **SQLite WAL (Write-Ahead Logging) Mode:** Uses `PRAGMA journal_mode = WAL`, `PRAGMA foreign_keys = ON`, and `PRAGMA busy_timeout = 15000` so concurrent local reads don't block writes.
  - **SQL Injection Prevention:** 100% parameterized queries (`?` / `%s` bindings) — zero raw string interpolation of user input into SQL.

### 4.3 Clinical Data Integrity: Historical Snapshots, ACID Transactions & N+1 Elimination
- **Files:** `backend/database.py`, `backend/routes/registrations.py`, `backend/services/orders_service.py`
- **Concepts Implemented:**
  - **ACID Atomic Transactions:** In `POST /api/registrations`, patient creation (`insert_patient`) and order/items/subtests creation (`create_order_for_patient`) execute in a single DB transaction with `connection.commit()` on success and `connection.rollback()` on any `ValueError` or DB error—preventing orphan patient records or half-created orders.
  - **Immutable Historical Snapshots (Healthcare Standard):** `lab_orders`, `lab_order_items`, and `lab_order_subtests` store snapshot columns (`patient_name_snapshot`, `unit_price`, `name_snapshot`, `unit_snapshot`, `ref_ranges_snapshot`, `method_snapshot`, `formula_snapshot`). If a lab changes test pricing or reference ranges months later, historical bills and medical reports remain unchanged and auditable.
  - **Append-Only Financial Ledger:** `payments_ledger` logs individual payment transactions alongside `paid_amount`/`due_amount` on `lab_orders`, using `Decimal` for monetary calculations.
  - **N+1 Query Elimination:** `orders_to_dicts()` in `backend/services/orders_service.py` batch-fetches patients, order items, head test metadata, and subtests in bulk `IN (...)` queries (3–4 queries total regardless of page size) instead of running queries inside a loop.
  - **Database Indexing Strategy:** Composite and functional indexes in `database.py` (e.g., `idx_lab_orders_status_created`, `idx_lab_orders_order_no_lower` on `LOWER(order_no)`).

### 4.4 Web & Healthcare Security Controls
- **Files:** `backend/app.py`, `backend/services/auth_service.py`, `backend/services/auth_middleware.py`, `backend/routes/lis.py`
- **Concepts Implemented:**
  - **Password Hashing:** `werkzeug.security.generate_password_hash` (`scrypt`/`pbkdf2`) and `check_password_hash`; `password_hash` is never serialized in API responses.
  - **Multi-Tenant Isolation:** Users and settings belong to a `lab_id` (`labs` table) with unique `(lab_id, username)`.
  - **`HttpOnly` Session Cookies + Sliding 6-Hour Inactivity Timeout:** Configured with `SESSION_COOKIE_HTTPONLY=True`, environment-aware `Secure` & `SameSite` (`None` in cross-origin Vercel->Render prod, `Lax` locally). Enforced server-side in `@app.before_request` while excluding `/api/health` and `/api/lis/ping` so keep-alive pings never refresh idle sessions.
  - **Thread-Safe TTL User Cache:** 30-second in-memory user cache protected by `threading.Lock()` in `auth_middleware.py` with explicit `invalidate_user_cache()` on updates.
  - **Role-Based Access Control (RBAC):** `@login_required` and `@role_required(...)` decorators enforcing `developer`, `admin`, and `user` privileges (e.g., pathologist verification sign-off).
  - **Constant-Time Machine API Key Verification:** `/api/lis/*` validates `X-LIS-API-Key` / `Bearer` token using `hmac.compare_digest()` to prevent timing side-channel attacks.
  - **CORS Allowlisting & Security Headers:** Regex/origin allowlist (`_build_cors_origins`) with `supports_credentials=True` (no wildcard `*`); `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Cache-Control: no-store` on patient/clinical/auth endpoints (PHI protection).
  - **On-the-Fly Gzip Compression:** Compresses JSON/text responses `>= 512` bytes in `@app.after_request` when `Accept-Encoding: gzip` is present.

### 4.5 Clinical Hardware Integration (ASTM E1394-97 & HL7 MLLP)
- **Files:** `backend/scripts/em200_astm_bridge.py`, `backend/services/lis_service.py`, `backend/routes/lis.py`
- **Concepts Implemented:**
  - **ASTM E1381 / E1394-97 Protocol Framing:** Parses TCP frame control bytes (`ENQ`, `ACK`, `NAK`, `EOT`, `STX`, `ETX`, `ETB`), computes mod-256 hex frame checksums (`compute_astm_checksum`), and acknowledges/rejects frames directly to the Erba EM200 analyzer.
  - **Store-and-Forward Offline Resilience:** If the cloud API or internet drops, the desktop bridge buffers raw ASTM frames into a local SQLite queue (`em200_pending_queue.db`) and automatically retries every 15 seconds until delivered.
  - **Automated Clinical Unit Conversion & Alias Resolution:** `lis_service.py` maps 30+ hematology/biochemistry parameter aliases (`PARAM_ALIAS_MAP`) and converts units dynamically (`10^3/uL` <-> `cells/uL` <-> `lakhs/uL`) to match each lab's configured `unit_snapshot`.
  - **Ingestion Audit Trail:** Every raw machine payload and its mapped result is stored in `lis_ingestions` for clinical traceability.

### 4.6 Frontend Engineering & Custom Algorithms (Zero Bloat)
- **Files:** `src/App.jsx`, `src/services/api.js`, `src/utils/limsCache.js`, `src/utils/formulaEval.js`, `src/components/specimens/BarcodeSvg.jsx`, `src/utils/referenceRange.js`
- **Concepts Implemented:**
  - **Code Splitting & Lazy Loading:** `React.lazy()` + `Suspense` for all route pages (`DashboardUI`, `PatientsPage`, `TestsPage`, `Diagnosis`, `SettingsPage`, `CollectionPage`, `SamplesPage`, `DoctorsPage`).
  - **Centralized HTTP Client (`api.js`):** Handles `credentials: "include"`, global slow-network telemetry (`>900ms` threshold via `CustomEvent`), and automatic `401` session expiration handling.
  - **2-Page Batch Caching (`limsCache.js`):** Fetches 100 records (`BATCH_LIMIT`) at a time into `sessionStorage` + `Map`, coupled to the 6-hour inactivity window, without storing PII/passwords in browser cookies.
  - **Safe Expression Evaluator (`formulaEval.js`):** Custom **tokenizer + recursive-descent parser** for calculated clinical tests (e.g., `({Serum Iron} / {TIBC}) * 100`). Deliberately avoids `eval()` or `new Function()` to eliminate code-injection/XSS risks.
  - **Pure-SVG Code 128B Barcode Generator (`BarcodeSvg.jsx`):** Encodes deterministic 10-digit specimen IDs directly into SVG bar widths using Code 128B (Start B `104`, mod-103 weighted checksum, Stop `106`, quiet zones) with zero third-party barcode dependencies.

---

## 5. Rapid Viva Q&A Cheat Sheet (Practice Saying These Out Loud)

1. **Q: Why did you choose Flask instead of Django or FastAPI?**  
   **A:** *"Flask gave us a lightweight, unopinionated WSGI microframework where we had complete control over raw SQL, our dual PostgreSQL/SQLite adapter, custom session-inactivity hooks, and modular Blueprints—without carrying Django's ORM or admin bloat."*

2. **Q: Why raw SQL with a custom wrapper instead of SQLAlchemy ORM?**  
   **A:** *"Pathology workflows need predictable bulk queries (like `orders_to_dicts` loading orders, items, and subtests in 3–4 `IN` queries), exact transaction control during registration, and seamless runtime fallback between Neon PostgreSQL and local SQLite WAL mode. A lightweight cursor wrapper gave us that with zero ORM overhead."*

3. **Q: How does React on Vercel talk securely to Flask on Render?**  
   **A:** *"Vercel's `vercel.json` rewrites `/api/*` requests to Render (or our `api.js` client sends `credentials: 'include'`), Flask enforces an explicit CORS origin allowlist for Vercel domains with `supports_credentials=True`, and authentication uses `HttpOnly`, `Secure`, `SameSite` session cookies with a 6-hour server-side inactivity timeout."*

4. **Q: How do you ensure a test price or reference range change doesn't corrupt old patient reports?**  
   **A:** *"We use the historical snapshot pattern: when an order is created in `lab_orders` / `lab_order_items` / `lab_order_subtests`, we snapshot the patient demographics, unit price, parameter name, unit, method, reference range, and formula onto the order rows themselves."*

5. **Q: Why does `formulaEval.js` write a recursive-descent parser instead of `eval()`?**  
   **A:** *"Using `eval()` on user-configured clinical formulas creates an XSS/code-injection vulnerability. A custom tokenizer and recursive-descent parser restricts evaluation strictly to arithmetic (`+`, `-`, `*`, `/`, parentheses) and sibling sub-test references."*

6. **Q: How does the lab machine (Erba EM200 / H560) communicate with a cloud-hosted LIMS?**  
   **A:** *"Analyzers speak raw TCP protocols (ASTM E1394-97 or HL7 MLLP) on the lab's local LAN, not HTTPS. So a lightweight Python bridge runs on the lab PC, handles TCP framing + checksum ACK/NAK, buffers payloads in a local SQLite queue if internet drops, and pushes results securely over HTTPS to `/api/lis/*` using an `X-LIS-API-Key` verified with `hmac.compare_digest`."*
