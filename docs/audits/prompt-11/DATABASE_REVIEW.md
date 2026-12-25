# Prompt 11 — Database Review

**Date:** 2026-12-25

## Schema State
- 14 SQL migration files (`0000`–`0013`).
- 12 active migrations on embedded `@electric-sql/pglite` (`0001`–`0004`, `0006`–`0013`), **114 unique tables**.
- 12/12 active migrations have matching rollback scripts in `database/migrations/down/`.
- `0000_init_extensions.sql` and `0005_postgis_spatial.sql` require PostgreSQL PostGIS and cannot execute on PGlite WASM (`docker`/`postgres` not installed locally).

## Reuse Rule Compliance for Prompt 11
- **ZERO new database tables needed** for the Tricity Command Centre or Interactive Operations Map!
- All required attributes already exist in:
  - `ambulances` (`id`, `vehicle_code`, `operational_status`, `readiness_state`, `current_latitude`, `current_longitude`, `service_zone_id`, `service_capabilities`)
  - `hospitals` (`id`, `facility_code`, `name`, `latitude`, `longitude`, `operating_status`, `last_updated_at`) + `facility_capabilities` + `hospital_service_zones`
  - `care_missions` + `incident_location_records` (`latitude`, `longitude`, `location_label`, `location_confidence`) + `ambulance_assignments` + `referral_requests`
  - `ambulance_service_zones` (`min_recommended_active_units`, `cross_district_support_allowed`)
  - `trustnet_passports` (`verification_status`, `expiry_timestamp`)
  - `family_referral_requests` (`review_status`)
  - `mission_events` (append-only timeline)

## Data Provenance Rules
- All Tricity synthetic coordinates carry explicit `locationProvenance: 'SIMULATED_LOCATION'` and `isDemo: true` markers.
- Hospital capability verification and current capacity confirmation remain separate fields.
- Seed profiles (`core` vs `tricity`) remain cleanly separated and idempotent.
