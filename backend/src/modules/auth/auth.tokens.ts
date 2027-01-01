import crypto from 'node:crypto';
import type { Request, Response } from 'express';
import { SignJWT, jwtVerify, type JWTPayload } from 'jose';
import { env } from '../../config/env.js';
import { WORKSPACE_TYPES, type UserRole, type WorkspaceType } from '../../common/types/roles.js';

export const ACCESS_COOKIE_NAME = 'lg_access';
export const REFRESH_COOKIE_NAME = 'lg_refresh';
export const CSRF_COOKIE_NAME = 'lg_csrf';

const WORKSPACE_SET = new Set<string>(WORKSPACE_TYPES);

export function parseRequestedWorkspace(raw: unknown): WorkspaceType | null {
  if (typeof raw !== 'string') return null;
  const normalized = raw.trim().toUpperCase();
  return WORKSPACE_SET.has(normalized) ? (normalized as WorkspaceType) : null;
}

/**
 * Resolves the optional workspace cookie slot requested by the active dashboard tab.
 * Never grants authorization on its own — it only chooses which server-signed
 * HttpOnly cookie jar entry to verify against JWT signature + PostgreSQL session state.
 */
export function resolveRequestWorkspace(req: Request): WorkspaceType | null {
  return (
    parseRequestedWorkspace(req.header('x-lifeline-workspace')) ??
    parseRequestedWorkspace(req.query?.['ws'])
  );
}

export function getWorkspaceCookieNames(workspaceType?: WorkspaceType | null): {
  access: string;
  refresh: string;
  csrf: string;
} {
  if (workspaceType && WORKSPACE_SET.has(workspaceType)) {
    return {
      access: `${ACCESS_COOKIE_NAME}_${workspaceType}`,
      refresh: `${REFRESH_COOKIE_NAME}_${workspaceType}`,
      csrf: `${CSRF_COOKIE_NAME}_${workspaceType}`,
    };
  }
  return {
    access: ACCESS_COOKIE_NAME,
    refresh: REFRESH_COOKIE_NAME,
    csrf: CSRF_COOKIE_NAME,
  };
}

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
  if (env.AUTH_COOKIE_SAMESITE === 'none') return true;
  if (typeof env.AUTH_COOKIE_SECURE === 'boolean') return env.AUTH_COOKIE_SECURE;
  return env.NODE_ENV === 'production';
}

function getCookieSameSite(): 'lax' | 'strict' | 'none' {
  return env.AUTH_COOKIE_SAMESITE;
}

function writeCookieSet(
  res: Response,
  names: { access: string; refresh: string; csrf: string },
  tokens: { accessToken: string; refreshToken: string; csrfToken: string },
  secure: boolean
): void {
  const sameSite = getCookieSameSite();
  res.cookie(names.access, tokens.accessToken, {
    httpOnly: true,
    secure,
    sameSite,
    maxAge: env.AUTH_ACCESS_TOKEN_TTL_SECONDS * 1000,
    path: '/',
  });

  res.cookie(names.refresh, tokens.refreshToken, {
    httpOnly: true,
    secure,
    sameSite,
    maxAge: env.AUTH_REFRESH_TOKEN_TTL_SECONDS * 1000,
    path: '/api/v1/auth',
  });

  // Readable double-submit CSRF cookie (sent back in X-CSRF-Token header on mutations)
  res.cookie(names.csrf, tokens.csrfToken, {
    httpOnly: false,
    secure,
    sameSite,
    maxAge: env.AUTH_REFRESH_TOKEN_TTL_SECONDS * 1000,
    path: '/',
  });
}

function clearCookieSet(
  res: Response,
  names: { access: string; refresh: string; csrf: string },
  secure: boolean
): void {
  const sameSite = getCookieSameSite();
  res.clearCookie(names.access, { httpOnly: true, secure, sameSite, path: '/' });
  res.clearCookie(names.refresh, {
    httpOnly: true,
    secure,
    sameSite,
    path: '/api/v1/auth',
  });
  res.clearCookie(names.csrf, { httpOnly: false, secure, sameSite, path: '/' });
}

export function setAuthCookies(
  res: Response,
  tokens: { accessToken: string; refreshToken: string; csrfToken: string },
  workspaceType?: WorkspaceType | null
): void {
  const secure = isCookieSecure();

  // Always update default cookies for backward compatibility with single-session clients/tests.
  writeCookieSet(res, getWorkspaceCookieNames(null), tokens, secure);

  // Also persist a workspace-scoped HttpOnly cookie set so multiple simultaneously open
  // dashboard tabs in the same browser profile each retain their own valid server session.
  if (workspaceType && WORKSPACE_SET.has(workspaceType)) {
    writeCookieSet(res, getWorkspaceCookieNames(workspaceType), tokens, secure);
  }
}

export function clearAuthCookies(
  res: Response,
  options?: { workspaceType?: WorkspaceType | null; clearDefault?: boolean }
): void {
  const secure = isCookieSecure();
  const clearDefault = options?.clearDefault ?? true;
  if (clearDefault) {
    clearCookieSet(res, getWorkspaceCookieNames(null), secure);
  }
  if (options?.workspaceType && WORKSPACE_SET.has(options.workspaceType)) {
    clearCookieSet(res, getWorkspaceCookieNames(options.workspaceType), secure);
  }
}
