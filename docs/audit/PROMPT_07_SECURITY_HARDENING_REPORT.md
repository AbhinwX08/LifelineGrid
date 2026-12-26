# LIFELINE GRID — Prompt 7 Security & Authentication Hardening Report

**Milestone:** Prompt 7 — Critical Security & Authentication Hardening (`SEC-04`, `SEC-06`, `P1-5`)  
**Date:** 2026-12-26  
**Repository Baseline:** `main` @ `936d0a669e63f5b84e5cf35ed72b439a5be96611` (all LG-006, Pre-Prompt-07 `RETRO-01`–`RETRO-06`, and Prompt 07–17 features preserved intact)  
**Environment:** macOS `27.3` (`arm64`), Node `v24.21.0`, npm `11.19.0`, Homebrew Redis `8.12.2` (`redis://127.0.0.1:6379`, `PONG`), PGlite WASM (isolated `/tmp` test DBs; `infrastructure/pglite-data/` untouched)

---

## Executive Status Summary

| Finding | Summary | Status |
|---|---|---|
| **SEC-04** | Explicit, fail-closed public tenant resolution (`DEFAULT_PUBLIC_TENANT_CODE`) & rejection of untrusted client tenant overrides | `FIXED AND VERIFIED` *(native PG16/PostGIS staging verification remains pending)* |
| **SEC-06** | Atomic single-use `password-reset/confirm` and `invitations/accept`, anti-enumeration, honest unconfigured email delivery status, expanded log redaction | `FIXED — EXTERNAL VERIFICATION PENDING` *(real SMTP/email provider unconfigured; adapter reports `UNAVAILABLE` truthfully)* |
| **P1-5** | Single-flight silent `401` refresh interceptor across JSON & Blob clients, loop prevention, transient-error distinction, safe workspace redirects & session-expired UX | `FIXED AND VERIFIED` |

---

## 1. Original Findings and Evidence

- **`SEC-04` (`docs/audits/security-findings.md`, `PRE_PROMPT_07_COMPLETION_REPORT.md`):** `POST /api/v1/public/intake` and `GET /api/v1/public/stats` hardcoded `SEED_IDS.tenantDemo` and `'IN-DEMO-01'` inside `backend/src/modules/missions/mission.routes.ts` (with `GET /api/v1/public/emergency-contacts` defaulting to `'IN-DEMO-01'`). No server-side `DEFAULT_PUBLIC_TENANT_CODE` resolver or explicit rejection of client-supplied tenant overrides existed.
- **`SEC-06` (`docs/audits/security-findings.md`, `PRE_PROMPT_07_COMPLETION_REPORT.md`):** `POST /api/v1/auth/password-reset` and `POST /api/v1/admin/users/invitations` issued SHA-256 hashed tokens into `password_reset_tokens` and `user_invitations`, but lacked `password-reset/confirm` and `invitations/accept` endpoints. Additionally:
  - `requestPasswordReset()` returned `devResetToken` only for existing accounts in non-production (account-enumeration leak).
  - Neither endpoint reported email delivery status honestly via `getExternalNotificationProvider()`.
  - `LOG_REDACT_PATHS` lacked `newPassword`, `currentPassword`, `resetToken`, `inviteToken`, `invitationToken`, `devResetToken`, `devInviteToken`, and `req.query.token`.
- **`P1-5` (`docs/audits/unresolved-issues.md`, `PRE_PROMPT_07_COMPLETION_REPORT.md`):** `frontend/src/services/http-client.ts` had no mid-session `401` refresh interceptor. `AuthContext.tsx` only called `/auth/refresh` once during initial boot, leaving expired mid-session access cookies to fail with raw `401` errors without transparent token rotation or consistent session-expiry transition.
- **Note on `docs/audit/complete-master-audit/`:** Cross-checked `LIFELINE_GRID_SECURITY_AUDIT.md` — confirmed zero `localStorage`/`sessionStorage` token leaks, zero dangerous DOM sinks, and `LG-001`–`LG-006` preserved.

---

## 2. Root Causes

