# Lifeline Grid — Dataset Specification

**Date:** 2026-12-25
**Profiles:** Core Default Seed (`core`) + Extended Tricity Synthetic Dataset (`tricity`)
**Safety Classification:** 100% synthetic demonstration data. Contains **zero** real patient identities, real credentials, or live government/hospital feeds.

## 1. Dual-Profile Design Rationale

Existing Prompt 01–10 integration tests assert exact row counts on the baseline core seed. Rather than breaking those assertions, Lifeline Grid provides two cleanly separated, deterministic, idempotent seeding profiles:

| Profile | Activation Command | Intended Use |
|---|---|---|
| **Core** (default) | `npm run db:reset` | Fast dev baseline & exact Prompt 01–10 test compatibility |
| **Tricity Extended** | `npm run db:reset:tricity` (`DEMO_DATASET_PROFILE=tricity DEMO_CLOCK_MODE=now`) | Realistic multi-district demo, analytics, coverage guard, and query-latency benchmarking |

## 2. Production Safety Guard

`backend/src/db/seed-tricity-dataset.ts` explicitly checks:

```ts
if (process.env['NODE_ENV'] === 'production') {
  throw new Error('SAFETY BLOCK: Refusing to seed synthetic Tricity dataset in production.');
}
```

## 3. Core Seed Inventory (Default)

- **10** organizations
- **6** hospitals
- **9** ambulances (including Prompt 06A completed fleet records for `AMB-H2`, `AMB-H3`, `AMB-M4`, `AMB-M5`)
- **3** service zones
- **5** care missions
- **2** referral requests

## 4. Tricity Extended Dataset (`seed-tricity-dataset.ts`)

Covers synthetic representations of **Chandigarh, Panchkula, and Mohali**, explicitly labelled `[DEMO]`:

### Added Service Zones (+3, total **6**)
- `ZONE-CHANDIGARH` — Chandigarh Central `[DEMO]` (`URBAN`, min recommended active units: `3`)
- `ZONE-PANCHKULA` — Panchkula Sector Belt `[DEMO]` (`SEMI_URBAN`, min recommended active units: `2`)
- `ZONE-MOHALI` — Mohali Phase Corridor `[DEMO]` (`URBAN`, min recommended active units: `2`)
- Matching `hospital_service_zones` (`H-ZONE-*`) created for each zone.

### Added Organizations (+5 ops/coord + 9 hospital orgs, total **24**)
- `ORG-TRI-EMS` — Tricity Rapid EMS `[DEMO]` (`AMBULANCE_OPERATOR`, `ACTIVE`)
- `ORG-SHIV-AMB` — Shivalik Ambulance Network `[DEMO]` (`AMBULANCE_OPERATOR`, `ACTIVE`)
- `ORG-SUTL-AMB` — Sutlej Fleet Partners `[DEMO]` (`AMBULANCE_OPERATOR`, `UNDER_REVIEW`)
- `ORG-NORTH-SUSP` — Northline Suspended Ops `[DEMO]` (`AMBULANCE_OPERATOR`, `SUSPENDED`)
- `ORG-TRI-COORD` — Tricity Coordination Cell `[DEMO]` (`COORDINATION_CENTER`, `ACTIVE`)
- Plus 9 synthetic hospital organizations (`is_demo = TRUE`).

### Total Resulting Entity Counts (Core + Tricity Combined)
| Entity | Total Count |
|---|---:|
| Organizations | **24** |
| Hospitals | **15** |
| Ambulances | **36** |
| Ambulance Service Zones | **6** |
| Care Missions | **110** |
| Referral Requests | **92** |
| Family Second-Referral Requests | **10** |
| Append-Only `mission_events` | **≥ 210** |

## 5. Security & Clock Determinism

- All primary IDs are generated deterministically via `deterministicUuid(...)` so repeated runs converge identically using `ON CONFLICT ... DO NOTHING`.
- All referral tokens are stored exclusively as 64-character SHA-256 hex hashes via `hashReferralSecret(...)`.
- Reference timestamps respect `DEMO_CLOCK_MODE=now` or `SIMULATION_CLOCK_ISO` (`backend/src/db/seed-ids.ts`) so seeded TRUSTNET evidence freshness stays predictable without weakening real expiry validation rules.
