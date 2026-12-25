# Lifeline Grid

**Emergency response, eligibility-first ambulance allocation, TRUSTNET evidence verification, location coordination, and closed-loop hospital referral platform.**

> **Safety & Positioning Notice:** Lifeline Grid is a software engineering prototype and supervised synthetic pilot platform. It **complements** — and does **not** replace — official emergency services such as India's **112** and **108**. It is **not** approved for live clinical or emergency dispatch operations. All demonstration records, GPS coordinates, and ETA fallback values are synthetic.

---

## 1. Problem & Product Vision

Conventional emergency coordination often relies on proximity alone and fragmented phone updates. The nearest ambulance may be unverified, already busy, missing critical capability, or essential to preserve district coverage. A patient referral is also incomplete until a receiving hospital explicitly accepts it.

**Lifeline Grid** connects patients, dispatchers, ambulance crews, hospitals, clinicians, and administrators around a single auditable record:

> **One Emergency. One Care Mission. Multiple Connected Organizations. One Auditable Journey.**

---

## 2. Core Features

- **Care Mission Orchestrator** — Central database-backed mission lifecycle with validated transitions, append-only `mission_events`, offline event timestamps, and idempotency keys.
- **TRUSTNET Evidence Passport** — Evidence-backed 5-state operational truth model (`VERIFIED_CURRENT`, `REPORTED`, `STALE`, `UNKNOWN`, `SUSPENDED`) with provenance, expiry policy, and one-tap crew shift readiness check-ins.
- **Eligibility-First Ambulance Recommendation Engine + District Coverage Guard** — Mandatory eligibility checks run *before* ranking (a low ETA never rescues an ineligible or suspended unit); Coverage Guard warns when dispatching depletes a district's reserve.
- **Closed-Loop Hospital Referrals** — Explicit `PENDING`, `ACCEPTED`, `DECLINED`, `NEEDS_CLARIFICATION`, `CAPACITY_UNCONFIRMED`, and `CANCELLED` states with guarded destination changes and auditable handover acknowledgement.
- **Tricity Emergency Command Centre & 2D Operations Map** — Live database KPIs, Fleet Readiness & Coverage Guard visualizations, District filtering, offline SVG coordinate canvas + List View, and honest `SIMULATED_LOCATION` provenance.
- **Public Rapid Intake & Token-Protected Family Status** — Short emergency intake (`/intake`) without forcing account creation, duplicate prevention, and scoped revocable status tokens (`/family-status`).
- **Operational Resilience & Security** — `scrypt` password hashing, `jose` HS256 JWT in `HttpOnly` cookies, rotating refresh sessions, double-submit CSRF protection, RBAC + tenant isolation, strict Pino log redaction, production fail-fast env validation, SSE stream caps + polling fallback, and graceful `SIGINT`/`SIGTERM` shutdown.

---

## 3. Six Separate Role-Based Workspaces

| Route | Role | Primary Responsibilities |
|---|---|---|
| `/patient` | `PATIENT` | Submit requests, view own Care Missions, check family status tokens, quick `112`/`108` call strip |
| `/dispatcher` | `DISPATCHER` | Tricity Command Centre, mission queue, eligible recommendations, Coverage Guard, referrals, escalations |
| `/ambulance` | `AMBULANCE_CREW` | Mobile-first mission actions, one-tap TRUSTNET shift check-in, escalations, handover submission |
| `/hospital` | `HOSPITAL` | Incoming referrals, explicit accept/decline/clarification, capacity confirmation, handover ack |
| `/clinician` | `CLINICIAN` | Scoped referral packet review & verification boundary (no automated diagnosis) |
| `/admin` | `ADMIN` | Organization governance, TRUSTNET oversight, append-only audit search/export, analytics, incidents, service health |

Public routes: `/` (landing website), `/intake`, `/family-status`, `/login`, `/style-guide`.

---

## 4. Architecture & Technology Stack

