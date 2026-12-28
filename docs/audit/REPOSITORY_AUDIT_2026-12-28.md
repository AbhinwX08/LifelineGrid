# LifelineGrid — Independent Repository-Wide Code Audit Report (2026-12-28)

**Date:** 2026-12-28  
**Branch / Base Commit:** `main` @ `c010c5e` (dirty working tree preserved intact)  
**Active Services Verified:** PostgreSQL+PostGIS (`127.0.0.1:55432`), Redis (`127.0.0.1:6379`), Backend API (`127.0.0.1:4000`), Frontend Vite (`127.0.0.1:5173`)  
**Status Verdict:** **`AUDIT COMPLETE — MINOR ISSUES REMAIN`**

---

## A. Executive Summary
- **Builds & Typechecks:** Both `@lifeline-grid/backend` and `@lifeline-grid/frontend` pass `tsc` typechecking and production builds cleanly.
- **Automated Tests:**
  - Backend: **`53/53` test files (`217 passed | 1 skipped` of `218` tests)** — **PASS**.
  - Frontend: **`13/13` test files (`78 passed` of `78` tests)** — **PASS**.
  - Targeted regression after fix (`tests/allocation.test.ts`): **`5/5` passed**.
- **Dependencies:** `npm audit --omit=dev` reported **`0` vulnerabilities**.
- **Live Security & RBAC:** Negative API probes confirmed unauthenticated `401`, JSON `404` on unknown API paths, RBAC `403` enforcement across Patient / Dispatcher / Multi-Role (no Admin access), CSRF `403` enforcement on cookie mutations without `X-CSRF-Token`, strict UUID validation `400`, and hardened Helmet headers.
- **Live 7-Account E2E:** All 7 primary accounts (`Patient`, `Dispatcher`, `Ambulance Crew`, `Hospital`, `Clinician`, `Administrator`, `Multi-Role`) signed in, redirected to their authorized workspaces, rendered with **`0` page errors**, **`0` 5xx responses**, and **`0px` overflow at `1440×900` and `390×844`**.
- **Overall Condition:** Stable, secure, and ready for prototype/hackathon demonstration with minor documented limitations (non-blocking).

---

## B. Repository Inspection Inventory & Coverage Summary
- **Total first-party files inventoried:** `frontend/src` (`201` files), `backend/src` (`110` files), `tests` (`22` files), root scripts/configs.
- **Excluded from line-by-line review:** `node_modules/`, `dist/`, `*.lock`, binary images/fonts/PDFs.
- **Inspection Method:** Automated static scans across all `311` first-party source files combined with targeted deep manual review of security middleware, auth/token management, rate limiting, logging, env validation, mission viability, recommendation engine, TRUSTNET routes/services, command-centre trends/maps, referral orchestration, and dashboard layouts.

| Area | Files/Modules Found | Method | Issues Found | Fixed | Remaining |
|---|---:|---|---:|---:|---:|
| Backend security, auth, RBAC & CSRF | `app.ts`, `authenticate.ts`, `authorize.ts`, `auth.routes.ts`, `auth.tokens.ts`, `rate-limit.ts`, `error-handler.ts`, `env.ts`, `logger.ts` | Line-by-line + live negative probes | 0 | 0 | 0 |
| Allocation & Viability | `ambulance-recommendation.service.ts`, `mission-viability.service.ts` | Deep review + live DB verification | 1 (P2) | 1 | 0 (existing historical duplicate rows preserved) |
| Static security & code hygiene scans | All `311` `backend/src` + `frontend/src` files | Regex scans (SQLi, `any`, `@ts-ignore`, empty `catch`, `eval`, `console.log`) | 0 | 0 | 0 |
| Dispatcher Command Center & Mobile Grid | `DispatcherDashboardPage.tsx`, `DispatcherDarkMapPanel.tsx`, `DispatcherRecommendationCard.tsx`, `Ambulance3DViewer.tsx`, `DispatcherBottomRow.tsx` | Code review + Playwright multi-viewport | 2 (P2 mobile 390px, P3 mobile 360px) | 1 (`390px` fixed) | 1 (`360px` +16px) |
| Fleet, Hospitals & TRUSTNET scoping | `TrustnetPassportPanel.tsx`, `trustnet.service.ts`, `DispatcherReferralPanel.tsx`, `TricityCommandCentre.tsx`, `HospitalDashboardPage.tsx` | Code review + live Playwright + API scoping | 1 (P3 display casing) | 1 (`EMERGENCY_ED`) | 0 |
| Analytics (`PeakChart` & `OperationalTrends`) | `PeakChart.tsx`, `OperationalTrends.tsx`, `command-centre.trends.ts` | Code review + API check + Playwright 5-viewport | 0 new (prior fixes verified) | 0 | 0 |
| Multi-workspace E2E (`7` primary accounts) | Patient, Dispatcher, Ambulance Crew, Hospital, Clinician, Admin, Multi-Role | Live Playwright (`1440×900`, `390×844`, `360×800`) | 2 (P3 `360px` overflow on Patient +25px, Hospital +27px) | 0 | 2 |
| Dependencies & Production Security | `package.json`, `npm audit --omit=dev` | Live read-only audit | 0 | 0 | 0 |

