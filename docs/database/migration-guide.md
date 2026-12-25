# Migration & Database Commands Guide

## Quick Commands

```bash
npm run db:status    # Check engine, PostGIS flag, and migration count
npm run db:migrate   # Apply pending migrations (0001–0006; 0000 & 0005 when Postgres+PostGIS)
npm run db:seed      # Apply migrations + load deterministic idempotent demo seed
npm run db:reset     # Roll back (dev/test only), re-migrate, and re-seed
```

> **Safety**: `db:reset` and `db:seed` explicitly throw a `SAFETY BLOCK` error when `NODE_ENV=production`.

## Moving to External PostgreSQL 16 + PostGIS 3.4

1. Start PostGIS locally (`docker compose -f infrastructure/docker-compose.yml up -d`) or provision a managed PostgreSQL 16 + PostGIS instance.
2. Set in `backend/.env`:
   ```env
   DATABASE_ENGINE=postgres
   DATABASE_URL=postgresql://lifeline:change_me_local_only@127.0.0.1:5432/lifeline_grid
   ```
3. Run `npm run db:migrate && npm run db:seed`. Migration `0005_postgis_spatial.sql` will automatically add `GEOGRAPHY(Point, 4326)`, `GEOMETRY(LineString, 4326)`, and GiST spatial indexes.

## Reversible Migrations

Every migration (`0001`–`0006`) has a matching rollback script under `database/migrations/down/`. Checksums are tracked in `schema_migrations` so already-applied migrations cannot be silently altered.
