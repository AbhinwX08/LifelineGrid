# Infrastructure

This directory houses local development infrastructure definitions for Lifeline Grid.

## Current Status (Phase 1)

- `docker-compose.yml`: Defines an optional local PostgreSQL 16 + PostGIS 3.4 container bound strictly to `127.0.0.1:5432`.
- No cloud deployment manifests, Kubernetes configs, or CI/CD secrets are created yet — those belong to Phase 16 (Deployment).

## Starting the Local Database (Optional — Requires Docker)

> Note: Docker and `psql` were not detected in the initial workspace environment. Installing Docker Desktop (or local PostgreSQL with PostGIS) is required before running Phase 2 database migrations.

```bash
docker compose -f infrastructure/docker-compose.yml up -d
```

To verify health:

```bash
docker compose -f infrastructure/docker-compose.yml ps
```

To stop and retain data:

```bash
docker compose -f infrastructure/docker-compose.yml down
```
