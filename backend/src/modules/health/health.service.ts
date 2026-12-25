import { env } from '../../config/env.js';
import { checkDatabaseHealth, type DatabaseHealth } from '../../config/database.js';

export interface LivenessPayload {
  status: 'ok';
  service: string;
  phase: string;
  environment: string;
  uptimeSeconds: number;
}

export interface ReadinessPayload {
  status: 'ready' | 'degraded' | 'foundation_only';
  service: string;
  phase: string;
  database: DatabaseHealth;
  integrations: {
    mapProvider: string;
    routingProvider: string;
    trafficProvider: string;
    telemetryMode: string;
  };
  disclaimer: string;
}

export function getLivenessStatus(): LivenessPayload {
  return {
    status: 'ok',
    service: 'lifeline-grid-api',
    phase: 'prompt-15-staging-hardened',
    environment: env.NODE_ENV,
    uptimeSeconds: Math.round(process.uptime()),
  };
}

export async function getReadinessStatus(): Promise<ReadinessPayload> {
  const database = await checkDatabaseHealth();

  let status: ReadinessPayload['status'];
  if (database.status === 'connected' && database.postgisAvailable) {
    status = 'ready';
  } else if (database.status === 'not_configured') {
    status = 'foundation_only';
  } else {
    status = 'degraded';
  }

  return {
    status,
    service: 'lifeline-grid-api',
    phase: 'prompt-15-staging-hardened',
    database,
    integrations: {
      mapProvider: env.MAP_PROVIDER_MODE,
      routingProvider: env.ROUTING_PROVIDER_MODE,
      trafficProvider: env.TRAFFIC_PROVIDER_MODE,
      telemetryMode: env.TELEMETRY_MODE,
    },
    disclaimer:
      'Prototype platform under development. Not an operational emergency dispatch service.',
  };
}
