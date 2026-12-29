-- =============================================================================
-- Migration 0021: Canonical Medical Specialty Registry & Targeted FK Index
--                 Hardening (Prompt 2 of 6)
-- Compatible with both PostgreSQL 16+ and PGlite WASM.
-- Strictly additive — preserves all existing tables, columns, rows, enums,
-- foreign keys, and clinician_profiles.specialty_area values untouched.
--
-- Note on transactional indexing:
--   The migration runner wraps each file in a single transaction, so standard
--   CREATE INDEX (not CONCURRENTLY) is used here. All targeted tables are
--   currently small (<= ~12.1k rows). For future high-volume production tables,
--   concurrent indexing must be executed outside the transactional runner.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Targeted B-tree indexes on high-priority unindexed foreign keys (24 FKs)
-- -----------------------------------------------------------------------------

-- Emergency missions & allocation
CREATE INDEX IF NOT EXISTS idx_err_eligibility_result_id
  ON eligibility_rule_results (eligibility_result_id);

CREATE INDEX IF NOT EXISTS idx_rec_candidates_ambulance_id
  ON recommendation_candidates (ambulance_id);

CREATE INDEX IF NOT EXISTS idx_care_missions_location_record_id
  ON care_missions (location_record_id);

CREATE INDEX IF NOT EXISTS idx_assignment_decisions_assignment_id
  ON assignment_decisions (assignment_id);

-- Ambulance & crew
CREATE INDEX IF NOT EXISTS idx_ambulance_crews_ambulance_id
  ON ambulance_crews (ambulance_id);

-- Patient & clinical
CREATE INDEX IF NOT EXISTS idx_pvo_entered_by_user_id
  ON patient_vitals_observations (entered_by_user_id)
  WHERE entered_by_user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_clinician_profiles_organization_id
  ON clinician_profiles (organization_id);

CREATE INDEX IF NOT EXISTS idx_clinical_authorizations_clinician_id
  ON clinical_authorizations (clinician_id);

CREATE INDEX IF NOT EXISTS idx_professional_credentials_clinician_id
  ON professional_credentials (clinician_id);

-- Hospital & department
CREATE INDEX IF NOT EXISTS idx_facility_capacity_records_department_id
  ON facility_capacity_records (department_id);

CREATE INDEX IF NOT EXISTS idx_facility_capabilities_department_id
  ON facility_capabilities (department_id)
  WHERE department_id IS NOT NULL;

-- Referrals & packets
CREATE INDEX IF NOT EXISTS idx_referral_tokens_referral_request_id
  ON referral_tokens (referral_request_id);

CREATE INDEX IF NOT EXISTS idx_referral_packets_care_mission_id
  ON referral_packets (care_mission_id);

CREATE INDEX IF NOT EXISTS idx_referral_recipients_hospital_id
  ON referral_recipients (hospital_id);

CREATE INDEX IF NOT EXISTS idx_referral_recipients_department_id
  ON referral_recipients (department_id)
  WHERE department_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_referral_authorship_clinician_id
  ON referral_authorship_records (clinician_id);

CREATE INDEX IF NOT EXISTS idx_referral_authorship_version_id
  ON referral_authorship_records (referral_packet_version_id);

CREATE INDEX IF NOT EXISTS idx_referral_review_version_id
  ON referral_review_records (referral_packet_version_id);

-- Audit, mission events & domain outbox
CREATE INDEX IF NOT EXISTS idx_audit_events_actor_user_id
  ON audit_events (actor_user_id)
  WHERE actor_user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_audit_events_organization_id
  ON audit_events (organization_id)
  WHERE organization_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_mission_events_actor_user_id
  ON mission_events (actor_user_id)
  WHERE actor_user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_mission_events_organization_id
  ON mission_events (organization_id)
  WHERE organization_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_domain_outbox_target_org_id
  ON domain_outbox_events (target_org_id)
  WHERE target_org_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_domain_outbox_target_user_id
  ON domain_outbox_events (target_user_id)
  WHERE target_user_id IS NOT NULL;

-- -----------------------------------------------------------------------------
-- 2. Canonical Medical Specialty Registry (reusable by clinicians & departments)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS medical_specialties (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  specialty_code TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  description TEXT,
  parent_specialty_id UUID REFERENCES medical_specialties(id) ON DELETE RESTRICT,
  source_legacy_label TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  is_synthetic BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT chk_medical_specialties_code_format
    CHECK (specialty_code ~ '^[A-Z0-9_]+$'),
  CONSTRAINT chk_medical_specialties_no_self_parent
    CHECK (parent_specialty_id IS NULL OR parent_specialty_id <> id)
);

CREATE INDEX IF NOT EXISTS idx_medical_specialties_parent_id
  ON medical_specialties (parent_specialty_id)
  WHERE parent_specialty_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_medical_specialties_active
  ON medical_specialties (is_active, specialty_code);

CREATE INDEX IF NOT EXISTS idx_medical_specialties_legacy_label
  ON medical_specialties (source_legacy_label)
  WHERE source_legacy_label IS NOT NULL;

