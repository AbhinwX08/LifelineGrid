# Admin Governance Architecture & Permissions Matrix

All `/api/v1/admin/*` routes require authentication, `ADMIN` role, and granular server-side permissions:

- `admin.overview.read` — `GET /admin/overview`, `GET /admin/alerts`
- `admin.verifications.manage` — `GET /admin/organizations`, `GET /admin/verifications`, `POST /admin/verifications/:organizationId/decision`
- `admin.trustnet.review` — `GET /admin/trustnet/evidence`
- `admin.audit.read` — `GET /admin/audit`
- `admin.audit.export` — `GET /admin/audit/export` (redacted CSV, logged in `audit_events`)
- `admin.analytics.read` — `GET /admin/analytics/overview`
- `admin.services.read` — `GET /admin/services/health`
- `admin.incidents.manage` — `GET/POST /admin/incidents`, `POST /admin/incidents/:incidentId/status`

Platform admins do not receive unrestricted clinical referral packet access without the separate audited break-glass workflow.
