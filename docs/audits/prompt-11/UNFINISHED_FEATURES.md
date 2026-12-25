# Prompt 11 — Master Unfinished-Work Register

**Date:** 2026-12-25 (Baseline — updated in `PROMPT_11_FINAL_REPORT.md` after execution)

| # | Feature / Issue | Original Reason | Baseline Status | Local Action? | Planned Action | Final Status |
|---|---|---|---|---|---|---|
| 1 | Authenticated E2E across 6 workspaces | Playwright not installed | `IMPLEMENTED_NOT_VERIFIED` | Yes | Install Playwright + run specs against live local backend/frontend (system Chrome executable fallback if browser download blocked) | *Pending execution* |
| 2 | Responsive screenshots (375, 768, 1280, 1440px) | No automated browser runner | `MISSING` | Yes | Capture screenshots via Playwright script and inspect | *Pending execution* |
| 3 | Automated accessibility audit (axe-core) | No a11y tooling installed | `MISSING` | Yes | Install `@axe-core/playwright` and run automated checks | *Pending execution* |
| 4 | Playwright installation & browser tooling | Never installed in workspace | `MISSING` | Yes | Install `@playwright/test` + configure `playwright.config.ts` | *Pending execution* |
| 5 | Interactive Tricity Operations Map | Placeholder seam only | `MISSING` | Yes | Replace `MapViewportPlaceholder.tsx` with MapLibre GL JS + resilient fallback canvas/SVG coordinate view + accessible list toggle | *Pending execution* |
| 6 | 3D map mode | Deferred for stability | `DEFERRED_WITH_REASON` | Optional | Evaluate WebGL/Three.js risk; keep 2D + list view mandatory and defer heavy GLB city if unstable/bloated | *Pending execution* |
| 7 | Tricity Emergency Command Centre | Panels existed separately | `PARTIALLY_IMPLEMENTED` | Yes | Build unified backend read-model API + `TricityCommandCentre.tsx` inside Dispatcher workspace | *Pending execution* |
| 8 | Stale header copy (`Phase 03 Auth & RBAC`) & `Prompt 03 Shell` badges | Left from Prompt 03 | `PARTIALLY_IMPLEMENTED` | Yes | Update `AppHeader.tsx` to `Emergency Coordination Platform` and refresh `LandingPage.tsx` portal labels | *Pending execution* |
| 9 | PostGIS migrations `0000` & `0005` | PGlite lacks PostGIS; no Docker/Postgres | `BLOCKED_BY_ENVIRONMENT` | No (runtime) | Provide ready `docker-compose.yml` (Postgres 16 + PostGIS 3.4) + document exact blocker honestly | `BLOCKED_BY_ENVIRONMENT` |
| 10 | Docker & Docker Compose configs | Missing in repo | `MISSING` | Config yes / runtime no | Create `Dockerfile`, `docker-compose.yml`, and `docs/deployment/DEPLOYMENT_GUIDE.md` | *Pending execution* |
| 11 | GitHub Actions CI pipeline | Missing in repo | `MISSING` | Yes (authoring) | Create `.github/workflows/ci.yml` covering typecheck, DB reset, tests, build, optional E2E/Docker | *Pending execution* |
| 12 | External SMS/email/push providers | No credentials/webhooks | `BLOCKED_EXTERNALLY` | No | Preserve truthful `UNAVAILABLE` status; `IN_APP` active | `BLOCKED_EXTERNALLY` |
| 13 | Live road routing & traffic | No routing API key | `BLOCKED_EXTERNALLY` | No | Preserve `SIMULATED_HAVERSINE_FALLBACK` & `SIMULATED ETA` labels | `BLOCKED_EXTERNALLY` |
| 14 | External map tile provider | No paid tile API key | `BLOCKED_EXTERNALLY` | Partial | Configure optional MapLibre style URL via env + truthful offline/synthetic fallback vector view | *Pending execution* |
| 15 | Multi-instance SSE event fan-out | Single-instance monolith today | `DEFERRED_WITH_REASON` | No | Document Postgres `LISTEN/NOTIFY` / Redis Pub/Sub path | `DEFERRED_WITH_REASON` |
| 16 | External HTTP load testing | Not yet run | `MISSING` | No | Keep documented in pre-production checklist | `DEFERRED_WITH_REASON` |
| 17 | Production PostgreSQL perf testing | No Postgres daemon locally | `BLOCKED_BY_ENVIRONMENT` | No | Document distinction vs PGlite timings | `BLOCKED_BY_ENVIRONMENT` |
| 18 | External penetration testing | Not yet run | `DEFERRED_WITH_REASON` | No | Document for pre-pilot security sign-off | `DEFERRED_WITH_REASON` |
| 19 | Production secret management | Dev defaults used locally | `DEFERRED_WITH_REASON` | Doc yes | Document mandatory env/vault secret injection in deployment guide | *Pending execution* |
