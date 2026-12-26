# 14 — Documentation and Deployment Audit

**Status:** `VERIFIED` via repository directory listing and `vite.config.ts`.

---

## 1. Documentation Footprint (`VERIFIED`)

- **Root reports:** `21` Markdown files covering architecture, production readiness, backup/DR, deployment runbook, monitoring/alerting, pilot UAT/scope/approval/training, security hardening, and GitHub upload.
- **`docs/` directory:** Comprehensive structured docs across `architecture/`, `api/`, `database/`, `audits/` (including `prompt-12/`), `dashboards/`, `design/` (`prompt-13/`, `prompt-13b/`), `deployment/`, `datasets/`, `diagrams/`, `mission-lifecycle/`, `trustnet/`, `hospital-referrals/`, `ambulance-recommendation/`, `family-coordination/`, `emergency-intake/`, `location/`, `notifications/`, `realtime/`, `testing/`.
- **Recent uncommitted dashboard reports:** `PATIENT_DASHBOARD_IMPLEMENTATION_REPORT.md`, `DISPATCHER_DASHBOARD_IMPLEMENTATION_REPORT.md`, `docs/audits/HOSPITAL_DASHBOARD_IMPLEMENTATION_REPORT.md`, `docs/audits/CLINICIAN_DASHBOARD_IMPLEMENTATION_REPORT.md`, `docs/dashboards/AMBULANCE_CREW_DASHBOARD_IMPLEMENTATION_REPORT.md`, `docs/dashboards/AMBULANCE_CLINICIAN_INTEGRATION_REPORT.md`, `docs/ADMIN_DASHBOARD_IMPLEMENTATION_REPORT.md`, `docs/PUBLIC_WEBSITE_IMPLEMENTATION_REPORT.md`.

---

## 2. Deployment & Infrastructure Files (`VERIFIED` Present, Runtime `NOT TESTED`)

| File | Status | Verification |
|---|---|---|
| `.github/workflows/ci.yml` | Present (`VERIFIED`) | Remote GitHub Actions run status `UNKNOWN` |
| `infrastructure/docker-compose.yml` | Present (`VERIFIED`) | Runtime `NOT TESTED` (`docker` missing) |
| `infrastructure/nginx/lifeline-grid.conf` | Present (`VERIFIED`) | Syntax check `NOT TESTED` (`nginx` missing) |
| `scripts/backup-postgres.sh` | Present (`VERIFIED`) | Runtime `NOT TESTED` (`pg_dump` missing) |
| `scripts/restore-verify.sh` | Present (`VERIFIED`) | Runtime `NOT TESTED` (`pg_restore` missing) |
| `scripts/check-env.mjs` | Present (`VERIFIED`) | Node script |

---

## 3. Deployment / Preview Configuration Gaps (`VERIFIED`)

1. **`frontend/vite.config.ts:18-21`:** `proxy` is defined ONLY under `server:` (`:5173`), **NOT** under `preview:` (`:4173`). Relative `<a href="/api/v1/...">` links (specifically `AdminEcosystemViews.tsx:434`) fail under standalone Vite preview.
2. **Uncommitted working tree (`62` entries):** Production/GitHub `main` (`0ef53ba`) is severely out of sync with the local workspace containing all 7 redesigned dashboards.
3. **Missing rollback SQL files:** `0000_down.sql` and `0005_down.sql` are missing from `database/migrations/down/`.
