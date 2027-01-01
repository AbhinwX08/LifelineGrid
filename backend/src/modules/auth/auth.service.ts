import type { DatabaseClient } from '../../config/database.js';
import { env } from '../../config/env.js';
import { AppError, Errors } from '../../common/errors/app-error.js';
import { assertCrewAuthorizedForAmbulance } from '../fleet/relay-fleet.service.js';
import { hashPassword, verifyPassword } from '../../common/security/password.js';
import {
  ROLE_TO_WORKSPACE,
  WORKSPACE_ROUTES,
  type AuthenticatedPrincipal,
  type UserRole,
  type WorkspaceMembership,
  type WorkspaceType,
} from '../../common/types/roles.js';
import {
  getAdminOperationsOverview,
  getClinicianReferralWorkspace,
  getCrewActiveAssignments,
  getDispatcherMissionQueue,
  getHospitalIncomingReferrals,
  getPatientMissionOverview,
} from '../../db/repositories/dashboard-read-models.js';
import { captureSnapshotWithCursor } from '../events/domain-outbox.service.js';
import { getExternalNotificationProvider } from '../notifications/notification-provider.js';
import { generateOpaqueToken, hashOpaqueToken, signAccessToken } from './auth.tokens.js';

interface MembershipRow {
  membership_id: string | null;
  organization_id: string | null;
  organization_name: string | null;
  organization_type: string | null;
  role_code: UserRole;
  sub_role: string | null;
  jurisdiction_codes: string[] | null;
}

export async function loadUserMemberships(
  db: DatabaseClient,
  userId: string
): Promise<WorkspaceMembership[]> {
  const res = await db.query<MembershipRow>(
    `SELECT
       om.id AS membership_id,
       ur.organization_id,
       o.name AS organization_name,
       o.organization_type,
       r.code AS role_code,
       om.sub_role,
       ur.jurisdiction_codes
     FROM user_roles ur
     JOIN roles r ON r.id = ur.role_id
     LEFT JOIN organizations o ON o.id = ur.organization_id
     LEFT JOIN organization_memberships om
       ON om.user_id = ur.user_id
      AND om.organization_id = ur.organization_id
      AND om.membership_status = 'ACTIVE'
     WHERE ur.user_id = $1
     ORDER BY r.code ASC, o.name ASC NULLS LAST`,
    [userId]
  );

  return res.rows.map((row) => {
    const workspaceType = ROLE_TO_WORKSPACE[row.role_code];
    return {
      membershipId: row.membership_id,
      organizationId: row.organization_id,
      organizationName: row.organization_name,
      organizationType: row.organization_type,
      roleCode: row.role_code,
      subRole: row.sub_role,
      workspaceType,
      route: WORKSPACE_ROUTES[workspaceType],
      jurisdictionCodes: row.jurisdiction_codes ?? [],
    };
  });
}

async function loadPermissionsForRole(db: DatabaseClient, roleCode: UserRole): Promise<string[]> {
  const res = await db.query<{ code: string }>(
    `SELECT p.code
     FROM role_permissions rp
     JOIN roles r ON r.id = rp.role_id
     JOIN permissions p ON p.id = rp.permission_id
     WHERE r.code = $1
     ORDER BY p.code ASC`,
    [roleCode]
  );
  return res.rows.map((r) => r.code);
}

export async function loadPrincipalForSession(
  db: DatabaseClient,
  params: {
    userId: string;
    sessionId: string;
    preferredRole?: UserRole;
    preferredWorkspace?: WorkspaceType;
    preferredOrgId?: string;
  }
): Promise<AuthenticatedPrincipal> {
  const sessionRes = await db.query<{
    id: string;
    user_id: string;
    expires_at: string;
    revoked_at: string | null;
    active_organization_id: string | null;
    active_workspace_type: WorkspaceType | null;
    email: string;
    display_name: string;
    tenant_id: string;
    user_status: string;
  }>(
    `SELECT s.id, s.user_id, s.expires_at, s.revoked_at,
            s.active_organization_id, s.active_workspace_type,
            u.email, u.display_name, u.tenant_id, u.status AS user_status
     FROM user_sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.id = $1 AND s.user_id = $2`,
    [params.sessionId, params.userId]
  );

  const session = sessionRes.rows[0];
  if (!session) {
    throw Errors.unauthorized('Session not found.');
  }
  if (session.revoked_at !== null) {
    throw Errors.unauthorized('Session has been revoked.');
  }
  if (new Date(session.expires_at).getTime() <= Date.now()) {
    throw Errors.unauthorized('Session has expired.');
  }
  if (session.user_status === 'PENDING_APPROVAL') {
    throw new AppError({
      statusCode: 403,
      code: 'ACCOUNT_PENDING_APPROVAL',
      message: 'Your account is pending organizational approval.',
    });
  }
  if (session.user_status !== 'ACTIVE') {
    throw new AppError({
      statusCode: 403,
      code: 'ACCOUNT_SUSPENDED',
      message: 'This account is suspended or inactive.',
    });
  }

  const memberships = await loadUserMemberships(db, session.user_id);
  if (memberships.length === 0) {
    throw Errors.forbidden('No authorized workspace role is assigned to this account.');
  }

  const targetWorkspace = session.active_workspace_type ?? params.preferredWorkspace;
  const targetOrg = session.active_organization_id ?? params.preferredOrgId;

  const activeMembership =
    memberships.find(
      (m) =>
        m.workspaceType === targetWorkspace &&
        (!targetOrg || m.organizationId === targetOrg)
    ) ??
    memberships.find((m) => m.roleCode === params.preferredRole) ??
    memberships[0]!;

  const permissions = await loadPermissionsForRole(db, activeMembership.roleCode);
  const roles = Array.from(new Set(memberships.map((m) => m.roleCode)));

  return {
    userId: session.user_id,
    email: session.email,
    displayName: session.display_name,
    tenantId: session.tenant_id,
    sessionId: session.id,
    role: activeMembership.roleCode,
    roles,
    permissions,
    organizationId: activeMembership.organizationId ?? undefined,
    subRole: activeMembership.subRole ?? undefined,
    workspaceType: activeMembership.workspaceType,
    cityCodes: activeMembership.jurisdictionCodes,
    jurisdictionCodes: activeMembership.jurisdictionCodes,
    memberships,
  };
}

async function writeAuditEvent(
  db: DatabaseClient,
  event: {
    tenantId: string;
    actorUserId?: string;
    actorRole?: string;
    organizationId?: string;
    action: string;
    entityType: string;
    entityId: string;
    reason?: string;
  }
): Promise<void> {
  await db.query(
    `INSERT INTO audit_events (
       tenant_id, actor_user_id, actor_role, organization_id,
       action, entity_type, entity_id, reason, source, event_timestamp
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'AUTH_API',CURRENT_TIMESTAMP)`,
    [
      event.tenantId,
      event.actorUserId ?? null,
      event.actorRole ?? null,
      event.organizationId ?? null,
      event.action,
      event.entityType,
      event.entityId,
      event.reason ?? null,
    ]
  );
}

