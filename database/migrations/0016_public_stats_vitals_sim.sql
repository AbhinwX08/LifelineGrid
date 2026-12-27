-- =============================================================================
-- Migration 0016: Public Statistics, External API Cache, Patient Vitals TS,
--                 and Scenario Simulation Orchestration
-- Compatible with both PostgreSQL 16+ and PGlite WASM.
-- =============================================================================

-- 1. Real external public statistics (NEVER mixed with synthetic operational rows)
CREATE TABLE IF NOT EXISTS public_stat_observations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider TEXT NOT NULL CHECK (provider IN ('WORLD_BANK', 'WHO_GHO', 'DATA_GOV_IN')),
  indicator_code TEXT NOT NULL,
  indicator_name TEXT NOT NULL,
  description TEXT,
  value DOUBLE PRECISION,
  unit TEXT NOT NULL,
  country_code TEXT NOT NULL,
  region_label TEXT NOT NULL,
  reporting_year INTEGER NOT NULL,
  dataset_name TEXT NOT NULL,
  source_url TEXT NOT NULL,
  license TEXT NOT NULL,
  methodology_note TEXT,
  data_classification TEXT NOT NULL DEFAULT 'EXTERNAL_PUBLIC'
    CHECK (data_classification IN ('EXTERNAL_PUBLIC')),
  source_updated_at TEXT,
  retrieved_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (provider, indicator_code, country_code, reporting_year)
);

CREATE INDEX IF NOT EXISTS idx_public_stats_lookup
  ON public_stat_observations (provider, indicator_code, country_code, reporting_year DESC);

-- 2. Durable external API cache (supports TTL & last-known-valid fallback on outage)
CREATE TABLE IF NOT EXISTS external_api_cache (
  cache_key TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  data_classification TEXT NOT NULL CHECK (
    data_classification IN ('EXTERNAL_PUBLIC', 'EXTERNAL_WEATHER', 'EXTERNAL_GEOGRAPHICAL', 'FALLBACK')
  ),
  payload JSONB NOT NULL,
  source_url TEXT,
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at TIMESTAMPTZ NOT NULL,
  last_error TEXT
);

CREATE INDEX IF NOT EXISTS idx_external_cache_provider
  ON external_api_cache (provider, expires_at DESC);

-- 3. Synthetic scenario simulation runs (demo/test environments only)
CREATE TABLE IF NOT EXISTS simulation_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  scenario_code TEXT NOT NULL,
  scenario_name TEXT NOT NULL,
  seed INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'IDLE'
    CHECK (status IN ('IDLE', 'RUNNING', 'PAUSED', 'COMPLETED', 'STOPPED', 'FAILED')),
  speed_mode TEXT NOT NULL DEFAULT 'NORMAL'
    CHECK (speed_mode IN ('RAPID', 'NORMAL', 'SLOW', 'PAUSED', 'STEP')),
  tick_interval_ms INTEGER NOT NULL DEFAULT 2000 CHECK (tick_interval_ms >= 250),
  current_tick INTEGER NOT NULL DEFAULT 0 CHECK (current_tick >= 0),
  max_ticks INTEGER NOT NULL DEFAULT 30 CHECK (max_ticks > 0),
  patient_profile_id UUID REFERENCES patient_profiles(id) ON DELETE SET NULL,
  care_mission_id UUID REFERENCES care_missions(id) ON DELETE SET NULL,
  ambulance_id UUID REFERENCES ambulances(id) ON DELETE SET NULL,
  hospital_id UUID REFERENCES hospitals(id) ON DELETE SET NULL,
  route_geojson JSONB,
  route_distance_meters DOUBLE PRECISION,
  route_duration_seconds DOUBLE PRECISION,
  route_source TEXT CHECK (
    route_source IS NULL OR route_source IN ('VERIFIED_ROUTING_PROVIDER', 'SIMULATED_HAVERSINE_FALLBACK')
  ),
  created_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  started_at TIMESTAMPTZ,
  paused_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_sim_runs_tenant_status
  ON simulation_runs (tenant_id, status, updated_at DESC);

-- 4. Synthetic patient vitals time-series observations
CREATE TABLE IF NOT EXISTS patient_vitals_observations (
  id BIGSERIAL PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  patient_profile_id UUID REFERENCES patient_profiles(id) ON DELETE SET NULL,
  care_mission_id UUID REFERENCES care_missions(id) ON DELETE SET NULL,
  simulation_run_id UUID REFERENCES simulation_runs(id) ON DELETE CASCADE,
  device_id TEXT NOT NULL,
  scenario_code TEXT NOT NULL,
  tick_number INTEGER NOT NULL DEFAULT 0,
  heart_rate_bpm DOUBLE PRECISION,
  spo2_pct DOUBLE PRECISION,
  systolic_mmhg DOUBLE PRECISION,
  diastolic_mmhg DOUBLE PRECISION,
  respiratory_rate DOUBLE PRECISION,
  temperature_c DOUBLE PRECISION,
  blood_glucose_mgdl DOUBLE PRECISION,
  pain_score INTEGER CHECK (pain_score IS NULL OR (pain_score >= 0 AND pain_score <= 10)),
  consciousness_code TEXT CHECK (
    consciousness_code IS NULL OR consciousness_code IN ('ALERT', 'VOICE', 'PAIN', 'UNRESPONSIVE')
  ),
  ecg_rhythm TEXT,
  ecg_waveform JSONB,
  quality_status TEXT NOT NULL DEFAULT 'VALID' CHECK (
    quality_status IN ('VALID', 'DELAYED', 'MISSING', 'CONFLICTING', 'OUT_OF_RANGE_ARTIFACT', 'DISCONNECTED')
  ),
  alert_flag BOOLEAN NOT NULL DEFAULT FALSE,
  alert_summary TEXT,
  is_simulated BOOLEAN NOT NULL DEFAULT TRUE,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_vitals_mission_time
  ON patient_vitals_observations (care_mission_id, recorded_at DESC)
  WHERE care_mission_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_vitals_patient_time
  ON patient_vitals_observations (patient_profile_id, recorded_at DESC)
  WHERE patient_profile_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_vitals_run_tick
  ON patient_vitals_observations (simulation_run_id, tick_number ASC)
  WHERE simulation_run_id IS NOT NULL;
