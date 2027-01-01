import { Router } from 'express';
import {
  createHospitalOnCallRoster,
  getHospitalClinicianRosters,
} from '../clinicians/clinician-intelligence.service.js';
import {
  createHospitalEquipment,
  getHospitalEquipmentById,
  listHospitalEquipment,
  updateHospitalEquipment,
} from './hospital-equipment.service.js';
import { z } from 'zod';
import { AppError } from '../../common/errors/app-error.js';
import { sendSuccess } from '../../common/http/api-response.js';
import { getPrincipal, requireAuth } from '../../common/middleware/authenticate.js';
import { requireCsrf, requireRoles } from '../../common/middleware/authorize.js';
import { validateRequest, validateUuidParam } from '../../common/middleware/validate.js';
import { getDatabaseClient, type DatabaseClient } from '../../config/database.js';
import {
  getHospitalCapabilitiesView,
  updateHospitalCapabilityStatus,
  verifyHospitalCapability,
} from '../referrals/hospital-matching.service.js';
import { getMyHospitalIdentity } from '../referrals/referral.service.js';
import {
  configureBedLedger,
  getHospitalBedLedgerEvents,
  getHospitalBedLedgerSummary,
  getHospitalCapacityReconciliation,
  reconcileHospitalBedLedger,
  reserveHospitalBed,
  transitionBedReservation,
} from './bed-ledger.service.js';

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

const CapacityUpdateSchema = z
  .object({
    departmentId: z.string().uuid(),
    totalBeds: z.coerce.number().int().min(0).max(5000),
    availableBeds: z.coerce.number().int().min(0).max(5000),
    criticalCareBedsAvailable: z.coerce.number().int().min(0).max(2000).default(0),
    capacityStatus: z.enum(['OPEN', 'CONSTRAINED', 'DIVERTING', 'UNKNOWN']),
    source: z.string().trim().min(2).max(80).default('HOSPITAL_SELF_REPORT'),
  })
  .refine((d) => d.availableBeds <= d.totalBeds, {
    message: 'availableBeds cannot exceed totalBeds.',
    path: ['availableBeds'],
  });

export const hospitalOpsRouter = Router();
hospitalOpsRouter.use(requireAuth, requireRoles('HOSPITAL'));
hospitalOpsRouter.param('equipmentId', validateUuidParam('equipmentId'));

