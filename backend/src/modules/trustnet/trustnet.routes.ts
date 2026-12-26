import { Router } from 'express';
import { z } from 'zod';
import { getDatabaseClient } from '../../config/database.js';
import { Errors } from '../../common/errors/app-error.js';
import { sendSuccess } from '../../common/http/api-response.js';
import { getPrincipal, requireAuth } from '../../common/middleware/authenticate.js';
import { requireCsrf, requireRoles } from '../../common/middleware/authorize.js';
import { validateRequest, validateUuidParam } from '../../common/middleware/validate.js';
import {
  decideTrustnetEvidence,
  getHospitalTrustHistory,
  getResourcePassport,
  getShiftDetail,
  listTrustnetResources,
  oneTapShiftCheckIn,
  reportShiftIssue,
  submitTrustnetEvidence,
  suspendOrReinstateResource,
  sweepExpiredPassports,
} from './trustnet.service.js';

const SubmitEvidenceSchema = z.object({
  resourceId: z.string().uuid(),
  resourceKind: z.enum(['AMBULANCE', 'CREW', 'HOSPITAL', 'FACILITY_DEPARTMENT']),
  organizationId: z.string().uuid(),
  evidenceTypeCode: z.enum([
    'CREW_DUTY',
    'EQUIPMENT_CHECKLIST',
    'VEHICLE_READINESS',
    'VEHICLE_DOCUMENT',
    'HOSPITAL_CAPABILITY',
    'FACILITY_AVAILABILITY',
  ]),
  assertionSummary: z.string().trim().min(5).max(400),
  correctsEvidenceId: z.string().uuid().optional(),
});

const DecisionReasonSchema = z.object({
  reason: z.string().trim().min(3).max(400),
});

const ShiftCheckInSchema = z.object({
  idempotencyKey: z.string().trim().min(3).max(100).optional(),
  validityMinutes: z.number().int().min(15).max(480).optional(),
});

const ReportIssueSchema = z.object({
  issueCategory: z.enum([
    'OXYGEN_READINESS',
    'STRETCHER_ISSUE',
    'EQUIPMENT_ISSUE',
    'VEHICLE_ISSUE',
    'CREW_AVAILABILITY',
    'OTHER',
  ]),
  severity: z.enum(['MINOR', 'MODERATE', 'CRITICAL_SAFETY']),
  explanation: z.string().trim().max(400).optional(),
});

async function requireDb() {
  const db = await getDatabaseClient();
  if (!db) throw Errors.internal('Database is not initialized.');
  return db;
}

export const trustnetRouter = Router();
trustnetRouter.use(requireAuth);
trustnetRouter.param('resourceId', validateUuidParam('resourceId'));
trustnetRouter.param('evidenceId', validateUuidParam('evidenceId'));
trustnetRouter.param('shiftId', validateUuidParam('shiftId'));
trustnetRouter.param('hospitalId', validateUuidParam('hospitalId'));

trustnetRouter.get(
  '/resources',
  requireRoles('DISPATCHER', 'AMBULANCE_CREW', 'HOSPITAL', 'ADMIN', 'CLINICIAN'),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const resources = await listTrustnetResources(db, principal, {
      resourceType: typeof req.query['resourceType'] === 'string' ? req.query['resourceType'] : undefined,
      status: typeof req.query['status'] === 'string' ? req.query['status'] : undefined,
    });
    sendSuccess(res, 200, { resources });
  }
);

trustnetRouter.get(
  '/resources/:resourceId',
  requireRoles('DISPATCHER', 'AMBULANCE_CREW', 'HOSPITAL', 'CLINICIAN', 'ADMIN'),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const data = await getResourcePassport(db, principal, String(req.params['resourceId']));
    sendSuccess(res, 200, data);
  }
);

trustnetRouter.get(
  '/resources/:resourceId/passport',
  requireRoles('DISPATCHER', 'AMBULANCE_CREW', 'HOSPITAL', 'CLINICIAN', 'ADMIN'),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const data = await getResourcePassport(db, principal, String(req.params['resourceId']));
    sendSuccess(res, 200, data);
  }
);

trustnetRouter.get(
  '/resources/:resourceId/evidence',
  requireRoles('DISPATCHER', 'AMBULANCE_CREW', 'HOSPITAL', 'CLINICIAN', 'ADMIN'),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const data = await getResourcePassport(db, principal, String(req.params['resourceId']));
    sendSuccess(res, 200, { evidence: data.evidence });
  }
);

trustnetRouter.get(
  '/resources/:resourceId/history',
  requireRoles('DISPATCHER', 'AMBULANCE_CREW', 'HOSPITAL', 'CLINICIAN', 'ADMIN'),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const resourceId = String(req.params['resourceId']);
    await getResourcePassport(db, principal, resourceId);

    const history = await db.query(
      `SELECT previous_state, new_state, reason, trigger_evidence_id, changed_at
       FROM resource_state_history
       WHERE tenant_id = $1 AND resource_id = $2
       ORDER BY changed_at DESC`,
      [principal.tenantId, resourceId]
    );
    sendSuccess(res, 200, { history: history.rows });
  }
);

