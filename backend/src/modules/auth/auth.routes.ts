import { Router } from 'express';
import { z } from 'zod';
import { getDatabaseClient } from '../../config/database.js';
import { env } from '../../config/env.js';
import { Errors } from '../../common/errors/app-error.js';
import { sendSuccess } from '../../common/http/api-response.js';
import { getPrincipal, requireAuth, resolveOptionalPrincipal } from '../../common/middleware/authenticate.js';
import { createRateLimiter } from '../../common/middleware/rate-limit.js';
import {
  requireCsrf,
  requirePermissions,
  requireRoles,
} from '../../common/middleware/authorize.js';
import { validateRequest, validateUuidParam } from '../../common/middleware/validate.js';
import { USER_ROLES, WORKSPACE_TYPES } from '../../common/types/roles.js';
import {
  acceptUserInvitation,
  changeUserPassword,
  confirmPasswordReset,
  createUserInvitation,
  getWorkspaceOverviewData,
  listPublicDemoAccounts,
  loginDemoAccount,
  loginWithPassword,
  logoutSession,
  requestPasswordReset,
  rotateRefreshSession,
  switchWorkspace,
} from './auth.service.js';
import {
  ACCESS_COOKIE_NAME,
  clearAuthCookies,
  generateOpaqueToken,
  getWorkspaceCookieNames,
  REFRESH_COOKIE_NAME,
  resolveRequestWorkspace,
  setAuthCookies,
  verifyAccessToken,
} from './auth.tokens.js';

const LoginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1),
});

const PasswordChangeSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(10, 'New password must be at least 10 characters long.'),
});

const PasswordResetSchema = z
  .object({
    email: z.string().trim().toLowerCase().email(),
  })
  .strict();

const PasswordResetConfirmSchema = z
  .object({
    token: z.string().trim().min(16).max(256),
    newPassword: z
      .string()
      .min(10, 'New password must be at least 10 characters long.')
      .max(200),
  })
  .strict();

const InvitationAcceptSchema = z
  .object({
    token: z.string().trim().min(16).max(256),
    password: z
      .string()
      .min(10, 'Password must be at least 10 characters long.')
      .max(200),
    displayName: z.string().trim().min(2).max(120),
  })
  .strict();

const tokenActionLimiter = createRateLimiter({
  name: 'auth-token-action',
  windowMs: 15 * 60_000,
  limit: 20,
});

const WorkspaceSelectSchema = z.object({
  workspaceType: z.enum(WORKSPACE_TYPES),
  organizationId: z.string().uuid().optional(),
});

const ProfileUpdateSchema = z.object({
  displayName: z.string().trim().min(2).max(120).optional(),
  phoneReference: z.string().trim().max(40).optional(),
});

const InvitationCreateSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  roleCode: z.enum(USER_ROLES),
  organizationId: z.string().uuid().optional(),
  subRole: z.string().trim().max(60).optional(),
  jurisdictionCodes: z.array(z.string().trim().min(2).max(40)).default([]),
});

async function requireDb() {
  const db = await getDatabaseClient();
  if (!db) {
    throw Errors.internal('Database is not initialized. Configure DATABASE_ENGINE=pglite or DATABASE_URL.');
  }
  return db;
}

// -----------------------------------------------------------------------------
// /api/v1/auth
// -----------------------------------------------------------------------------
export const authRouter = Router();

const DemoLoginSchema = z
  .object({
    workspaceType: z.enum(WORKSPACE_TYPES).optional(),
    email: z.string().trim().toLowerCase().email().optional(),
    expectedAmbulanceId: z.string().trim().min(1).max(64).optional(),
    expectedCrewMemberId: z.string().uuid().optional(),
    expectedFacilityCode: z.string().trim().min(2).max(64).optional(),
  })
  .strict()
  .refine((v) => Boolean(v.workspaceType || v.email), {
    message: 'Provide workspaceType or demo email.',
  });

const demoLoginLimiter = createRateLimiter({
  name: 'auth-demo-login',
  windowMs: 60_000,
  limit: 60,
});

const demoCatalogLimiter = createRateLimiter({
  name: 'auth-demo-catalog',
  windowMs: 60_000,
  limit: 300,
});

// Server-authoritative demo-mode capability check (never exposes passwords or secrets).
authRouter.get('/demo-mode', (_req, res) => {
  const demoModeEnabled =
    env.NODE_ENV !== 'production' || env.ALLOW_DEMO_LOGIN === true;
  sendSuccess(res, 200, {
    demoModeEnabled,
    accountsCatalogAvailable: demoModeEnabled,
    oneClickDemoLoginSupported: demoModeEnabled,
    publicDemoAutoLoginEnabled: demoModeEnabled && env.PUBLIC_DEMO_AUTO_LOGIN,
    passwordAutofillSupported: false,
  });
});

