# 01 — Project Baseline

**Audit Type:** Read-Only Deep Forensic Project Audit  
**Repository Path:** `/Users/abhinavupadhyay/Documents/LIFELINE_GRID`  
**Evidence Status Legend:** `VERIFIED` (inspected/executed directly in this session), `REPORTED` (claimed in prior docs/reports, not re-executed here), `INFERRED` (derived from code structure), `UNKNOWN` (cannot be determined from workspace), `NOT TESTED` (requires unavailable tooling/environment).

---

## 1. Git & Working-Tree Baseline (`VERIFIED`)

| Field | Value |
|---|---|
| Branch | `main` |
| HEAD Commit | `0ef53ba1a74c6225cd59e462f6d18eab66143f82` |
| Remote `origin` | `https://github.com/AbhinwX08/LifelineGrid.git` (fetch & push) |
| Tracked modified files | `11` (`backend/src/modules/index.ts`, `backend/src/modules/missions/mission.routes.ts`, `backend/src/routes/v1.ts`, `frontend/index.html`, `frontend/src/components/public/PublicFooter.tsx`, `frontend/src/components/public/PublicHeader.tsx`, `frontend/src/layouts/PublicLayout.tsx`, `frontend/src/pages/LandingPage.tsx`, `frontend/src/routes/AppRouter.tsx`, `tests/e2e/lifeline-grid.spec.ts`, `tests/e2e/pilot-uat.spec.ts`) |
| Untracked files/directories | `51` (all 6 redesigned workspace pages/styles/services/components, new backend routers for `patients`, `hospitals`, `clinicians`, `fleet`, `coordination`, `admin-ecosystem`, 6 new backend tests, `frontend/public/`, dashboard reports, `docs/audit/`) |
| Total dirty entries | **`62`** (prior to creating `docs/audit/deep-forensic-audit/`) |
| Risk | Commit `0ef53ba` on GitHub does **not** yet reflect any of the 7 redesigned interfaces or new backend modules. Working tree is uncommitted per audit read-only constraint. |

---

## 2. Runtime & Host Tooling (`VERIFIED`)

| Tool | Status | Version / Note |
|---|---|---|
| `node` | `VERIFIED` | `v24.21.0` |
| `npm` | `VERIFIED` | `11.19.0` |
| `docker` | `MISSING` | Container builds and Compose runtime `NOT TESTED` locally |
| `psql` / `postgres` | `MISSING` | Native PostgreSQL 16 runtime `NOT TESTED` locally |
| `pg_dump` / `pg_restore` | `MISSING` | Backup/restore scripts `NOT TESTED` against live PostgreSQL |
| `redis-server` | `MISSING` | Multi-instance rate-limit/SSE pub-sub unavailable |
| `nginx` | `MISSING` | `infrastructure/nginx/lifeline-grid.conf` syntax `NOT TESTED` locally |
| `k6` | `MISSING` | Load/stress testing `NOT TESTED` |

---

## 3. Codebase & Inventory Counts (`VERIFIED`)

| Metric | Count | Verification Basis |
|---|---|---|
| Backend source files (`backend/src`) | **`73`** | `find backend/src -type f` |
| Frontend source files (`frontend/src`) | **`124`** | `find frontend/src -type f` |
| SQL up-migrations (`database/migrations/*.sql`) | **`14`** | `0000`–`0013` |
| SQL down-migrations (`database/migrations/down/*.sql`) | **`12`** | **Missing `0000_down.sql` and `0005_down.sql`** |
| `CREATE TABLE` definitions in migrations | **`114`** | Plus `schema_migrations` (`115` base tables at runtime) |
| Backend route registrations (approx.) | **`148`** | `grep` across `backend/src/modules/` + `backend/src/routes/` (excluding non-route `.get`/`.post` calls) |
| Backend test files (`backend/tests/*.test.ts`) | **`22`** | `88/88` tests passing (`REPORTED` from latest pre-audit run in same session) |
| Frontend unit test files (`*.test.*` / `*.spec.*`) | **`0`** | No Vitest/RTL suite configured in `frontend/` |
| E2E Playwright specs (`tests/e2e/*.spec.ts`) | **`2`** | `7/7` tests passing (`REPORTED` from latest pre-audit run in same session) |
| `TODO` / `FIXME` / `@ts-ignore` / `@ts-nocheck` | **`0`** | `grep` over `backend/src` and `frontend/src` |
| `: any` annotations in `src/` | **`0`** | `grep` over `backend/src` and `frontend/src` |
| `console.log(` calls in `src/` | **`4`** | All inside CLI tool `backend/src/db/cli.ts` (lines 25, 29, 34, 39) |

---

## 4. Technology Stack (`VERIFIED`)

- **Architecture:** Modular monolith (no premature microservices).
- **Backend:** Node.js 24, Express 5, TypeScript, Zod validation, `express-rate-limit` (in-memory), HttpOnly cookie auth + CSRF token, `EventEmitter` SSE (`missionOutboxBus`).
- **Database:** PostgreSQL 16 + PostGIS 3.4 target (`database/migrations/0000`–`0013`); local development/test runs on PGlite WASM (`DATABASE_ENGINE=pglite`).
- **Frontend:** React 19, Vite 6, TypeScript, Tailwind CSS v4, React Router, Lucide icons.
- **Root Documentation Reports:** `21` Markdown files at repo root plus `docs/` hierarchy (architecture, database, audits, dashboards, design, deployment).

---

## 5. Live Runtime Endpoints During Audit (`VERIFIED`)

- Backend daemon listening at `http://127.0.0.1:4000/api/v1`.
- Frontend Vite preview listening at `http://localhost:4173/`.
- Live check `GET http://127.0.0.1:4000/api/v1/public/stats` returned HTTP `200` with:
  - `dataOrigin`: `SYNTHETIC_DEMO_ENVIRONMENT`
  - `deploymentScope`: `TRICITY_REGIONAL_DEMO`
  - `counts`: `organizations: 24`, `hospitals: 15`, `ambulances: 36`, `missions: 110`, `referrals: 92`.

---

## 6. Reference Source Documents (`REPORTED` / `UNKNOWN`)

- Primary architectural authority referenced across project docs: `LifelineGrid_Aftermodel.pdf` (located in uploaded conversation artifacts outside the repo root). Supporting PDFs: `Lifeline_Grid_-_Website_Features_&_Pitch_Guide.pdf`, `LIFELINE_GRID_FUTURE_SCOPE_AND_PRODUCT_ROADMAP.pdf`, `Untitled_document.pdf`.
- All findings in this audit are grounded strictly in the live codebase, migrations, live API response, and observed file structure—no invented requirements are attributed to PDFs.
