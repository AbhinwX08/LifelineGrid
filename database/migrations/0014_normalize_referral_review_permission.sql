-- =============================================================================
-- Migration 0014: Normalize legacy permission 'referral:review' -> 'referral.review'
-- LG-004: Reconciles duplicate permission records while preserving all
-- role_permissions assignments without weakening RBAC.
-- Idempotent and safe on both PGlite and PostgreSQL 16+.
-- =============================================================================

-- 1. If both 'referral:review' (legacy) and 'referral.review' (canonical) exist,
--    merge all role assignments from legacy onto canonical (ignoring duplicates).
INSERT INTO role_permissions (role_id, permission_id)
SELECT rp.role_id, canonical.id
FROM role_permissions rp
JOIN permissions legacy ON legacy.id = rp.permission_id AND legacy.code = 'referral:review'
JOIN permissions canonical ON canonical.code = 'referral.review'
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- 2. Remove the legacy record once its assignments have been merged into canonical.
DELETE FROM permissions legacy
WHERE legacy.code = 'referral:review'
  AND EXISTS (
    SELECT 1 FROM permissions canonical WHERE canonical.code = 'referral.review'
  );

-- 3. If only the legacy record existed (canonical did not exist yet), rename it in place.
--    Existing role_permissions foreign keys stay intact automatically.
UPDATE permissions
SET code = 'referral.review'
WHERE code = 'referral:review'
  AND NOT EXISTS (
    SELECT 1 FROM permissions canonical WHERE canonical.code = 'referral.review'
  );
