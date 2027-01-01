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

  // Narrow CSP strictly for SPA HTML responses served when SERVE_FRONTEND_DIST=true.
  // Allows Three.js MeshoptDecoder WebAssembly compilation via 'wasm-unsafe-eval'
  // without permitting unrestricted 'unsafe-eval' or weakening API JSON responses.
  const spaCspHeader = [
    "default-src 'self'",
    "script-src 'self' blob: 'wasm-unsafe-eval'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    "img-src 'self' data: blob: https:",
    "connect-src 'self' blob: https://fonts.googleapis.com https://tiles.openfreemap.org https://*.tile.openstreetmap.org https://api.open-meteo.com https://api.worldbank.org https://ghoapi.azureedge.net https://router.project-osrm.org",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ');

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
      allowedHeaders: [
        'Content-Type',
        'Authorization',
        'X-Request-Id',
        'X-CSRF-Token',
        'X-Lifeline-Workspace',
        'Idempotency-Key',
        'Last-Event-ID',
      ],
      exposedHeaders: ['Content-Disposition', 'X-Request-Id'],
    })
  );

  // Scope the API rate limiter strictly to the configured API_PREFIX so static
  // SPA assets (HTML, JS, CSS, fonts, images, GLB models) never consume API quota
  // when SERVE_FRONTEND_DIST=true. Health checks remain exempt.
  app.use(
    env.API_PREFIX,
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
      skip: (req) => req.path.startsWith('/health'),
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
            res.setHeader('Content-Security-Policy', spaCspHeader);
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
      res.setHeader('Content-Security-Policy', spaCspHeader);
      res.sendFile(distIndexHtml);
    });
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
