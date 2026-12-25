import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';

describe('Health endpoints', () => {
  const app = createApp();

  it('GET /api/v1/health/live returns 200 with standardized envelope and request id', async () => {
    const res = await request(app).get('/api/v1/health/live');

    expect(res.status).toBe(200);
    expect(res.headers['x-request-id']).toBeTruthy();
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('ok');
    expect(res.body.data.service).toBe('lifeline-grid-api');
    expect(res.body.meta.version).toBe('v1');
    expect(res.body.meta.requestId).toBe(res.headers['x-request-id']);
  });

  it('GET /api/v1/health/ready reports embedded PGlite status honestly when PostGIS is absent', async () => {
    const res = await request(app).get('/api/v1/health/ready');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.database.status).toBe('connected');
    expect(res.body.data.database.engine).toBe('pglite');
    expect(res.body.data.database.postgisAvailable).toBe(false);
    expect(res.body.data.disclaimer).toContain('Not an operational emergency dispatch service');
  });

  it('GET /api/v1/modules lists the platform module registry', async () => {
    const res = await request(app).get('/api/v1/modules');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.data.modules)).toBe(true);
    const keys = res.body.data.modules.map((m: { key: string }) => m.key);
    expect(keys).toContain('health');
    expect(keys).toContain('emergencies');
    expect(keys).toContain('allocation');
    expect(keys).toContain('referrals');
  });
});
