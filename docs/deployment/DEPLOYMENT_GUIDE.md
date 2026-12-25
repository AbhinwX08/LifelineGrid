# Lifeline Grid — Deployment & Operations Guide

> **Safety Notice:** This platform is currently an engineering prototype using synthetic demonstration data. Do not deploy directly for live clinical dispatch without formal regulatory approval, security penetration testing, verified provider credentials, and PostgreSQL 16 + PostGIS 3.4 validation.

## 1. Required Environment Variables

Copy `.env.example` to your secret manager / runtime environment:

| Variable | Purpose | Production Requirement |
|---|---|---|
| `NODE_ENV` | Runtime mode | Must be `production` (blocks synthetic Tricity seed automatically) |
| `DATABASE_ENGINE` | Driver selection | Must be `postgres` (do **not** use `pglite` in production) |
| `DATABASE_URL` | PostgreSQL 16 + PostGIS 3.4 URL | TLS-enabled managed Postgres URL (`sslmode=require`) |
| `AUTH_SECRET_PLACEHOLDER` / JWT secret | HS256 cookie signing | High-entropy random secret stored in vault/secret manager |
| `CORS_ORIGINS` | Allowed browser origins | Strict explicit HTTPS origins (no wildcards) |
| `VITE_API_BASE_URL` | Public API URL for frontend | HTTPS endpoint |
| `MAP_PROVIDER_MODE` / `MAP_STYLE_URL` | Optional MapLibre vector tiles | Approved provider style URL; leave unset for offline grid fallback |
| `ROUTING_PROVIDER_MODE` / `ROUTING_BASE_URL` | Optional live road routing | Leave `unconfigured` to keep truthful `SIMULATED ETA` provenance |

## 2. Local PostgreSQL 16 + PostGIS 3.4 Stack

When Docker is installed on the host:

```bash
docker compose up -d postgres
DATABASE_ENGINE=postgres \
DATABASE_URL=postgresql://lifeline:change_me_local_dev_only@127.0.0.1:5432/lifeline_grid \
npm run db:migrate
```

Verify migrations `0000_init_extensions.sql` and `0005_postgis_spatial.sql` succeed against the real PostGIS instance before claiming PostGIS readiness.

## 3. HTTPS, Cookies, CSRF & CORS

- Serve both frontend and API strictly over HTTPS with HSTS enabled.
- Auth tokens are issued in `HttpOnly` cookies with `SameSite` + `Secure` in production.
- Mutating endpoints require CSRF double-submit verification (`requireCsrf`).
- Set `CORS_ORIGINS` strictly to your deployed frontend origin(s).

## 4. Migration, Rollback & Backups

- **Backups:** Take automated point-in-time PostgreSQL backups + daily encrypted dumps before every migration window.
- **Migrate:** `npm run db:migrate` (runs strictly ordered SQL files `0000`–`0013`).
- **Rollback:** Matching down scripts live in `database/migrations/down/0001_down.sql` through `0013_down.sql`. Test rollbacks against a disposable clone first.

## 5. Health Checks, Logging & Multi-Instance Scaling

- Liveness: `GET /api/v1/health/live`
- Readiness: `GET /api/v1/health/ready`
- Structured JSON logs via `pino` / `pino-http` with request IDs (`LOG_LEVEL=info`).
- **Multi-instance SSE:** Current in-process outbox works for a single API instance. For horizontally scaled replicas, add PostgreSQL `LISTEN/NOTIFY` or Redis Pub/Sub fan-out.

## 6. External Integrations

- **SMS / Email / Push:** Disabled (`UNAVAILABLE`) until approved provider credentials and signed delivery-status webhook endpoints are configured.
- **Road Routing / Traffic:** Disabled (`SIMULATED_HAVERSINE_FALLBACK`) until verified provider credentials are added to `routing-provider.ts`.
