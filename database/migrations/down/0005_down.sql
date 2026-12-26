-- =============================================================================
-- Lifeline Grid — Rollback 0005: PostGIS Native Spatial Columns & GiST Indexes
-- Target: PostgreSQL 16+ with PostGIS 3.4+
-- Safely reverses ONLY the 5 indexes and 5 columns added by 0005_postgis_spatial.sql.
-- Does NOT drop unrelated tables, latitude/longitude numeric columns, or PostGIS itself.
-- =============================================================================

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'postgis') THEN
    DROP INDEX IF EXISTS idx_route_legs_gist;
    ALTER TABLE route_legs DROP COLUMN IF EXISTS geom_line;

    DROP INDEX IF EXISTS idx_hospitals_gist;
    ALTER TABLE hospitals DROP COLUMN IF EXISTS geom_point;

    DROP INDEX IF EXISTS idx_ambulance_location_history_gist;
    ALTER TABLE ambulance_location_history DROP COLUMN IF EXISTS geom_point;

    DROP INDEX IF EXISTS idx_ambulances_gist;
    ALTER TABLE ambulances DROP COLUMN IF EXISTS geom_point;

    DROP INDEX IF EXISTS idx_incident_locations_gist;
    ALTER TABLE incident_location_records DROP COLUMN IF EXISTS geom_point;
  ELSE
    RAISE NOTICE '0005_down: postgis extension not installed; nothing to drop.';
  END IF;
END $$;
