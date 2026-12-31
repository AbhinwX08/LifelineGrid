import fs from 'node:fs';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express } from 'express';
import { createRateLimiter } from './common/middleware/rate-limit.js';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { errorHandler } from './common/middleware/error-handler.js';
import { notFoundHandler } from './common/middleware/not-found.js';
import { publicCompressionMiddleware } from './common/middleware/compression.js';
import { requestIdMiddleware } from './common/middleware/request-id.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { v1Router } from './routes/v1.js';

export function createApp(): Express {
  const app = express();

  app.disable('x-powered-by');
  if (env.TRUST_PROXY > 0) {
    app.set('trust proxy', env.TRUST_PROXY);
  }
  app.use(requestIdMiddleware);

  app.use(
    pinoHttp({
      logger,
      genReqId: (_req, res) =>
        typeof res.locals['requestId'] === 'string' ? res.locals['requestId'] : 'unknown',
      autoLogging: env.NODE_ENV !== 'test',
    })
  );

  app.use(helmet());

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) {
          callback(null, true);
          return;
        }
        if (env.CORS_ORIGINS.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id', 'X-CSRF-Token'],
      exposedHeaders: ['Content-Disposition', 'X-Request-Id'],
    })
  );

  app.use(
    createRateLimiter({
      name: 'api',
      windowMs: env.RATE_LIMIT_WINDOW_MS,
      limit: env.RATE_LIMIT_MAX_REQUESTS,
      message: {
        success: false,
        error: {
          code: 'RATE_LIMITED',
          message: 'Too many requests from this client. Please wait briefly and try again.',
        },
      },
      skip: (req) => req.path.startsWith(`${env.API_PREFIX}/health`),
    })
  );

  app.use(cookieParser());
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: false, limit: '1mb' }));

  // Prevent browser/proxy caching on all non-public API responses (auth, missions, referrals,
  // hospitals, clinicians, chatbots, admin, TRUSTNET, coverage, and error envelopes).
  app.use((req, res, next) => {
    const p = req.path;
    const isApiRoute = p.startsWith(env.API_PREFIX);
    const isPublicNonSensitive =
      p.startsWith(`${env.API_PREFIX}/health`) ||
      p.startsWith(`${env.API_PREFIX}/public-stats`);
    if (isApiRoute && !isPublicNonSensitive) {
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Pragma', 'no-cache');
    }
    next();
  });

  // Safe Brotli/Gzip compression ONLY on public non-sensitive JSON routes (never /auth or SSE).
  app.use(`${env.API_PREFIX}/public-stats`, publicCompressionMiddleware);
  app.use(`${env.API_PREFIX}/health`, publicCompressionMiddleware);

  app.use(env.API_PREFIX, v1Router);

  // Unknown API paths always return clean JSON 404 (never SPA HTML fallback).
  app.use(env.API_PREFIX, notFoundHandler);

  // Optional integrated single-origin frontend serving (SERVE_FRONTEND_DIST=true).
  const candidateDist = env.FRONTEND_DIST_DIR
    ? path.resolve(env.FRONTEND_DIST_DIR)
    : path.resolve(process.cwd(), '..', 'frontend', 'dist');
  const distIndexHtml = path.join(candidateDist, 'index.html');
  if (env.SERVE_FRONTEND_DIST && fs.existsSync(distIndexHtml)) {
    app.use(
      express.static(candidateDist, {
        index: false,
        maxAge: '1h',
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('index.html')) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      })
    );
    app.get('/{*splat}', (req, res, next) => {
      if (req.path.startsWith(env.API_PREFIX)) {
        next();
        return;
      }
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(distIndexHtml);
    });
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
