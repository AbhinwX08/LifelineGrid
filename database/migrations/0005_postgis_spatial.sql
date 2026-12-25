-- =============================================================================
-- Migration 0005: PostGIS Native Spatial Columns & GiST Indexes
-- Executed automatically ONLY when PostgreSQL has the `postgis` extension enabled.
-- Canonical SRID: 4326 (WGS 84 lat/lng).
-- =============================================================================

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'postgis') THEN
    -- Incident locations
    ALTER TABLE incident_location_records
      ADD COLUMN IF NOT EXISTS geom_point GEOGRAPHY(Point, 4326);
    UPDATE incident_location_records
      SET geom_point = ST_SetSRID(ST_MakePoint(longitude, latitude), 4326)::geography
      WHERE latitude IS NOT NULL AND longitude IS NOT NULL AND geom_point IS NULL;
    CREATE INDEX IF NOT EXISTS idx_incident_locations_gist
      ON incident_location_records USING GIST (geom_point);

    -- Ambulances current location
    ALTER TABLE ambulances
      ADD COLUMN IF NOT EXISTS geom_point GEOGRAPHY(Point, 4326);
    UPDATE ambulances
      SET geom_point = ST_SetSRID(ST_MakePoint(current_longitude, current_latitude), 4326)::geography
      WHERE current_latitude IS NOT NULL AND current_longitude IS NOT NULL AND geom_point IS NULL;
    CREATE INDEX IF NOT EXISTS idx_ambulances_gist
      ON ambulances USING GIST (geom_point);

    -- Ambulance location history
    ALTER TABLE ambulance_location_history
      ADD COLUMN IF NOT EXISTS geom_point GEOGRAPHY(Point, 4326);
    CREATE INDEX IF NOT EXISTS idx_ambulance_location_history_gist
      ON ambulance_location_history USING GIST (geom_point);

    -- Hospitals
    ALTER TABLE hospitals
      ADD COLUMN IF NOT EXISTS geom_point GEOGRAPHY(Point, 4326);
    UPDATE hospitals
      SET geom_point = ST_SetSRID(ST_MakePoint(longitude, latitude), 4326)::geography
      WHERE latitude IS NOT NULL AND longitude IS NOT NULL AND geom_point IS NULL;
    CREATE INDEX IF NOT EXISTS idx_hospitals_gist
      ON hospitals USING GIST (geom_point);

    -- Route legs geometry
    ALTER TABLE route_legs
      ADD COLUMN IF NOT EXISTS geom_line GEOMETRY(LineString, 4326);
    CREATE INDEX IF NOT EXISTS idx_route_legs_gist
      ON route_legs USING GIST (geom_line);
  END IF;
END $$;
