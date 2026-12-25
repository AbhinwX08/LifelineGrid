-- =============================================================================
-- Lifeline Grid — Migration 0000: Required PostgreSQL Extensions
-- Target: PostgreSQL 16+ with PostGIS 3.4+
-- Note: Full 19-entity schema migrations are scheduled for Prompt 02.
-- =============================================================================

-- UUID generation (gen_random_uuid())
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Spatial types, GiST indexes, and distance/routing geometry functions
CREATE EXTENSION IF NOT EXISTS postgis;
