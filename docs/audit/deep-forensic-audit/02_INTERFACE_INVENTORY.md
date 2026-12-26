# 02 — Interface Inventory

**Status:** `VERIFIED` via `frontend/src/routes/AppRouter.tsx` and `frontend/src/pages/`.

Lifeline Grid implements **7 distinct primary interfaces** (1 public website + 6 independent, server-authorized role workspaces) plus utility/status routes.

---

## 1. Public & Utility Routes (`PublicLayout`)

| Route | Component | Access | Purpose | Status |
|---|---|---|---|---|
| `/` | `LandingPage.tsx` (713 lines) | Public | Dark-themed marketing/entry page, live `/api/v1/public/stats`, 6 workspace entry cards | `VERIFIED` |
| `/intake` | `EmergencyIntakePage.tsx` (254 lines) | Public (rate-limited) | Emergency intake request submission | `VERIFIED` |
| `/family-status` | `FamilyStatusPage.tsx` (198 lines) | Public (token/ref gated) | Privacy-preserving family status lookup | `VERIFIED` |
| `/style-guide` | `StyleGuidePage.tsx` (156 lines) | Public | Design tokens & UI showcase | `VERIFIED` |
| `/login` | `LoginPage.tsx` (181 lines) | Public | Email/password sign-in + demo reference accounts list | `VERIFIED` (**Defect:** ignores `?workspace=` query param) |
| `/select-workspace` | `WorkspaceSelectorPage.tsx` (82 lines) | Authenticated | Multi-role workspace chooser | `VERIFIED` |
| `/access-denied` | `StatusPages.tsx` (89 lines) | Public | RBAC denied state | `VERIFIED` |
| `/unauthorized` | `StatusPages.tsx` | Public | Unauthenticated state | `VERIFIED` |
| `/pending-approval` | `StatusPages.tsx` | Public | Pending org/account approval | `VERIFIED` |
| `/suspended` | `StatusPages.tsx` | Public | Suspended account notice | `VERIFIED` |
| `*` | `NotFoundPage.tsx` (19 lines) | Public | 404 fallback | `VERIFIED` |

---

## 2. Six Independent Role-Based Workspaces (`ProtectedRoute`)

| Workspace | Route Pattern | Page Component | Lines | Required Role / Gate | Primary Theme & Sub-Views | Status |
|---|---|---|---|---|---|---|
| **Patient / Caller** | `/patient/*` | `PatientDashboardPage.tsx` | `322` | `PATIENT` | Light clinical aqua; overview, emergency request, records, nearby hospitals, emergency contacts, notifications, settings | `VERIFIED` |
| **Dispatcher** | `/dispatcher/*` | `DispatcherDashboardPage.tsx` | `348` | `DISPATCHER` | Dark navy command center; KPIs, active incidents, Tricity operations map, eligibility-first recommendations, hospital capacity, fleet, TRUSTNET | `VERIFIED` |
| **Ambulance Crew** | `/ambulance/*` | `AmbulanceDashboardPage.tsx` | `765` | `AMBULANCE` | Dark midnight field UI; 7+1 views including TRUSTNET One-Tap Shift Check-In, active mission, crew clinical coordination panel, `2D`/`List` map | `VERIFIED` |
| **Hospital** | `/hospital/*` | `HospitalDashboardPage.tsx` | `461` | `HOSPITAL` | Dark clinical ops; floor/ED capacity, incoming ambulances, referrals, beds/ICU/departments, resources, activity, TRUSTNET badge | `VERIFIED` |
| **Clinician** | `/clinician/*` | `ClinicianDashboardPage.tsx` | `601` | `CLINICIAN` | Dark clinical intelligence; 11 dedicated views, `ClinicianReviewPanel`, educational body-system schematic, `VITALIS CHECK` non-AI summary, SSE updates | `VERIFIED` |
| **Super Admin** | `/admin/*` | `AdminDashboardPage.tsx` | `336` | `ADMIN` | Dark Nexus Command Center; 19 categorized sidebar views across 6 groups, Tricity 2D/List network overview, org verification, audit logs & CSV export | `VERIFIED` |

---

## 3. Orphaned / Unrouted Page Components (`VERIFIED`)

| File | Lines | Status | Evidence |
|---|---|---|---|
| `frontend/src/pages/WorkspaceShellPage.tsx` | `364` | **DEAD / ORPHANED** | Lazily declared in `AppRouter.tsx:30-31`, never rendered in any `<Route>` |
| `frontend/src/pages/PortalScaffoldPage.tsx` | `68` | **DEAD / ORPHANED** | Zero imports anywhere in `frontend/src/` |

---

## 4. API-Only Surfaces (`backend/src/routes/v1.ts`)

- `GET /api/v1/health` (public)
- `GET /api/v1/modules` (public catalogue — **minor drift:** missing `/coordination` and `/command-centre`)
- `GET /api/v1/public/stats` (public synthetic demo counts)
- `POST /api/v1/public/...` (intake & family lookup)
