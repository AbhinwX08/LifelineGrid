# 09 — Security, Privacy, and RBAC Audit

**Status:** `VERIFIED` via code inspection; penetration testing & native Postgres RLS/isolation remain `NOT TESTED`.

---

## 1. Strong Security Controls Confirmed (`VERIFIED`)

- **Session & CSRF:** HttpOnly cookie-based sessions with CSRF protection (`LoginPage.tsx` notes `HttpOnly Cookie + CSRF`), server-verified memberships & roles (client `?workspace=` param cannot escalate privileges).
- **Protected Routes & RBAC:** All 6 operational workspaces wrapped in `<ProtectedRoute requiredWorkspace="...">` on the frontend AND protected by `requireAuth` + `requireRoles(...)` middleware on the backend (including `501` planned stubs in `backend/src/modules/index.ts:154-156`).
- **Audit Logging & Redacted Export:** Admin audit export route explicitly targets redacted CSV output (`/api/v1/admin/audit/export`).
- **Secret Hygiene:** Zero hardcoded API keys/secrets identified in `backend/src` or `frontend/src`.
- **Dual-Permission Defense (`AUDIT-ERR-04`):** `clinician.routes.ts:16` and `clinical-coordination.routes.ts:22` accept `'referral:review'` OR `'referral.review'` without bypassing role/tenant checks.

---

## 2. Security & Governance Gaps (`VERIFIED`)

| Severity | ID | Finding | Evidence |
|---|---|---|---|
| **P2** | `SEC-A01` | In-memory `express-rate-limit` is unshared across replicas and resets on process restart (allows bypass under multi-instance scaling). | `app.ts:54`, `mission.routes.ts:493`, `family-referral.routes.ts:27` |
| **P2** | `SEC-A02` | Dual permission naming (`referral:review` vs `referral.review`) creates policy/audit confusion and breaks least-privilege review clarity. | `seed-core.ts:79,122` vs `seed-auth-extras.ts:49,97` |
| **P2** | `SEC-A03` | Raw `<a href="/api/v1/admin/audit/export">` bypasses `http-client` base-URL resolution and fails when frontend preview/host differs from API origin. | `AdminEcosystemViews.tsx:434`, `AdminGovernancePanel.tsx:223` |
| **P2** | `SEC-A04` | No automated background expiry sweep for TRUSTNET passports and referrals (idle expired records rely on next read/call). | `admin-governance.service.ts:676` |
| **P3** | `SEC-A05` | Expected pre-login `401` console error from `/auth/me` probe (noise in security/QA logs). | `AuthContext` (noted in session) |

---

## 3. Unverified Security Controls (`NOT TESTED`)

- Full OWASP ZAP / DAST scan against deployed HTTPS + Nginx configuration (`infrastructure/nginx/lifeline-grid.conf`).
- Live external IdP / SSO / MFA integration.
- Multi-process concurrency and row-level locking under native PostgreSQL 16.
- Clinical/regulatory compliance certifications (HIPAA/DISHA/ABDM/DPDP legal review required before any real patient use).
