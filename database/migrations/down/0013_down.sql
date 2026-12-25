-- Reversible rollback for Migration 0013
DROP INDEX IF EXISTS idx_operational_incidents_tenant;
DROP TABLE IF EXISTS operational_incidents;

DROP INDEX IF EXISTS idx_org_verifications_tenant_status;
DROP INDEX IF EXISTS idx_org_verifications_org;
DROP TABLE IF EXISTS organization_verifications;