1. **SEC-04:** Early prototype assumptions hardcoded `SEED_IDS.tenantDemo` and `'IN-DEMO-01'` directly in `publicIntakeRouter` instead of resolving an explicit server-configured tenant (`DEFAULT_PUBLIC_TENANT_CODE`).
2. **SEC-06:** Token issuance tables were introduced in migration `0006` while redemption workflows, atomic single-use claims, audit events, email-adapter integration, and full password/token log-redaction paths were deferred.
3. **P1-5:** Boot-time session restoration handled `401` inside `AuthContext.tsx`, leaving runtime `requestJson()` and `apiGetBlob()` calls with no shared single-flight refresh coordinator, risking concurrent refresh-token replay revocation or abrupt session failures.

---

## 3. Affected Files and Endpoints

### Backend
- **Created:** `backend/src/modules/missions/public-tenant.service.ts`
- **Modified:**
  - `backend/src/config/env.ts` (`DEFAULT_PUBLIC_TENANT_CODE`, `DEFAULT_PUBLIC_JURISDICTION_CODE`)
  - `.env.example` (documented new env vars without hardcoded secrets)
  - `backend/src/config/logger.ts` (expanded `LOG_REDACT_PATHS`)
  - `backend/src/common/middleware/authenticate.ts` (added `resolveOptionalPrincipal`)
  - `backend/src/modules/missions/mission.routes.ts` (`GET /public/stats`, `GET /public/emergency-contacts`, `POST /public/intake`)
  - `backend/src/modules/auth/auth.service.ts` (`requestPasswordReset`, `confirmPasswordReset`, `createUserInvitation`, `acceptUserInvitation`)
  - `backend/src/modules/auth/auth.routes.ts` (`POST /auth/password-reset`, `POST /auth/password-reset/confirm`, `POST /auth/invitations/accept`, `POST /admin/users/invitations`)

### Frontend
- **Modified:**
  - `frontend/src/services/http-client.ts` (single-flight `401` refresh coordinator for `requestJson` + `apiGetBlob`)
  - `frontend/src/context/AuthContext.tsx` (registered session-expiry handler, `sessionExpired` state flag)
  - `frontend/src/components/auth/ProtectedRoute.tsx` (safe internal `from` preservation + `sessionExpired` flag)
  - `frontend/src/pages/LoginPage.tsx` (calm session-expired notice + server-membership-checked safe `from` redirect)

### Tests
- **Created:**
  - `backend/tests/prompt07-security-hardening.test.ts`
  - `tests/frontend/auth-refresh-interceptor.test.ts`
- **Modified:**
  - `tests/frontend/admin-audit-export-client.test.ts` (updated expected `401` client code/message to `SESSION_EXPIRED` when refresh also returns `401`)

---

## 4. Exact Changes Implemented

### A. `SEC-04` — Explicit Public Tenant Resolution
- Created `resolvePublicTenant(db)` resolving `DEFAULT_PUBLIC_TENANT_CODE` (and optional `DEFAULT_PUBLIC_JURISDICTION_CODE`) from server env + `tenants` table.
  - **Production:** Fails closed (`503 PUBLIC_TENANT_NOT_CONFIGURED`) if `DEFAULT_PUBLIC_TENANT_CODE` is unset, missing, or not `ACTIVE`.
  - **Non-production:** Falls back **only** to `tenant_code = 'demo-metro' AND status = 'ACTIVE' AND is_demo = TRUE` when unset; never falls back to a private tenant.
- Created `assertNoClientTenantOverride(req)` rejecting untrusted client-supplied `tenantId`, `tenant_id`, `tenantCode`, `tenant_code` (body/query) or `x-tenant-id` / `x-tenant-code` headers with `400 CLIENT_TENANT_NOT_ALLOWED` (mounted as middleware **before** Zod strips unknown fields on `POST /public/intake`).
- Removed hardcoded `SEED_IDS.tenantDemo` and `'IN-DEMO-01'` from `publicIntakeRouter`. Zero internal tenant IDs or codes are returned in public API responses.

