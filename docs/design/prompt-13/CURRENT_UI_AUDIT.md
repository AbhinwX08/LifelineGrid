# Prompt 13 — Current UI Audit

**Date:** 2026-12-25
**Scope:** Complete frontend audit of `/Users/abhinavupadhyay/Documents/LIFELINE_GRID/frontend/src/` prior to Prompt 13 transformation.

## Route-to-Component Inventory

| Route | Page / Shell | Primary Components | Backend Dependencies |
|---|---|---|---|
| `/` | `LandingPage.tsx` | `AppHeader`, `AppFooter`, `MapViewportPlaceholder`, `StatusBadge` | `GET /api/v1/health/ready` |
| `/intake` | `EmergencyIntakePage.tsx` | `PublicLayout` | `POST /api/v1/public/intake`, `GET /api/v1/public/emergency-contacts` |
| `/family-status` | `FamilyStatusPage.tsx` | `PublicLayout` | `GET /api/v1/public/family/status`, `POST /api/v1/public/family/requests` |
| `/login` | `LoginPage.tsx` | `PublicLayout`, `AuthContext` | `POST /api/v1/auth/login` |
| `/select-workspace` | `WorkspaceSelectorPage.tsx` | `ProtectedRoute` | `AuthContext` |
| `/patient/*` | `WorkspaceShellPage.tsx` | `MissionOperationsPanel` | `/api/v1/missions`, `/api/v1/workspaces/patient` |
| `/dispatcher/*` | `WorkspaceShellPage.tsx` | `TricityCommandCentre`, `TricityOperationsMap`, `MissionOperationsPanel`, `RecommendationPanel`, `DispatcherFamilyRequestsPanel`, `DispatcherReferralPanel`, `TrustnetPassportPanel` | `/api/v1/command-centre/*`, `/api/v1/missions/*`, `/api/v1/coverage/*`, `/api/v1/family-referrals/*`, `/api/v1/trustnet/*` |
| `/ambulance/*` | `WorkspaceShellPage.tsx` | `MissionOperationsPanel`, `OneTapShiftCheckInCard` | `/api/v1/missions/*`, `/api/v1/trustnet/*` |
| `/hospital/*` | `WorkspaceShellPage.tsx` | `HospitalIncomingReferralsPanel`, `TrustnetPassportPanel` | `/api/v1/hospitals/*`, `/api/v1/referrals/*`, `/api/v1/trustnet/*` |
| `/clinician/*` | `WorkspaceShellPage.tsx` | `WorkspaceShellPage` overview snapshot | `/api/v1/workspaces/clinician` |
| `/admin/*` | `WorkspaceShellPage.tsx` | `AdminGovernancePanel`, `TrustnetPassportPanel` | `/api/v1/admin/*`, `/api/v1/trustnet/*` |

## Key Visual Gaps Identified
1. **Landing page hero** was a plain white box with prototype wording instead of a bold, trustworthy emergency-platform hero with prominent `112`/`108` call actions and an architectural ecosystem flow diagram.
2. **Command Centre KPIs** rendered as 11 uniform flat boxes without grouping, semantic left-accent hierarchy, or real database-backed visual distribution charts (`DataBarChart`).
3. **Reusable UI primitives** lacked shared `KpiCard`, `SectionHeader`, `EmptyState`, `ErrorBanner`, and accessible `DataBarChart` components.
4. **Header & Footer** lacked quick access to `Emergency Intake` and `112`/`108` guidance, and subtle restrained motion/elevation tokens were missing.
5. **All backend connections** are healthy and verified (`67/67` tests) — zero API or DB changes allowed in Prompt 13.
