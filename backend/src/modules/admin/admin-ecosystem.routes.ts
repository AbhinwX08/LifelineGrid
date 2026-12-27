import { Router } from 'express';
import { AppError } from '../../common/errors/app-error.js';
import { sendSuccess } from '../../common/http/api-response.js';
import { getPrincipal, requireAuth } from '../../common/middleware/authenticate.js';
import { requirePermissions, requireRoles } from '../../common/middleware/authorize.js';
import { getDatabaseClient, type DatabaseClient } from '../../config/database.js';

async function requireDb(): Promise<DatabaseClient> {
  const db = await getDatabaseClient();
  if (!db) {
    throw new AppError({
      statusCode: 503,
      code: 'DATABASE_UNAVAILABLE',
      message: 'Database is not configured.',
    });
  }
  return db;
}

export const adminEcosystemRouter = Router();
adminEcosystemRouter.use(requireAuth, requireRoles('ADMIN'));

// GET /api/v1/admin/ecosystem/summary — Exact distinct counts + Tricity network entities
adminEcosystemRouter.get(
  '/ecosystem/summary',
  requirePermissions('admin.overview.read'),
  async (_req, res) => {
    const db = await requireDb();
    const tenantId = getPrincipal(res)!.tenantId;

    const [countsRes, hospNodesRes, ambNodesRes, zoneRes, dispatchRes, activeMissionsRes] =
      await Promise.all([
        db.query<{
          hospitals_count: string;
          ambulances_count: string;
          active_users_count: string;
          dispatchers_count: string;
          clinicians_count: string;
          organizations_count: string;
          active_missions_count: string;
          total_missions_count: string;
          total_referrals_count: string;
          trustnet_verified: string;
          trustnet_stale: string;
          trustnet_pending: string;
          trustnet_suspended: string;
        }>(
          `SELECT
             (SELECT COUNT(*)::text FROM hospitals WHERE tenant_id = $1) AS hospitals_count,
             (SELECT COUNT(*)::text FROM ambulances WHERE tenant_id = $1) AS ambulances_count,
             (SELECT COUNT(*)::text FROM users WHERE tenant_id = $1 AND status = 'ACTIVE') AS active_users_count,
             (SELECT COUNT(DISTINCT ur.user_id)::text
              FROM user_roles ur
              JOIN roles r ON r.id = ur.role_id
              JOIN users u ON u.id = ur.user_id
              WHERE u.tenant_id = $1 AND r.code = 'DISPATCHER') AS dispatchers_count,
             (SELECT COUNT(*)::text FROM clinician_profiles WHERE tenant_id = $1) AS clinicians_count,
             (SELECT COUNT(*)::text FROM organizations WHERE tenant_id = $1) AS organizations_count,
             (SELECT COUNT(*)::text FROM care_missions
              WHERE tenant_id = $1
                AND current_state NOT IN ('CLOSED','CANCELLED','MISSION_COMPLETED','MISSION_CANCELLED')) AS active_missions_count,
             (SELECT COUNT(*)::text FROM care_missions WHERE tenant_id = $1) AS total_missions_count,
             (SELECT COUNT(*)::text FROM referral_requests rr
              JOIN care_missions cm ON cm.id = rr.care_mission_id
              WHERE cm.tenant_id = $1) AS total_referrals_count,
             (SELECT COUNT(*)::text FROM trustnet_passports
              WHERE tenant_id = $1 AND verification_status = 'VERIFIED_CURRENT') AS trustnet_verified,
             (SELECT COUNT(*)::text FROM trustnet_passports
              WHERE tenant_id = $1 AND verification_status = 'STALE') AS trustnet_stale,
             (SELECT COUNT(*)::text FROM trustnet_passports
              WHERE tenant_id = $1 AND verification_status IN ('REPORTED','UNKNOWN')) AS trustnet_pending,
             (SELECT COUNT(*)::text FROM trustnet_passports
              WHERE tenant_id = $1 AND verification_status = 'SUSPENDED') AS trustnet_suspended`,
          [tenantId]
        ),
        db.query(
          `SELECT h.id, h.facility_code, h.name, h.facility_type, h.operating_status,
                  h.latitude, h.longitude, h.jurisdiction_code,
                  COALESCE(tp.verification_status, 'UNKNOWN') AS trustnet_status,
                  tp.verification_timestamp
           FROM hospitals h
           LEFT JOIN trustnet_passports tp
             ON tp.tenant_id = h.tenant_id AND tp.resource_type = 'HOSPITAL' AND tp.resource_id = h.id
           WHERE h.tenant_id = $1
           ORDER BY h.name ASC`,
          [tenantId]
        ),
        db.query(
          `SELECT a.id, a.vehicle_code, a.registration_reference, a.operational_status,
                  a.current_latitude AS latitude, a.current_longitude AS longitude,
                  at.code AS type_code,
                  COALESCE(tp.verification_status, 'UNKNOWN') AS trustnet_status,
                  tp.verification_timestamp
           FROM ambulances a
           JOIN ambulance_types at ON at.id = a.ambulance_type_id
           LEFT JOIN trustnet_passports tp
             ON tp.tenant_id = a.tenant_id AND tp.resource_type = 'AMBULANCE' AND tp.resource_id = a.id
           WHERE a.tenant_id = $1
           ORDER BY a.vehicle_code ASC`,
          [tenantId]
        ),
        db.query(
          `SELECT id, zone_code, name, zone_type, min_recommended_active_units
           FROM ambulance_service_zones
           WHERE tenant_id = $1
           ORDER BY name ASC`,
          [tenantId]
        ),
        db.query(
          `SELECT id, org_code, name, status, jurisdiction_code
           FROM organizations
           WHERE tenant_id = $1 AND organization_type = 'COORDINATION_CENTER'
           ORDER BY name ASC`,
          [tenantId]
        ),
        db.query(
          `SELECT cm.id, cm.mission_code, cm.current_state, cm.jurisdiction_code,
                  ilr.location_label, ilr.latitude, ilr.longitude, ilr.location_source,
                  cm.updated_at
           FROM care_missions cm
           LEFT JOIN incident_location_records ilr ON ilr.id = cm.location_record_id
           WHERE cm.tenant_id = $1
             AND cm.current_state NOT IN ('CLOSED','CANCELLED','MISSION_COMPLETED','MISSION_CANCELLED')
           ORDER BY cm.updated_at DESC
           LIMIT 100`,
          [tenantId]
        ),
      ]);

    const c = countsRes.rows[0]!;
    sendSuccess(res, 200, {
      dataOrigin: 'SYNTHETIC_DEMO_DATABASE',
      deploymentScope: 'TRICITY_REGIONAL_DEMO',
      capturedAt: new Date().toISOString(),
      counts: {
        organizations: Number(c.organizations_count),
        hospitals: Number(c.hospitals_count),
        ambulances: Number(c.ambulances_count),
        activeUsers: Number(c.active_users_count),
        dispatchers: Number(c.dispatchers_count),
        clinicians: Number(c.clinicians_count),
        activeMissions: Number(c.active_missions_count),
        totalMissions: Number(c.total_missions_count),
        totalReferrals: Number(c.total_referrals_count),
        trustnet: {
          verified: Number(c.trustnet_verified),
          stale: Number(c.trustnet_stale),
          pendingOrUnknown: Number(c.trustnet_pending),
          suspended: Number(c.trustnet_suspended),
        },
      },
      network: {
        hospitals: hospNodesRes.rows,
        ambulances: ambNodesRes.rows,
        dispatchCentres: dispatchRes.rows,
        zones: zoneRes.rows,
        activeMissions: activeMissionsRes.rows,
        locationProvenance: 'SYNTHETIC_STORED_COORDINATES',
      },
    });
  }
);

