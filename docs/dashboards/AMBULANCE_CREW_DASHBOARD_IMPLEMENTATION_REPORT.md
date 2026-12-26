# LIFELINE GRID — Ambulance Crew Dashboard Implementation Report

**Workspace:** `/ambulance/*` (`Ambulance Crew Dashboard`)  
**Visual Reference:** Uploaded reference image (`media_1798215232888_945fd04c.jpg`)  
**Scope Rule:** Strictly scoped to the **Ambulance Crew Dashboard** and its minimal crew-scoped backend API module. No modifications or regressions were introduced to the Public Website, Patient, Dispatcher, Hospital, Clinician, or Admin dashboards.  
**Git Safety:** Changes remain local and uncommitted (no `git commit` or `git push` performed).

---

## 1. Existing Components & Infrastructure Reused
- Authentication & RBAC context: `AuthContext`, `ProtectedRoute`, `requireAuth`, `requireRoles('AMBULANCE_CREW')`, `requireCsrf`.
- Real-time stream & fallback hook: `frontend/src/hooks/useMissionSse.ts` (authenticated SSE with bounded exponential backoff, event deduplication, offline detection, and automatic polling fallback).
- Health readiness service: `frontend/src/services/health.service.ts` (`fetchReadiness`).
- Existing mission lifecycle service (`frontend/src/services/mission-lifecycle.service.ts`): `acknowledgeMissionApi`, `transitionMissionApi`, `escalateMissionApi`, `recordArrivalApi`, `initiateHandoverApi`.
- Existing TRUSTNET shift service (`frontend/src/services/trustnet.service.ts`): `submitOneTapCheckInApi`, `reportShiftIssueApi`.
- Existing photorealistic visual assets in `frontend/public/assets/dispatcher/`:
  - `dark-city-map.jpg` (dark navy/cyan map backdrop)
  - `ambulance-3d.jpg` (Crew & Vehicle unit render)
- Existing Prompt 13 / 13A design tokens (`Manrope`, `DM Sans`, `IBM Plex Mono`, brand cyan/teal/navy palette, WCAG 2.2 AA contrast targets).

## 2. New Frontend Components Created
- `frontend/src/styles/crew-dashboard.css` — Scoped strictly under `.lg-crew-shell`.
- `frontend/src/services/crew.service.ts` — Typed API client for `/fleet/me/workspace` and `/fleet/me/missions/:missionId/notes`.
- `frontend/src/components/crew/CrewSidebar.tsx` — Fixed collapsible left rail (mobile drawer below `lg`) with glowing medical-plus brand mark and 7 dedicated sections.
- `frontend/src/components/crew/CrewTopBar.tsx` — `Ambulance Crew Dashboard` header, real connection state pill (`Connected` / `Reconnecting` / `Offline` / `Data unavailable`), local timezone clock (`Asia/Calcutta` in local run via `Intl.DateTimeFormat().resolvedOptions().timeZone`), neutral `Weather unavailable` pill, crew/unit dropdown (`Switch Workspace` + `Sign Out`), `relative z-30` stacking context.
- `frontend/src/components/crew/CrewMissionAndPatientCards.tsx` — Prominent `ACTIVE MISSION` card (with dedicated **`No Active Mission`** empty state) and authorized minimal `Patient Overview` card.
- `frontend/src/components/crew/CrewBodyAndVitalsPanel.tsx` — Neutral cyan human-body outline (**`NEUTRAL OUTLINE · No diagnostic markers loaded`**) and honest `Vital Signs` card (**`Live device data unavailable`**).
- `frontend/src/components/crew/CrewMissionMapPanel.tsx` — Dark-city `Mission Route & Map` panel with `2D` / `List` view toggle (no fake 3D toggle), zoom `+`/`-`/`Reset` controls, `SIMULATED` provenance badge, schematic route line, hospital callout, and honest road-routing/traffic fallback notice.
- `frontend/src/components/crew/CrewBottomRow.tsx` — Canonical `Mission Timeline` (`Assigned` → `Ack` → `En Route` → `On Scene` → `Transport` → `Hospital` → `Handover` → `Done`) with live backend state-transition buttons, `Crew & Vehicle` card with embedded TRUSTNET One-Tap Shift Check-In (*"Is this ambulance stocked and ready?"* → **YES — Ready** / **NO — Issue**), and `Quick Actions`.
- `frontend/src/pages/AmbulanceDashboardPage.tsx` — Code-split page (`65.81 kB` / `15.07 kB` gzip) connecting all 7 views and modals (**Report Vehicle Issue**, **Escalate Active Mission**, **In-App Control/Support Messaging**).

