# AUTHENTICATION AND SIX-WORKSPACE AUDIT

**Date:** 2026-12-26  
**Security Model:** `scrypt` password hashing, `HttpOnly` `SameSite=Lax` JWT access cookie (`900s`), opaque rotating refresh token cookie (`7d`) with reuse detection, double-submit `lg_csrf` token header, server-verified DB RBAC & tenant memberships. No passwords, hashes, or tokens are printed here.

---

## 1. Per-Workspace Independent Verification Matrix

Verified via `backend/tests/workspace-login-matrix.test.ts` (all 19 active accounts + 2 negative accounts) and Playwright E2E `tests/e2e/workspace-login-matrix.spec.ts` (`http://localhost:4000` and `http://127.0.0.1:4000`):

| Workspace | Demo Accounts Seeded | Primary Account | Login | Route Guard | Reload Persistence | Logout (`401` after) | Cross-Workspace Isolation |
|---|---|---|---|---|---|---|---|
| **Patient** | `2` active | `patient.kiran@demo.lifeline.test` | **PASS** | `/patient` | **PASS** | **PASS** | Denied `/dispatcher`, `/ambulance`, `/hospital`, `/clinician`, `/admin` (`403`) |
| **Dispatcher** | `1` active + multi-role | `dispatch.maya@demo.lifeline.test` | **PASS** | `/dispatcher` | **PASS** | **PASS** | Verified |
| **Ambulance Crew** | `10` active (`crew.c3`, `provider.admin`, `crew.a1`, `b2`, `c4`, `ops.horizon`, `h2`, `h3`, `m4`, `m5`) | `crew.c3@demo.lifeline.test` | **PASS** | `/ambulance` | **PASS** | **PASS** | Verified (`?workspace=AMBULANCE` & `?workspace=AMBULANCE_CREW` alias both work) |
| **Hospital** | `3` active (`ed.northgate`, `hospital.admin`, `ed.riverview`) | `ed.northgate@demo.lifeline.test` | **PASS** | `/hospital` | **PASS** | **PASS** | Verified |
| **Clinician** | `1` active + multi-role | `clinician.sanjay@demo.lifeline.test` | **PASS** | `/clinician` | **PASS** | **PASS** | Workspace loads; mission SSE stream returns `403` (`FA-002`) |
| **Admin** | `1` active | `admin@demo.lifeline.test` | **PASS** | `/admin` | **PASS** | **PASS** | Verified |

---

## 2. Special Auth Flows Verified

| Check | Result | Evidence |
|---|---|---|
| **Demo catalog 1-to-1 DB parity** | **PASS** | `AUTHORITATIVE_DEMO_ACCOUNTS` (`21` rows) matches seeded `users` + `user_roles` + `status` 1-to-1 |
| **Whitespace & mixed-case emails** | **PASS** | `LoginSchema`, `PasswordResetSchema`, `InvitationCreateSchema` apply `z.string().trim().toLowerCase().email()` |
| **Multi-role switching** | **PASS** | `multi.role@demo.lifeline.test` signing in via `/login?workspace=CLINICIAN` auto-invokes `switchWorkspace` and lands directly on `/clinician`; cannot escalate to `ADMIN` (`403`) |
| **Wrong-workspace login UX** | **PASS** | Shows `"This account is not authorized for the <Requested>."` + `"This account belongs to the <Authorized>."` + one-click recovery button |
| **Negative account states** | **PASS** | `pending.user` → `403 ACCOUNT_PENDING_APPROVAL` (`/pending-approval`); `suspended.user` → `403 ACCOUNT_SUSPENDED` (`/suspended`) |
| **Invalid credentials / missing fields** | **PASS** | `401` → `"Email or password is incorrect."`; empty fields → `400 VALIDATION_ERROR` |
| **First-party cookie origin consistency** | **PASS** | `resolveApiUrl()` uses relative `/api/v1` whenever `VITE_API_BASE_URL` is unset; verified on BOTH `http://localhost:4000` (`24/24`) and `http://127.0.0.1:4000` (`1/1`) |
| **Account switching isolation** | **PASS** | Logging out clears cookies & server session (`GET /api/v1/auth/me` returns `401` afterward); next account loads fresh server principal |
| **URL `?workspace=` privilege escalation** | **PASS** | Query param is strictly a UI hint; server RBAC + `ProtectedRoute` block unauthorized URLs (`/access-denied`) |

---

## 3. Remaining Minor Gaps

- **`FA-012` (P3):** Initial unauthenticated page load on `/login` triggers `GET /api/v1/auth/me`, logging an expected `401` resource error in browser DevTools (`LG-011`).
- **`FA-014` (P3):** Self-service password reset, password change, invitation acceptance, and active session revocation endpoints exist on the backend but lack UI pages/modals.
- **Note on local preview:** `vite preview` (`:4173`) proxy configuration matches `server.proxy` and passed `admin-audit-export.spec.ts` (`:4173 -> :4000`).
