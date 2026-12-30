import { Router } from 'express';
import { AppError } from '../../common/errors/app-error.js';
import { sendSuccess } from '../../common/http/api-response.js';
import { getPrincipal, requireAuth } from '../../common/middleware/authenticate.js';
import { requireCsrf, requireRoles } from '../../common/middleware/authorize.js';
import { validateUuidParam } from '../../common/middleware/validate.js';
import { getDatabaseClient, type DatabaseClient } from '../../config/database.js';
import {
  createAmbulanceMaintenanceRecord,
  getAmbulanceMaintenanceHistory,
  MaintenanceStatusSchema,
  updateAmbulanceMaintenanceRecord,
} from './ambulance-maintenance.service.js';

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

export const fleetMaintenanceRouter = Router();
fleetMaintenanceRouter.use(requireAuth);
fleetMaintenanceRouter.param('ambulanceId', validateUuidParam('ambulanceId'));
fleetMaintenanceRouter.param('recordId', validateUuidParam('recordId'));

// GET /api/v1/fleet-maintenance/ambulances/:ambulanceId — DISPATCHER / ADMIN read
fleetMaintenanceRouter.get(
  '/ambulances/:ambulanceId',
  requireRoles('DISPATCHER', 'ADMIN'),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const statusParsed = MaintenanceStatusSchema.safeParse(req.query['status']);
    const limit = Number(req.query['limit'] ?? 50);
    const offset = Number(req.query['offset'] ?? 0);
    const data = await getAmbulanceMaintenanceHistory(
      db,
      principal.tenantId,
      String(req.params['ambulanceId']),
      {
        status: statusParsed.success ? statusParsed.data : undefined,
        limit: Number.isFinite(limit) ? limit : 50,
        offset: Number.isFinite(offset) ? offset : 0,
      }
    );
    sendSuccess(res, 200, data);
  }
);

// POST /api/v1/fleet-maintenance/ambulances/:ambulanceId — ADMIN write
fleetMaintenanceRouter.post(
  '/ambulances/:ambulanceId',
  requireRoles('ADMIN'),
  requireCsrf,
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const record = await createAmbulanceMaintenanceRecord(
      db,
      principal,
      String(req.params['ambulanceId']),
      req.body
    );
    sendSuccess(res, 201, { record });
  }
);

// PATCH /api/v1/fleet-maintenance/ambulances/:ambulanceId/records/:recordId — ADMIN write
fleetMaintenanceRouter.patch(
  '/ambulances/:ambulanceId/records/:recordId',
  requireRoles('ADMIN'),
  requireCsrf,
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const record = await updateAmbulanceMaintenanceRecord(
      db,
      principal,
      String(req.params['ambulanceId']),
      String(req.params['recordId']),
      req.body
    );
    sendSuccess(res, 200, { record });
  }
);