// GET /api/v1/admin/ecosystem/users — Zero passwords/hashes/secrets
adminEcosystemRouter.get(
  '/ecosystem/users',
  requirePermissions('admin.overview.read'),
  async (req, res) => {
    const db = await requireDb();
    const tenantId = getPrincipal(res)!.tenantId;
    const search = typeof req.query['search'] === 'string' ? req.query['search'].trim() : '';
    const roleFilter = typeof req.query['role'] === 'string' ? req.query['role'].trim() : '';

    const params: unknown[] = [tenantId];
    let where = `WHERE u.tenant_id = $1`;
    if (search) {
      params.push(`%${search}%`);
      where += ` AND (u.display_name ILIKE $${params.length} OR u.email ILIKE $${params.length})`;
    }
    if (roleFilter) {
      params.push(roleFilter);
      where += ` AND EXISTS (
        SELECT 1 FROM user_roles ur2 JOIN roles r2 ON r2.id = ur2.role_id
        WHERE ur2.user_id = u.id AND r2.code = $${params.length}
      )`;
    }

    const rowsRes = await db.query(
      `SELECT
         u.id, u.email, u.display_name, u.status, u.created_at,
         COALESCE(
           (SELECT array_agg(DISTINCT r.code)
            FROM user_roles ur JOIN roles r ON r.id = ur.role_id
            WHERE ur.user_id = u.id),
           ARRAY[]::text[]
         ) AS roles,
         COALESCE(
           (SELECT array_agg(DISTINCT o.name)
            FROM organization_memberships om JOIN organizations o ON o.id = om.organization_id
            WHERE om.user_id = u.id),
           ARRAY[]::text[]
         ) AS organizations,
         (SELECT MAX(us.last_seen_at) FROM user_sessions us WHERE us.user_id = u.id) AS last_seen_at
       FROM users u
       ${where}
       ORDER BY u.created_at DESC
       LIMIT 100`,
      params
    );

    sendSuccess(res, 200, { users: rowsRes.rows });
  }
);

