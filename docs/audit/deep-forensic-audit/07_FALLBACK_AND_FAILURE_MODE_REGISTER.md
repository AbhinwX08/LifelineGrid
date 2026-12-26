# 07 — Fallback and Failure Mode Register

**Status:** `VERIFIED` from backend source inspection.

| Area / Dependency | Primary Mechanism | Current Fallback Behavior | Honest / Safe? | Gap / Risk |
|---|---|---|---|---|
| **Road Routing & Traffic ETA** | External routing provider boundary | `SIMULATED_HAVERSINE_FALLBACK` / manual ETA | **YES** — explicitly tagged simulated | Live road geometry & traffic ETA unavailable |
| **SSE Live Updates** | `missionOutboxBus` (`EventEmitter`) | Frontend authenticated polling fallback; `MAX_SSE_CONNECTIONS` cap returns controlled rejection; graceful shutdown closes streams (`server.ts:30`) | **YES** for single instance | Single-process only; fails to broadcast across multiple replicas without Redis pub/sub |
| **TRUSTNET & Referral Expiry** | Evidence/referral TTL timestamps | On-demand sweep (`sweepExpiredPassports`, `sweepExpiredReferrals`) during reads/manual POST | **PARTIAL** — no stale data served on swept reads | No background cron daemon; idle expired records wait until next read/call |
| **Database Engine** | PostgreSQL 16 + PostGIS | PGlite WASM (`DATABASE_ENGINE=pglite`) for local dev/test | **YES** for demo/CI | PostGIS spatial behavior & multi-process locking `NOT TESTED` on native PG |
| **Rate Limiting** | `express-rate-limit` | In-memory store per process | **PARTIAL** | Resets on restart; unshared across horizontal replicas |
| **Admin CSV Export** | Relative `<a href="/api/v1/admin/audit/export">` | Works via Vite `dev` proxy only | **NO (Defect)** | **Breaks** on Vite `preview` (`:4173`) or split-origin deploy without reverse proxy |
| **Map Tiles / Backdrop** | Static dark city map fallback / 2D regional map | 2D vector / List fallback views | **YES** — labeled regional demo | No live tile server or GPS/AVL feed |
| **Notifications (SMS/Email/Push)** | Durable outbox + provider boundary | Recorded internally; external delivery unconfigured | **YES** — Admin surfaces `Degraded` | External recipients receive nothing |
| **React Rendering Errors** | `ErrorBoundary` (`App.tsx`) | Fallback screen with `Reload Application` button | **YES** | Logs only to `console.error`; no APM/Sentry reporting |
| **API / Auth Failure on `/login`** | `LoginPage` handles `ApiClientError` | Routes `ACCOUNT_PENDING_APPROVAL` → `/pending-approval`, `ACCOUNT_SUSPENDED` → `/suspended`, else displays inline alert | **YES** | Pre-login `/auth/me` probe emits expected `401` in browser console |
| **Permission Naming Drift** | `referral:review` vs `referral.review` | Defensive dual-check in `clinician.routes.ts:16` & `clinical-coordination.routes.ts:22` | **YES** (safe, no bypass) | Dead `WorkspaceShellPage.tsx:244` only checks `referral:review` |
