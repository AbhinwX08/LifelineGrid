# Ambulance Allocation Engine Architecture (Planned: Prompt 05)

> Core Principle: **The nearest ambulance is not automatically the most suitable ambulance.**

## Two-Stage Pipeline

### Stage 1: Hard Eligibility Filter (Deterministic)
An ambulance is **excluded** before scoring if any of the following fail:
- `availability_status !== 'AVAILABLE'` or active mission exists
- Outside the request's `city_code` / service coverage zone
- Vehicle type does not meet minimum required tier (e.g., `BLS` cannot serve an `ALS`/`ICU` requirement unless no higher tier is available and clinical escalation rules explicitly permit it)
- Required equipment tags are missing (e.g., defibrillator, ventilator, oxygen)
- Stale telemetry beyond configured threshold (unless marked as depot-ready in simulation)

### Stage 2: Weighted Multi-Factor Scoring
Eligible units are ranked using a transparent, explainable score object persisted in `ambulance_assignments.allocation_score_json`:

```text
score =
  w_eta       * normalizedEtaScore(routeDuration + trafficDelay) +
  w_distance  * normalizedRoadDistanceScore(roadDistanceMeters) +
  w_equip     * capabilityMatchScore(equipmentTags, ambulanceType) +
  w_traffic   * roadConditionPenalty(congestionLevel) +
  w_coverage  * zoneBalanceScore(remainingIdleUnitsInZone)
```

- **Explainability**: Every assignment stores the exact factor breakdown and weight version so administrators can audit why unit A beat unit B.
- **No unsafe autonomous medical decisions**: Triage severity and minimum ambulance tier come from explicit assessment inputs, never from opaque heuristics or unverified AI guesses.
- **Transactional reservation**: Winning ambulance is locked via `SELECT ... FOR UPDATE` and guarded by partial unique indexes so concurrent requests cannot double-book one vehicle.
