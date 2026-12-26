# LIFELINE GRID — Pre-Prompt-07 Retrospective Audit & Correction Report

**Audit Type:** Retrospective Quality & Security Audit (Prompts 01–06) with Controlled Minimal Corrections  
**Date:** 2026-12-26  
**Repository Baseline:** `main` @ `936d0a669e63f5b84e5cf35ed72b439a5be96611` (with uncommitted LG-006 + CI workflow preserved intact)  
**Local Runtime Verified:** macOS `27.3` (`arm64`), Node `v24.21.0`, npm `11.19.0`, Homebrew Redis `8.12.2` (`redis://127.0.0.1:6379`, `PONG`), PGlite WASM (isolated `/tmp` test databases; `infrastructure/pglite-data/` untouched)

---

## Classification Legend

Every finding in this report uses one of the exact classification labels below:
- `FIXED AND VERIFIED` — Confirmed defect corrected with minimal change and passing automated verification.
- `FIXED BUT NOT FULLY VERIFIED` — Fix applied, with specified remaining verification gap.
- `PRE-EXISTING AND ACCEPTED` — Known limitation or non-blocking debt intentionally left unchanged in this scope.
- `BLOCKED BY INFRASTRUCTURE` — Cannot be executed/verified in the local environment due to missing external service/tooling.
- `NOT REPRODUCIBLE` — Historical report item no longer reproduces against current live code.
- `REQUIRES SEPARATE REMEDIATION` — Valid gap or feature enhancement intentionally outside this minimal Prompt 1–6 correction pass.

---

## 1. Reconstructed Prompt 01–06 Requirements

Because `LifelineGrid_Aftermodel.pdf` is not checked into the repository root, Prompt 01–06 requirements were reconstructed from existing audit documents (`LIFELINE_GRID_PRE_PROMPT_06_AUDIT.md`, `PROMPT_06A_CORRECTION_REPORT.md`, `PROMPT_06_IMPLEMENTATION_REPORT.md`, `security-findings.md`, `unresolved-issues.md`), database migrations `0000`–`0009` (+ `0014`), backend source code, and existing tests:

- **Prompt 01 (Foundation):** Modular Express 5 + TypeScript backend + React 19 / Vite 6 frontend, `/api/v1/health` liveness/readiness reporting honest engine/PostGIS/provider status, security middleware (`helmet`, `CORS_ORIGINS`, JSON size limits, `express-rate-limit`), and `/api/v1/modules` catalog.
- **Prompt 02 (Database & Seeds):** Relational schema (`0001`–`0005`, 109 domain tables), idempotent synthetic demo seed scenarios, append-only audit & mission event triggers, reversible down-migrations.
- **Prompt 03 (Authentication, RBAC & Six Workspaces):** `scrypt` password hashing, `jose` HS256 JWT in `HttpOnly` `SameSite=Lax` cookies, rotating hashed refresh tokens with replay-family revocation, double-submit CSRF (`lg_csrf` + `X-CSRF-Token`), DB-backed login throttling, multi-org/multi-role workspace switching, tenant isolation, and admin RBAC/invitations.
- **Prompt 04 (Care Mission Orchestrator & Intake):** Central Care Mission lifecycle & state-machine transition matrix, optimistic locking (`current_version_number`), idempotent intake & events, duplicate-signal flagging (never auto-merge), incomplete-location exceptions, hashed public status tokens, minimal-field patient views, and role-scoped SSE stream (`missionOutboxBus`).
- **Prompt 05 (TRUSTNET Evidence Passport & Shift Check-In):** 5 canonical truth states (`VERIFIED_CURRENT`, `REPORTED`, `STALE`, `UNKNOWN`, `SUSPENDED`) mapped cleanly to operational readiness states (`SUSPENDED_OUT_OF_SERVICE`), provenance & verification records, supervisor-only verify/reject, one-tap 2h shift check-in (no self-refresh of `SUSPENDED`), issue reporting (minor vs critical restriction), automated expiry sweep, and factual Hospital Trust History.
- **Prompt 06A & Prompt 06 (P0 Hardening + Allocation Engine & Coverage Guard):** Shift IDOR protection (`SEC-01`), dual-layer state normalizer (`trustnet.states.ts`), missing fleet seed records, `resource_state_history` writes on check-in, mandatory 8-gate eligibility evaluation before deterministic ranking, Coverage Guard reserve advisory, transactional live revalidation on accept/override, non-overridable `SUSPENDED` & failed gates, explicit override reasons, and simulated Haversine ETA labeling.

