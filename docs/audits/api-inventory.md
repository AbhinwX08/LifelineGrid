# API Inventory & Frontend Wiring Audit

| Method | Endpoint | Auth / Roles | Status | Called by Frontend? |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/health/live`, `/ready` | Public | Implemented | Yes (`LandingPage.tsx`) |
| `GET` | `/api/v1/modules` | Public | Implemented (stale catalog flags) | No |
| `POST` | `/api/v1/auth/login` | Public (throttled) | Implemented | Yes (`LoginPage.tsx`) |
| `POST` | `/api/v1/auth/logout` | Auth + CSRF | Implemented | Yes (`WorkspaceShellPage.tsx`) |
| `POST` | `/api/v1/auth/refresh` | Refresh cookie | Implemented | Yes (`AuthContext.tsx` boot only) |
| `GET` | `/api/v1/auth/me` | Auth | Implemented | Yes (`AuthContext.tsx`) |
| `POST` | `/api/v1/auth/password-reset` | Public | Partial (no confirm endpoint) | No |
| `POST` | `/api/v1/auth/password-change` | Auth + CSRF | Implemented | No |
| `GET` | `/api/v1/organizations/my-memberships`, `/:id/context` | Auth | Implemented | No |
| `GET` / `POST` | `/api/v1/workspaces/available`, `/current`, `/select`, `/:type/overview` | Auth | Implemented | Yes (`WorkspaceSelectorPage`, `WorkspaceShellPage`) |
| `GET` / `PATCH` / `DELETE` | `/api/v1/users/me`, `/me/sessions`, `/me/sessions/:id` | Auth | Implemented | No |
| `GET` / `POST` | `/api/v1/admin/roles`, `/permissions`, `/users/invitations` | `ADMIN` | Implemented (no accept route) | No |
| `GET` | `/api/v1/public/emergency-contacts` | Public | Implemented | No |
| `POST` | `/api/v1/public/intake` | Public (rate-limited) | Implemented | No |
| `GET` | `/api/v1/public/missions/status?token=...` | Scoped hashed token | Implemented | No |
| `POST` / `GET` | `/api/v1/missions`, `/:id`, `/:id/transitions`, `/:id/timeline`, `/:id/events`, `/:id/participants`, `/:id/location`, `/:id/exceptions`, `/:id/stream` | Auth + scoped | Implemented | No (backend-only) |
| `GET` / `POST` | `/api/v1/trustnet/resources`, `/:id`, `/:id/passport`, `/:id/evidence`, `/:id/history` | Auth + org scope | Implemented | Yes (`TrustnetPassportPanel.tsx`) |
| `POST` | `/api/v1/trustnet/evidence`, `/:id/verify`, `/:id/reject` | Auth (`ADMIN`/`DISPATCHER` decide) | Implemented | No |
| `POST` | `/api/v1/trustnet/resources/:id/suspend`, `/reinstate`, `/freshness/sweep` | `ADMIN` (`DISPATCHER` sweep) | Implemented | No |
| `GET` / `POST` | `/api/v1/trustnet/shifts/my-active`, `/:shiftId`, `/:shiftId/check-in`, `/:shiftId/report-issue` | `AMBULANCE_CREW` / `ADMIN` (`GET /:shiftId` lacks role guard!) | Implemented | Yes (`OneTapShiftCheckInCard.tsx`) |
| `GET` | `/api/v1/trustnet/hospitals/:hospitalId/trust-history` | `DISPATCHER`/`HOSPITAL`/`CLINICIAN`/`ADMIN` | Implemented | No |
| `ALL` | `/emergencies`, `/patients`, `/fleet`, `/allocation`, `/tracking`, `/routing`, `/hospitals`, `/referrals`, `/clinicians`, `/sync`, `/notifications`, `/analytics` | Auth fail-closed | `501` Stubs | No |
