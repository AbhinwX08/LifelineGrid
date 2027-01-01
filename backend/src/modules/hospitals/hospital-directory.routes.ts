import { Router } from 'express';
import { AppError } from '../../common/errors/app-error.js';
import { sendSuccess } from '../../common/http/api-response.js';
import { resolveOptionalPrincipal } from '../../common/middleware/authenticate.js';
import { getDatabaseClient, type DatabaseClient } from '../../config/database.js';
import { env } from '../../config/env.js';
import {
  getHospitalDirectoryByFacilityCode,
  listHospitalDirectory,
} from './hospital-directory.service.js';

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

export const hospitalDirectoryRouter = Router();

/**
 * GET /api/v1/hospitals/directory
 * Dynamic DB-backed multi-hospital directory feed (mirrors /api/v1/fleet/relay/vehicles).
 * - Non-production: returns non-PII synthetic operational catalog + @demo.lifeline.test emails.
 * - Production: requires authenticated session and strictly scopes to principal.tenantId.
 */
hospitalDirectoryRouter.get('/', async (req, res) => {
  const db = await requireDb();
  const principal = await resolveOptionalPrincipal(req);
  const hospitals = await listHospitalDirectory(db, {
    tenantId: principal?.tenantId ?? null,
    currentOrganizationId: principal?.organizationId ?? null,
    currentRole: principal?.role ?? null,
  });

  sendSuccess(res, 200, {
    capturedAt: new Date().toISOString(),
    demoModeEnabled: env.NODE_ENV !== 'production',
    totalCount: hospitals.length,
    hospitals,
    dataProvenance: 'BACKEND_DATABASE_NON_PII_OPERATIONAL',
  });
});

/**
 * GET /api/v1/hospitals/directory/:facilityCode
 * Single-facility metadata for /hospital/signup/:facilityCode sign-in prefill.
 */
hospitalDirectoryRouter.get('/:facilityCode', async (req, res) => {
  const db = await requireDb();
  const principal = await resolveOptionalPrincipal(req);
  const facilityCode = String(req.params['facilityCode'] ?? '');
  const hospital = await getHospitalDirectoryByFacilityCode(db, facilityCode, {
    tenantId: principal?.tenantId ?? null,
    currentOrganizationId: principal?.organizationId ?? null,
    currentRole: principal?.role ?? null,
  });

  sendSuccess(res, 200, {
    capturedAt: new Date().toISOString(),
    demoModeEnabled: env.NODE_ENV !== 'production',
    hospital,
  });
});
