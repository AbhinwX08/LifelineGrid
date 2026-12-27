# 06 — Reliability and Failure Matrix

| Component / Scenario | Normal Behavior | Failure / Edge Behavior | Fallback / Recovery | Truthfulness |
|---|---|---|---|---|
| PostgreSQL 16 / PGlite | ACID transactions + `FOR UPDATE` locks | `503 DATABASE_UNAVAILABLE` / explicit error | No fake success; rollback on partial TX error | Honest |
| Redis `8.12.2` | Shared rate-limit store + Pub/Sub SSE fan-out | Falls back to process-local `MemoryStore` & local `EventEmitter` | `/api/v1/health/ready` reports `rateLimiting.store` & `eventDistribution.mode` accurately | Honest |
| Domain Outbox Relay | `200ms` polling relay, `SKIP LOCKED` safe | Retries up to `MAX_RELAY_ATTEMPTS=5`, then dead-letter table | Admin-only `GET /events/dead-letter` & `POST .../replay` | Honest |
| SSE Streams (`mission` & `workspace`) | Multiplexed `EventSource` with `Last-Event-ID` catch-up | Bounded retries, `resync_required` on replay gap, capacity cap (`250` workspace) | Explicit `POLLING FALLBACK` / `CONNECTION UNAVAILABLE` state | Honest |
| Offline Drafts (`offline-drafts.ts`) | Scoped per `userScope`, strips forbidden secret keys, 24h TTL | Blocks blind replay of `ACCEPT_REFERRAL`, `RESERVE_BED`, `ASSIGN_AMBULANCE`, etc. | Cleared on logout & session expiry (`LG-AUD-004`) | Honest |
| GPS Tracking (`tracking.routes.ts` & `offline-sync`) | Updates coordinates + history + domain event | Rejects stale/older timestamps (`409 STALE_LOCATION_UPDATE` / `CONFLICT`) & cross-unit crew updates (`403`) | Preserves newer accepted server position | Honest |
| External Routing (OSRM) | Multi-route road-network calculation when configured | Deterministic Haversine straight-line fallback | Explicitly flagged `SIMULATED_HAVERSINE_FALLBACK` (`isVerifiedExternal: false`) | Honest |
| External Stats (World Bank / WHO / Open-Meteo) | DB-cached national stats + TTL weather | Rate limit + 120s cooldown debounce (`LG-AUD-001`), preserves prior valid rows on upstream failure | Flags `isStaleFallback` / `MIXED_EXTERNAL_AND_FALLBACK` | Honest |
| Service Worker (`sw.js`) | Caches shell assets only in production builds (`LG-AUD-005`) | Never intercepts/caches `/api/*` or auth endpoints | Network-first with offline `index.html` fallback | Honest |
| External Notifications (SMS/Email/Push) | In-app notifications persisted | External channels unconfigured | Reports `NOT_CONFIGURED` / never fakes `DELIVERED` | Honest |
