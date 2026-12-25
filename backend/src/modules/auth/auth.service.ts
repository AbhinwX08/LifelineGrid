import type { DatabaseClient } from '../../config/database.js';
import { env } from '../../config/env.js';
import { AppError, Errors } from '../../common/errors/app-error.js';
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

export async function requestPasswordReset(
  db: DatabaseClient,
  email: string
): Promise<{ accepted: true; message: string; devResetToken?: string }> {
  const normalized = email.trim().toLowerCase();
  const userRes = await db.query<{ id: string }>(`SELECT id FROM users WHERE lower(email) = $1`, [
    normalized,
  ]);

  let devResetToken: string | undefined;
  const user = userRes.rows[0];
  if (user) {
    const rawToken = generateOpaqueToken(32);
    const tokenHash = hashOpaqueToken(rawToken);
    const expiresAt = new Date(Date.now() + 30 * 60_000).toISOString();
    await db.query(
      `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
       VALUES ($1, $2, $3)`,
      [user.id, tokenHash, expiresAt]
    );
    if (env.NODE_ENV !== 'production') {
      devResetToken = rawToken;
    }
  }

  return {
    accepted: true,
    message: 'If an eligible account exists for that email, a password reset instruction has been recorded.',
    ...(devResetToken ? { devResetToken } : {}),
  };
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

  switch (workspaceType) {
    case 'PATIENT': {
      const missions = await getPatientMissionOverview(db, scopedPrincipal);
      return { workspaceType, scope: 'OWN_MISSIONS_ONLY', records: missions };
    }
    case 'DISPATCHER': {
      const queue = await getDispatcherMissionQueue(db, scopedPrincipal);
      return {
        workspaceType,
        scope: 'JURISDICTION_SCOPED',
        jurisdictions: scopedPrincipal.jurisdictionCodes,
        records: queue,
      };
    }
    case 'AMBULANCE': {
      const assignments = await getCrewActiveAssignments(db, scopedPrincipal);
      return {
        workspaceType,
        scope: 'ORGANIZATION_OR_CREW_ASSIGNED',
        subRole: membership.subRole,
        records: assignments,
      };
    }
    case 'HOSPITAL': {
      const referrals = await getHospitalIncomingReferrals(db, scopedPrincipal);
      return {
        workspaceType,
        scope: 'FACILITY_SCOPED',
        subRole: membership.subRole,
        records: referrals,
      };
    }
    case 'CLINICIAN': {
      const workspace = await getClinicianReferralWorkspace(db, scopedPrincipal);
      return { workspaceType, scope: 'AUTHORIZED_REFERRALS', records: workspace };
    }
    case 'ADMIN': {
      const overview = await getAdminOperationsOverview(db, scopedPrincipal);
      return {
        workspaceType,
        scope: 'PLATFORM_GOVERNANCE_NO_DEFAULT_CLINICAL_ACCESS',
        summary: overview,
      };
    }
  }
}