## 3. Backend Endpoints Reused
- `POST /api/v1/missions/:missionId/acknowledge`
- `POST /api/v1/missions/:missionId/transitions`
- `POST /api/v1/missions/:missionId/escalations`
- `POST /api/v1/missions/:missionId/arrival`
- `POST /api/v1/missions/:missionId/handover/initiate`
- `GET /api/v1/missions/:missionId/stream` (SSE)
- `POST /api/v1/trustnet/shifts/:shiftId/check-in`
- `POST /api/v1/trustnet/shifts/:shiftId/report-issue`
- `GET /api/v1/health/ready`

## 4. New Backend Endpoints Added (Minimal Addition — Zero Duplicate Tables)
- **Created:** `backend/src/modules/fleet/crew.routes.ts` (mounted at `/api/v1/fleet` in `backend/src/routes/v1.ts`; `fleet` updated to `implemented` in `backend/src/modules/index.ts`):
  - `GET /api/v1/fleet/me/workspace` — Tenant- and assignment-scoped crew profile, team roster, assigned ambulance, TRUSTNET passport, active shift, open unit issues, active assigned mission (`CARE_TEAM`/`PATIENT_VISIBLE` notes & events only — never `INTERNAL_DISPATCH`), notifications, and honest `integrations` flags.
  - `POST /api/v1/fleet/me/missions/:missionId/notes` — CSRF-protected append-only care-team message / support request / handover note stored in existing `mission_notes` + `audit_events`, verifying crew assignment (`403 CREW_NOT_ASSIGNED` otherwise).
- **Created:** `backend/tests/crew-workspace.test.ts` (RBAC `401`/`403`, CSRF `403`, unit/team/TRUSTNET payload, honest integration flags, and foreign-mission rejection `403`).

## 5. Database Changes
- **None.** Reused existing tables: `crew_members`, `ambulance_crews`, `ambulances`, `ambulance_types`, `ambulance_operators`, `ambulance_service_zones`, `ambulance_location_history`, `ambulance_assignments`, `crew_shift_records`, `trustnet_passports`, `operational_issues`, `care_missions`, `emergency_requests`, `incident_categories`, `incident_location_records`, `patient_profiles`, `referral_requests`, `hospitals`, `mission_events`, `mission_notes`, `mission_exceptions`, `referral_handover_records`, `notification_records`, `audit_events`.

## 6. Implemented Navigation Sections (7/7 Real Dedicated Views)
1. **Field Home** — Reference-inspired multi-panel operational overview.
2. **Active Mission** — Full mission metadata, pickup/destination/handover details, and auditable event timeline.
3. **Navigation** — Full-height interactive `Mission Route & Map` view (`2D` & `List`, zoom controls, provenance labels).
4. **Patient Info** — Assigned-mission-only coordination profile with explicit `Not recorded` indicators for absent clinical fields.
5. **Communication** — In-app dispatcher/control & support messaging, message history, and notifications history with explicit external delivery unavailability notice.
6. **Health Kit** — Provenance-separated view distinguishing verified coordination fields vs unavailable clinical sources (non-diagnostic).
7. **Settings** — Crew profile, assigned unit, TRUSTNET shift status, and transparent external integration status list.

## 7. Implemented Mission Workflows
- Acknowledge assignment (`acknowledgeMissionApi`).
- Transition states (`EN_ROUTE_TO_PATIENT`, `ON_SCENE`, `EN_ROUTE_TO_HOSPITAL`) with `expectedVersion` optimistic concurrency protection.
- Confirm arrival at receiving hospital (`recordArrivalApi`).
- Initiate handover (`initiateHandoverApi`).
- Escalate active mission with structured reason and observation (`escalateMissionApi`).
- Append in-app control messages, support requests, and handover notes (`sendCrewMissionNoteApi`).

## 8. TRUSTNET Integration
- Displays live `trustnet_passports.verification_status` badge on the `Crew & Vehicle` card and `Settings`.
- Embedded One-Tap Shift Check-In (*"Is this ambulance stocked and ready?"*):
  - **YES — Ready** calls `POST /api/v1/trustnet/shifts/:shiftId/check-in` and refreshes expiry timestamp (`Check-in valid until HH:MM`).
  - **NO — Issue** opens the structured modal (`issueCategory`, `severity`, `explanation`) calling `POST /api/v1/trustnet/shifts/:shiftId/report-issue`.

## 9. Map & Routing Capabilities
- Reuses photorealistic dark-city backdrop with genuine **`2D` / `List`** toggle and **`+` / `-` / `Reset`** zoom controls.
- Explicitly badges simulated coordinates **`SIMULATED`** / **`SIMULATION`** and Haversine/uncomputed ETAs **`SIMULATED ETA`** / **`ETA unavailable`**.
- **Does NOT fabricate** live GPS, road closures, turn-by-turn directions, traffic conditions, or a fake `3D` button.

## 10. Real-Time Update Behavior
- Subscribes to `/api/v1/missions/:missionId/stream` via `useMissionSse` with bounded backoff and deduplication.
- Automatically falls back to authenticated polling (`60s` while SSE is healthy, `25s` otherwise) and surfaces `Connected`, `Reconnecting`, `Offline`, or `Data unavailable` truthfully in the top bar.