- **Pattern:** Modular Monolith (single transactional database keeps dispatch, allocation locks, referral acceptance, and audit events ACID-safe).
- **Backend (`backend/`):** Node.js >=22, Express 5, TypeScript, Zod, Pino (`pino-http`), `jose`, `pg`, `@electric-sql/pglite`, `helmet`, `cors`, `express-rate-limit`.
- **Frontend (`frontend/`):** React 19, Vite 6, TypeScript, Tailwind CSS v4, React Router, Lucide Icons, `maplibre-gl` (optional vector tiles), route-level `React.lazy` code splitting.
- **Database (`database/`):** Target **PostgreSQL 16 + PostGIS 3.4** (`pg`). Zero-Docker local development & tests run on embedded WASM PostgreSQL (**`@electric-sql/pglite`**). `14` SQL migrations (`0000`–`0013`, `12` active on PGlite, `114` unique tables) with reversible `down/` scripts.
- **Testing & Quality:** Vitest + Supertest (`16` test files, `74` backend tests), Playwright + `@axe-core/playwright` (`7` E2E/a11y tests across `1440`→`375px` viewports).
- **Infrastructure:** Multi-stage hardened non-root `Dockerfile`, `docker-compose.yml` (PostGIS 16-3.4 + optional `fullstack` profile), `infrastructure/nginx/lifeline-grid.conf` (SSE buffering disabled), `.github/workflows/ci.yml` (includes `postgis-migrations` CI job), `scripts/backup-postgres.sh`, `scripts/restore-verify.sh`.

---

## 5. Local Setup & Quick Start

### Prerequisites
- Node.js `>= 22.0.0` and npm `>= 10.0.0`
- Optional for native PostGIS: Docker Desktop / PostgreSQL 16 + PostGIS 3.4

### 1. Install dependencies
```bash
npm ci
```

### 2. Configure environment (optional for local PGlite mode)
```bash
cp .env.example backend/.env
```
> Never commit real `.env` files, passwords, JWT secrets, or API keys.

### 3. Initialize & seed the Tricity synthetic database
```bash
npm run db:reset:tricity
npm run db:status
```
*(Or use `npm run db:reset` for the core baseline dataset.)*

### 4. Start backend & frontend
```bash
# Terminal 1 — Backend API (http://127.0.0.1:4000/api/v1)
DATABASE_ENGINE=pglite npm run dev:backend

# Terminal 2 — Frontend UI (http://localhost:5173)
npm run dev:frontend
```

### Local Synthetic Demo Accounts
All accounts use domain `@demo.lifeline.test` and local-only password **`LifelineDemo!2026`** (override with `DEMO_SEED_PASSWORD`; never use in production):
- **Patient:** `patient.kiran@demo.lifeline.test`
- **Dispatcher:** `dispatch.maya@demo.lifeline.test`
- **Ambulance Crew:** `crew.c3@demo.lifeline.test`
- **Hospital:** `ed.northgate@demo.lifeline.test`
- **Clinician:** `clinician.sanjay@demo.lifeline.test`
- **Admin:** `admin@demo.lifeline.test`

---

## 6. Database Migrations (PostgreSQL 16 + PostGIS 3.4)

```bash
docker compose up -d postgres
DATABASE_ENGINE=postgres \
DATABASE_URL="postgresql://lifeline:<your-password>@127.0.0.1:5432/lifeline_grid" \
  npm run db:migrate
```
Migrations `0000_init_extensions.sql` and `0005_postgis_spatial.sql` enable `pgcrypto`, `postgis`, WGS-84 geography/geometry columns, and GiST indexes. Matching rollback scripts live in `database/migrations/down/`.

---

## 7. Verification & Build Commands

```bash
npm run typecheck                  # Backend + frontend TypeScript checks
npm test                           # Backend Vitest + Supertest suite (16 files / 74 tests)
npm run build                      # Production backend tsc + frontend Vite build
npm audit --omit=dev               # Production dependency audit (0 vulnerabilities)
npx playwright test --reporter=list # 6-workspace E2E + axe-core WCAG 2.2 AA suite
```

---

## 8. Integration Status (Truthful Provenance)

