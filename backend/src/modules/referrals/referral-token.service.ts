import crypto from 'node:crypto';
import type { DatabaseClient } from '../../config/database.js';
import { AppError, Errors } from '../../common/errors/app-error.js';
import type { AuthenticatedPrincipal } from '../../common/types/roles.js';
import { generateOpaqueToken, hashOpaqueToken } from '../auth/auth.tokens.js';
import { enqueueDomainEvent } from '../events/domain-outbox.service.js';

const ACTIVE_TOKEN_STATES = new Set([
  'DRAFT',
  'SUBMITTED',
  'PENDING',
  'NEEDS_CLARIFICATION',
  'CAPACITY_UNCONFIRMED',
  'ACCEPTED',
]);

const ROTATABLE_REFERRAL_STATES = new Set([
  'PENDING',
  'NEEDS_CLARIFICATION',
  'CAPACITY_UNCONFIRMED',
]);

function constantTimeHexEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function generatePublicRef(): string {
  return `REF-${new Date().getUTCFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

async function resolveCallerHospitalId(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal
): Promise<string | null> {
  if (!principal.organizationId) return null;
  const res = await db.query<{ id: string }>(
    `SELECT id FROM hospitals WHERE organization_id = $1 AND tenant_id = $2 LIMIT 1`,
    [principal.organizationId, principal.tenantId]
  );
  return res.rows[0]?.id ?? null;
}

/**
 * Lists token lifecycle metadata WITHOUT ever returning token_hash or plaintext secrets.
 */
export async function listReferralTokenHistory(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  referralId: string
) {
  const refRes = await db.query<{
    id: string;
    tenant_id: string;
    receiving_hospital_id: string;
    sending_organization_id: string;
    status: string;
  }>(
    `SELECT rr.id, cm.tenant_id, rr.receiving_hospital_id, rr.sending_organization_id, rr.status
     FROM referral_requests rr
     JOIN care_missions cm ON cm.id = rr.care_mission_id
     WHERE rr.id = $1
     LIMIT 1`,
    [referralId]
  );
  const ref = refRes.rows[0];
  if (!ref || ref.tenant_id !== principal.tenantId) {
    throw Errors.notFound('Referral not found.');
  }

  if (principal.role === 'HOSPITAL') {
    const hospitalId = await resolveCallerHospitalId(db, principal);
    if (!hospitalId || hospitalId !== ref.receiving_hospital_id) {
      throw Errors.forbidden('You may only inspect tokens for referrals addressed to your hospital.');
    }
  } else if (!['DISPATCHER', 'ADMIN', 'CLINICIAN'].includes(principal.role)) {
    throw Errors.forbidden('Not authorized to inspect referral token metadata.');
  }

  const tokRes = await db.query<{
    id: string;
    public_reference: string;
    hash_algorithm: string;
    version_number: number;
    token_state: string;
    access_policy_scope: Record<string, unknown>;
    receiving_hospital_id: string;
    sending_organization_id: string;
    created_at: string;
    expires_at: string;
  }>(
    `SELECT id, public_reference, hash_algorithm, version_number, token_state,
            access_policy_scope, receiving_hospital_id, sending_organization_id,
            created_at, expires_at
     FROM referral_tokens
     WHERE referral_request_id = $1
     ORDER BY version_number DESC, created_at DESC`,
    [referralId]
  );

  const nowMs = Date.now();
  return {
    referralId,
    referralStatus: ref.status,
    tokens: tokRes.rows.map((t) => ({
      ...t,
      isExpired: new Date(t.expires_at).getTime() <= nowMs,
      isActive:
        ACTIVE_TOKEN_STATES.has(t.token_state) && new Date(t.expires_at).getTime() > nowMs,
    })),
  };
}

/**
 * Rotates an active referral token safely:
 * 1. Marks prior active tokens SUPERSEDED (never deletes historical rows).
 * 2. Generates a new CSPRNG token stored ONLY as SHA-256 hash.
 * 3. Writes append-only audit event + canonical outbox event (zero secret/hash in payload).
 * 4. Returns plaintext token ONCE only.
 */
export async function rotateReferralToken(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  referralId: string,
  input: { reason: string; ttlMinutes?: number }
) {
  const ttlMinutes = Math.min(Math.max(input.ttlMinutes ?? 30, 5), 240);
  const nowIso = new Date().toISOString();
  const expiresAtIso = new Date(Date.now() + ttlMinutes * 60_000).toISOString();

  return db.withTransaction(async (tx) => {
    const refRes = await tx.query<{
      id: string;
      care_mission_id: string;
      tenant_id: string;
      sending_organization_id: string;
      receiving_hospital_id: string;
      status: string;
    }>(
      `SELECT rr.id, rr.care_mission_id, cm.tenant_id, rr.sending_organization_id,
              rr.receiving_hospital_id, rr.status
       FROM referral_requests rr
       JOIN care_missions cm ON cm.id = rr.care_mission_id
       WHERE rr.id = $1
       FOR UPDATE OF rr`,
      [referralId]
    );
    const ref = refRes.rows[0];
    if (!ref || ref.tenant_id !== principal.tenantId) {
      throw Errors.notFound('Referral not found.');
    }
    if (!ROTATABLE_REFERRAL_STATES.has(ref.status)) {
      throw new AppError({
        statusCode: 409,
        code: 'INVALID_REFERRAL_STATE',
        message: `Referral token cannot be rotated while referral is in state ${ref.status}.`,
      });
    }

    const maxRes = await tx.query<{ max_ver: string }>(
      `SELECT COALESCE(MAX(version_number), 0)::text AS max_ver
       FROM referral_tokens
       WHERE referral_request_id = $1`,
      [referralId]
    );
    const nextVersion = Number(maxRes.rows[0]?.max_ver ?? 0) + 1;

    await tx.query(
      `UPDATE referral_tokens
       SET token_state = 'SUPERSEDED'
       WHERE referral_request_id = $1
         AND token_state IN ('DRAFT', 'SUBMITTED', 'PENDING', 'NEEDS_CLARIFICATION', 'CAPACITY_UNCONFIRMED')`,
      [referralId]
    );

    const rawSecret = `lg_ref_${generateOpaqueToken(24)}`;
    const tokenHash = hashOpaqueToken(rawSecret);
    const publicRef = generatePublicRef();

    const ins = await tx.query<{ id: string }>(
      `INSERT INTO referral_tokens (
         public_reference, token_hash, hash_algorithm, referral_request_id,
         care_mission_id, sending_organization_id, receiving_hospital_id,
         version_number, token_state, access_policy_scope, created_at, expires_at
       ) VALUES ($1,$2,'SHA-256',$3,$4,$5,$6,$7,'PENDING','{"view":"REFERRAL_SCOPED"}'::jsonb,$8,$9)
       RETURNING id`,
      [
        publicRef,
        tokenHash,
        referralId,
        ref.care_mission_id,
        ref.sending_organization_id,
        ref.receiving_hospital_id,
        nextVersion,
        nowIso,
        expiresAtIso,
      ]
    );

    await tx.query(
      `INSERT INTO audit_events (
         tenant_id, actor_user_id, actor_role, organization_id,
         action, entity_type, entity_id, reason, source, event_timestamp
       ) VALUES ($1,$2,$3,$4,'REFERRAL_TOKEN_ROTATED','referral_tokens',$5,$6,'REFERRAL_API',CURRENT_TIMESTAMP)`,
      [
        principal.tenantId,
        principal.userId,
        principal.role,
        principal.organizationId ?? null,
        ins.rows[0]!.id,
        input.reason,
      ]
    );

    await enqueueDomainEvent(tx, {
      tenantId: principal.tenantId,
      eventType: 'referral.token.rotated',
      channelScope: 'ORG',
      visibilityScope: 'CARE_TEAM',
      careMissionId: ref.care_mission_id,
      targetOrgId: ref.sending_organization_id,
      payload: {
        referralId,
        tokenId: ins.rows[0]!.id,
        publicReference: publicRef,
        versionNumber: nextVersion,
        expiresAt: expiresAtIso,
        reason: input.reason,
      },
      isSimulated: false,
      occurredAt: nowIso,
    });

    return {
      tokenId: ins.rows[0]!.id,
      publicReference: publicRef,
      referralId,
      versionNumber: nextVersion,
      tokenState: 'PENDING',
      expiresAt: expiresAtIso,
      referralToken: rawSecret, // Returned ONCE only — never stored in plaintext!
    };
  });
}

/**
 * Revokes an individual referral token (marks WITHDRAWN, never deletes historical record).
 */
export async function revokeReferralToken(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  referralId: string,
  tokenId: string,
  reason: string
) {
  const nowIso = new Date().toISOString();
  return db.withTransaction(async (tx) => {
    const check = await tx.query<{
      id: string;
      care_mission_id: string;
      tenant_id: string;
      sending_organization_id: string;
      token_state: string;
      public_reference: string;
    }>(
      `SELECT rt.id, rt.care_mission_id, cm.tenant_id, rt.sending_organization_id,
              rt.token_state, rt.public_reference
       FROM referral_tokens rt
       JOIN care_missions cm ON cm.id = rt.care_mission_id
       WHERE rt.id = $1 AND rt.referral_request_id = $2
       FOR UPDATE OF rt`,
      [tokenId, referralId]
    );
    const tok = check.rows[0];
    if (!tok || tok.tenant_id !== principal.tenantId) {
      throw Errors.notFound('Referral token not found.');
    }

    await tx.query(`UPDATE referral_tokens SET token_state = 'WITHDRAWN' WHERE id = $1`, [tokenId]);

    await tx.query(
      `INSERT INTO audit_events (
         tenant_id, actor_user_id, actor_role, organization_id,
         action, entity_type, entity_id, reason, source, event_timestamp
       ) VALUES ($1,$2,$3,$4,'REFERRAL_TOKEN_REVOKED','referral_tokens',$5,$6,'REFERRAL_API',CURRENT_TIMESTAMP)`,
      [
        principal.tenantId,
        principal.userId,
        principal.role,
        principal.organizationId ?? null,
        tokenId,
        reason,
      ]
    );

    await enqueueDomainEvent(tx, {
      tenantId: principal.tenantId,
      eventType: 'referral.token.revoked',
      channelScope: 'ORG',
      visibilityScope: 'CARE_TEAM',
      careMissionId: tok.care_mission_id,
      targetOrgId: tok.sending_organization_id,
      payload: {
        referralId,
        tokenId,
        publicReference: tok.public_reference,
        previousState: tok.token_state,
        newState: 'WITHDRAWN',
        reason,
      },
      isSimulated: false,
      occurredAt: nowIso,
    });

    return { tokenId, referralId, tokenState: 'WITHDRAWN', revoked: true };
  });
}

/**
 * Validates a referral bearer token strictly in combination with authenticated
 * hospital identity & tenant authorization. A valid token alone NEVER bypasses RBAC.
 */
export async function validateReferralTokenForAuthenticatedHospital(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  referralId: string,
  rawToken: string
) {
  const providedHash = hashOpaqueToken(rawToken.trim());

  const tokRes = await db.query<{
    id: string;
    public_reference: string;
    token_hash: string;
    referral_request_id: string;
    care_mission_id: string;
    tenant_id: string;
    receiving_hospital_id: string;
    version_number: number;
    token_state: string;
    expires_at: string;
    referral_status: string;
    access_policy_scope: Record<string, unknown>;
  }>(
    `SELECT rt.id, rt.public_reference, rt.token_hash, rt.referral_request_id,
            rt.care_mission_id, cm.tenant_id, rt.receiving_hospital_id,
            rt.version_number, rt.token_state, rt.expires_at,
            rr.status AS referral_status, rt.access_policy_scope
     FROM referral_tokens rt
     JOIN referral_requests rr ON rr.id = rt.referral_request_id
     JOIN care_missions cm ON cm.id = rt.care_mission_id
     WHERE rt.token_hash = $1
     LIMIT 1`,
    [providedHash]
  );

  const tok = tokRes.rows[0];
  if (!tok || !constantTimeHexEqual(tok.token_hash, providedHash)) {
    throw Errors.unauthorized('Invalid referral token.');
  }
  if (tok.tenant_id !== principal.tenantId || tok.referral_request_id !== referralId) {
    throw Errors.unauthorized('Referral token is not valid for this referral.');
  }
  if (principal.role === 'HOSPITAL') {
    const hospitalId = await resolveCallerHospitalId(db, principal);
    if (!hospitalId || hospitalId !== tok.receiving_hospital_id) {
      throw Errors.forbidden(
        'Authenticated hospital organization is not authorized for this referral token.'
      );
    }
  } else if (!['DISPATCHER', 'ADMIN'].includes(principal.role)) {
    throw Errors.forbidden('Not authorized to validate referral tokens.');
  }
  if (new Date(tok.expires_at).getTime() <= Date.now()) {
    throw Errors.unauthorized('Referral token has expired.');
  }
  if (!ACTIVE_TOKEN_STATES.has(tok.token_state)) {
    throw Errors.unauthorized(`Referral token is no longer active (${tok.token_state}).`);
  }

  const maxRes = await db.query<{ max_ver: string }>(
    `SELECT COALESCE(MAX(version_number), 0)::text AS max_ver
     FROM referral_tokens
     WHERE referral_request_id = $1`,
    [referralId]
  );
  const latestVersion = Number(maxRes.rows[0]?.max_ver ?? 0);
  if (tok.version_number !== latestVersion) {
    throw Errors.unauthorized('Referral token version is outdated.');
  }

  return {
    valid: true,
    tokenId: tok.id,
    publicReference: tok.public_reference,
    referralId: tok.referral_request_id,
    versionNumber: tok.version_number,
    tokenState: tok.token_state,
    referralStatus: tok.referral_status,
    scope: tok.access_policy_scope,
    expiresAt: tok.expires_at,
  };
}
