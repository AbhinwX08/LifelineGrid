-- =============================================================================
-- Migration 0017: Atomic Hospital Bed Ledger & Reservations
-- Compatible with both PostgreSQL 16+ and PGlite WASM.
-- Synthetic demonstration capacity only — NEVER represents real live hospital beds.
-- =============================================================================

CREATE TABLE IF NOT EXISTS hospital_bed_ledger (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  hospital_id UUID NOT NULL REFERENCES hospitals(id) ON DELETE RESTRICT,
  department_id UUID NOT NULL REFERENCES hospital_departments(id) ON DELETE RESTRICT,
  bed_category TEXT NOT NULL CHECK (
    bed_category IN ('GENERAL', 'ED', 'ICU', 'HDU', 'ISOLATION', 'PEDIATRIC')
  ),
  total_beds INTEGER NOT NULL CHECK (total_beds >= 0),
  reserved_beds INTEGER NOT NULL DEFAULT 0 CHECK (reserved_beds >= 0),
  occupied_beds INTEGER NOT NULL DEFAULT 0 CHECK (occupied_beds >= 0),
  CONSTRAINT chk_bed_ledger_capacity CHECK (reserved_beds + occupied_beds <= total_beds),
  is_synthetic BOOLEAN NOT NULL DEFAULT TRUE,
  version_number INTEGER NOT NULL DEFAULT 1 CHECK (version_number >= 1),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (hospital_id, department_id, bed_category)
);

CREATE INDEX IF NOT EXISTS idx_bed_ledger_hospital
  ON hospital_bed_ledger (tenant_id, hospital_id, department_id);

CREATE TABLE IF NOT EXISTS hospital_bed_reservations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  ledger_id UUID NOT NULL REFERENCES hospital_bed_ledger(id) ON DELETE RESTRICT,
  hospital_id UUID NOT NULL REFERENCES hospitals(id) ON DELETE RESTRICT,
  department_id UUID NOT NULL REFERENCES hospital_departments(id) ON DELETE RESTRICT,
  care_mission_id UUID REFERENCES care_missions(id) ON DELETE SET NULL,
  referral_request_id UUID REFERENCES referral_requests(id) ON DELETE SET NULL,
  bed_category TEXT NOT NULL CHECK (
    bed_category IN ('GENERAL', 'ED', 'ICU', 'HDU', 'ISOLATION', 'PEDIATRIC')
  ),
  status TEXT NOT NULL CHECK (
    status IN ('RESERVED', 'ADMITTED', 'DISCHARGED', 'RELEASED', 'EXPIRED', 'CANCELLED')
  ),
  idempotency_key TEXT UNIQUE,
  reserved_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  reserved_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at TIMESTAMPTZ,
  admitted_at TIMESTAMPTZ,
  closed_at TIMESTAMPTZ,
  notes TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_bed_reservations_active
  ON hospital_bed_reservations (hospital_id, status, expires_at ASC)
  WHERE status IN ('RESERVED', 'ADMITTED');

CREATE TABLE IF NOT EXISTS hospital_bed_ledger_events (
  id BIGSERIAL PRIMARY KEY,
  ledger_id UUID NOT NULL REFERENCES hospital_bed_ledger(id) ON DELETE RESTRICT,
  reservation_id UUID REFERENCES hospital_bed_reservations(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL CHECK (
    event_type IN ('CONFIGURED', 'RESERVED', 'ADMITTED', 'DISCHARGED', 'RELEASED', 'EXPIRED', 'CANCELLED')
  ),
  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  delta_reserved INTEGER NOT NULL DEFAULT 0,
  delta_occupied INTEGER NOT NULL DEFAULT 0,
  reason TEXT,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_bed_ledger_events_ledger
  ON hospital_bed_ledger_events (ledger_id, id DESC);