export async function loginWithPassword(
  db: DatabaseClient,
  input: { email: string; password: string; ipAddress?: string; userAgent?: string }
) {
  const normalizedEmail = input.email.trim().toLowerCase();

  // Check DB-backed failed login throttling
  const lockWindowSince = new Date(
    Date.now() - env.AUTH_LOGIN_LOCK_WINDOW_MINUTES * 60_000
  ).toISOString();
  const attemptsRes = await db.query<{ cnt: string }>(
    `SELECT COUNT(*)::text AS cnt
     FROM login_attempts
     WHERE email = $1 AND succeeded = FALSE AND attempted_at >= $2`,
    [normalizedEmail, lockWindowSince]
  );
  if (Number(attemptsRes.rows[0]?.cnt ?? 0) >= env.AUTH_MAX_FAILED_LOGINS) {
    throw new AppError({
      statusCode: 429,
      code: 'TOO_MANY_LOGIN_ATTEMPTS',
      message: 'Too many failed login attempts. Please wait before trying again.',
    });
  }

  const userRes = await db.query<{
    id: string;
    tenant_id: string;
    email: string;
    display_name: string;
    password_hash: string;
    status: string;
  }>(
    `SELECT id, tenant_id, email, display_name, password_hash, status
     FROM users
     WHERE lower(email) = $1`,
    [normalizedEmail]
  );

  const user = userRes.rows[0];
  if (!user) {
    await db.query(
      `INSERT INTO login_attempts (email, ip_address, succeeded, failure_reason)
       VALUES ($1, $2, FALSE, 'USER_NOT_FOUND')`,
      [normalizedEmail, input.ipAddress ?? null]
    );
    throw Errors.unauthorized('Invalid email or password.');
  }

  const passwordValid = await verifyPassword(input.password, user.password_hash);
  if (!passwordValid) {
    await db.query(
      `INSERT INTO login_attempts (email, ip_address, succeeded, failure_reason)
       VALUES ($1, $2, FALSE, 'INVALID_PASSWORD')`,
      [normalizedEmail, input.ipAddress ?? null]
    );
    throw Errors.unauthorized('Invalid email or password.');
  }

  if (user.status === 'PENDING_APPROVAL') {
    await db.query(
      `INSERT INTO login_attempts (email, ip_address, succeeded, failure_reason)
       VALUES ($1, $2, FALSE, 'ACCOUNT_PENDING_APPROVAL')`,
      [normalizedEmail, input.ipAddress ?? null]
    );
    throw new AppError({
      statusCode: 403,
      code: 'ACCOUNT_PENDING_APPROVAL',
      message: 'Your account is pending organizational approval.',
    });
  }

  if (user.status !== 'ACTIVE') {
    await db.query(
      `INSERT INTO login_attempts (email, ip_address, succeeded, failure_reason)
       VALUES ($1, $2, FALSE, 'ACCOUNT_SUSPENDED')`,
      [normalizedEmail, input.ipAddress ?? null]
    );
    throw new AppError({
      statusCode: 403,
      code: 'ACCOUNT_SUSPENDED',
      message: 'This account is suspended or inactive.',
    });
  }

  const memberships = await loadUserMemberships(db, user.id);
  if (memberships.length === 0) {
    throw Errors.forbidden('No authorized role is assigned to this account.');
  }

  const defaultMembership = memberships[0]!;
  const refreshToken = generateOpaqueToken(32);
  const refreshTokenHash = hashOpaqueToken(refreshToken);
  const csrfToken = generateOpaqueToken(24);
  const expiresAt = new Date(Date.now() + env.AUTH_REFRESH_TOKEN_TTL_SECONDS * 1000).toISOString();

  const sessionRes = await db.query<{ id: string }>(
    `INSERT INTO user_sessions (
       user_id, refresh_token_hash, session_family_id,
       active_organization_id, active_workspace_type,
       device_label, ip_hint, user_agent_hint, expires_at
     ) VALUES ($1, $2, gen_random_uuid(), $3, $4, $5, $6, $7, $8)
     RETURNING id`,
    [
      user.id,
      refreshTokenHash,
      defaultMembership.organizationId,
      defaultMembership.workspaceType,
      'Web Browser',
      input.ipAddress ?? null,
      input.userAgent?.slice(0, 200) ?? null,
      expiresAt,
    ]
  );
  const sessionId = sessionRes.rows[0]!.id;

  await db.query(
    `INSERT INTO login_attempts (email, ip_address, succeeded) VALUES ($1, $2, TRUE)`,
    [normalizedEmail, input.ipAddress ?? null]
  );

  const accessToken = await signAccessToken({
    userId: user.id,
    sessionId,
    tenantId: user.tenant_id,
    role: defaultMembership.roleCode,
    workspaceType: defaultMembership.workspaceType,
    organizationId: defaultMembership.organizationId ?? undefined,
  });

  const permissions = await loadPermissionsForRole(db, defaultMembership.roleCode);

  await writeAuditEvent(db, {
    tenantId: user.tenant_id,
    actorUserId: user.id,
    actorRole: defaultMembership.roleCode,
    organizationId: defaultMembership.organizationId ?? undefined,
    action: 'AUTH_LOGIN_SUCCESS',
    entityType: 'user_sessions',
    entityId: sessionId,
  });

  const uniqueWorkspaceRoutes = Array.from(new Set(memberships.map((m) => m.workspaceType)));

  return {
    accessToken,
    refreshToken,
    csrfToken,
    requiresWorkspaceSelection: uniqueWorkspaceRoutes.length > 1,
    redirectTo:
      uniqueWorkspaceRoutes.length > 1 ? '/select-workspace' : defaultMembership.route,
    user: {
      id: user.id,
      email: user.email,
      displayName: user.display_name,
      tenantId: user.tenant_id,
      activeRole: defaultMembership.roleCode,
      activeWorkspace: defaultMembership.workspaceType,
      activeOrganizationId: defaultMembership.organizationId,
      subRole: defaultMembership.subRole,
      permissions,
      memberships,
    },
  };
}

/**
 * Environment-gated, passwordless session initializer strictly for synthetic
 * `@demo.lifeline.test` accounts inside `is_demo = TRUE` tenants.
 *
 * Security boundaries:
 * - Hard-disabled whenever `NODE_ENV === 'production'` (fails closed with 403).
 * - Never returns, exposes, logs, or accepts any password.
 * - Never creates sessions for non-demo tenants, non-demo emails, or non-ACTIVE users.
 * - Issues real HttpOnly JWT + opaque DB refresh token + CSRF cookies and writes
 *   an explicit `AUTH_DEMO_LOGIN_SUCCESS` audit event.
 */