## 11. Security & Permission Checks
- Strict `requireAuth` + `requireRoles('AMBULANCE_CREW')` on `/api/v1/fleet/me/*`.
- Strict assignment ownership check before inserting mission notes (`403 CREW_NOT_ASSIGNED`).
- CSRF validation (`requireCsrf`) enforced on all mutation endpoints.
- `INTERNAL_DISPATCH` notes are explicitly excluded from crew queries.
- Patient view strictly scoped to the assigned mission only; unrelated patient records cannot be queried.
- Automated audit logging into `audit_events` for crew notes, support requests, escalations, and check-ins.

## 12. Screenshots & Visual Comparison
Captured and visually inspected post-fix:
- `test-results/ambulance-final-1440.png` (desktop full-page — crisp match to reference composition)
- `test-results/ambulance-final-1280.png` (laptop full-page — zero overlap/clipping)
- `test-results/ambulance-final-768.png` (tablet portrait — clean single-column flow)
- `test-results/ambulance-final-320.png` (narrow mobile — zero horizontal overflow, large touch targets)

### Issues Caught & Fixed During Verification
1. **Header dropdown stacking (`Playwright` catch):** `<header>` lacked `relative z-30`, allowing `<main>` cards to intercept clicks on `Sign Out`. Fixed in `CrewTopBar.tsx`.
2. **Timeline label overlap at `1280px`:** Shortened step labels and changed grid to `grid-cols-4 gap-x-2 gap-y-3 2xl:grid-cols-8` in `CrewBottomRow.tsx`.
3. **Neutral body-outline ellipse glow alignment:** Moved the radial glow inside the SVG wrapper so it sits directly beneath the figure's feet.
4. **Demo suffix cleanup:** Stripped `[DEMO]` from pickup labels in `CrewMissionAndPatientCards.tsx` and `CrewMissionMapPanel.tsx`.

## 13. Test Results
| Check | Command | Result |
|---|---|---|
| TypeScript typecheck (backend + frontend) | `npm run typecheck` | **PASS** |
| Production build (backend + frontend) | `npm run build` | **PASS** (`vite build` `1.79s`) |
| Unit & integration suite | `npm test` | **PASS — 20/20 files · 84/84 tests** (`20.34s`) |
| Live backend readiness | `GET /api/v1/health/ready` | **PASS** (`READY_OK: connected`) |
| Playwright E2E + `axe-core` WCAG 2.2 AA | `npx playwright test --reporter=list` | **PASS — 7/7 tests** (`41.1s`) · `0` critical / `0` serious violations |
| Interactive 7-view & 6-viewport audit | Headless Chrome (`1440`, `1280`, `1024`, `768`, `375`, `320px`) | **PASS** — `listVisible: true`, `overflow: false` on all 7 views & all 6 viewports |
| Crew load timing | Playwright pilot UAT | **`1096 ms`** |

## 14. Known Errors
- Pre-login `401 (Unauthorized)` browser console messages from the existing app-wide `/auth/me` session probe before sign-in (expected repo-wide behavior). No runtime or JS errors on `/ambulance`.

## 15–17. Incomplete Features, Reasons & External Dependencies
| Feature | Status | Reason Category | Details |
|---|---|---|---|
| Live vehicle GPS & speed telemetry | Unavailable | Missing hardware integration | No AVL/GPS hardware feed connected; locations & speed show `Live GPS off` / `SIMULATION`. |
| Live vital-signs monitoring | Unavailable | Missing hardware integration | No bedside/wearable monitor gateway connected; shows `Live device data unavailable`. |
| Live road routing, turn-by-turn & traffic | Unavailable | Missing external provider / credentials | No OSRM/Mapbox/Google routing key configured; fallback `2D`/`List` map & `SIMULATED ETA` preserved. |
| Interactive 3D city map engine | Omitted | Deliberately deferred | No WebGL/Three.js 3D routing layer integrated on `/ambulance`; only genuine `2D` & `List` toggles are rendered. |
| Weather widget | Unavailable | Missing external provider | No weather API configured; displays neutral `Weather unavailable` pill. |
| External SMS / voice / email / push | Unavailable | Missing credentials / provider | In-app messaging & notifications work; external dispatch is honestly marked unavailable. |
| EHR / ABDM patient clinical record (Age, Blood Group, Allergies, Meds) | Unavailable | Missing external provider / minimal DB scope | Displays `Not recorded` explicitly so crews never assume negative findings. |

## 18. Recommended Next Steps
- Review & optionally commit the local Patient, Dispatcher, Hospital, Clinician, and Ambulance Crew dashboard changes when ready.
- Proceed to **Admin Dashboard** redesign/polish if desired (not started here per strict scope).
- When pilot credentials/hardware become available, connect live routing, GPS, vitals telemetry, weather, and SMS/push adapters behind the existing provider boundaries.
