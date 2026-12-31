# Lifeline Grid — API Test & Regression Report (Prompt 3.1)

**Date:** 2026-12-31  
**Test Environment:** Isolated PGlite SQL suites (`vitest`), live Express 5 + PostgreSQL 16.4 + PostGIS 3.4.3 + Redis benchmark probes, TypeScript check, and Vite production build.

---

## 1. New Hardening Tests (`backend/tests/prompt31-api-hardening.test.ts`)

- `Cache-Control: no-store` & `Pragma: no-cache` enforced on `/missions`, `/command-centre/overview`, `/chatbots/me`, `/admin/overview`, `/hospitals/me/overview`, `/fleet/me/workspace`, `/clinicians/me/overview` (`401` responses included).
- Correlation ID (`X-Request-Id`) matches `body.meta.requestId` on every response.
- Unknown `/api/v1/*` paths return clean JSON `404` (`NOT_FOUND`).
- Malformed JSON returns `400` (`INVALID_JSON`) with zero stack traces.
- Public `/health/live` is not forced to `no-store`.

---

## 2. Targeted Backend Domain & Security Regression Run (`task-13686` — Exit `0`, `10/10` Files, `41/41` Tests Passed)

Suites executed (**41/41 passed**):
- `tests/prompt31-api-hardening.test.ts`
- `tests/command-centre.test.ts`
- `tests/missions.test.ts`
- `tests/referrals.test.ts`
- `tests/trustnet.test.ts`
- `tests/allocation.test.ts`
- `tests/security.test.ts`
- `tests/audit-security-hardening.test.ts`
- `tests/phase2-security-and-state-hardening.test.ts`
- `tests/health.test.ts`

- **`npm run typecheck`:** **PASS** (backend & frontend)
- **`npm run build`:** **PASS** (`✓ built in 4.36s`)
- **`git diff --check`:** **PASS**

---

## 3. Live Contract & RBAC Matrix (`bench_api_31.mjs`)

- All `18` real mounted endpoints across **Patient, Dispatcher, Ambulance Crew, Hospital, Clinician, Admin** + **Public** returned `200 OK` with valid JSON envelopes.
- Unauthenticated `/missions` → **`401 Unauthorized`**.
- Patient requesting `/admin/overview` → **`403 Forbidden`**.
- Zero real emergency dispatches or external calls initiated.
