# 15 — Dead Code and Maintainability Audit

**Status:** `VERIFIED` via repository-wide `grep` and line-count inspection.

---

## 1. Confirmed Dead / Orphaned Frontend Files (`VERIFIED`)

| File | Lines | Consumers | Safe Disposition |
|---|---|---|---|
| `frontend/src/pages/WorkspaceShellPage.tsx` | `364` | Unused lazy import in `AppRouter.tsx:30-31` only (never rendered) | Remove lazy import + archive/delete file |
| `frontend/src/components/admin/AdminGovernancePanel.tsx` | `278` | Only imported by dead `WorkspaceShellPage.tsx:15,269` | Remove after confirming no unique logic missing from `AdminEcosystemViews.tsx` |
| `frontend/src/pages/PortalScaffoldPage.tsx` | `68` | Zero imports | Safe to remove |
| `frontend/src/components/map/MapViewportPlaceholder.tsx` | — | Zero imports | Safe to remove |
| `frontend/src/layouts/PortalLayout.tsx` | — | Zero imports | Safe to remove |
| `frontend/src/components/layout/AppHeader.tsx` | `76` | Only imported by dead `PortalLayout.tsx` | Safe to remove with `PortalLayout` |
| `frontend/src/components/layout/AppFooter.tsx` | `57` | Only imported by dead `PortalLayout.tsx` | Safe to remove with `PortalLayout` |

**Note:** Dead `WorkspaceShellPage.tsx` also contains two stale bugs (`referral:review`-only check on lines 244–245) and `AdminGovernancePanel.tsx:223` duplicates the raw `/api/v1/admin/audit/export` link. Removing them eliminates duplicate maintenance surface.

---

## 2. Backend Catalogue Drift & Duplication (`VERIFIED`)

- `backend/src/modules/index.ts` (`PLATFORM_MODULES`) omits two live mounted routers in `backend/src/routes/v1.ts`:
  - `/coordination` (`coordinationRouter`)
  - `/command-centre` (`commandCentreRouter`)
- Dual permission strings (`referral:review` in `seed-core.ts` vs `referral.review` in `seed-auth-extras.ts`) force defensive dual-checks across `clinician.routes.ts`, `clinical-coordination.routes.ts`, and `admin-ecosystem.routes.ts`.

---

## 3. Positive Maintainability Signals (`VERIFIED`)

- `0` `: any` annotations across `backend/src` and `frontend/src`.
- `0` `TODO`/`FIXME`/`@ts-ignore`/`@ts-nocheck`.
- Clean modular domain separation (`11` implemented modules + `2` unlisted routers) and per-dashboard CSS isolation.
- Zero duplicate clinical coordination DB tables (reused existing mission/referral/audit schema).
