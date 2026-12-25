# Prompt 12 — Reliability Risk Register

| ID | Severity | Risk | Existing Control | Gap / Action |
|---|---|---|---|---|
| REL-01 | **P1** | Simultaneous dispatcher assignment of the same ambulance | `FOR UPDATE` + `CONCURRENT_ASSIGNMENT_CONFLICT` (`409`) in `ambulance-recommendation.service.ts` | Add explicit `Promise.all` concurrent DB integration test proving exactly 1 winner & 1 `409` |
| REL-02 | **P1** | Concurrent hospital referral acceptance / stale version overwrite | `FOR UPDATE` + `version_number` in `referral.service.ts` | Add explicit concurrent acceptance + stale version + expired/cancelled referral tests |
| REL-03 | **P1** | Destination change racing with acceptance or crew escalation | Guarded replacement referral + `FOR UPDATE` on `care_missions` | Add explicit concurrent integration test confirming original accepted referral preserved |
| REL-04 | **P2** | Restart hanging 10s on open SSE sockets | `server.close()` with 10s hard kill | Add active SSE connection cap + graceful drain/close on `SIGINT`/`SIGTERM` |
| REL-05 | **P2** | SSE stream lacks `id:` cursor & bounded client limit | `missionOutboxBus` `setMaxListeners(200)` | Add `id:` field, idempotent teardown, max-connection guard (`429`/`503` on cap), bounded client `seenIds` |
| REL-06 | **P2** | Command Centre shows aged snapshot without stale badge | Manual `Refresh KPIs` button | Add live age ticker + amber `STALE SNAPSHOT` warning after 60s + explicit Retry |
| REL-07 | **P2** | Browser offline vs polling fallback conflated | `useMissionSse.ts` returns `POLLING FALLBACK` | Add `offline`/`online` listeners returning `CONNECTION UNAVAILABLE` truthfully when offline |
| REL-08 | **P3** | Stale `Scheduled:` prefix on portal cards & `Phase 1 foundation` server log | None | Remove `Scheduled:` prefix and update startup log message |
| REL-09 | **External** | SMS/email/push, live road routing, paid map tiles unconfigured | Truthful `UNAVAILABLE` / `SIMULATED ETA` / offline grid | Keep explicitly marked |
| REL-10 | **Env** | Docker / PostgreSQL 16 / PostGIS 3.4 / Redis / k6 unavailable locally | PGlite dev/test + Compose/CI authored | Document honest boundary; do not claim native Postgres/PostGIS verification |
