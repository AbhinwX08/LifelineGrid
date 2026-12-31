# Lifeline Grid — API Security Audit (Prompt 3.1)

**Date:** 2026-12-31  
**Scope:** Authentication, RBAC/permissions, CSRF, tenant isolation, HTTP headers, error handling, validation, and rate limiting across all `26` backend route modules.

---

## 1. Controls Verified Live & In Source

- **Authentication (`requireAuth`):** Verifies HS256 JWT signature (`jose`), session revocation/expiry, and live account state in PostgreSQL. Never trusts client-supplied role/tenant headers.
- **Authorisation (`requireRoles`, `requirePermissions`, `requireWorkspace`):** `24 / 26` routers enforce router-level `requireAuth`; mutating admin/clinical/operational endpoints enforce role, granular permission, and tenant checks (`401` unauthenticated, `403` cross-role verified live).
- **CSRF (`requireCsrf`):** Double-submit `X-CSRF-Token` verified with `crypto.timingSafeEqual` on cookie-authenticated mutations (`128 / 128` real mutating routes protected; automated scan flagged only 2 JS `Set.delete()` calls inside SSE dedup cleanup).
- **Input Validation:** Zod 4 schemas + `validateUuidParam` / `requireUuidParam` reject malformed UUIDs and JSON cleanly (`400 INVALID_JSON`, zero stack traces).
- **Rate Limiting:** Redis-backed `express-rate-limit` (`draft-8` headers, `TRUST_PROXY`-aware IP handling) with automatic `MemoryStore` fallback if Redis disconnects.
- **Logging & Redaction:** Pino structured logs with `LOG_REDACT_PATHS` and correlation IDs (`X-Request-Id`).
- **Hardcoded Secrets / PII:** None introduced; live `/health/ready` redacts DB host/target and Redis key prefixes.

---

## 2. Security Findings & Remediation

| ID | Severity | Finding | Root Cause | Fix & Verification |
|---|---|---|---|---|
| `SEC-API-01` | **Medium** | Missing `Cache-Control: no-store` & `Pragma: no-cache` on `/missions`, `/command-centre/*`, `/hospitals/*`, `/fleet/*`, `/trustnet/*`, `/coverage/*`, `/admin/*`, `/chatbots/*`, `/referrals/*`, and error responses | `backend/src/app.ts` only matched `/auth`, `/patients`, `/vitals`, `/clinicians` | Updated middleware to emit `no-store` / `no-cache` on **all** `/api/v1/*` routes except `/health` and `/public-stats`. Verified live (`no-store` confirmed on every tested protected route & `401`/`403` response) + unit test in `prompt31-api-hardening.test.ts`. |
| `SEC-API-02` | **Low** | `X-Request-Id` missing from CORS `exposedHeaders` | Only `Content-Disposition` was listed | Added `X-Request-Id` to `exposedHeaders` in `backend/src/app.ts`. |

---

## 3. Remaining Risks & Non-Critical Notes

- **External OSRM/EHR/HMIS/ABDM/SMS/LLM credentials:** Unconfigured (zero live external attack surface today; adapters fail honestly).
- **In-process fallback rate limit:** During Redis outages, limits degrade gracefully to per-process `MemoryStore`.
- **Single-process local dev:** Production HTTPS/HSTS/reverse-proxy `TRUST_PROXY` settings must be configured at deployment time.