// Live PostgreSQL-backed synthetic demo account directory (strictly gated by demo mode).
// Exposes ONLY synthetic @demo.lifeline.test accounts and the configured DEMO_SEED_PASSWORD
// when demo login is explicitly enabled; never exposes real users, DB creds, JWT secrets, or API keys.
authRouter.get('/demo-accounts', demoCatalogLimiter, async (_req, res) => {
  const db = await requireDb();
  const payload = await listPublicDemoAccounts(db);
  sendSuccess(res, 200, payload);
});

// Non-production, allow-listed one-click demo session initializer (zero passwords exposed).
authRouter.post(
  '/demo-login',
  demoLoginLimiter,
  validateRequest({ body: DemoLoginSchema }),
  async (req, res) => {
    const db = await requireDb();
    const result = await loginDemoAccount(db, {
      workspaceType: req.body.workspaceType,
      email: req.body.email,
      expectedAmbulanceId: req.body.expectedAmbulanceId,
      expectedCrewMemberId: req.body.expectedCrewMemberId,
      expectedFacilityCode: req.body.expectedFacilityCode,
      ipAddress: req.ip,
      userAgent: req.header('user-agent'),
    });

    setAuthCookies(
      res,
      {
        accessToken: result.accessToken,
        refreshToken: result.refreshToken,
        csrfToken: result.csrfToken,
      },
      result.user.activeWorkspace
    );

    sendSuccess(res, 200, {
      redirectTo: result.redirectTo,
      requiresWorkspaceSelection: result.requiresWorkspaceSelection,
      csrfToken: result.csrfToken,
      user: result.user,
    });
  }
);

authRouter.post('/login', validateRequest({ body: LoginSchema }), async (req, res) => {
  const db = await requireDb();
  const result = await loginWithPassword(db, {
    email: req.body.email,
    password: req.body.password,
    ipAddress: req.ip,
    userAgent: req.header('user-agent'),
  });

  setAuthCookies(
    res,
    {
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
      csrfToken: result.csrfToken,
    },
    result.user.activeWorkspace
  );

  sendSuccess(res, 200, {
    redirectTo: result.redirectTo,
    requiresWorkspaceSelection: result.requiresWorkspaceSelection,
    csrfToken: result.csrfToken,
    user: result.user,
  });
});

authRouter.post('/refresh', async (req, res) => {
  const requestedWs = resolveRequestWorkspace(req);
  const scopedRefresh = requestedWs
    ? req.cookies?.[getWorkspaceCookieNames(requestedWs).refresh]
    : undefined;
  const rawRefresh =
    typeof scopedRefresh === 'string' && scopedRefresh.length >= 16
      ? scopedRefresh
      : req.cookies?.[REFRESH_COOKIE_NAME];
  if (typeof rawRefresh !== 'string' || rawRefresh.length < 16) {
    throw Errors.unauthorized('Refresh token cookie missing.');
  }
  const db = await requireDb();
  const rotated = await rotateRefreshSession(db, rawRefresh, {
    ipAddress: req.ip,
    userAgent: req.header('user-agent'),
  });

  setAuthCookies(
    res,
    {
      accessToken: rotated.accessToken,
      refreshToken: rotated.refreshToken,
      csrfToken: rotated.csrfToken,
    },
    rotated.activeWorkspace
  );

  sendSuccess(res, 200, {
    refreshed: true,
    csrfToken: rotated.csrfToken,
    activeWorkspace: rotated.activeWorkspace,
    activeRole: rotated.activeRole,
  });
});

authRouter.post('/logout', requireAuth, requireCsrf, async (req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  await logoutSession(db, principal);

  const requestedWs = resolveRequestWorkspace(req);
  let clearDefault = !requestedWs;
  if (requestedWs) {
    const defaultToken = req.cookies?.[ACCESS_COOKIE_NAME];
    if (typeof defaultToken === 'string' && defaultToken.length > 0) {
      try {
        const claims = await verifyAccessToken(defaultToken);
        clearDefault = claims.sid === principal.sessionId;
      } catch {
        clearDefault = true;
      }
    }
  }
  clearAuthCookies(res, {
    workspaceType: requestedWs ?? principal.workspaceType,
    clearDefault,
  });
  sendSuccess(res, 200, { loggedOut: true });
});

