# LIFELINE GRID — MONITORING & ALERTING

**Phase:** Prompt 15  
**Date:** 2026-12-25  
**Status:** Probes, structured logging, and Admin health API **VERIFIED**; external APM/Prometheus/PagerDuty sink **CONFIGURATION REQUIRED**.

---

## 1. Existing Telemetry Foundations (Already in Code)

| Surface | Endpoint / File | Output / Behavior | Status |
|---|---|---|---|
| Liveness Probe | `GET /api/v1/health/live` | `200` with `status: "ok"`, `uptimeSeconds`, `environment`, `x-request-id`. Exempt from rate limiting. | **VERIFIED** |
| Readiness Probe | `GET /api/v1/health/ready` | Checks DB `SELECT 1`, PostGIS presence, `schema_migrations` count, latency ms. Returns **`503`** if configured DB is unreachable; `status: "ready"` only when PostGIS is enabled. | **VERIFIED** |
| Admin Service Health API | `getServiceHealthReport` ([admin-governance.service.ts](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/backend/src/modules/admin/admin-governance.service.ts)) | Reports live status for REST API, DB & migrations, In-App notifications, External notifications (`NOT_CONFIGURED`), Routing provider (`NOT_CONFIGURED`), SSE bus, and scheduled sweeps (`UNKNOWN`). | **VERIFIED** |
| Structured Logs | `pino` + `pino-http` ([logger.ts](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/backend/src/config/logger.ts)) | JSON logs on stdout with `requestId`, `service: "lifeline-grid-api"`, `env`, and strict secret/cookie/token redaction. | **VERIFIED** |
| Graceful Shutdown Signal | [server.ts](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/backend/src/server.ts) | Logs `activeSseStreams` on `SIGINT`/`SIGTERM`, drains streams cleanly, closes DB pool (`10s` safety exit timeout). | **VERIFIED** |
| Operational Incident Table | `operational_incidents` (migration `0013`) | Admin-managed DB incident register with severity, owner, component, reference ID. | **VERIFIED** |
| Command Centre Freshness | `TricityCommandCentre.tsx` | Live snapshot age counter + `STALE SNAPSHOT` warning banner after `60s`. | **VERIFIED** |

## 2. Recommended Metrics to Wire in Staging (Not Yet Exported)

No Prometheus `/metrics` endpoint or OpenTelemetry exporter is currently installed. Wire these at the cloud/APM layer before controlled pilot:

- **HTTP / API:** Request rate, error rate (`4xx`/`5xx`), latency `p50`/`p95`/`p99` per route, `429 RATE_LIMITED` count.
- **SSE Capacity:** Active streams vs `MAX_SSE_CONNECTIONS` (`100` per instance), `503 SSE_CAPACITY_REACHED` count.
- **Database:** Active pool connections vs `DATABASE_POOL_MAX`, query latency, lock wait / serialization conflicts (`409`), replication lag, disk utilization.
- **Domain Signals (Privacy-Safe Aggregates):**
  - Unallocated active missions older than threshold.
  - Pending hospital referrals approaching SLA expiry.
  - TRUSTNET passports transitioning to `STALE` / `SUSPENDED`.
  - Districts triggering Coverage Guard `WARNING` or `CRITICAL_GAP`.
  - Notification outbox failure/retry queue depth.

## 3. Initial Alert Thresholds (Proposed)

| Alert | Condition | Severity | Escalation |
|---|---|---|---|
| API Down | `/health/live` fails 3× consecutive checks (90s) | Critical (Page) | On-call engineer |
| DB Unreachable / PostGIS Missing | `/health/ready` returns `503` OR `postgisAvailable == false` in prod | Critical (Page) | On-call engineer + DBA |
| Elevated `5xx` Error Rate | `> 2%` over 5 minutes | High (Page) | On-call engineer |
| High API Latency | `p95 > 1000ms` over 5 minutes (staging Postgres baseline TBD) | Warning (Slack/Ticket) | Backend owner |
| SSE Near Capacity | Active streams `>= 80%` of `MAX_SSE_CONNECTIONS` (80/100) | Warning (Slack) | Platform owner |
| Auth Brute-Force / Rate Limit Spike | Surge in `401`/`429` from single IP/tenant | Warning (Security log) | Security owner |
| Backup Failed / Restore Drill Overdue | Daily `backup-postgres.sh` non-zero exit OR > 7d since last drill | High (Ticket/Page) | DBA / Infra owner |
| Scheduled Expiry Sweeps Missing | Note: sweeps currently run on-demand only (`UNKNOWN` in health report) | Info (Roadmap) | Add dedicated worker/cron before pilot |

## 4. Log Shipping & Retention Guidance

- Ship stdout JSON logs to centralized aggregator (Loki / CloudWatch / Datadog / ELK).
- Never log raw patient clinical descriptions, auth tokens, cookies, or database passwords.
- Confirm Pino redaction (`LOG_REDACT_PATHS`) in staging by emitting a synthetic test request with `Authorization` + `Cookie` headers and inspecting the ingested log entry.