export async function loginDemoAccount(
  db: DatabaseClient,
  input: {
    workspaceType?: WorkspaceType;
    email?: string;
    expectedAmbulanceId?: string;
    expectedCrewMemberId?: string;
    expectedFacilityCode?: string;
    ipAddress?: string;
    userAgent?: string;
  }
) {
  if (env.NODE_ENV === 'production' && env.ALLOW_DEMO_LOGIN !== true) {
    throw new AppError({
      statusCode: 403,
      code: 'DEMO_MODE_DISABLED',
      message: 'One-click demo sessions are disabled in production.',
    });
  }

  const normalizedEmail = input.email?.trim().toLowerCase();
  if (normalizedEmail && !normalizedEmail.endsWith('@demo.lifeline.test')) {
    throw Errors.forbidden('Demo login is restricted strictly to synthetic @demo.lifeline.test accounts.');
  }

  const PRIMARY_DEMO_EMAIL_BY_WORKSPACE: Record<WorkspaceType, string> = {
    PATIENT: 'patient.kiran@demo.lifeline.test',
    DISPATCHER: 'dispatch.maya@demo.lifeline.test',
    AMBULANCE: 'crew.c3@demo.lifeline.test',
    HOSPITAL: 'ed.northgate@demo.lifeline.test',
    CLINICIAN: 'clinician.sanjay@demo.lifeline.test',
    ADMIN: 'admin@demo.lifeline.test',
  };

  const targetEmail =
    normalizedEmail ??
    (input.workspaceType ? PRIMARY_DEMO_EMAIL_BY_WORKSPACE[input.workspaceType] : null);

  if (!targetEmail) {
    throw new AppError({
      statusCode: 400,
      code: 'DEMO_TARGET_REQUIRED',
      message: 'Specify a valid workspaceType or demo account email.',
    });
  }

  const userRes = await db.query<{
    id: string;
    tenant_id: string;
    email: string;
    display_name: string;
    status: string;
    is_demo: boolean;
  }>(
    `SELECT u.id, u.tenant_id, u.email, u.display_name, u.status, t.is_demo
     FROM users u
     JOIN tenants t ON t.id = u.tenant_id
     WHERE lower(u.email) = $1
     LIMIT 1`,
    [targetEmail]
  );

  const user = userRes.rows[0];
  if (!user || !user.is_demo) {
    throw Errors.forbidden('Requested account is not an eligible synthetic demo account.');
  }
  if (user.status === 'PENDING_APPROVAL') {
    throw new AppError({
      statusCode: 403,
      code: 'ACCOUNT_PENDING_APPROVAL',
      message: 'This demo account is intentionally pending organizational approval.',
    });
  }
  if (user.status !== 'ACTIVE') {
    throw new AppError({
      statusCode: 403,
      code: 'ACCOUNT_SUSPENDED',
      message: 'This demo account is intentionally suspended or inactive.',
    });
  }

  const memberships = await loadUserMemberships(db, user.id);
  if (memberships.length === 0) {
    throw Errors.forbidden('No authorized role is assigned to this demo account.');
  }

  const matchedMembership = input.workspaceType
    ? memberships.find((m) => m.workspaceType === input.workspaceType)
    : undefined;
  const activeMembership = matchedMembership ?? memberships[0]!;

  // If the caller specified an expected vehicle (e.g. from /relay/signup/:ambulanceId),
  // enforce authoritative server-side binding BEFORE issuing any session cookies.
  let boundVehicleCode: string | null = null;
  if (input.expectedAmbulanceId) {
    if (activeMembership.workspaceType !== 'AMBULANCE') {
      throw new AppError({
        statusCode: 403,
        code: 'VEHICLE_ACCESS_DENIED',
        message: 'Expected ambulance binding applies strictly to AMBULANCE_CREW accounts.',
      });
    }
    const bound = await assertCrewAuthorizedForAmbulance(
      db,
      user.tenant_id,
      user.id,
      input.expectedAmbulanceId,
      input.expectedCrewMemberId
    );
    boundVehicleCode = bound.vehicleCode;
  }

  // Enforce authoritative server-side hospital facility binding when signing in from
  // /hospital/signup/:facilityCode so a user cannot bind another facility's account.
  if (input.expectedFacilityCode) {
    if (activeMembership.workspaceType !== 'HOSPITAL' || !activeMembership.organizationId) {
      throw new AppError({
        statusCode: 403,
        code: 'FACILITY_ACCESS_DENIED',
        message: 'Expected hospital facility binding applies strictly to HOSPITAL accounts.',
      });
    }
    const fRes = await db.query<{ facility_code: string }>(
      `SELECT facility_code
         FROM hospitals
        WHERE tenant_id = $1
          AND organization_id = $2
          AND upper(facility_code) = upper($3)
        LIMIT 1`,
      [user.tenant_id, activeMembership.organizationId, input.expectedFacilityCode.trim()]
    );
    if (!fRes.rows[0]) {
      throw new AppError({
        statusCode: 403,
        code: 'FACILITY_ACCESS_DENIED',
        message: `This account is not authorized for hospital facility ${input.expectedFacilityCode}.`,
      });
    }
  }

  const refreshToken = generateOpaqueToken(32);
  const refreshTokenHash = hashOpaqueToken(refreshToken);
  const csrfToken = generateOpaqueToken(24);
  const expiresAt = new Date(Date.now() + env.AUTH_REFRESH_TOKEN_TTL_SECONDS * 1000).toISOString();

  const sessionRes = await db.query<{ id: string }>(
    `INSERT INTO user_sessions (
       user_id, refresh_token_hash, session_family_id,
       active_organization_id, active_workspace_type,
       device_label, ip_hint, user_agent_hint, expires_at
     ) VALUES ($1, $2, gen_random_uuid(), $3, $4, $5, $6, $7, $8)
     RETURNING id`,
    [
      user.id,
      refreshTokenHash,
      activeMembership.organizationId,
      activeMembership.workspaceType,
      'Demo Quick Access',
      input.ipAddress ?? null,
      input.userAgent?.slice(0, 200) ?? null,
      expiresAt,
    ]
  );
  const sessionId = sessionRes.rows[0]!.id;

  const accessToken = await signAccessToken({
    userId: user.id,
    sessionId,
    tenantId: user.tenant_id,
    role: activeMembership.roleCode,
    workspaceType: activeMembership.workspaceType,
    organizationId: activeMembership.organizationId ?? undefined,
  });

  const permissions = await loadPermissionsForRole(db, activeMembership.roleCode);

  await writeAuditEvent(db, {
    tenantId: user.tenant_id,
    actorUserId: user.id,
    actorRole: activeMembership.roleCode,
    organizationId: activeMembership.organizationId ?? undefined,
    action: 'AUTH_DEMO_LOGIN_SUCCESS',
    entityType: 'user_sessions',
    entityId: sessionId,
    reason: `One-click non-production demo session for ${activeMembership.workspaceType}`,
  });

  const uniqueWorkspaceRoutes = Array.from(new Set(memberships.map((m) => m.workspaceType)));
  const redirectTo = boundVehicleCode
    ? `/relay/ambulance/${encodeURIComponent(boundVehicleCode)}`
    : matchedMembership
      ? matchedMembership.route
      : uniqueWorkspaceRoutes.length > 1
        ? '/select-workspace'
        : activeMembership.route;

  return {
    accessToken,
    refreshToken,
    csrfToken,
    requiresWorkspaceSelection: !matchedMembership && uniqueWorkspaceRoutes.length > 1,
    redirectTo,
    user: {
      id: user.id,
      email: user.email,
      displayName: user.display_name,
      tenantId: user.tenant_id,
      activeRole: activeMembership.roleCode,
      activeWorkspace: activeMembership.workspaceType,
      activeOrganizationId: activeMembership.organizationId,
      subRole: activeMembership.subRole,
      permissions,
      memberships,
    },
  };
}