// GET /api/v1/hospitals/me/overview — strictly scoped to logged-in hospital org
hospitalOpsRouter.get('/me/overview', async (_req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const hospitalBase = await getMyHospitalIdentity(db, principal);
  const hospitalId = hospitalBase.id;

  const [hospRes, tnRes, deptRes, capRes, svcRes, staffRes, refSumRes, actRes, hoStatsRes, unreadNotifRes] = await Promise.all([
    db.query<{
      id: string;
      facility_code: string;
      name: string;
      facility_type: string;
      address_line: string;
      jurisdiction_code: string;
      operating_status: string;
      affordability_band: string | null;
      info_source: string | null;
      is_demo: boolean;
      last_updated_at: string;
    }>(
      `SELECT id, facility_code, name, facility_type, address_line,
              jurisdiction_code, operating_status, affordability_band,
              info_source, is_demo, last_updated_at
       FROM hospitals
       WHERE id = $1 AND tenant_id = $2
       LIMIT 1`,
      [hospitalId, principal.tenantId]
    ),
    db.query(
      `SELECT verification_status, verification_category, evidence_reference,
              evidence_type, source_channel, verification_method,
              verification_timestamp, expiry_timestamp, next_check_timestamp,
              status_reason, suspension_reason, version_number
       FROM trustnet_passports
       WHERE tenant_id = $1 AND resource_type = 'HOSPITAL' AND resource_id = $2
       LIMIT 1`,
      [principal.tenantId, hospitalId]
    ),
    db.query(
      `SELECT
         d.id AS department_id,
         d.department_code,
         d.display_name,
         d.is_active,
         cap.total_beds,
         cap.available_beds,
         cap.critical_care_beds_available,
         cap.capacity_status,
         cap.verification_state,
         cap.source AS capacity_source,
         cap.observed_at,
         cap.expires_at
       FROM hospital_departments d
       LEFT JOIN LATERAL (
         SELECT total_beds, available_beds, critical_care_beds_available,
                capacity_status, verification_state, source, observed_at, expires_at
         FROM facility_capacity_records fcr
         WHERE fcr.hospital_id = d.hospital_id AND fcr.department_id = d.id
         ORDER BY fcr.observed_at DESC
         LIMIT 1
       ) cap ON TRUE
       WHERE d.hospital_id = $1
       ORDER BY d.display_name ASC`,
      [hospitalId]
    ),
    db.query(
      `SELECT id, capability_code, capability_name, capability_category,
              verification_state, last_verified_at
       FROM facility_capabilities
       WHERE hospital_id = $1
       ORDER BY capability_name ASC`,
      [hospitalId]
    ),
    db.query(
      `SELECT id, service_code, service_name, service_status
       FROM hospital_services
       WHERE hospital_id = $1
       ORDER BY service_name ASC`,
      [hospitalId]
    ),
    db.query(
      `SELECT hs.id, hs.department_id, hs.staff_role, hs.can_decide_referrals,
              hs.can_acknowledge_handover, hs.status, u.display_name
       FROM hospital_staff hs
       JOIN users u ON u.id = hs.user_id
       WHERE hs.hospital_id = $1 AND u.tenant_id = $2
       ORDER BY hs.staff_role ASC, u.display_name ASC`,
      [hospitalId, principal.tenantId]
    ),
    db.query<{ status: string; cnt: string }>(
      `SELECT rr.status, COUNT(*)::text AS cnt
       FROM referral_requests rr
       JOIN referral_recipients rrec ON rrec.referral_request_id = rr.id
       WHERE rrec.hospital_id = $1
       GROUP BY rr.status`,
      [hospitalId]
    ),
    db.query(
      `SELECT
         me.id, me.event_type, me.actor_role, me.reason,
         me.previous_state, me.new_state, me.event_occurred_at,
         cm.mission_code
       FROM mission_events me
       JOIN care_missions cm ON cm.id = me.care_mission_id
       WHERE cm.tenant_id = $1
         AND me.visibility_scope IN ('PUBLIC_STATUS', 'PATIENT_VISIBLE', 'CARE_TEAM')
         AND EXISTS (
           SELECT 1
           FROM referral_requests rr
           JOIN referral_recipients rrec ON rrec.referral_request_id = rr.id
           WHERE rr.care_mission_id = cm.id AND rrec.hospital_id = $2
         )
       ORDER BY me.event_occurred_at DESC
       LIMIT 50`,
      [principal.tenantId, hospitalId]
    ),
    db.query<{ total_records: string; sample_count: string; avg_minutes: string | null }>(
      `SELECT
         COUNT(*)::text AS total_records,
         COUNT(*) FILTER (
           WHERE rh.acknowledged_at IS NOT NULL
             AND rh.handed_over_at IS NOT NULL
             AND rh.acknowledged_at >= rh.handed_over_at
         )::text AS sample_count,
         ROUND(
           AVG(EXTRACT(EPOCH FROM (rh.acknowledged_at - rh.handed_over_at)) / 60.0)
             FILTER (
               WHERE rh.acknowledged_at IS NOT NULL
                 AND rh.handed_over_at IS NOT NULL
                 AND rh.acknowledged_at >= rh.handed_over_at
             )::numeric,
           1
         )::text AS avg_minutes
       FROM referral_handover_records rh
       WHERE rh.receiving_hospital_id = $1`,
      [hospitalId]
    ),
    db.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt
       FROM notification_records
       WHERE tenant_id = $1 AND recipient_user_id = $2 AND is_read = FALSE`,
      [principal.tenantId, principal.userId]
    ),
  ]);

  const hoRow = hoStatsRes.rows[0];
  const sampleCount = Number(hoRow?.sample_count ?? 0);
  const totalRecords = Number(hoRow?.total_records ?? 0);
  const avgMinutes =
    sampleCount > 0 && hoRow?.avg_minutes !== null && hoRow?.avg_minutes !== undefined
      ? Number(hoRow.avg_minutes)
      : null;
  const unreadNotifications = Number(unreadNotifRes.rows[0]?.cnt ?? 0);

  const statusCounts: Record<string, number> = {};
  for (const row of refSumRes.rows) {
    statusCounts[row.status] = Number(row.cnt);
  }

  const hospitalRecord = hospRes.rows[0] ?? hospitalBase;
  const isDemoHospital = Boolean(hospRes.rows[0]?.is_demo);
  const infoSource = hospRes.rows[0]?.info_source ?? 'UNKNOWN';
  const hasSimulatedCapacity =
    isDemoHospital ||
    deptRes.rows.some((d) =>
      String((d as { capacity_source?: string | null }).capacity_source ?? '')
        .toUpperCase()
        .includes('SIMULATED')
    );

  sendSuccess(res, 200, {
    capturedAt: new Date().toISOString(),
    hospital: hospitalRecord,
    dataProvenance: {
      isSimulated: isDemoHospital || hasSimulatedCapacity,
      dataOrigin: isDemoHospital ? 'SIMULATED_DEMO' : hasSimulatedCapacity ? 'SIMULATED_CAPACITY' : 'OPERATIONAL',
      infoSource,
      capacityVerifiedExternally: false,
      label: isDemoHospital || hasSimulatedCapacity ? 'SIMULATED · DEMO DATA' : 'REPORTED OPERATIONAL',
    },
    trustnet: tnRes.rows[0] ?? {
      verification_status: 'UNKNOWN',
      verification_category: 'HOSPITAL',
      evidence_reference: null,
      verification_timestamp: null,
      expiry_timestamp: null,
      status_reason: 'No TRUSTNET passport recorded yet.',
    },
    departments: deptRes.rows,
    capabilities: capRes.rows,
    services: svcRes.rows,
    staff: staffRes.rows,
    referralsSummary: {
      pending: (statusCounts['PENDING'] ?? 0) + (statusCounts['SUBMITTED'] ?? 0),
      needsClarification: statusCounts['NEEDS_CLARIFICATION'] ?? 0,
      accepted: statusCounts['ACCEPTED'] ?? 0,
      declined: statusCounts['DECLINED'] ?? 0,
      handoverAcknowledged: statusCounts['HANDOVER_ACKNOWLEDGED'] ?? 0,
    },
    handoverStats: {
      avgMinutes,
      sampleCount,
      totalRecords,
      source: 'referral_handover_records',
    },
    unreadNotifications,
    recentActivity: actRes.rows,
  });
});

// GET /api/v1/hospitals/me/notifications — strictly scoped to authenticated hospital user
hospitalOpsRouter.get('/me/notifications', async (_req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const [rowsRes, unreadRes] = await Promise.all([
    db.query(
      `SELECT nr.id, nr.care_mission_id, nr.channel, nr.event_type,
              nr.title, nr.body, nr.is_read, nr.read_at, nr.created_at,
              cm.mission_code
       FROM notification_records nr
       LEFT JOIN care_missions cm ON cm.id = nr.care_mission_id
       WHERE nr.tenant_id = $1 AND nr.recipient_user_id = $2
       ORDER BY nr.created_at DESC
       LIMIT 50`,
      [principal.tenantId, principal.userId]
    ),
    db.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt
       FROM notification_records
       WHERE tenant_id = $1 AND recipient_user_id = $2 AND is_read = FALSE`,
      [principal.tenantId, principal.userId]
    ),
  ]);
  sendSuccess(res, 200, {
    items: rowsRes.rows,
    unreadCount: Number(unreadRes.rows[0]?.cnt ?? 0),
  });
});