### B. `SEC-06` — Password Reset & Invitation Lifecycle
- **Anti-enumeration & honest email status:** `requestPasswordReset()` never returns `devResetToken`, returns an identical `200` response shape for existing and nonexistent emails, invalidates prior unused reset tokens, calls `getExternalNotificationProvider()` with a SHA-256 masked `recipientRef`, and returns `emailDelivery: { status: 'UNAVAILABLE', providerName: 'NONE_CONFIGURED', emailSent: false, ... }`.
- **`POST /api/v1/auth/password-reset/confirm`:** Rate-limited (`auth-token-action`), `.strict()` Zod body, transactional atomic single-use claim (`UPDATE password_reset_tokens SET used_at = CURRENT_TIMESTAMP WHERE token_hash = $1 AND used_at IS NULL AND expires_at > CURRENT_TIMESTAMP RETURNING ...`), uniform `400 INVALID_OR_EXPIRED_TOKEN` error, updates `password_hash` only (never role/tenant/status), revokes **all** active sessions, invalidates remaining unused tokens, and writes `AUTH_PASSWORD_RESET_COMPLETED` audit event (zero raw token/hash).
- **`POST /api/v1/admin/users/invitations` & `POST /api/v1/auth/invitations/accept`:** Invitation creation checks target org belongs to admin's tenant and is `ACTIVE`, logs `AUTH_INVITATION_CREATED`, never returns raw tokens, and reports honest `emailDelivery.status: 'UNAVAILABLE'`. Acceptance is rate-limited, `.strict()` Zod body (blocks role/org/tenant tampering), uses atomic single-use claim (`UPDATE user_invitations SET status = 'ACCEPTED' ... WHERE token_hash = $1 AND status = 'PENDING' AND expires_at > CURRENT_TIMESTAMP`), verifies tenant/org are `ACTIVE`, enforces exact recipient + tenant match when an authenticated session cookie is active (`403` without burning the invitation via transaction rollback), blocks unauthenticated hijacking of existing accounts (`409 ACCOUNT_ALREADY_EXISTS`), provisions exact invited role/org only, and logs `AUTH_INVITATION_ACCEPTED`.
- **Log Redaction:** Expanded `LOG_REDACT_PATHS` in `logger.ts` for `currentPassword`, `newPassword`, `resetToken`, `inviteToken`, `invitationToken`, `devResetToken`, `devInviteToken`, and `req.query.token`.

### C. `P1-5` — Single-Flight Silent `401` Refresh Interceptor
- Added module-level single-flight `inFlightRefresh` promise so concurrent `401` responses trigger **exactly one** `POST /auth/refresh` (preventing refresh-token replay family revocation).
- Added `10_000 ms` abort timeout on refresh requests.
- Excluded `/auth/login`, `/auth/logout`, `/auth/refresh`, `/auth/password-reset`, `/auth/invitations/accept`, and `/auth/me` from retry loops.
- Retries original request **at most once** (`_retried = true`) on `'refreshed'` — both `requestJson()` and `apiGetBlob()`.
- Distinguishes `'unauthorized'` (`401`/`403` → fires `onSessionExpired` once, clears `user`, throws `SESSION_EXPIRED`) from `'transient_error'` (`5xx`/network/timeout → keeps valid session state untouched, throws `503 REFRESH_UNAVAILABLE`, does not retry).
- `ProtectedRoute` preserves safe internal `from` (`pathname + search`) validated with `isSafeInternalRoute()`. `LoginPage` renders a calm session-expired banner and only honors `from` if it matches one of the user's server-verified memberships.

---

## 5. Security Decisions and Rationale

- **Atomic `UPDATE ... WHERE ... RETURNING` claims** eliminate TOCTOU race conditions on both `password_reset_tokens` and `user_invitations` under concurrent execution without needing advisory locks.
- **Transaction rollback on mismatch (`403`/`409`)** guarantees an unauthorized or wrong-recipient attempt never burns a legitimate user's pending invitation.
- **Uniform `400` error messages** prevent token enumeration (expired vs consumed vs nonexistent).
- **Single-flight refresh** directly protects against Lifeline Grid's own server-side replay detection (`AUTH_REFRESH_REPLAY_DETECTED`), which revokes an entire session family if two parallel tabs/requests submit the same rotating refresh cookie simultaneously.
- **No new npm dependencies** and **no auth-library replacements** introduced.

---

## 6. Database Changes

**None required.** Existing migration `0006_auth_workspaces_and_invitations.sql` already defines `password_reset_tokens` and `user_invitations` with unique `token_hash`, `expires_at`, `used_at` / `status`, `accepted_at`, and foreign keys. `infrastructure/pglite-data/` was left completely untouched.

---

## 7. Tests Added / Updated

