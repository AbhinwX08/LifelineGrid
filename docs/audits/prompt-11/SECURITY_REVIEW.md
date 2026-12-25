# Prompt 11 — Security Review (Pre-Implementation Baseline)

**Date:** 2026-12-25

## Existing Verified Controls
- `crypto.scrypt` password hashing (`backend/src/common/security/password.ts`).
- `jose` HS256 JWT in `HttpOnly` cookie + CSRF double-submit verification (`requireCsrf`).
- Server-side RBAC, tenant isolation, organization isolation, jurisdiction checks, and shift ownership checks (`prompt-06a.test.ts`, `auth.test.ts`, `security.test.ts`).
- Granular `admin.*` permissions enforced on admin governance endpoints (`prompt10.test.ts`).
- Referral tokens hashed with SHA-256 (`0` plaintext tokens verified in `dataset-integrity.test.ts`).
- Helmet headers, explicit CORS allowlist, `express-rate-limit`, Zod `4` input validation, parameterized SQL queries.
- Production safety block on `seedTricityDataset` when `NODE_ENV === 'production'`.
- `npm audit --omit=dev`: **0 vulnerabilities**.

## Prompt 11 New Surface Security Requirements
1. **Command Centre & Operations Map API (`GET /api/v1/command-centre/overview`, `GET /api/v1/command-centre/map`):**
   - Must require `requireAuth` + `requireRoles('DISPATCHER', 'ADMIN')`.
   - Must scope strictly to `principal.tenantId` and dispatcher's `jurisdictionCodes` where applicable.
   - Must **never** return patient PII, internal raw tokens, crew personal phone/contact fields, or cross-tenant records.
   - Must explicitly label coordinate/ETA provenance (`SIMULATED_LOCATION`, `SIMULATED_HAVERSINE_FALLBACK`).
   - Must bound response sizes cleanly (`LIMIT` / explicit query columns).
2. **Playwright E2E Fixtures:**
   - Use synthetic demo accounts only; read password from `DEMO_SEED_PASSWORD` env var with the documented local demo default (`LifelineDemo!2026`). Never commit real credentials.
3. **CI / Docker:**
   - No real secrets in `.github/workflows/ci.yml` or `docker-compose.yml`. Use explicit local-dev-only placeholders.