// POST /api/v1/hospitals/me/notifications/:id/read — idempotent mark-read for own notification
hospitalOpsRouter.post(
  '/me/notifications/:id/read',
  requireCsrf,
  validateRequest({ params: z.object({ id: z.string().uuid() }) }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const notifId = String(req.params.id);
    const updated = await db.query(
      `UPDATE notification_records
       SET is_read = TRUE, read_at = COALESCE(read_at, NOW())
       WHERE id = $1 AND tenant_id = $2 AND recipient_user_id = $3
       RETURNING id, is_read, read_at`,
      [notifId, principal.tenantId, principal.userId]
    );
    if (updated.rowCount === 0) {
      throw new AppError({
        statusCode: 404,
        code: 'NOTIFICATION_NOT_FOUND',
        message: 'Notification not found for this account.',
      });
    }
    sendSuccess(res, 200, updated.rows[0]);
  }
);

// POST /api/v1/hospitals/me/notifications/read-all — mark all unread own notifications read
hospitalOpsRouter.post('/me/notifications/read-all', requireCsrf, async (_req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const updated = await db.query(
    `UPDATE notification_records
     SET is_read = TRUE, read_at = COALESCE(read_at, NOW())
     WHERE tenant_id = $1 AND recipient_user_id = $2 AND is_read = FALSE`,
    [principal.tenantId, principal.userId]
  );
  sendSuccess(res, 200, { markedRead: updated.rowCount ?? 0 });
});

