# BACKEND AND API AUDIT

**Date:** 2026-12-26  
**Framework:** Express `5.1.0` + TypeScript `5.8.3` modular monolith (`backend/src/modules/`)  
**API Prefix:** `/api/v1` (single-origin `SERVE_FRONTEND_DIST=true` serves `frontend/dist` with JSON `404` preserved for unknown `/api/v1/*` paths).

---

## 1. Module & Route Handler Inventory

- **Implemented route handlers across `backend/src/modules/*/*.routes.ts`:** **`144`** handlers across 14 route files (`admin-ecosystem` 9, `admin-governance` 13, `allocation` 9, `auth` 21, `clinicians` 6, `command-centre` 3, `coordination` 5, `family` 7, `fleet` 2, `health` 3, `hospitals` 2, `missions` 25, `patients` 8, `referrals` 15, `trustnet` 16) plus `GET /api/v1/modules` (`moduleCatalogRouter`).
  *(Note: earlier automated grep reported 149–155 due to matching `Map.get()`/`Set.delete()` inside non-route helper code; AST/regex inspection restricted to `*Router.<method>` gives the exact count of `144` module route handlers.)*
- **`PLATFORM_MODULES` registry (`backend/src/modules/index.ts`):** All 13 active modules (`health`, `auth`, `admin`, `patients`, `missions`, `trustnet`, `allocation`, `referrals`, `hospitals`, `clinicians`, `fleet`, `command-centre`, `coordination`) are accurately registered (`LG-010` resolved).

---

## 2. Protected `501` Stubs (Verified Live)

All 6 planned future-integration routers remain safely protected by `requireAuth` + `requireRoles` and return `501 NOT_IMPLEMENTED`:

| Path | Role Guard | Live Status Verified | Demo Dependence |
|---|---|---|---|
| `/api/v1/emergencies` | `PATIENT`, `DISPATCHER`, `ADMIN` | `501 NOT_IMPLEMENTED` | None (demo uses `/public/intake` & `/missions`) |
| `/api/v1/tracking` | `DISPATCHER`, `AMBULANCE_CREW`, `ADMIN` | `501 NOT_IMPLEMENTED` | None (demo uses `/command-centre/map`) |
| `/api/v1/routing` | `DISPATCHER`, `AMBULANCE_CREW`, `ADMIN` | `501 NOT_IMPLEMENTED` | None (demo uses simulated Haversine ETA) |
| `/api/v1/sync` | `AMBULANCE_CREW`, `DISPATCHER`, `ADMIN` | `501 NOT_IMPLEMENTED` | None (offline sync deferred) |
| `/api/v1/notifications` | All 6 roles | `501 NOT_IMPLEMENTED` | None (demo uses `/patients/me/notifications`, `/referrals/notifications/me`, `/fleet/me/workspace`) |
| `/api/v1/analytics` | `DISPATCHER`, `ADMIN` | `501 NOT_IMPLEMENTED` | None (demo uses `/command-centre/trends` & `/admin/analytics/overview`) |

Classification: **`FA-017` (P4 — Future Production)**. Do not remove or prematurely activate.

---

## 3. Confirmed Backend Defects

### A. `FA-002` (**P1**): Clinician SSE Stream `403 FORBIDDEN`
- **Endpoint:** `GET /api/v1/missions/:missionId/stream` (`backend/src/modules/missions/mission.routes.ts:452`)
- **Live Evidence:** Calling `/api/v1/missions/<packet.care_mission_id>/stream` as `clinician.sanjay@demo.lifeline.test` returned **`403 FORBIDDEN — "You are not an authorized participant on this Care Mission."`**
- **Root Cause:** `ClinicianDashboardPage.tsx:88` opens `useMissionSse` for the first referral packet returned by `/clinicians/me/overview`, while `getMissionDetail()` inside the stream handler checks `mission_participants` / assigned hospital scope where referring/reviewing clinicians are not consistently enrolled.
- **Impact:** Live SSE updates fail silently for Clinician Workspace, falling back to 30s polling and emitting `403` console errors on page load.

### B. `FA-003` (**P2**): Missing Route-Param UUID Validation (`500` on Bad UUID)
- **Endpoint:** `GET /api/v1/missions/:missionId/timeline` (representative of mission/referral routes taking `:missionId` / `:referralId` without Zod `params` validation)
- **Live Evidence:** `GET /api/v1/missions/not-a-uuid/timeline` returned **`500 INTERNAL_ERROR`** instead of **`400 VALIDATION_ERROR`**.
- **Root Cause:** `validateRequest({ body })` is applied to POST/PATCH endpoints, while several GET/POST routes pass raw `req.params['missionId']` into PostgreSQL `$1::uuid` queries; invalid syntax bubbles to the global 500 error handler.
- **Fix:** Add shared `UuidParamSchema` validation (`z.string().uuid()`) via `validateRequest({ params })` on parameterized mission, referral, trustnet, and coordination routes (and map PG error code `22P02` to `400 VALIDATION_ERROR` as defense-in-depth).

### C. `FA-009` (**P2**): On-Demand-Only Expiry Processing (`LG-007`)
- `POST /api/v1/trustnet/freshness/sweep` and referral expiry sweeps execute only on manual API call; there is no background interval worker in local/demo runtime.

---

## 4. Backend Endpoints Without Frontend Consumers (`FA-014`, **P3**)

Cross-checking `frontend/src/` against `backend/src/modules/` identified these active backend endpoints with no current UI caller:
- `POST /api/v1/auth/password-reset` & `POST /api/v1/auth/password-reset/confirm`
- `POST /api/v1/auth/password-change`
- `POST /api/v1/auth/invitations/accept` & `POST /api/v1/admin/users/invitations`
- `GET/PATCH /api/v1/users/me` & `GET/DELETE /api/v1/users/me/sessions`
- `GET /api/v1/admin/roles` & `GET /api/v1/admin/permissions` (superseded by `/admin/ecosystem/roles-matrix`)
- `POST /api/v1/trustnet/freshness/sweep`
- `GET /api/v1/public/missions/status` (demo UI uses `/public/family/status`)

---

## 5. Health, Rate Limiting, Redis & Observability

- **Live `/api/v1/health/ready` (`http://localhost:4000`):** `status: "degraded"` (expected on embedded PGlite without PostGIS), `database.status: "connected"` (`3ms` latency), `rateLimiting.store: "redis"` (`redisConnected: true`, `sharedAcrossInstances: true`), `eventDistribution.mode: "redis_connected"` (`publisherConnected: true`, `subscriberConnected: true`), `integrations`: all `unconfigured` / `simulation`.
- **Note on cold-start log:** On server startup before the initial Redis ready handshake completes (~4ms later), `pino` briefly emits `NOSCRIPT uploading script failed: REDIS_UNAVAILABLE` fallback warning, immediately followed by `Redis connection established; shared rate-limit store active`.
- **Error hygiene:** Global `errorHandler` prevents stack-trace/SQL leakage; `pino` logging enabled; `0` `: any`, `0` `TODO`/`FIXME`, `0` `@ts-ignore` across `backend/src/`.