// GET /api/v1/admin/ecosystem/roles-matrix — Real RBAC relationships + dual-naming note
adminEcosystemRouter.get(
  '/ecosystem/roles-matrix',
  requirePermissions('admin.overview.read'),
  async (_req, res) => {
    const db = await requireDb();
    const tenantId = getPrincipal(res)!.tenantId;

    const [rolesRes, permsRes, mapRes, userCountsRes] = await Promise.all([
      db.query(`SELECT code, name, description, dashboard_scope FROM roles ORDER BY code ASC`),
      db.query(`SELECT code, domain, description FROM permissions ORDER BY domain ASC, code ASC`),
      db.query(
        `SELECT r.code AS role_code, p.code AS permission_code
         FROM role_permissions rp
         JOIN roles r ON r.id = rp.role_id
         JOIN permissions p ON p.id = rp.permission_id
         ORDER BY r.code ASC, p.code ASC`
      ),
      db.query(
        `SELECT r.code AS role_code, COUNT(DISTINCT ur.user_id)::int AS user_count
         FROM roles r
         LEFT JOIN user_roles ur ON ur.role_id = r.id
         LEFT JOIN users u ON u.id = ur.user_id AND u.tenant_id = $1
         GROUP BY r.code`,
        [tenantId]
      ),
    ]);

    const permList = permsRes.rows as Array<{ code: string }>;
    const hasColonReview = permList.some((p) => p.code === 'referral:review');
    const hasDotReview = permList.some((p) => p.code === 'referral.review');

    sendSuccess(res, 200, {
      roles: rolesRes.rows,
      permissions: permsRes.rows,
      mappings: mapRes.rows,
      userCounts: userCountsRes.rows,
      permissionNamingAudit: {
        hasReferralColonReview: hasColonReview,
        hasReferralDotReview: hasDotReview,
        note: hasColonReview
          ? 'Legacy referral:review record detected in DB; apply migration 0014 to normalize to referral.review.'
          : 'Canonical referral.review permission active; no legacy referral:review record detected.',
      },
    });
  }
);

// GET /api/v1/admin/ecosystem/hospitals
adminEcosystemRouter.get(
  '/ecosystem/hospitals',
  requirePermissions('admin.overview.read'),
  async (_req, res) => {
    const db = await requireDb();
    const tenantId = getPrincipal(res)!.tenantId;

    const rowsRes = await db.query(
      `SELECT
         h.id, h.facility_code, h.name, h.facility_type, h.address_line,
         h.jurisdiction_code, h.operating_status, h.latitude, h.longitude,
         o.name AS organization_name, o.status AS organization_status,
         COALESCE(tp.verification_status, 'UNKNOWN') AS trustnet_status,
         tp.verification_timestamp,
         (SELECT COUNT(*)::int FROM facility_capabilities fc WHERE fc.hospital_id = h.id) AS capability_count,
         cap.total_beds AS reported_total_beds,
         cap.available_beds AS reported_available_beds,
         cap.observed_at AS capacity_observed_at,
         cap.verification_state AS capacity_verification_state
       FROM hospitals h
       JOIN organizations o ON o.id = h.organization_id
       LEFT JOIN trustnet_passports tp
         ON tp.tenant_id = h.tenant_id AND tp.resource_type = 'HOSPITAL' AND tp.resource_id = h.id
       LEFT JOIN LATERAL (
         SELECT SUM(f.total_beds)::int AS total_beds,
                SUM(f.available_beds)::int AS available_beds,
                MAX(f.observed_at) AS observed_at,
                MAX(f.verification_state) AS verification_state
         FROM facility_capacity_records f
         WHERE f.hospital_id = h.id
       ) cap ON TRUE
       WHERE h.tenant_id = $1
       ORDER BY h.name ASC`,
      [tenantId]
    );
    sendSuccess(res, 200, { hospitals: rowsRes.rows });
  }
);

