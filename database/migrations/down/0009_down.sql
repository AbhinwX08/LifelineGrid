-- Reversible rollback for Migration 0009 (development/test only)
DROP TABLE IF EXISTS coverage_overrides CASCADE;
DROP TABLE IF EXISTS coverage_snapshots CASCADE;

ALTER TABLE recommendation_candidates
  DROP COLUMN IF EXISTS explanation_json,
  DROP COLUMN IF EXISTS capability_match_status,
  DROP COLUMN IF EXISTS exclusion_codes,
  DROP COLUMN IF EXISTS reserve_breached,
  DROP COLUMN IF EXISTS min_reserve_units,
  DROP COLUMN IF EXISTS remaining_eligible_after,
  DROP COLUMN IF EXISTS home_zone_code,
  DROP COLUMN IF EXISTS home_zone_id,
  DROP COLUMN IF EXISTS distance_basis,
  DROP COLUMN IF EXISTS is_simulated_eta,
  DROP COLUMN IF EXISTS eta_source;

ALTER TABLE ambulance_recommendations
  DROP COLUMN IF EXISTS requirements_snapshot_json,
  DROP COLUMN IF EXISTS coverage_summary_json,
  DROP COLUMN IF EXISTS expires_at,
  DROP COLUMN IF EXISTS decision_status,
  DROP COLUMN IF EXISTS policy_version,
  DROP COLUMN IF EXISTS algorithm_version;

ALTER TABLE ambulance_service_zones
  DROP COLUMN IF EXISTS cross_district_support_allowed;
