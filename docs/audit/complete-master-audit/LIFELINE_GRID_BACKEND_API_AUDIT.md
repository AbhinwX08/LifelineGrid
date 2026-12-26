# LIFELINE_GRID_BACKEND_API_AUDIT

**Source File Count:** `74` files under `backend/src/` (`VERIFIED`)  
**Route Handlers:** `~149` registered handlers (`VERIFIED`, includes new `GET /api/v1/command-centre/trends`)  
**Live Health Probe (`GET /api/v1/health`):** `status: "degraded"`, `engine: "pglite"`, `postgisAvailable: false`, `schemaMigrationsCount: 12`, `latencyMs: 2` (`VERIFIED`).

## 1. Module Inventory (`backend/src/routes/v1.ts` & `backend/src/modules/index.ts`)

- **Implemented & Listed (`11`):** `health`, `auth`, `missions`, `patients`, `fleet`, `trustnet`, `allocation`, `hospitals`, `referrals`, `clinicians`, `admin`.
- **Implemented & Unlisted in `PLATFORM_MODULES` (`2` — `LG-010`, P2):** `/coordination`, `/command-centre` (now also serves `/command-centre/trends`).
- **Planned `501 NOT_IMPLEMENTED` Stubs (`6`):** `/emergencies`, `/tracking`, `/routing`, `/sync`, `/notifications`, `/analytics` — all protected by `requireAuth` + `requireRoles`.

## 2. New Analytics Endpoint Verified (`GET /api/v1/command-centre/trends`)

- Implemented in `backend/src/modules/command-centre/command-centre.trends.ts`.
- Auth: `requireAuth` + `requireRoles('DISPATCHER', 'ADMIN')` + `tenant_id = $1`.
- Zero patient PII; returns UTC bucketed arrays for `missionsCreated`, `referralsAccepted`, `trustnetActivity`, and transparent `referralAcceptance` (`acceptedCount / totalCount`).
- Honest label: `dataOrigin: 'DATABASE_SYNTHETIC_DEMO'`.

## 3. Scaling & Operational Gaps (`VERIFIED`)

- **In-memory rate limiting (`LG-005`, P2):** `express-rate-limit` in `app.ts`, `mission.routes.ts`, `family-referral.routes.ts` — unshared across replicas.
- **Single-instance event bus (`LG-006`, P2):** `missionOutboxBus` and `trustnetEventBus` use Node `EventEmitter`.
- **On-demand expiry sweeps (`LG-007`, P2):** `sweepExpiredReferrals` and `sweepExpiredPassports` trigger on reads/POSTs, no background cron daemon.
- **Clean code:** `0` `: any`, `0` runtime `console.log(` (`4` calls inside CLI `backend/src/db/cli.ts`).
