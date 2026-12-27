# 07 — Performance and Scalability

## 1. Prior Isolated PGlite Latency Baseline (from `5f973eb`, zero errors / 160 requests)

Measured on isolated in-memory `@electric-sql/pglite` (WASM PostgreSQL — **not** production PostgreSQL 16 under concurrent multi-node load):

| Endpoint | Samples | RPS | p50 | p95 | p99 |
|---|---:|---:|---:|---:|---:|
| `POST /auth/login (scrypt)` | 5 | 20.0 | 42.2ms | 81.2ms | — |
| `GET /health/ready` | 30 | 673.1 | 1.3ms | 2.4ms | 4.4ms |
| `GET /command-centre/overview` | 20 | 163.1 | 5.9ms | 11.5ms | — |
| `GET /routing/status` | 30 | 654.0 | 1.5ms | 1.8ms | — |
| `POST /routing/calculate (fallback)` | 25 | 607.2 | 1.6ms | 2.0ms | — |
| `POST /ai-assist/run (extraction)` | 20 | 466.5 | 1.9ms | 5.0ms | — |
| `GET /public-stats/providers` | 30 | 2,983.4 | 0.3ms | 0.5ms | — |

## 2. Live Infrastructure Latency Check

- PostgreSQL 16 + PostGIS (`127.0.0.1:55432`): `latencyMs: 17` on `/api/v1/health/ready`
- Redis `8.12.2` (`127.0.0.1:6379`): `PONG`, active for rate limiting & SSE Pub/Sub

## 3. Scalability Observations & Recommendations

- **Blocked tool:** `k6` is not installed locally (`k6:absent`). Multi-node HTTP load testing remains pending for staging.
- **SSE connection caps:** `MAX_WORKSPACE_SSE_CONNECTIONS = 250` per instance (`domain-outbox.service.ts`). Scale horizontally with Redis Pub/Sub active and sticky or stateless load balancing.
- **Outbox relay polling:** `DEFAULT_RELAY_POLL_INTERVAL_MS = 200`, batch size `50`, safe for multi-instance PostgreSQL via `FOR UPDATE SKIP LOCKED`.
- **Cooldown added (`LG-AUD-001`):** `POST /api/v1/public-stats/refresh` now debounces upstream API fetches to at most once per 120 seconds per instance (consider storing the timestamp in Redis/DB when running multi-instance).
