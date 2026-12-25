import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { createApp } from '../src/app.js';
import { errorHandler } from '../src/common/middleware/error-handler.js';
import { requireRoles } from '../src/common/middleware/authorize.js';
import { validateRequest } from '../src/common/middleware/validate.js';
import { hashPassword, verifyPassword } from '../src/common/security/password.js';

describe('Security, validation, and RBAC foundations', () => {
  const app = createApp();

  it('returns structured 404 envelope for unknown routes', async () => {
    const res = await request(app).get('/api/v1/does-not-exist');

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('fails closed with 401 on protected planned modules without auth', async () => {
    const res = await request(app)
      .get('/api/v1/patients')
      .set('x-role', 'ADMIN'); // Must never be trusted

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('validates login request body on /api/v1/auth/login', async () => {
    const res = await request(app).post('/api/v1/auth/login').send({});

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('enforces server-side RBAC role checks', async () => {
    const testApp = express();
    testApp.use(express.json());
    testApp.use((_req, res, next) => {
      res.locals['principal'] = {
        userId: 'demo-user-1',
        email: 'demo@demo.lifeline.test',
        displayName: 'Demo',
        tenantId: 'demo-tenant',
        sessionId: 'sess-1',
        role: 'PATIENT',
        roles: ['PATIENT'],
        permissions: ['missions.read.own'],
        workspaceType: 'PATIENT',
        cityCodes: ['demo-metro'],
        jurisdictionCodes: ['demo-metro'],
        memberships: [],
      };
      next();
    });
    testApp.get('/admin-only', requireRoles('ADMIN'), (_req, res) => {
      res.json({ ok: true });
    });
    testApp.get('/patient-ok', requireRoles('PATIENT', 'ADMIN'), (_req, res) => {
      res.json({ ok: true });
    });
    testApp.use(errorHandler);

    const denied = await request(testApp).get('/admin-only');
    expect(denied.status).toBe(403);
    expect(denied.body.error.code).toBe('FORBIDDEN');

    const allowed = await request(testApp).get('/patient-ok');
    expect(allowed.status).toBe(200);
    expect(allowed.body.ok).toBe(true);
  });

  it('rejects invalid request bodies using Zod validation middleware', async () => {
    const testApp = express();
    testApp.use(express.json());
    testApp.post(
      '/test-validate',
      validateRequest({
        body: z.object({
          severity: z.enum(['LOW', 'MODERATE', 'HIGH', 'CRITICAL']),
        }),
      }),
      (req, res) => res.json(req.body)
    );
    testApp.use(errorHandler);

    const bad = await request(testApp).post('/test-validate').send({ severity: 'INVALID' });
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('VALIDATION_ERROR');
    expect(bad.body.error.details[0].field).toBe('severity');
  });

  it('hashes and verifies passwords with scrypt securely', async () => {
    const hash = await hashPassword('StrongDemoPass!2026');
    expect(hash.startsWith('scrypt$')).toBe(true);
    expect(await verifyPassword('StrongDemoPass!2026', hash)).toBe(true);
    expect(await verifyPassword('WrongPassword!2026', hash)).toBe(false);
  });
});
