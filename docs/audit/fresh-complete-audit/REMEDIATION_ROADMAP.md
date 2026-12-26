# REMEDIATION ROADMAP — Next Proposed Prompts

**Date:** 2026-12-26  
**Note:** Ordered by dependency and demo priority. **No prompt below has been started.** Review and authorize any prompt individually before execution.

---

## Grouping Overview

- **A. Essential Demo Blockers & High-Priority Bugs:** Prompt F1 (`FA-001`, `FA-005`), Prompt F2 (`FA-002`, `FA-003`)
- **B. Important Demo Richness & Functionality:** Prompt F3 (`FA-006`, `FA-009`)
- **C. UI/UX, Typography & Media Polish:** Prompt F4 (`FA-004`, `FA-008`, `FA-013`), Prompt F5 (`FA-007`)
- **D. Quality, Console Hygiene & Testing:** Prompt F6 (`FA-012`, `FA-010`, `FA-015`, `FA-014`)
- **E. Release Checkpoint:** Prompt F7 (`FA-011`)
- **F. Optional Future Production Integrations (Not Needed for Demo):** Prompt F8 (`FA-016`, `FA-017`, `FA-018`)

---

### Prompt F1 — Local Demo DB Recovery & Default Seed Clock Fix (`A — Essential Demo Blocker`)
- **Findings Covered:** `FA-001` (P1), `FA-005` (P2)
- **Objective:** Ensure a fresh start using default `PGLITE_DATA_DIR` and `npm run db:seed` works out of the box with fresh TRUSTNET passports and eligible ambulance candidates.
- **Files Involved:** `infrastructure/pglite-data/` (with user backup approval), `backend/src/db/cli.ts`, `backend/src/db/seed-ids.ts`, `scripts/check-env.mjs`, `.env.example`, `README.md`.
- **Dependencies:** User authorization to recreate/replace corrupted `infrastructure/pglite-data/` after backup.
- **Required Tests:** `npm run db:status`, `npm run db:reset`, and live `POST /missions/:id/recommendations/evaluate` returning `>= 1` eligible unit.
- **Acceptance Criteria:** Default `npm run db:status` succeeds; fresh mission evaluation finds eligible ambulances without manual env overrides.
- **Risks:** Overwriting custom local DB records (mitigate by backing up first). **Demo Necessary:** Yes.

### Prompt F2 — Clinician SSE Stream Authorization Alignment & UUID Param Validation (`A — Essential Demo Bug`)
- **Findings Covered:** `FA-002` (P1), `FA-003` (P2)
- **Objective:** Fix `403 FORBIDDEN` on Clinician `/missions/:id/stream` (keeping strict tenant & referral scoping) and return `400 VALIDATION_ERROR` instead of `500` on invalid UUID route params.
- **Files Involved:** `backend/src/modules/missions/mission.routes.ts`, `backend/src/modules/missions/mission.service.ts`, `backend/src/common/middleware/error-handler.ts`, `frontend/src/pages/ClinicianDashboardPage.tsx`, `backend/tests/clinician-workspace.test.ts`, `tests/e2e/workspace-login-matrix.spec.ts`.
- **Dependencies:** None.
- **Required Tests:** Backend test for clinician SSE stream (`200` for authorized referral packet, `403` for unrelated tenant/mission), invalid UUID test (`400` instead of `500`), Playwright zero-`403` check on `/clinician`.
- **Acceptance Criteria:** Opening `/clinician` generates zero `403` SSE console errors; bad `:missionId` / `:referralId` params return clean `400 JSON`.
- **Risks:** Over-loosening mission visibility (mitigate via referral recipient check + negative cross-tenant tests). **Demo Necessary:** Yes.

