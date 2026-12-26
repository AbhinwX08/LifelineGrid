# LIFELINE GRID — SECURITY & PRIVACY AUDIT

**Audit Date:** 2026-12-25  
**Scope:** Static code inspection, auth/RBAC/CSRF/tenant isolation, secret hygiene, dependency audit, container/proxy config.

> **Disclaimer:** This is an **internal defensive audit**, not a third-party penetration test or security certification.

---

## 1. Verified Strong Security Controls

- **Password Storage:** `scrypt` salted hashes (`backend/src/common/security/password.ts`).
- **Session & Token Model:** `jose` HS256 JWT in `HttpOnly`, `SameSite=Lax`, `Secure` (prod) cookies + opaque SHA-256-hashed rotating refresh tokens (`backend/src/modules/auth/auth.tokens.ts`).
- **CSRF Protection:** Double-submit cookie (`lg_csrf` + `X-CSRF-Token`) enforced on mutating routes (verified live `403` when missing).
- **Production Env Fail-Fast:** [env.ts](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/backend/src/config/env.ts) rejects `pglite`/`none`, invalid `DATABASE_URL`, missing/`<32`-char/placeholder `AUTH_JWT_SECRET`, wildcard `CORS_ORIGINS`, and `AUTH_COOKIE_SECURE=false` when `NODE_ENV=production`.
- **RBAC, Ownership & Tenant Isolation:** Server-side `requireRoles`, `requirePermissions`, shift/crew/org ownership checks (Prompt 06A), patient unowned mission denial (`403` verified live), cross-role denials (`4×403` verified live).
- **Secret & Log Hygiene:** Zero `.env` files with secrets, zero `.pem`/`.key`/cert files, zero hardcoded cloud/API keys. Pino redacts `authorization`, `cookie`, `x-csrf-token`, `set-cookie`, `password`, `passwordHash`, `token`, `tokenHash`, `refreshToken`, `csrfToken`, `secret`, `apiKey`, `req.body.password`, `req.body.token`.
- **HTTP & Resource Protection:** `helmet()`, `app.disable('x-powered-by')`, strict CORS allowlist, `1mb` body limit, `MAX_SSE_CONNECTIONS = 100`, structured JSON `429 RATE_LIMITED`.
- **Production Dependency Audit:** `npm audit --omit=dev` → **`0 vulnerabilities`**.
- **Container & Proxy:** `Dockerfile` runs as non-root `USER node` with `prod-deps` stage; `infrastructure/nginx/lifeline-grid.conf` sets `server_tokens off`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`.

## 2. Security Findings

| ID | Severity | Location | Finding | Evidence | Recommended Remediation |
|---|---|---|---|---|---|
| `SEC-AUD-01` | **Medium** | `seed-core.ts` vs `seed-auth-extras.ts`, `WorkspaceShellPage.tsx:244` | Dual permission naming (`:` vs `.`) creates authorization/UI consistency risk | `referral:review` vs `referral.review` both present | Standardize permission naming across DB seeds, middleware, and UI |
| `SEC-AUD-02` | **Medium** | `backend/src/app.ts:50-65` | Global IP-keyed rate limiter (`100`/15m) can either throttle shared hospital NATs or require raising without separate strict auth limits | Triggered `429` during rapid multi-user testing | Split strict rate limits for `/auth/*` & `/public/intake` from authenticated user-keyed API budget |
| `SEC-AUD-03` | **Medium** | Deployment / External | No live TLS/HSTS verification, no external vault/secret manager, no third-party penetration test | Local host lacks TLS/ingress & cloud environment | Configure HTTPS/HSTS, vault secret injection, key rotation, and schedule independent pentest before pilot with real data |
| `SEC-AUD-04` | **Low** | Dev dependency tree | Dev-only advisories reside in Playwright/axe tooling (excluded from runtime `prod-deps`) | `npm audit --omit=dev` is `0`; full dev audit carries dev-only advisories | Keep devDeps strictly excluded from production images and update periodically |
| `SEC-AUD-05` | **Informational** | `seed-core.ts`, `README.md` | Local synthetic demo password `LifelineDemo!2026` documented for `*.demo.lifeline.test` | Guarded by `NODE_ENV=production` `SAFETY BLOCK` in `seed.ts` | Never reuse demo passwords in staging or pilot environments |
