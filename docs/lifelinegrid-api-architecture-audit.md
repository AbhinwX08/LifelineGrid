# Lifeline Grid — API Architecture Audit (Prompt 3.1)

**Date:** 2026-12-31  
**Base URL:** `/api/v1` (Node.js / Express 5.1 + TypeScript modular monolith)  
**Database & Events:** PostgreSQL 16.4 + PostGIS 3.4.3 (`29` migrations, `146` base tables, `2` domain views), Redis Pub/Sub + resilient rate limiting, SSE backed by `domain_outbox_events`.

---

## 1. Request Flow Architecture

```text
Client / Dashboard (React 19 + Vite)
  → requestIdMiddleware (assigns & echoes X-Request-Id)
  → pinoHttp (redacted structured logging)
  → helmet() security headers
  → cors() allowlist (credentials: true, exposedHeaders: Content-Disposition, X-Request-Id)
  → createRateLimiter() (Redis store + MemoryStore fallback, draft-8 headers)
  → cookieParser() + express.json({ limit: '1mb' })
  → Universal Cache-Control: no-store / Pragma: no-cache (all non-public /api/v1/* routes)
  → v1Router (26 domain route modules, ~274 HTTP route handlers)
      → requireAuth (JWT + live DB session revocation check)
      → requireRoles / requirePermissions / tenant scoping
      → requireCsrf (double-submit X-CSRF-Token on cookie-authed mutations)
      → validateRequest / validateUuidParam (Zod 4)
      → Domain Service / PostgreSQL 16 + PostGIS / Outbox + Redis SSE
  → Standardized envelope: { success, data | error, meta: { requestId, timestamp, version } }
  → errorHandler (safe operational messages; zero stack traces leaked)
```

---

## 2. Complete Route Module Inventory (`26` Route Files)

| Module / Route File | Base Mount | Auth Scope | Handlers | Status |
|---|---|---|---:|---|
| `health/health.routes.ts` | `/api/v1/health` | Public | 3 | **Functional & Verified** (`200`, redacted `/ready`) |
| `external/public-stats.routes.ts` | `/api/v1/public-stats` | Public | 4 | **Functional & Verified** (`200`, `112.7 KB` overview payload noted) |
| `auth/auth.routes.ts` | `/auth`, `/organizations`, `/workspaces`, `/users`, `/admin` | Mixed (public login/refresh/register + protected) | 21 | **Functional & Verified** |
| `missions/mission.routes.ts` | `/missions`, `/public` | Router `requireAuth` (+ public intake) | 26 | **Functional & Verified** (`200`, `401` unauth) |
| `missions/offline-sync.routes.ts` | `/offline-sync` | Router `requireAuth` | 2 | **Functional & Verified** (PGlite suites) |
| `missions/mission-viability.routes.ts` | `/missions/:missionId/viability`, `/viability` | Router `requireAuth` | 5 | **Functional & Verified** (PGlite suites) |
| `allocation/allocation.routes.ts` | `/missions/:missionId/recommendations`, `/allocation`, `/coverage` | Router `requireAuth` | 13 | **Functional & Verified** (`200 /coverage/districts`) |
| `referrals/referral.routes.ts` | `/missions/:missionId/{hospitals,referrals,accepted-hospital,referral-timeline}`, `/hospitals`, `/referrals` | Router `requireAuth` | 27 | **Functional & Verified** (PGlite suites) |
| `trustnet/trustnet.routes.ts` | `/trustnet` | Router `requireAuth` | 16 | **Functional & Verified** (`200 /shifts/my-active`) |
| `command-centre/command-centre.routes.ts` | `/command-centre` | Router `requireAuth` (`DISPATCHER`/`ADMIN`) | 3 | **Functional & Verified** (SQL joins optimised) |
| `coordination/clinical-coordination.routes.ts` | `/coordination` | Router `requireAuth` | 5 | **Functional & Verified** |
| `hospitals/hospital-ops.routes.ts` | `/hospitals`, `/admin/hospitals` | Router `requireAuth` | 23 | **Functional & Verified** (`200 /me/overview`, `/me/capacity-reconciliation`) |
| `clinicians/clinician.routes.ts` | `/clinicians` | Router `requireAuth` | 17 | **Functional & Verified** (`200 /me/overview`, `/packets`) |
| `fleet/crew.routes.ts` | `/fleet` | Router `requireAuth` | 3 | **Functional & Verified** (`200 /me/workspace`) |
| `fleet/fleet-maintenance.routes.ts` | `/fleet-maintenance` | Router `requireAuth` | 3 | **Functional & Verified** |
| `patients/patient.routes.ts` | `/patients` | Router `requireAuth` | 25 | **Functional & Verified** |
| `patients/patient-vitals.routes.ts` | `/vitals` | Router `requireAuth` | 14 | **Functional & Verified** |
| `family/family-referral.routes.ts` | `/family-referrals`, `/public/family` | Router `requireAuth` (+ hashed token public) | 7 | **Functional & Verified** |
| `admin/admin-governance.routes.ts` | `/admin` | Router `requireAuth` + `requirePermissions` | 13 | **Functional & Verified** (`200 /overview`, `/audit`, `/services/health`) |
| `admin/admin-ecosystem.routes.ts` | `/admin` | Router `requireAuth` | 9 | **Functional & Verified** |
| `ai-assist/ai-assist.routes.ts` | `/ai-assist` | Router `requireAuth` | 3 | **Functional & Verified** |
| `ai-assist/chatbots.routes.ts` | `/chatbots` | Router `requireAuth` | 10 | **Functional & Verified** (`200 /me`, `/admin/monitoring`) |
| `events/events.routes.ts` | `/events` | Router `requireAuth` | 5 | **Functional & Verified** |
| `routing/routing.routes.ts` | `/routing` | Router `requireAuth` | 9 | **Simulated / Fallback** (Haversine; live OSRM unconfigured) |
| `tracking/tracking.routes.ts` | `/tracking` | Router `requireAuth` | 4 | **Simulated / Synthetic** |
| `simulation/simulation.routes.ts` | `/simulation` | Router `requireAuth` | 6 | **Synthetic Sandbox Only** (blocked in production) |

---

## 3. Architecture Weaknesses Identified & Resolved

1. **`SEC-API-01` — Missing `Cache-Control: no-store` on sensitive non-clinical routes (`FIXED`):** Previously only `/auth`, `/patients`, `/vitals`, and `/clinicians` emitted `no-store`. Updated `backend/src/app.ts` to enforce `Cache-Control: no-store` + `Pragma: no-cache` on **every** non-public `/api/v1/*` route.
2. **`REL-API-01` — Correlation ID header not CORS-exposed (`FIXED`):** Added `X-Request-Id` to CORS `exposedHeaders` in `backend/src/app.ts` so browser clients can log/surface request IDs on errors.
3. **`PERF-API-01` — Correlated subqueries in Command Centre map query (`FIXED`):** Replaced 5 per-hospital scalar subqueries and 1 per-mission `MAX(event_occurred_at)` subquery in `command-centre.service.ts` with pre-aggregated `LEFT JOIN` subqueries (`fc_agg`, `rr_agg`, `me_agg`).
4. **`DOC-API-01` — Stale `docs/api/api-architecture.md` (`DOCUMENTED`):** Existing file references early `Prompt 03`/`Prompt 04` blueprints and `/emergencies` instead of live `/missions` and the 26 active modules.
