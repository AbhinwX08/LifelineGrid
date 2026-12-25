# Hospital Referral & Token Architecture (Planned: Prompt 06)

> Core Principle: **Clinical suitability and receiving capability always take priority over cost/affordability.**

## Ranking Criteria (Ordered by Priority)

1. **Receiving Capability (Hard Gate)**: Hospital must have the required department (`TRAUMA`, `CARDIAC`, `STROKE`, `ICU`, etc.) marked `receiving_capable = true` and not on full diversion.
2. **Emergency Severity Match**: High/critical emergencies prioritize specialized centers with verified capacity over lower-tier facilities.
3. **Real Capacity Availability**: `available_beds > 0` (and `available_icu_beds > 0` when required).
4. **Estimated Arrival Time (ETA)**: Derived from the routing adapter (never straight-line distance alone when routing is enabled).
5. **Geographic Suitability**: Within city service coverage and reachable route geometry.
6. **Patient Affordability (Secondary Tie-Breaker)**: Applied only among clinically suitable, available hospitals within acceptable ETA margin.

## Referral Token Lifecycle

```text
ISSUED -> ACTIVE -> ACCEPTED -> REDEEMED (at handover)
   |         |
   +--> EXPIRED / REVOKED (on timeout, cancellation, or rejection cascade)
```

- Tokens are cryptographically random opaque codes (`UNIQUE` in `referral_tokens`), never sequential integers.
- Each token is bound to one `emergency_request_id` and expires automatically if unused.
- Only the currently `ACCEPTED` hospital may redeem the token during handover.

## Acceptance, Rejection & Oversight

- Hospitals must explicitly **Accept** or **Reject** pending referrals.
- **Rejections require a structured `reason_code`** (e.g., `NO_ICU_BED`, `EQUIPMENT_UNAVAILABLE`, `SURGICAL_TEAM_OCCUPIED`, `FACILITY_DIVERSION`) plus optional clinical note.
- Upon rejection, the engine cascades immediately to the next highest-ranked eligible hospital and logs an immutable `referral_decisions` record.
- Repeated unjustified or high-frequency rejections within a rolling window trigger `flagged_for_review = true` and surface in the **Administrator Portal** review queue.
