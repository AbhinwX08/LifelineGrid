import pino from 'pino';
import { env } from './env.js';

export const LOG_REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["x-csrf-token"]',
  'res.headers["set-cookie"]',
  '*.password',
  '*.passwordHash',
  '*.currentPassword',
  '*.newPassword',
  '*.token',
  '*.tokenHash',
  '*.resetToken',
  '*.inviteToken',
  '*.invitationToken',
  '*.devResetToken',
  '*.devInviteToken',
  '*.refreshToken',
  '*.csrfToken',
  '*.secret',
  '*.apiKey',
  'redisUrl',
  'REDIS_URL',
  '*.redisUrl',
  '*.REDIS_URL',
  'req.body.password',
  'req.body.currentPassword',
  'req.body.newPassword',
  'req.body.token',
  'req.body.resetToken',
  'req.body.inviteToken',
  'req.body.invitationToken',
  'req.query.token',
];

export const logger = pino({
  level: env.LOG_LEVEL,
  base: {
    service: 'lifeline-grid-api',
    env: env.NODE_ENV,
  },
  redact: {
    paths: LOG_REDACT_PATHS,
    censor: '[REDACTED]',
  },
});
