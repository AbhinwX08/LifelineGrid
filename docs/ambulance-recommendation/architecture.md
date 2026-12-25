# Eligibility-First Ambulance Recommendation Engine & District Coverage Guard

## 1. Core Principle

> **A resource must pass all mandatory eligibility gates before it can compete in ranking.**
> Low ETA or proximity **never** compensates for failed mandatory eligibility.
> The system **recommends**; an authorized human dispatcher **decides**.

- No automatic dispatch without human authorization.
- No opaque AI scoring or autonomous clinical diagnosis.
- No overriding `SUSPENDED` or failed mandatory eligibility gates.
- Coverage Guard is strictly advisory — it warns about home-district reserve impact and never auto-holds or auto-moves vehicles.

## 2. Pipeline Architecture

```text
Care Mission / Intake
  -> mission-requirements.service.ts  (non-diagnostic operational profile extraction)
  -> eligibility-engine.service.ts    (DB discovery + 8 mandatory gates + exclusion codes)
  -> travel-estimation.service.ts     (honest simulated haversine ETA ranges)
  -> coverage-guard.service.ts        (live district reserve calculation & breach checks)
  -> recommendation-ranking.service.ts(deterministic weighted scoring, eligible only)
  -> ambulance-recommendation.service.ts (persistence, expiry, live revalidation, overrides)
  -> Care Mission Event Engine + audit_events + mission_outbox_events
```

## 3. Mandatory 8 Eligibility Gates

| Gate Code | Verification Basis | Failure Exclusion Codes |
|---|---|---|
| `AUTHORIZED_OPERATOR` | `ambulance_operators.authorization_status === 'AUTHORIZED'` | `RESOURCE_NOT_REGISTERED` |
| `SERVICE_AREA_MATCH` | Same `jurisdiction_code`; cross-district allowed only if `cross_district_support_allowed = TRUE` | `JURISDICTION_NOT_AUTHORISED` |
| `VEHICLE_CATEGORY_MATCH` | `ambulance_types.tier_rank >= requiredMinTierRank` | `REQUIRED_CAPABILITY_MISSING` |
| `CREW_DUTY_READY` | Active crew count > 0, `ACTIVE` shift, unexpired `ACKNOWLEDGED`/`RENEWED` check-in | `CREW_NOT_ASSIGNED`, `CREW_SHIFT_INACTIVE`, `CREW_READINESS_STALE` |
| `REQUIRED_EQUIPMENT` | Actual `ambulance_equipment` rows (`OPERATIONAL`); mandatory failures block dispatch | `EQUIPMENT_NOT_READY` |
| `OPERATIONAL_STATE_AVAILABLE` | `AVAILABLE`, not `SUSPENDED`/`OUT_OF_SERVICE`, no active assignment | `RESOURCE_SUSPENDED`, `RESOURCE_UNAVAILABLE`, `RESOURCE_ALREADY_ASSIGNED` |
| `EVIDENCE_FRESHNESS` | Canonical TRUSTNET truth state `VERIFIED_CURRENT` and unexpired `expiry_timestamp` | `RESOURCE_SUSPENDED`, `TRUSTNET_STALE`, `TRUSTNET_REPORTED`, `TRUSTNET_UNKNOWN` |
| `SERVICE_CAPABILITY_MATCH` | Required entries present in `service_capabilities` AND backed by `VERIFIED_CURRENT` evidence | `REQUIRED_CAPABILITY_MISSING`, `CAPABILITY_NOT_VERIFIED` |

All failed gates and exclusion codes are collected per candidate — secondary failures are never hidden.

## 4. Ranking Methodology (Eligible Only)

Ineligible candidates always receive `rankPosition = null` and `compositeScore = null`.

Eligible candidates are scored deterministically (`algorithm_version = 'eligibility-v1.0'`, `policy_version = 'ELIGIBILITY-GATES-V1'`):

| Factor | Weight | Notes |
|---|---|---|
| Travel feasibility | `0.40` | Linear decay `100` (≤5 min) → `10` (≥45 min); `35` when GPS missing |
| Capability match | `0.25` | `100` when `COMPLETE` |
| Readiness freshness | `0.20` | `100` (≥60m remaining), `90` (≥30m), `80` (<30m) |
| Coverage safety | `0.15` | `100` (margin ≥2), `85` (margin 1), `65` (at min), `30`/`15` (reserve breach) |

Tie-breakers: `compositeScore DESC` → `etaSeconds ASC` → `distanceMeters ASC` → `vehicle_code ASC`.

## 5. Coverage Guard & Overrides

- `computeDistrictCoverage()` separates `registeredCount`, `operationallyAvailableCount`, `committedCount`, `suspendedOrOosCount`, and **`verifiedEligibleCount`**.
- Dispatching a unit that drops `eligibleAfter < minReserveUnits` triggers `reserveBreached = TRUE` (`WARNING` or `CRITICAL_GAP`).
- Calling `/accept` on a reserve-breaching unit returns `409 COVERAGE_RESERVE_BREACH_REQUIRES_OVERRIDE`.
- Calling `/override-coverage` requires an explicit `overrideReason` (≥5 chars), writes `coverage_overrides` + `assignment_override_records` + `mission_events` + `audit_events`, and **still revalidates all 8 mandatory gates live** (cannot bypass `SUSPENDED`, stale evidence, or double allocation).

## 6. API Contracts

- `GET /api/v1/missions/:missionId/recommendations`
- `POST /api/v1/missions/:missionId/recommendations/evaluate`
- `GET /api/v1/missions/:missionId/recommendations/:recommendationId`
- `POST /api/v1/missions/:missionId/recommendations/:recommendationId/accept`
- `POST /api/v1/missions/:missionId/recommendations/:recommendationId/override-coverage`
- `POST /api/v1/missions/:missionId/recommendations/:recommendationId/reassess`
- `GET /api/v1/coverage/districts`
- `GET /api/v1/coverage/districts/:districtId`
- `GET /api/v1/coverage/districts/:districtId/resources`

All routes require authentication + `DISPATCHER` or `ADMIN` role + jurisdiction checks; mutating routes require CSRF validation (for cookie sessions).

## 7. Known Limitations (Honest Disclosure)

- **Simulated ETA only**: Uses `SIMULATED_HAVERSINE_FALLBACK` (straight-line distance × `1.32` detour factor at ~`30 km/h`). Live road network routing and traffic feeds are planned for **Prompt 07**.
- **Spatial filtering**: Runs on embedded PGlite / standard PostgreSQL SQL queries without PostGIS spatial index acceleration (clean adapter boundary preserved for production PostGIS).
- **Seeded timestamps**: Demo seed records use fixed `SIM_CLOCK` (`2026-12-24T10:00:00.000Z`), so in real-time runs beyond that window, passports naturally evaluate as `STALE` until refreshed via shift check-in or supervisor verification.
- **No live external integrations**: All fleet, shift, and mission records are synthetic demo data.