| Integration | Status | Details |
|---|---|---|
| Core API, DB, Auth, RBAC, Audit | **Operational (Synthetic)** | Express 5 + PGlite locally / Postgres 16 target |
| In-App Notifications | **Operational** | Persisted `IN_APP` channel active |
| External SMS / Email / Push | **Unconfigured** | Honestly reports `NOT_CONFIGURED` / `UNAVAILABLE` |
| Road Routing & Traffic | **Simulated** | `SIMULATED_HAVERSINE_FALLBACK` (`SIMULATED ETA`) |
| Vehicle GPS Telemetry | **Simulated** | `SIMULATED_LOCATION` provenance on map |
| Vector Map Tiles | **Optional / Unconfigured** | Offline 2D SVG canvas + List View active by default |
| Scheduled Expiry Sweeps | **Not Implemented** | Runs on-demand during reads (`UNKNOWN` in health report) |
| Multi-Instance SSE Fan-Out | **Not Implemented** | Single-instance `missionOutboxBus` (`<=100` concurrent streams) |

---

## 9. Development Status & Key Documentation

Prompts **01–16** are complete. Latest verified status: **`C. Ready for supervised synthetic pilot exercises`** (staging deployment prepared; native Postgres/PostGIS, Docker runtime builds, live backup/restore drills, HTTP `k6` load testing, external providers, third-party pentesting, and formal approvals remain pending before any real-world pilot or clinical use).

### Key Reports & Runbooks
- **Architecture & Security:** [LIFELINE_GRID_PRODUCTION_ARCHITECTURE.md](LIFELINE_GRID_PRODUCTION_ARCHITECTURE.md) · [LIFELINE_GRID_SECURITY_HARDENING_REPORT.md](LIFELINE_GRID_SECURITY_HARDENING_REPORT.md) · [LIFELINE_GRID_DATABASE_PRODUCTION_READINESS.md](LIFELINE_GRID_DATABASE_PRODUCTION_READINESS.md)
- **Operations & Recovery:** [LIFELINE_GRID_DEPLOYMENT_RUNBOOK.md](LIFELINE_GRID_DEPLOYMENT_RUNBOOK.md) · [LIFELINE_GRID_BACKUP_DISASTER_RECOVERY.md](LIFELINE_GRID_BACKUP_DISASTER_RECOVERY.md) · [LIFELINE_GRID_MONITORING_AND_ALERTING.md](LIFELINE_GRID_MONITORING_AND_ALERTING.md)
- **Pilot Simulation & UAT:** [LIFELINE_GRID_PILOT_SCOPE.md](LIFELINE_GRID_PILOT_SCOPE.md) · [LIFELINE_GRID_PILOT_UAT_MATRIX.md](LIFELINE_GRID_PILOT_UAT_MATRIX.md) · [LIFELINE_GRID_PILOT_UAT_REPORT.md](LIFELINE_GRID_PILOT_UAT_REPORT.md) · [LIFELINE_GRID_USER_TRAINING_GUIDES.md](LIFELINE_GRID_USER_TRAINING_GUIDES.md) · [LIFELINE_GRID_PILOT_APPROVAL_FRAMEWORK.md](LIFELINE_GRID_PILOT_APPROVAL_FRAMEWORK.md) · [LIFELINE_GRID_PILOT_DEFECT_REGISTER.md](LIFELINE_GRID_PILOT_DEFECT_REGISTER.md) · [LIFELINE_GRID_PROMPT_16_FINAL_REPORT.md](LIFELINE_GRID_PROMPT_16_FINAL_REPORT.md)
- **Design & Traceability:** [LIFELINE_GRID_FEATURE_TRACEABILITY.md](LIFELINE_GRID_FEATURE_TRACEABILITY.md) · [LIFELINE_GRID_RELEASE_READINESS.md](LIFELINE_GRID_RELEASE_READINESS.md) · [design-system/lifeline-grid/MASTER.md](design-system/lifeline-grid/MASTER.md)

## License

No open-source license has been assigned yet. All rights reserved by the repository owner pending license selection.
