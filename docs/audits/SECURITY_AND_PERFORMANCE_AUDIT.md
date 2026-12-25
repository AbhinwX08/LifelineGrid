# Security & Performance Audit

**Date:** 2026-12-25
**Scope:** Backend API, database, authentication/authorization, dependency tree, source hygiene, and measured query performance.

## 1. Security Audit Findings

### Controls Verified
- **Dependency Vulnerabilities:** `npm audit --omit=dev` → **`found 0 vulnerabilities`**.
- **Password & Token Security:**
  - `crypto.scrypt` password hashing (`backend/src/common/security/password.ts`).
  - `jose` HS256 JWT stored in `HttpOnly` cookie + CSRF double-submit verification.
  - Referral tokens stored exclusively as 64-character SHA-256 hex hashes (`dataset-integrity.test.ts`: `bad_tokens = 0` across all 92 Tricity referrals).
- **HTTP Hardening:** `helmet`, explicit `CORS_ORIGINS` allowlist, `express-rate-limit`, structured `pino-http` logging, request-ID middleware, Zod `4` input validation, centralized `AppError` handler.
- **Authorization & Tenant Isolation:**
  - Prompt 06A closed SEC-01 (shift ownership/IDOR on `GET /api/v1/trustnet/shifts/:shiftId`), verified by `prompt-06a.test.ts`.
  - Granular `admin.*` permissions enforced server-side (`prompt10.test.ts`).
  - Role/org/jurisdiction/ownership guards tested across `auth.test.ts`, `security.test.ts`, `trustnet.test.ts`, `referrals.test.ts`, `lifecycle.test.ts`, `prompt09.test.ts`.
  - Synthetic Tricity seed hard-blocked when `NODE_ENV === 'production'`.
- **Code Hygiene / Mock Sweep:**
  - `grep -rnE "TODO|FIXME|MOCK|DUMMY|FAKE" frontend/src/ backend/src/` → **ZERO MATCHES**.
  - No hardcoded production API keys or secret credentials found in `.env.example` or source code.

### Residual Risks (Documented & Tracked)
| Risk | Severity | Details | Mitigation |
|---|---|---|---|
| Production secret management | High (before deploy) | Local dev uses placeholder/ephemeral secrets | Enforce vault/env-injected high-entropy `AUTH_SECRET` before non-dev launch |
| Unverified external penetration testing | Medium | Automated tests cover IDOR/RBAC/CSRF, not full black-box pen-test | Schedule pen-test prior to live clinical/pilot data |
| SSE multi-instance scaling | Low (current) | In-process fan-out works on single instance | Move to Postgres `LISTEN/NOTIFY` or Redis Pub/Sub for horizontal scaling |
| External callback webhook auth | Low (dormant) | External notification providers are `NONE_CONFIGURED` | Validate HMAC signatures when activating real SMS/email/push providers |

## 2. Performance Audit (Measured Baseline)

### Build Output (`npm run build`)
- `frontend/dist/index.html` — `0.97 kB`
- `frontend/dist/assets/index-LODyedSw.css` — `27.11 kB`
- `frontend/dist/assets/index-DezhYn-e.js` — `427.83 kB` (`117.25 kB` gzip)
- Vite production build completed in `1.15s`.

### Database Query Benchmarks (Tricity Dataset, PGlite WASM)
Dataset scale: **24 orgs · 15 hospitals · 36 ambulances · 6 zones · 110 missions · 92 referrals · 10 family requests · 210+ mission events**

| Operation | Measured Latency | Result |
|---|---:|---|
| `getAdminOverview` | **2 ms** | PASS (< 2000 ms) |
| `getOperationalAnalytics` | **6 ms** | PASS (< 2000 ms) |
| `computeDistrictCoverage` | **8 ms** | PASS (< 2000 ms) |
| `searchAuditEvents` (`limit: 50`) | **1 ms** | PASS (< 2000 ms) |

### Test Suite Runtime
- `npm test`: **13/13 test files, 58/58 tests passed in `17.10s`** (with `maxForks: 4` to avoid parallel PGlite WASM contention).

### Performance Caveats (Honest Scope)
- Query timings above are single-client PGlite WASM measurements, **not** concurrent multi-user HTTP load tests against PostgreSQL 16 + PostGIS.
- Frontend JS bundle (`427.83 kB` / `117.25 kB` gzip) is lean today, but adding MapLibre GL + Three.js 3D assets later will require route-level code splitting (`React.lazy`).
