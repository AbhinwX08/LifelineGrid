# AUDIT EVIDENCE INDEX — Complete Fresh Project Audit

**Date:** 2026-12-26  
**Repository:** `/Users/abhinavupadhyay/Documents/LIFELINE_GRID`  
**Git HEAD:** `main` @ `936d0a669e63f5b84e5cf35ed72b439a5be96611` (`61` uncommitted entries: `40` modified, `21` untracked)

---

## 1. Commands Executed & Verified Outputs (Zero Secrets Exposed)

| Audit Area | Command / Method | Key Observed Output |
|---|---|---|
| **Git Baseline** | `git branch --show-current && git rev-parse HEAD && git status --short \| wc -l` | `main`, `936d0a669e63f5b84e5cf35ed72b439a5be96611`, `61` (`40` M, `21` ??) |
| **Migrations Parity** | `ls -1 database/migrations/*.sql \| wc -l` & `down/*.sql` | `15` up-migrations / `15` down-migrations |
| **Default DB Status** | `npm run db:status` | **`PGlite failed to initialize properly`** (`infrastructure/pglite-data/` untouched → `FA-001`) |
| **Live DB Health** | `GET http://localhost:4000/api/v1/health/ready` | `status: "degraded"` (no PostGIS), `database: connected (3ms)`, `rateLimiting.store: "redis"`, `eventDistribution.mode: "redis_connected"` |
| **Disposable Migrate+Seed** | `PGLITE_DATA_DIR=/tmp/lg-audit-mig DEMO_CLOCK_MODE=now db:migrate && db:seed` | Exit `0`, `13` applied, `2` skipped (`0000`, `0005`), idempotent |
| **DB Row Counts & Integrity** | PGlite read-only query on `/tmp/lg-live-matrix` | `115` public tables, `1` tenant, `24` orgs, `15` hospitals, `36` ambulances, `21` users, `110` missions, `92` referrals (`1` `HANDOVER_ACKNOWLEDGED`), `51` passports, `0` orphan referrals |
| **Route Inventory** | AST/regex over `backend/src/modules/*/*.routes.ts` | `144` implemented route handlers + `/modules` + `6` protected `501` stubs |
| **Static Security Hygiene** | Node recursive scan of `backend/src` & `frontend/src` | `0` `dangerouslySetInnerHTML`, `0` `localStorage`/`sessionStorage`, `0` `: any`, `0` `TODO`/`FIXME`, `0` `@ts-ignore` |
| **Asset & Bundle Sizes** | `ls -lh frontend/public/assets/*/*` & `frontend/dist/assets/*.js` | JPEGs: `690K` + `617K` + `480K` + `418K` (`2.2 MB`); JS `index-*.js`: `102K` |
| **Dependency Audit** | `npm audit --omit=dev --json` & `npm audit --json` | Prod: `0` vulns; All incl. dev: `3` (`1 moderate`, `2 critical` in `vitest@3.2.7`) |
| **Typecheck & Build** | `npm run typecheck && npm run build` | Exit `0`, `2211` modules built in `2.21s`, zero Vite chunk warnings |
| **Frontend Unit Tests** | `./node_modules/.bin/vitest run tests/frontend/` | **`4/4` files, `41/41` tests PASS** (`366ms`) |
| **Backend Tests** | Prior unchanged-code run (`lg-wm2-$$`, real Redis) | **`30/30` files, `135/135` tests PASS** |
| **Playwright E2E** | Prior unchanged-code run on `http://localhost:4000` + `127.0.0.1:4000` | **`24/24` PASS** + **`1/1` loopback PASS** (`0` critical `axe-core`, `0` overflow across 6 viewports) |
| **Workflows 1–9 + Stubs Probe** | Node `supertest` on `memory://` PGlite | `WF-1/3/4/5/7/9` PASS; `WF-2` (`0/9` under default `SIM_CLOCK`), `WF-6` (`INSUFFICIENT_HISTORY`), `WF-8` (SSE `403`); all 6 stubs `501`; bad UUID `500` |
| **Live Chrome `UI_AUDIT`** | Playwright computed style probe (`1280×800`) | `htmlFs=16.5`, `bodyFs=16.5`, `clippedRight=0` on all 7; `<12px` els: Public `61`, Patient `25`, Dispatcher `109`, Ambulance `63`, Hospital `52`, Clinician `68`, Admin `64`; dashboard `h1`: `18.56–21px` |
| **Offline & `404` Probe** | Headless Chrome `setOffline(true)` + `/nonexistent-route-audit` | `FALLBACK_CREW_OFFLINE_VISIBLE: true`; `FALLBACK_404_HEADING: Page not found` |

---

## 2. Files Inspected Directly

- **Prior Audits:** `docs/audit/complete-master-audit/MASTER_AUDIT_REPORT.md`, `LIFELINE_GRID_ROOT_CAUSE_REGISTER.md`, `docs/audit/PROMPT_08_REMAINING_PROMPTS_1_TO_7_COMPLETION_REPORT.md`, `docs/audit/WORKSPACE_LOGIN_ROOT_CAUSE_AND_FIX_REPORT.md`, `docs/audit/WORKSPACE_LOGIN_AND_READABILITY_COMPLETION_REPORT.md`
- **Config & Env:** `package.json`, `backend/package.json`, `frontend/package.json`, `.env.example`, `backend/.env` (keys only), `frontend/index.html`, `playwright.config.ts`
- **Backend:** `backend/src/routes/v1.ts`, `backend/src/modules/index.ts`, `backend/src/modules/health/health.service.ts`, `backend/src/modules/auth/auth.routes.ts`, `backend/src/modules/missions/mission.routes.ts`, `backend/src/modules/referrals/referral.routes.ts`, `backend/src/modules/clinicians/clinician.routes.ts`, `backend/src/db/demo-accounts.ts`
- **Frontend:** All 7 primary pages (`LandingPage`, `PatientDashboardPage`, `DispatcherDashboardPage`, `AmbulanceDashboardPage`, `HospitalDashboardPage`, `ClinicianDashboardPage`, `AdminDashboardPage`), `EmergencyIntakePage`, `FamilyStatusPage`, `LoginPage`, `WorkspaceSelectorPage`, `PublicHeader`, `PublicFooter`, `PatientHealthOverviewCard`, `PatientNearbyHospitalsCard`, `PatientSubViews`, `DispatcherDarkMapPanel`, `DispatcherRecommendationCard`, `CrewBodyAndVitalsPanel`, `CrewBottomRow`, `HospitalCampusVisual`, `ClinicianVitalsAndAiColumn`, `ClinicianLowerPanels`, `AdminNetworkOverview`, `AdminEcosystemViews`

---

## 3. Cleanliness & Non-Modification Confirmation

- Zero application source files, styles, schemas, migrations, seeds, dependencies, or prior audit reports were altered during this audit.
- `infrastructure/pglite-data/` remains untouched on disk.
- All disposable test directories (`/tmp/lg-audit-mig`) were deleted cleanly; the integrated demo server continues running on `http://localhost:4000` (`task-3959`, `/tmp/lg-live-matrix`).
