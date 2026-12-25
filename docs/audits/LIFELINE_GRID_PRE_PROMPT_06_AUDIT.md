# LIFELINE GRID — Pre-Prompt 06 Technical Health Audit

> **Independent CTO / Principal Architect Audit** · Read-only inspection performed on the live repository state (no application code or database records modified).

## A. Executive Summary

Lifeline Grid has a **genuinely strong, real-PostgreSQL backend foundation** (`Express 5` + `TypeScript` + `PGlite WASM` / `pg` PostgreSQL 16 + PostGIS-ready SQL). Unlike typical hackathon templates, **every core workflow is backed by real relational tables, foreign keys, CHECK constraints, partial unique indexes, append-only triggers, `jose` HS256 JWT + rotating SHA-256 refresh cookies, CSRF protection, and 36 passing automated tests**.

However, it is **NOT yet a visually finished or fully wired end-to-end demo**. Several targeted gaps exist between backend completeness and frontend wiring, plus minor consistency/security defects discovered during code inspection that should be cleaned up **before or right alongside Prompt 06**.

**Key Headline Findings:**
- **External blueprint PDFs missing**: `LifelineGrid_Aftermodel.pdf` and 4 companion docs are not present in the workspace, so traceability against those PDFs cannot be independently certified.
- **No external PostgreSQL / PostGIS locally**: `docker`, `psql`, `postgres`, and `brew` are absent on this macOS machine; embedded PGlite executes real SQL, but `0005_postgis_spatial.sql` has never run live yet.
- **No browser automation**: Chrome `DevToolsActivePort` is unavailable, so visual rendering, contrast, and responsive layout have not been inspected in a real browser.
- **Real backend strength vs thin frontend**: Only `OneTapShiftCheckInCard` (`/ambulance`) and `TrustnetPassportPanel` (`/dispatcher`, `/hospital`, `/admin`) are interactive feature modules; most sidebar nav tabs inside `WorkspaceShellPage.tsx` only change a heading label.

---

## B. Implementation Completion Matrix

| Module | Expected | Actual | Status | Evidence |
| :--- | :--- | :--- | :--- | :--- |
| Project foundation | Monorepo, env config, Express + React shell | Node 24, npm workspaces, strict TS, Express 5, Vite 6, Tailwind v4 | **A** | `package.json`, `npm run typecheck`, `npm run build` |
| Database schema & migrations | Normalized relational + spatial + seeds | **109 domain tables** (+ `schema_migrations`), migrations `0001`–`0004`, `0006`–`0008` applied live on PGlite; PostGIS `0005` ready but unexecuted | **B** | `database/migrations/`, `npm run db:status`, `database.test.ts` (10/10) |
| Authentication & Sessions | Login, logout, refresh rotation, throttling, CSRF, status gates | Implemented via `jose` HS256 `HttpOnly` cookie, SHA-256 refresh family replay detection, `scrypt`, double-submit CSRF, `login_attempts` throttling | **A** (missing reset-confirm & invite-accept routes) | `backend/src/modules/auth/`, `auth.test.ts` (6/6) |
| Six dashboards | 6 genuinely separate UIs with real data | 6 separate routes, sidebar menus, shell tones, real DB read models — **but** most sidebar tabs are placeholder headings | **C** | `WorkspaceShellPage.tsx`, `config/workspaces.ts` |
| Care Mission Orchestrator | Canonical entity, state machine, append-only events, intake, exceptions, duplicates, SSE | Implemented & tested with `CM-2026-DEMO-0001` (15-step timeline), optimistic concurrency, idempotency, hashed public token, SSE | **A** (backend) / **E** (no UI yet) | `backend/src/modules/missions/`, `missions.test.ts` (5/5) |
| TRUSTNET Evidence Passport | 5 truth states, provenance, 2h shift check-in, NO issue report, Hospital Trust History | Implemented in DB + API + Crew 1-tap UI + Passport table. Missing Hospital Trust History UI, Admin verify/suspend UI, and `resource_evidence` row sync on 1-tap check-in | **B/C** | `backend/src/modules/trustnet/`, `trustnet.test.ts` (6/6) |
| External blueprint PDF audit | Compare against Aftermodel PDF | PDFs not in repository | **F (blocked)** | `docs/project/source-of-truth.md` |
| Browser / E2E / Visual QA | Visual + responsive + Playwright tests | No frontend tests; Chrome remote debugging unavailable | **F** | `tests/README.md` |

*(Legend: A = Fully implemented & tested, B = Implemented/under-tested, C = Partially implemented, D = UI-only/mock, E = Backend-only, F = Not implemented, G = Broken.)*

---

## C. What Is Working Well