export async function rotateRefreshSession(
  db: DatabaseClient,
  rawRefreshToken: string,
  meta?: { ipAddress?: string; userAgent?: string }
) {
  const tokenHash = hashOpaqueToken(rawRefreshToken);

  const sessionRes = await db.query<{
    id: string;
    user_id: string;
    session_family_id: string;
    expires_at: string;
    revoked_at: string | null;
    active_organization_id: string | null;
    active_workspace_type: WorkspaceType | null;
    tenant_id: string;
    status: string;
    email: string;
    display_name: string;
  }>(
    `SELECT s.id, s.user_id, s.session_family_id, s.expires_at, s.revoked_at,
            s.active_organization_id, s.active_workspace_type,
            u.tenant_id, u.status, u.email, u.display_name
     FROM user_sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.refresh_token_hash = $1`,
    [tokenHash]
  );

  const session = sessionRes.rows[0];
  if (!session) {
    throw Errors.unauthorized('Invalid refresh token.');
  }

  // Replay detection: reusing a revoked refresh token compromises the entire session family!
  if (session.revoked_at !== null) {
    await db.query(
      `UPDATE user_sessions SET revoked_at = CURRENT_TIMESTAMP
       WHERE session_family_id = $1 AND revoked_at IS NULL`,
      [session.session_family_id]
    );
    await writeAuditEvent(db, {
      tenantId: session.tenant_id,
      actorUserId: session.user_id,
      action: 'AUTH_REFRESH_REPLAY_DETECTED',
      entityType: 'user_sessions',
      entityId: session.id,
      reason: 'Revoked refresh token replayed; entire session family revoked.',
    });
    throw Errors.unauthorized('Refresh token has already been used or revoked.');
  }

  if (new Date(session.expires_at).getTime() <= Date.now()) {
    throw Errors.unauthorized('Refresh token has expired.');
  }

  if (session.status !== 'ACTIVE') {
    throw new AppError({
      statusCode: 403,
      code: 'ACCOUNT_SUSPENDED',
      message: 'This account is no longer active.',
    });
  }

  const memberships = await loadUserMemberships(db, session.user_id);
  const activeMembership =
    memberships.find(
      (m) =>
        m.workspaceType === session.active_workspace_type &&
        (!session.active_organization_id || m.organizationId === session.active_organization_id)
    ) ?? memberships[0]!;

  const newRefreshToken = generateOpaqueToken(32);
  const newRefreshHash = hashOpaqueToken(newRefreshToken);
  const newCsrfToken = generateOpaqueToken(24);
  const newExpiresAt = new Date(
    Date.now() + env.AUTH_REFRESH_TOKEN_TTL_SECONDS * 1000
  ).toISOString();

  const newSessionId = await db.withTransaction(async (tx) => {
    await tx.query(
      `UPDATE user_sessions SET revoked_at = CURRENT_TIMESTAMP WHERE id = $1`,
      [session.id]
    );
    const created = await tx.query<{ id: string }>(
      `INSERT INTO user_sessions (
         user_id, refresh_token_hash, session_family_id, rotated_from_session_id,
         active_organization_id, active_workspace_type,
         device_label, ip_hint, user_agent_hint, expires_at
       ) VALUES ($1,$2,$3,$4,$5,$6,'Web Browser',$7,$8,$9)
       RETURNING id`,
      [
        session.user_id,
        newRefreshHash,
        session.session_family_id,
        session.id,
        activeMembership.organizationId,
        activeMembership.workspaceType,
        meta?.ipAddress ?? null,
        meta?.userAgent?.slice(0, 200) ?? null,
        newExpiresAt,
      ]
    );
    return created.rows[0]!.id;
  });

  const accessToken = await signAccessToken({
    userId: session.user_id,
    sessionId: newSessionId,
    tenantId: session.tenant_id,
    role: activeMembership.roleCode,
    workspaceType: activeMembership.workspaceType,
    organizationId: activeMembership.organizationId ?? undefined,
  });

  return {
    accessToken,
    refreshToken: newRefreshToken,
    csrfToken: newCsrfToken,
    sessionId: newSessionId,
    activeWorkspace: activeMembership.workspaceType,
    activeRole: activeMembership.roleCode,
  };
}

export async function logoutSession(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal
): Promise<void> {
  await db.query(
    `UPDATE user_sessions SET revoked_at = CURRENT_TIMESTAMP WHERE id = $1 AND user_id = $2`,
    [principal.sessionId, principal.userId]
  );
  await writeAuditEvent(db, {
    tenantId: principal.tenantId,
    actorUserId: principal.userId,
    actorRole: principal.role,
    organizationId: principal.organizationId,
    action: 'AUTH_LOGOUT',
    entityType: 'user_sessions',
    entityId: principal.sessionId,
  });
}

export async function changeUserPassword(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  input: { currentPassword: string; newPassword: string }
): Promise<void> {
  const userRes = await db.query<{ password_hash: string }>(
    `SELECT password_hash FROM users WHERE id = $1`,
    [principal.userId]
  );
  const user = userRes.rows[0];
  if (!user) throw Errors.notFound('User not found.');

  const ok = await verifyPassword(input.currentPassword, user.password_hash);
  if (!ok) throw Errors.unauthorized('Current password is incorrect.');

  const newHash = await hashPassword(input.newPassword);
  await db.withTransaction(async (tx) => {
    await tx.query(
      `UPDATE users SET password_hash = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2`,
      [newHash, principal.userId]
    );
    // Revoke other active sessions after password change
    await tx.query(
      `UPDATE user_sessions SET revoked_at = CURRENT_TIMESTAMP
       WHERE user_id = $1 AND id <> $2 AND revoked_at IS NULL`,
      [principal.userId, principal.sessionId]
    );
  });

  await writeAuditEvent(db, {
    tenantId: principal.tenantId,
    actorUserId: principal.userId,
    actorRole: principal.role,
    action: 'AUTH_PASSWORD_CHANGED',
    entityType: 'users',
    entityId: principal.userId,
  });
}

