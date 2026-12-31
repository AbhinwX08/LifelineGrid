import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';

describe('Prompt 3.1 — API Security Headers, Correlation IDs & Contract Guards', () => {
  const app = createApp();

  it('sets Cache-Control: no-store and Pragma: no-cache on sensitive API routes', async () => {
    for (const route of [
      '/api/v1/missions',
      '/api/v1/command-centre/overview',
      '/api/v1/chatbots/me',
      '/api/v1/admin/overview',
      '/api/v1/hospitals/me/overview',
      '/api/v1/fleet/me/workspace',
      '/api/v1/clinicians/me/overview',
    ]) {
      const res = await request(app).get(route);
      expect(res.status).toBe(401);
      expect(res.headers['cache-control']).toBe('no-store');
      expect(res.headers['pragma']).toBe('no-cache');
      expect(typeof res.headers['x-request-id']).toBe('string');
      expect(res.body.success).toBe(false);
      expect(res.body.meta?.requestId).toBe(res.headers['x-request-id']);
    }
  });

  it('returns clean JSON 404 with correlation ID for unknown /api/v1 paths', async () => {
    const res = await request(app).get('/api/v1/does-not-exist-endpoint');
    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.error?.code).toBe('NOT_FOUND');
    expect(typeof res.headers['x-request-id']).toBe('string');
  });

  it('rejects malformed JSON bodies cleanly without leaking stack traces', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email": "bad-json');
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error?.code).toBe('INVALID_JSON');
    expect(JSON.stringify(res.body)).not.toMatch(/at\s+\w+\s+\(/);
  });

  it('does not force no-store on public non-sensitive readiness endpoint', async () => {
    const res = await request(app).get('/api/v1/health/live');
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).not.toBe('no-store');
    expect(typeof res.headers['x-request-id']).toBe('string');
  });
});