*Honesty note:* While all `311` source files were covered by automated static scans and TypeScript strict checking (`tsc --noEmit` / `tsc -b`), full manual line-by-line reading was focused on security-critical, data-mutation, eligibility, viability, analytics, and UI files rather than every static marketing/content file.

---

## C. Complete Issue Register

| ID | Severity | Location | Description & Root Cause | Status |
|---|---|---|---|---|
| **AUD-2026-12-28-01** | **P2** | `backend/src/modules/allocation/ambulance-recommendation.service.ts:410-457` | `evaluateMissionRecommendations()` blindly inserted a new `CRITICAL / OPEN` `NO_ELIGIBLE_AMBULANCE` row into `mission_exceptions` on every evaluation when 0 units were eligible, causing 12–15 identical open alerts in `MissionViabilityPanel`. | **Fixed & Verified** — Deduplicates against existing `OPEN`/`ACKNOWLEDGED` `NO_ELIGIBLE_AMBULANCE` row inside the same transaction, updating `detail.occurrenceCount` and `detail.lastEvaluatedAt`. Live test confirmed `before: 4, after1: 4, after2: 4, deduplicated: true`. |
| **AUD-2026-12-28-02** | **P2** | `frontend/src/pages/DispatcherDashboardPage.tsx:433,454` | The main 3-column EOC grid lacked `min-w-0 grid-cols-1` below `xl`, causing stacked mobile children (`Active Incidents`) to stretch to `419px` (`+43px` horizontal overflow at `390×844`). | **Fixed & Verified** — Added `min-w-0 grid-cols-1` and `min-w-0` on the right column wrapper. Verified `overflow390: 0` on Dispatcher. |
| **AUD-2026-12-28-03** | **P3** | `frontend/src/components/referrals/DispatcherReferralPanel.tsx:24` | `EMERGENCY_ED` humanized to `Emergency Ed` instead of `Emergency ED`. | **Fixed & Verified** — Added explicit `EMERGENCY_ED: 'Emergency ED'` mapping. |
| **AUD-2026-12-28-04** | **P3** | Patient (`+25px`), Dispatcher (`+16px`), Hospital (`+27px`) at `360×800` | Minor horizontal overflow only at ultra-narrow `360×800` mobile width (0px at `390×844` and `1440×900` across all 7 accounts). | **Remaining (Non-blocking)** |
| **AUD-2026-12-28-05** | **P4** | Historical `mission_exceptions` rows in demo DB | Previously inserted duplicate `NO_ELIGIBLE_AMBULANCE` rows remain in PostgreSQL because deleting existing DB records is prohibited without approval. New evaluations no longer add duplicates. | **Remaining (Data cleanup requires explicit approval)** |
| **AUD-2026-12-28-06** | **P4** | `backend/src/modules/trustnet/` seed timestamps under `DEMO_CLOCK_MODE=now` | All 72 seeded ambulances fail `CREW_DUTY_READY` against current wall clock (`2026-12-28`) because synthetic shift check-ins expired. Eligibility engine honestly blocks all 72. | **Remaining (Demo configuration choice)** |

---

## D. Static Security & Code Quality Scan Results
- **SQL string interpolation (`SELECT`/`INSERT`/`UPDATE`/`DELETE` + `${`):** `0` hits.
- **Weak types / suppressions (`: any`, `as any`, `@ts-ignore`, `@ts-expect-error`):** `0` hits.
- **Empty silent `catch {}` blocks:** `0` hits.
- **`eval()` / `new Function()`:** `0` hits.
- **Unsafe `dangerouslySetInnerHTML`:** `0` user-controlled hits (only static `STYLE` constant in `frosted-folder-lookbook.tsx`).
- **Stray `console.log()` in runtime code:** `0` hits (only CLI utilities `backend/src/db/cli.ts` and `apply-scale10x.ts`).
- **Production `npm audit --omit=dev`:** `0` vulnerabilities (`critical: 0, high: 0, moderate: 0, low: 0, info: 0`).

