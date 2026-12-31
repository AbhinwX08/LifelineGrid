# Lifeline Grid — Gzip / Brotli Compression Implementation

## Summary
A zero-dependency HTTP compression middleware was added using Node's built-in `zlib` module and mounted strictly on **public, non-SSE** backend endpoints to reduce JSON payload transfer size without introducing BREACH risk on authenticated or session-scoped routes.

## Implementation
- **Middleware:** `backend/src/common/middleware/compression.ts`
  - Uses Node built-in `zlib` (`br` via Brotli and `gzip` fallback based on `Accept-Encoding`).
  - Sets `Vary: Accept-Encoding` so shared caches distinguish compressed vs. uncompressed variants.
  - Skips payloads smaller than `MIN_COMPRESS_BYTES = 1024`.
- **Mount scope (`backend/src/app.ts`):**
  - Mounted strictly on `/api/v1/public-stats` and `/api/v1/health`.
  - Intentionally **excluded** from `/api/v1/auth/*`, SSE event streams, and sensitive authenticated endpoints (BREACH-safe).
- **Production static asset guidance:**
  - Added `deploy/nginx-compression.conf.example` for reverse-proxy Brotli/Gzip compression of static frontend bundles (`.js`, `.css`, `.svg`, `.json`).

## Live Verification (`http://127.0.0.1:4000`)
Measured directly with `curl` against `GET /api/v1/public-stats/overview`:

| Encoding | Transfer Size | Reduction vs. Identity | Headers |
|---|---:|---:|---|
| `identity` | `112,665 bytes` | Baseline | `Vary: Origin, Accept-Encoding` |
| `gzip` | `6,067 bytes` | **`-94.6%`** | `Content-Encoding: gzip` |
| `br` | `5,014 bytes` | **`-95.5%`** | `Content-Encoding: br` |

Sensitive endpoint check:
- `GET /api/v1/missions` → `401 Unauthorized`, `Cache-Control: no-store`, **not compressed**.

## Limitations & Notes
- Production deployments behind Nginx or a CDN should enable static asset compression using `deploy/nginx-compression.conf.example`.
- No external npm compression dependency was installed.
