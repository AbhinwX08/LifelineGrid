# EXTERNAL DEPENDENCY AND DEMO-SCOPE AUDIT

**Date:** 2026-12-26  
**Demo-Scope Principle:** Lifeline Grid is a **demonstration website**. External production services are **NOT** defects unless the UI falsely claims they are live or a demo flow breaks without them.

---

## Complete External Dependency Register

| External System | Needed for Current Demo? | Configured? | Operational? | Demo Fallback Active? | UI Discloses Actual Status? | Breaks Demo Workflow? | Classification |
|---|---|---|---|---|---|---|---|
| **PostgreSQL 16 + PostGIS 3.4** | No (PGlite works when clean dir used) | No (`docker`/`psql`/`postgres` absent locally) | No | Yes (embedded PGlite WASM; caveat `FA-001`) | Yes (`/health/ready` `postgisAvailable: false`) | No (if fresh `PGLITE_DATA_DIR`) | **3. FUTURE PRODUCTION INTEGRATION** |
| **Redis (`8.12.2`)** | Optional (Enhances demo) | Yes (`backend/.env` `REDIS_URL`) | **Yes (`PONG`)** | Yes (`MemoryStore` + local `EventEmitter`) | Yes (`/health/ready` reports exact mode) | No | **2. OPTIONAL FOR CURRENT DEMO** |
| **Email Provider (SMTP/Webhook)** | No | No (`NOTIFICATION_PROVIDER_MODE=unconfigured`) | No | Yes (in-app notifications; `createEmailWebhookProvider` mock-tested) | Yes (`UNAVAILABLE`, Contact form says not sent) | No | **3. FUTURE PRODUCTION INTEGRATION** |
| **SMS Provider** | No | No | No | Yes (in-app demo queues) | Yes | No | **3. FUTURE PRODUCTION INTEGRATION** |
| **Push Notifications** | No | No | No | Yes (in-app badges/polling) | Yes | No | **3. FUTURE PRODUCTION INTEGRATION** |
| **Road Routing Engine** | No | No (`ROUTING_PROVIDER_MODE=unconfigured`) | No | Yes (simulated Haversine / `UNAVAILABLE`) | Yes (`isSimulatedEta: true` / `SIMULATED`) | No | **3. FUTURE PRODUCTION INTEGRATION** |
| **Live Traffic Provider** | No | No (`TRAFFIC_PROVIDER_MODE=unconfigured`) | No | Yes (none fabricated) | Yes | No | **4. NOT CURRENTLY NEEDED** |
| **External Map Tiles** | No | No (`MAP_PROVIDER_MODE=unconfigured`) | No | Yes (schematic backdrop + List view) | Yes (`SIMULATED LOCATION`) | No | **2. OPTIONAL FOR CURRENT DEMO** |
| **GPS / AVL Hardware** | No | No (`TELEMETRY_MODE=simulation`) | No | Yes (stored synthetic coordinates) | Yes (`SIMULATED LOCATION`) | No | **3. FUTURE PRODUCTION INTEGRATION** |
| **EHR / ABDM Integration** | No | No | No | Yes (Care Mission summaries only) | Yes (`not yet connected`) | No | **3. FUTURE PRODUCTION INTEGRATION** |
| **PACS / LIS Diagnostics** | No | No | No | Yes (`0` attached docs clearly shown) | Yes | No | **4. NOT CURRENTLY NEEDED** |
| **Bedside / Wearable Vitals** | No | No | No | Yes (`—` placeholder readings) | Yes (`Sensor Offline` / `No monitor connected`) | No | **4. NOT CURRENTLY NEEDED** |
| **Monitoring / APM (Sentry/OTel)** | No | No | No | Yes (sanitized `ErrorBoundary` reporter no-op) | Yes (error reference ID shown) | No | **3. FUTURE PRODUCTION INTEGRATION** |
| **Production Web Server & TLS (Nginx)** | No | Config files exist in repo; not deployed locally | No | Yes (single-origin Express `:4000`) | N/A | No | **3. FUTURE PRODUCTION INTEGRATION** |
| **AI Clinical Assistant ("Vitalis")** | No | No | No | Yes (deterministic record-completeness check) | Yes (explicitly labeled non-AI) | No | **4. NOT CURRENTLY NEEDED** |

---

## Summary
- **Required for current demo (missing):** **0** external integrations! All demo needs run locally with PGlite + Node + optional Homebrew Redis.
- **Keep demo simple:** Do **not** install Docker/PostGIS/SMS/EHR purely for demo presentation.
