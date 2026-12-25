# Prompt 06 Readiness Assessment
## Eligibility-First Ambulance Recommendation Engine + Coverage Guard

| # | Prerequisite | Status | Notes |
| :---: | :--- | :--- | :--- |
| 1 | Ambulance resource records | **Ready** | 9 vehicles in `ambulances` |
| 2 | Ambulance operational status | **Ready** | Controlled 9-state CHECK constraint |
| 3 | Crew assignments | **Partially Ready** | `AMB-A1, B2, C3, C4, H1` have crews; **`AMB-H2, H3, M4, M5` missing crews** |
| 4 | Crew qualification references | **Ready** | `crew_members.certification_role`, `credential_reference` |
| 5 | Equipment readiness | **Partially Ready** | ALS/ICU seeded; BLS/Neonatal/First Responder lack individual `ambulance_equipment` rows |
| 6 | TRUSTNET truth states | **Partially Ready** | Naming mismatch: `trustnet_passports` uses `'SUSPENDED'`; `ambulances.readiness_state` & `resource_evidence` use `'SUSPENDED_OUT_OF_SERVICE'` |
| 7 | Resource verification timestamps | **Ready** | `verification_timestamp`, `expiry_timestamp`, `next_check_timestamp` |
| 8 | Hospital locations | **Ready** | Canonical lat/lng for all 6 hospitals |
| 9 | District boundaries | **Partially Ready** | Zones exist; `boundary_geojson` is `NULL` on all 3 zones |
| 10 | Jurisdiction ownership | **Ready** | `jurisdiction_code` on tenants, orgs, zones, missions, `user_roles` |
| 11 | Mission locations | **Ready** | Supports GPS + landmark-only with explicit confidence |
| 12 | Mission incident categories | **Ready** | 9 categories with `requires_capability_code` |
| 13 | Ambulance capability info | **Ready** | `ambulances.service_capabilities` (`TEXT[]`) |
| 14 | Ambulance capacity info | **Partially Ready** | `ambulance_types` has tier ranks; no explicit patient-slot capacity column yet (assume 1 standard stretcher unless added) |
| 15 | Coverage zones | **Ready** | `min_recommended_active_units` configured per zone |
| 16 | Resource availability | **Ready** | Active-assignment partial unique index protects exclusivity |
| 17 | Assignment history | **Ready** | `ambulance_assignments`, `assignment_decisions`, `assignment_override_records` |
| 18 | Dispatcher authorisation | **Ready** | `DISPATCHER` role + `assignments.create`/`assignments.override` + `jurisdiction_codes` |

## Required Adjustments Before / At Start of Prompt 06
1. Normalize/map `'SUSPENDED'` ↔ `'SUSPENDED_OUT_OF_SERVICE'` inside the eligibility gate evaluator so no suspended vehicle can slip through.
2. Seed crews, shifts, and equipment rows for `AMB-H2`, `AMB-H3`, `AMB-M4`, `AMB-M5` so eligibility gates evaluate all 9 vehicles cleanly.
3. Keep straight-line/haversine distance clearly labelled as fallback/simulation until Prompt 07 adds road-network ETA routing.