// POST /api/v1/hospitals/me/capacity — append-only timestamped bed snapshot (no overwriting history)
hospitalOpsRouter.post(
  '/me/capacity',
  requireCsrf,
  validateRequest({ body: CapacityUpdateSchema }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const hospitalBase = await getMyHospitalIdentity(db, principal);

    // Ensure department genuinely belongs to THIS hospital
    const deptCheck = await db.query<{ id: string }>(
      `SELECT id FROM hospital_departments WHERE id = $1 AND hospital_id = $2 LIMIT 1`,
      [req.body.departmentId, hospitalBase.id]
    );
    if (!deptCheck.rows[0]) {
      throw new AppError({
        statusCode: 404,
        code: 'DEPARTMENT_NOT_FOUND',
        message: 'Department does not belong to your hospital.',
      });
    }

    const now = new Date();
    const expires = new Date(now.getTime() + 4 * 60 * 60_000); // 4h freshness policy
    const inserted = await db.query(
      `INSERT INTO facility_capacity_records (
         hospital_id, department_id, total_beds, available_beds,
         critical_care_beds_available, capacity_status, verification_state,
         source, reported_by_user_id, observed_at, expires_at
       ) VALUES ($1,$2,$3,$4,$5,$6,'REPORTED',$7,$8,$9,$10)
       RETURNING id, department_id, total_beds, available_beds,
                 critical_care_beds_available, capacity_status, verification_state,
                 source, observed_at, expires_at`,
      [
        hospitalBase.id,
        req.body.departmentId,
        req.body.totalBeds,
        req.body.availableBeds,
        req.body.criticalCareBedsAvailable,
        req.body.capacityStatus,
        req.body.source,
        principal.userId,
        now.toISOString(),
        expires.toISOString(),
      ]
    );

    sendSuccess(res, 201, { capacityRecord: inserted.rows[0] });
  }
);

const BedCategorySchema = z.enum(['GENERAL', 'ED', 'ICU', 'HDU', 'ISOLATION', 'PEDIATRIC']);

const ConfigureBedLedgerSchema = z.object({
  departmentId: z.string().uuid(),
  bedCategory: BedCategorySchema,
  totalBeds: z.coerce.number().int().min(0).max(5000),
  reason: z.string().trim().max(240).optional(),
});

const ReserveBedSchema = z.object({
  departmentId: z.string().uuid(),
  bedCategory: BedCategorySchema,
  careMissionId: z.string().uuid().optional().nullable(),
  referralRequestId: z.string().uuid().optional().nullable(),
  ttlMinutes: z.coerce.number().int().min(5).max(240).optional(),
  idempotencyKey: z.string().trim().min(1).max(128).optional().nullable(),
  notes: z.string().trim().max(240).optional().nullable(),
});

const BedTransitionSchema = z.object({
  action: z.enum(['ADMIT', 'DISCHARGE', 'RELEASE', 'CANCEL']),
  reason: z.string().trim().max(240).optional(),
});

// GET /api/v1/hospitals/me/beds — department-level synthetic bed ledger & active reservations
hospitalOpsRouter.get('/me/beds', async (_req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const hospitalBase = await getMyHospitalIdentity(db, principal);
  const summary = await getHospitalBedLedgerSummary(db, principal.tenantId, hospitalBase.id);
  sendSuccess(res, 200, summary);
});

// POST /api/v1/hospitals/me/beds/configure — initialize/update total bed capacity safely
hospitalOpsRouter.post(
  '/me/beds/configure',
  requireCsrf,
  validateRequest({ body: ConfigureBedLedgerSchema }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const hospitalBase = await getMyHospitalIdentity(db, principal);
    const ledger = await configureBedLedger(db, principal, hospitalBase.id, req.body);
    sendSuccess(res, 200, { ledger });
  }
);

// POST /api/v1/hospitals/me/beds/reservations — atomic bed reservation (idempotent)
hospitalOpsRouter.post(
  '/me/beds/reservations',
  requireCsrf,
  validateRequest({ body: ReserveBedSchema }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const hospitalBase = await getMyHospitalIdentity(db, principal);
    const result = await reserveHospitalBed(db, principal, hospitalBase.id, req.body);
    sendSuccess(res, result.deduplicated ? 200 : 201, result);
  }
);

