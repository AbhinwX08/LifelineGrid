-- =============================================================================
-- Lifeline Grid — Rollback 0000: PostgreSQL Extensions (GUARDED / CONSERVATIVE)
-- Target: PostgreSQL 16+ with PostGIS 3.4+
--
-- SAFETY NOTE (LG-009):
-- Dropping shared database extensions (`postgis`, `pgcrypto`) is potentially
-- destructive in shared PostgreSQL instances and fails automatically if any
-- dependent column, index, function, or schema object still exists.
--
-- Recovery procedure if extensions must be removed on a dedicated disposable DB:
--   1. Roll back migrations 0014 down through 0005 and 0001 first.
--   2. Confirm zero dependent objects remain in `pg_depend`.
--   3. Manually run `DROP EXTENSION IF EXISTS postgis;` and
--      `DROP EXTENSION IF EXISTS pgcrypto;` only on isolated non-production DBs.
-- =============================================================================

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'postgis') THEN
    IF NOT EXISTS (
      SELECT 1
      FROM pg_depend d
      JOIN pg_extension e ON e.oid = d.refobjid
      WHERE e.extname = 'postgis'
        AND d.deptype = 'n'
    ) THEN
      RAISE NOTICE '0000_down: postgis has no remaining normal dependents; leaving drop to explicit operator action for safety.';
    ELSE
      RAISE NOTICE '0000_down: postgis has dependent objects; skipping DROP EXTENSION to protect data.';
    END IF;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pgcrypto') THEN
    RAISE NOTICE '0000_down: pgcrypto preserved safely; run manual DROP EXTENSION only on disposable databases.';
  END IF;
END $$;