// GET /api/v1/admin/ecosystem/ambulances
adminEcosystemRouter.get(
  '/ecosystem/ambulances',
  requirePermissions('admin.overview.read'),
  async (_req, res) => {
    const db = await requireDb();
    const tenantId = getPrincipal(res)!.tenantId;

    const rowsRes = await db.query(
      `SELECT
         a.id, a.vehicle_code, a.registration_reference, a.operational_status,
         a.current_latitude, a.current_longitude,
         at.code AS type_code, at.display_name AS type_name,
         ao.operator_name,
         az.name AS zone_name,
         ac.crew_code,
         COALESCE(tp.verification_status, 'UNKNOWN') AS trustnet_status,
         tp.verification_timestamp,
         csr.checkin_status AS last_checkin_status,
         csr.last_checkin_at,
         csr.next_checkin_due
       FROM ambulances a
       JOIN ambulance_types at ON at.id = a.ambulance_type_id
       JOIN ambulance_operators ao ON ao.id = a.operator_id
       LEFT JOIN ambulance_service_zones az ON az.id = a.service_zone_id
       LEFT JOIN ambulance_crews ac ON ac.ambulance_id = a.id AND ac.is_active = TRUE
       LEFT JOIN trustnet_passports tp
         ON tp.tenant_id = a.tenant_id AND tp.resource_type = 'AMBULANCE' AND tp.resource_id = a.id
       LEFT JOIN LATERAL (
         SELECT checkin_status, last_checkin_at, next_checkin_due
         FROM crew_shift_records
         WHERE ambulance_id = a.id
         ORDER BY shift_start DESC
         LIMIT 1
       ) csr ON TRUE
       WHERE a.tenant_id = $1
       ORDER BY a.vehicle_code ASC`,
      [tenantId]
    );
    sendSuccess(res, 200, {
      locationProvenance: 'SIMULATED_OR_STORED_ONLY',
      ambulances: rowsRes.rows,
    });
  }
);

// GET /api/v1/admin/ecosystem/clinicians — No patient records exposed
adminEcosystemRouter.get(
  '/ecosystem/clinicians',
  requirePermissions('admin.overview.read'),
  async (_req, res) => {
    const db = await requireDb();
    const tenantId = getPrincipal(res)!.tenantId;

    const rowsRes = await db.query(
      `SELECT
         cp.id, cp.display_name, cp.specialty_area, cp.license_reference, cp.status,
         o.name AS organization_name,
         (SELECT pc.verification_state FROM professional_credentials pc
          WHERE pc.clinician_id = cp.id ORDER BY pc.expires_at DESC NULLS LAST LIMIT 1) AS credential_state,
         (SELECT pc.expires_at FROM professional_credentials pc
          WHERE pc.clinician_id = cp.id ORDER BY pc.expires_at DESC NULLS LAST LIMIT 1) AS credential_expires_at,
         COALESCE(
           (SELECT array_agg(ca.scope_code) FROM clinical_authorizations ca
            WHERE ca.clinician_id = cp.id AND ca.is_active = TRUE),
           ARRAY[]::text[]
         ) AS active_scopes
       FROM clinician_profiles cp
       JOIN organizations o ON o.id = cp.organization_id
       WHERE cp.tenant_id = $1
       ORDER BY cp.display_name ASC`,
      [tenantId]
    );
    sendSuccess(res, 200, { clinicians: rowsRes.rows });
  }
);

