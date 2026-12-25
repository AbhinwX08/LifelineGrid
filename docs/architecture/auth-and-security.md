# Authentication, Authorization & Six-Workspace Security Architecture

Updated for **Prompt 03 (Complete Auth, Sessions, CSRF, Workspace Selector & RBAC)**.

## Authentication & Token Strategy

| Mechanism | Implementation | Security Property |
| :--- | :--- | :--- |
| Password hashing | Node `crypto.scrypt` (`N=16384, r=8, p=1`, random 16B salt) + `timingSafeEqual` | Memory-hard, constant-time |
| Access Token | `jose` HS256 JWT (`lg_access`, `HttpOnly`, `SameSite=Lax`, `Secure` in prod, `15m` TTL) | Never exposed to `localStorage` |
| Refresh Token | 32-byte random opaque secret (`lg_refresh`, `HttpOnly`, scoped to `/api/v1/auth`), stored as **SHA-256 hash** in `user_sessions` | Rotated on every refresh; replay revokes entire `session_family_id` |
| CSRF Protection | Double-submit cookie (`lg_csrf`) matched against `X-CSRF-Token` header via `timingSafeEqual` | Protects all state-changing cookie requests |
| Live Session Check | Every `requireAuth` request verifies JWT signature + DB session non-revoked/non-expired + `users.status === 'ACTIVE'` | Logout / suspension takes effect immediately |
| Login Throttling | DB-backed `login_attempts` table (`5` failures in `15m` -> `429 TOO_MANY_LOGIN_ATTEMPTS`) | Defends against credential stuffing |
| Privileged Provisioning | `user_invitations` (hashed token) — NO public admin/clinician/dispatcher self-registration | Prevents role escalation |
| Admin Clinical Boundary | `ADMIN` does **not** hold `referral.read.authorized` by default; `break_glass_access_requests` enforces justified, time-limited approval | Least privilege / healthcare privacy |

## Six Separate Workspaces & Permissions

| Workspace | Route | Role Code | Key Permissions | Isolation Boundary |
| :--- | :--- | :--- | :--- | :--- |
| Patient / Caller | `/patient` | `PATIENT` | `missions.create.own`, `missions.read.own` | Strictly own missions |
| Dispatcher | `/dispatcher` | `DISPATCHER` | `missions.read.jurisdiction`, `resources.recommend`, `assignments.create`, `assignments.override`, `referrals.monitor` | Authorized `jurisdiction_codes` |
| Ambulance / Crew | `/ambulance` | `AMBULANCE_CREW` (`PROVIDER_ADMIN` / `FLEET_MANAGER` / `CREW_MEMBER`) | `assignments.read.organization`, `assignments.accept`, `assignments.decline`, `readiness.update`, `mission.status.update` | Own operator / assigned vehicle |
| Hospital | `/hospital` | `HOSPITAL` (`HOSPITAL_ADMIN` / `REFERRAL_COORDINATOR` / `RECEIVING_CLINICIAN`) | `referrals.read.received`, `referrals.accept`, `referrals.decline`, `referrals.clarify`, `facility.availability.update`, `handover.acknowledge` | Own facility only |
| Clinician | `/clinician` | `CLINICIAN` | `referral.read.authorized`, `referral.create`, `referral.update.own`, `referral.submit`, `referral.review` | Authored / authorized missions only |
| Administrator | `/admin` | `ADMIN` | `organizations.manage`, `policies.manage`, `service_zones.manage`, `verification.manage`, `audit.read`, `integrations.manage` | Platform governance (no default clinical read) |

## Implemented API Endpoints

- `POST /api/v1/auth/login`
- `POST /api/v1/auth/logout` (CSRF + auth)
- `POST /api/v1/auth/refresh` (rotation + replay revocation)
- `POST /api/v1/auth/password-reset` (hashed token, non-enumerating)
- `POST /api/v1/auth/password-change` (revokes other sessions)
- `GET /api/v1/auth/me`
- `GET /api/v1/organizations/my-memberships`
- `GET /api/v1/organizations/:organizationId/context` (membership-enforced)
- `GET /api/v1/workspaces/available`
- `GET /api/v1/workspaces/current`
- `POST /api/v1/workspaces/select` (server-verified membership switch)
- `GET /api/v1/workspaces/:workspaceType/overview` (real DB read-models)
- `GET /api/v1/users/me`, `PATCH /api/v1/users/me`, `GET /api/v1/users/me/sessions`, `DELETE /api/v1/users/me/sessions/:sessionId`
- `GET /api/v1/admin/roles`, `GET /api/v1/admin/permissions`, `POST /api/v1/admin/users/invitations`
