# LIFELINE GRID — PILOT UAT REPORT

**Phase:** Prompt 16  
**Date:** 2026-12-25  
**Pilot Verdict:** **`C. Ready for supervised synthetic pilot exercises`**

---

## 1. Test Environment

- **Frontend:** Built production bundle (`vite build`) served via `vite preview` at `http://localhost:4173` (main chunk `333.70 kB` / `101.45 kB` gzip).
- **Backend:** Compiled modular monolith (`node dist/server.js`) at `http://127.0.0.1:4000/api/v1` with `DATABASE_ENGINE=pglite` on freshly reset Tricity synthetic dataset (`npm run db:reset:tricity`, `DEMO_CLOCK_MODE=now`, `12` active migrations, `36` ambulances, `15` hospitals, `6` districts, `95` active missions).
- **Browser Runner:** System Google Chrome (`headless`) via Playwright + `@axe-core/playwright`.
- **Test Accounts (100% synthetic, password `LifelineDemo!2026`):** `patient.kiran`, `dispatch.maya`, `crew.c3`, `ed.northgate`, `clinician.sanjay`, `admin` (`@demo.lifeline.test`).

## 2. Summary Results

| Suite | Executed | Passed | Failed | Blocked | Notes |
|---|---|---|---|---|---|
| Playwright E2E + `axe-core` + 6 Viewports | 7 | **7** | 0 | 0 | `38.5s` final run after fixing `DEF-P16-01`, `02`, `03`, `05` |
| Live Multi-User API & Security Simulation | 14 checks | **14** | 0 | 0 | Intake, idempotency, token, RBAC `403`, CSRF `403`, event write `201`, service health |
| Live Concurrent Read Baseline (30 reqs) | 1 | **1** | 0 | 0 | `0` failures · wall `248ms` · `p50: 95ms` · `p95: 233ms` · `p99: 246ms` |
| Native Postgres / PostGIS & External Providers | 2 areas | 0 | 0 | **2** | Environment / credential blocked locally |

### Measured Authenticated Workspace Load Times (Sign-in → Ready DOM)
`patient`: `1249ms` · `dispatcher`: `1122ms` · `ambulance`: `1084ms` · `hospital`: `1091ms` · `clinician`: `1074ms` · `admin`: `1111ms`

### Visual Inspection Completed (Screenshots Opened & Reviewed)
- `test-results/prompt-16-pilot-screenshots/dispatcher-1280.png` — Command Centre, KPIs, bar charts, dark rail & coral-rose `Sign Out` button crisp & legible.
- `test-results/prompt-16-pilot-screenshots/admin-375.png` — Clean mobile tabs & KPI stack, zero horizontal overflow.
- `test-results/prompt-16-pilot-screenshots/ambulance-375.png` — Deep-teal `#077D73` `Acknowledge Mission`, `POLLING FALLBACK`, `ETA unavailable`, `UNCONFIRMED` capacity, `SHIFT CHECK · TRUSTNET`.

## 3. Defects Found & Resolved During Pilot Testing

- **`DEF-P16-01` (Fixed):** `/dispatcher` overflowed horizontally at `1024px` (`1151px`). Fixed via `min-w-0` on flex content column in [WorkspaceShellPage.tsx](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/frontend/src/pages/WorkspaceShellPage.tsx).
- **`DEF-P16-02` (Fixed):** WCAG AA `color-contrast` violations (`Sign Out` `3.25:1`, teal white-text buttons `2.93:1`). Fixed across 8 UI files using `#f89aa2` on dark rail and `--brand-deep-teal` (`#077D73`, `5.01:1`).
- **`DEF-P16-03` (Fixed):** WCAG `nested-interactive` on `<svg role="img">` in [TricityOperationsMap.tsx](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/frontend/src/components/map/TricityOperationsMap.tsx). Changed to `role="group"`.
- **`DEF-P16-05` (Fixed):** `/admin` overflowed to `485px` on `375px` due to `whitespace-nowrap` on `StatusBadge` (`scope: PLATFORM_GOVERNANCE_NO_PATIENT_PII`). Fixed in [StatusBadge.tsx](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/frontend/src/components/ui/StatusBadge.tsx).
- **Open Low/Config Notes:** `DEF-P16-04` (tune NAT-shared `RATE_LIMIT_MAX_REQUESTS` for staging/pilot) and `DEF-P16-06` (P3 mobile header user-name left-alignment on `375px`).

## 4. Remaining External Blockers

- Native PostgreSQL 16 + PostGIS 3.4 validation (`0000`, `0005`), Docker builds, backup/restore drills, live HTTP `k6` load tests, external SMS/email/push credentials, live road routing API, and independent penetration test.
