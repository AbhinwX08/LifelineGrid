import { Router } from 'express';
import { z } from 'zod';
import { getDatabaseClient } from '../../config/database.js';
import { Errors } from '../../common/errors/app-error.js';
import { sendSuccess } from '../../common/http/api-response.js';
import { getPrincipal, requireAuth } from '../../common/middleware/authenticate.js';
import { requireCsrf, requirePermissions, requireRoles } from '../../common/middleware/authorize.js';
import { validateRequest } from '../../common/middleware/validate.js';
import {
  createOperationalIncident,
  decideOrganizationVerification,
  exportRedactedAuditCsv,
  getAdminAlerts,
  getAdminMissionCaseTimeline,
  getAdminOverview,
  getOperationalAnalytics,
  getServiceHealthReport,
  listAdminOrganizations,
  listOperationalIncidents,
  listOrganizationVerifications,
  listTrustnetEvidenceOversight,
  ORG_VERIFICATION_STATUSES,
  searchAuditEvents,
  updateOperationalIncident,
} from './admin-governance.service.js';

async function requireDb() {
  const db = await getDatabaseClient();
  if (!db) throw Errors.internal('Database is not initialized.');
  return db;
}

export const adminGovernanceRouter = Router();
adminGovernanceRouter.use(requireAuth, requireRoles('ADMIN'));

adminGovernanceRouter.get('/overview', requirePermissions('admin.overview.read'), async (_req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  sendSuccess(res, 200, await getAdminOverview(db, principal.tenantId));
});

adminGovernanceRouter.get('/alerts', requirePermissions('admin.overview.read'), async (_req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  sendSuccess(res, 200, { alerts: await getAdminAlerts(db, principal.tenantId) });
});

adminGovernanceRouter.get('/organizations', requirePermissions('admin.verifications.manage'), async (_req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  sendSuccess(res, 200, { organizations: await listAdminOrganizations(db, principal.tenantId) });
});

adminGovernanceRouter.get('/verifications', requirePermissions('admin.verifications.manage'), async (_req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  sendSuccess(res, 200, { verifications: await listOrganizationVerifications(db, principal.tenantId) });
});

adminGovernanceRouter.post(
  '/verifications/:organizationId/decision',
  requireCsrf,
  requirePermissions('admin.verifications.manage'),
  validateRequest({
    body: z.object({
      decision: z.enum(ORG_VERIFICATION_STATUSES),
      reason: z.string().trim().min(3).max(400),
      evidenceReferences: z.array(z.string().trim().min(1).max(160)).max(10).optional(),
      expiresAt: z.string().datetime().optional(),
    }),
  }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const out = await decideOrganizationVerification(
      db,
      principal,
      String(req.params['organizationId']),
      req.body
    );
    sendSuccess(res, 200, out);
  }
);

adminGovernanceRouter.get('/trustnet/evidence', requirePermissions('admin.trustnet.review'), async (_req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  sendSuccess(res, 200, { evidence: await listTrustnetEvidenceOversight(db, principal.tenantId) });
});

adminGovernanceRouter.get(
  '/audit',
  requirePermissions('admin.audit.read'),
  validateRequest({
    query: z.object({
      entityId: z.string().trim().min(1).max(160).optional(),
      action: z.string().trim().min(1).max(120).optional(),
      limit: z.coerce.number().int().min(1).max(200).optional(),
    }),
  }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const rows = await searchAuditEvents(db, principal.tenantId, {
      entityId: typeof req.query['entityId'] === 'string' ? req.query['entityId'] : undefined,
      action: typeof req.query['action'] === 'string' ? req.query['action'] : undefined,
      limit: req.query['limit'] !== undefined ? Number(req.query['limit']) : undefined,
    });
    sendSuccess(res, 200, { events: rows });
  }
);

adminGovernanceRouter.get('/audit/export', requirePermissions('admin.audit.export'), async (req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const csv = await exportRedactedAuditCsv(db, principal, {
    entityId: typeof req.query['entityId'] === 'string' ? req.query['entityId'] : undefined,
    action: typeof req.query['action'] === 'string' ? req.query['action'] : undefined,
  });
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="lifeline-audit-redacted.csv"');
  res.status(200).send(csv);
});

adminGovernanceRouter.get(
  '/missions/:missionRef/case-timeline',
  requirePermissions('admin.audit.read'),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const out = await getAdminMissionCaseTimeline(
      db,
      principal.tenantId,
      String(req.params['missionRef'] ?? '')
    );
    sendSuccess(res, 200, out);
  }
);

adminGovernanceRouter.get('/analytics/overview', requirePermissions('admin.analytics.read'), async (_req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  sendSuccess(res, 200, await getOperationalAnalytics(db, principal.tenantId));
});

adminGovernanceRouter.get('/services/health', requirePermissions('admin.services.read'), async (_req, res) => {
  const db = await requireDb();
  sendSuccess(res, 200, await getServiceHealthReport(db));
});

adminGovernanceRouter.get('/incidents', requirePermissions('admin.incidents.manage'), async (_req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  sendSuccess(res, 200, { incidents: await listOperationalIncidents(db, principal.tenantId) });
});

adminGovernanceRouter.post(
  '/incidents',
  requireCsrf,
  requirePermissions('admin.incidents.manage'),
  validateRequest({
    body: z.object({
      severity: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']),
      sourceComponent: z.string().trim().min(2).max(80),
      summary: z.string().trim().min(3).max(400),
      relatedEntityType: z.string().trim().max(80).optional(),
      relatedEntityId: z.string().trim().max(120).optional(),
    }),
  }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const incident = await createOperationalIncident(db, principal, req.body);
    sendSuccess(res, 201, { incident });
  }
);

adminGovernanceRouter.post(
  '/incidents/:incidentId/status',
  requireCsrf,
  requirePermissions('admin.incidents.manage'),
  validateRequest({
    body: z.object({
      status: z.enum(['ACKNOWLEDGED', 'IN_PROGRESS', 'RESOLVED']),
      note: z.string().trim().max(400).optional(),
    }),
  }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const incident = await updateOperationalIncident(
      db,
      principal,
      String(req.params['incidentId']),
      req.body
    );
    sendSuccess(res, 200, { incident });
  }
);
