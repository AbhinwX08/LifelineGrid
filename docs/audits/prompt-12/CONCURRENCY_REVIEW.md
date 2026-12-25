# Prompt 12 — Concurrency Review

## Existing Database Locking & Idempotency Mechanisms Inspected
- **Ambulance assignment (`ambulance-recommendation.service.ts`):** Uses `SELECT ... FOR UPDATE` on mission, recommendation, and ambulance rows inside `db.withTransaction(...)`, checks `event_idempotency_records`, and raises `409 CONCURRENT_ASSIGNMENT_CONFLICT` when double-allocation is detected.
- **Hospital referrals (`referral.service.ts`):** Uses `FOR UPDATE OF cm`, `version_number` increments, `event_idempotency_records`, and rejects duplicate/expired/conflicting status transitions with `409`.
- **Mission lifecycle & handover (`mission-lifecycle.service.ts`):** Uses `FOR UPDATE` on `care_missions` and `handover_observations` (`FOR UPDATE OF ho`), `current_version_number` increments, and `idempotency_key` deduplication on `mission_events`.

## Scenarios To Verify with Real Concurrent DB Tests (`backend/tests/resilience.test.ts`)
- **Scenario A:** Two simultaneous dispatcher assignments of the same ambulance → 1 succeeds (`201`), 1 fails (`409`), zero duplicate active assignments.
- **Scenario B:** Two simultaneous hospital acceptances of the same referral → 1 succeeds, 1 rejected (`409`), zero duplicate acceptance events.
- **Scenario C:** Destination change requested while original referral is accepted → original accepted referral stays historically intact; replacement stays `PENDING`.
- **Scenario D:** Crew escalation alongside dispatcher transition → neither event silently lost; append-only `mission_events` preserves both.
- **Scenario E:** Duplicate emergency intake with same `idempotencyKey` → single `care_missions` row created.
- **Scenario F:** Duplicate family second-referral submission → safely deduplicated, zero plaintext tokens.
