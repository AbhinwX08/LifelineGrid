-- =============================================================================
-- Migration 0013: Admin Governance, Organization Verification & Incidents
-- Reuses organizations, users, audit_events, mission_events, resource_evidence.
-- Reversible via down/0013_down.sql. PGlite & PostgreSQL 16+ compatible.
-- =============================================================================

CREATE TABLE IF NOT EXISTS organization_verifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  verification_status TEXT NOT NULL DEFAULT 'NOT_SUBMITTED' CHECK (
    verification_status IN (
      'NOT_SUBMITTED',
      'SUBMITTED',
      'UNDER_REVIEW',
      'NEEDS_INFORMATION',
      'VERIFIED',
      'REJECTED',
      'SUSPENDED',
      'EXPIRED'
    )
  ),
  evidence_references TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  reviewed_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  decision_reason TEXT,
  expires_at TIMESTAMPTZ,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_org_verifications_org
  ON organization_verifications (organization_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_org_verifications_tenant_status
  ON organization_verifications (tenant_id, verification_status);

CREATE TABLE IF NOT EXISTS operational_incidents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  incident_reference TEXT NOT NULL UNIQUE,
  severity TEXT NOT NULL CHECK (severity IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')),
  source_component TEXT NOT NULL,
  summary TEXT NOT NULL,
  related_entity_type TEXT,
  related_entity_id TEXT,
  incident_status TEXT NOT NULL DEFAULT 'OPEN' CHECK (
    incident_status IN ('OPEN', 'ACKNOWLEDGED', 'IN_PROGRESS', 'RESOLVED')
  ),
  owner_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  internal_note TEXT,
  resolution_summary TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  resolved_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_operational_incidents_tenant
  ON operational_incidents (tenant_id, incident_status, created_at DESC);