---

## 2. Files and Modules Inspected

### Backend & Config
- `backend/src/modules/index.ts`, `backend/src/routes/v1.ts`, `backend/src/config/env.ts`, `backend/src/config/redis-pubsub.ts`
- `backend/src/modules/health/health.service.ts`
- `backend/src/modules/auth/auth.routes.ts`, `auth.service.ts`, `auth.tokens.ts`
- `backend/src/modules/missions/mission.routes.ts`, `mission.service.ts`, `mission.state-machine.ts`, `mission.outbox.ts`, `mission.schemas.ts`
- `backend/src/modules/trustnet/trustnet.routes.ts`, `trustnet.service.ts`, `trustnet.states.ts`
- `backend/src/modules/allocation/allocation.routes.ts`, `ambulance-recommendation.service.ts`, `eligibility-engine.service.ts`, `coverage-guard.service.ts`, `mission-requirements.service.ts`, `travel-estimation.service.ts`, `recommendation-ranking.service.ts`

### Database & Migrations
- `database/migrations/0001_identity_patient_fleet.sql` (table constraints for `tenants`, `organizations`, `users`)
- `database/migrations/0006_auth_workspaces_and_invitations.sql` (`user_invitations`, `password_reset_tokens`, `user_sessions`, `login_attempts`)
- Verified `0000`–`0014` + `down/` directory inventory (`0000_down.sql` and `0005_down.sql` absent; `13` migrations apply cleanly on PGlite WASM)

### Frontend & Tests
- `frontend/src/services/http-client.ts`, references across `frontend/src/` for `RecommendationPanel`, `evaluateMissionRecommendationsApi`, `trustnet`, and `getHospitalTrustHistory`
- `backend/tests/trustnet.test.ts`, `allocation.test.ts`, `redis-pubsub.test.ts`, plus grep audit of `missions.test.ts`, `referrals.test.ts`, `resilience.test.ts`, `lifecycle.test.ts`
- `playwright.config.ts` and all 21 E2E specs under `tests/e2e/`

### Historical Audit Reports Cross-Checked
- `docs/audits/LIFELINE_GRID_PRE_PROMPT_06_AUDIT.md`
- `docs/audits/PROMPT_06A_CORRECTION_REPORT.md`
- `docs/audits/PROMPT_06_IMPLEMENTATION_REPORT.md`
- `docs/audits/security-findings.md`
- `docs/audits/unresolved-issues.md`
- `docs/audit/complete-master-audit/LIFELINE_GRID_ROOT_CAUSE_REGISTER.md`

---

## 3. Defects Identified (Severity, Impact & Classification)

### Newly Confirmed & Corrected in This Audit
| ID | Severity | Area | Finding & Root Cause | Status |
|---|---|---|---|---|
| **RETRO-01** | **Medium (RBAC / Tenant)** | TRUSTNET (`trustnet.routes.ts`, `trustnet.service.ts`) | `POST /api/v1/trustnet/evidence` lacked `requireRoles(...)` (allowing `PATIENT` to submit evidence rows) and `submitTrustnetEvidence()` did not validate that `organizationId` belongs to `principal.tenantId`, that `AMBULANCE`/`HOSPITAL` `resourceId` belongs to `input.organizationId` + tenant, or that `correctsEvidenceId` matches the same resource/tenant. | `FIXED AND VERIFIED` |
| **RETRO-02** | **Medium (Tenant Isolation)** | Auth / Invitations (`auth.routes.ts`) | `POST /api/v1/admin/users/invitations` inserted `req.body.organizationId` directly into `user_invitations` (single-column FK to `organizations(id)`) without verifying `organizationId` belongs to `principal.tenantId`. | `FIXED AND VERIFIED` |
| **RETRO-03** | **Medium (Tenant Isolation)** | Missions (`mission.routes.ts`) | `POST /api/v1/missions/:missionId/participants` checked mission access via `getMissionDetail`, then inserted `organizationId` and optional `userId` without verifying either belongs to `principal.tenantId`. | `FIXED AND VERIFIED` |
| **RETRO-04** | **Low–Medium (Concurrency)** | Allocation (`ambulance-recommendation.service.ts`) | `acceptOrOverrideRecommendation()` transitioned `care_missions.current_state` to `ASSIGNMENT_PENDING` without incrementing `current_version_number`, allowing a stale client holding `expectedVersion: 1` to bypass optimistic locking detection. | `FIXED AND VERIFIED` |
| **RETRO-05** | **Low (Log Noise / Ops)** | Redis Pub/Sub (`redis-pubsub.ts`) | `startEventPubSub()` called `await bridge.start()` immediately after firing non-awaited `subClient.connect()`, emitting spurious `REDIS_SUBSCRIBER_UNAVAILABLE` warnings on every healthy startup ~3 ms before the `ready` event listener subscribed cleanly. | `FIXED AND VERIFIED` |