// GET /api/v1/admin/ecosystem/dispatchers
adminEcosystemRouter.get(
  '/ecosystem/dispatchers',
  requirePermissions('admin.overview.read'),
  async (_req, res) => {
    const db = await requireDb();
    const tenantId = getPrincipal(res)!.tenantId;

    const rowsRes = await db.query(
      `SELECT DISTINCT
         u.id, u.display_name, u.email, u.status, u.created_at,
         (SELECT o.name FROM organization_memberships om
          JOIN organizations o ON o.id = om.organization_id
          WHERE om.user_id = u.id LIMIT 1) AS organization_name,
         (SELECT COUNT(*)::int FROM user_sessions us
          WHERE us.user_id = u.id AND us.revoked_at IS NULL AND us.expires_at > CURRENT_TIMESTAMP) AS active_sessions
       FROM users u
       JOIN user_roles ur ON ur.user_id = u.id
       JOIN roles r ON r.id = ur.role_id
       WHERE u.tenant_id = $1 AND r.code = 'DISPATCHER'
       ORDER BY u.display_name ASC`,
      [tenantId]
    );
    sendSuccess(res, 200, { dispatchers: rowsRes.rows });
  }
);

// GET /api/v1/admin/ecosystem/patient-services — Strictly minimized aggregate volumes only
adminEcosystemRouter.get(
  '/ecosystem/patient-services',
  requirePermissions('admin.overview.read'),
  async (_req, res) => {
    const db = await requireDb();
    const tenantId = getPrincipal(res)!.tenantId;

    const [aggRes, byStateRes, byCatRes] = await Promise.all([
      db.query(
        `SELECT
           (SELECT COUNT(*)::int FROM patient_profiles WHERE tenant_id = $1) AS registered_profiles,
           (SELECT COUNT(*)::int FROM emergency_requests WHERE tenant_id = $1) AS total_requests,
           (SELECT COUNT(*)::int FROM care_missions WHERE tenant_id = $1) AS total_missions,
           (SELECT COUNT(*)::int FROM family_referral_requests WHERE tenant_id = $1) AS family_referrals`,
        [tenantId]
      ),
      db.query(
        `SELECT current_state AS state, COUNT(*)::int AS count
         FROM care_missions
         WHERE tenant_id = $1
         GROUP BY current_state
         ORDER BY count DESC`,
        [tenantId]
      ),
      db.query(
        `SELECT ic.display_name AS category, COUNT(*)::int AS count
         FROM emergency_requests er
         JOIN incident_categories ic ON ic.id = er.incident_category_id
         WHERE er.tenant_id = $1
         GROUP BY ic.display_name
         ORDER BY count DESC`,
        [tenantId]
      ),
    ]);

    sendSuccess(res, 200, {
      dataMinimizationNotice:
        'Aggregated operational counts only. Identifiable patient records and clinical notes are excluded from Admin governance.',
      totals: aggRes.rows[0],
      missionsByState: byStateRes.rows,
      requestsByCategory: byCatRes.rows,
    });
  }
);

// GET /api/v1/admin/ecosystem/search?q= — Authorized search across operational entities
adminEcosystemRouter.get(
  '/ecosystem/search',
  requirePermissions('admin.overview.read'),
  async (req, res) => {
    const db = await requireDb();
    const tenantId = getPrincipal(res)!.tenantId;
    const q = typeof req.query['q'] === 'string' ? req.query['q'].trim() : '';
    if (q.length < 2) {
      sendSuccess(res, 200, { hospitals: [], ambulances: [], organizations: [], missions: [] });
      return;
    }
    const like = `%${q}%`;
    const [h, a, o, m] = await Promise.all([
      db.query(
        `SELECT id, facility_code AS code, name, operating_status AS status
         FROM hospitals WHERE tenant_id = $1 AND (name ILIKE $2 OR facility_code ILIKE $2) LIMIT 8`,
        [tenantId, like]
      ),
      db.query(
        `SELECT id, vehicle_code AS code, registration_reference AS name, operational_status AS status
         FROM ambulances WHERE tenant_id = $1 AND (vehicle_code ILIKE $2 OR registration_reference ILIKE $2) LIMIT 8`,
        [tenantId, like]
      ),
      db.query(
        `SELECT id, org_code AS code, name, status
         FROM organizations WHERE tenant_id = $1 AND (name ILIKE $2 OR org_code ILIKE $2) LIMIT 8`,
        [tenantId, like]
      ),
      db.query(
        `SELECT id, mission_code AS code, jurisdiction_code AS name, current_state AS status
         FROM care_missions WHERE tenant_id = $1 AND mission_code ILIKE $2 LIMIT 8`,
        [tenantId, like]
      ),
    ]);

    sendSuccess(res, 200, {
      hospitals: h.rows,
      ambulances: a.rows,
      organizations: o.rows,
      missions: m.rows,
    });
  }
);
