# Prompt 12 — Failure Recovery Plan

1. **SSE Disconnect / Browser Offline:** Persist every event in `mission_events` BEFORE broadcasting to `missionOutboxBus`. On disconnect, `useMissionSse` enters `RECONNECTING` with bounded exponential backoff (2s → 16s, max 5 tries), then `POLLING FALLBACK`. When `navigator.onLine === false`, report `CONNECTION UNAVAILABLE` truthfully.
2. **Notification Failure:** Notification dispatch never rolls back an already committed mission/referral transaction (`IN_APP` fallback active; external providers remain `UNAVAILABLE`).
3. **Routing Provider Unavailable:** Falls back transparently to `SIMULATED_HAVERSINE_FALLBACK` (`SIMULATED ETA`).
4. **Mid-Transaction DB Failure:** All multi-table writes (`oneTapShiftCheckIn`, assignment, referral decision, handover) execute inside `db.withTransaction(...)` so any thrown error rolls back atomically with zero partial state.
5. **Graceful Server Shutdown (`SIGINT`/`SIGTERM`):** Stop accepting new requests, close active SSE streams cleanly, call `closeIdleConnections()` / `closeAllConnections()` (after brief grace), close DB pool, exit `0`.
6. **Stale Dashboard Snapshot:** `TricityCommandCentre` tracks snapshot age every 15s and flags data older than 60s as `STALE SNAPSHOT` with exact elapsed age and explicit `Retry / Refresh` button.
