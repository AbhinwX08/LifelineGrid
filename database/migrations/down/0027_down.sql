-- Rollback for 0027_canonical_mission_stage_view.sql
-- Removes ONLY the read-only view; preserves all historical care_missions records.

DROP VIEW IF EXISTS v_care_missions_canonical;