---

## E. Live Security & RBAC Verification Matrix
| Check | Result |
|---|---|
| Unauthenticated `GET /api/v1/auth/me`, `/missions`, `/admin/roles` | `401`, `401`, `401` |
| Unknown API route `GET /api/v1/nonexistent-xyz` | `404` JSON (`isJson: true`) |
| Patient `GET /api/v1/admin/roles` | `403` |
| Patient `GET /api/v1/trustnet/resources` | `403` |
| Patient `GET /api/v1/vitals/me/latest` | `200` |
| Cookie mutation `POST /api/v1/vitals/me/manual` without `X-CSRF-Token` | `403` |
| Multi-Role memberships | `["CLINICIAN:CLINICIAN", "DISPATCHER:DISPATCHER"]` (no Admin) |
| Multi-Role `GET /api/v1/admin/roles` | `403` |
| Dispatcher invalid UUID `GET /api/v1/missions/not-a-uuid/timeline` | `400` |
| Dispatcher `GET /api/v1/admin/roles` | `403` |
| Dispatcher `GET /api/v1/trustnet/resources?resourceType=AMBULANCE` / `HOSPITAL` | `36` / `18` |
| Helmet headers on `/api/v1/health` | `x-powered-by: null`, `x-content-type-options: nosniff`, `x-frame-options: SAMEORIGIN`, `referrer-policy: no-referrer` |

---

## F. 7-Account Live Playwright E2E Verification
| Role | Email | Redirect Verified | `1440×900` Overflow | `390×844` Overflow | `360×800` Overflow | Page Errors | 5xx |
|---|---|---:|---:|---:|---:|---:|---:|
| Patient | `patient.kiran@demo.lifeline.test` | `/patient` ✅ | `0px` | `0px` | `25px` | `0` | `0` |
| Dispatcher | `dispatch.maya@demo.lifeline.test` | `/dispatcher` ✅ | `0px` | `0px` | `16px` | `0` | `0` |
| Ambulance Crew | `crew.c3@demo.lifeline.test` | `/ambulance` ✅ | `0px` | `0px` | `0px` | `0` | `0` |
| Hospital | `ed.northgate@demo.lifeline.test` | `/hospital` ✅ | `0px` | `0px` | `27px` | `0` | `0` |
| Clinician | `clinician.sanjay@demo.lifeline.test` | `/clinician` ✅ | `0px` | `0px` | `0px` | `0` | `0` |
| Administrator | `admin@demo.lifeline.test` | `/admin` ✅ | `0px` | `0px` | `0px` | `0` | `0` |
| Multi-Role | `multi.role@demo.lifeline.test` | `/select-workspace` ✅ | `0px` | `0px` | `0px` | `0` | `0` |

---

## G. ISSUES THAT REQUIRE MY MANUAL ACTION
1. **Clean up pre-existing duplicate `NO_ELIGIBLE_AMBULANCE` rows in PostgreSQL (P4 — optional):**  
   - *What:* Older evaluations already inserted duplicate rows in `mission_exceptions` (e.g., `4` on `CM-2026-SYN-3622DF`, `15` on `CM-TRI-2026-0091`). Future duplicates are now blocked by `AUD-2026-12-28-01`.  
   - *Why not fixed automatically:* Deleting existing DB rows is prohibited without your explicit approval.  
   - *Action:* Leave as-is for history, or explicitly approve a targeted deduplication `DELETE`/`UPDATE` script keeping only the oldest/newest row per mission.
2. **Choose demo clock / seed shift freshness window (P4 — optional):**  
   - *What:* Under `DEMO_CLOCK_MODE=now`, all 72 seeded ambulances have expired shift check-ins (`CREW_DUTY_READY`).  
   - *Action:* If you want eligible ranked ambulance recommendations during a live demo, refresh seeded crew check-in timestamps or configure `DEMO_CLOCK_MODE` to the seed window.
3. **Commit & push uncommitted working tree (when ready):**  
   - *Action:* Review `git status` and `git diff` and commit/push when you are satisfied; no commits or pushes were performed during this audit.

---

## H. Final Status
**`AUDIT COMPLETE — MINOR ISSUES REMAIN`**  
All critical checks, builds, `295` passing automated tests (`217` backend + `78` frontend), `0` production npm vulnerabilities, RBAC/CSRF negative probes, and all `7` primary account E2E journeys pass with `0` runtime/5xx errors. Only minor ultra-narrow `360px` overflows and optional DB demo-data housekeeping remain.
