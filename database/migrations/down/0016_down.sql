-- Rollback for Migration 0016
DROP TABLE IF EXISTS patient_vitals_observations CASCADE;
DROP TABLE IF EXISTS simulation_runs CASCADE;
DROP TABLE IF EXISTS external_api_cache CASCADE;
DROP TABLE IF EXISTS public_stat_observations CASCADE;
