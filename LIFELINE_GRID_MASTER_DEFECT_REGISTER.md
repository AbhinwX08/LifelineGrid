# LIFELINE GRID — Master Consolidated Defect Register (Parts 1 & 2)

**Date:** 2027-01-01  
**Sources Re-Examined:** `LIFELINE_GRID_PART_1_FRONTEND_EXPERT_AUDIT.md`, `LIFELINE_GRID_PART_2_BACKEND_EXPERT_AUDIT.md`, live source code, Chrome/Axe scans, frontend/backend Vitest suites, live PostgreSQL read-only checks, live API security/timing probes.

---

## 1. Confirmed Defects Register (Deduplicated)

| ID | Source & CP | File / Endpoint / Structure | Root Cause | Impact | Severity | Recommended / Applied Fix | Verification Procedure | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `DEF-P1-01` | P1 · CP-54 | `frontend/src/components/crew/FleetScoreComparisonTable.tsx:140` | `#64748b` on `#f7f2ec` = `4.27:1` (< AA `4.5:1`) | Low-vision readability failure on 9 `<th>` cells | **P1** | Changed `text-[#64748b]` → `text-[#475569]` | Chrome + Axe `wcag2aa` on `/relay/fleet` → `0` violations | **FIXED AND VERIFIED** |
| `DEF-P1-07` | P1 · CP-56 | `ProjectFaqChatbot.tsx:131`, `3d-folder.tsx:711`, `SkateDeckRail.tsx:1015` | `aria-label` omitted visible text tokens (WCAG 2.5.3) | Voice-control users could not activate buttons by visible name | **P1** | Updated `aria-label`s to include visible text verbatim; updated 3 E2E regexes | Chrome + Axe `wcag21a` on `/`, `/login`, 404 → `0` violations | **FIXED AND VERIFIED** |
| `DEF-P1-09` | P1 · CP-59 | `frontend/src/components/crew/AmbulanceScoreBreakdownModal.tsx:126` | Scrollable modal region not keyboard focusable | Keyboard users could not scroll score criteria/history | **P1** | Added `role="region"`, `aria-label`, `tabIndex={0}`, `:focus-visible` ring | Chrome + Axe on open modal → `0` violations | **FIXED AND VERIFIED** |
| `DEF-P1-02` | P1 · CP-52 | `RelayFleetSelectionPage.tsx`, `RelayCrewSignupPage.tsx` | Standalone pages outside `PublicLayout` omitted `<main>` | Screen-reader `main` landmark navigation missing | **P2** | Wrapped content in `<main id="main-content">` | Chrome DOM check → `mainCount: 1`, `axe=0` | **FIXED AND VERIFIED** |
| `DEF-P1-10` | P2 · CP-16/58 | `database/migrations/down/0035_down.sql` | Non-standard `.down.sql` filename | Failed `prompt08-completion.test.ts` parity check | **P2** | Renamed `0035_ambulance_score_snapshots.down.sql` → `0035_down.sql` | `prompt08-completion.test.ts` → `3/3` PASS | **FIXED AND VERIFIED** |
| `DEF-P2-01` | P2 · CP-21 | `backend/src/modules/index.ts` | Stale `'planned'` flags for `emergencies` & `sync` | `/api/v1/modules` misrepresented implemented routes | **P2** | Updated both to `'implemented'` (`/offline-sync` path corrected) | `health.test.ts`, `prompt08-completion.test.ts`, build PASS | **FIXED AND VERIFIED** |
| `DEF-P2-02` | P2 · CP-16 | Live PG `lifeline_demo` (`schema_migrations`) | `0035` applied outside migration runner | `schema_migrations` shows `35` rows vs `36` SQL files | **P2** | Run `db:migrate:postgres` in maintenance window (`IF NOT EXISTS` safe) | Re-query `schema_migrations` (`36` rows) | **UNRESOLVED** |
| `DEF-P2-03` | P2 · CP-10/51 | `ambulance-scoring.service.ts` + 13 backend files >1,000 lines | Snapshot writes on GET (`49.30 ms`); oversized modules | Higher write load under polling; slower maintenance | **P2** | Cache/skip identical snapshot writes; split >1,000-line files | Re-measure `/fleet/relay/scores` & `wc -l` | **UNRESOLVED** |
| `DEF-P2-04` | P2 · CP-40/55 | Ops backup config + `POST /api/v1/public-stats/refresh` | No automated backup/restore drill; unauth stats refresh (cooldown-guarded) | Recovery gap before pilot; potential upstream refresh abuse | **P2** | Add `pg_dump` restore script before pilot; review refresh auth | Restore drill in test container | **UNRESOLVED** |
| `DEF-P1-05` | P1 · CP-19 | `frontend/src/pages/NotFoundPage.tsx:9` | Stale `"Phase 1 foundation"` copy | Outdated branding on 404 page | **P3** | Cleaned copy to `"The requested route does not exist in Lifeline Grid."` | Chrome check on 404 → `hasPhase1: false` | **FIXED AND VERIFIED** |
| `DEF-P1-11` | P2 · CP-58 | `backend/tests/workspace-login-matrix.test.ts:69` | Stale hardcoded count `19` vs actual `23` active accounts | False failure in backend login matrix test | **P3** | Updated assertion to `23` | `workspace-login-matrix.test.ts` → `5/5` PASS | **FIXED AND VERIFIED** |
| `DEF-P1-03` | P1 · CP-6 | `frontend/src/components/auth/DemoAccountExplorer.orbit.backup.tsx` | Orphaned tracked backup file (`0` refs) | Minor dead-code clutter | **P3** | Remove after explicit user sign-off | `grep` + build | **UNRESOLVED** |
| `DEF-P1-04` | P1 · CP-7 | `frontend/package.json` | Unused `d3-scale`, duplicate `framer-motion` + `motion`, single-file `gsap` | Extra install & bundle weight | **P3** | Consolidate to one motion lib; remove `d3-scale` | Frontend build + Vitest | **UNRESOLVED** |
| `DEF-P1-06` | P1 · CP-8 | `frontend/src/App.tsx` / `AppRouter.tsx` | Root-only `ErrorBoundary` (no per-panel isolation) | Crash in 3D/map/chat replaces full workspace | **P3** | Wrap heavy panels/routes in localized boundaries | Trigger simulated widget throw | **UNRESOLVED** |
| `DEF-P1-08` | P1 · CP-15/24/49 | `dispatcher-gis-map`, `route-title.ts`, `index.html`, standalone skip links | External CDN fonts & OpenFreeMap `.pbf` 404; default 404 title | Offline font degradation; non-blocking 404 in network log | **P3** | Self-host fonts, local glyph fallback, add `'Page Not Found'` title | Re-check Chrome network & DOM | **UNRESOLVED** |
| `DEF-P3-01` | P2 · CP-4 | `backend/src/modules/patients/patient.routes.ts:48` | Duplicate local `haversineKm` helper | Minor DRY drift | **P3** | Reuse `haversineDistanceMeters` from `travel-estimation.service.ts` | Unit tests + build | **UNRESOLVED** |
| `DEF-P3-02` | P2 · CP-21/58 | E2E specs (`three-stage`, `login-workspace-context`), OpenAPI, 6 gated PG tests | Older E2E assertions expect pre-multi-hospital / same-tab redirects; no OpenAPI | False E2E failures against newer architecture | **P3** | Update stale E2E expectations; run gated tests in isolated CI PG/Redis | Playwright + CI PG/Redis run | **UNRESOLVED** |

---

## 2. Explicit Separation: Confirmed Defects vs Simulated / Out-of-Scope Items

The following items are **NOT defects** in the hackathon prototype—they are honestly disclosed simulations or production-only requirements:
- **Simulated Clinical Vitals & ECG (`vitals-engine.ts`, `vitals-simulator.ts`)** — clearly labelled `NOT CLINICAL` / `DEMO DATA`.
- **Simulated GPS & Haversine Routing Fallback (`routing-provider.ts`)** — clearly labelled `SIMULATED_HAVERSINE_FALLBACK` / `No live GPS`.
- **Deterministic Local AI Orchestrator (`ai-orchestrator.service.ts`)** — `externalModelConfigured: false`, read-only, zero operational writes.
- **Unconfigured External SMS/Push/Email Webhook (`notification-provider.ts`)** — honestly returns `UNAVAILABLE`, uses reliable `IN_APP` channel.
- **No Connection to Live 112/108 CAD, Live Hospital EHR/FHIR, or Real Patient Records** — mandatory safety boundary for prototype evaluation.
- **Intentional Unrouted `StyleGuidePage.tsx`** — locked down by `tests/frontend/family-status-and-cleanup.test.ts:54`.