- **`backend/tests/prompt07-security-hardening.test.ts` (9 test cases, comprehensive assertions):**
  - `SEC-04`: public intake & stats without tenant ID + zero internal tenant leaks; forged header/body/query rejection (`400 CLIENT_TENANT_NOT_ALLOWED`); production unset fail-closed (`503`); inactive/nonexistent code fail-closed (`503`); routing to explicit active tenant B & cross-tenant invisibility to demo dispatcher; authenticated own/cross-tenant org checks & multi-membership workspace switch rejection.
  - `SEC-06`: identical anti-enumeration `password-reset` response + honest `UNAVAILABLE` email status; invalid/expired/replayed reset token uniform `400`; two concurrent `password-reset/confirm` calls (`[200, 400]`); `.strict()` rejection of extra `roleCode`; all active sessions revoked + old password rejected + new password preserves `PATIENT` role/tenant + audit record redacted; `POST /admin/users/invitations` honest `UNAVAILABLE` email status + zero token exposure; expired/revoked invitation rejection; `.strict()` role/org tampering rejection; wrong-recipient (`403`) & cross-tenant (`403`) rejection without burning invite; two concurrent `invitations/accept` calls (`[201, 400]`); replay rejection; new user logs in with exact invited role/org; `LOG_REDACT_PATHS` completeness assertion.
- **`tests/frontend/auth-refresh-interceptor.test.ts` (9 test cases):**
  - Valid token skips refresh; single `401` refreshes once & retries; **5 concurrent `401`s trigger exactly 1 `/auth/refresh`**; expired/revoked refresh invokes `onSessionExpired` once & never retries; retried `401` stops without infinite loop; excluded auth paths never loop; `503`/network failure returns `REFRESH_UNAVAILABLE` without false logout or retry; `apiGetBlob` refresh retry succeeds; `isSafeInternalRoute` blocks external/protocol-relative/`javascript:`/backslash redirects.
- **`tests/frontend/admin-audit-export-client.test.ts`:** Updated expected `401` client error to `SESSION_EXPIRED` when refresh also returns `401` (preserving all `403`, `500`, `502`, network, HTML fallback, and Blob assertions).

---

## 8. Commands Executed

- `npm run typecheck`
- `npm run build`
- `RATE_LIMIT_KEY_PREFIX="lg-p7-ok-$$" RATE_LIMIT_MAX_REQUESTS=10000 npm test` (+ Redis test-key cleanup)
- `./node_modules/.bin/vitest run tests/frontend/`
- `npm audit --omit=dev` & `npm audit --json`
- `DATABASE_ENGINE=pglite PGLITE_DATA_DIR=/tmp/lg-p7-pw-db DEMO_DATASET_PROFILE=tricity DEMO_CLOCK_MODE=now npm run db:migrate && ... npm run db:seed`
- `npx playwright test` (against live `http://localhost:4173` → `:4000`, `DEFAULT_PUBLIC_TENANT_CODE=demo-metro`, live Homebrew Redis `8.12.2`, isolated `/tmp/lg-p7-pw-db`)

---

## 9. Test Results and Failures

### Initial Run Failures (Both Caught & Fixed Immediately)
1. First run of `task-3514` timed out on 5 `POST /public/intake` tests because `assertNoClientTenantOverride` was passed directly as Express 5 middleware without calling `next()`. **Fixed** by wrapping `(req, _res, next) => { assertNoClientTenantOverride(req); next(); }` before `validateRequest`. Also fixed wrong test email `patient.arun` → `patient.meera@demo.lifeline.test` for `SEED_IDS.userPatient2`.
2. First run of `task-3529` passed **127/127 backend tests** and flagged 1 test in `admin-audit-export-client.test.ts` expecting raw `UNAUTHORIZED` instead of the new `SESSION_EXPIRED` code when refresh returns `401`. **Fixed** test expectation cleanly.

