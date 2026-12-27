import crypto from 'node:crypto';
import type { DatabaseClient } from '../../config/database.js';
import { AppError, Errors } from '../../common/errors/app-error.js';
import type { AuthenticatedPrincipal } from '../../common/types/roles.js';
import { generateOpaqueToken, hashOpaqueToken } from '../auth/auth.tokens.js';
import { dispatchInAppNotifications } from '../referrals/referral-notification.service.js';
import { requestDestinationChange } from '../missions/mission-lifecycle.service.js';
import { enqueueDomainEvent } from '../events/domain-outbox.service.js';
import { missionOutboxBus, type OutboxBroadcast } from '../missions/mission.outbox.js';
import { toCanonicalStage } from '../missions/mission.state-machine.js';

export const FAMILY_REASON_CATEGORIES = [
  'REQUEST_FOR_INDEPENDENT_REVIEW',
  'CONCERN_ABOUT_DESTINATION',
  'REQUEST_FOR_SPECIALIST_CAPABILITY',
  'FAMILY_REQUEST',
  'OTHER',
] as const;

export type FamilyReasonCategory = (typeof FAMILY_REASON_CATEGORIES)[number];

function generateFamilyRequestRef(): string {
  return `FAM-${new Date().getUTCFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

function mapFamilyTruthLabel(params: {
  missionState: string;
  referralStatus: string | null;
  hasOpenSecondReferral: boolean;
}): string {
  if (params.hasOpenSecondReferral) return 'SECOND REFERRAL UNDER REVIEW';
  const stage = toCanonicalStage(params.missionState);
  if (stage === 'MISSION_COMPLETED') return 'MISSION COMPLETED';
  if (stage === 'HANDOVER_IN_PROGRESS') return 'HANDOVER IN PROGRESS';
  if (stage === 'ARRIVED_AT_HOSPITAL') return 'ARRIVED';
  if (stage === 'EN_ROUTE_TO_HOSPITAL') return 'TRANSPORTING';
  if (params.referralStatus === 'ACCEPTED') return 'HOSPITAL ACCEPTED';
  if (params.referralStatus === 'PENDING' || params.referralStatus === 'NEEDS_CLARIFICATION') {
    return 'HOSPITAL REFERRAL PENDING';
  }
  if (stage === 'ON_SCENE' || stage === 'PATIENT_CONTACT_CONFIRMED') return 'AT SCENE';
  if (stage === 'EN_ROUTE_TO_PATIENT') return 'EN ROUTE';
  if (stage === 'RESOURCE_ASSIGNED' || stage === 'CREW_ACKNOWLEDGED') return 'RESOURCE ASSIGNED';
  if (stage === 'CREATED') return 'REQUEST SUBMITTED';
  return 'AWAITING DISPATCH REVIEW';
}

async function resolveValidFamilyToken(db: DatabaseClient, rawToken: string) {
  const tokenHash = hashOpaqueToken(rawToken);
  const res = await db.query<{
    id: string;
    care_mission_id: string;
    scope: string;
    expires_at: string;
    revoked_at: string | null;
  }>(
    `SELECT id, care_mission_id, scope, expires_at, revoked_at
     FROM mission_public_access_tokens
     WHERE token_hash = $1`,
    [tokenHash]
  );
  const token = res.rows[0];
  // Never disclose whether another mission or token exists!
  if (!token || token.revoked_at !== null || new Date(token.expires_at).getTime() <= Date.now()) {
    throw Errors.unauthorized('Invalid, expired, or revoked access link.');
  }
  return token;
}

export async function issueFamilyAccessToken(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  missionId: string,
  ttlHours = 24
) {
  if (!['DISPATCHER', 'ADMIN'].includes(principal.role)) {
    throw Errors.forbidden('Only authorized dispatchers or admins may issue family coordination links.');
  }
  const mRes = await db.query<{ id: string; tenant_id: string; mission_code: string }>(
    `SELECT id, tenant_id, mission_code FROM care_missions WHERE id = $1`,
    [missionId]
  );
  const mission = mRes.rows[0];
  if (!mission || mission.tenant_id !== principal.tenantId) {
    throw Errors.notFound('Care Mission not found.');
  }

  const rawToken = `lg_fam_${generateOpaqueToken(24)}`;
  const tokenHash = hashOpaqueToken(rawToken);
  const expiresAt = new Date(Date.now() + Math.min(Math.max(ttlHours, 1), 72) * 3_600_000).toISOString();

  const ins = await db.query<{ id: string }>(
    `INSERT INTO mission_public_access_tokens (care_mission_id, token_hash, scope, expires_at)
     VALUES ($1,$2,'FAMILY_PORTAL_LIMITED',$3)
     RETURNING id`,
    [missionId, tokenHash, expiresAt]
  );

  await db.query(
    `INSERT INTO audit_events (tenant_id, actor_user_id, actor_role, organization_id, action, entity_type, entity_id, reason, source, event_timestamp)
     VALUES ($1,$2,$3,$4,'FAMILY_TOKEN_ISSUED','mission_public_access_tokens',$5,'Issued limited-scope family referral request token.','FAMILY_API',CURRENT_TIMESTAMP)`,
    [principal.tenantId, principal.userId, principal.role, principal.organizationId ?? null, ins.rows[0]!.id]
  );

  return {
    tokenId: ins.rows[0]!.id,
    missionCode: mission.mission_code,
    familyToken: rawToken, // Returned once only; DB stores SHA-256 hash only!
    expiresAt,
    scope: 'FAMILY_PORTAL_LIMITED',
  };
}

export async function revokeFamilyAccessToken(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  tokenId: string
) {
  if (!['DISPATCHER', 'ADMIN'].includes(principal.role)) {
    throw Errors.forbidden('Only authorized dispatchers or admins may revoke family access tokens.');
  }
  const upd = await db.query<{ id: string }>(
    `UPDATE mission_public_access_tokens t
     SET revoked_at = CURRENT_TIMESTAMP
     FROM care_missions cm
     WHERE t.id = $1 AND cm.id = t.care_mission_id AND cm.tenant_id = $2
     RETURNING t.id`,
    [tokenId, principal.tenantId]
  );
  if (!upd.rows[0]) {
    throw Errors.notFound('Access token not found.');
  }
  return { tokenId, revoked: true };
}

export async function getFamilyMissionStatusByToken(db: DatabaseClient, rawToken: string) {
  const token = await resolveValidFamilyToken(db, rawToken);

  const mRes = await db.query<{
    id: string;
    mission_code: string;
    current_state: string;
    latest_eta_min_seconds: number | null;
    latest_eta_max_seconds: number | null;
    latest_eta_source: string | null;
    latest_eta_is_simulated: boolean;
    updated_at: string;
    has_ambulance: boolean;
    referral_status: string | null;
    accepted_hospital_name: string | null;
    open_second_referral_ref: string | null;
    open_second_referral_status: string | null;
  }>(
    `SELECT cm.id, cm.mission_code, cm.current_state,
            cm.latest_eta_min_seconds, cm.latest_eta_max_seconds,
            cm.latest_eta_source, cm.latest_eta_is_simulated,
            cm.updated_at,
            EXISTS (
              SELECT 1 FROM ambulance_assignments aa
              WHERE aa.care_mission_id = cm.id
                AND aa.assignment_status NOT IN ('DECLINED', 'CANCELLED')
            ) AS has_ambulance,
            rr.status AS referral_status,
            CASE WHEN rr.status IN ('ACCEPTED','HANDOVER_ACKNOWLEDGED') THEN h.name ELSE NULL END AS accepted_hospital_name,
            fr.request_reference AS open_second_referral_ref,
            fr.review_status AS open_second_referral_status
     FROM care_missions cm
     LEFT JOIN LATERAL (
       SELECT status, receiving_hospital_id
       FROM referral_requests
       WHERE care_mission_id = cm.id
       ORDER BY CASE WHEN status IN ('ACCEPTED','HANDOVER_ACKNOWLEDGED') THEN 0 ELSE 1 END, attempt_sequence DESC
       LIMIT 1
     ) rr ON TRUE
     LEFT JOIN hospitals h ON h.id = rr.receiving_hospital_id
     LEFT JOIN LATERAL (
       SELECT request_reference, review_status
       FROM family_referral_requests
       WHERE care_mission_id = cm.id
         AND review_status IN ('SUBMITTED','UNDER_REVIEW','ACKNOWLEDGED','NEEDS_INFORMATION','SECOND_REFERRAL_INITIATED')
       ORDER BY created_at DESC LIMIT 1
     ) fr ON TRUE
     WHERE cm.id = $1`,
    [token.care_mission_id]
  );

  const m = mRes.rows[0];
  if (!m) throw Errors.notFound('Mission status unavailable.');

  return {
    missionCode: m.mission_code,
    truthLabel: mapFamilyTruthLabel({
      missionState: m.current_state,
      referralStatus: m.referral_status,
      hasOpenSecondReferral: Boolean(m.open_second_referral_ref),
    }),
    ambulanceAssigned: Boolean(m.has_ambulance),
    etaMinSeconds: m.latest_eta_min_seconds,
    etaMaxSeconds: m.latest_eta_max_seconds,
    etaSource: m.latest_eta_source ?? 'UNAVAILABLE',
    isSimulatedEta: m.latest_eta_is_simulated !== false,
    receivingHospitalStatus: m.referral_status ?? 'NONE',
    confirmedReceivingHospital: m.accepted_hospital_name, // ONLY shown when explicitly ACCEPTED!
    secondReferralUnderReview: Boolean(m.open_second_referral_ref),
    secondReferralReference: m.open_second_referral_ref,
    secondReferralStatus: m.open_second_referral_status,
    lastUpdatedAt: m.updated_at,
    disclaimer:
      'Limited status view. For life-threatening emergencies call 112 immediately. A second-referral request never cancels or delays current care.',
  };
}

export async function submitFamilySecondReferralRequest(
  db: DatabaseClient,
  rawToken: string,
  input: {
    reasonCategory: FamilyReasonCategory;
    explanation?: string;
    idempotencyKey?: string;
  }
) {
  const token = await resolveValidFamilyToken(db, rawToken);
  if (token.scope !== 'FAMILY_PORTAL_LIMITED' && token.scope !== 'PUBLIC_STATUS_ONLY') {
    throw Errors.forbidden('Token scope does not permit second-referral requests.');
  }

  const nowIso = new Date().toISOString();
  let published: OutboxBroadcast | null = null;

  const result = await db.withTransaction(async (tx) => {
    if (input.idempotencyKey) {
      const existing = await tx.query<{ id: string; request_reference: string; review_status: string }>(
        `SELECT id, request_reference, review_status
         FROM family_referral_requests
         WHERE care_mission_id = $1 AND idempotency_key = $2`,
        [token.care_mission_id, input.idempotencyKey]
      );
      if (existing.rows[0]) {
        return {
          deduplicated: true,
          requestReference: existing.rows[0].request_reference,
          reviewStatus: existing.rows[0].review_status,
        };
      }
    }

    const mRes = await tx.query<{
      id: string;
      tenant_id: string;
      mission_code: string;
      jurisdiction_code: string;
      responsible_dispatcher_id: string | null;
    }>(
      `SELECT id, tenant_id, mission_code, jurisdiction_code, responsible_dispatcher_id
       FROM care_missions WHERE id = $1`,
      [token.care_mission_id]
    );
    const mission = mRes.rows[0];
    if (!mission) throw Errors.notFound('Mission unavailable.');

    const origRefRes = await tx.query<{ id: string }>(
      `SELECT id FROM referral_requests
       WHERE care_mission_id = $1
       ORDER BY CASE WHEN status IN ('ACCEPTED','HANDOVER_ACKNOWLEDGED') THEN 0 ELSE 1 END, attempt_sequence DESC
       LIMIT 1`,
      [mission.id]
    );

    const requestRef = generateFamilyRequestRef();
    const ins = await tx.query<{ id: string }>(
      `INSERT INTO family_referral_requests (
         tenant_id, request_reference, care_mission_id, access_token_id,
         original_referral_id, reason_category, explanation, review_status,
         idempotency_key, created_at, updated_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,'SUBMITTED',$8,$9,$9)
       RETURNING id`,
      [
        mission.tenant_id,
        requestRef,
        mission.id,
        token.id,
        origRefRes.rows[0]?.id ?? null,
        input.reasonCategory,
        input.explanation?.trim() || null,
        input.idempotencyKey ?? null,
        nowIso,
      ]
    );

    const evRes = await tx.query<{ id: string }>(
      `INSERT INTO mission_events (
         care_mission_id, tenant_id, event_type, actor_role,
         source, idempotency_key, schema_version, reason,
         visibility_scope, payload, event_occurred_at
       ) VALUES ($1,$2,'family_second_referral_requested','FAMILY_TOKEN','FAMILY_PORTAL',$3,1,$4,'PATIENT_VISIBLE',$5::jsonb,$6)
       RETURNING id`,
      [
        mission.id,
        mission.tenant_id,
        input.idempotencyKey ?? null,
        `Family second-referral request ${requestRef} (${input.reasonCategory}); existing referral preserved.`,
        JSON.stringify({ requestReference: requestRef, reasonCategory: input.reasonCategory }),
        nowIso,
      ]
    );

    await tx.query(
      `INSERT INTO mission_outbox_events (tenant_id, care_mission_id, mission_event_id, event_type, visibility_scope, payload)
       VALUES ($1,$2,$3,'family_second_referral_requested','PATIENT_VISIBLE',$4::jsonb)`,
      [mission.tenant_id, mission.id, evRes.rows[0]!.id, JSON.stringify({ requestReference: requestRef })]
    );
    await enqueueDomainEvent(tx, {
      eventId: evRes.rows[0]!.id,
      tenantId: mission.tenant_id,
      eventType: 'mission.event.recorded',
      channelScope: 'MISSION',
      visibilityScope: 'PATIENT_VISIBLE',
      careMissionId: mission.id,
      payload: {
        missionId: mission.id,
        eventType: 'family_second_referral_requested',
        requestReference: requestRef,
      },
      isSimulated: false,
      occurredAt: nowIso,
    });

    published = {
      tenantId: mission.tenant_id,
      missionId: mission.id,
      eventId: evRes.rows[0]!.id,
      eventType: 'family_second_referral_requested',
      visibilityScope: 'PATIENT_VISIBLE',
      occurredAt: nowIso,
    };

    // Notify responsible dispatcher (or all active tenant dispatchers in jurisdiction)
    let dispatcherIds: string[] = mission.responsible_dispatcher_id
      ? [mission.responsible_dispatcher_id]
      : [];
    if (dispatcherIds.length === 0) {
      const dRes = await tx.query<{ id: string }>(
        `SELECT DISTINCT u.id
         FROM users u
         JOIN user_roles ur ON ur.user_id = u.id
         JOIN roles r ON r.id = ur.role_id
         WHERE u.tenant_id = $1 AND u.status = 'ACTIVE' AND r.code = 'DISPATCHER'`,
        [mission.tenant_id]
      );
      dispatcherIds = dRes.rows.map((r) => r.id);
    }

    await dispatchInAppNotifications(tx, {
      tenantId: mission.tenant_id,
      careMissionId: mission.id,
      recipientUserIds: dispatcherIds,
      eventType: 'FAMILY_SECOND_REFERRAL_REQUESTED',
      title: `Second-Referral Request ${requestRef} (${mission.mission_code})`,
      body: `Reason category: ${input.reasonCategory}. Existing accepted destination remains unchanged pending review.`,
      idempotencyBaseKey: `fam-ref:${ins.rows[0]!.id}`,
    });

    await tx.query(
      `INSERT INTO audit_events (tenant_id, actor_role, action, entity_type, entity_id, reason, source, event_timestamp)
       VALUES ($1,'FAMILY_TOKEN','FAMILY_SECOND_REFERRAL_REQUESTED','family_referral_requests',$2,$3,'FAMILY_PORTAL',$4)`,
      [mission.tenant_id, ins.rows[0]!.id, `Request ${requestRef} created (${input.reasonCategory}).`, nowIso]
    );

    return {
      deduplicated: false,
      id: ins.rows[0]!.id,
      requestReference: requestRef,
      reviewStatus: 'SUBMITTED',
      message:
        'Your request for an independent second referral has been logged for dispatcher review. Current care and any existing accepted destination remain unchanged.',
    };
  });

  if (published) missionOutboxBus.publish(published);
  return result;
}

export async function listFamilyReferralRequests(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal
) {
  if (!['DISPATCHER', 'ADMIN', 'CLINICIAN'].includes(principal.role)) {
    throw Errors.forbidden('Insufficient permissions to view family second-referral requests.');
  }

  const res = await db.query(
    `SELECT fr.*,
            cm.mission_code,
            cm.current_state AS mission_state,
            orig.status AS original_referral_status,
            oh.name AS original_hospital_name,
            cp.display_name AS clinician_name
     FROM family_referral_requests fr
     JOIN care_missions cm ON cm.id = fr.care_mission_id
     LEFT JOIN referral_requests orig ON orig.id = fr.original_referral_id
     LEFT JOIN hospitals oh ON oh.id = orig.receiving_hospital_id
     LEFT JOIN clinician_profiles cp ON cp.id = fr.clinician_profile_id
     WHERE fr.tenant_id = $1
     ORDER BY fr.created_at DESC
     LIMIT 50`,
    [principal.tenantId]
  );

  return res.rows;
}

export async function reviewFamilyReferralRequest(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  requestId: string,
  input: {
    action: 'ACKNOWLEDGE' | 'NEEDS_INFORMATION' | 'INITIATE_SECOND_REFERRAL' | 'DECLINE' | 'CLOSE';
    reviewNote?: string;
    newReceivingHospitalId?: string;
  }
) {
  if (!['DISPATCHER', 'ADMIN'].includes(principal.role)) {
    throw Errors.forbidden('Only authorized dispatchers or administrators may review family referral requests.');
  }
  if (input.action === 'DECLINE' && (!input.reviewNote || input.reviewNote.trim().length < 5)) {
    throw Errors.badRequest('A documented reason (at least 5 characters) is required to decline a family request.');
  }

  const reqRes = await db.query<{
    id: string;
    tenant_id: string;
    care_mission_id: string;
    request_reference: string;
    review_status: string;
  }>(
    `SELECT id, tenant_id, care_mission_id, request_reference, review_status
     FROM family_referral_requests WHERE id = $1`,
    [requestId]
  );
  const famReq = reqRes.rows[0];
  if (!famReq || famReq.tenant_id !== principal.tenantId) {
    throw Errors.notFound('Family second-referral request not found.');
  }

  let secondReferralId: string | null = null;
  if (input.action === 'INITIATE_SECOND_REFERRAL') {
    if (!input.newReceivingHospitalId) {
      throw Errors.badRequest('newReceivingHospitalId is required when initiating a second referral.');
    }
    const changeOut = await requestDestinationChange(db, principal, famReq.care_mission_id, {
      newReceivingHospitalId: input.newReceivingHospitalId,
      reason: `Family request ${famReq.request_reference}: ${input.reviewNote ?? 'Dispatcher initiated second referral review.'}`,
    });
    if ('referral' in changeOut && changeOut.referral?.id) {
      secondReferralId = changeOut.referral.id;
    }
  }

  const nextStatus =
    input.action === 'ACKNOWLEDGE'
      ? 'ACKNOWLEDGED'
      : input.action === 'NEEDS_INFORMATION'
        ? 'NEEDS_INFORMATION'
        : input.action === 'INITIATE_SECOND_REFERRAL'
          ? 'SECOND_REFERRAL_INITIATED'
          : input.action === 'DECLINE'
            ? 'DECLINED'
            : 'CLOSED';

  const nowIso = new Date().toISOString();
  await db.query(
    `UPDATE family_referral_requests
     SET review_status = $2,
         reviewed_by_user_id = $3,
         review_note = COALESCE($4, review_note),
         second_referral_id = COALESCE($5, second_referral_id),
         updated_at = $6
     WHERE id = $1`,
    [requestId, nextStatus, principal.userId, input.reviewNote?.trim() ?? null, secondReferralId, nowIso]
  );

  await db.query(
    `INSERT INTO audit_events (tenant_id, actor_user_id, actor_role, organization_id, action, entity_type, entity_id, reason, source, event_timestamp)
     VALUES ($1,$2,$3,$4,'FAMILY_REQUEST_REVIEWED','family_referral_requests',$5,$6,'FAMILY_API',$7)`,
    [
      principal.tenantId,
      principal.userId,
      principal.role,
      principal.organizationId ?? null,
      requestId,
      `Action ${input.action} -> ${nextStatus}. ${input.reviewNote ?? ''}`.trim(),
      nowIso,
    ]
  );

  return {
    id: requestId,
    requestReference: famReq.request_reference,
    reviewStatus: nextStatus,
    secondReferralId,
  };
}

/**
 * Evidence-backed independent clinician review boundary.
 * Verifies DB clinician_profiles + VERIFIED_CURRENT credential — NEVER fabricates verification
 * and NEVER lets a clinician impersonate receiving hospital acceptance!
 */
export async function recordClinicianIndependentReview(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  requestId: string,
  input: { reviewNote: string }
) {
  if (principal.role !== 'CLINICIAN') {
    throw Errors.forbidden('Only an authorized clinician may submit an independent referral review.');
  }

  const profRes = await db.query<{
    id: string;
    status: string;
    credential_verified: boolean;
  }>(
    `SELECT cp.id, cp.status,
            EXISTS (
              SELECT 1 FROM professional_credentials pc
              WHERE pc.clinician_id = cp.id
                AND pc.verification_state = 'VERIFIED_CURRENT'
                AND (pc.expires_at IS NULL OR pc.expires_at >= CURRENT_DATE)
            ) AS credential_verified
     FROM clinician_profiles cp
     WHERE cp.user_id = $1 AND cp.tenant_id = $2`,
    [principal.userId, principal.tenantId]
  );
  const profile = profRes.rows[0];
  if (!profile || profile.status !== 'ACTIVE' || !profile.credential_verified) {
    throw new AppError({
      statusCode: 403,
      code: 'UNVERIFIED_CLINICIAN',
      message: 'Clinician credential is not currently VERIFIED_CURRENT; cannot record a verified independent review.',
    });
  }

  const reqRes = await db.query<{ id: string; tenant_id: string; care_mission_id: string; request_reference: string }>(
    `SELECT id, tenant_id, care_mission_id, request_reference
     FROM family_referral_requests WHERE id = $1`,
    [requestId]
  );
  const famReq = reqRes.rows[0];
  if (!famReq || famReq.tenant_id !== principal.tenantId) {
    throw Errors.notFound('Family second-referral request not found.');
  }

  const nowIso = new Date().toISOString();
  await db.query(
    `UPDATE family_referral_requests
     SET clinician_profile_id = $2,
         clinician_review_status = 'VERIFIED_REVIEWED',
         clinician_review_note = $3,
         clinician_reviewed_at = $4,
         updated_at = $4
     WHERE id = $1`,
    [requestId, profile.id, input.reviewNote.trim(), nowIso]
  );

  await db.query(
    `INSERT INTO audit_events (tenant_id, actor_user_id, actor_role, organization_id, action, entity_type, entity_id, reason, source, event_timestamp)
     VALUES ($1,$2,$3,$4,'CLINICIAN_INDEPENDENT_REVIEW','family_referral_requests',$5,$6,'FAMILY_API',$7)`,
    [
      principal.tenantId,
      principal.userId,
      principal.role,
      principal.organizationId ?? null,
      requestId,
      `Verified clinician review logged for ${famReq.request_reference}.`,
      nowIso,
    ]
  );

  return {
    id: requestId,
    requestReference: famReq.request_reference,
    clinicianProfileId: profile.id,
    clinicianReviewStatus: 'VERIFIED_REVIEWED',
    reviewedAt: nowIso,
  };
}