### Prompt F3 — Hospital Trust History Demo Seed Enrichment & Optional Expiry Sweeper (`B — Important Demo Functionality`)
- **Findings Covered:** `FA-006` (P2), `FA-009` (P2)
- **Objective:** Seed synthetic acknowledged handovers for `HOSP-NORTH-02` so primary hospital demos display real Trust History percentages (preserving `INSUFFICIENT_HISTORY` on sparse hospitals), and add an optional env-gated background expiry sweeper.
- **Files Involved:** `backend/src/db/seed-tricity-dataset.ts`, `backend/src/server.ts`, `backend/src/config/env.ts`, `backend/tests/trustnet.test.ts`.
- **Dependencies:** Prompt F1.
- **Required Tests:** Verify `HOSP-NORTH-02` Trust History numerator/denominator match raw DB rows; verify sparse hospital still shows `INSUFFICIENT_HISTORY`; test graceful shutdown cleanup of interval sweeper.
- **Acceptance Criteria:** Zero fabricated percentages; Hospital Trust History card visibly demonstrates real calculations during demos.
- **Risks:** Breaking deterministic seed counts in existing tests (update only affected count expectations explicitly). **Demo Necessary:** Recommended.

### Prompt F4 — Final Typography Readability Pass, Image Optimization & Public SEO (`C — UI/UX & Media Polish`)
- **Findings Covered:** `FA-004` (P2), `FA-008` (P2), `FA-013` (P3)
- **Objective:** Eliminate remaining `<12px` metadata text in sidebars/topbars/spans, raise dashboard TopBar `<h1>` titles (`22px–24px`), transcode `2.2 MB` JPEGs to WebP (`<120 KB` each), and add `robots.txt`, `sitemap.xml`, `canonical`, and `og:image`.
- **Files Involved:** `frontend/src/styles/index.css`, `*TopBar.tsx`, `frontend/public/assets/`, `frontend/index.html`, `frontend/public/robots.txt`, `frontend/public/sitemap.xml`.
- **Dependencies:** None.
- **Required Tests:** Live `UI_AUDIT` (`0` `<12px` body/meta text outside counters), Playwright 6-viewport overflow test (`375px`–`1440px`), `axe-core` contrast checks.
- **Acceptance Criteria:** Zero overflow across all 6 viewports; image payload reduced by `>= 70%`; crisp heading hierarchy across all 6 dashboards.
- **Risks:** Minor wrapping on `1024px` headers (verify immediately via Playwright). **Demo Necessary:** Recommended polish.

### Prompt F5 — Dark-Ops Design Token Consolidation (`C — Maintainability Polish`)
- **Findings Covered:** `FA-007` (P2)
- **Objective:** Replace repeated hardcoded dark-cyan hex values (`#eaf7fc`, `#17445b`, `#27e8f2`, `#96b3c4`, `#077d73`) with centralized CSS variables in `tokens.css` without altering visual design.
- **Files Involved:** `frontend/src/styles/tokens.css`, `frontend/src/components/{dispatcher,crew,hospital,clinician,admin}/*.tsx`.
- **Dependencies:** Prompt F4.
- **Required Tests:** Build + full Playwright E2E + visual spot-check screenshots.
- **Demo Necessary:** Optional.

### Prompt F6 — Console Hygiene, RTL Component Tests, Dev Deps & Optional Account UI (`D — Quality & Testing`)
- **Findings Covered:** `FA-012` (P3), `FA-010` (P3), `FA-015` (P3), `FA-014` (P3)
- **Objective:** Eliminate pre-login `/auth/me` `401` console noise, evaluate `vitest@5.x` upgrade to clear 3 dev-only advisories, add RTL tests for key forms/guards, and optionally expose password change/reset UI.
- **Files Involved:** `frontend/src/context/AuthContext.tsx`, `package.json`, `tests/frontend/`, optional `AccountSettings`.
- **Demo Necessary:** Optional.

### Prompt F7 — GitHub Checkpoint Commit (`E — Release Hygiene`)
- **Findings Covered:** `FA-011` (P3)
- **Objective:** After verifying desired fixes, review the `61`+ working-tree changes (excluding secrets and temp DBs) and commit/push only when explicitly authorized by the user.
- **Demo Necessary:** Recommended for backup.

### Prompt F8 — Production Infrastructure & External Providers (`F — Future Production Only`)
- **Findings Covered:** `FA-016` (P4), `FA-017` (P4), `FA-018` (P4)
- **Objective:** Native PG16+PostGIS staging & backup verification, activating the 6 protected `501` modules with live vendors (Email/SMS/Push/Routing/Traffic/Tiles/GPS/EHR/APM), disabling demo credentials drawer, legal/privacy policies, TLS/Nginx, DAST, and regulatory approvals.
- **Demo Necessary:** **NO** (future production only).