trustnetRouter.post(
  '/evidence',
  requireCsrf,
  requireRoles('DISPATCHER', 'AMBULANCE_CREW', 'HOSPITAL', 'CLINICIAN', 'ADMIN'),
  validateRequest({ body: SubmitEvidenceSchema }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const evidence = await submitTrustnetEvidence(db, principal, req.body);
    sendSuccess(res, 201, { evidence });
  }
);

trustnetRouter.post(
  '/evidence/:evidenceId/verify',
  requireCsrf,
  requireRoles('ADMIN', 'DISPATCHER'),
  validateRequest({ body: DecisionReasonSchema }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const result = await decideTrustnetEvidence(
      db,
      principal,
      String(req.params['evidenceId']),
      'APPROVED',
      req.body.reason
    );
    sendSuccess(res, 200, result);
  }
);

trustnetRouter.post(
  '/evidence/:evidenceId/reject',
  requireCsrf,
  requireRoles('ADMIN', 'DISPATCHER'),
  validateRequest({ body: DecisionReasonSchema }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const result = await decideTrustnetEvidence(
      db,
      principal,
      String(req.params['evidenceId']),
      'REJECTED',
      req.body.reason
    );
    sendSuccess(res, 200, result);
  }
);

trustnetRouter.post(
  '/resources/:resourceId/suspend',
  requireCsrf,
  requireRoles('ADMIN'),
  validateRequest({ body: DecisionReasonSchema }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const result = await suspendOrReinstateResource(
      db,
      principal,
      String(req.params['resourceId']),
      'SUSPEND',
      req.body.reason
    );
    sendSuccess(res, 200, result);
  }
);

trustnetRouter.post(
  '/resources/:resourceId/reinstate',
  requireCsrf,
  requireRoles('ADMIN'),
  validateRequest({ body: DecisionReasonSchema }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const result = await suspendOrReinstateResource(
      db,
      principal,
      String(req.params['resourceId']),
      'REINSTATE',
      req.body.reason
    );
    sendSuccess(res, 200, result);
  }
);

trustnetRouter.post(
  '/freshness/sweep',
  requireCsrf,
  requireRoles('ADMIN', 'DISPATCHER'),
  async (_req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const result = await sweepExpiredPassports(db, principal.tenantId);
    sendSuccess(res, 200, result);
  }
);

// Shifts & One-Tap Check-In
trustnetRouter.get('/shifts/my-active', requireRoles('AMBULANCE_CREW', 'ADMIN'), async (_req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const shifts = await db.query(
    `SELECT csr.id AS shift_id, csr.ambulance_id, a.vehicle_code, csr.checkin_status,
            csr.last_checkin_at, csr.next_checkin_due, csr.shift_status,
            tp.verification_status AS passport_status, tp.suspension_reason
     FROM crew_shift_records csr
     JOIN crew_members cm ON cm.crew_id = csr.crew_id
     JOIN ambulances a ON a.id = csr.ambulance_id
     LEFT JOIN trustnet_passports tp
       ON tp.resource_id = a.id AND tp.resource_type = 'AMBULANCE' AND tp.tenant_id = a.tenant_id
     WHERE cm.user_id = $1 AND a.tenant_id = $2 AND csr.shift_status = 'ACTIVE'
     ORDER BY csr.shift_start DESC`,
    [principal.userId, principal.tenantId]
  );
  sendSuccess(res, 200, { shifts: shifts.rows });
});

trustnetRouter.get(
  '/shifts/:shiftId',
  requireRoles('AMBULANCE_CREW', 'DISPATCHER', 'ADMIN'),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const shift = await getShiftDetail(db, principal, String(req.params['shiftId']));
    sendSuccess(res, 200, { shift });
  }
);

trustnetRouter.post(
  '/shifts/:shiftId/check-in',
  requireCsrf,
  requireRoles('AMBULANCE_CREW', 'ADMIN'),
  validateRequest({ body: ShiftCheckInSchema }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const result = await oneTapShiftCheckIn(db, principal, String(req.params['shiftId']), req.body);
    sendSuccess(res, result.deduplicated ? 200 : 201, result);
  }
);

trustnetRouter.post(
  '/shifts/:shiftId/report-issue',
  requireCsrf,
  requireRoles('AMBULANCE_CREW', 'ADMIN'),
  validateRequest({ body: ReportIssueSchema }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const result = await reportShiftIssue(db, principal, String(req.params['shiftId']), req.body);
    sendSuccess(res, 201, result);
  }
);

trustnetRouter.get(
  '/hospitals/:hospitalId/trust-history',
  requireRoles('DISPATCHER', 'HOSPITAL', 'CLINICIAN', 'ADMIN'),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const history = await getHospitalTrustHistory(db, principal, String(req.params['hospitalId']));
    sendSuccess(res, 200, history);
  }
);
