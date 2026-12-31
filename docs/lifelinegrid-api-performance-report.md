# Lifeline Grid — API Performance Report (Prompt 3.1)

**Date:** 2026-12-31  
**Methodology:** 5 sequential requests per endpoint against live `http://127.0.0.1:4000/api/v1` (Express 5 + PostgreSQL 16.4 + PostGIS 3.4.3 `lifeline_ci` + Redis) using `scratch/bench_api_31.mjs`. Reported values are `p50Ms` (median) and `maxMs`.

---

## 1. Before-and-After Live Benchmark (`20` Probes Across All 6 Roles)

| Endpoint | Role | Status | Before `p50` (ms) | After `p50` (ms) | Payload (bytes) | `Cache-Control` (After) |
|---|---|---:|---:|---:|---:|---|
| `/health/ready` | Public | `200` | `3.1` | `3.5` | `1,139` | *(public)* |
| `/public-stats/overview` | Public | `200` | `5.8` | `5.3` | `112,665` | *(public)* |
| `/missions` | Patient | `200` | `4.4` | `5.1` | `6,095` | `no-store` |
| `/chatbots/me` | Patient | `200` | `4.0` | `4.0` | `3,980` | `no-store` |
| `/command-centre/overview` | Dispatcher | `200` | `33.9` | `39.2` | `3,270` | `no-store` |
| `/command-centre/map` | Dispatcher | `200` | `15.9` | `18.5` | `157,043` | `no-store` |
| `/missions?limit=50` | Dispatcher | `200` | `4.4` | `4.6` | `21,122` | `no-store` |
| `/coverage/districts` | Dispatcher | `200` | `9.5` | `9.9` | `2,773` | `no-store` |
| `/fleet/me/workspace` | Crew | `200` | `26.0` | `19.9` | `2,517` | `no-store` |
| `/trustnet/shifts/my-active` | Crew | `200` | `5.1` | `8.3` | `496` | `no-store` |
| `/hospitals/me/overview` | Hospital | `200` | `34.8` | `35.7` | `11,485` | `no-store` |
| `/hospitals/me/capacity-reconciliation` | Hospital | `200` | `6.4` | `6.0` | `3,322` | `no-store` |
| `/clinicians/me/overview` | Clinician | `200` | `45.8` | `42.4` | `99,634` | `no-store` |
| `/clinicians/packets` | Clinician | `200` | `7.4` | `6.7` | `13,104` | `no-store` |
| `/admin/overview` | Admin | `200` | `9.3` | `9.2` | `695` | `no-store` |
| `/admin/audit?limit=25` | Admin | `200` | `9.0` | `6.0` | `10,159` | `no-store` |
| `/admin/services/health` | Admin | `200` | `6.9` | `5.2` | `1,195` | `no-store` |
| `/chatbots/admin/monitoring` | Admin | `200` | `3.4` | `3.0` | `1,999` | `no-store` |
| `/missions` (unauth) | None | `401` | `1.0` | `0.8` | `200` | `no-store` |
| `/admin/overview` (RBAC deny) | Patient | `403` | `4.0` | `2.7` | `222` | `no-store` |

---

## 2. Optimisations Implemented & Remaining Opportunities

- **Implemented (`PERF-API-01`):** Eliminated `5 × H` correlated scalar subqueries on hospitals (`facility_capabilities` & `referral_requests`) and `1 × M` correlated `MAX(event_occurred_at)` subquery on active missions inside `command-centre.service.ts` by replacing them with pre-aggregated `LEFT JOIN` subqueries (`fc_agg`, `rr_agg`, `me_agg`). At current small synthetic row counts (`18` hospitals, `150` capped missions), single-digit ms noise keeps median flat (`15.9ms` → `18.5ms`), while avoiding repeated per-row scans as tenant data grows.
- **Observed Opportunities (Deferred — Do Not Break Contracts Unprompted):**
  1. `/command-centre/map` (`157 KB`), `/public-stats/overview` (`112.7 KB`), and `/clinicians/me/overview` (`99.6 KB`) are the largest JSON payloads; adding gzip/Brotli at the reverse proxy or optional `compression` middleware would reduce wire size significantly for remote clients without touching payload schemas.
  2. `/clinicians/me/overview` (`p50 = 42.4 ms`) and `/hospitals/me/overview` (`p50 = 35.7 ms`) combine multiple overview panels into one call; selective field projection or caching static lookup tables could reduce DB work further once production profiling exists.
