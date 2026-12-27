-- =============================================================================
-- Migration 0019: Explicit Patient Contact Consent & Family Notification Ledger
-- =============================================================================
-- Additive, tenant-safe tables only. Never touches existing emergency_contacts,
-- notification_records, notification_preferences, or mission_public_access_tokens.
-- Default posture: contact creation NEVER implies sharing consent.
-- NOTE: Do NOT apply to live lifeline_ci without explicit authorization.
-- =============================================================================

CREATE TABLE IF NOT EXISTS emergency_contact_consents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  patient_profile_id UUID NOT NULL REFERENCES patient_profiles(id) ON DELETE CASCADE,
  emergency_contact_id UUID NOT NULL REFERENCES emergency_contacts(id) ON DELETE CASCADE,
  consent_scope TEXT NOT NULL CHECK (
    consent_scope IN (
      'REQUEST_ACK',
      'MISSION_PROGRESS',
      'AMBULANCE_ASSIGNED',
      'AMBULANCE_LOCATION',
      'CONFIRMED_HOSPITAL',
      'COORDINATION_UPDATES',
      'MISSION_COMPLETED'
    )
  ),
  consent_status TEXT NOT NULL CHECK (consent_status IN ('GRANTED', 'REVOKED')),
  consent_source TEXT NOT NULL DEFAULT 'PATIENT_PORTAL',
  granted_by_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  revoked_by_user_id UUID REFERENCES users(id) ON DELETE RESTRICT,
  granted_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  revoked_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (emergency_contact_id, consent_scope)
);

CREATE INDEX IF NOT EXISTS idx_contact_consents_patient
  ON emergency_contact_consents (patient_profile_id, consent_status);
CREATE INDEX IF NOT EXISTS idx_contact_consents_contact
  ON emergency_contact_consents (emergency_contact_id, consent_scope);

CREATE TABLE IF NOT EXISTS emergency_contact_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  care_mission_id UUID NOT NULL REFERENCES care_missions(id) ON DELETE CASCADE,
  emergency_contact_id UUID NOT NULL REFERENCES emergency_contacts(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  consent_scope TEXT NOT NULL,
  channel TEXT NOT NULL CHECK (channel IN ('IN_APP', 'SMS', 'EMAIL', 'PUSH')),
  delivery_status TEXT NOT NULL CHECK (
    delivery_status IN (
      'CREATED',
      'QUEUED',
      'SENDING',
      'SENT_TO_PROVIDER',
      'DELIVERED',
      'FAILED',
      'EXPIRED',
      'CANCELLED',
      'UNKNOWN',
      'UNAVAILABLE'
    )
  ),
  safe_title TEXT NOT NULL,
  safe_body TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  provider_name TEXT NOT NULL DEFAULT 'NONE_CONFIGURED',
  provider_message_ref TEXT,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_contact_notifs_mission
  ON emergency_contact_notifications (care_mission_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_contact_notifs_contact
  ON emergency_contact_notifications (emergency_contact_id, created_at DESC);
