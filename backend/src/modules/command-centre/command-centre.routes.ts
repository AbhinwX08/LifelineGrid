import { Router } from 'express';
import { getDatabaseClient } from '../../config/database.js';
import { Errors } from '../../common/errors/app-error.js';
import { sendSuccess } from '../../common/http/api-response.js';
import { getPrincipal, requireAuth } from '../../common/middleware/authenticate.js';
import { requireRoles } from '../../common/middleware/authorize.js';
import { getCommandCentreMapData, getCommandCentreOverview } from './command-centre.service.js';

async function requireDb() {
  const db = await getDatabaseClient();
  if (!db) throw Errors.internal('Database is not initialized.');
  return db;
}

export const commandCentreRouter = Router();
commandCentreRouter.use(requireAuth, requireRoles('DISPATCHER', 'ADMIN'));

commandCentreRouter.get('/overview', async (_req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const overview = await getCommandCentreOverview(db, principal);
  sendSuccess(res, 200, overview);
});

commandCentreRouter.get('/map', async (req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const zoneCode = typeof req.query['zoneCode'] === 'string' ? req.query['zoneCode'] : undefined;
  const mapData = await getCommandCentreMapData(db, principal, { zoneCode });
  sendSuccess(res, 200, mapData);
});
