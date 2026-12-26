# FRONTEND AND UI/UX AUDIT — All Seven Interfaces

**Date:** 2026-12-26  
**Live Server Audited:** `http://localhost:4000` (single-origin production Vite bundle)  
**Brand Palette:** Midnight `#101C2C`, Navy `#172A40`, Deep Blue `#203C56`, Teal `#00A99D`, Bright Teal `#23C7B7`, Pale Teal `#DDF5F1`, Ivory `#F7F8F5`, White.

---

## 1. Live Rendered Typography & Geometry Measurements (`1280×800`)

Measured directly in headless Google Chrome on `http://localhost:4000` after the recent readability upgrade:

| Interface | `html` Font Size | `body` Font Size | `h1` Font Size | Visible Elements `< 12px` | Unclipped Right Overflow |
|---|---:|---:|---:|---:|---:|
| **Public Website (`/`)** | `16.5px` | `16.5px` | `54px` | `61` | `0` |
| **Patient (`/patient`)** | `16.5px` | `16.5px` | `20.625px` | `25` | `0` |
| **Dispatcher (`/dispatcher`)** | `16.5px` | `16.5px` | `21px` | `109` | `0` |
| **Ambulance Crew (`/ambulance`)** | `16.5px` | `16.5px` | `18.5625px` | `63` | `0` |
| **Hospital (`/hospital`)** | `16.5px` | `16.5px` | `18.5625px` | `52` | `0` |
| **Clinician (`/clinician`)** | `16.5px` | `16.5px` | `18.5625px` | `68` | `0` |
| **Admin (`/admin`)** | `16.5px` | `16.5px` | `18.5625px` | `64` | `0` |

### Key UI/UX Diagnosis (`FA-004`, **P2**)
1. **Why `25–109` elements remain `< 12px`:** In `frontend/src/styles/index.css`, the desktop micro-text override (`@media (min-width: 1200px)`) targets `main :is(p, td, th, li, label, input, select, textarea)` — omitting **`<span>`** elements (badges, timestamps, status labels, mission-stage pills) and omitting `<header>`/`<aside>`/`<footer>` outside `<main>`.
2. **Compressed dashboard `<h1>` hierarchy:** TopBar headings on Ambulance, Hospital, Clinician, and Admin render at **`18.5625px`**, only `2.06px` (`+12.5%`) above `16.5px` body copy. Target range should be `22px–24px` (`text-xl`–`text-2xl`) in TopBars while keeping height balanced.
3. **Body text and form usability:** Base body copy (`16.5px`), `LoginPage` inputs (`min-h-[44px]`), submit buttons (`min-h-[46px]`), `ErrorBanner` retry buttons (`min-h-[38px]`), and table line-height (`1.45`) are now crisp and comfortable.

---

## 2. Per-Interface Functional & Visual Review

| Interface | Key Components Audited | Classification | Honest Disclosures & Gaps |
|---|---|---|---|
| **1. Patient** | `PatientDashboardPage.tsx`, `PatientHeroSection`, `PatientHealthOverviewCard`, `PatientNearbyHospitalsCard`, `PatientSubViews.tsx` | **WORKING (DEMO)** | Vitals honestly show `—` (`Wearable vitals integration is not connected`). Contacts CRUD, profile edit, nearby hospitals (`straight-line`), `/intake`, and `/family-status` work. External EHR/medications/appointments marked unavailable. |
| **2. Dispatcher** | `DispatcherDashboardPage.tsx`, `DispatcherDarkMapPanel`, `DispatcherRecommendationCard`, `OperationalTrends`, `TricityCommandCentre` | **WORKING (DEMO)** | Map labeled `SIMULATED LOCATION`. Recommendation evaluate/accept, Zone Coverage Guard table, and `PeakChart` real DB trends work. `109` visible `<12px` spans (`FA-004`). |
| **3. Ambulance Crew** | `AmbulanceDashboardPage.tsx`, `CrewBodyAndVitalsPanel`, `CrewBottomRow`, `CrewClinicalCoordinationPanel` | **WORKING (DEMO)** | Neutral silhouette with `No diagnostic markers loaded` and `Offline` vitals. One-tap YES/NO shift check-in, issue reporting, mission transitions, escalation, and care-team notes work. |
| **4. Hospital** | `HospitalDashboardPage.tsx`, `HospitalCampusVisual`, `HospitalTrustHistoryCard`, `HospitalIncomingReferralsPanel` | **WORKING (DEMO)** | Floor selector labeled `SCHEMATIC ONLY • NOT A LIVE 3D MODEL`. Bed capacity snapshot form persists append-only rows. Incoming referrals accept/decline/clarify work. Primary demo hospital `HOSP-NORTH-02` displays `INSUFFICIENT_HISTORY` (`FA-006`). OR/HMIS admissions honestly marked unintegrated. |
| **5. Clinician** | `ClinicianDashboardPage.tsx`, `ClinicianVitalsAndAiColumn`, `ClinicianLowerPanels`, `ClinicianReviewPanel`, `ClinicianReferralPacketFolder` | **PARTIAL (`FA-002`)** | Vitalis card explicitly states deterministic non-AI record completeness check. Vitals `Sensor Offline`. Notes, clarifications, and Frosted Clinical Referral Packet work. **Defect:** `useMissionSse` triggers `403 FORBIDDEN` on `/missions/:id/stream` (`FA-002`). |
| **6. Admin** | `AdminDashboardPage.tsx`, `AdminNetworkOverview`, `AdminEcosystemViews.tsx`, `AdminActivityTrends` | **WORKING (DEMO)** | All 19 views wired to real DB endpoints. Org verification (`Verify`/`Needs Info`/`Suspend`), incident ack/resolve, audit search, and authenticated CSV export work. Read-only Settings honestly explain env-managed secrets. |
| **7. Public Website** | `LandingPage.tsx`, `PublicHeader.tsx`, `PublicFooter.tsx`, `EmergencyIntakePage.tsx`, `FamilyStatusPage.tsx`, `LoginPage.tsx`, `WorkspaceSelectorPage.tsx` | **WORKING (DEMO)** | Prominent `112`/`108`, working `/intake`, `/family-status`, contextual `/login?workspace=...` with quick-fill demo catalog. Contact form uses `contact-placeholder@configure-domain.example` and only validates locally (`FA-013`). Missing `canonical`, `og:image`, `robots.txt`, `sitemap.xml` (`FA-013`). |

