# Lifeline Grid — Portable Demo Setup Guide (macOS, Linux & Windows)

This guide explains how to clone **Lifeline Grid** onto another computer and run the complete **7-interface synthetic demonstration platform** (Public Website + 6 role-scoped workspaces) without Docker, external databases, or real emergency-service integrations.

> **Important Safety Notice:** Lifeline Grid is a **demonstration prototype only**. It uses synthetic demonstration records, simulated location/ETA fallbacks, and local test credentials. It does **not** replace official emergency services (`112` / `108`) and is **not** approved for real clinical or emergency dispatch operations.

---

## 1. Prerequisites

| Dependency | Requirement | Purpose |
|---|---|---|
| **Node.js** | `>= 22.0.0` (verified on `24.21.0`) | Runs Express 5 backend, Vite 6 frontend, Vitest, and PGlite |
| **npm** | `>= 10.0.0` (verified on `11.19.0`) | Workspace package manager (`npm ci`) |
| **Git** | Any modern version | Clone repository |
| **Redis** | **Optional** (verified on Redis `8.12.2`) | Shared rate limiting & cross-instance SSE Pub/Sub. If omitted (`REDIS_URL` empty), safe single-process in-memory fallbacks activate automatically. |
| **PostgreSQL 16 + PostGIS 3.4 / Docker** | **Optional (future production)** | Not required for the demo. Local demo uses embedded WASM PostgreSQL (`@electric-sql/pglite`). |

---

## 2. Clone & Install

```bash
git clone https://github.com/AbhinwX08/LifelineGrid.git
cd LifelineGrid
npm ci
```

---

## 3. Configure Safe Environment Defaults

Copy the safe template to `backend/.env`:

- **macOS / Linux:**
  ```bash
  cp .env.example backend/.env
  ```
- **Windows (PowerShell):**
  ```powershell
  Copy-Item .env.example backend\.env
  ```

Recommended local demo values inside `backend/.env` (leave secrets/external provider values blank):

```env
NODE_ENV=development
PORT=4000
HOST=127.0.0.1
DATABASE_ENGINE=pglite
PGLITE_DATA_DIR=./.pglite-demo
DEMO_DATASET_PROFILE=tricity
DEMO_CLOCK_MODE=now
DEFAULT_PUBLIC_TENANT_CODE=demo-metro
CORS_ORIGINS=http://localhost:4000,http://127.0.0.1:4000,http://localhost:5173,http://127.0.0.1:5173
# Optional: leave blank for safe in-memory rate-limit & SSE fallback
REDIS_URL=
# Optional: set to true to serve built frontend/dist from port 4000 (single-origin)
SERVE_FRONTEND_DIST=true
```

> **Note:** Never commit real `.env` files, passwords, API keys, or tokens. `backend/.env` and `.pglite-*` data folders stay local and should not be pushed.

---

## 4. Initialize the Reproducible Synthetic Demo Database

No live database dump is committed to Git. Instead, all **`15` SQL up-migrations**, **`15` SQL down-migrations**, and deterministic synthetic seed scripts (`backend/src/db/seed*.ts`, `backend/src/db/demo-accounts.ts`) reconstruct the exact **115-table Tricity demo dataset** (`24` organizations, `15` hospitals, `36` ambulances, `21` synthetic users, `110` missions, `92` referrals, `51` TRUSTNET passports, `10` family requests, `189` audit events):

### macOS / Linux
```bash
DATABASE_ENGINE=pglite PGLITE_DATA_DIR=/tmp/lifeline-demo-db DEMO_DATASET_PROFILE=tricity DEMO_CLOCK_MODE=now npm run db:migrate
DATABASE_ENGINE=pglite PGLITE_DATA_DIR=/tmp/lifeline-demo-db DEMO_DATASET_PROFILE=tricity DEMO_CLOCK_MODE=now npm run db:seed
DATABASE_ENGINE=pglite PGLITE_DATA_DIR=/tmp/lifeline-demo-db npm run db:status
```

### Windows (PowerShell)
```powershell
$env:DATABASE_ENGINE="pglite"
$env:PGLITE_DATA_DIR="$PWD\backend\.pglite-demo"
$env:DEMO_DATASET_PROFILE="tricity"
$env:DEMO_CLOCK_MODE="now"
npm run db:migrate
npm run db:seed
npm run db:status
```

*(Using `DEMO_CLOCK_MODE=now` keeps synthetic TRUSTNET passports fresh relative to the current date so ambulance recommendations immediately produce eligible demo units. On embedded PGlite, `0000_init_extensions.sql` and `0005_postgis_spatial.sql` are transparently skipped because native PostGIS is unavailable.)*

---

## 5. Run the Complete Demo Application