export interface EmailDeliverySummary {
  status: 'UNAVAILABLE' | 'SENT_TO_PROVIDER' | 'DELIVERED' | 'FAILED';
  providerName: string;
  emailSent: boolean;
  message: string;
}

function summarizeEmailDelivery(rawStatus: string, providerName: string, errorMsg?: string): EmailDeliverySummary {
  if (rawStatus === 'SENT_TO_PROVIDER' || rawStatus === 'DELIVERED') {
    return {
      status: rawStatus,
      providerName,
      emailSent: true,
      message: `Notification handed off to configured email provider (${providerName}).`,
    };
  }
  if (rawStatus === 'FAILED') {
    return {
      status: 'FAILED',
      providerName,
      emailSent: false,
      message: errorMsg || 'Email delivery failed.',
    };
  }
  return {
    status: 'UNAVAILABLE',
    providerName,
    emailSent: false,
    message:
      errorMsg ||
      'External email provider is not configured. No email was sent.',
  };
}

function maskEmailReference(email: string): string {
  const hash = hashOpaqueToken(email.trim().toLowerCase()).slice(0, 12);
  return `email-ref:${hash}`;
}

export async function requestPasswordReset(
  db: DatabaseClient,
  email: string
): Promise<{ accepted: true; message: string; emailDelivery: EmailDeliverySummary }> {
  const normalized = email.trim().toLowerCase();
  const provider = getExternalNotificationProvider();
  const delivery = await provider.send({
    recipientRef: maskEmailReference(normalized),
    channel: 'EMAIL',
    title: 'Lifeline Grid Password Reset',
    body: 'Password reset request recorded (raw token never logged or transmitted by placeholder adapter).',
    idempotencyKey: `pwd-reset:${maskEmailReference(normalized)}:${Math.floor(Date.now() / 60_000)}`,
  });

  const userRes = await db.query<{ id: string; tenant_id: string; status: string }>(
    `SELECT id, tenant_id, status FROM users WHERE lower(email) = $1`,
    [normalized]
  );

  const user = userRes.rows[0];
  if (user && user.status === 'ACTIVE') {
    const rawToken = generateOpaqueToken(32);
    const tokenHash = hashOpaqueToken(rawToken);
    const expiresAt = new Date(Date.now() + 30 * 60_000).toISOString();
    await db.withTransaction(async (tx) => {
      // Invalidate any prior unused reset tokens for this account.
      await tx.query(
        `UPDATE password_reset_tokens SET used_at = CURRENT_TIMESTAMP
         WHERE user_id = $1 AND used_at IS NULL`,
        [user.id]
      );
      await tx.query(
        `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
         VALUES ($1, $2, $3)`,
        [user.id, tokenHash, expiresAt]
      );
      await writeAuditEvent(tx, {
        tenantId: user.tenant_id,
        actorUserId: user.id,
        action: 'AUTH_PASSWORD_RESET_REQUESTED',
        entityType: 'users',
        entityId: user.id,
        reason: `Email provider status: ${delivery.status}`,
      });
    });
  }

  // Always return an identical response shape so callers cannot enumerate valid accounts.
  return {
    accepted: true,
    message:
      'If an eligible account exists for that email, a password reset instruction has been recorded.',
    emailDelivery: summarizeEmailDelivery(delivery.status, delivery.providerName, delivery.error),
  };
}

export async function confirmPasswordReset(
  db: DatabaseClient,
  input: { token: string; newPassword: string }
): Promise<{ reset: true; message: string }> {
  const tokenHash = hashOpaqueToken(input.token);
  const newPasswordHash = await hashPassword(input.newPassword);

  const invalidTokenError = () =>
    new AppError({
      statusCode: 400,
      code: 'INVALID_OR_EXPIRED_TOKEN',
      message: 'Password reset token is invalid, expired, or has already been used.',
    });

  await db.withTransaction(async (tx) => {
    // Atomic single-use claim prevents concurrent double-consumption (TOCTOU safe).
    const claimedRes = await tx.query<{ id: string; user_id: string }>(
      `UPDATE password_reset_tokens
       SET used_at = CURRENT_TIMESTAMP
       WHERE token_hash = $1
         AND used_at IS NULL
         AND expires_at > CURRENT_TIMESTAMP
       RETURNING id, user_id`,
      [tokenHash]
    );

    const claimed = claimedRes.rows[0];
    if (!claimed) {
      throw invalidTokenError();
    }

    const userRes = await tx.query<{ id: string; tenant_id: string; status: string }>(
      `SELECT id, tenant_id, status FROM users WHERE id = $1 FOR UPDATE`,
      [claimed.user_id]
    );
    const user = userRes.rows[0];
    if (!user || user.status !== 'ACTIVE') {
      throw invalidTokenError();
    }

    // Update password ONLY — never modify roles, permissions, status, or tenant_id.
    await tx.query(
      `UPDATE users SET password_hash = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2`,
      [newPasswordHash, user.id]
    );

    // Invalidate any remaining unused reset tokens for this account.
    await tx.query(
      `UPDATE password_reset_tokens
       SET used_at = CURRENT_TIMESTAMP
       WHERE user_id = $1 AND used_at IS NULL`,
      [user.id]
    );

    // Revoke all active sessions so stolen cookies/refresh tokens cannot survive a reset.
    await tx.query(
      `UPDATE user_sessions
       SET revoked_at = CURRENT_TIMESTAMP
       WHERE user_id = $1 AND revoked_at IS NULL`,
      [user.id]
    );

    await writeAuditEvent(tx, {
      tenantId: user.tenant_id,
      actorUserId: user.id,
      action: 'AUTH_PASSWORD_RESET_COMPLETED',
      entityType: 'users',
      entityId: user.id,
      reason: 'Single-use reset token consumed; all active sessions revoked.',
    });
  });

  return {
    reset: true,
    message: 'Your password has been updated. Please sign in with your new password.',
  };
}

