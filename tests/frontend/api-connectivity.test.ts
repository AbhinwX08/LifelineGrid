import { describe, expect, it } from 'vitest';
import { classifyReadiness } from '../../frontend/src/hooks/useApiConnectivity';
import type { ReadinessData } from '../../frontend/src/types/api';

function makeReadiness(overrides: Partial<ReadinessData>): ReadinessData {
  return {
    status: 'ready',
    service: 'lifeline-grid-api',
    phase: 'test',
    database: {
      status: 'connected',
      postgisAvailable: true,
      message: 'Connected',
    },
    integrations: {
      mapProvider: 'osm_openfreemap',
      routingProvider: 'unconfigured',
      trafficProvider: 'unconfigured',
      telemetryMode: 'simulation',
    },
    disclaimer: 'Prototype',
    ...overrides,
  };
}

describe('useApiConnectivity — classifyReadiness', () => {
  it('reports API Connected when backend and database are ready', () => {
    const out = classifyReadiness(makeReadiness({}));
    expect(out.state).toBe('connected');
    expect(out.label).toBe('API Connected');
  });

  it('reports API Degraded honestly when readiness status is degraded', () => {
    const out = classifyReadiness(
      makeReadiness({
        status: 'degraded',
        database: { status: 'connected', postgisAvailable: false, message: 'No PostGIS' },
      })
    );
    expect(out.state).toBe('degraded');
    expect(out.label).toBe('API Degraded');
  });

  it('reports API Limited when database is not configured', () => {
    const out = classifyReadiness(
      makeReadiness({
        status: 'foundation_only',
        database: { status: 'not_configured', postgisAvailable: false, message: 'None' },
      })
    );
    expect(out.state).toBe('degraded');
    expect(out.label).toBe('API Limited');
  });

  it('reports API Unavailable when database is disconnected or response invalid', () => {
    expect(classifyReadiness(null).state).toBe('unavailable');
    expect(classifyReadiness(null).label).toBe('API Unavailable');
    const disc = classifyReadiness(
      makeReadiness({
        status: 'degraded',
        database: { status: 'disconnected', postgisAvailable: false, message: 'Down' },
      })
    );
    expect(disc.state).toBe('degraded');
    expect(disc.label).toBe('API Degraded');
  });
});