// POST /api/v1/hospitals/me/beds/reservations/:reservationId/transition — ADMIT/DISCHARGE/RELEASE/CANCEL
hospitalOpsRouter.post(
  '/me/beds/reservations/:reservationId/transition',
  requireCsrf,
  validateRequest({ body: BedTransitionSchema }),
  async (req, res) => {
    const reservationId = String(req.params['reservationId'] ?? '');
    if (!z.string().uuid().safeParse(reservationId).success) {
      throw new AppError({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: 'Invalid reservation ID.',
      });
    }
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const hospitalBase = await getMyHospitalIdentity(db, principal);
    const result = await transitionBedReservation(
      db,
      principal,
      hospitalBase.id,
      reservationId,
      req.body.action,
      req.body.reason
    );
    sendSuccess(res, 200, result);
  }
);

const HospitalSelfCapabilityUpdateSchema = z.object({
  capabilityCode: z.string().trim().min(2).max(60),
  verificationState: z.enum(['REPORTED', 'UNKNOWN', 'SUSPENDED_OUT_OF_SERVICE', 'STALE']),
  reason: z.string().trim().max(300).optional(),
});

// GET /api/v1/hospitals/me/capabilities — structured capabilities, freshness & bed-ledger status
hospitalOpsRouter.get('/me/capabilities', async (_req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const hospitalBase = await getMyHospitalIdentity(db, principal);
  const view = await getHospitalCapabilitiesView(db, principal.tenantId, hospitalBase.id);
  sendSuccess(res, 200, view);
});

// POST /api/v1/hospitals/me/capabilities — self-reported update (cannot self-stamp VERIFIED_CURRENT)
hospitalOpsRouter.post(
  '/me/capabilities',
  requireCsrf,
  validateRequest({ body: HospitalSelfCapabilityUpdateSchema }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const hospitalBase = await getMyHospitalIdentity(db, principal);
    const capability = await updateHospitalCapabilityStatus(
      db,
      principal,
      hospitalBase.id,
      req.body
    );
    sendSuccess(res, 200, { capability });
  }
);

const AdminVerifyCapabilitySchema = z.object({
  verificationState: z.enum(['VERIFIED_CURRENT', 'STALE', 'SUSPENDED_OUT_OF_SERVICE', 'UNKNOWN']),
  evidenceReference: z.string().trim().min(3).max(200),
  reason: z.string().trim().max(300).optional(),
});

// GET /api/v1/hospitals/me/beds/events — immutable bed-ledger audit history
hospitalOpsRouter.get('/me/beds/events', async (req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const hospitalBase = await getMyHospitalIdentity(db, principal);
  const limitRaw = Number(req.query['limit']);
  const events = await getHospitalBedLedgerEvents(
    db,
    principal.tenantId,
    hospitalBase.id,
    Number.isFinite(limitRaw) ? limitRaw : 50
  );
  sendSuccess(res, 200, events);
});

// POST /api/v1/hospitals/me/beds/reconcile — idempotent expiry & invariant check
hospitalOpsRouter.post('/me/beds/reconcile', requireCsrf, async (_req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const hospitalBase = await getMyHospitalIdentity(db, principal);
  const report = await reconcileHospitalBedLedger(db, principal, hospitalBase.id);
  sendSuccess(res, 200, report);
});

// GET /api/v1/hospitals/me/capacity-reconciliation — read-only legacy vs ledger comparison & cutover gate
hospitalOpsRouter.get('/me/capacity-reconciliation', async (_req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const hospitalBase = await getMyHospitalIdentity(db, principal);
  const report = await getHospitalCapacityReconciliation(db, principal.tenantId, hospitalBase.id);
  sendSuccess(res, 200, report);
});

// -----------------------------------------------------------------------------
// Workstream C (Hospital view) — Affiliated Clinician Rosters & On-Call Creation
// (NEVER exposes private leave category or notes.)
// -----------------------------------------------------------------------------
hospitalOpsRouter.get('/me/clinician-rosters', async (req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const hospitalBase = await getMyHospitalIdentity(db, principal);
  const limit = Number(req.query['limit'] ?? 50);
  const offset = Number(req.query['offset'] ?? 0);
  const data = await getHospitalClinicianRosters(db, principal.tenantId, hospitalBase.id, {
    limit: Number.isFinite(limit) ? limit : 50,
    offset: Number.isFinite(offset) ? offset : 0,
  });
  sendSuccess(res, 200, data);
});

hospitalOpsRouter.post('/me/on-call', requireCsrf, async (req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const hospitalBase = await getMyHospitalIdentity(db, principal);
  const roster = await createHospitalOnCallRoster(db, principal, hospitalBase.id, req.body);
  sendSuccess(res, 201, { onCallRoster: roster });
});