export async function createUserInvitation(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  input: {
    email: string;
    roleCode: UserRole;
    organizationId?: string;
    subRole?: string;
    jurisdictionCodes: string[];
  }
) {
  const normalizedEmail = input.email.trim().toLowerCase();
  const rawToken = generateOpaqueToken(32);
  const tokenHash = hashOpaqueToken(rawToken);
  const expiresAt = new Date(Date.now() + 72 * 3_600_000).toISOString();

  const created = await db.withTransaction(async (tx) => {
    if (input.organizationId) {
      const orgCheck = await tx.query<{ id: string; status: string }>(
        `SELECT id, status FROM organizations WHERE id = $1 AND tenant_id = $2`,
        [input.organizationId, principal.tenantId]
      );
      if (!orgCheck.rows[0]) {
        throw Errors.notFound('Target organization not found in your tenant.');
      }
      if (orgCheck.rows[0].status !== 'ACTIVE') {
        throw Errors.conflict('Cannot issue invitations for an inactive or suspended organization.');
      }
    }

    const rowRes = await tx.query<{
      id: string;
      email: string;
      role_code: string;
      status: string;
      expires_at: string;
    }>(
      `INSERT INTO user_invitations (
         tenant_id, organization_id, email, role_code, sub_role,
         jurisdiction_codes, token_hash, invited_by_user_id, expires_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       RETURNING id, email, role_code, status, expires_at`,
      [
        principal.tenantId,
        input.organizationId ?? null,
        normalizedEmail,
        input.roleCode,
        input.subRole ?? null,
        input.jurisdictionCodes,
        tokenHash,
        principal.userId,
        expiresAt,
      ]
    );
    const inv = rowRes.rows[0]!;

    await writeAuditEvent(tx, {
      tenantId: principal.tenantId,
      actorUserId: principal.userId,
      actorRole: principal.role,
      organizationId: input.organizationId,
      action: 'AUTH_INVITATION_CREATED',
      entityType: 'user_invitations',
      entityId: inv.id,
      reason: `Issued ${input.roleCode} invitation (raw token hashed only).`,
    });

    return inv;
  });

  const provider = getExternalNotificationProvider();
  const delivery = await provider.send({
    recipientRef: maskEmailReference(normalizedEmail),
    channel: 'EMAIL',
    title: 'Lifeline Grid Invitation',
    body: 'Invitation created (raw token never logged or sent by placeholder adapter).',
    idempotencyKey: `invite:${created.id}`,
  });

  return {
    invitation: created,
    emailDelivery: summarizeEmailDelivery(delivery.status, delivery.providerName, delivery.error),
  };
}

export async function acceptUserInvitation(
  db: DatabaseClient,
  input: {
    token: string;
    password: string;
    displayName: string;
    currentPrincipal?: AuthenticatedPrincipal | null;
  }
): Promise<{
  accepted: true;
  createdNewAccount: boolean;
  role: UserRole;
  workspace: WorkspaceType;
}> {
  const tokenHash = hashOpaqueToken(input.token);
  const invalidInviteError = () =>
    new AppError({
      statusCode: 400,
      code: 'INVALID_OR_EXPIRED_INVITATION',
      message: 'Invitation token is invalid, expired, revoked, or has already been accepted.',
    });

  return db.withTransaction(async (tx) => {
    // Atomic single-use claim prevents concurrent double-acceptance races.
    const claimedRes = await tx.query<{
      id: string;
      tenant_id: string;
      organization_id: string | null;
      email: string;
      role_code: UserRole;
      sub_role: string | null;
      jurisdiction_codes: string[] | null;
      invited_by_user_id: string;
    }>(
      `UPDATE user_invitations
       SET status = 'ACCEPTED', accepted_at = CURRENT_TIMESTAMP
       WHERE token_hash = $1
         AND status = 'PENDING'
         AND expires_at > CURRENT_TIMESTAMP
       RETURNING id, tenant_id, organization_id, email, role_code, sub_role,
                 jurisdiction_codes, invited_by_user_id`,
      [tokenHash]
    );

    const inv = claimedRes.rows[0];
    if (!inv) {
      throw invalidInviteError();
    }

    const normalizedEmail = inv.email.trim().toLowerCase();

    // If caller holds an active authenticated session, validate exact tenant & recipient identity.
    if (input.currentPrincipal) {
      if (input.currentPrincipal.tenantId !== inv.tenant_id) {
        throw new AppError({
          statusCode: 403,
          code: 'INVITATION_TENANT_MISMATCH',
          message: 'This invitation belongs to a different tenant.',
        });
      }
      if (input.currentPrincipal.email.trim().toLowerCase() !== normalizedEmail) {
        throw new AppError({
          statusCode: 403,
          code: 'INVITATION_RECIPIENT_MISMATCH',
          message: 'This invitation was issued for a different email account.',
        });
      }
    }

    // Verify target tenant is ACTIVE.
    const tenantRes = await tx.query<{ id: string; status: string }>(
      `SELECT id, status FROM tenants WHERE id = $1`,
      [inv.tenant_id]
    );
    if (!tenantRes.rows[0] || tenantRes.rows[0].status !== 'ACTIVE') {
      throw invalidInviteError();
    }

    // Verify target organization (if scoped) belongs to the exact same tenant and is ACTIVE.
    if (inv.organization_id) {
      const orgRes = await tx.query<{ id: string; status: string }>(
        `SELECT id, status FROM organizations WHERE id = $1 AND tenant_id = $2`,
        [inv.organization_id, inv.tenant_id]
      );
      if (!orgRes.rows[0] || orgRes.rows[0].status !== 'ACTIVE') {
        throw invalidInviteError();
      }
    }

    // Resolve authoritative role ID from roles table.
    const roleRes = await tx.query<{ id: string }>(`SELECT id FROM roles WHERE code = $1`, [
      inv.role_code,
    ]);
    if (!roleRes.rows[0]) {
      throw invalidInviteError();
    }
    const roleId = roleRes.rows[0].id;

    // Check whether an account with this email already exists.
    const existingRes = await tx.query<{ id: string; tenant_id: string; status: string }>(
      `SELECT id, tenant_id, status FROM users WHERE lower(email) = $1 FOR UPDATE`,
      [normalizedEmail]
    );
    const existingUser = existingRes.rows[0];

    let targetUserId: string;
    let createdNewAccount = false;

    if (existingUser) {
      if (existingUser.tenant_id !== inv.tenant_id) {
        throw new AppError({
          statusCode: 403,
          code: 'INVITATION_TENANT_MISMATCH',
          message: 'This invitation belongs to a different tenant.',
        });
      }
      if (existingUser.status !== 'ACTIVE') {
        throw invalidInviteError();
      }
      // Prevent unauthenticated hijacking of an existing account via invitation acceptance.
      if (!input.currentPrincipal || input.currentPrincipal.userId !== existingUser.id) {
        throw new AppError({
          statusCode: 409,
          code: 'ACCOUNT_ALREADY_EXISTS',
          message: 'An account for this email already exists. Sign in first to accept this invitation.',
        });
      }
      targetUserId = existingUser.id;
    } else {
      const passwordHash = await hashPassword(input.password);
      const insertedUser = await tx.query<{ id: string }>(
        `INSERT INTO users (tenant_id, email, display_name, password_hash, status, is_demo)
         VALUES ($1, $2, $3, $4, 'ACTIVE', FALSE)
         RETURNING id`,
        [inv.tenant_id, normalizedEmail, input.displayName.trim(), passwordHash]
      );
      targetUserId = insertedUser.rows[0]!.id;
      createdNewAccount = true;
    }

    const jurisdictions = Array.isArray(inv.jurisdiction_codes) ? inv.jurisdiction_codes : [];

    // Grant exact invited role & organization only (idempotently).
    const existingRole = await tx.query(
      `SELECT 1 FROM user_roles
       WHERE user_id = $1 AND role_id = $2
         AND (organization_id = $3::uuid OR (organization_id IS NULL AND $3::uuid IS NULL))`,
      [targetUserId, roleId, inv.organization_id]
    );
    if (!existingRole.rows[0]) {
      await tx.query(
        `INSERT INTO user_roles (user_id, role_id, organization_id, jurisdiction_codes)
         VALUES ($1, $2, $3, $4)`,
        [targetUserId, roleId, inv.organization_id, jurisdictions]
      );
    }

    if (inv.organization_id) {
      const existingMem = await tx.query(
        `SELECT 1 FROM organization_memberships WHERE user_id = $1 AND organization_id = $2`,
        [targetUserId, inv.organization_id]
      );
      if (!existingMem.rows[0]) {
        await tx.query(
          `INSERT INTO organization_memberships (user_id, organization_id, sub_role, membership_status)
           VALUES ($1, $2, $3, 'ACTIVE')`,
          [targetUserId, inv.organization_id, inv.sub_role]
        );
      }
    }

    await writeAuditEvent(tx, {
      tenantId: inv.tenant_id,
      actorUserId: targetUserId,
      actorRole: inv.role_code,
      organizationId: inv.organization_id ?? undefined,
      action: 'AUTH_INVITATION_ACCEPTED',
      entityType: 'user_invitations',
      entityId: inv.id,
      reason: createdNewAccount
        ? 'Single-use invitation consumed; new account provisioned with invited role only.'
        : 'Single-use invitation consumed by verified existing account.',
    });

    return {
      accepted: true,
      createdNewAccount,
      role: inv.role_code,
      workspace: ROLE_TO_WORKSPACE[inv.role_code],
    };
  });
}

