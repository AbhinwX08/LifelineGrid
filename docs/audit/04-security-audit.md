# 04 — Security Audit

## 1. Automated Dependency & Static Security Checks

| Check | Scope | Result |
|---|---|---|
| `npm audit --omit=dev` | Production dependencies (root + workspaces) | **0 vulnerabilities found** |
| Dangerous sink scan (`dangerouslySetInnerHTML`, `innerHTML`, `eval`, `new Function`) | `backend/src`, `frontend/src` | **0 matches** |
| Tracked secrets / `.env` files | Git working tree | Only `.env.example` tracked; zero secrets exposed |
| CSRF coverage audit across 216 backend endpoints | All `backend/src/modules/**/*.routes.ts` | **4 gaps discovered & repaired (`LG-AUD-002`)** |
| Role/ownership check audit | All mutating endpoints | **1 crew cross-unit GPS spoofing gap repaired (`LG-AUD-003`)** |
| Unauthenticated amplification audit | Public endpoints | **1 upstream refresh debounce gap repaired (`LG-AUD-001`)** |
| Referral token security | `referral-token.service.ts` | SHA-256 hash-only storage, CSPRNG generation, `crypto.timingSafeEqual`, version/expiry/state/org validation, zero plaintext logging |

## 2. Authentication & Session Controls

- Passwords hashed with `scrypt` (`backend/src/common/security/password.ts`).
- `jose` JWT access tokens + rotating refresh sessions stored in `HttpOnly` cookies.
- Double-submit CSRF cookie (`lg_csrf`) verified with `crypto.timingSafeEqual` for cookie-authenticated mutations; Bearer token API requests remain exempt by design.
- `authRouter` intentionally excludes CSRF on pre-auth endpoints (`/login`, `/refresh`, `/password-reset`, `/password-reset/confirm`, `/invitations/accept`); `/logout` and `/password-change` enforce CSRF.
- **Privacy fix (`LG-AUD-004`):** `frontend/src/context/AuthContext.tsx` now clears the outgoing user's `localStorage` offline drafts (`clearDraftsForUser`) on both `logout()` and session expiry.

## 3. Healthcare-Sensitive Data Boundaries

- Tenant scoping (`principal.tenantId`) enforced on mission, ambulance, hospital, referral, clinician, simulation, tracking, offline sync, and audit queries.
- `sw.js` explicitly bypasses all `/api/*` and non-GET requests (never caches clinical or auth responses).
- Prompt 9 FAQ chatbot remains 100% deterministic, hardcoded, source-backed, and disconnected from private mission records or LLMs.

## 4. Residual Risks & External Limitations

- Automated Chrome DevTools browser verification remains blocked locally (`DevToolsActivePort` ENOENT).
- No third-party penetration test or dynamic DAST scan has been executed.
- Real-world production hardening still requires TLS termination, secret manager rotation, and external IdP/MFA evaluation before any real patient data is ever permitted.