// -----------------------------------------------------------------------------
// Workstream D — Hospital Equipment Inventory (distinct from ambulance_equipment)
// -----------------------------------------------------------------------------
hospitalOpsRouter.get('/me/equipment', async (req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const hospitalBase = await getMyHospitalIdentity(db, principal);
  const limit = Number(req.query['limit'] ?? 50);
  const offset = Number(req.query['offset'] ?? 0);
  const data = await listHospitalEquipment(db, principal.tenantId, hospitalBase.id, {
    departmentId: typeof req.query['departmentId'] === 'string' ? req.query['departmentId'] : undefined,
    operationalStatus:
      typeof req.query['operationalStatus'] === 'string' ? req.query['operationalStatus'] : undefined,
    maintenanceStatus:
      typeof req.query['maintenanceStatus'] === 'string' ? req.query['maintenanceStatus'] : undefined,
    category: typeof req.query['category'] === 'string' ? req.query['category'] : undefined,
    limit: Number.isFinite(limit) ? limit : 50,
    offset: Number.isFinite(offset) ? offset : 0,
  });
  sendSuccess(res, 200, data);
});

hospitalOpsRouter.get(
  '/me/equipment/:equipmentId',
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const hospitalBase = await getMyHospitalIdentity(db, principal);
    const equipment = await getHospitalEquipmentById(
      db,
      principal.tenantId,
      hospitalBase.id,
      String(req.params['equipmentId'])
    );
    sendSuccess(res, 200, { equipment });
  }
);

hospitalOpsRouter.post('/me/equipment', requireCsrf, async (req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const hospitalBase = await getMyHospitalIdentity(db, principal);
  const equipment = await createHospitalEquipment(db, principal, hospitalBase.id, req.body);
  sendSuccess(res, 201, { equipment });
});

hospitalOpsRouter.patch(
  '/me/equipment/:equipmentId',
  requireCsrf,
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const hospitalBase = await getMyHospitalIdentity(db, principal);
    const equipment = await updateHospitalEquipment(
      db,
      principal,
      hospitalBase.id,
      String(req.params['equipmentId']),
      req.body
    );
    sendSuccess(res, 200, { equipment });
  }
);

// Mounted at /api/v1/admin/hospitals (strictly ADMIN-only, preserves audit trail & domain events)
export const hospitalCapabilityAdminRouter = Router();
hospitalCapabilityAdminRouter.use(requireAuth, requireRoles('ADMIN'));
hospitalCapabilityAdminRouter.param('hospitalId', validateUuidParam('hospitalId'));

hospitalCapabilityAdminRouter.get(
  '/:hospitalId/capacity-reconciliation',
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const hospitalId = String(req.params['hospitalId'] ?? '');
    const check = await db.query<{ tenant_id: string }>(
      `SELECT tenant_id FROM hospitals WHERE id = $1 LIMIT 1`,
      [hospitalId]
    );
    if (!check.rows[0] || check.rows[0].tenant_id !== principal.tenantId) {
      throw new AppError({
        statusCode: 404,
        code: 'NOT_FOUND',
        message: 'Hospital not found.',
      });
    }
    const report = await getHospitalCapacityReconciliation(db, principal.tenantId, hospitalId);
    sendSuccess(res, 200, report);
  }
);

hospitalCapabilityAdminRouter.post(
  '/:hospitalId/beds/reconcile',
  requireCsrf,
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const hospitalId = String(req.params['hospitalId'] ?? '');
    const check = await db.query<{ tenant_id: string }>(
      `SELECT tenant_id FROM hospitals WHERE id = $1 LIMIT 1`,
      [hospitalId]
    );
    if (!check.rows[0] || check.rows[0].tenant_id !== principal.tenantId) {
      throw new AppError({
        statusCode: 404,
        code: 'NOT_FOUND',
        message: 'Hospital not found.',
      });
    }
    const report = await reconcileHospitalBedLedger(db, principal, hospitalId);
    sendSuccess(res, 200, report);
  }
);

hospitalCapabilityAdminRouter.post(
  '/:hospitalId/capabilities/:capabilityCode/verify',
  requireCsrf,
  validateRequest({ body: AdminVerifyCapabilitySchema }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const hospitalId = String(req.params['hospitalId'] ?? '');
    const capabilityCode = String(req.params['capabilityCode'] ?? '');
    const capability = await verifyHospitalCapability(
      db,
      principal,
      hospitalId,
      capabilityCode,
      req.body
    );
    sendSuccess(res, 200, { capability });
  }
);