---

## 3. Button, Form & Interactive Element Inventory

| Control / Flow | Interface | Connected API | Persists DB | Status |
|---|---|---|---|---|
| Request Emergency / Open Intake | Public, Patient | `POST /api/v1/public/intake` | Yes | **WORKING** |
| Second-Referral Request | Family Status | `POST /api/v1/public/family/second-referral` | Yes | **WORKING** |
| Emergency Contacts Add/Primary/Delete | Patient | `/patients/me/contacts` | Yes | **WORKING** |
| Profile Update | Patient | `PATCH /patients/me/profile` | Yes | **WORKING** |
| Share Location (Distance) | Patient | Browser Geolocation + `GET /patients/nearby-hospitals` | No (read) | **WORKING** |
| Evaluate & Confirm Dispatch | Dispatcher | `/missions/:id/recommendations/evaluate` + `/accept` | Yes | **WORKING** |
| Map / List View & Layer Toggles | Dispatcher, Admin | Local view state over DB snapshot | No (UI) | **WORKING** |
| Analytics Period Switch (`Weekly`/`Monthly`/`Quarterly`) | Dispatcher, Admin | `GET /command-centre/trends` | No (read) | **WORKING** |
| Shift Readiness YES / NO Issue | Ambulance Crew | `/trustnet/shifts/:id/check-in` & `/report-issue` | Yes | **WORKING** |
| Mission Transitions & Escalation | Ambulance Crew | `/missions/:id/acknowledge`, `/transitions`, `/escalations` | Yes | **WORKING** |
| Care-Team / Support Message | Ambulance Crew | `POST /fleet/me/missions/:id/notes` | Yes | **WORKING** |
| Hospital Floor Overview / Detailed | Hospital | Local schematic state | No (UI) | **SIMULATED (labeled)** |
| Record Capacity Snapshot | Hospital | `POST /hospitals/me/capacity` | Yes | **WORKING** |
| Referral Accept / Decline / Clarify | Hospital | `/referrals/:id/accept\|decline\|request-clarification` | Yes | **WORKING** |
| Add Note / Clarification / Review | Clinician | `/clinicians/packets/:id/notes\|clarification\|review` | Yes | **WORKING** |
| Organization Verify / Needs Info / Suspend | Admin | `POST /admin/verifications/:orgId/decision` | Yes | **WORKING** |
| Incident Ack / Resolve | Admin | `POST /admin/incidents/:id/status` | Yes | **WORKING** |
| Export Redacted CSV | Admin | `GET /admin/audit/export` (`apiGetBlob`) | No (download) | **WORKING** |
| Contact "Validate Enquiry" | Public | None (client-only validation + honest disclosure) | No | **SIMULATED (honest)** |
| Password Reset / Change / Invite Accept | None | Backend exists (`auth.routes.ts`) | — | **NOT IMPLEMENTED IN UI (`FA-014`)** |

---

## 4. Design System & Token Debt (`FA-007`, **P2**)

Reference-based dark-cyan dashboards still define scoped hex values (e.g. `#eaf7fc`, `#17445b`, `#27e8f2`, `#96b3c4`, `#077d73`) directly in JSX rather than central semantic CSS custom properties inside `tokens.css` (carried forward from `LG-015`). Visual consistency is strong, though future theming/maintenance will benefit from token consolidation.