### Verified Already Resolved / No Longer Reproducible
| Historical ID | Summary | Current Live Status | Classification |
|---|---|---|---|
| **P0-1 / SEC-01** | `GET /api/v1/trustnet/shifts/:shiftId` IDOR | Hardened in `trustnet.routes.ts` & `getShiftDetail()`; covered by `prompt-06a.test.ts` (4/4 pass). | `NOT REPRODUCIBLE` (previously fixed in 06A) |
| **P0-2** | `SUSPENDED` vs `SUSPENDED_OUT_OF_SERVICE` mismatch | Canonical mapper `trustnet.states.ts` in place and used by TRUSTNET & Allocation. | `NOT REPRODUCIBLE` (previously fixed in 06A) |
| **P0-3 / P0-4** | Missing fleet seed rows & missing `resource_state_history` on check-in | `seed-fleet-extras.ts` and transactional history writes verified by `prompt-06a.test.ts`. | `NOT REPRODUCIBLE` (previously fixed in 06A) |
| **P1-4** | Stale `phase-1-foundation` string in `/health` | `health.service.ts` reports `'prompt-15-staging-hardened'`. | `NOT REPRODUCIBLE` (superseded by Prompt 15) |
| **SEC-05** | Missing configurable `trust proxy` | `env.TRUST_PROXY` implemented and verified (`rate-limit-redis.test.ts`). | `NOT REPRODUCIBLE` (previously fixed) |
| **P1-1 / Dispatcher UI** | `RecommendationPanel` / dedicated dashboards | Six dedicated dashboards implemented and wired; `RecommendationPanel` rendered in `DispatcherDashboardPage.tsx`. | `NOT REPRODUCIBLE` (superseded by Prompt 13–17) |
| **P2-2** | No Playwright / browser tests | 21 Playwright E2E tests execute and pass across all 7 interfaces, 6 viewports & `axe-core`. | `NOT REPRODUCIBLE` (superseded by Prompt 11–17) |
| **LG-001 – LG-006** | Master audit items LG-001–LG-006 | Preserved intact and verified (`LG-005` & `LG-006` verified against live Redis `8.12.2`). | `NOT REPRODUCIBLE` (previously remediated) |

