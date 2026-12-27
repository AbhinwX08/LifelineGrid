# 02 — Backend Deep Audit

## 1. Architecture & Request Pipeline

`backend/src/app.ts` enforces a clean Express 5 middleware pipeline:
1. `app.disable('x-powered-by')` + conditional `trust proxy`
2. `requestIdMiddleware` + `pinoHttp` structured logging
3. `helmet()` security headers + strict `cors` allowlist with `credentials: true`
4. Redis-backed (or safe `MemoryStore` fallback) `express-rate-limit` skipping `/api/v1/health`
5. `cookieParser()` + `express.json({ limit: '1mb' })` + `express.urlencoded({ limit: '1mb' })`
6. Versioned router `/api/v1` (`backend/src/routes/v1.ts`) with strict JSON `notFoundHandler` and centralized `errorHandler`

## 2. Static Code-Quality Scan (`backend/src` & `frontend/src`)

| Check | Result | Evidence |
|---|---:|---|
| Explicit `any` (`: any` / `as any`) | **0** | Clean strict TypeScript typing |
| `@ts-ignore` / `@ts-expect-error` / `@ts-nocheck` | **0** | Zero suppressed type checks |
| Empty `catch {}` blocks | **0** | No silently swallowed catch blocks |
| Legacy `sequenceId: '0'` producers | **0** | All domain outbox events allocate monotonic DB sequences |
| `dangerouslySetInnerHTML` / `innerHTML` / `eval` | **0** | Zero unsafe DOM/code eval patterns |
| `console.log` in app runtime | **CLI scripts only** | Only `backend/src/db/apply-scale10x.ts` and `cli.ts` |
| `501 NOT_IMPLEMENTED` stubs | **Planned catalog only** | `createPlannedModuleRouter` for `emergencies`, `sync`, `notifications`, `analytics` |

## 3. Endpoint Inventory Summary

- **23 route files**, **216 registered route handlers** mounted under `/api/v1`.
- **Direct `UPDATE care_missions` audit:** Verified all 6 occurrences:
  - `mission-transition.helper.ts:210` — **canonical transition engine** (optimistic concurrency, terminal guard, event + audit + outbox)
  - `mission-lifecycle.service.ts:327` — non-state escalation metadata (`has_active_escalation`)
  - `mission-lifecycle.service.ts:436` — non-state ETA provenance metadata
  - `mission-lifecycle.service.ts:611` — non-state `destination_change_pending_referral_id`
  - `mission.service.ts:378` — non-state `duplicate_review_status = 'FLAGGED'`
  - `ambulance-recommendation.service.ts:1038` — non-state `responsible_dispatcher_id`
  - `seed-expanded-dataset.ts:957` — seed-only patient linkage
- **Result:** Zero unvalidated state transitions bypass `assertAndApplyMissionTransition`.

## 4. Defects Discovered & Repaired in Backend

1. **`LG-AUD-001` (P1) — Unauthenticated external API refresh amplification** (`backend/src/modules/external/public-stats.routes.ts`): Added server-side 120s cooldown debounce on `POST /api/v1/public-stats/refresh` returning `refreshed: false, reason: 'COOLDOWN_ACTIVE'` safely without hammering World Bank, WHO GHO, or Open-Meteo APIs.
2. **`LG-AUD-002` (P1) — Missing `requireCsrf` on 4 authenticated mutating routes**: Added `requireCsrf` to:
   - `POST /api/v1/routing/calculate` (`routing.routes.ts:99`)
   - `POST /api/v1/simulation/runs` (`simulation.routes.ts:127`)
   - `POST /api/v1/simulation/runs/:runId/control` (`simulation.routes.ts:154`)
   - `POST /api/v1/tracking/ambulances/:id/location` (`tracking.routes.ts:80`)
3. **`LG-AUD-003` (P1) — Missing crew unit ownership check & stale-GPS guard** (`tracking.routes.ts:80`): Enforced `crew_members → ambulance_crews` assignment check for `AMBULANCE_CREW` (`403` on cross-unit update) and added `recordedAt` stale/out-of-order rejection (`409 STALE_LOCATION_UPDATE`).

## 5. Remaining Backend Limitations (Non-Critical / P2–P4)

- `backend/src/modules/index.ts` retains 4 `planned` catalog stub routers (`emergencies`, `sync`, `notifications`, `analytics`) returning `501` — active emergency intake, offline sync, and analytics live on `/public/intake`, `/missions`, `/offline-sync`, and `/admin/analytics/overview`.
- `offline-sync.routes.ts` records conflicts in `offline_sync_events` (`sync_state='CONFLICT'`) + domain events rather than a separate `synchronization_conflicts` table.
- `mission-viability.service.ts` evaluates on API trigger/read rather than an automatic periodic background timer.
