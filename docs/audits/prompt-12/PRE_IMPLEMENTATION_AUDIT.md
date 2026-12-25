# Prompt 12 — Pre-Implementation Audit

**Date:** 2026-12-25
**Baseline:** Prompts 01–11 complete (`62/62` backend tests, `3/3` Playwright E2E + axe-core checks passed).
**Environment:** Node `v24.21.0`, npm `11.19.0`, embedded `@electric-sql/pglite` `0.6.4`, Google Chrome `159.0.8154.113`.
**Still Unavailable Locally:** `docker`, `psql`, `postgres`, `redis-server`, `k6`, Python PDF parsers.

## Uploaded Reference Document Note
`LifelineGrid_Aftermodel.pdf` remains stored at `.user_uploaded/media_1798177859141_8058dd12.pdf` (`1,416,172` bytes); no PDF text extraction utility is installed locally, so no unverified PDF claims are introduced.

## Key Real Findings
1. **Graceful shutdown (`backend/src/server.ts`, P2):** `server.close()` does not explicitly drain/terminate active SSE keep-alive connections (`closeIdleConnections`/`closeAllConnections` + `missionOutboxBus` shutdown), risking a 10s forced exit during restarts. Also logs stale `(Phase 1 foundation)`.
2. **SSE stream hygiene (`backend/src/modules/missions/mission.routes.ts`, P2):** Emits `event: mission_event` without an `id:` field, lacks an explicit max-concurrent-connections cap, and binds cleanup only to `req.on('close')` (good practice also catches `res.on('close')` with idempotent teardown).
3. **Frontend SSE memory & offline truth (`frontend/src/hooks/useMissionSse.ts`, P2):** `seenIdsRef` grows unbounded over long shifts; does not distinguish `navigator.onLine === false` (`CONNECTION UNAVAILABLE`) from retry exhaustion (`POLLING FALLBACK`); resets backoff correctly on open.
4. **Command Centre staleness UX (`frontend/src/components/command-centre/TricityCommandCentre.tsx`, P2):** Displays static `capturedAt` without marking snapshots older than the operational freshness window (60s) as stale or offering a live elapsed age counter.
5. **Landing & scaffold badge copy (`LandingPage.tsx:253`, `PortalScaffoldPage.tsx:24`, P3):** Still prefixes `Scheduled:` onto implemented portal badges.
6. **Concurrency integration proof (P1):** Existing `FOR UPDATE`, `event_idempotency_records`, `CONCURRENT_ASSIGNMENT_CONFLICT` (`409`), and version checks exist in code — Prompt 12 must prove Scenarios A–F explicitly with concurrent `Promise.all` database-backed tests.
7. **PostGIS / Docker / External Providers (Environment/External):** `docker`, `postgres`, `redis-server`, and external SMS/email/push/routing/tile keys remain unavailable locally.
