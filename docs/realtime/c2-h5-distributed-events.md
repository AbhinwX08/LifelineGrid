# C2, C3 & H5 Real-Time Consistency, Browser ACKs & Distributed Event-Health Architecture

**Status:** Implemented and verified (Prompts 7B & 7A).  
**Scope:** Multi-instance PostgreSQL 16 + PostGIS + Redis Pub/Sub + SSE event pipeline.

---

## 1. C2 — Atomic REST Snapshot & SSE Cursor Consistency

### Protocol (Version 1)
1. **Atomic Snapshot Read:** `captureSnapshotWithCursor(db, tenantId, readFn)` in `backend/src/modules/events/domain-outbox.service.ts` runs both domain reads and `computeSafeReplayCursor(tx, tenantId)` inside the same PostgreSQL `REPEATABLE READ READ ONLY` transaction.
2. **Cursor Contract:** Workspace overview (`GET /api/v1/workspaces/:workspaceType/overview`) and patient overview (`GET /api/v1/patients/me/missions`) return a backward-compatible `syncCursor` (`safeCursor`, `latestSequenceId`, `snapshotCapturedAt`, `cursorVersion: 1`). Internal `tx_id`/`xmin` fields are never exposed.
3. **Commit-Order Safety:** Both replay frames and live SSE frames pin their SSE `id:` to `<= safeCursor` so a client never skips an in-flight earlier transaction.
4. **Future / Foreign-Tenant Cursor Protection:** `requested > latest` for the authenticated tenant forces `resyncRequired: true`.
5. **Client Handoff:** `frontend/src/hooks/workspaceSseManager.ts` exposes `seedWorkspaceCursor(userId, safeCursor)` and `getWorkspaceCursor(userId)`, scoped to `authGeneration` and cleared on `closeAllWorkspaceSseStreams()`.

---

## 2. C3 — Browser Event Processing Acknowledgements (`0033_browser_event_acks.sql`)

### Delivery & Clinical Independence Semantics
Browser processing acknowledgements distinguish **delivery/UI processing** from **clinical workflow completion**:
- A `PROCESSED` acknowledgement records only that an authenticated browser tab consumer finished executing its registered subscriber handlers for that `eventId` without throwing.
- **A browser ACK NEVER completes a mission assignment, hospital referral acceptance, or clinical handover.**
- Delivery semantics are **at-least-once with idempotent processing** (not exactly-once across browser crashes/network failures).

### Data Model & Rollback
- Table: `browser_event_acks` keyed by `UNIQUE (tenant_id, event_id, user_id, consumer_id)`.
- States: `PROCESSED`, `FAILED`, `RETRY_REQUIRED`.
- Failure categories: `HANDLER_ERROR`, `NETWORK_ERROR`, `TIMEOUT`, `INVALID_PAYLOAD`, `UNKNOWN`.
- Zero clinical payloads, zero secrets, zero `tx_id`/`xmin`.
- Rollback SQL: `database/migrations/down/0033_down.sql`.

### API (`POST /api/v1/events/acks`)
- Requires `requireAuth`, `requireCsrf`, rate limit (`300/min`), and strict Zod validation.
- Verifies event existence inside `principal.tenantId` (`404` otherwise, no cross-tenant leak).
- Verifies recipient authorization using `isEventAuthorizedForRecipient` (`403` otherwise).
- Transitions:
  - `FAILED`/`RETRY_REQUIRED` → `PROCESSED`: increments `attempt_count`, records `acknowledged_at`.
  - Duplicate `PROCESSED` → `PROCESSED`: increments `duplicate_count`, preserves original `acknowledged_at`.
  - Late `FAILED` after `PROCESSED`: ignored (never downgrades `PROCESSED`).

### Multi-Tab, Retry & Retention
- Each browser tab generates an independent `consumerId` (`tab-<uuid>`), so Tab A's ACK never suppresses Tab B's visibility or falsely implies Tab B processed the event.
- Failed ack HTTP calls retry up to `3` times with bounded exponential backoff (`max 50` pending), cleared synchronously on logout/account switch.
- Retention pruning runs inside `retention-pruner.service.ts` (advisory-locked, bounded batch): deletes `PROCESSED` rows older than `7` days and unresolved `FAILED`/`RETRY_REQUIRED` rows older than `30` days.

---

## 3. H5 — Shared, Durable, Cross-Instance Event-Health Observability (`0032_event_runtime_instances.sql`)
- Heartbeat interval: `15s` (`unref()` timer); stale threshold: `60s`; stopped-row retention: `24h`.
- `GET /api/v1/events/health` (`ADMIN`-only) separates durable tenant-scoped outbox counts, durable `audit_events` DLQ replay counts, durable tenant-scoped `browserAcks` C3 metrics (`clientProcessingAckSupported: true` when `0033` is present), per-instance heartbeats, and summed reported instance diagnostics with explicit `dataQuality.partialReporting` disclosures.
- Rollback SQL: `database/migrations/down/0032_down.sql`.

---

## 4. Demo Seed Safety, Provenance & Public-Token Policy
- **Credentials:** `backend/src/db/seed-credentials.ts` enforces explicit `DEMO_SEED_PASSWORD` outside automated tests (`NODE_ENV=test` / `VITEST=true`) and blocks `NODE_ENV=production`.
- **Frontend login:** `frontend/src/config/demo-accounts.ts` never embeds backend seed passwords in frontend bundles. `GET /api/v1/auth/demo-mode` returns `demoModeEnabled: false` in production and `passwordAutofillSupported: false`.
- **Provenance:** Canonical TRUSTNET states (`VERIFIED_CURRENT`, `REPORTED`, `STALE`, `UNKNOWN`, `SUSPENDED`) are preserved while simulated origin is surfaced via `is_demo`, `info_source = 'SIMULATED_DEMO_REGISTRY'`, `source = 'SIMULATED_DEMO_PORTAL'`, `source_channel` (`SIMULATION` / `SIMULATION_HOSPITAL_PORTAL`), API `dataProvenance`, and UI `DEMO` / `SIMULATED · DEMO DATA` badges.
- **Historical vs Fresh Cases:** `CM-2026-DEMO-0001` is a preloaded closed historical sample (`is_historical_sample: true`), sorted after active non-closed missions in the Dispatcher queue. Its public status token is CSPRNG-generated (or read from `DEMO_CM_PUBLIC_TOKEN`), SHA-256 hashed only, rotated on re-seed (invalidating old token), revocable, and expires in 24h.
- **City scope:** Default `core` profile stays strictly `demo-metro` (`IN-DEMO-01`). Optional `tricity`, `expanded`, and `scale10x` profiles remain opt-in.

---

## 5. Known Limitations
- External alerting integrations (`externalAlertingSupported: false`: SMS, email, pager, live push) remain unconfigured (tracked as H3).
- Browser processing ACKs provide **at-least-once** visibility; they cannot guarantee exactly-once UI processing across abrupt browser crashes between handler completion and the HTTP ACK request.
- Historical diagnostics from terminated and pruned (`>24h`) API instances are intentionally excluded from `summedInstanceDiagnostics`.
