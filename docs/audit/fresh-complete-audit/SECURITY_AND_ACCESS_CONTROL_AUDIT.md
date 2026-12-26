# SECURITY AND ACCESS CONTROL AUDIT

**Date:** 2026-12-26  
**Mode:** Non-destructive verification (zero secrets, hashes, or tokens recorded).

---

## 1. Security Controls Verified

| Area | Status | Evidence |
|---|---|---|
| **Password Hashing & Verification** | **PASS** | `scrypt` hashing in backend auth; zero plaintext passwords in DB or API responses; Admin user tables strip credentials. |
| **Cookies & CSRF** | **PASS** | `HttpOnly`, `SameSite=Lax` JWT access (`900s`) + opaque rotating refresh cookie (`7d`) + `lg_csrf` double-submit header required on mutating endpoints (`auth.test.ts`). |
| **RBAC & Tenant Isolation** | **PASS** | Patient denied all 5 other workspace overviews (`403`); multi-role `DISPATCHER`+`CLINICIAN` denied `ADMIN` (`403`); `?workspace=` URL parameter cannot escalate privileges (`login-workspace-context.spec.ts`). |
| **Permission Naming Consistency** | **PASS** | `0014_normalize_referral_review_permission.sql` normalized `referral:review` (`LG-004` resolved). |
| **Public Tenant Resolution** | **PASS** | `SEC-04` fail-closed `DEFAULT_PUBLIC_TENANT_CODE` resolution (`prompt07-security-hardening.test.ts`). |
| **Static Hygiene / XSS / Storage** | **PASS** | Live scan across `frontend/src` & `backend/src`: **`0`** `dangerouslySetInnerHTML`, **`0`** `localStorage`/`sessionStorage`, **`0`** `: any`, **`0`** `@ts-ignore`. |
| **Input Validation** | **PARTIAL (`FA-003`)** | Body Zod schemas active (email `.trim().toLowerCase().email()` fixed), **but** missing Zod UUID param validation causes `500 INTERNAL_ERROR` on non-UUID `:missionId` (`GET /missions/not-a-uuid/timeline`). |
| **Rate Limiting** | **PASS** | Express rate limiter backed by real Redis `8.12.2` (`rateLimiting.sharedAcrossInstances: true`) with safe `MemoryStore` fallback; DB login throttling (`5` attempts / `15 min`). |
| **Error Leakage** | **PASS** | Global `errorHandler` hides SQL/stacks; `createEmailWebhookProvider` never leaks API keys; `ErrorBoundary` scrubs emails/tokens. |
| **Production Dependency Audit** | **PASS** | `npm audit --omit=dev` → **`0` vulnerabilities** (`info: 0, low: 0, moderate: 0, high: 0, critical: 0`). |
| **All-Dependency Audit (incl. Dev)** | **PARTIAL (`FA-010`)** | `npm audit` → **`3` dev-only vulnerabilities** (`1 moderate`, `2 critical`) in `vitest@3.2.7` tree (`@vitest/mocker` / `tinypool`). Not shipped in production runtime. |
| **Demo Credentials Disclosure** | **EXPECTED (DEMO)** | `LoginPage.tsx` intentionally displays synthetic local demo accounts & shared `LifelineDemo!2026` password for demonstration usability; real auth still runs Argon2/scrypt + RBAC. Must be disabled/removed before any production deployment (`FA-018`). |

---

## 2. Security-Relevant Open Items

1. **`FA-002` (P1 — Functional Auth Mismatch):** Clinician SSE stream returns `403` because reviewing clinician enrollment in `mission_participants` does not match packets shown by `/clinicians/me/overview`. Do **not** weaken RBAC blindly — align authorized packet-to-stream access safely using explicit referral-based participant verification.
2. **`FA-003` (P2):** Add strict UUID param validation (`400 VALIDATION_ERROR`) across parameterized routes.
3. **`FA-010` (P3):** Plan major-version upgrade from `vitest@3.2.7` → `vitest@5.x` when convenient.
4. **`FA-018` (P4):** Remove/gate demo credential drawer, add TLS/Nginx deployment hardening, DAST/pen-testing, and legal/compliance sign-off before production.
