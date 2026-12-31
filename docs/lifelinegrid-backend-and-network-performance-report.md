# Lifeline Grid — Backend & Network Performance Report (Prompt 3.3)

**Date:** 2026-12-31  
**Builds directly on Prompt 3.1** (`docs/lifelinegrid-api-performance-report.md`).

---

## 1. Live API Latency Profile (PostgreSQL 16.4 + PostGIS 3.4.3 + Redis)

- **Fast endpoints (`p50 < 10 ms`):** `/health/ready` (`3.5ms`), `/chatbots/admin/monitoring` (`3.0ms`), `/chatbots/me` (`4.0ms`), `/missions` (`4.6–5.1ms`), `/public-stats/overview` (`5.3ms`), `/admin/services/health` (`5.2ms`), `/admin/audit` (`6.0ms`), `/hospitals/me/capacity-reconciliation` (`6.0ms`), `/clinicians/packets` (`6.7ms`), `/admin/overview` (`9.2ms`), `/coverage/districts` (`9.9ms`).
- **Mid-range aggregate endpoints (`p50 = 18–43 ms`):** `/command-centre/map` (`18.5ms`, `157 KB`), `/fleet/me/workspace` (`19.9ms`), `/hospitals/me/overview` (`35.7ms`), `/command-centre/overview` (`39.2ms`), `/clinicians/me/overview` (`42.4ms`, `99.6 KB`).
- **Auth rejection overhead:** `401` (`0.8ms`), `403` (`2.7ms`).

## 2. Caching & Security Alignment

- All non-public `/api/v1/*` routes enforce `Cache-Control: no-store` and `Pragma: no-cache` (Prompt 3.1 `SEC-API-01`), ensuring zero cross-user or cross-tenant response leakage.
- Static hashed Vite assets (`/assets/*.js`, `/assets/*.css`) are safe for immutable long-term caching at a reverse proxy/CDN (`Cache-Control: public, max-age=31536000, immutable`).
- `index.html` is already served with `Cache-Control: no-cache` when `SERVE_FRONTEND_DIST=true`.

## 3. SQL & Payload Recommendations

- **Already completed in Prompt 3.1:** Eliminated `5×H` hospital scalar subqueries and `1×M` mission `MAX(event_occurred_at)` subquery in `command-centre.service.ts`.
- **Deferred (infra-level):** Enable `gzip`/`Brotli` compression at the reverse proxy (or Express) to shrink `/command-centre/map` (`157 KB`), `/public-stats/overview` (`112.7 KB`), and `/clinicians/me/overview` (`99.6 KB`) by ~70–80% on remote links.
