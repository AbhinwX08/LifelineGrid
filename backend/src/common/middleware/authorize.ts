import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { Errors } from '../errors/app-error.js';
import type { UserRole, WorkspaceType } from '../types/roles.js';
import {
  CSRF_COOKIE_NAME,
  getWorkspaceCookieNames,
  resolveRequestWorkspace,
} from '../../modules/auth/auth.tokens.js';
import { getPrincipal } from './authenticate.js';

/**
 * Server-side role-based access control middleware.
 */
export function requireRoles(...allowedRoles: UserRole[]) {
  return (_req: Request, res: Response, next: NextFunction): void => {
    const principal = getPrincipal(res);
    if (!principal) {
      next(Errors.unauthorized('Authentication required.'));
      return;
    }

    if (!allowedRoles.includes(principal.role)) {
      next(Errors.forbidden('Insufficient role permissions for this operation.'));
      return;
    }

    next();
  };
}

/**
 * Granular permission enforcement against server-verified DB permissions.
 */
export function requirePermissions(...requiredPermissions: string[]) {
  return (_req: Request, res: Response, next: NextFunction): void => {
    const principal = getPrincipal(res);
    if (!principal) {
      next(Errors.unauthorized('Authentication required.'));
      return;
    }

    const permSet = new Set(principal.permissions ?? []);
    const missing = requiredPermissions.filter((perm) => !permSet.has(perm));
    if (missing.length > 0) {
      next(Errors.forbidden('Missing required permission for this operation.'));
      return;
    }

    next();
  };
}

/**
 * Enforces that the user holds a verified membership for the requested workspace type.
 */
export function requireWorkspace(workspaceType: WorkspaceType) {
  return (_req: Request, res: Response, next: NextFunction): void => {
    const principal = getPrincipal(res);
    if (!principal) {
      next(Errors.unauthorized('Authentication required.'));
      return;
    }

    const allowed = principal.memberships.some((m) => m.workspaceType === workspaceType);
    if (!allowed) {
      next(Errors.forbidden(`Access denied for ${workspaceType} workspace.`));
      return;
    }

    next();
  };
}

/**
 * Double-submit CSRF protection for state-changing cookie-authenticated requests.
 * Requests authenticated via explicit Authorization: Bearer headers are exempt.
 */
export function requireCsrf(req: Request, res: Response, next: NextFunction): void {
  const safeMethods = new Set(['GET', 'HEAD', 'OPTIONS']);
  if (safeMethods.has(req.method.toUpperCase())) {
    next();
    return;
  }

  if (res.locals['authSource'] === 'bearer') {
    next();
    return;
  }

  const scopedWs =
    (res.locals['cookieWorkspace'] as WorkspaceType | null | undefined) ??
    resolveRequestWorkspace(req);
  const scopedCsrf = scopedWs ? req.cookies?.[getWorkspaceCookieNames(scopedWs).csrf] : undefined;
  const cookieToken =
    typeof scopedCsrf === 'string' && scopedCsrf.length > 0
      ? scopedCsrf
      : req.cookies?.[CSRF_COOKIE_NAME];
  const headerToken = req.header('x-csrf-token');

  if (
    typeof cookieToken !== 'string' ||
    typeof headerToken !== 'string' ||
    cookieToken.length < 16 ||
    cookieToken.length !== headerToken.length
  ) {
    next(Errors.forbidden('Missing or invalid CSRF token.'));
    return;
  }

  const valid = crypto.timingSafeEqual(Buffer.from(cookieToken), Buffer.from(headerToken));
  if (!valid) {
    next(Errors.forbidden('Missing or invalid CSRF token.'));
    return;
  }

  next();
}
