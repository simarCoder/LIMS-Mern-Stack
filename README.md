# Labora+ LIMS (Laboratory Information Management System)

[![Live Demo](https://img.shields.io/badge/Live%20Demo-laboralims.vercel.app-0d9488?logo=vercel&logoColor=white)](https://laboralims.vercel.app)
[![Backend Health](https://img.shields.io/badge/API-Render%20%2B%20PostgreSQL-46E3B7?logo=render&logoColor=black)](https://laboralims.onrender.com/api/health?ping=1)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![Python Flask](https://img.shields.io/badge/Python-Flask%20REST%20API-000000?logo=flask)](https://flask.palletsprojects.com/)
[![PostgreSQL](https://img.shields.io/badge/Database-PostgreSQL%20(Neon)-4169E1?logo=postgresql&logoColor=white)](https://neon.tech/)

A modern, full-stack **Laboratory Information Management System (LIMS)** built for pathology and diagnostic centres. It manages the complete clinical workflow—from patient registration and sample barcode tracking to automated analyzer integration, result verification, billing, and A4 diagnostic report printing.

> **Live Web App:** [https://laboralims.vercel.app](https://laboralims.vercel.app)  
> **Live API Health Endpoint:** [https://laboralims.onrender.com/api/health?ping=1](https://laboralims.onrender.com/api/health?ping=1)  
> **Companion Desktop Bridges:** [Erba EM200 ASTM Bridge](https://github.com/simarCoder/EM200-software-Integrated-with-LIMS-MERN-) · [CBC HL7 Analyzer](https://github.com/simarCoder/cbc-hl7-analyzer)

---

## Architecture & Tech Stack

- **Frontend**: React 19, Vite 8, Tailwind CSS 4, Lucide Icons
- **Backend**: Python Flask (modular Blueprints & Service layer), Gunicorn
- **Database**: PostgreSQL (Neon / production via `psycopg2` connection pool) with automatic SQLite WAL fallback for local offline development
- **Deployment**:
  - Frontend hosted on **Vercel** (`vercel.json` rewrites `/api/*` to the backend)
  - Backend hosted on **Render**
- **Desktop Analyzer Bridges**:
  - **Erba EM200 / EM360** Biochemistry Bridge (ASTM E1394-97 over TCP)
  - **Erba H560** Hematology CBC Bridge (HL7 MLLP over TCP)

---

## Key Features

### 1. Patient Registration & Billing
- Quick patient registration (`POST /api/registrations`) with demographic details, referring doctor selection, test/package selection, discounts, and split/partial payment modes (Cash, Online/UPI, Card, Pay Later).
- Half-A4 customizable **Receipt & Admission Slip** printing.
- **Collection Ledger** (`/collection`) with Today / Yesterday / This Month / Last Month / month-wise financial breakdowns and due-balance settlement.

### 2. Tests & Packages Management
- Dedicated **Tests & Packages** workspace with upper sub-navigation tabs (`/tests` and `/tests/packages`).
- **Master Test Catalogue**: Manage head tests, sub-test parameters, `1..N` print ordering, units, reference ranges, methods, and **Clinical Interpretation** notes (at both panel and sub-test levels).
- **Per-Test Specimen Tube Selection**: Assign color-coded collection tubes (`Serum SST`, `EDTA`, `Fluoride`, `Citrate`, `Urine Cup`, `Stool Cup`, etc.) per test, with automatic tube mapping during order creation.
- **Bundled Health Packages**: Create discounted test packages with automatic savings calculation.

### 3. Sample Collection & 10-Digit Code 128B Barcodes
- **Samples Queue** (`/samples`) tracking Pending vs. Collected specimens.
- **10-Digit Code 128B Barcode Labels**: Deterministic numeric barcode generation (`10` + 6-digit Order ID + 2-digit Tube Index, e.g., `1000004201`) rendered as crisp **Code 128B SVG** labels.
- Supports **Thermal 50 × 25 mm**, **Compact 38 × 25 mm**, and **A4 Label Sheet** print presets.

### 4. Clinical Diagnosis & A4 Report Printing
- **Diagnosis Worklist** (`/diagnosis`) with `Pending`, `In Progress`, and `Verified` queues.
- Rapid keyboard-friendly result entry with automatic **HIGH ↑ / LOW ↓ / Normal** clinical flagging against reference ranges.
- **Pathologist Verification Sign-Off** (Admin/Developer role) and customizable **A4 Diagnostic Report** printing with **A4 Report Canvas Designer** in `/settings` (synced to PostgreSQL across lab terminals).

### 5. LIS Analyzer Bridges (Erba EM200 & Erba H560)
- **Erba EM200 / EM360 (Biochemistry)**: Receives ASTM E1394-97 frames over TCP, looks up patient/order by tube barcode (`GET /api/lis/em200-lookup`), and auto-populates matching biochemistry sub-tests (`POST /api/lis/em200-results`).
- **Erba H560 (CBC Hematology)**: Receives HL7 MLLP frames over TCP, looks up patient/order (`GET /api/lis/lookup`), converts units (`10^3/uL`, `cells/uL`, `lakhs/uL`), and populates CBC parameters (`POST /api/lis/cbc-results`).
- Both bridges include local SQLite offline queues with automatic retry when the server is reachable.

### 6. Security & Performance
- Multi-lab authentication with `HttpOnly` session cookies and **6-hour inactivity timeout**.
- Role-based access control (`developer`, `admin`, `user`).
- Non-credentialed 13-minute `/api/health` keep-alive and login-screen server wake-up indicator.
- Global keyboard shortcuts (`Alt+1..7`, `Alt+N`, `Alt+S`, `/`, `?`).

---

## Screenshots

| Login & Server Health | Dashboard |
| :---: | :---: |
| ![Login](docs/screenshots/login.png) | ![Dashboard](docs/screenshots/dashboard.png) |

| Patient Registration | Samples & Barcode Labels |
| :---: | :---: |
| ![Patients](docs/screenshots/patients.png) | ![Barcodes](docs/screenshots/barcodes.png) |

| Tests & Packages | Diagnosis & A4 Report |
| :---: | :---: |
| ![Tests](docs/screenshots/tests.png) | ![Diagnosis](docs/screenshots/diagnosis.png) |

---

## Setup & Environment Variables

### 1. Prerequisites
- **Node.js** 18+ and **npm**
- **Python** 3.10+
- **PostgreSQL** (optional for local dev — SQLite WAL at `db/lims_local.db` is used automatically if `DATABASE_URL` is not set)

### 2. Environment Configuration
Copy `.env.example` to `.env` in the project root and fill in your values (never commit `.env` to Git):

```env
DATABASE_URL=postgresql://user:password@host/dbname?sslmode=require
FLASK_SECRET_KEY=replace-with-a-long-random-secret
FLASK_ENV=development
LIS_API_KEY=replace-with-a-strong-lis-api-key
```

### 3. Run the Backend (Flask)
```bash
cd backend
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
python app.py
```
The API server starts at `http://127.0.0.1:5000`.

### 4. Run the Frontend (React + Vite)
```bash
npm install
npm run dev
```
Open `http://localhost:5173` in your browser. Vite proxies `/api/*` requests to `http://127.0.0.1:5000`.

---

## Author

**Harsimran Singh** · [GitHub](https://github.com/simarCoder) · [LinkedIn](https://www.linkedin.com/in/harsimransingh1009) · [Live Demo](https://laboralims.vercel.app)
