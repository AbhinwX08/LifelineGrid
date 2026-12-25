# Security Audit Findings

| ID | Severity | Location | Finding | Recommended Remediation |
| :--- | :--- | :--- | :--- | :--- |
| SEC-01 | **Medium (IDOR)** | `backend/src/modules/trustnet/trustnet.routes.ts` (`GET /shifts/:shiftId`) | Checks `tenant_id` only; lacks role, crew-assignment, or org-membership check. Any authenticated tenant user (e.g., `PATIENT`) with a shift UUID can read shift status metadata. | Add `requireRoles('AMBULANCE_CREW', 'DISPATCHER', 'ADMIN')` plus crew/org ownership check. |
| SEC-02 | **Medium (Hardening)** | `backend/src/modules/trustnet/trustnet.service.ts` (`oneTapShiftCheckIn`) | Writes to `shift_readiness_checks`, `trustnet_passports`, and `audit_events`, but omits `resource_state_history` / `verification_records` entries. | Append matching `resource_state_history` row on each check-in transition. |
| SEC-03 | **Medium (Dev Supply Chain)** | `package-lock.json` (`vitest`, `tinypool`, `@vitest/mocker`) | `npm audit` reports 3 **dev-only** vulnerabilities (2 critical, 1 moderate). `npm audit --omit=dev` reports **0** production vulnerabilities. | Upgrade `vitest` major/minor deliberately in a controlled test pass (do not blindly `--force`). |
| SEC-04 | **Low (Hardcoded Config)** | `backend/src/modules/missions/mission.routes.ts` (`POST /public/intake`) | Hardcodes `SEED_IDS.tenantDemo` for unauthenticated synthetic intake. | Resolve from `DEFAULT_PUBLIC_TENANT_CODE` env variable before multi-tenant use. |
| SEC-05 | **Low (Proxy IP)** | `backend/src/app.ts` / `auth.service.ts` | `req.ip` used for login throttling without configurable `app.set('trust proxy', ...)` when deployed behind a reverse proxy. | Add env-configurable `TRUST_PROXY` setting before deployment. |
| SEC-06 | **Low (Incomplete Flows)** | `backend/src/modules/auth/auth.routes.ts` | `password-reset` and `users/invitations` issue hashed tokens, with no confirm/accept endpoints yet. | Implement confirm/accept endpoints in hardening pass. |
| SEC-07 | **Informational** | External PostgreSQL | Row-Level Security (RLS) policies not yet authored; isolation currently enforced in parameterized SQL + middleware. | Add PostgreSQL RLS policies when deploying external Postgres 16 + PostGIS. |

## Verified Strong Controls
- `crypto.scrypt` (`N=16384, r=8, p=1`, random 16B salt) + `timingSafeEqual`
- `jose` HS256 JWT in `HttpOnly`, `SameSite=Lax` cookie (zero `localStorage` tokens)
- SHA-256 hashed rotating refresh tokens with session-family replay revocation
- Double-submit CSRF protection (`lg_csrf` + `X-CSRF-Token`) on cookie mutations
- `helmet`, explicit `CORS_ORIGINS` allowlist, `1mb` JSON limit, `express-rate-limit`
- Fail-closed `401`/`403` ignoring spoofed `x-role` headers
- `ADMIN` does not hold `referral.read.authorized` by default
- Append-only triggers block `UPDATE`/`DELETE` on `mission_events` & `audit_events`
- Referral tokens & public mission status tokens stored as SHA-256 digests only
