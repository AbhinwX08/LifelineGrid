-- =============================================================================
-- Migration 0026: Ambulance & Ecosystem Integration (Prompt 5 of 6)
--   - Crew certification verification & expiry fields on crew_members
--   - Optional fuel telemetry on ambulances + ambulance_maintenance_records
--   - Composite same-hospital department FKs on hospital_bed_ledger,
--     hospital_bed_reservations, and referral_care_offers
--   - Concurrency-safe partial unique index preventing double active assignment
--     of the same ambulance across concurrent missions
--   - Bed reservation expiry CHECK + reconciliation view (legacy untouched)
--   - Consent expiry & notification->consent traceability
-- Strictly additive & compatible with PostgreSQL 16+ and PGlite WASM.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Crew certification verification & expiry (extends canonical crew_members)
-- -----------------------------------------------------------------------------
ALTER TABLE crew_members
  ADD COLUMN IF NOT EXISTS certification_verified_state TEXT
    CHECK (certification_verified_state IS NULL OR certification_verified_state IN (
      'UNVERIFIED', 'VERIFIED_CURRENT', 'STALE', 'EXPIRED', 'SUSPENDED'
    )),
  ADD COLUMN IF NOT EXISTS certification_issued_at DATE,
  ADD COLUMN IF NOT EXISTS certification_expires_at DATE;

ALTER TABLE crew_members
  ADD CONSTRAINT chk_crew_cert_dates
    CHECK (
      certification_expires_at IS NULL
      OR certification_issued_at IS NULL
      OR certification_expires_at >= certification_issued_at
    );

-- -----------------------------------------------------------------------------
-- 2. Ambulance fuel telemetry & maintenance history (distinct from hospital equip)
-- -----------------------------------------------------------------------------
ALTER TABLE ambulances
  ADD COLUMN IF NOT EXISTS fuel_level_pct DOUBLE PRECISION
    CHECK (fuel_level_pct IS NULL OR (fuel_level_pct >= 0 AND fuel_level_pct <= 100)),
  ADD COLUMN IF NOT EXISTS fuel_updated_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS ambulance_maintenance_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  ambulance_id UUID NOT NULL REFERENCES ambulances(id) ON DELETE RESTRICT,
  maintenance_type TEXT NOT NULL CHECK (
    maintenance_type IN ('PREVENTIVE', 'CORRECTIVE', 'SAFETY_INSPECTION', 'CALIBRATION', 'BREAKDOWN_REPAIR', 'OTHER')
  ),
  maintenance_status TEXT NOT NULL DEFAULT 'SCHEDULED' CHECK (
    maintenance_status IN ('SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'OVERDUE')
  ),
  service_date DATE NOT NULL,
  next_service_due_date DATE,
  responsible_party TEXT,
  source_type TEXT NOT NULL DEFAULT 'MANUAL_ENTRY' CHECK (
    source_type IN ('MANUAL_ENTRY', 'FLEET_SYSTEM', 'EXTERNAL_IMPORT', 'SIMULATED_DEMO')
  ),
  recorded_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  notes TEXT,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  is_synthetic BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT chk_amb_maint_dates
    CHECK (next_service_due_date IS NULL OR next_service_due_date >= service_date)
);

CREATE INDEX IF NOT EXISTS idx_amb_maint_ambulance_date
  ON ambulance_maintenance_records (ambulance_id, service_date DESC);

CREATE INDEX IF NOT EXISTS idx_amb_maint_status_due
  ON ambulance_maintenance_records (maintenance_status, next_service_due_date);

-- -----------------------------------------------------------------------------
-- 3. Concurrency-safe single active assignment per ambulance vehicle
-- -----------------------------------------------------------------------------
CREATE UNIQUE INDEX IF NOT EXISTS idx_amb_assign_one_active_per_vehicle
  ON ambulance_assignments (ambulance_id)
  WHERE assignment_status IN (
    'OFFERED', 'ACCEPTED', 'EN_ROUTE_TO_PICKUP', 'AT_PICKUP', 'TRANSPORTING', 'AT_HOSPITAL'
  );

