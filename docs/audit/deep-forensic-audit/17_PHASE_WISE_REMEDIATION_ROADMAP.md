# 17 — Phase-Wise Remediation Roadmap

Each phase is designed as an **independent, bounded remediation prompt** ordered by user impact, risk, and dependency. Do not begin until explicitly authorized.

---

## Prompt 17A — Quick User-Facing & Preview Bug Fixes (**Recommended First**)
- **Addresses:** `DF-01` (P2), `DF-02` (P2), `DF-11` (P3)
- **Scope:**
  1. Replace raw `<a href="/api/v1/admin/audit/export">` in `AdminEcosystemViews.tsx:434` with an authenticated `http-client`/fetch-to-Blob CSV download helper (respects configured API base URL & works on Vite `preview` and split-origin deploys). Optionally add `preview.proxy` in `frontend/vite.config.ts` for local parity.
  2. Read `useSearchParams().get('workspace')` in `LoginPage.tsx` to display a clear, non-authoritative contextual banner highlighting the requested role (while keeping server-side RBAC authoritative).
  3. Suppress/avoid noisy unauthenticated `/auth/me` console `401` on public/login loads if feasible without weakening session checks.
- **Verification:** `npm run typecheck`, `npm run build`, Playwright E2E check on `:4173` confirming CSV download returns `200` and `/login?workspace=CLINICIAN` displays role context.

## Prompt 17B — Dead Code Removal & API Catalogue Reconciliation
- **Addresses:** `DF-03` (P2), `DF-10` (P2)
- **Scope:**
  1. Confirm no unique functionality remains in `AdminGovernancePanel.tsx` / `WorkspaceShellPage.tsx` vs `AdminEcosystemViews.tsx`.
  2. Remove unused lazy import from `AppRouter.tsx:30-31` and delete/archive orphaned files (`WorkspaceShellPage.tsx`, `AdminGovernancePanel.tsx`, `PortalScaffoldPage.tsx`, `MapViewportPlaceholder.tsx`, `PortalLayout.tsx`, `AppHeader.tsx`, `AppFooter.tsx`).
  3. Register `/coordination` and `/command-centre` in `PLATFORM_MODULES` (`backend/src/modules/index.ts`).
- **Verification:** `npm run typecheck`, `npm run build` (verify smaller/cleaner chunk list), `GET /api/v1/modules`, `npm test`.

## Prompt 17C — Normalize Dual Permission Naming (`AUDIT-ERR-04`)
- **Addresses:** `DF-04` (P2)
- **Scope:**
  1. Pick one canonical separator (`referral:review` recommended to match `seed-core.ts`) across `seed-auth-extras.ts`, migrations/re-seed script, backend checks, and admin matrix UI.
  2. Provide an idempotent migration/backfill for existing databases before removing the legacy alias.
- **Verification:** Reset/seed DB, run `clinician-workspace.test.ts`, `clinical-coordination.test.ts`, and `admin-ecosystem.test.ts`.

## Prompt 17D — Database Rollback Completeness & Scheduled Expiry Sweeps
- **Addresses:** `DF-07` (P2), `DF-09` (P2)
- **Scope:**
  1. Add `database/migrations/down/0000_down.sql` and `0005_down.sql` (explicitly guarded/documented for extension safety).
  2. Add an optional, graceful-shutdown-aware background interval worker (configurable via env, disabled in tests if desired) invoking `sweepExpiredPassports` and `sweepExpiredReferrals`.
- **Verification:** Full up→down→up migration test (PGlite + native PG in CI when Docker available), unit test confirming expiry sweep triggers on schedule.

## Prompt 17E — Multi-Instance Horizontal Scaling Readiness
- **Addresses:** `DF-05` (P2), `DF-06` (P2)
- **Scope:**
  1. Introduce optional Redis adapter for `express-rate-limit` stores and `missionOutboxBus` / `trustnetEventBus` pub/sub when `REDIS_URL` is configured, keeping safe single-instance fallback when absent.
- **Verification:** Single-instance regression tests + Docker Compose multi-replica verification in CI/staging.

## Prompt 17F — Frontend Unit Testing & Observability Sink
- **Addresses:** `DF-08` (P2), `DF-13` (P3)
- **Scope:**
  1. Add Vitest + React Testing Library in `frontend/` covering `LoginPage`, `ErrorBoundary`, `AdminEcosystemViews` CSV download, `ProtectedRoute`, and core coordination panels.
  2. Wire pluggable error-reporting interface into `ErrorBoundary` and backend global error handler (no-op unless DSN configured).
- **Verification:** `npm test` runs backend + frontend unit tests cleanly.

## Prompt 17G — Release Checkpoint & External Infra Validation
- **Addresses:** `DF-12` (P3) + `NOT TESTED` items
- **Scope:**
  1. Review and commit/push the 62 dirty working-tree entries on a clean release branch (only when explicitly instructed by user).
  2. Run Docker Compose, native PostgreSQL 16 + PostGIS 3.4, backup/restore verification, Nginx config check, and `k6` load tests in a host/CI environment with those binaries installed.
  3. Onboard external providers (SMS/email, routing, maps, APM) when credentials and legal/clinical approvals are supplied.
