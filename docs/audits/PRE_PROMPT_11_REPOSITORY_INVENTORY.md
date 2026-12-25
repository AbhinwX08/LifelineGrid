# Pre-Prompt 11 — Repository Inventory

**Date:** 2026-12-25
**Workspace:** `/Users/abhinavupadhyay/Documents/LIFELINE_GRID`
**Phase:** Pre-Prompt 11 Readiness Audit (Prompts 01–10 completed; Prompt 11 **not started**)

## 1. Root Directory Structure

- `backend/` — Express 5 + TypeScript modular monolith API, migrations runner, seed scripts, and Vitest test suite.
- `frontend/` — React 19 + TypeScript + Vite 6 + Tailwind CSS v4 single-page application.
- `database/` — Ordered SQL migrations (`0000`–`0013`) and reversible rollback scripts (`database/migrations/down/`).
- `design-system/` — Design tokens and shared UI specifications.
- `docs/` — Architecture specs, API docs, audit logs, and Prompt 06–10 reports.
- `infrastructure/` — Local embedded PGlite storage (`infrastructure/pglite-data/`).
- `scripts/` — Environment validation (`scripts/check-env.mjs`).
- `tests/` — Workspace-level test directory placeholder.
- `.env.example`, `package.json`, `package-lock.json`, `tsconfig.base.json`, `README.md`.

## 2. Technology Stack & Exact Runtime Versions

| Layer | Technology | Version / Mode |
|---|---|---|
| Runtime | Node.js / npm | `v24.21.0` / `11.19.0` (workspaces) |
| Language | TypeScript (strict) | `^5.8.3` |
| Backend HTTP | Express | `^5.1.0` |
| Validation | Zod | `^4.0.0` |
| Security Middleware | `helmet`, `cors`, `express-rate-limit`, `cookie-parser` | `^8.1.0`, `^2.8.5`, `^8.0.0`, `^1.4.7` |
| Auth / Crypto | `jose` (HS256 JWT in `HttpOnly` cookie + CSRF) + `crypto.scrypt` | `^6.3.1` |
| Logging | `pino` / `pino-http` | `^9.7.0` / `^10.5.0` |
| Database Drivers | `pg` (PostgreSQL 16 + PostGIS 3.4 ready) & `@electric-sql/pglite` (embedded WASM PostgreSQL) | `^8.16.0` / `^0.6.4` |
| Frontend UI | React / React DOM / React Router DOM | `^19.1.0` / `^19.1.0` / `^7.6.0` |
| Frontend Build / CSS | Vite / Tailwind CSS / `@tailwindcss/vite` | `^6.3.5` / `^4.1.0` / `^4.1.0` |
| Icons | `lucide-react` | `^0.511.0` |
| Test Framework | Vitest + Supertest | `^3.2.0` / `^7.1.0` |

## 3. Architecture Summary

- **API Architecture:** Modular monolith mounted under `/api/v1` (`backend/src/routes/v1.ts`):
  - `/health`, `/modules`, `/auth`, `/organizations`, `/workspaces`, `/users`, `/admin` (auth + governance), `/missions`, `/missions/:missionId/recommendations`, `/missions/:missionId/hospitals`, `/missions/:missionId/referrals`, `/missions/:missionId/referral-timeline`, `/public`, `/public/family`, `/family-referrals`, `/trustnet`, `/coverage`, `/hospitals`, `/referrals`.
- **Backend Modules Implemented:**
  - `admin/` — Overview KPIs, org verification, TRUSTNET oversight, audit search/export, factual analytics, service health, incidents.
  - `allocation/` — Mission requirements, travel estimation (`SIMULATED_HAVERSINE_FALLBACK`), eligibility engine, District Coverage Guard, ranking, routing provider boundary.
  - `auth/` — Registration/invitations, `scrypt` password hashing, `HttpOnly` JWT cookies, CSRF double-submit, server-side RBAC/tenant/org/jurisdiction scoping.
  - `family/` — Family status access & second-referral requests with clinician verification hooks.
  - `health/` — Liveness/readiness checks.
  - `missions/` — Care Mission orchestrator, canonical state machine, transition engine, idempotency, outbox/SSE streaming, 3-step auditable handover.
  - `notifications/` — Provider-neutral adapter (`IN_APP` active; external SMS/email/push `NONE_CONFIGURED` → `UNAVAILABLE`).
  - `referrals/` — Hospital capability matching, closed-loop referrals, SHA-256 hashed referral tokens, clarification/decline/re-referral lifecycle.
  - `trustnet/` — Five canonical truth states (`VERIFIED_CURRENT`, `REPORTED`, `STALE`, `UNKNOWN`, `SUSPENDED`), Evidence Passports, one-tap shift check-in, ownership enforcement.
