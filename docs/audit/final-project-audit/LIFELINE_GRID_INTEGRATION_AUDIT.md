# LIFELINE GRID — INTERFACES, API, DATABASE & INTEGRATION AUDIT

**Audit Date:** 2026-12-25

## 1. Seven Interfaces Status

| Interface | Route | Backend Connection | Interactive Status | Gaps / Notes |
|---|---|---|---|---|
| Public Website | `/` | Static marketing + live CTA links | **COMPLETE** | Prompt 13A–13D bright aqua/navy design, `112`/`108` call strip, keyboard dropdowns |
| Rapid Intake & Family Status | `/intake`, `/family-status` | `POST /api/v1/public/intake`, `GET /api/v1/public/missions/status` | **COMPLETE** | No forced login; hashed revocable tokens |
| Patient Workspace | `/patient` | `/workspaces/PATIENT/overview`, `/missions` | **COMPLETE (overview)** | Secondary sidebar tabs don't route to separate sub-views (`AUDIT-ERR-03`) |
| Dispatcher Workspace | `/dispatcher` | `/command-centre/*`, `/missions/*`, `/allocation/*`, `/referrals/*`, `/family-referrals/*`, `/trustnet/*` | **COMPLETE** | Command Centre, charts, 2D SVG map, `SIMULATED LOCATION` provenance |
| Ambulance Crew Workspace | `/ambulance` | `/missions/*`, `/trustnet/shifts/*` | **COMPLETE** | Mobile-first `375px` verified; `POLLING FALLBACK` & `UNCONFIRMED` capacity honest |
| Hospital Workspace | `/hospital` | `/hospitals/*`, `/referrals/*`, `/trustnet/*` | **COMPLETE** | Accept/decline/clarify + handover ack |
| Clinician Workspace | `/clinician` | `/workspaces/CLINICIAN/overview` | **PARTIAL** | Missing interactive review/authoring component (`AUDIT-ERR-01`); dual permission naming (`AUDIT-ERR-04`) |
| Admin Workspace | `/admin` | `/admin/*`, `/trustnet/*` | **COMPLETE** | Orgs, audit search/export, analytics, service health, incidents |

## 2. Backend Module Prefix Classification (`backend/src/routes/v1.ts` & `modules/index.ts`)

| Prefix | Status | Notes |
|---|---|---|
| `/health`, `/modules`, `/auth`, `/organizations`, `/workspaces`, `/users`, `/admin`, `/command-centre`, `/missions`, `/public`, `/public/family`, `/family-referrals`, `/trustnet`, `/coverage`, `/referrals`, `/hospitals/:id/incoming-referrals` | **Live & Tested** | Real Express 5 routes backed by PostgreSQL/PGlite |
| `/emergencies`, `/patients`, `/fleet`, `/tracking`, `/routing`, `/clinicians`, `/sync`, `/notifications`, `/analytics`, `/hospitals` (root catch-all) | **`501 NOT_IMPLEMENTED` stub** | Registered via `createPlannedModuleRouter`; overlapping domain workflows exist under `/missions`, `/trustnet`, `/admin`, `/referrals`, `/public` |

## 3. External Integrations Classification

| Integration | Classification | Exact Detail |
|---|---|---|
| Embedded PGlite WASM DB | **Live and tested** | `115` base tables, `12` active migrations |
| Native PostgreSQL 16 + PostGIS 3.4 | **Blocked by external dependency** (local host) | `0000` & `0005` skipped locally; CI job ready |
| `IN_APP` Notifications | **Live and tested** | Persisted in DB outbox |
| External SMS / Email / Push | **Adapter only / Not configured** | `notification-provider.ts` returns `UNAVAILABLE` |
| Road Routing & Traffic | **Simulated** | `SIMULATED_HAVERSINE_FALLBACK` (`SIMULATED ETA`) |
| Vehicle GPS Telemetry | **Simulated** | `SIMULATED_LOCATION` provenance enforced |
| MapLibre Vector Tiles | **Implemented, not configured** | Offline 2D SVG canvas + List View active; set `VITE_MAP_STYLE_URL` to enable |
| SSE Stream + Polling Fallback | **Live and tested (single-instance)** | `MAX_SSE_CONNECTIONS = 100`; multi-instance Pub/Sub **Not implemented** |
| Scheduled Expiry Sweeps | **Not implemented** | On-demand during reads (`UNKNOWN` in `/admin/services/health`) |
