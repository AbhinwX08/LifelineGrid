# Prompt 11 — Implementation Plan

**Date:** 2026-12-25

## Execution Sequence
1. **Phase 3 — Quick Rectifications:**
   - Update `frontend/src/components/layout/AppHeader.tsx:21` from `Phase 03 Auth & RBAC` to `Emergency Coordination Platform`.
   - Update `frontend/src/pages/LandingPage.tsx` portal badges from stale `Prompt 03 Shell` to truthful module status labels.
   - Add `guardSeverity: 'NONE' | 'ADVISORY' | 'WARNING' | 'CRITICAL_GAP'` mapping to `DistrictCoverageSummary` in `backend/src/modules/allocation/coverage-guard.service.ts` without breaking existing fields.
2. **Phase 4 — Tooling Installation & CI:**
   - Install `maplibre-gl` in `frontend/`.
   - Install `@playwright/test` and `@axe-core/playwright` at root devDependencies.
   - Create `playwright.config.ts` targeting system Google Chrome (`executablePath` fallback), reusable auth fixtures, E2E specs across all 6 workspaces, responsive screenshots (`375`, `768`, `1280`, `1440`), and axe-core checks.
   - Create `.github/workflows/ci.yml` for full verification pipeline.
3. **Phase 7 — Tricity Emergency Command Centre:**
   - Add backend `backend/src/modules/command-centre/` (`command-centre.service.ts`, `command-centre.routes.ts`) mounted at `/api/v1/command-centre` (`requireAuth`, `requireRoles('DISPATCHER', 'ADMIN')`, tenant/jurisdiction scoped, zero PII leakage).
   - Endpoints: `GET /overview` (all 12 real DB KPIs + 6 district coverage rows with `NONE`/`ADVISORY`/`WARNING`/`CRITICAL_GAP`), `GET /map` (ambulances, hospitals, missions, zones with explicit `SIMULATED_LOCATION` / `SIMULATED_HAVERSINE_FALLBACK` provenance).
   - Build `frontend/src/services/command-centre.service.ts` and `frontend/src/components/command-centre/TricityCommandCentre.tsx` wired inside `/dispatcher` (`WorkspaceShellPage.tsx`) with drill-down links/tabs into missions, TRUSTNET, hospitals, coverage zones, and family requests.
4. **Phase 8 — Interactive Tricity Operations Map:**
   - Replace `MapViewportPlaceholder.tsx` with `frontend/src/components/map/TricityOperationsMap.tsx` (lazy-loadable MapLibre GL JS 2D map covering Chandigarh/Panchkula/Mohali + graceful style/offline fallback grid overlay when tile server is unavailable + full filters + clustering summary + marker detail drawer + accessible List View toggle).
   - Update `LandingPage.tsx` to embed a public-safe architecture/map preview (`publicPreview` mode — zero sensitive/private mission/crew data exposed!) while `/dispatcher` embeds the full DB-backed live interactive map.
   - Defer heavy Three.js 3D building/GLB city scene with explicit technical rationale (keeps bundle fast, avoids WebGL instability & invented building-level accuracy).
5. **Phase 11 — Deployment & PostGIS Readiness:**
   - Add `Dockerfile` (multi-stage backend + frontend), `docker-compose.yml` (PostgreSQL 16 + PostGIS 3.4 with healthcheck & volume), `.dockerignore`, and `docs/deployment/DEPLOYMENT_GUIDE.md`.
6. **Phase 9, 10, 13, 14 — Verification & Final Report:**
   - Add backend integration tests `backend/tests/command-centre.test.ts` covering RBAC, tenant isolation, PII minimization, KPI math, coverage states, and provenance labels.
   - Run `db:reset:tricity`, `db:reset`, `typecheck`, `npm test`, `npm run build`, `npm audit --omit=dev`.
   - Run Playwright authenticated E2E + responsive screenshots (`375/768/1280/1440`) + axe-core checks against live backend (Tricity seed) + frontend!
   - Write `docs/audits/PROMPT_11_FINAL_REPORT.md` with honest verified results and STOP before Prompt 12.
