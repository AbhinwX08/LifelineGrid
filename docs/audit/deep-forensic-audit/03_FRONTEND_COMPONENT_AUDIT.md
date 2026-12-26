# 03 — Frontend Component Audit

**Status:** `VERIFIED` via direct file inspection and `grep` checks.

---

## 1. Root & Shell Architecture

| Component | Path | Finding | Status |
|---|---|---|---|
| `App` | `frontend/src/App.tsx` | Wraps `ErrorBoundary` → `AuthProvider` → `AppRouter`. Clean composition. | `VERIFIED` |
| `ErrorBoundary` | `frontend/src/components/ui/ErrorBoundary.tsx` | Catches render errors, shows reload CTA, logs via `console.error` only (no external APM/Sentry sink). | `VERIFIED` |
| `AppRouter` | `frontend/src/routes/AppRouter.tsx` | Uses `React.lazy` + `Suspense` for code splitting. **Defect:** unused lazy import `WorkspaceShellPage` at lines 30–31. | `VERIFIED` |
| `PublicLayout` | `frontend/src/layouts/PublicLayout.tsx` | Dark public shell for `/`, light inner wrapper preserved for `/login`, `/intake`, `/family-status`, `/style-guide`. | `VERIFIED` |
| `PortalLayout` | `frontend/src/layouts/PortalLayout.tsx` | **DEAD / ORPHANED** — zero consumers in `frontend/src/`. Imports legacy `AppHeader` and `AppFooter`. | `VERIFIED` |

---

## 2. Newly Audited Functional Defects in Frontend Components

### 2.1 `LoginPage.tsx` Ignores `?workspace=` Query Parameter (`VERIFIED` — P2)
- `frontend/src/pages/LandingPage.tsx` lines `90, 100, 110, 120, 130, 141` link to `/login?workspace=PATIENT|DISPATCHER|AMBULANCE|HOSPITAL|CLINICIAN|ADMIN`.
- `frontend/src/pages/LoginPage.tsx` (lines 1–181 inspected) never reads `useSearchParams()` or highlights the chosen workspace card/role hint.
- **Security note:** Server-side RBAC remains authoritative and unaffected; this is purely a UX expectation mismatch.

### 2.2 Raw `<a href="/api/v1/admin/audit/export">` Download Link (`VERIFIED` — P2)
- `frontend/src/components/admin/AdminEcosystemViews.tsx:434` renders:
  ```tsx
  <a href="/api/v1/admin/audit/export" ...>Export Redacted CSV</a>
  ```
- Same pattern exists in legacy `frontend/src/components/admin/AdminGovernancePanel.tsx:223`.
- **Impact:** Works in Vite `dev` mode (`server.proxy` proxies `/api` to `http://127.0.0.1:4000`), **breaks** under Vite `preview` (`localhost:4173`) or split-origin deployments without a reverse proxy because `frontend/vite.config.ts:18-21` defines no `preview.proxy`. Should use `http-client` / configured `API_BASE_URL` or fetch-to-Blob download with credentials.

### 2.3 Hardcoded Legacy Permission Check in Orphaned Shell (`VERIFIED` — P2)
- `frontend/src/pages/WorkspaceShellPage.tsx:244-245` checks only `'referral:review'` (ignoring `'referral.review'`). Currently unreachable because `WorkspaceShellPage` is unrouted, but should be removed or updated with the dual-permission cleanup.

---

## 3. Shared & Domain Component Directories (`VERIFIED`)

| Area | Directory / Key Files | Notes |
|---|---|---|
| Admin | `frontend/src/components/admin/` (`AdminSidebar`, `AdminTopBar`, `AdminNetworkOverview`, `AdminOverviewBottom`, `AdminEcosystemViews`, dead `AdminGovernancePanel`) | 19 views; `AdminGovernancePanel.tsx` (278 lines) only referenced by dead `WorkspaceShellPage.tsx:15,269`. |
| Clinician | `frontend/src/components/clinician/` | Includes `ClinicianReviewPanel.tsx` (resolves `AUDIT-ERR-01`). |
| Ambulance Crew | `frontend/src/components/crew/` | Includes `CrewClinicalCoordinationPanel.tsx` (shared crew↔clinician coordination). |
| Dispatcher | `frontend/src/components/dispatcher/` | Operational map, active incidents, recommendation panel. |
| Hospital | `frontend/src/components/hospital/` | Capacity, departments, incoming arrivals, referrals. |
| Patient | `frontend/src/components/patient/` | Overview, contacts, nearby hospitals, mission tracker. |
| Shared | `frontend/src/components/shared/` | Includes `ClinicalPacketBadge.tsx`. |
| Map (Legacy) | `frontend/src/components/map/MapViewportPlaceholder.tsx` | **DEAD / ORPHANED** — zero consumers. |
| Layout (Legacy) | `frontend/src/components/layout/AppHeader.tsx` (76 lines), `AppFooter.tsx` (57 lines) | Only referenced by dead `PortalLayout`. |

---

## 4. Code Quality Signals (`VERIFIED`)

- `0` TypeScript `: any` annotations across `frontend/src/`.
- `0` `TODO`/`FIXME`/`@ts-ignore`/`@ts-nocheck` comments.
- `0` `console.log(` calls in `frontend/src/`.
- **`0` frontend unit tests** (no Vitest / React Testing Library test files inside `frontend/`).
- Dedicated per-dashboard CSS files cleanly isolate each interface's visual identity (`patient-dashboard.css`, `dispatcher-dashboard.css`, `hospital-dashboard.css`, `clinician-dashboard.css`, `crew-dashboard.css`, `admin-dashboard.css`, `public-website.css`).
