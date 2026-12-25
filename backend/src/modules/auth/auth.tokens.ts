import crypto from 'node:crypto';
import type { Response } from 'express';
import { SignJWT, jwtVerify, type JWTPayload } from 'jose';
import { env } from '../../config/env.js';
import type { UserRole, WorkspaceType } from '../../common/types/roles.js';

export const ACCESS_COOKIE_NAME = 'lg_access';
export const REFRESH_COOKIE_NAME = 'lg_refresh';
export const CSRF_COOKIE_NAME = 'lg_csrf';

// Ephemeral fallback ONLY for development/test when AUTH_JWT_SECRET is unset.
// In production, AUTH_JWT_SECRET must be set explicitly via environment variables.
const devEphemeralSecret = crypto.randomBytes(48).toString('hex');

function getJwtSecretKey(): Uint8Array {
  if (env.NODE_ENV === 'production' && !env.AUTH_JWT_SECRET) {
    throw new Error('AUTH_JWT_SECRET must be configured in production.');
  }
  const secret = env.AUTH_JWT_SECRET || devEphemeralSecret;
  return new TextEncoder().encode(secret);
}

export interface AccessTokenClaims extends JWTPayload {
  sub: string;
  sid: string;
  tid: string;
  role: UserRole;
  ws: WorkspaceType;
  org?: string;
}

export function hashOpaqueToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken, 'utf8').digest('hex');
}

export function generateOpaqueToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('base64url');
}

export async function signAccessToken(claims: {
  userId: string;
  sessionId: string;
  tenantId: string;
  role: UserRole;
  workspaceType: WorkspaceType;
  organizationId?: string;
}): Promise<string> {
  const payload: Record<string, unknown> = {
    sid: claims.sessionId,
    tid: claims.tenantId,
    role: claims.role,
    ws: claims.workspaceType,
    ...(claims.organizationId ? { org: claims.organizationId } : {}),
  };

  return new SignJWT(payload)
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setIssuer(env.AUTH_JWT_ISSUER)
    .setSubject(claims.userId)
    .setIssuedAt()
    .setExpirationTime(`${env.AUTH_ACCESS_TOKEN_TTL_SECONDS}s`)
    .sign(getJwtSecretKey());
}

export async function verifyAccessToken(token: string): Promise<AccessTokenClaims> {
  const { payload } = await jwtVerify(token, getJwtSecretKey(), {
    issuer: env.AUTH_JWT_ISSUER,
    algorithms: ['HS256'],
  });

  if (
    typeof payload.sub !== 'string' ||
    typeof payload['sid'] !== 'string' ||
    typeof payload['tid'] !== 'string' ||
    typeof payload['role'] !== 'string' ||
    typeof payload['ws'] !== 'string'
  ) {
    throw new Error('Malformed access token claims.');
  }

  return payload as AccessTokenClaims;
}

function isCookieSecure(): boolean {
  if (typeof env.AUTH_COOKIE_SECURE === 'boolean') return env.AUTH_COOKIE_SECURE;
  return env.NODE_ENV === 'production';
}

export function setAuthCookies(
  res: Response,
  tokens: { accessToken: string; refreshToken: string; csrfToken: string }
): void {
  const secure = isCookieSecure();

  res.cookie(ACCESS_COOKIE_NAME, tokens.accessToken, {
    httpOnly: true,
    secure,
    sameSite: 'lax',
    maxAge: env.AUTH_ACCESS_TOKEN_TTL_SECONDS * 1000,
    path: '/',
  });

  res.cookie(REFRESH_COOKIE_NAME, tokens.refreshToken, {
    httpOnly: true,
    secure,
    sameSite: 'lax',
    maxAge: env.AUTH_REFRESH_TOKEN_TTL_SECONDS * 1000,
    path: '/api/v1/auth',
  });

  // Readable double-submit CSRF cookie (sent back in X-CSRF-Token header on mutations)
  res.cookie(CSRF_COOKIE_NAME, tokens.csrfToken, {
    httpOnly: false,
    secure,
    sameSite: 'lax',
    maxAge: env.AUTH_REFRESH_TOKEN_TTL_SECONDS * 1000,
    path: '/',
  });
}

export function clearAuthCookies(res: Response): void {
  const secure = isCookieSecure();
  res.clearCookie(ACCESS_COOKIE_NAME, { httpOnly: true, secure, sameSite: 'lax', path: '/' });
  res.clearCookie(REFRESH_COOKIE_NAME, {
    httpOnly: true,
    secure,
    sameSite: 'lax',
    path: '/api/v1/auth',
  });
  res.clearCookie(CSRF_COOKIE_NAME, { httpOnly: false, secure, sameSite: 'lax', path: '/' });
}