### Open Historical / Pre-Existing Items (Unchanged in This Pass)
| ID | Area | Finding | Classification |
|---|---|---|---|
| **SEC-04 / P2-4** | `mission.routes.ts` (`POST /public/intake`, `GET /stats`) | Hardcodes `SEED_IDS.tenantDemo` and `'IN-DEMO-01'` default for single-tenant demo intake. | `REQUIRES SEPARATE REMEDIATION` |
| **SEC-06 / P2-3** | `auth.routes.ts` | `POST /auth/password-reset/confirm` and `POST /auth/invitations/accept` endpoints not yet implemented (tokens are issued and hashed only). | `REQUIRES SEPARATE REMEDIATION` |
| **P1-5** | `frontend/src/services/http-client.ts` | No single-flight silent `401` refresh retry interceptor. | `REQUIRES SEPARATE REMEDIATION` |
| **P1-3 (partial)** | Frontend UI | `GET /api/v1/trustnet/hospitals/:hospitalId/trust-history` has no frontend caller yet. | `REQUIRES SEPARATE REMEDIATION` |
| **LG-010** | `backend/src/modules/index.ts` | `/command-centre` and `/coordination` mounted in `v1.ts` without entries in `PLATFORM_MODULES`. | `REQUIRES SEPARATE REMEDIATION` |
| **LG-009** | `database/migrations/down/` | `0000_down.sql` and `0005_down.sql` absent. | `REQUIRES SEPARATE REMEDIATION` |
| **LG-005 (minor log)** | `rate-limit-redis` startup | One transient `NOSCRIPT uploading script failed: Error: REDIS_UNAVAILABLE` warning logs at startup ~8 ms before the rate-limit Redis socket emits `ready` (self-recovers cleanly to `store: "redis"`). | `PRE-EXISTING AND ACCEPTED` |
| **LG-005 (test stderr)** | `rate-limit-redis.test.ts` | Expected `ERR_ERL_UNEXPECTED_X_FORWARDED_FOR` stderr output when deliberately sending spoofed `X-Forwarded-For` with `TRUST_PROXY=0` (request still blocked correctly). | `PRE-EXISTING AND ACCEPTED` |
| **LG-014** | Frontend bundle | Vite reports main chunk >500 kB warning during production build. | `PRE-EXISTING AND ACCEPTED` |
| **SEC-03 / P1-6** | `package-lock.json` | 3 dev-only `vitest@3.2.7` ecosystem advisories (requiring deliberate major bump); **`npm audit --omit=dev` = 0 vulnerabilities**. | `PRE-EXISTING AND ACCEPTED` |
| **P2-1** | Blueprint PDF | `LifelineGrid_Aftermodel.pdf` not present inside repository root (exists in uploaded conversation artifacts only). | `PRE-EXISTING AND ACCEPTED` |
| **Local DB dir** | `infrastructure/pglite-data/` | Pre-existing local PGlite directory fails initialization (`PGlite failed to initialize properly`); left completely untouched as instructed. | `BLOCKED BY INFRASTRUCTURE` |
| **PG16 + PostGIS** | `0000_init_extensions.sql`, `0005_postgis_spatial.sql` | Not executed locally (`psql`, `postgres`, `docker`, `podman` unavailable). | `BLOCKED BY INFRASTRUCTURE` |
| **External providers** | SMS/email/push, live GPS, OSRM/Valhalla road routing, traffic | Unconfigured by design in local environment; ETA remains transparently labeled `SIMULATED_HAVERSINE_FALLBACK`. | `BLOCKED BY INFRASTRUCTURE` |
| **CI execution** | `.github/workflows/ci.yml` (`redis-integration`) | Authored locally; not yet executed on GitHub Actions runners. | `BLOCKED BY INFRASTRUCTURE` |
| **Test origin note** | Playwright local run | Running Playwright with `E2E_BASE_URL=http://127.0.0.1:4173` fails authenticated checks because `clientEnv.apiBaseUrl` defaults to `http://localhost:4000/api/v1` and browsers treat `127.0.0.1` vs `localhost` as cross-site for `SameSite=Lax` cookies. Default `http://localhost:4173` passes 21/21. | `PRE-EXISTING AND ACCEPTED` |

---

## 4. Corrections Implemented

1. **`backend/src/modules/trustnet/trustnet.routes.ts` (`RETRO-01`):** Added `requireRoles('DISPATCHER', 'AMBULANCE_CREW', 'HOSPITAL', 'CLINICIAN', 'ADMIN')` on `POST /evidence`.
2. **`backend/src/modules/trustnet/trustnet.service.ts` (`RETRO-01`):** Added role defense-in-depth plus transactional tenant checks for `organizations`, ownership checks for `AMBULANCE` (`ambulance_operators.organization_id`) and `HOSPITAL` (`hospitals.organization_id`), and `correctsEvidenceId` resource/tenant match verification.
3. **`backend/src/modules/auth/auth.routes.ts` (`RETRO-02`):** Verified optional `req.body.organizationId` belongs to `principal.tenantId` before inserting into `user_invitations`.
4. **`backend/src/modules/missions/mission.routes.ts` (`RETRO-03`):** Verified `req.body.organizationId` and optional `req.body.userId` belong to `principal.tenantId` before inserting into `mission_participants`.
5. **`backend/src/modules/allocation/ambulance-recommendation.service.ts` (`RETRO-04`):** Added `current_version_number = current_version_number + 1` when `acceptOrOverrideRecommendation()` transitions `care_missions.current_state` to `ASSIGNMENT_PENDING`.
6. **`backend/src/config/redis-pubsub.ts` (`RETRO-05`):** Guarded immediate `await bridge.start()` with `if (subClient?.isReady)` so initial async TCP connect relies on the existing `subClient.on('ready', ...)` handler without emitting false startup warnings.

