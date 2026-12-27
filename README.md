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

Public routes: `/` (landing website), `/intake`, `/family-status`, `/public-stats`, `/trust`, `/login`, `/style-guide`.

---

## 4. Architecture & Technology Stack

- **Pattern:** Modular Monolith (single transactional database keeps dispatch, allocation locks, referral acceptance, and audit events ACID-safe).
- **Backend (`backend/`):** Node.js >=22, Express 5, TypeScript, Zod, Pino (`pino-http`), `jose`, `pg`, `@electric-sql/pglite`, `helmet`, `cors`, `express-rate-limit`.
- **Frontend (`frontend/`):** React 19, Vite 6, TypeScript, Tailwind CSS v4, React Router, Lucide Icons, `maplibre-gl` (optional vector tiles), route-level `React.lazy` code splitting.
- **Database (`database/`):** Target **PostgreSQL 16 + PostGIS 3.4** (`pg`). Zero-Docker local development & tests run on embedded WASM PostgreSQL (**`@electric-sql/pglite`**). **`20` SQL migrations** (`0000`–`0019`, `18` active on PGlite) with matching reversible `down/` scripts. *(Note: `lifeline_ci` currently has `0000`–`0016` applied; `0017`–`0019` remain unapplied on `lifeline_ci` pending explicit approval.)*
- **Testing & Quality:** Vitest + Supertest (`51` backend test files, `11` frontend test files), Playwright + `@axe-core/playwright` (`8` E2E/a11y specs).
- **Infrastructure:** Multi-stage hardened non-root `Dockerfile`, `docker-compose.yml` (PostGIS 16-3.4 + optional `fullstack` profile), `infrastructure/nginx/lifeline-grid.conf` (SSE buffering disabled), `.github/workflows/ci.yml` (`verify`, `postgis-migrations`, `redis-integration`, `docker-build`), `scripts/backup-postgres.sh`, `scripts/restore-verify.sh`.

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
npm test                           # Backend Vitest + Supertest suite (51 files)
./node_modules/.bin/vitest run tests/frontend/  # Frontend Vitest suite (11 files / 64 tests)
npm run build                      # Production backend tsc + frontend Vite build
npm audit --omit=dev               # Production dependency audit (0 vulnerabilities)
npx playwright test --reporter=list # 8 Playwright E2E + axe-core WCAG 2.2 AA specs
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
| Multi-Instance SSE Fan-Out | **Optional Redis Pub/Sub** | Redis Pub/Sub active when `REDIS_URL` is configured; local fallback otherwise |
| Scheduled Expiry Sweeps | **On-Demand / Manual** | Runs on-demand during reads/API triggers |

---

## 9. Documentation Hub

All engineering documentation, architecture guides, audit suites, and historical reports live under **[docs/README.md](docs/README.md)**.

### Key Audit & Runbook Links
- **Master Engineering Audit (`docs/audit/`):** [Executive Summary](docs/audit/00-executive-audit-summary.md) · [Remediation Register](docs/audit/10-remediation-register.md) · [Frontend Handoff](docs/audit/11-frontend-ui-ux-handoff.md) · [Final Verdict](docs/audit/12-final-engineering-verdict.md)
- **Architecture & Security:** [Production Architecture](docs/reports/LIFELINE_GRID_PRODUCTION_ARCHITECTURE.md) · [Security Hardening](docs/reports/LIFELINE_GRID_SECURITY_HARDENING_REPORT.md) · [Database Readiness](docs/reports/LIFELINE_GRID_DATABASE_PRODUCTION_READINESS.md)
- **Operations & Recovery:** [Deployment Runbook](docs/reports/LIFELINE_GRID_DEPLOYMENT_RUNBOOK.md) · [Backup & DR](docs/reports/LIFELINE_GRID_BACKUP_DISASTER_RECOVERY.md) · [Monitoring & Alerting](docs/reports/LIFELINE_GRID_MONITORING_AND_ALERTING.md)
- **Pilot & Design:** [Pilot Scope](docs/reports/LIFELINE_GRID_PILOT_SCOPE.md) · [UAT Report](docs/reports/LIFELINE_GRID_PILOT_UAT_REPORT.md) · [Design System](design-system/lifeline-grid/MASTER.md)

## License

No open-source license has been assigned yet. All rights reserved by the repository owner pending license selection.