- **Frontend Architecture (`frontend/src/`):**
  - Public routes: `/`, `/intake` (`EmergencyIntakePage`), `/family-status` (`FamilyStatusPage`), `/login`, `/access-denied`, `/unauthorized`, `/pending-approval`, `/suspended`, `/select-workspace`.
  - Six server-authorized workspaces: `/patient/*`, `/dispatcher/*`, `/ambulance/*`, `/hospital/*`, `/clinician/*`, `/admin/*` via `ProtectedRoute` + `WorkspaceShellPage`.
  - Domain components: `AdminGovernancePanel`, `RecommendationPanel`, `DispatcherFamilyRequestsPanel`, `MissionOperationsPanel`, `DispatcherReferralPanel`, `HospitalIncomingReferralsPanel`, `ReferralStatusBadge`, `OneTapShiftCheckInCard`, `TrustnetPassportPanel`, `TrustnetStatusBadge`, `MapViewportPlaceholder`.
  - Realtime hook: `useMissionSse` (SSE with `LIVE CONNECTION`, `RECONNECTING`, `POLLING FALLBACK` states).
- **Database Layout:** 14 migration files (`0000`–`0013`), **12 active on PGlite** (`0000_init_extensions.sql` and `0005_postgis_spatial.sql` skipped because PostGIS is unavailable in embedded PGlite). **114 unique `CREATE TABLE` definitions** across active migrations. **12 matching rollback scripts** in `database/migrations/down/`.
- **Test Suite:** 13 Vitest files (`allocation`, `auth`, `database`, `dataset-integrity`, `health`, `lifecycle`, `missions`, `prompt-06a`, `prompt09`, `prompt10`, `referrals`, `security`, `trustnet`) containing **58 tests**.

## 4. Environment & Tooling Availability

| Tool | Status | Notes |
|---|---|---|
| Node.js / npm | INSTALLED | `v24.21.0` / `11.19.0` |
| Google Chrome | INSTALLED | `159.0.8154.113` at `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome` |
| `docker` | NOT FOUND | Cannot launch local Postgres/PostGIS containers |
| `psql` / `postgres` | NOT FOUND | Using `@electric-sql/pglite` embedded WASM PostgreSQL |
| `brew` / `pnpm` | NOT FOUND | Using npm workspaces |
| `playwright` | NOT FOUND | Not installed in `package.json`; headless Chrome CLI was used for smoke DOM rendering |

## 5. External Integrations Status

- **SMS / Email / Push Notifications:** `NONE_CONFIGURED` (`UNAVAILABLE`); `IN_APP` is active.
- **Live Road-Network Routing & Traffic:** `unconfigured` (`SIMULATED_HAVERSINE_FALLBACK`, labelled `SIMULATED ETA`).
- **Map Tile Provider / 3D City Assets:** `MAP_PROVIDER_MODE=unconfigured` (`MapViewportPlaceholder` present; MapLibre GL / Three.js 3D scene not yet implemented).
- **Telemetry / GPS:** `TELEMETRY_MODE=simulation`.

## 6. Authoritative Reference Documents

- `LifelineGrid_Aftermodel.pdf`, `Lifeline_Grid_-_Website_Features_&_Pitch_Guide.pdf`, `LIFELINE_GRID_FUTURE_SCOPE_AND_PRODUCT_ROADMAP.pdf`, and `Untitled_document.pdf` are **not located in the workspace root**; they are stored as conversation upload artifacts under `.gemini/antigravity/brain/<conversation-id>/.user_uploaded/`.
- Project documentation under `docs/` (45+ files covering Prompts 01–10) is present inside the workspace.

## 7. Deployment Configuration

- `.env.example` covers runtime, server, Postgres/PGlite engine selection, JWT/cookie auth, routing/map/traffic provider flags, and Vite frontend variables.
- No Dockerfiles, CI/CD pipelines, or cloud IaC manifests exist yet in the repository root.