-- -----------------------------------------------------------------------------
-- 4. Cross-hospital department integrity on bed ledger, reservations & care offers
-- -----------------------------------------------------------------------------
ALTER TABLE hospital_bed_ledger
  ADD CONSTRAINT fk_bed_ledger_dept_hospital
    FOREIGN KEY (department_id, hospital_id)
    REFERENCES hospital_departments(id, hospital_id)
    ON DELETE RESTRICT;

ALTER TABLE hospital_bed_reservations
  ADD CONSTRAINT fk_bed_res_dept_hospital
    FOREIGN KEY (department_id, hospital_id)
    REFERENCES hospital_departments(id, hospital_id)
    ON DELETE RESTRICT,
  ADD CONSTRAINT chk_bed_res_expiry
    CHECK (expires_at IS NULL OR expires_at >= reserved_at);

ALTER TABLE referral_care_offers
  ADD CONSTRAINT fk_care_offer_dept_hospital
    FOREIGN KEY (receiving_department_id, hospital_id)
    REFERENCES hospital_departments(id, hospital_id)
    ON DELETE RESTRICT;

-- -----------------------------------------------------------------------------
-- 5. Legacy capacity <-> bed ledger reconciliation view (read-only; no cutover)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE VIEW v_hospital_capacity_reconciliation AS
WITH latest_legacy AS (
  SELECT DISTINCT ON (hospital_id, department_id)
    hospital_id,
    department_id,
    total_beds AS legacy_total_beds,
    available_beds AS legacy_available_beds,
    capacity_status AS legacy_capacity_status,
    verification_state AS legacy_verification_state,
    observed_at AS legacy_observed_at
  FROM facility_capacity_records
  ORDER BY hospital_id, department_id, observed_at DESC
),
ledger_agg AS (
  SELECT
    hospital_id,
    department_id,
    SUM(total_beds)::int AS ledger_total_beds,
    SUM(total_beds - reserved_beds - occupied_beds)::int AS ledger_available_beds,
    SUM(reserved_beds)::int AS ledger_reserved_beds,
    SUM(occupied_beds)::int AS ledger_occupied_beds,
    MAX(updated_at) AS ledger_updated_at
  FROM hospital_bed_ledger
  GROUP BY hospital_id, department_id
)
SELECT
  COALESCE(l.hospital_id, g.hospital_id) AS hospital_id,
  COALESCE(l.department_id, g.department_id) AS department_id,
  l.legacy_total_beds,
  l.legacy_available_beds,
  l.legacy_capacity_status,
  l.legacy_verification_state,
  l.legacy_observed_at,
  g.ledger_total_beds,
  g.ledger_available_beds,
  g.ledger_reserved_beds,
  g.ledger_occupied_beds,
  g.ledger_updated_at,
  CASE
    WHEN l.hospital_id IS NOT NULL AND g.hospital_id IS NOT NULL THEN 'BOTH_PRESENT'
    WHEN l.hospital_id IS NOT NULL THEN 'LEGACY_ONLY'
    ELSE 'LEDGER_ONLY'
  END AS source_status,
  CASE
    WHEN l.legacy_available_beds IS NOT NULL AND g.ledger_available_beds IS NOT NULL
      THEN (g.ledger_available_beds - l.legacy_available_beds)
    ELSE NULL
  END AS available_beds_delta
FROM latest_legacy l
FULL OUTER JOIN ledger_agg g
  ON g.hospital_id = l.hospital_id
 AND g.department_id = l.department_id;

-- -----------------------------------------------------------------------------
-- 6. Consent expiry & notification->consent traceability
-- -----------------------------------------------------------------------------
ALTER TABLE emergency_contact_consents
  ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ,
  ADD CONSTRAINT chk_ecc_expiry
    CHECK (expires_at IS NULL OR expires_at > granted_at);

ALTER TABLE emergency_contact_notifications
  ADD COLUMN IF NOT EXISTS consent_id UUID REFERENCES emergency_contact_consents(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS attempted_count INTEGER NOT NULL DEFAULT 0 CHECK (attempted_count >= 0);

CREATE INDEX IF NOT EXISTS idx_ecn_consent_id
  ON emergency_contact_notifications (consent_id)
  WHERE consent_id IS NOT NULL;
