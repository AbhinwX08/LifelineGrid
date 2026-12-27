# LIFELINE GRID — PRODUCTION ARCHITECTURE

**Phase:** Prompt 15 (Production Infrastructure, Security & Controlled Pilot Readiness)  
**Date:** 2026-12-25  
**Architecture Style:** Modular Monolith (Express 5 + TypeScript + React/Vite + PostgreSQL 16/PostGIS 3.4)

> **Safety Notice:** This platform is an engineering prototype using synthetic demonstration data. It is **not** approved for live clinical or emergency dispatch operations without formal regulatory, hospital, ambulance-operator, and security approvals.

---

## 1. Deployment Topology

```
                     [ TLS / HTTPS Edge (Cloud LB / Certbot) ]
                                        │
                         X-Forwarded-Proto: https
                                        ▼
                ┌───────────────────────────────────────────────┐
                │  Nginx 1.27 Reverse Proxy + SPA (web)         │
                │  infrastructure/nginx/lifeline-grid.conf      │
                │  • Serves static frontend/dist (immutable)    │
                │  • Security headers + 1 MB request body limit │
                │  • /api/* → api:4000 (standard HTTP proxy)    │
                │  • /api/v1/missions/*/stream → buffering OFF  │
                └───────────────────────┬───────────────────────┘
                                        │
                                        ▼
                ┌───────────────────────────────────────────────┐
                │  Lifeline Grid API (runtime-backend)          │
                │  Non-root USER node · Node 22 Alpine          │
                │  • Express 5 modular monolith (14 modules)    │
                │  • Trust proxy enabled (TRUST_PROXY=1)        │
                │  • Pino JSON logs w/ strict secret redaction  │
                │  • Graceful SIGINT/SIGTERM + SSE drain        │
                │  • In-process missionOutboxBus (<=100 SSE)    │
                └───────────────────────┬───────────────────────┘
                                        │ TLS (sslmode=require)
                                        ▼
                ┌───────────────────────────────────────────────┐
                │  PostgreSQL 16 + PostGIS 3.4 (postgres)       │
                │  • 14 SQL migrations (0000–0013)              │
                │  • 114 active domain tables                   │
                │  • GiST spatial indexes (migration 0005)      │
                │  • Managed automated PITR + pg_dump backups   │
                └───────────────────────────────────────────────┘
```

## 2. Component Readiness Matrix

| Component | Artifact | Status | Evidence / Notes |
|---|---|---|---|
| Backend API (Express 5 + TS) | `backend/src/server.ts`, `Dockerfile` (`runtime-backend`) | **VERIFIED** (build/code) / **IMPLEMENTED, NOT VERIFIED** (Docker image build) | Hardened non-root `USER node` + `prod-deps` stage; `docker` CLI unavailable on local host. |
| Frontend SPA (React + Vite) | `frontend/dist`, `Dockerfile` (`runtime-frontend`) | **VERIFIED** (build) / **IMPLEMENTED, NOT VERIFIED** (Nginx runtime) | Code-split Vite production bundle; `nginx` and `docker` unavailable locally. |
| Reverse Proxy Config | `infrastructure/nginx/lifeline-grid.conf` | **IMPLEMENTED, NOT VERIFIED** | Security headers, 1 MB cap, immutable `/assets/`, SSE `proxy_buffering off`. |
| Production Env Validation | `backend/src/config/env.ts` | **VERIFIED** | Fail-fast Zod `superRefine` rejects `pglite`, missing DSN, weak/placeholder JWT secret, wildcard CORS, and insecure cookies in `production`. |
| Database (PostgreSQL 16 + PostGIS 3.4) | `docker-compose.yml`, `database/migrations/` | **BLOCKED** (local host) | No local `docker`/`psql`/`postgres`. CI job `postgis-migrations` configured in `.github/workflows/ci.yml`. |
| Multi-Instance SSE Fan-Out | `backend/src/modules/missions/mission.outbox.ts` | **NOT IMPLEMENTED** | Current in-process `missionOutboxBus` serves single API replica; horizontal scaling requires PostgreSQL `LISTEN/NOTIFY` or Redis Pub/Sub. |
| External SMS / Email / Push | `backend/src/modules/notifications/` | **CONFIGURATION REQUIRED** | `IN_APP` active; external channels stay honestly `UNAVAILABLE` without vendor keys & webhooks. |
| Live Road Routing & Traffic | `routing-provider.ts` | **CONFIGURATION REQUIRED** | `SIMULATED_HAVERSINE_FALLBACK` (`SIMULATED ETA`) active until approved provider key configured. |
| Live Vehicle Telemetry | Telemetry module | **NOT IMPLEMENTED** | `SIMULATED_LOCATION` provenance enforced across Tricity Command Centre & map. |
| Vector Map Tiles | `TricityOperationsMap.tsx` | **CONFIGURATION REQUIRED** | Local offline coordinate canvas + List View active; optional MapLibre GL via `VITE_MAP_STYLE_URL`. |

## 3. Why Modular Monolith (No Microservices Rewrite)

- Single deployable backend keeps Care Mission transitions, ambulance eligibility, double-allocation locks, referral acceptance, and audit events inside **ACID database transactions**.
- Zero distributed-transaction failure modes across dispatch/referral critical paths.
- Horizontal scaling path is cleanly isolated: add Redis/PostgreSQL `LISTEN/NOTIFY` only to `missionOutboxBus` when running `>1` API replica.

## 4. Environment Profiles

| Environment | `NODE_ENV` | `DATABASE_ENGINE` | Notes |
|---|---|---|---|
| Local Dev | `development` | `pglite` (or `postgres` via Compose) | Embedded WASM Postgres with Tricity synthetic dataset. |
| Automated CI | `test` | `pglite` + `postgres` (`postgis-migrations` job) | Runs unit/integration/E2E on PGlite and full PostGIS migration check in GitHub Actions. |
| Staging | `production` | `postgres` (mandatory) | Enforce TLS, real PostGIS 3.4, vault secrets, synthetic non-PII data only. |
| Controlled Pilot | `production` | Managed HA PostgreSQL 16 + PostGIS 3.4 | Requires full completion of [LIFELINE_GRID_PILOT_READINESS_CHECKLIST.md](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/LIFELINE_GRID_PILOT_READINESS_CHECKLIST.md). |
