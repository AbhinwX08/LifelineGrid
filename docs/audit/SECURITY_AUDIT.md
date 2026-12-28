# Security Audit — LifelineGrid

**Audit Date:** 2026-12-28 (IST)  
**Dependency Scan:** `npm audit --omit=dev --audit-level=moderate` → **`0 vulnerabilities found`**.

## 1. Verified Security Controls

| Control | Evidence | Status |
|---|---|---|
| HttpOnly Session Cookies | Verified live on `/api/v1/auth/login` across all 7 demo accounts (`hasHttpOnlyCookie: true`) | PASS |
| Unauthenticated Access Rejection | `GET /api/v1/patients/me/profile` without cookie → HTTP `401` | PASS |
| Pending Account Gate | `pending.user@demo.lifeline.test` login → HTTP `403` | PASS |
| Suspended Account Gate | `suspended.user@demo.lifeline.test` login → HTTP `403` | PASS |
| Cross-Role RBAC Gate | Patient session calling `GET /api/v1/admin/analytics` → HTTP `403` | PASS |
| HTTP Security Headers (`helmet()`) | `Content-Security-Policy`, `X-Frame-Options: SAMEORIGIN`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer` confirmed live | PASS |
| CORS Restriction | Explicit `cors()` allowlist in `backend/src/app.ts` (`localhost:5173`, `127.0.0.1:5173` in dev) | PASS |
| Shared Rate Limiting | Redis-backed rate limiter connected (`rateLimiting.store: "redis"`) | PASS |
| XSS Static Scan | Only `dangerouslySetInnerHTML` match is static CSS constant `STYLE` in `frontend/src/components/ui/frosted-folder-lookbook.tsx:509` (no user input) | PASS |
| Production Dependency Vulnerabilities | `npm audit --omit=dev` → `0` vulnerabilities | PASS |

## 2. Findings Register

| ID | Severity | Area | Finding | Recommendation |
|---|---|---|---|---|
| SEC-01 | Low | Auth / Demo | Demo credentials exist in local seed script (`demo-accounts.ts`) for prototype evaluation | Keep strictly gated behind non-production seed checks before any public staging deployment |
| SEC-02 | Low | Notifications | Client-side `localStorage` stores read notification IDs per `user.id` | Move read-state to backend table with authenticated `PATCH` endpoint for multi-device consistency |
| SEC-03 | Info | Static Review | Formal DAST / external penetration test was not executed | Schedule automated OWASP ZAP scan against staging environment |

## 3. Privacy Notes
- Patient sharing links expose only high-level mission status and confirmed destination — never clinical notes or medical records.
- No secrets, passwords, or private keys were logged or printed during the audit.