export async function switchWorkspace(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  input: { workspaceType: WorkspaceType; organizationId?: string }
) {
  const matched = principal.memberships.find(
    (m) =>
      m.workspaceType === input.workspaceType &&
      (!input.organizationId || m.organizationId === input.organizationId)
  );
  if (!matched) {
    throw Errors.forbidden('You do not hold an authorized membership for that workspace.');
  }

  await db.query(
    `UPDATE user_sessions
     SET active_workspace_type = $1, active_organization_id = $2, last_seen_at = CURRENT_TIMESTAMP
     WHERE id = $3 AND user_id = $4`,
    [matched.workspaceType, matched.organizationId, principal.sessionId, principal.userId]
  );

  const accessToken = await signAccessToken({
    userId: principal.userId,
    sessionId: principal.sessionId,
    tenantId: principal.tenantId,
    role: matched.roleCode,
    workspaceType: matched.workspaceType,
    organizationId: matched.organizationId ?? undefined,
  });

  const permissions = await loadPermissionsForRole(db, matched.roleCode);

  return {
    accessToken,
    workspace: matched,
    permissions,
  };
}

export async function getWorkspaceOverviewData(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  workspaceType: WorkspaceType
) {
  const membership = principal.memberships.find((m) => m.workspaceType === workspaceType);
  if (!membership) {
    throw Errors.forbidden(`Access denied for ${workspaceType} workspace.`);
  }

  const scopedPrincipal: AuthenticatedPrincipal = {
    ...principal,
    role: membership.roleCode,
    organizationId: membership.organizationId ?? undefined,
    subRole: membership.subRole ?? undefined,
    workspaceType: membership.workspaceType,
    jurisdictionCodes: membership.jurisdictionCodes,
    cityCodes: membership.jurisdictionCodes,
  };

  const { data, syncCursor } = await captureSnapshotWithCursor(
    db,
    scopedPrincipal.tenantId,
    async (tx) => {
      switch (workspaceType) {
        case 'PATIENT': {
          const missions = await getPatientMissionOverview(tx, scopedPrincipal);
          return { workspaceType, scope: 'OWN_MISSIONS_ONLY', records: missions };
        }
        case 'DISPATCHER': {
          const queue = await getDispatcherMissionQueue(tx, scopedPrincipal);
          return {
            workspaceType,
            scope: 'JURISDICTION_SCOPED',
            jurisdictions: scopedPrincipal.jurisdictionCodes,
            records: queue,
          };
        }
        case 'AMBULANCE': {
          const assignments = await getCrewActiveAssignments(tx, scopedPrincipal);
          return {
            workspaceType,
            scope: 'ORGANIZATION_OR_CREW_ASSIGNED',
            subRole: membership.subRole,
            records: assignments,
          };
        }
        case 'HOSPITAL': {
          const referrals = await getHospitalIncomingReferrals(tx, scopedPrincipal);
          return {
            workspaceType,
            scope: 'FACILITY_SCOPED',
            subRole: membership.subRole,
            records: referrals,
          };
        }
        case 'CLINICIAN': {
          const workspace = await getClinicianReferralWorkspace(tx, scopedPrincipal);
          return { workspaceType, scope: 'AUTHORIZED_REFERRALS', records: workspace };
        }
        case 'ADMIN': {
          const overview = await getAdminOperationsOverview(tx, scopedPrincipal);
          return {
            workspaceType,
            scope: 'PLATFORM_GOVERNANCE_NO_DEFAULT_CLINICAL_ACCESS',
            summary: overview,
          };
        }
      }
    }
  );
  return { ...data, syncCursor };
}

export interface PublicDemoAccountDto {
  email: string;
  displayName: string;
  primaryRole: UserRole;
  workspaceType: WorkspaceType;
  allWorkspaces: WorkspaceType[];
  subRole: string | null;
  organizationName: string | null;
  organizationCode: string | null;
  hospitalFacilityCode: string | null;
  hospitalName: string | null;
  ambulanceId: string | null;
  ambulanceCode: string | null;
  ambulanceType: string | null;
  ambulanceStatus: string | null;
  route: string;
  isPrimary: boolean;
  demoPassword: string | null;
}

