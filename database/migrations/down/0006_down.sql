-- Reversible rollback for Migration 0006 (development/test only)
DROP TABLE IF EXISTS break_glass_access_requests CASCADE;
DROP TABLE IF EXISTS login_attempts CASCADE;
DROP TABLE IF EXISTS user_invitations CASCADE;
DROP TABLE IF EXISTS password_reset_tokens CASCADE;

ALTER TABLE user_sessions
  DROP COLUMN IF EXISTS user_agent_hint,
  DROP COLUMN IF EXISTS ip_hint,
  DROP COLUMN IF EXISTS last_seen_at,
  DROP COLUMN IF EXISTS rotated_from_session_id,
  DROP COLUMN IF EXISTS active_workspace_type,
  DROP COLUMN IF EXISTS active_organization_id,
  DROP COLUMN IF EXISTS session_family_id;

ALTER TABLE organization_memberships DROP COLUMN IF EXISTS sub_role;
ALTER TABLE user_roles DROP COLUMN IF EXISTS jurisdiction_codes;

-- Normalize Prompt 03-only statuses before restoring Migration 0001 CHECK constraint
UPDATE users
SET status = 'DISABLED'
WHERE status IN ('PENDING_APPROVAL', 'SUSPENDED');

ALTER TABLE users DROP CONSTRAINT IF EXISTS users_status_check;
ALTER TABLE users ADD CONSTRAINT users_status_check CHECK (
  status IN ('ACTIVE', 'LOCKED', 'DISABLED')
);