---

## 5. Regression Tests Added

Created [`backend/tests/pre-prompt-07-regression.test.ts`](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/backend/tests/pre-prompt-07-regression.test.ts) (4 tests):
1. `RETRO-01`: Denies `PATIENT` (`403`), rejects foreign-tenant `organizationId` (`404`), rejects mismatched ambulance-to-hospital org (`403`), rejects unknown `correctsEvidenceId` (`400`), and allows valid dispatcher submission as `REPORTED` (`201`).
2. `RETRO-02`: Rejects foreign-tenant `organizationId` in `POST /admin/users/invitations` (`404`) and allows same-tenant org (`201`).
3. `RETRO-03`: Rejects foreign-tenant `organizationId` (`404`) and foreign-tenant `userId` (`404`) in `POST /missions/:missionId/participants`, and allows valid same-tenant participant (`201`).
4. `RETRO-04`: Confirms `acceptOrOverrideRecommendation` increments `care_missions.current_version_number` (`1 → 2`) and causes a stale `expectedVersion: 1` transition request to fail with `409 CONCURRENT_MODIFICATION`.

Verified `RETRO-05` directly against live Homebrew Redis `8.12.2` via `backend/dist/config/redis-pubsub.js`: emitted `INFO` logs for publisher & subscriber connect, **zero** `REDIS_SUBSCRIBER_UNAVAILABLE` warnings, and reported `mode: "redis_connected"`.

---

## 6. Exact Test Commands and Verification Results

### Baseline (Before Corrections)
- `npm run typecheck && RATE_LIMIT_KEY_PREFIX="lg-pre07-base-..." RATE_LIMIT_MAX_REQUESTS=10000 npm test && ./node_modules/.bin/vitest run tests/frontend/`
  - **Passed:** `typecheck` (backend + frontend), `26/26` backend test files (`113/113` tests), `2/2` frontend test files (`27/27` tests).
  - **Failed:** `0`. **Skipped:** `0`.

### Post-Correction Validation
| Command | Passed | Failed | Skipped | Blocked / Notes |
|---|---|---|---|---|
| `npm run typecheck` | PASS (backend + frontend) | 0 | 0 | — |
| `npm run build` | PASS (backend `tsc` + frontend `vite build`, 2,209 modules, 51 chunks) | 0 | 0 | Pre-existing Vite >500 kB warning (`LG-014`) |
| `RATE_LIMIT_KEY_PREFIX="lg-pre07-ok-$$" RATE_LIMIT_MAX_REQUESTS=10000 npm test` | **27/27 files, 117/117 tests** (`29.09s`) | 0 | 0 | Against live Homebrew Redis `8.12.2`; unique prefix keys deleted afterward |
| `./node_modules/.bin/vitest run tests/frontend/` | **2/2 files, 27/27 tests** (`305ms`) | 0 | 0 | `login-workspace-context` (15), `admin-audit-export-client` (12) |
| `npm audit --omit=dev` | **0 vulnerabilities** | 0 | 0 | 3 dev-only advisories under `vitest@3.2.7` remain (`PRE-EXISTING AND ACCEPTED`) |
| `RETRO-05` live Redis Pub/Sub startup check (`cd backend && node ...`) | **PASS** (`mode: "redis_connected"`, 0 warnings) | 0 | 0 | — |
| `npx playwright test` (vs `http://localhost:4173`, backend `:4000`, Redis `8.12.2`, isolated `/tmp/lg-pre07-pw-db`) | **21/21 passed (`1.4m`)** | 0 | 0 | All 7 interfaces, 6 viewports, `axe-core`, reduced-motion, reload persistence |
| External PostgreSQL 16 + PostGIS 3.4 / GitHub Actions CI / live routing / SMS-email-push | — | — | — | `BLOCKED BY INFRASTRUCTURE` |

