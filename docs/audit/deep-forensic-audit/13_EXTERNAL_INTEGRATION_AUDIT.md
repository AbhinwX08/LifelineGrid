# 13 — External Integration Audit

**Status:** `VERIFIED` from repo configuration and `admin-governance.service.ts`. All items below are truthfully surfaced as unconfigured or simulated—**zero** fake live claims detected.

| Integration | Current State | Evidence / Fallback | Classification |
|---|---|---|---|
| **SMS / Email / Push Delivery** | Unconfigured | Outbox records stored; no provider credentials/callbacks | `EXTERNAL BLOCKER` |
| **Live Road-Network Routing & Traffic** | Unconfigured | `SIMULATED_HAVERSINE_FALLBACK` / manual ETA | `EXTERNAL BLOCKER` |
| **Live GPS / AVL Telemetry** | Unconfigured | Synthetic/simulated coordinates | `EXTERNAL BLOCKER` |
| **Interactive Map Tiles (Mapbox/OSM)** | Unconfigured | Static backdrop + `2D`/List vector fallback | `EXTERNAL BLOCKER` |
| **Weather API** | Unconfigured | No live external feed | `EXTERNAL BLOCKER` |
| **Live Vitals Hardware / IoT** | Unconfigured | Static/synthetic demo vitals | `EXTERNAL BLOCKER` |
| **`VITALIS` AI / LLM Provider** | Unconfigured | Deterministic non-AI `VITALIS CHECK` summary | `EXTERNAL BLOCKER` |
| **EHR / ABDM Medication & Allergy Ledger** | Unconfigured | Synthetic demo patient context only | `EXTERNAL BLOCKER` |
| **PACS / LIS Diagnostic Attachments** | Unconfigured | No object storage / imaging pipeline | `EXTERNAL BLOCKER` |
| **Redis (Rate Limit + SSE Pub/Sub)** | Unconfigured (`redis-server` missing) | In-memory rate limiter & `EventEmitter` bus | `ENV LIMITATION` / `P2` |
| **Native PostgreSQL 16 + PostGIS 3.4** | Unconfigured locally (`docker`/`psql` missing) | PGlite WASM runtime | `ENV LIMITATION` |
| **APM / Sentry Error Monitoring** | Unconfigured | `console.error` in `ErrorBoundary` + structured stdout logs | `EXTERNAL BLOCKER` |
| **Owner Legal Policies & Contact SMTP** | Unconfigured | Placeholder-free scope disclaimers | `EXTERNAL BLOCKER` |
