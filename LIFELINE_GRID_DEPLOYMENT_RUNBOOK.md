# LIFELINE GRID — DEPLOYMENT RUNBOOK

**Phase:** Prompt 15  
**Date:** 2026-12-25  
**Release Decision:** **`B. Ready for staging deployment`**

> **Important:** Do **not** deploy to live clinical or emergency dispatch until every item in [LIFELINE_GRID_PILOT_READINESS_CHECKLIST.md](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/LIFELINE_GRID_PILOT_READINESS_CHECKLIST.md) is signed off.

---

## 1. Prerequisites on Staging Host / Cloud Runner

- Docker Engine + Docker Compose v2 (or container platform equivalent).
- PostgreSQL 16 + PostGIS 3.4 (managed HA instance recommended, or `postgres` service in [docker-compose.yml](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/docker-compose.yml)).
- TLS/HTTPS termination layer (cloud load balancer, Ingress, or Certbot) forwarding `X-Forwarded-Proto: https`.
- Vault / secret manager injecting runtime environment variables (never commit `.env` files).

## 2. Required Staging Environment Variables

Generate a high-entropy secret (`openssl rand -hex 32`) and supply:

| Variable | Required Value / Rule | Enforcement |
|---|---|---|
| `NODE_ENV` | `production` | Blocks synthetic seeds & DB reset automatically |
| `DATABASE_ENGINE` | `postgres` | `env.ts` fails fast on `pglite` or `none` |
| `DATABASE_URL` | `postgresql://...@host:5432/lifeline_grid?sslmode=require` | `env.ts` validates scheme & non-empty value |
| `AUTH_JWT_SECRET` | Random string, `>= 32` chars, non-placeholder | `env.ts` fails fast otherwise |
| `CORS_ORIGINS` | Exact HTTPS origin(s), no `*` wildcard | `env.ts` fails fast on empty or `*` |
| `TRUST_PROXY` | `1` (number of proxy hops) | Bounded `0–5` in `env.ts` |
| `AUTH_COOKIE_SECURE` | Leave unset (defaults to `true`) or `true` | `env.ts` rejects `false` in `production` |
| `LOG_LEVEL` | `info` | Structured JSON logs with redaction |
| `MAP_PROVIDER_MODE` | `unconfigured` (default offline grid) or approved provider | Truthful fallback |
| `ROUTING_PROVIDER_MODE` | `unconfigured` (`SIMULATED ETA`) or approved provider | Truthful fallback |
| `NOTIFICATION_PROVIDER_MODE` | `unconfigured` (`IN_APP` only) or approved provider | Truthful fallback |

## 3. Staging Deployment Steps

### Option A — Full-Stack Docker Compose (Single Staging VM)
```bash
# 1. Start PostgreSQL 16 + PostGIS 3.4
POSTGRES_PASSWORD='<strong-db-password>' \
  docker compose up -d postgres

# 2. Apply migrations 0000–0013 (including PostGIS 0005)
DATABASE_ENGINE=postgres \
DATABASE_URL="postgresql://lifeline:<strong-db-password>@127.0.0.1:5432/lifeline_grid" \
  npm run db:migrate

# 3. Verify PostGIS extension & migration count
DATABASE_ENGINE=postgres \
DATABASE_URL="postgresql://lifeline:<strong-db-password>@127.0.0.1:5432/lifeline_grid" \
  npm run db:status

# 4. Build & start hardened API (non-root) + Nginx SPA
POSTGRES_PASSWORD='<strong-db-password>' \
AUTH_JWT_SECRET='<generated-64-hex-chars>' \
CORS_ORIGINS='https://staging.example.org' \
  docker compose --profile fullstack up --build -d
```

### Option B — Independent Container Targets (Cloud / Kubernetes)
```bash
docker build --target runtime-backend -t lifeline-grid-api:<tag> .
docker build --target runtime-frontend -t lifeline-grid-web:<tag> .
```

## 4. Post-Deployment Smoke Checks

1. `GET /api/v1/health/live` → `200`, `data.status == "ok"`, `x-request-id` header present.
2. `GET /api/v1/health/ready` → `200`, `data.status == "ready"`, `database.engine == "postgres"`, `database.postgisAvailable == true`, `schemaMigrationsCount == 14` (or `13` if `0000` ran via container initdb rather than migrator — verify exact count!).
3. Confirm cookies include `HttpOnly`, `Secure`, `SameSite=Lax`.
4. Confirm SSE endpoint `/api/v1/missions/:id/stream` delivers live events without buffering delay.
5. Verify Pino logs contain `[REDACTED]` for `authorization`, `cookie`, and `x-csrf-token`.
6. Execute backup dry run: `scripts/backup-postgres.sh` followed by `scripts/restore-verify.sh` on a disposable clone.

## 5. Rollback Procedure

1. Roll back `api` and `web` image tags to the previous verified digest.
2. Check `/api/v1/health/ready` and critical mission reads.
3. Only execute `database/migrations/down/*.sql` when a migration must be reversed **and** rollback has been verified against a disposable DB clone.
4. For destructive data incidents, follow [LIFELINE_GRID_BACKUP_DISASTER_RECOVERY.md](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/LIFELINE_GRID_BACKUP_DISASTER_RECOVERY.md).

## 6. Verification Baseline Completed Locally (Prompt 15)

- `bash -n` & `--help` on `scripts/backup-postgres.sh` and `scripts/restore-verify.sh`: **VERIFIED**
- YAML validation on `.github/workflows/ci.yml`: **VERIFIED**
- `npm run typecheck` (backend + frontend): **VERIFIED**
- `npm test`: **VERIFIED — 16/16 files, 74/74 tests passed** (`15.69s`)
- `npm run build`: **VERIFIED** (`1.75s`, main chunk `333.64 kB` / `101.42 kB` gzip)
- `npm audit --omit=dev`: **VERIFIED — 0 vulnerabilities**
- Clock-drift bug fixed in [seed-cm-demo.ts](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/backend/src/db/seed-cm-demo.ts) (`DEMO_CM_PUBLIC_TOKEN_RAW` expiry anchored to `max(SIM_CLOCK, Date.now()) + 24h`)
