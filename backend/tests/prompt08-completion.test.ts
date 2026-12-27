import fs from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';
import { resolveMigrationsDir } from '../src/db/migrations.js';
import { PLATFORM_MODULES } from '../src/modules/index.js';
import {
  createEmailWebhookProvider,
  disabledExternalNotificationProvider,
} from '../src/modules/notifications/notification-provider.js';

describe('Prompt 8 Completion Tests: SEC-06 email adapter, LG-009 down files, LG-010 module registry', () => {
  it('SEC-06: validates email webhook config truthfully and never claims DELIVERED on HTTP 2xx', async () => {
    // Unconfigured fallback returns UNAVAILABLE
    const unconf = await disabledExternalNotificationProvider.send({
      recipientRef: 'email-ref:abc123',
      channel: 'EMAIL',
      title: 'Test',
      body: 'Synthetic body',
      idempotencyKey: 'idem-unconf',
    });
    expect(unconf.status).toBe('UNAVAILABLE');
    expect(unconf.providerName).toBe('NONE_CONFIGURED');

    // Env validation rejects bad URL and non-HTTPS in production
    expect(() =>
      loadEnv({
        NODE_ENV: 'production',
        DATABASE_ENGINE: 'postgres',
        DATABASE_URL: 'postgresql://u:p@db.internal:5432/lg',
        AUTH_JWT_SECRET: 'x'.repeat(40),
        CORS_ORIGINS: 'https://app.example.org',
        NOTIFICATION_PROVIDER_MODE: 'email_webhook',
        NOTIFICATION_WEBHOOK_URL: 'http://insecure.example.org/send',
      })
    ).toThrow(/https:\/\//i);

    expect(() =>
      loadEnv({
        NODE_ENV: 'development',
        NOTIFICATION_PROVIDER_MODE: 'email_webhook',
        NOTIFICATION_WEBHOOK_URL: 'not-a-url',
      })
    ).toThrow(/NOTIFICATION_WEBHOOK_URL/);

    // Mock HTTP 202 with messageId -> SENT_TO_PROVIDER (NOT DELIVERED)
    const sentFetch = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      expect((init?.headers as Record<string, string>)['Authorization']).toBe('Bearer secret-key-test');
      return new Response(JSON.stringify({ messageId: 'msg-synthetic-1' }), {
        status: 202,
        headers: { 'content-type': 'application/json' },
      });
    });
    const okProvider = createEmailWebhookProvider({
      webhookUrl: 'https://mailer.example.test/send',
      apiKey: 'secret-key-test',
      timeoutMs: 2000,
      fetchImpl: sentFetch as typeof fetch,
    });
    const sentRes = await okProvider.send({
      recipientRef: 'email-ref:def456',
      channel: 'EMAIL',
      title: 'Reset',
      body: 'No raw token',
      idempotencyKey: 'idem-ok-1',
    });
    expect(sentRes).toEqual({
      status: 'SENT_TO_PROVIDER',
      providerName: 'EMAIL_WEBHOOK',
      providerMessageRef: 'msg-synthetic-1',
    });

    // Non-EMAIL channel returns UNAVAILABLE
    const smsRes = await okProvider.send({
      recipientRef: 'phone-ref:1',
      channel: 'SMS',
      title: 'Test',
      body: 'Test',
      idempotencyKey: 'idem-sms-1',
    });
    expect(smsRes.status).toBe('UNAVAILABLE');

    // HTTP 500 -> FAILED (never exposes key/token)
    const failProvider = createEmailWebhookProvider({
      webhookUrl: 'https://mailer.example.test/send',
      apiKey: 'secret-key-test',
      fetchImpl: (async () => new Response('Internal error', { status: 500 })) as typeof fetch,
    });
    const failRes = await failProvider.send({
      recipientRef: 'email-ref:ghi',
      channel: 'EMAIL',
      title: 'Reset',
      body: 'No raw token',
      idempotencyKey: 'idem-fail-1',
    });
    expect(failRes.status).toBe('FAILED');
    expect(failRes.error).not.toContain('secret-key-test');

    // Timeout -> FAILED
    const timeoutProvider = createEmailWebhookProvider({
      webhookUrl: 'https://mailer.example.test/send',
      timeoutMs: 500,
      fetchImpl: (async () => {
        const err = new Error('aborted');
        err.name = 'AbortError';
        throw err;
      }) as typeof fetch,
    });
    const timeoutRes = await timeoutProvider.send({
      recipientRef: 'email-ref:tmo',
      channel: 'EMAIL',
      title: 'Reset',
      body: 'Test',
      idempotencyKey: 'idem-tmo-1',
    });
    expect(timeoutRes.status).toBe('FAILED');
    expect(timeoutRes.error).toContain('timed out');
  });

  it('LG-010: registers command-centre and coordination in /api/v1/modules without duplicates', async () => {
    const app = createApp();
    const res = await request(app).get('/api/v1/modules');
    expect(res.status).toBe(200);

    const modules = res.body.data.modules as Array<{
      key: string;
      basePath: string;
      status: string;
    }>;

    const keys = modules.map((m) => m.key);
    const paths = modules.map((m) => m.basePath);
    expect(new Set(keys).size).toBe(keys.length);
    expect(new Set(paths).size).toBe(paths.length);
    expect(PLATFORM_MODULES.length).toBe(modules.length);

    expect(modules.find((m) => m.key === 'command-centre')).toMatchObject({
      basePath: '/command-centre',
      status: 'implemented',
    });
    expect(modules.find((m) => m.key === 'coordination')).toMatchObject({
      basePath: '/coordination',
      status: 'implemented',
    });

    // Unimplemented modules stay honestly flagged as planned; routing & tracking are now implemented
    expect(modules.find((m) => m.key === 'analytics')?.status).toBe('planned');
    expect(modules.find((m) => m.key === 'tracking')?.status).toBe('implemented');
    expect(modules.find((m) => m.key === 'routing')?.status).toBe('implemented');
  });

  it('LG-009: provides safe guarded down-migration SQL files for 0000 and 0005 (full up/down parity)', () => {
    const migDir = resolveMigrationsDir();
    const downDir = path.join(migDir, 'down');

    const upNums = fs
      .readdirSync(migDir)
      .filter((f) => /^\d{4}_.+\.sql$/.test(f))
      .map((f) => f.slice(0, 4))
      .sort();
    const downNums = fs
      .readdirSync(downDir)
      .filter((f) => /^\d{4}_down\.sql$/.test(f))
      .map((f) => f.slice(0, 4))
      .sort();

    expect(downNums).toEqual(upNums);

    const down0000 = fs.readFileSync(path.join(downDir, '0000_down.sql'), 'utf8');
    const down0005 = fs.readFileSync(path.join(downDir, '0005_down.sql'), 'utf8');
    expect(down0000).not.toMatch(/^\s*DROP\s+TABLE/im);
    expect(down0000).not.toMatch(/^\s*DROP\s+EXTENSION/im);
    expect(down0005).toContain('DROP INDEX IF EXISTS idx_route_legs_gist');
    expect(down0005).toContain('DROP COLUMN IF EXISTS geom_point');
    expect(down0005).not.toMatch(/DROP\s+TABLE/i);
  });
});