### Final Passing Results
| Suite | Passed | Failed | Skipped | Notes |
|---|---|---|---|---|
| `npm run typecheck` | PASS | 0 | 0 | Backend + frontend clean |
| `npm run build` | PASS | 0 | 0 | `2,209` modules, `51` chunks; pre-existing Vite >500 kB chunk warning (`LG-014`) |
| `npm test` (real Redis `8.12.2`) | **28/28 files, 127/127 tests** (`25.50s`) | 0 | 0 | Includes `prompt07-security-hardening.test.ts`, `pre-prompt-07-regression.test.ts`, `rate-limit-redis.test.ts`, `redis-pubsub.test.ts`, `auth.test.ts`, `security.test.ts`, `allocation.test.ts`, `trustnet.test.ts`, `missions.test.ts`, `referrals.test.ts`, `lifecycle.test.ts`, `resilience.test.ts`, `prompt09.test.ts`, `prompt10.test.ts` |
| Frontend Vitest (`tests/frontend/`) | **3/3 files, 36/36 tests** (`395ms`) | 0 | 0 | `login-workspace-context` (15), `admin-audit-export-client` (12), `auth-refresh-interceptor` (9) |
| `npx playwright test` (final code) | **21/21 passed (`1.4m`)** | 0 | 0 | Includes `RETRO-06`, `SEC-04`, `SEC-06`, and `P1-5` across all 7 interfaces, 6 viewports, `axe-core`, reduced-motion (`patient: 1311ms`, `dispatcher: 1117ms`, `ambulance: 1097ms`, `hospital: 1112ms`, `clinician: 1096ms`, `admin: 1110ms`) |
| `npm audit --omit=dev` | **0 vulnerabilities** | 0 | 0 | Production dependencies clean |

---

## 10. Browser Verification Results

- Executed full Playwright suite (`21/21` passed) against the **final built frontend (`:4173`) and backend (`:4000`)** with live Homebrew Redis `8.12.2` and isolated `/tmp/lg-p7-pw-db`.
- Verified all 7 interfaces (Public Website, Patient, Dispatcher, Ambulance Crew, Hospital, Clinician, Admin), login/logout, workspace selection, unauthenticated protected-route redirect to `/login`, mismatched-workspace RBAC guard, `112`/`108` + synthetic emergency intake, reload persistence, responsive viewports (`1440px` → `375px`), reduced-motion, and `axe-core` critical checks.
- Zero uncaught JS exceptions or unexpected server errors during the 21-test run.

---

## 11. Remaining Vulnerabilities or Limitations

- **Dev-only dependency advisories (`npm audit`):** `3` total — `@vitest/mocker` (`moderate`), `tinypool` (`critical`), `vitest` (`critical`), all requiring major bump `vitest@5.1.2`. **Production dependencies (`--omit=dev`): `0 vulnerabilities`.** Accepted residual risk until deliberate test-runner upgrade.
- **Pre-existing non-blocking backlog (unchanged, outside Prompt 7 scope):** `LG-009` (`0000_down.sql`/`0005_down.sql`), `LG-010` (`PLATFORM_MODULES` entries for `/command-centre` & `/coordination`), `LG-014` (Vite >500 kB chunk warning), Hospital Trust History dedicated UI panel, unused legacy `OneTapShiftCheckInCard.tsx`.
- **Minor pre-existing startup log:** `rate-limit-redis` emits one transient `NOSCRIPT uploading script failed: Error: REDIS_UNAVAILABLE` warning ~8 ms before TCP `ready`, then self-recovers cleanly to `store: "redis"`.

---

## 12. External Services Still Unconfigured

- **Email delivery (SMTP / Resend / SES / etc.):** `NONE_CONFIGURED` (`UNAVAILABLE`). Both `password-reset` and `admin/users/invitations` report `emailSent: false` truthfully.
- **SMS / Push notifications:** `NONE_CONFIGURED` (`UNAVAILABLE`). In-app notifications remain active.
- **Live road routing / traffic / GPS telemetry:** `SIMULATED_HAVERSINE_FALLBACK` / `SIMULATED_LOCATION`.

---

## 13. PostgreSQL 16 / PostGIS Verification Status

- **`BLOCKED` locally:** `psql`, `postgres`, `docker`, and `podman` are not installed. Migrations `0000_init_extensions.sql` and `0005_postgis_spatial.sql` (plus RLS policies `SEC-07`) remain pending execution on native PostgreSQL 16 + PostGIS 3.4 staging or GitHub Actions CI.
- `infrastructure/pglite-data/` pre-existing initialization failure was preserved untouched (`Dec 26 11:22`).

---

## 14. Partially Complete or Blocked Items

- **`SEC-06` (`FIXED — EXTERNAL VERIFICATION PENDING`):** Backend token lifecycle, concurrency safety, anti-enumeration, RBAC, session revocation, audit logging, and log redaction are implemented and verified; live outbound email delivery awaits real provider credentials.
- **Native PostgreSQL 16 + PostGIS 3.4 & remote GitHub Actions CI:** Remain `BLOCKED` locally.

---

*Stopped after Prompt 7 per instructions. Zero Git commits or pushes made. Ready for user review before starting Prompt 8 or any subsequent work.*
