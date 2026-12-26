# LIFELINE_GRID_EXTERNAL_DEPENDENCY_REGISTER

## 1. Key Installed Dependencies (`VERIFIED`)

- **Frontend (`frontend/package.json`):** `react` `^19.1.0`, `react-dom` `^19.1.0`, `react-router-dom` `^7.6.0`, `framer-motion` `^15.0.3`, `lucide-react` `^0.511.0`, `maplibre-gl` `^6.23.1`, `tailwindcss` `^4.1.0`, `vite` `^6.3.5`, `typescript` `^5.8.3`.
- **Backend (`backend/package.json`):** `express` `^5.1.0`, `@electric-sql/pglite` `^0.6.4`, `pg` `^8.16.0`, `jose` `^6.3.1`, `zod` `^4.0.0`, `helmet` `^8.1.0`, `cors` `^2.8.5`, `cookie-parser` `^1.4.7`, `express-rate-limit` `^8.0.0`, `pino` `^9.7.0`, `pino-http` `^10.5.0`, `dotenv` `^17.2.0`.
- **Note:** Zero unused duplicate charting or icon libraries added (`PeakChart` uses zero extra packages; `SkateDeckRail` & `FlipLink` use zero extra packages).

## 2. Unconfigured External Services & Infrastructure Blockers

| Dependency | Current State | Fallback Active | Required for Production? |
|---|---|---|---|
| **Native PostgreSQL 16 + PostGIS 3.4** | Missing locally (`docker`/`psql` absent) | PGlite WASM (`12/14` migrations applied) | **YES** |
| **Redis** | Missing locally (`redis-server` absent) | In-memory rate limit + `EventEmitter` SSE | **YES** (multi-instance) |
| **SMS / Email / Push Provider** | Unconfigured | Durable in-app outbox (`IN_APP_ONLY`) | **YES** |
| **Live Road-Network Routing & Traffic** | Unconfigured | `SIMULATED_HAVERSINE_FALLBACK` | **YES** |
| **Map Tile Server (Mapbox/OSM/Self-hosted)** | Unconfigured | Static backdrop + `2D`/List vector views | **YES** |
| **Live GPS / AVL Telemetry** | Unconfigured | Synthetic simulated locations | **YES** |
| **EHR / ABDM Medication & Allergy Ledger** | Unconfigured | Honest `Unavailable` / `Restricted` states | **YES** (clinical phase) |
| **PACS / LIS Diagnostic Attachments** | Unconfigured | Honest `0 Attached` / `No Files` states | **YES** (clinical phase) |
| **Live Vitals Hardware / IoT** | Unconfigured | Honest `Sensor offline` (`—`) | Optional / clinical |
| **`VITALIS` AI / LLM Provider** | Unconfigured | Deterministic non-AI `VITALIS CHECK` | Optional |
| **APM / Sentry / OpenTelemetry** | Unconfigured | `console.error` + Pino stdout JSON logs | **YES** |
| **Weather API** | Unconfigured | Honest `Weather unavailable` pill | Optional |
| **Owner Legal Policies & Contact SMTP** | Unconfigured | Honest pending-publication notices | **YES** |
| **Nginx / TLS / `k6` Load Runner** | Config files present; binaries absent locally | Local Vite preview / Node HTTP | **YES** |