**Playwright workspace load timings observed:**
`{"patient":1286,"dispatcher":1102,"ambulance":1116,"hospital":1123,"clinician":1118,"admin":1090}` ms.

---

## 7. Remaining Blockers

1. `infrastructure/pglite-data/` remains corrupted/uninitializable on disk (intentionally preserved untouched); clean isolated `/tmp/` PGlite databases work reliably for migrations, seeding, and E2E testing.
2. No local PostgreSQL 16 + PostGIS 3.4 server (`psql`, `postgres`, `docker`, `podman` missing).
3. No external SMS/email/push, live GPS telemetry, or OSRM/Valhalla road-routing credentials configured.
4. GitHub Actions CI (`redis-integration` job) has not yet executed remotely.

---

## 8. Unverified Infrastructure Assumptions

- Full `0000`–`0014` SQL migration + PostGIS spatial index execution on native PostgreSQL 16 + PostGIS 3.4.
- Row-Level Security (RLS) policies on production PostgreSQL (`SEC-07`).
- Reverse-proxy `TRUST_PROXY` + TLS `AUTH_COOKIE_SECURE=true` production deployment behavior.
- Multi-replica production Redis cluster / TLS (`rediss://`) failover behavior.
- Real-world road-network ETA accuracy once `ROUTING_PROVIDER_MODE` replaces `SIMULATED_HAVERSINE_FALLBACK`.

---

## 9. Confirmation That Later Work Was Preserved

- **LG-001 through LG-006:** All files, tests, fallback behavior (`MemoryStore`, local `EventEmitter`, polling fallback, simulated ETA labels), and `.github/workflows/ci.yml` (`redis-integration`) were preserved intact.
- **Prompts 07–17:** Zero changes made to referrals, lifecycle, family coordination, command centre, clinical coordination, admin ecosystem, or any of the seven dedicated frontend interfaces.
- **Safety constraints honored:** Zero Git commits, pushes, resets, cleans, stashes, or history rewrites executed. `infrastructure/pglite-data/` untouched (timestamp `Dec 26 11:22`). Homebrew Redis `8.12.2` left running undisturbed.

---

## 10. Git State & Changed-File Summary

**HEAD:** `936d0a6 (HEAD -> main, origin/main, origin/HEAD) chore: checkpoint Lifeline Grid project through LG-005`

### Modified/Added by This Pre-Prompt-07 Audit
- `M backend/src/config/redis-pubsub.ts` (`RETRO-05`)
- `M backend/src/modules/allocation/ambulance-recommendation.service.ts` (`RETRO-04`)
- `M backend/src/modules/auth/auth.routes.ts` (`RETRO-02`)
- `M backend/src/modules/missions/mission.routes.ts` (`RETRO-03`)
- `M backend/src/modules/trustnet/trustnet.routes.ts` (`RETRO-01`)
- `M backend/src/modules/trustnet/trustnet.service.ts` (`RETRO-01`)
- `?? backend/tests/pre-prompt-07-regression.test.ts` (4 regression tests)
- `?? docs/audit/PRE_PROMPT_07_RETROSPECTIVE_CORRECTION_REPORT.md` (this report)

### Preserved Uncommitted Files From LG-006 (Pre-Existing Before This Audit)
- `M .github/workflows/ci.yml`
- `M backend/src/modules/admin/admin-governance.service.ts`
- `M backend/src/modules/health/health.service.ts`
- `M backend/src/modules/missions/mission.outbox.ts`
- `M backend/src/server.ts`
- `M backend/tests/rate-limit-redis.test.ts`
- `?? backend/src/config/redis-pubsub.ts` (also includes `RETRO-05` 4-line guard above)
- `?? backend/tests/redis-pubsub.test.ts`

---

## 11. Recommendation

The Prompt 01–06 foundation is **internally consistent, security-hardened, and verified** against automated unit, regression, frontend, and full-stack Playwright E2E suites (`117/117` backend, `27/27` frontend, `21/21` Playwright, `0` prod vulnerabilities). No further blocking defects were found in Prompts 01–06. Remaining items (`SEC-04`, `SEC-06`, `P1-5`, Hospital Trust History UI, `LG-009`, `LG-010`, and native PostgreSQL 16/PostGIS verification) should be tracked as discrete future remediation tasks rather than delaying current work. **Stopped here — no Prompt 7+ work initiated.**
