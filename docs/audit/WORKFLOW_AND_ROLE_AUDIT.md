# Workflow & Role Audit — LifelineGrid

**Audit Date:** 2026-12-28 (IST)

## 1. Role Access & Live Routing Verification

| Role | Demo Account | Login Status | Expected Route | Final Route | Desktop / Mobile Overflow | Errors |
|---|---|---|---|---|---|---|
| Patient | `patient.kiran@demo.lifeline.test` | `200` (HttpOnly cookie) | `/patient` | `/patient` | `0px` / `0px` | `0` |
| Dispatcher | `dispatch.maya@demo.lifeline.test` | `200` (HttpOnly cookie) | `/dispatcher` | `/dispatcher` | `0px` / `0px` | `0` |
| Ambulance Crew | `crew.a1@demo.lifeline.test` | `200` (HttpOnly cookie) | `/ambulance` | `/ambulance` | `0px` / `0px` | `0` |
| Hospital | `hospital.admin@demo.lifeline.test` | `200` (HttpOnly cookie) | `/hospital` | `/hospital` | `0px` / `0px` | `0` |
| Clinician | `clinician.sanjay@demo.lifeline.test` | `200` (HttpOnly cookie) | `/clinician` | `/clinician` | `0px` / `0px` | `0` |
| Administrator | `admin@demo.lifeline.test` | `200` (HttpOnly cookie) | `/admin` | `/admin` | `0px` / `0px` | `0` |
| Multi-role | `multi.role@demo.lifeline.test` | `200` (HttpOnly cookie) | `/api/v1/auth/me` | `200` | — | `0` |

## 2. Negative Security Gates Verified Live
- `pending.user@demo.lifeline.test` login → **`403`**
- `suspended.user@demo.lifeline.test` login → **`403`**
- Patient calling `GET /api/v1/admin/analytics` → **`403`**
- Unauthenticated `GET /api/v1/patients/me/profile` → **`401`**

## 3. Patient End-to-End Workflows Verified in Chromium
- **Overview → Care Orbit**: All 4 nodes (`Health Records`, `Hospitals`, `Emergency Contacts`, `Emergency Assistance`) open their real destinations; duplicate `Medications` nav consolidated while preserving medication section inside `My Health Records`.
- **Overview → Nearby Hospitals ClothGallery**: All 18 PDF-extracted hospital images load with HTTP `200`; clicking a cloth opens the full `Nearby Hospitals` view focused on that hospital.
- **Nearby Hospitals → View Details Drawer**: Opens portaled drawer with real hospital photo, `Overview & Location`, `Recorded Capabilities & Services` (explicitly noting capabilities ≠ confirmed live bed availability), and `Verification & Source (TRUSTNET)`. Verified vertical scroll (`scrollHeight: 758 > clientHeight: 526`, `scrollTop: 0 → 232`).
- **Emergency Assistance**: Missions grouped into `Active (9)`, `Recent (5)`, `Archived (5)`; clicking any mission opens `Mission Details Drawer`; Family Sharing link and collapsible notification delivery details work.
- **My Health Records**: Latest 6 vitals readings shown by default with `View All Readings` toggle; collapsible `Log Manual Measurement` form; truthful `Health Vitals` status; `Authorized Mission Dossier` + collapsible `Mission Records Archive`.
- **Emergency Contacts**: Primary contact sorted first; 3 dialable `tel:` Call links rendered.
- **Notifications**: Redundant sidebar `Notifications` item removed; compact top bell popover opens/closes via toggle, outside click, and `Escape`.
- **Settings**: Cleanly grouped into `Personal & Contact Information` and `Emergency Coordination Preferences`.

## 4. Operational Lifecycle Coverage (Backend Automated Tests)
- Backend suite (`53/53` files, `217 passed | 1 skipped`) covers database schema/migrations, allocation & fallback, clinical coordination, patient vitals, referrals, TRUSTNET, resilience, security, and production readiness.
