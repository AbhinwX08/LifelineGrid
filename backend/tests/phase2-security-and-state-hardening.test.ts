import { describe, expect, it } from 'vitest';
import { getReadinessStatus } from '../src/modules/health/health.service.js';
import { TERMINAL_STATES } from '../src/modules/missions/mission.state-machine.js';

describe('Phase 2 — Security & State Hardening', () => {
  it('omits internal database.target and rateLimiting.keyPrefix from public readiness payload', async () => {
    const readiness = await getReadinessStatus();

    expect(readiness.database).not.toHaveProperty('target');
    expect(readiness.rateLimiting).not.toHaveProperty('keyPrefix');
    expect(readiness.database.status).toBeDefined();
    expect(readiness.database.engine).toBeDefined();
    expect(readiness.rateLimiting.store).toBeDefined();
    expect(readiness.eventDistribution.mode).toBeDefined();
  });

  it('includes both legacy and canonical terminal mission states in TERMINAL_STATES', () => {
    expect(TERMINAL_STATES.has('CLOSED')).toBe(true);
    expect(TERMINAL_STATES.has('CANCELLED')).toBe(true);
    expect(TERMINAL_STATES.has('MISSION_COMPLETED')).toBe(true);
    expect(TERMINAL_STATES.has('MISSION_CANCELLED')).toBe(true);
    expect(TERMINAL_STATES.size).toBe(4);
  });
});