### Option A — Integrated Single-Origin Server (Recommended for Demos)

Build both packages once, then launch Express 5 serving both `/api/v1` and the built React 19 UI on **`http://localhost:4000`** (also accessible on `http://127.0.0.1:4000`):

- **macOS / Linux:**
  ```bash
  npm run build
  cd backend && PORT=4000 HOST=127.0.0.1 SERVE_FRONTEND_DIST=true DATABASE_ENGINE=pglite PGLITE_DATA_DIR=/tmp/lifeline-demo-db DEMO_DATASET_PROFILE=tricity DEMO_CLOCK_MODE=now DEFAULT_PUBLIC_TENANT_CODE=demo-metro npm start
  ```
- **Windows (PowerShell):**
  ```powershell
  npm run build
  $env:PORT="4000"; $env:HOST="127.0.0.1"; $env:SERVE_FRONTEND_DIST="true"
  $env:DATABASE_ENGINE="pglite"; $env:PGLITE_DATA_DIR="$PWD\backend\.pglite-demo"
  $env:DEMO_DATASET_PROFILE="tricity"; $env:DEMO_CLOCK_MODE="now"; $env:DEFAULT_PUBLIC_TENANT_CODE="demo-metro"
  npm --workspace=backend start
  ```

### Option B — Dual-Server Development Mode (Hot Reload)

Run in two terminals:

1. **Backend API (`http://127.0.0.1:4000/api/v1`):**
   ```bash
   DATABASE_ENGINE=pglite PGLITE_DATA_DIR=/tmp/lifeline-demo-db DEMO_DATASET_PROFILE=tricity DEMO_CLOCK_MODE=now DEFAULT_PUBLIC_TENANT_CODE=demo-metro npm run dev:backend
   ```
2. **Frontend UI (`http://localhost:5173` — proxies `/api` to `:4000`):**
   ```bash
   npm run dev:frontend
   ```

Stop servers anytime with `Ctrl+C`.

---

## 6. Explore All Seven Interfaces

Open **`http://localhost:4000`** (Option A) or **`http://localhost:5173`** (Option B).

| Interface | Entry Route | Local Synthetic Demo Account |
|---|---|---|
| **Public Website** | `/` (plus `/intake`, `/family-status`) | No login required |
| **Patient Workspace** | `/login?workspace=PATIENT` | `patient.kiran@demo.lifeline.test` |
| **Dispatcher Workspace** | `/login?workspace=DISPATCHER` | `dispatch.maya@demo.lifeline.test` |
| **Ambulance Crew Workspace** | `/login?workspace=AMBULANCE` | `crew.c3@demo.lifeline.test` |
| **Hospital Workspace** | `/login?workspace=HOSPITAL` | `ed.northgate@demo.lifeline.test` |
| **Clinician Workspace** | `/login?workspace=CLINICIAN` | `clinician.sanjay@demo.lifeline.test` |
| **Admin Workspace** | `/login?workspace=ADMIN` | `admin@demo.lifeline.test` |

- **Local synthetic testing password (all seeded accounts):** `LifelineDemo!2026` *(override via `DEMO_SEED_PASSWORD`; never use in production).*
- Additional seeded accounts (`multi.role@demo.lifeline.test`, `provider.admin`, `crew.a1`–`crew.m5`, `hospital.admin`, `ed.riverview`, `patient.meera`) are listed directly in the Login page **Local Demo Accounts** drawer with one-click fill buttons (authenticated through normal server password verification and RBAC).
- Health probe: `http://localhost:4000/api/v1/health/ready` (reports `status: "degraded"` honestly when running embedded PGlite without PostGIS; Redis reports `redis` when connected or `memory` / `local_only` when unconfigured).

---

## 7. Run Automated Checks

```bash
npm run typecheck
npm run build
./node_modules/.bin/vitest run tests/frontend/
RATE_LIMIT_MAX_REQUESTS=10000 npm test
E2E_BASE_URL=http://localhost:4000 npx playwright test
```

*(Note: Ensure Google Chrome or Playwright Chromium is installed via `npx playwright install chromium` before running E2E tests on a new machine.)*

---

## 8. Known Portability Notes

- Existing `infrastructure/pglite-data/` is intentionally gitignored (binary runtime folder). Always initialize a clean `PGLITE_DATA_DIR` on a new computer using Section 4 above.
- External SMS, email, push notifications, road routing, live traffic, GPS hardware, EHR/ABDM, PACS/LIS, and bedside vitals are intentionally unconfigured in the demo and degrade honestly to in-app / simulated / unavailable states.
- Native PostgreSQL 16 + PostGIS 3.4 migrations (`0000`, `0005`) are included for future staging/production deployments (`docker-compose.yml` + `.github/workflows/ci.yml`).
