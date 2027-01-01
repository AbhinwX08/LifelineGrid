# LIFELINE GRID — Final Consolidated Defect & Risk Register (Parts 1–4)

**Date:** 2027-01-01 · **Open P0:** `0` · **Open P1:** `0` · **Fixed & Verified:** `10`

## Resolved Defects (Verified)
| ID | Source | Component | Severity | Root Cause | Status | Verification Evidence |
| --- | --- | --- | --- | --- | --- | --- |
| `DEF-P1-01` | P1 | `FleetScoreComparisonTable.tsx:140` | P1 | `#64748b` on `#f7f2ec` (`4.27:1`) | **FIXED & VERIFIED** | Axe `0` violations on `/relay/fleet` |
| `DEF-P1-07` | P1 | `ProjectFaqChatbot.tsx`, `3d-folder.tsx`, `SkateDeckRail.tsx` | P1 | WCAG 2.5.3 `label-content-name-mismatch` | **FIXED & VERIFIED** | Axe `wcag21a` = `0` on `/`, `/login`, 404 |
| `DEF-P1-09` | P1 | `AmbulanceScoreBreakdownModal.tsx:126` | P1 | Scroll region lacked keyboard focus | **FIXED & VERIFIED** | Axe `0` on open modal |
| `DEF-P1-02` | P1 | `RelayFleetSelectionPage.tsx`, `RelayCrewSignupPage.tsx` | P2 | Missing `<main>` landmark | **FIXED & VERIFIED** | DOM `mainCount: 1`, `axe=0` |
| `DEF-P1-10` | P2 | `database/migrations/down/0035_down.sql` | P2 | Non-standard `.down.sql` filename | **FIXED & VERIFIED** | `prompt08-completion.test.ts` `3/3` PASS |
| `DEF-P2-01` | P2 | `backend/src/modules/index.ts` | P2 | Stale `'planned'` flags (`emergencies`, `sync`) | **FIXED & VERIFIED** | `health.test.ts` + `prompt08-completion.test.ts` PASS |
| `DEF-P3-INT-01` | P3 | `admin-governance.routes.ts` / `.service.ts` | P2 | `NaN` in SQL `LIMIT` → `500` on `/admin/audit?limit=abc` | **FIXED & VERIFIED** | Live port `4000`: **`400 VALIDATION_ERROR`** |
| `DEF-P3-INT-02` | P3 | `validate.ts`, `mission.routes.ts`, `referral.routes.ts`, `lifecycle-remediation.routes.ts` | P2 | Unvalidated `Number(req.query[...])` → `500` | **FIXED & VERIFIED** | Live port `4000`: `/missions`, `/lifecycle/*` → **`400 VALIDATION_ERROR`** |
| `DEF-P1-05` | P1 | `NotFoundPage.tsx:9` | P3 | Stale `"Phase 1 foundation"` copy | **FIXED & VERIFIED** | Chrome 404 `hasPhase1: false` |
| `DEF-P1-11` | P2 | `workspace-login-matrix.test.ts:69` | P3 | Stale `19` vs `23` active demo accounts | **FIXED & VERIFIED** | `workspace-login-matrix.test.ts` `5/5` PASS |

## Open Defects & Risks (Non-Blocking for Hackathon Prototype)
| ID | Source | Component | Severity | Root Cause | Recommended Fix | Owner |
| --- | --- | --- | --- | --- | --- | --- |
| `DEF-P2-02` | P2 | Live PG `lifeline_demo` (`schema_migrations`) | P2 | `0035` applied outside `db:migrate` (`35` rows vs `36` files) | Run `npm --workspace=backend run db:migrate:postgres` in maintenance window (`IF NOT EXISTS` safe) | Backend / DBA |
| `DEF-P2-03` | P2 | `ambulance-scoring.service.ts` + oversized files (>1,000 lines) | P2 | Snapshot writes on GET (`49.30 ms`); 10 FE + 13 BE files >1,000 lines | Debounce identical snapshot writes; modularize top files | Full-Stack |
| `DEF-P2-04` | P2 | Ops backup/restore + `POST /public-stats/refresh` | P2 | Backups not drill-verified; unauth refresh (6/min + 120s cooldown) | Execute backup/restore drill & review refresh auth before pilot | DevOps / Sec |
| `DEF-P4-01` | P4 | `README.md` | P3 | Outdated counts (`20` vs `36` migrations, `51`/`11`/`8` vs `86`/`38`/`16`, `/style-guide`) | Update README stats & route list | Docs |
| `DEF-P3-INT-03` | P3 | HAVEN `/hospital/:code` vitals poll | P3 | Returns `404 PATIENT_NOT_LINKED` when no patient linked | Skip vitals poll when `patientProfileId` is null | Frontend |
| `DEF-P3-INT-04` | P3 | `three-stage-multitab-launch.spec.ts`, `login-workspace-context.spec.ts` | P3 | Stale pre-multi-hospital / same-tab expectations | Update spec assertions | QA |
| `DEF-P1-03` | P1 | `DemoAccountExplorer.orbit.backup.tsx` | P3 | Tracked orphaned backup (`0` refs) | Delete after explicit approval | Frontend |
| `DEF-P1-04` | P1 | `frontend/package.json` | P3 | Unused `d3-scale`; duplicate `framer-motion` + `motion`; 1-file `gsap` | Consolidate libraries | Frontend |
| `DEF-P1-06` | P1 | `App.tsx` / heavy panels | P3 | Root-only `ErrorBoundary` | Add per-panel boundaries | Frontend |
| `DEF-P1-08` | P1 | `index.html`, `route-title.ts`, MapLibre glyphs | P3 | Google Fonts CDN + external `.pbf` 404 + default 404 title | Self-host fonts + local glyph fallback | Frontend |
| `DEF-P3-01` | P2 | `patient.routes.ts:48` | P3 | Duplicate `haversineKm` helper | Reuse `haversineDistanceMeters` | Backend |
| `DEF-P3-02` | P2 | OpenAPI & 6 gated PG/Redis tests | P3 | No OpenAPI spec; gated suites skipped live | Generate OpenAPI; run gated tests in CI | Backend / QA |