authRouter.post(
  '/password-reset',
  tokenActionLimiter,
  validateRequest({ body: PasswordResetSchema }),
  async (req, res) => {
    const db = await requireDb();
    const result = await requestPasswordReset(db, req.body.email);
    sendSuccess(res, 200, result);
  }
);

authRouter.post(
  '/password-reset/confirm',
  tokenActionLimiter,
  validateRequest({ body: PasswordResetConfirmSchema }),
  async (req, res) => {
    const db = await requireDb();
    const result = await confirmPasswordReset(db, req.body);
    sendSuccess(res, 200, result);
  }
);

authRouter.post(
  '/invitations/accept',
  tokenActionLimiter,
  validateRequest({ body: InvitationAcceptSchema }),
  async (req, res) => {
    const db = await requireDb();
    const currentPrincipal = await resolveOptionalPrincipal(req);
    const result = await acceptUserInvitation(db, {
      token: req.body.token,
      password: req.body.password,
      displayName: req.body.displayName,
      currentPrincipal,
    });
    sendSuccess(res, result.createdNewAccount ? 201 : 200, result);
  }
);

authRouter.post(
  '/password-change',
  requireAuth,
  requireCsrf,
  validateRequest({ body: PasswordChangeSchema }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    await changeUserPassword(db, principal, req.body);
    sendSuccess(res, 200, { changed: true });
  }
);

authRouter.get('/me', requireAuth, (_req, res) => {
  const principal = getPrincipal(res)!;
  sendSuccess(res, 200, {
    id: principal.userId,
    email: principal.email,
    displayName: principal.displayName,
    tenantId: principal.tenantId,
    activeRole: principal.role,
    activeWorkspace: principal.workspaceType,
    activeOrganizationId: principal.organizationId ?? null,
    subRole: principal.subRole ?? null,
    jurisdictionCodes: principal.jurisdictionCodes,
    permissions: principal.permissions,
    memberships: principal.memberships,
  });
});

// -----------------------------------------------------------------------------
// /api/v1/organizations
// -----------------------------------------------------------------------------
export const organizationsRouter = Router();
organizationsRouter.use(requireAuth);
organizationsRouter.param('organizationId', validateUuidParam('organizationId'));

organizationsRouter.get('/my-memberships', (_req, res) => {
  const principal = getPrincipal(res)!;
  sendSuccess(res, 200, { memberships: principal.memberships });
});

organizationsRouter.get('/:organizationId/context', async (req, res) => {
  const principal = getPrincipal(res)!;
  const organizationId = String(req.params['organizationId']);
  const membership = principal.memberships.find((m) => m.organizationId === organizationId);
  if (!membership) {
    throw Errors.forbidden('You do not belong to the requested organization.');
  }

  const db = await requireDb();
  const orgRes = await db.query<{
    id: string;
    org_code: string;
    name: string;
    organization_type: string;
    jurisdiction_code: string;
    status: string;
  }>(
    `SELECT id, org_code, name, organization_type, jurisdiction_code, status
     FROM organizations
     WHERE id = $1 AND tenant_id = $2`,
    [organizationId, principal.tenantId]
  );

  if (!orgRes.rows[0]) {
    throw Errors.notFound('Organization not found.');
  }

  sendSuccess(res, 200, {
    organization: orgRes.rows[0],
    roleCode: membership.roleCode,
    subRole: membership.subRole,
    workspaceType: membership.workspaceType,
  });
});

// -----------------------------------------------------------------------------
// /api/v1/workspaces
// -----------------------------------------------------------------------------
export const workspacesRouter = Router();
workspacesRouter.use(requireAuth);

workspacesRouter.get('/available', (_req, res) => {
  const principal = getPrincipal(res)!;
  sendSuccess(res, 200, { workspaces: principal.memberships });
});

workspacesRouter.get('/current', (_req, res) => {
  const principal = getPrincipal(res)!;
  const current = principal.memberships.find(
    (m) =>
      m.workspaceType === principal.workspaceType &&
      (!principal.organizationId || m.organizationId === principal.organizationId)
  );
  sendSuccess(res, 200, {
    workspaceType: principal.workspaceType,
    role: principal.role,
    subRole: principal.subRole ?? null,
    organizationId: principal.organizationId ?? null,
    membership: current ?? null,
  });
});