- **Real relational integrity**: Partial unique indexes prevent duplicate active exclusive assignments and dual accepted hospital referrals; triggers (`prevent_mutation_append_only`) prohibit `UPDATE`/`DELETE` on `mission_events` and `audit_events`.
- **Clean security architecture**: Zero tokens in `localStorage`; `HttpOnly` + `SameSite=Lax` cookies; `timingSafeEqual` CSRF validation; refresh-token replay revokes the entire `session_family_id`; `ADMIN` deliberately lacks `referral.read.authorized` by default.
- **Honest simulation boundaries**: `112`/`108` endpoint explicitly states it does not connect to government dispatch; `Hospital Trust History` returns **`INSUFFICIENT HISTORY`** when completed handovers = `0`; `OneTapShiftCheckInCard` states it is a crew acknowledgement, not independent certification.
- **Reproducible test suite**: `npm run typecheck` passes cleanly and **36/36 tests pass** in isolated in-memory PostgreSQL (`PGlite`).
- **Clean dependency footprint**: `npm audit --omit=dev` reports **0 production vulnerabilities**.

---

## D. What Is Not Working / Defects Discovered

1. **IDOR (Low/Medium) in `GET /api/v1/trustnet/shifts/:shiftId`** ([trustnet.routes.ts](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/backend/src/modules/trustnet/trustnet.routes.ts#L228-L242)): Checks `a.tenant_id = $2` only — does **not** restrict by role/organization/crew membership. Any authenticated user (e.g., `PATIENT`) who learns a `shiftId` UUID can read shift status metadata.
2. **One-tap YES check-in does not append `resource_evidence` / `verification_records` / `resource_state_history`** ([trustnet.service.ts](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/backend/src/modules/trustnet/trustnet.service.ts#L455-L490)): Updates `trustnet_passports`, `crew_shift_records`, `shift_readiness_checks`, `ambulances`, and `audit_events`, leaving `resource_evidence` and `resource_state_history` without a matching entry.
3. **Enum naming mismatch**: `trustnet_passports.verification_status` uses `'SUSPENDED'`, whereas `resource_evidence.verification_state`, `resource_state_history`, and `ambulances.readiness_state` use `'SUSPENDED_OUT_OF_SERVICE'`.
4. **Incomplete Auth lifecycle endpoints**: `POST /api/v1/auth/password-reset` generates a hashed reset token and `POST /api/v1/admin/users/invitations` inserts an invitation, but **no confirm/accept endpoints** (`POST /auth/password-reset/confirm`, `POST /auth/invitations/accept`, `POST /auth/register`) exist.
5. **No mid-session silent token refresh interceptor** in [http-client.ts](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/frontend/src/services/http-client.ts): Refresh only runs once on initial app mount inside `AuthContext.tsx`.
6. **Stale runtime labels**: `health.service.ts` still reports `phase: "phase-1-foundation"`, `server.ts` logs `(Phase 1 foundation)`, and `GET /api/v1/modules` still marks `admin` as `planned` despite `/admin/roles`, `/admin/permissions`, and `/admin/users/invitations` being live.
7. **3 dev-only npm vulnerabilities**: `vitest` (critical direct), `tinypool` (critical transitive), `@vitest/mocker` (moderate transitive). Production deps have `0` vulnerabilities.

---

## E. Where Development Encountered Difficulty

- **Missing local infrastructure**: No Docker, `psql`, `postgres`, or `brew` on this machine → required adding embedded `@electric-sql/pglite` WASM adapter alongside `pg`.
- **PostgreSQL outer-join locking quirk**: `FOR UPDATE` failed on a `LEFT JOIN` in `oneTapShiftCheckIn` / `reportShiftIssue` (fixed via `FOR UPDATE OF csr`).
- **Missing blueprint PDFs**: Referenced PDFs were not copied into the workspace directory.
- **No Chrome DevTools remote debugging**: Prevented automated visual screenshots and responsive DOM testing.

---

## F. Missing Features (from Prompts 01–05)

- Frontend UI for **Hospital Trust History** (`GET /api/v1/trustnet/hospitals/:id/trust-history`).
- Frontend UI for **Admin Verification Queue** (approve/reject pending evidence, suspend/reinstate resources, trigger freshness sweep).
- Frontend UI for **Emergency Intake** (public zero-friction landmark intake + `112`/`108` prominent fallback button + mission status lookup).
- Frontend UI for **Care Mission Timeline & Exceptions** and SSE subscription.
- Password reset **confirm** & invitation **accept** endpoints; patient controlled registration.
- Crew & shift seed records for `AMB-H2`, `AMB-H3`, `AMB-M4`, and `AMB-M5` (only 5 of 9 ambulances have shifts).
- Service-zone polygon boundaries (`boundary_geojson` is `NULL` on all 3 zones).
- Dedicated split docs: `docs/database/entity-relationship-diagram.md`, `data-dictionary.md`, `role-permissions.md`, `docs/care-mission/lifecycle-state-machine.md`, and individual `docs/trustnet/*` sub-docs.

---

## G. Hardcoded, Mocked & Simulated Functionality

- **Clearly labelled simulation (acceptable for demo)**: All organizations (`[DEMO]`), users (`*.demo.lifeline.test`), ambulances, hospitals, `CM-2026-DEMO-0001` 15-step timeline, `route_legs` 2-point straight GeoJSON lines, `traffic_observations`, and `112`/`108` config table.
- **UI-only / unconnected navigation**: Clicking most sidebar tabs in `WorkspaceShellPage.tsx` updates only `activeNavId` in the card header (no distinct view rendered per tab yet).
- **Hardcoded tenant fallback**: `POST /api/v1/public/intake` hardcodes `SEED_IDS.tenantDemo` (should become an env-configured tenant code before multi-tenant production).
- **Zero fake metrics**: Dashboard summary cards and `Hospital Trust History` compute strictly from real database queries — no invented numbers exist.

---

## H–M. Summary Sections (Full Details in Companion Files)

- **Security Findings** → [security-findings.md](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/docs/audits/security-findings.md)
- **Database Inventory (109 tables)** → [database-inventory.md](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/docs/audits/database-inventory.md)
- **API Inventory & Frontend Wiring** → [api-inventory.md](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/docs/audits/api-inventory.md)
- **Test Execution Evidence (36/36 passed)** → [test-results.md](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/docs/audits/test-results.md)
- **Traceability Matrix** → [implementation-traceability.csv](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/docs/audits/implementation-traceability.csv)
- **Prompt 06 Readiness** → [prompt-06-readiness.md](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/docs/audits/prompt-06-readiness.md)
- **Prioritised Correction Plan (P0–P3)** → [unresolved-issues.md](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/docs/audits/unresolved-issues.md)

### Overall Project Health (Evidence-Based Labels)

| Dimension | Assessment | Basis |
| :--- | :--- | :--- |
| Architecture | **Strong** | Clean modular monolith, strict layered separation, dual PG/PGlite adapter |
| Backend | **Strong** | Real DB transactions, state machines, SSE outbox, fail-closed RBAC |
| Frontend | **Early Shell** | Login/selector/6 shells + 1-tap check-in + passport table work; most tabs are static labels |
| Database | **Strong (No live PostGIS yet)** | 109 tables, real FKs/CHECKs/partial unique indexes/append-only triggers |
| Security | **Good with minor gaps** | Strong JWT/refresh/CSRF/scrypt; 1 Low/Med IDOR on `GET /shifts/:shiftId`, missing reset/invite confirm |
| Testing | **Good (Backend) / Missing (Frontend)** | 36/36 real-SQL backend tests; 0 frontend/E2E/browser tests |
| Synthetic Data | **Good (Minor gaps)** | 5 rich scenarios + 15-step `CM-2026-DEMO-0001`; 4 ambulances missing crew/shift rows |
| Documentation | **Adequate (Minor drift)** | Thorough core docs; table count & module statuses slightly stale; PDFs absent |
| Hackathon Demo Readiness | **Not Demo-Complete Yet** | Solid backend core; still needs Prompt 06–13 UI, intake screen, Trust History UI, and 3D map |

---

## Final Decision

**B. READY AFTER MINOR CORRECTIONS.**

The database, authentication, Care Mission Orchestrator, and TRUSTNET backend are genuinely solid and verified (`36/36` tests green, `0` prod vulnerabilities). Before or at the start of **Prompt 06 (Eligibility-First Ambulance Recommendation Engine + Coverage Guard)**, resolve the small **P0** corrections listed in [unresolved-issues.md](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/docs/audits/unresolved-issues.md):
1. Restrict `GET /api/v1/trustnet/shifts/:shiftId` by role/crew/org ownership (close IDOR).
2. Unify or explicitly map `SUSPENDED` vs `SUSPENDED_OUT_OF_SERVICE` so eligibility gates never misread a suspended unit.
3. Seed missing crews/shifts for `AMB-H2`, `AMB-H3`, `AMB-M4`, `AMB-M5` so Prompt 06 tests evaluate the full 9-vehicle fleet accurately.
4. Sync `oneTapShiftCheckIn` writes to `resource_state_history` / `verification_records` so provenance queries always reflect check-ins.

*Stopping cleanly here. No fixes or Prompt 06 code were implemented.*
