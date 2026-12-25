-- =============================================================================
-- Migration 0006: Auth Session Rotation, Invitations, Password Resets,
--                 Jurisdiction Scoping, Break-Glass Access & Workspace Context
-- Preserves Prompt 02 schema (0001–0005) untouched.
-- =============================================================================

-- Allow PENDING_APPROVAL and SUSPENDED account lifecycle states
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_status_check;
ALTER TABLE users ADD CONSTRAINT users_status_check CHECK (
  status IN ('ACTIVE', 'PENDING_APPROVAL', 'SUSPENDED', 'LOCKED', 'DISABLED')
);

-- Extend user_roles with explicit jurisdiction scoping
ALTER TABLE user_roles
  ADD COLUMN IF NOT EXISTS jurisdiction_codes TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

-- Extend organization_memberships with internal sub-role & workspace metadata
ALTER TABLE organization_memberships
  ADD COLUMN IF NOT EXISTS sub_role TEXT;

-- Extend user_sessions for refresh-token rotation, replay detection, and workspace context
ALTER TABLE user_sessions
  ADD COLUMN IF NOT EXISTS session_family_id UUID,
  ADD COLUMN IF NOT EXISTS active_organization_id UUID REFERENCES organizations(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS active_workspace_type TEXT CHECK (
    active_workspace_type IS NULL OR active_workspace_type IN (
      'PATIENT', 'DISPATCHER', 'AMBULANCE', 'HOSPITAL', 'CLINICIAN', 'ADMIN'
    )
  ),
  ADD COLUMN IF NOT EXISTS rotated_from_session_id UUID REFERENCES user_sessions(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN IF NOT EXISTS ip_hint TEXT,
  ADD COLUMN IF NOT EXISTS user_agent_hint TEXT;

UPDATE user_sessions SET session_family_id = id WHERE session_family_id IS NULL;
ALTER TABLE user_sessions ALTER COLUMN session_family_id SET NOT NULL;

CREATE INDEX IF NOT EXISTS idx_user_sessions_family ON user_sessions (session_family_id);

-- Password reset tokens (hashed only — never store plaintext secrets)
CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (expires_at > created_at)
);
CREATE INDEX IF NOT EXISTS idx_password_reset_user ON password_reset_tokens (user_id, expires_at);

-- Organization/Admin user invitations (prevents unauthorized self-registration into privileged roles)
CREATE TABLE IF NOT EXISTS user_invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  role_code TEXT NOT NULL CHECK (
    role_code IN ('PATIENT', 'DISPATCHER', 'AMBULANCE_CREW', 'HOSPITAL', 'CLINICIAN', 'ADMIN')
  ),
  sub_role TEXT,
  jurisdiction_codes TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  token_hash TEXT NOT NULL UNIQUE,
  invited_by_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'ACCEPTED', 'REVOKED', 'EXPIRED')),
  expires_at TIMESTAMPTZ NOT NULL,
  accepted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_user_invitations_email ON user_invitations (email, status);

-- Login throttling & security audit table
CREATE TABLE IF NOT EXISTS login_attempts (
  id BIGSERIAL PRIMARY KEY,
  email TEXT NOT NULL,
  ip_address TEXT,
  succeeded BOOLEAN NOT NULL,
  failure_reason TEXT,
  attempted_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_login_attempts_email_time ON login_attempts (email, attempted_at DESC);

-- Break-glass audited access (Admins do NOT automatically get unrestricted clinical access)
CREATE TABLE IF NOT EXISTS break_glass_access_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  requested_by_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  care_mission_id UUID REFERENCES care_missions(id) ON DELETE SET NULL,
  justification TEXT NOT NULL CHECK (length(trim(justification)) >= 15),
  approval_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (
    approval_status IN ('PENDING', 'APPROVED', 'DENIED', 'EXPIRED', 'REVOKED')
  ),
  approved_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
