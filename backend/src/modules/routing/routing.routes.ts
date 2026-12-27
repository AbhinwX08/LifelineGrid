import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../../common/errors/app-error.js';
import { sendSuccess } from '../../common/http/api-response.js';
import { requireAuth } from '../../common/middleware/authenticate.js';
import { requireRoles } from '../../common/middleware/authorize.js';
import { env } from '../../config/env.js';
import { createOsrmRoutingProvider, getRoutingProvider } from '../allocation/routing-provider.js';

const CalculateRouteSchema = z.object({
  originLat: z.number().min(-90).max(90),
  originLng: z.number().min(-180).max(180),
  destLat: z.number().min(-90).max(90),
  destLng: z.number().min(-180).max(180),
  alternatives: z.boolean().optional().default(true),
  /** Explicitly opt into public OSRM demo endpoint for controlled demos if no self-hosted URL is configured. */
  usePublicOsrmDemo: z.boolean().optional().default(false),
});

export const routingRouter = Router();
routingRouter.use(requireAuth, requireRoles('DISPATCHER', 'AMBULANCE_CREW', 'HOSPITAL', 'ADMIN'));

// GET /api/v1/routing/status
routingRouter.get('/status', (_req, res) => {
  const active = getRoutingProvider();
  sendSuccess(res, 200, {
    mode: env.ROUTING_PROVIDER_MODE,
    activeProvider: active.name,
    isVerifiedExternal: active.isVerifiedExternal,
    selfHostedConfigured: Boolean(env.ROUTING_BASE_URL),
    note: active.isVerifiedExternal
      ? 'Road-network routing active via OSRM.'
      : 'No OSRM endpoint configured; using deterministic Haversine straight-line fallback unless controlled demo is requested.',
  });
});

// POST /api/v1/routing/calculate
routingRouter.post('/calculate', async (req, res) => {
  const parsed = CalculateRouteSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new AppError({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'Invalid routing coordinates.',
      details: parsed.error.issues,
    });
  }

  const provider =
    !env.ROUTING_BASE_URL && parsed.data.usePublicOsrmDemo
      ? createOsrmRoutingProvider('https://router.project-osrm.org')
      : getRoutingProvider();

  const route = await provider.calculate(parsed.data);
  sendSuccess(res, 200, {
    route,
    disclaimer:
      'Route geometry may use OpenStreetMap/OSRM road data; ambulance movement and mission ETA remain simulated.',
  });
});