const PRIMARY_DEMO_EMAIL_SET = new Set<string>([
  'patient.kiran@demo.lifeline.test',
  'dispatch.maya@demo.lifeline.test',
  'crew.c3@demo.lifeline.test',
  'ed.northgate@demo.lifeline.test',
  'clinician.sanjay@demo.lifeline.test',
  'admin@demo.lifeline.test',
]);

/**
 * Returns the live PostgreSQL-backed inventory of active synthetic demo accounts
 * inside `is_demo = TRUE` tenants.
 *
 * Security invariants:
 * - Hard-disabled whenever `NODE_ENV === 'production' && ALLOW_DEMO_LOGIN !== true`.
 * - Never returns non-demo users, pending/suspended users, DB credentials, JWT secrets,
 *   API keys, or password hashes.
 * - Returns the configured `DEMO_SEED_PASSWORD` strictly when demo login is explicitly
 *   enabled for the synthetic demonstration environment.
 */
export async function listPublicDemoAccounts(db: DatabaseClient): Promise<{
  totalAccounts: number;
  totalHospitals: number;
  totalAmbulances: number;
  totalWorkspaces: number;
  demoPasswordConfigured: boolean;
  accounts: PublicDemoAccountDto[];
}> {
  if (env.NODE_ENV === 'production' && env.ALLOW_DEMO_LOGIN !== true) {
    throw new AppError({
      statusCode: 403,
      code: 'DEMO_MODE_DISABLED',
      message: 'Synthetic demo account directory is disabled in production.',
    });
  }

  const configuredDemoPassword = process.env['DEMO_SEED_PASSWORD']?.trim() || null;

  const userRes = await db.query<{
    id: string;
    email: string;
    display_name: string;
    role_code: UserRole;
    sub_role: string | null;
    organization_name: string | null;
    organization_code: string | null;
    hospital_facility_code: string | null;
    hospital_name: string | null;
    ambulance_id: string | null;
    ambulance_code: string | null;
    ambulance_type: string | null;
    ambulance_status: string | null;
  }>(
    `SELECT
       u.id,
       u.email,
       u.display_name,
       r.code AS role_code,
       om.sub_role,
       o.name AS organization_name,
       o.org_code AS organization_code,
       h.facility_code AS hospital_facility_code,
       h.name AS hospital_name,
       amb.id AS ambulance_id,
       amb.vehicle_code AS ambulance_code,
       amb.vehicle_type AS ambulance_type,
       amb.operational_status AS ambulance_status
     FROM users u
     JOIN tenants t ON t.id = u.tenant_id AND t.is_demo = TRUE
     JOIN user_roles ur ON ur.user_id = u.id
     JOIN roles r ON r.id = ur.role_id
     LEFT JOIN organizations o ON o.id = ur.organization_id
     LEFT JOIN organization_memberships om
       ON om.user_id = u.id
      AND om.organization_id = ur.organization_id
      AND om.membership_status = 'ACTIVE'
     LEFT JOIN hospitals h ON h.organization_id = o.id
     LEFT JOIN LATERAL (
       SELECT a.id, a.vehicle_code, at.code AS vehicle_type, a.operational_status
       FROM crew_members cm
       JOIN ambulance_crews ac ON ac.id = cm.crew_id AND ac.is_active = TRUE
       JOIN ambulances a ON a.id = ac.ambulance_id
       LEFT JOIN ambulance_types at ON at.id = a.ambulance_type_id
       WHERE cm.user_id = u.id
       ORDER BY a.vehicle_code ASC
       LIMIT 1
     ) amb ON TRUE
     WHERE u.status = 'ACTIVE'
       AND u.is_demo = TRUE
       AND lower(u.email) LIKE '%@demo.lifeline.test'
     ORDER BY r.code ASC, h.facility_code ASC NULLS LAST, amb.vehicle_code ASC NULLS LAST, u.email ASC`
  );

  // Deduplicate multi-role / multi-hospital accounts while keeping every workspace membership.
  const byEmail = new Map<string, PublicDemoAccountDto>();
  for (const row of userRes.rows) {
    const email = row.email.toLowerCase();
    const ws = ROLE_TO_WORKSPACE[row.role_code];
    const existing = byEmail.get(email);
    if (existing) {
      if (!existing.allWorkspaces.includes(ws)) {
        existing.allWorkspaces.push(ws);
      }
      if (!existing.hospitalFacilityCode && row.hospital_facility_code) {
        existing.hospitalFacilityCode = row.hospital_facility_code;
        existing.hospitalName = row.hospital_name;
      }
      if (!existing.ambulanceCode && row.ambulance_code) {
        existing.ambulanceId = row.ambulance_id;
        existing.ambulanceCode = row.ambulance_code;
        existing.ambulanceType = row.ambulance_type;
        existing.ambulanceStatus = row.ambulance_status;
      }
      continue;
    }

    let route = WORKSPACE_ROUTES[ws];
    if (ws === 'HOSPITAL' && row.hospital_facility_code) {
      route = `/hospital/${row.hospital_facility_code}`;
    } else if (ws === 'AMBULANCE' && row.ambulance_code) {
      route = `/relay/ambulance/${row.ambulance_code}`;
    }

    byEmail.set(email, {
      email: row.email,
      displayName: row.display_name,
      primaryRole: row.role_code,
      workspaceType: ws,
      allWorkspaces: [ws],
      subRole: row.sub_role,
      organizationName: row.organization_name,
      organizationCode: row.organization_code,
      hospitalFacilityCode: row.hospital_facility_code,
      hospitalName: row.hospital_name,
      ambulanceId: row.ambulance_id,
      ambulanceCode: row.ambulance_code,
      ambulanceType: row.ambulance_type,
      ambulanceStatus: row.ambulance_status,
      route,
      isPrimary: PRIMARY_DEMO_EMAIL_SET.has(email),
      demoPassword: configuredDemoPassword,
    });
  }

  const accounts = Array.from(byEmail.values()).map((acct) => ({
    ...acct,
    route: acct.allWorkspaces.length > 1 ? '/select-workspace' : acct.route,
  }));

  const hospitalSet = new Set<string>();
  const ambulanceSet = new Set<string>();
  const workspaceSet = new Set<string>();
  for (const a of accounts) {
    for (const w of a.allWorkspaces) workspaceSet.add(w);
    if (a.hospitalFacilityCode && a.workspaceType === 'HOSPITAL') {
      hospitalSet.add(a.hospitalFacilityCode);
    }
    if (a.ambulanceCode) {
      ambulanceSet.add(a.ambulanceCode);
    }
  }

  return {
    totalAccounts: accounts.length,
    totalHospitals: hospitalSet.size,
    totalAmbulances: ambulanceSet.size,
    totalWorkspaces: workspaceSet.size,
    demoPasswordConfigured: Boolean(configuredDemoPassword),
    accounts,
  };
}
