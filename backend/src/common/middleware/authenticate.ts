import type { NextFunction, Request, Response } from 'express';
import { Errors } from '../errors/app-error.js';
import type { AuthenticatedPrincipal } from '../types/roles.js';
import { getDatabaseClient } from '../../config/database.js';
import { ACCESS_COOKIE_NAME, verifyAccessToken } from '../../modules/auth/auth.tokens.js';
import { loadPrincipalForSession } from '../../modules/auth/auth.service.js';

export function getPrincipal(res: Response): AuthenticatedPrincipal | undefined {
  return res.locals['principal'] as AuthenticatedPrincipal | undefined;
}

function extractAccessToken(req: Request): { token: string | null; authSource: 'cookie' | 'bearer' | null } {
  const authHeader = req.header('authorization');
  if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
    const token = authHeader.slice(7).trim();
    return { token: token || null, authSource: 'bearer' };
  }

  const cookieToken = req.cookies?.[ACCESS_COOKIE_NAME];
  if (typeof cookieToken === 'string' && cookieToken.length > 0) {
    return { token: cookieToken, authSource: 'cookie' };
  }

  return { token: null, authSource: null };
}

/**
 * Server-verified authentication middleware.
 * Never trusts client-supplied role headers or query parameters.
 * Validates JWT signature, session revocation/expiry, and live account status against PostgreSQL.
 */
export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  // Support unit-test injected principals ONLY when NODE_ENV === 'test'
  if (process.env['NODE_ENV'] === 'test' && res.locals['principal']) {
    next();
    return;
  }

  const { token, authSource } = extractAccessToken(req);
  if (!token) {
    next(Errors.unauthorized('Authentication required.'));
    return;
  }

  let claims;
  try {
    claims = await verifyAccessToken(token);
  } catch {
    next(Errors.unauthorized('Invalid or expired access token.'));
    return;
  }

  const db = await getDatabaseClient();
  if (!db) {
    next(Errors.internal('Authentication database is not configured.'));
    return;
  }

  try {
    const principal = await loadPrincipalForSession(db, {
      userId: claims.sub,
      sessionId: claims.sid,
      preferredRole: claims.role,
      preferredWorkspace: claims.ws,
      preferredOrgId: claims.org,
    });
    res.locals['principal'] = principal;
    res.locals['authSource'] = authSource;
    next();
  } catch (error) {
    next(error);
  }
}

/**
 * Best-effort optional authentication resolver for dual-mode endpoints such as
 * POST /api/v1/auth/invitations/accept. Returns null when no valid active session exists;
 * never falls back to client-supplied role/tenant headers.
 */
export async function resolveOptionalPrincipal(
  req: Request
): Promise<AuthenticatedPrincipal | null> {
  const { token } = extractAccessToken(req);
  if (!token) return null;

  let claims;
  try {
    claims = await verifyAccessToken(token);
  } catch {
    return null;
  }

  const db = await getDatabaseClient();
  if (!db) return null;

  try {
    return await loadPrincipalForSession(db, {
      userId: claims.sub,
      sessionId: claims.sid,
      preferredRole: claims.role,
      preferredWorkspace: claims.ws,
      preferredOrgId: claims.org,
    });
  } catch {
    return null;
  }
}