-- Seed canonical top-level parent specialties (covering 100% of existing
-- top-level values in clinician_profiles.specialty_area)
INSERT INTO medical_specialties (
  specialty_code, display_name, description, source_legacy_label, is_active, is_demo, is_synthetic
) VALUES
  ('EMERGENCY_MEDICINE', 'Emergency Medicine', 'Acute undifferentiated emergency care, resuscitation, and triage.', 'Emergency Medicine', TRUE, FALSE, FALSE),
  ('INTERNAL_MEDICINE', 'Internal Medicine', 'Comprehensive adult inpatient and acute medical management.', 'Internal Medicine', TRUE, FALSE, FALSE),
  ('PULMONOLOGY', 'Pulmonology', 'Respiratory tract, airway, and thoracic medical care.', 'Pulmonology', TRUE, FALSE, FALSE),
  ('TRAUMA_SURGERY', 'Trauma Surgery', 'Acute operative and non-operative management of major injuries.', 'Trauma Surgery', TRUE, FALSE, FALSE),
  ('CARDIOLOGY', 'Cardiology', 'Cardiovascular assessment, acute coronary syndromes, and heart care.', 'Cardiology', TRUE, FALSE, FALSE),
  ('CRITICAL_CARE', 'Critical Care', 'Intensive life-support and multi-organ failure management.', 'Critical Care', TRUE, FALSE, FALSE),
  ('NEUROLOGY', 'Neurology', 'Central and peripheral nervous system disorders including acute stroke.', 'Neurology', TRUE, FALSE, FALSE),
  ('ORTHOPAEDICS', 'Orthopaedics', 'Musculoskeletal trauma, fractures, and joint care.', 'Orthopaedics', TRUE, FALSE, FALSE),
  ('PAEDIATRICS', 'Paediatrics', 'Acute and general medical care for infants, children, and adolescents.', 'Paediatrics', TRUE, FALSE, FALSE),
  ('ANESTHESIOLOGY', 'Anesthesiology & Airway', 'Perioperative anesthesia, advanced airway management, and sedation.', 'Anesthesiology & Airway', TRUE, FALSE, FALSE),
  ('INFECTIOUS_DISEASE', 'Infectious Disease', 'Acute sepsis, isolation protocols, and antimicrobial stewardship.', 'Infectious Disease', TRUE, FALSE, FALSE),
  ('NEPHROLOGY', 'Nephrology / Dialysis', 'Renal emergencies, electrolyte disorders, and dialysis support.', 'Nephrology / Dialysis', TRUE, FALSE, FALSE),
  ('OBSTETRIC_EMERGENCY', 'Obstetric Emergency', 'High-risk pregnancy, labor, and peripartum emergency care.', 'Obstetric Emergency', TRUE, FALSE, FALSE),
  ('TOXICOLOGY', 'Toxicology & Acute Care', 'Poisoning, overdose stabilization, and antidote management.', 'Toxicology & Acute Care', TRUE, FALSE, FALSE)
ON CONFLICT (specialty_code) DO NOTHING;

-- Seed canonical subspecialties linked via parent_specialty_id
-- Covers all remaining existing clinician_profiles.specialty_area values plus
-- foundational hierarchy entries for Prompt 4 multi-specialty mapping.
INSERT INTO medical_specialties (
  specialty_code, display_name, description, parent_specialty_id, source_legacy_label, is_active, is_demo, is_synthetic
)
SELECT v.specialty_code, v.display_name, v.description, p.id, v.source_legacy_label, TRUE, FALSE, FALSE
FROM (VALUES
  ('INTERVENTIONAL_CARDIOLOGY', 'Interventional Cardiology', 'Catheter-based coronary and structural heart procedures.', 'CARDIOLOGY', 'Interventional Cardiology'),
  ('CARDIOTHORACIC_CARE', 'Cardiothoracic Care', 'Acute surgical and peri-operative heart and chest care.', 'CARDIOLOGY', 'Cardiothoracic Care'),
  ('ELECTROPHYSIOLOGY', 'Electrophysiology', 'Cardiac rhythm disorders, pacing, and arrhythmia management.', 'CARDIOLOGY', NULL),
  ('CLINICAL_CARDIOLOGY', 'Clinical Cardiology', 'Non-invasive diagnostic and inpatient cardiology management.', 'CARDIOLOGY', NULL),
  ('STROKE_NEUROLOGY', 'Neurology & Stroke Care', 'Hyperacute stroke thrombolysis and neurovascular stabilization.', 'NEUROLOGY', 'Neurology & Stroke Care'),
  ('NEUROCRITICAL_CARE', 'Neurocritical Care', 'Intensive care for severe brain and spinal cord injuries.', 'NEUROLOGY', NULL),
  ('CRITICAL_CARE_ICU', 'Critical Care / ICU', 'Dedicated intensive care unit bedside management.', 'CRITICAL_CARE', 'Critical Care / ICU'),
  ('EMERGENCY_COORDINATION', 'Emergency Coordination', 'Inter-facility emergency referral and care-team coordination.', 'EMERGENCY_MEDICINE', 'Emergency Coordination'),
  ('EMERGENCY_ULTRASOUND', 'Emergency Ultrasound', 'Point-of-care emergency ultrasound (POCUS) diagnostics.', 'EMERGENCY_MEDICINE', 'Emergency Ultrasound'),
  ('PEDIATRIC_EMERGENCY', 'Pediatric Emergency', 'Dedicated emergency triage and stabilization for children.', 'EMERGENCY_MEDICINE', 'Pediatric Emergency'),
  ('ORTHOPEDIC_TRAUMA', 'Orthopedic Trauma', 'Complex skeletal fracture stabilization and limb salvage.', 'ORTHOPAEDICS', 'Orthopedic Trauma'),
  ('RESPIRATORY_MEDICINE', 'Respiratory Medicine', 'Non-invasive ventilation and acute respiratory care.', 'PULMONOLOGY', NULL)
) AS v(specialty_code, display_name, description, parent_code, source_legacy_label)
JOIN medical_specialties p ON p.specialty_code = v.parent_code
ON CONFLICT (specialty_code) DO NOTHING;