workspacesRouter.post(
  '/select',
  requireCsrf,
  validateRequest({ body: WorkspaceSelectSchema }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const switched = await switchWorkspace(db, principal, req.body);

    const requestedWs = resolveRequestWorkspace(req);
    const scopedRefresh = requestedWs
      ? req.cookies?.[getWorkspaceCookieNames(requestedWs).refresh]
      : undefined;
    const refreshToken =
      typeof scopedRefresh === 'string' && scopedRefresh.length > 0
        ? scopedRefresh
        : req.cookies?.[REFRESH_COOKIE_NAME];
    const csrfToken = req.header('x-csrf-token') || generateOpaqueToken(24);
    if (typeof refreshToken === 'string' && refreshToken.length > 0) {
      setAuthCookies(
        res,
        { accessToken: switched.accessToken, refreshToken, csrfToken },
        req.body.workspaceType
      );
    }

    sendSuccess(res, 200, {
      workspace: switched.workspace,
      permissions: switched.permissions,
    });
  }
);

workspacesRouter.get('/:workspaceType/overview', async (req, res) => {
  const raw = String(req.params['workspaceType']).toUpperCase();
  const parsed = z.enum(WORKSPACE_TYPES).safeParse(raw);
  if (!parsed.success) {
    throw Errors.badRequest('Invalid workspace type.');
  }
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const overview = await getWorkspaceOverviewData(db, principal, parsed.data);
  sendSuccess(res, 200, overview);
});

// -----------------------------------------------------------------------------
// /api/v1/users
// -----------------------------------------------------------------------------
export const usersRouter = Router();
usersRouter.use(requireAuth);
usersRouter.param('sessionId', validateUuidParam('sessionId'));

usersRouter.get('/me', async (_req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const userRes = await db.query<{
    id: string;
    email: string;
    display_name: string;
    phone_reference: string | null;
    status: string;
    created_at: string;
  }>(
    `SELECT id, email, display_name, phone_reference, status, created_at
     FROM users WHERE id = $1`,
    [principal.userId]
  );
  sendSuccess(res, 200, { user: userRes.rows[0] ?? null });
});

usersRouter.patch('/me', requireCsrf, validateRequest({ body: ProfileUpdateSchema }), async (req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const updated = await db.query<{ id: string; display_name: string; phone_reference: string | null }>(
    `UPDATE users
     SET display_name = COALESCE($1, display_name),
         phone_reference = COALESCE($2, phone_reference),
         updated_at = CURRENT_TIMESTAMP
     WHERE id = $3
     RETURNING id, display_name, phone_reference`,
    [req.body.displayName ?? null, req.body.phoneReference ?? null, principal.userId]
  );
  sendSuccess(res, 200, { user: updated.rows[0] });
});

usersRouter.get('/me/sessions', async (_req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const sessionsRes = await db.query(
    `SELECT id, active_workspace_type, active_organization_id, device_label,
            created_at, last_seen_at, expires_at, revoked_at
     FROM user_sessions
     WHERE user_id = $1
     ORDER BY created_at DESC
     LIMIT 20`,
    [principal.userId]
  );
  sendSuccess(res, 200, {
    currentSessionId: principal.sessionId,
    sessions: sessionsRes.rows,
  });
});

usersRouter.delete('/me/sessions/:sessionId', requireCsrf, async (req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const sessionId = String(req.params['sessionId']);
  const updated = await db.query(
    `UPDATE user_sessions
     SET revoked_at = CURRENT_TIMESTAMP
     WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL`,
    [sessionId, principal.userId]
  );
  if (!updated.rowCount) {
    throw Errors.notFound('Active session not found.');
  }
  sendSuccess(res, 200, { revoked: true, sessionId });
});

// -----------------------------------------------------------------------------
// /api/v1/admin (RBAC & Invitations implemented in Prompt 03)
// -----------------------------------------------------------------------------
export const adminAuthRouter = Router();
adminAuthRouter.use(requireAuth, requireRoles('ADMIN'));

adminAuthRouter.get('/roles', requirePermissions('audit.read'), async (_req, res) => {
  const db = await requireDb();
  const rolesRes = await db.query(
    `SELECT code, name, description, dashboard_scope FROM roles ORDER BY code ASC`
  );
  sendSuccess(res, 200, { roles: rolesRes.rows });
});

adminAuthRouter.get('/permissions', requirePermissions('audit.read'), async (_req, res) => {
  const db = await requireDb();
  const permsRes = await db.query(
    `SELECT code, domain, description FROM permissions ORDER BY domain ASC, code ASC`
  );
  sendSuccess(res, 200, { permissions: permsRes.rows });
});

adminAuthRouter.post(
  '/users/invitations',
  requireCsrf,
  requirePermissions('users.manage.platform'),
  validateRequest({ body: InvitationCreateSchema }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const result = await createUserInvitation(db, principal, req.body);
    sendSuccess(res, 201, result);
  }
);
