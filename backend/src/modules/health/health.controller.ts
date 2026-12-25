import type { Request, Response } from 'express';
import { sendSuccess } from '../../common/http/api-response.js';
import { getLivenessStatus, getReadinessStatus } from './health.service.js';

export function handleLiveness(_req: Request, res: Response): void {
  sendSuccess(res, 200, getLivenessStatus());
}

export async function handleReadiness(_req: Request, res: Response): Promise<void> {
  const readiness = await getReadinessStatus();
  // Return 503 only when a configured database is actually unreachable.
  const statusCode = readiness.database.status === 'disconnected' ? 503 : 200;
  sendSuccess(res, statusCode, readiness);
}
