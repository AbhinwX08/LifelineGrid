import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../../common/errors/app-error.js';
import { sendSuccess } from '../../common/http/api-response.js';
import { getPrincipal, requireAuth } from '../../common/middleware/authenticate.js';
import { requireCsrf, requireRoles } from '../../common/middleware/authorize.js';
import { validateRequest, validateUuidParam } from '../../common/middleware/validate.js';
import type { AuthenticatedPrincipal } from '../../common/types/roles.js';
import { getDatabaseClient, type DatabaseClient } from '../../config/database.js';
import { enqueueDomainEvent } from '../events/domain-outbox.service.js';
import { missionOutboxBus } from '../missions/mission.outbox.js';

const CLOSED_REFERRAL_STATUSES = new Set([
  'HANDOVER_ACKNOWLEDGED',
  'CANCELLED',
  'DECLINED',
  'EXPIRED',
  'WITHDRAWN',
  'SUPERSEDED',
]);

function hasClinicianReviewPerm(permissions: readonly string[]): boolean {
  return permissions.includes('referral.review');
}

async function requireDb(): Promise<DatabaseClient> {
  const db = await getDatabaseClient();
  if (!db) {
    throw new AppError({
      statusCode: 503,
      code: 'DATABASE_UNAVAILABLE',
      message: 'Database is not configured.',
    });
  }
  return db;
}

const ManualVitalsSchema = z
  .object({
    heartRateBpm: z.number().int().min(20).max(260).optional(),
    spo2Percent: z.number().int().min(40).max(100).optional(),
    temperatureC: z.number().min(30).max(44).optional(),
    systolicMmHg: z.number().int().min(40).max(280).optional(),
    diastolicMmHg: z.number().int().min(20).max(180).optional(),
    respiratoryRate: z.number().int().min(4).max(70).optional(),
    recordedAt: z.string().datetime().optional(),
  })
  .optional();

const SubmitClinicalPacketSchema = z.object({
  patientReportedInfo: z.string().trim().max(1000).optional(),
  observations: z.string().trim().min(3, 'Observations must be at least 3 characters.').max(1500),
  allergiesReported: z.string().trim().max(500).optional(),
  medicalHistoryReported: z.string().trim().max(1000).optional(),
  handoverNotes: z.string().trim().max(1000).optional(),
  manualVitals: ManualVitalsSchema,
  changeReason: z.string().trim().min(3).max(400).default('Ambulance crew field clinical packet update'),
  expectedPacketVersion: z.number().int().min(0).optional(),
  idempotencyKey: z.string().trim().min(3).max(120).optional(),
});

const RequestClarificationSchema = z.object({
  category: z
    .enum([
      'OBSERVATIONS',
      'VITAL_SIGNS',
      'ALLERGIES_MEDS',
      'PATIENT_HISTORY',
      'HANDOVER_READINESS',
      'OTHER',
    ])
    .default('OBSERVATIONS'),
  question: z.string().trim().min(5, 'Clarification question must be at least 5 characters.').max(800),
});

const RespondClarificationSchema = z.object({
  responseText: z.string().trim().min(3, 'Response must be at least 3 characters.').max(1000),
  observationsUpdate: z.string().trim().max(1500).optional(),
  expectedPacketVersion: z.number().int().min(1).optional(),
  idempotencyKey: z.string().trim().min(3).max(120).optional(),
});

const ReviewPacketSchema = z.object({
  outcome: z.enum(['APPROVED', 'NEEDS_REVISION', 'AWAITING_REVIEW']),
  reviewNote: z.string().trim().min(3, 'Review note must be at least 3 characters.').max(1500),
  packetVersionNumber: z.number().int().min(1).optional(),
  expectedPacketVersion: z.number().int().min(1).optional(),
});

async function assertMissionCoordinationAccess(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  missionId: string
): Promise<{
  missionId: string;
  missionCode: string;
  missionState: string;
  tenantId: string;
  patientRefCode: string | null;
  patientDisplayName: string | null;
  preferredLanguage: string | null;
  assignedOrganizationId: string | null;
}> {
  const mRes = await db.query<{
    id: string;
    mission_code: string;
    current_state: string;
    tenant_id: string;
    patient_ref_code: string | null;
    patient_display_name: string | null;
    preferred_language: string | null;
  }>(
    `SELECT cm.id, cm.mission_code, cm.current_state, cm.tenant_id,
            pp.patient_ref_code, pp.display_name AS patient_display_name,
            pp.preferred_language
     FROM care_missions cm
     LEFT JOIN patient_profiles pp ON pp.id = cm.patient_profile_id
     WHERE cm.id = $1 AND cm.tenant_id = $2
     LIMIT 1`,
    [missionId, principal.tenantId]
  );
  const mission = mRes.rows[0];
  if (!mission) {
    throw new AppError({
      statusCode: 404,
      code: 'MISSION_NOT_FOUND',
      message: 'Care Mission not found in your tenant scope.',
    });
  }

  if (principal.role === 'AMBULANCE_CREW') {
    const crewCheck = await db.query<{ org_id: string }>(
      `SELECT ao.organization_id AS org_id
       FROM ambulance_assignments aa
       JOIN ambulances a ON a.id = aa.ambulance_id
       JOIN ambulance_operators ao ON ao.id = a.operator_id
       JOIN ambulance_crews ac ON ac.ambulance_id = a.id
       JOIN crew_members m ON m.crew_id = ac.id
       WHERE aa.care_mission_id = $1 AND m.user_id = $2
       LIMIT 1`,
      [missionId, principal.userId]
    );
    if (!crewCheck.rows[0]) {
      throw new AppError({
        statusCode: 403,
        code: 'CREW_NOT_ASSIGNED',
        message: 'You are not assigned to this Care Mission.',
      });
    }
    return {
      missionId: mission.id,
      missionCode: mission.mission_code,
      missionState: mission.current_state,
      tenantId: mission.tenant_id,
      patientRefCode: mission.patient_ref_code,
      patientDisplayName: mission.patient_display_name,
      preferredLanguage: mission.preferred_language,
      assignedOrganizationId: crewCheck.rows[0].org_id,
    };
  }

  if (principal.role === 'CLINICIAN') {
    const orgIds = principal.memberships
      .map((m) => m.organizationId)
      .filter((v): v is string => Boolean(v));

    const clinCheck = await db.query<{ allowed: number }>(
      `SELECT 1 AS allowed
       WHERE EXISTS (
         SELECT 1 FROM mission_participants mp
         WHERE mp.care_mission_id = $1
           AND (mp.user_id = $2 OR mp.organization_id = ANY($3::uuid[]))
       ) OR EXISTS (
         SELECT 1 FROM referral_requests rr
         LEFT JOIN hospitals rh ON rh.id = rr.receiving_hospital_id
         WHERE rr.care_mission_id = $1
           AND (
             rr.created_by_user_id = $2
             OR rr.sending_organization_id = ANY($3::uuid[])
             OR rh.organization_id = ANY($3::uuid[])
           )
       )
       LIMIT 1`,
      [missionId, principal.userId, orgIds]
    );

    if (!clinCheck.rows[0]) {
      throw new AppError({
        statusCode: 403,
        code: 'CLINICIAN_NOT_AUTHORIZED',
        message: 'You are not authorized to access this Care Mission clinical packet.',
      });
    }
    return {
      missionId: mission.id,
      missionCode: mission.mission_code,
      missionState: mission.current_state,
      tenantId: mission.tenant_id,
      patientRefCode: mission.patient_ref_code,
      patientDisplayName: mission.patient_display_name,
      preferredLanguage: mission.preferred_language,
      assignedOrganizationId: orgIds[0] ?? null,
    };
  }

  throw new AppError({
    statusCode: 403,
    code: 'COORDINATION_ROLE_DENIED',
    message: 'Only assigned Ambulance Crew or authorized Clinicians can access this coordination endpoint.',
  });
}

function deriveCanonicalPacketStage(input: {
  hasPacket: boolean;
  referralStatus: string | null;
  latestProvenance: string | null;
  latestReviewOutcome: string | null;
  openClarifications: number;
  answeredClarifications: number;
}): string {
  if (!input.hasPacket) return 'NO_PACKET';
  if (input.referralStatus && CLOSED_REFERRAL_STATUSES.has(input.referralStatus)) {
    return 'CLOSED';
  }
  if (input.openClarifications > 0 || input.referralStatus === 'NEEDS_CLARIFICATION') {
    return 'CLARIFICATION_REQUESTED';
  }
  if (input.latestReviewOutcome === 'APPROVED') {
    return input.referralStatus === 'ACCEPTED' ? 'HANDOVER_READY' : 'REVIEWED';
  }
  if (input.latestReviewOutcome === 'AWAITING_REVIEW') return 'UNDER_REVIEW';
  if (input.latestReviewOutcome === 'NEEDS_REVISION') return 'CLARIFICATION_REQUESTED';
  if (input.answeredClarifications > 0) return 'UPDATED_BY_CREW';
  if (input.referralStatus === 'DRAFT') return 'DRAFT';
  return 'SUBMITTED';
}

async function emitCoordinationEvent(
  db: DatabaseClient,
  input: {
    tenantId: string;
    missionId: string;
    eventType: string;
    actorUserId: string;
    actorRole: string;
    organizationId: string | null;
    reason: string;
    payload: Record<string, unknown>;
    idempotencyKey?: string;
    auditAction: string;
    entityType: string;
    entityId: string;
    notifyRole?: 'CLINICIAN' | 'AMBULANCE_CREW';
    notifyTitle?: string;
    notifyBody?: string;
  }
) {
  const nowIso = new Date().toISOString();

  // Deduplicate idempotent mission events safely
  if (input.idempotencyKey) {
    const existingEv = await db.query<{ id: string }>(
      `SELECT id FROM mission_events
       WHERE care_mission_id = $1 AND idempotency_key = $2
       LIMIT 1`,
      [input.missionId, input.idempotencyKey]
    );
    if (existingEv.rows[0]) {
      return { deduplicated: true, eventId: existingEv.rows[0].id };
    }
  }

  const evRes = await db.query<{ id: string }>(
    `INSERT INTO mission_events (
       care_mission_id, tenant_id, event_type, actor_user_id, actor_role,
       organization_id, source, idempotency_key, schema_version, reason,
       visibility_scope, payload, event_occurred_at
     ) VALUES ($1,$2,$3,$4,$5,$6,'CLINICAL_COORDINATION',$7,1,$8,'CARE_TEAM',$9::jsonb,$10)
     RETURNING id`,
    [
      input.missionId,
      input.tenantId,
      input.eventType,
      input.actorUserId,
      input.actorRole,
      input.organizationId,
      input.idempotencyKey ?? null,
      input.reason,
      JSON.stringify(input.payload),
      nowIso,
    ]
  );
  const eventId = evRes.rows[0]!.id;

  await db.query(
    `INSERT INTO mission_outbox_events (
       tenant_id, care_mission_id, mission_event_id, event_type, visibility_scope, payload
     ) VALUES ($1,$2,$3,$4,'CARE_TEAM',$5::jsonb)`,
    [input.tenantId, input.missionId, eventId, input.eventType, JSON.stringify(input.payload)]
  );
  await enqueueDomainEvent(db, {
    eventId,
    tenantId: input.tenantId,
    eventType: 'mission.event.recorded',
    channelScope: 'MISSION',
    visibilityScope: 'CARE_TEAM',
    careMissionId: input.missionId,
    payload: {
      missionId: input.missionId,
      eventType: input.eventType,
      reason: input.reason,
      ...input.payload,
    },
    isSimulated: false,
    occurredAt: nowIso,
  });

  await db.query(
    `INSERT INTO audit_events (
       tenant_id, actor_user_id, actor_role, organization_id, action,
       entity_type, entity_id, new_state_ref, reason, source, event_timestamp
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,'API',$10)`,
    [
      input.tenantId,
      input.actorUserId,
      input.actorRole,
      input.organizationId,
      input.auditAction,
      input.entityType,
      input.entityId,
      JSON.stringify(input.payload),
      input.reason,
      nowIso,
    ]
  );

  // In-app notifications for counterpart participants on the same mission
  if (input.notifyRole && input.notifyTitle && input.notifyBody) {
    const recipientIds: string[] = [];
    if (input.notifyRole === 'CLINICIAN') {
      const r = await db.query<{ user_id: string }>(
        `SELECT DISTINCT user_id FROM mission_participants
         WHERE care_mission_id = $1 AND participant_role = 'CLINICIAN' AND user_id IS NOT NULL`,
        [input.missionId]
      );
      for (const row of r.rows) recipientIds.push(row.user_id);
    } else {
      const r = await db.query<{ user_id: string }>(
        `SELECT DISTINCT m.user_id
         FROM ambulance_assignments aa
         JOIN ambulance_crews ac ON ac.ambulance_id = aa.ambulance_id
         JOIN crew_members m ON m.crew_id = ac.id
         WHERE aa.care_mission_id = $1 AND m.user_id IS NOT NULL`,
        [input.missionId]
      );
      for (const row of r.rows) recipientIds.push(row.user_id);
    }

    for (const uid of recipientIds) {
      if (uid === input.actorUserId) continue;
      await db.query(
        `INSERT INTO notification_records (
           tenant_id, recipient_user_id, care_mission_id, channel, event_type,
           title, body, is_read, created_at
         ) VALUES ($1,$2,$3,'IN_APP',$4,$5,$6,FALSE,$7)`,
        [
          input.tenantId,
          uid,
          input.missionId,
          input.eventType,
          input.notifyTitle,
          input.notifyBody,
          nowIso,
        ]
      );
    }
  }

  missionOutboxBus.publish({
    tenantId: input.tenantId,
    missionId: input.missionId,
    eventId,
    eventType: input.eventType,
    visibilityScope: 'CARE_TEAM',
    occurredAt: nowIso,
  });

  return { deduplicated: false, eventId };
}

async function loadAuthoritativePacket(
  db: DatabaseClient,
  missionId: string
) {
  const refRes = await db.query<{
    id: string;
    attempt_sequence: number;
    status: string;
    required_capability_code: string;
    clinical_priority_basis: string;
    current_packet_version: number;
    version_number: number;
    created_at: string;
    updated_at: string;
    receiving_hospital_name: string | null;
    packet_id: string | null;
    latest_version_number: number | null;
  }>(
    `SELECT rr.id, rr.attempt_sequence, rr.status, rr.required_capability_code,
            rr.clinical_priority_basis, rr.current_packet_version, rr.version_number,
            rr.created_at, rr.updated_at, rh.name AS receiving_hospital_name,
            rp.id AS packet_id, rp.latest_version_number
     FROM referral_requests rr
     LEFT JOIN referral_packets rp ON rp.referral_request_id = rr.id
     LEFT JOIN hospitals rh ON rh.id = rr.receiving_hospital_id
     WHERE rr.care_mission_id = $1
     ORDER BY
       CASE WHEN rr.status IN ('ACCEPTED','HANDOVER_ACKNOWLEDGED') THEN 0
            WHEN rr.status IN ('PENDING','NEEDS_CLARIFICATION','DRAFT','SUBMITTED') THEN 1
            ELSE 2 END,
       rr.updated_at DESC
     LIMIT 1`,
    [missionId]
  );

  const ref = refRes.rows[0] ?? null;

  const [cliniciansRes, versionsRes, reviewsRes, clarificationsRes, notesRes] = await Promise.all([
    db.query<{ user_id: string; display_name: string; organization_name: string }>(
      `SELECT DISTINCT mp.user_id, u.display_name, o.name AS organization_name
       FROM mission_participants mp
       JOIN users u ON u.id = mp.user_id
       JOIN organizations o ON o.id = mp.organization_id
       WHERE mp.care_mission_id = $1 AND mp.participant_role = 'CLINICIAN'`,
      [missionId]
    ),
    ref?.packet_id
      ? db.query<{
          id: string;
          version_number: number;
          information_provenance: string;
          summary_payload: Record<string, unknown>;
          change_reason: string;
          requires_reacknowledgement: boolean;
          created_at: string;
          author_name: string | null;
        }>(
          `SELECT rpv.id, rpv.version_number, rpv.information_provenance,
                  rpv.summary_payload, rpv.change_reason, rpv.requires_reacknowledgement,
                  rpv.created_at, u.display_name AS author_name
           FROM referral_packet_versions rpv
           LEFT JOIN users u ON u.id = rpv.authored_by_user_id
           WHERE rpv.referral_packet_id = $1
           ORDER BY rpv.version_number DESC`,
          [ref.packet_id]
        )
      : Promise.resolve({ rows: [] }),
    ref?.packet_id
      ? db.query<{
          id: string;
          referral_packet_version_id: string;
          version_number: number;
          review_outcome: string;
          review_note: string | null;
          reviewed_at: string;
          reviewer_name: string;
        }>(
          `SELECT rrr.id, rrr.referral_packet_version_id, rpv.version_number,
                  rrr.review_outcome, rrr.review_note, rrr.reviewed_at,
                  u.display_name AS reviewer_name
           FROM referral_review_records rrr
           JOIN referral_packet_versions rpv ON rpv.id = rrr.referral_packet_version_id
           JOIN users u ON u.id = rrr.reviewer_user_id
           WHERE rpv.referral_packet_id = $1
           ORDER BY rrr.reviewed_at DESC`,
          [ref.packet_id]
        )
      : Promise.resolve({ rows: [] }),
    ref
      ? db.query<{
          id: string;
          question: string;
          response_text: string | null;
          status: string;
          requested_at: string;
          responded_at: string | null;
          requester_name: string;
          responder_name: string | null;
        }>(
          `SELECT rc.id, rc.question, rc.response_text, rc.status,
                  rc.requested_at, rc.responded_at,
                  req_u.display_name AS requester_name,
                  resp_u.display_name AS responder_name
           FROM referral_clarifications rc
           JOIN users req_u ON req_u.id = rc.requested_by_user_id
           LEFT JOIN users resp_u ON resp_u.id = rc.responded_by_user_id
           WHERE rc.referral_request_id = $1
           ORDER BY rc.requested_at DESC`,
          [ref.id]
        )
      : Promise.resolve({ rows: [] }),
    db.query(
      `SELECT mn.id, mn.visibility_scope, mn.body, mn.created_at, u.display_name AS author_name
       FROM mission_notes mn
       JOIN users u ON u.id = mn.author_user_id
       WHERE mn.care_mission_id = $1
         AND mn.visibility_scope IN ('CARE_TEAM', 'PATIENT_VISIBLE')
       ORDER BY mn.created_at DESC
       LIMIT 30`,
      [missionId]
    ),
  ]);

  const latestVersion = versionsRes.rows[0] ?? null;
  const latestReview = reviewsRes.rows[0] ?? null;
  const openClarifications = clarificationsRes.rows.filter((c) => c.status === 'OPEN').length;
  const answeredClarifications = clarificationsRes.rows.filter((c) => c.status === 'ANSWERED').length;
  const packetStage = deriveCanonicalPacketStage({
    hasPacket: Boolean(ref?.packet_id),
    referralStatus: ref?.status ?? null,
    latestProvenance: latestVersion?.information_provenance ?? null,
    latestReviewOutcome: latestReview?.review_outcome ?? null,
    openClarifications,
    answeredClarifications,
  });

  const payload = latestVersion?.summary_payload ?? {};
  const missingFields: string[] = [];
  if (!payload['observations'] && !payload['summary']) missingFields.push('Crew field observations');
  if (!payload['manualVitals']) missingFields.push('Vital signs (no monitor or manual reading)');
  if (!payload['allergiesReported']) missingFields.push('Allergies reported (do not assume negative)');
  if (!payload['medicalHistoryReported']) missingFields.push('Relevant medical history');
  if (openClarifications > 0) missingFields.push(`${openClarifications} unanswered clarification request(s)`);
  if (latestReview?.review_outcome !== 'APPROVED') missingFields.push('Clinician packet review');

  return {
    packetStage,
    isClosed: ref ? CLOSED_REFERRAL_STATUSES.has(ref.status) : false,
    referralRequest: ref,
    assignedClinicians: cliniciansRes.rows,
    versions: versionsRes.rows,
    reviews: reviewsRes.rows,
    clarifications: clarificationsRes.rows,
    notes: notesRes.rows,
    openClarificationsCount: openClarifications,
    handoverReadiness: {
      isComplete: Boolean(ref?.packet_id) && missingFields.length === 0,
      missingFields,
      disclaimer:
        'Packet submission does not imply hospital acceptance or completed patient handover.',
    },
  };
}

export const coordinationRouter = Router();
coordinationRouter.use(requireAuth, requireRoles('AMBULANCE_CREW', 'CLINICIAN'));
coordinationRouter.param('missionId', validateUuidParam('missionId'));
coordinationRouter.param('clarificationId', validateUuidParam('clarificationId'));

// GET /api/v1/coordination/missions/:missionId/packet
coordinationRouter.get('/missions/:missionId/packet', async (req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const mission = await assertMissionCoordinationAccess(
    db,
    principal,
    String(req.params['missionId'] ?? '')
  );

  const packetData = await loadAuthoritativePacket(db, mission.missionId);
  sendSuccess(res, 200, {
    mission: {
      id: mission.missionId,
      missionCode: mission.missionCode,
      currentState: mission.missionState,
      patientRefCode: mission.patientRefCode,
      patientDisplayName: mission.patientDisplayName,
      preferredLanguage: mission.preferredLanguage,
    },
    ...packetData,
  });
});

// POST /api/v1/coordination/missions/:missionId/packet/submit — AMBULANCE_CREW ONLY
coordinationRouter.post(
  '/missions/:missionId/packet/submit',
  requireCsrf,
  requireRoles('AMBULANCE_CREW'),
  validateRequest({ body: SubmitClinicalPacketSchema }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const mission = await assertMissionCoordinationAccess(
      db,
      principal,
      String(req.params['missionId'] ?? '')
    );

    if (req.body.idempotencyKey) {
      const dup = await db.query<{ id: string }>(
        `SELECT id FROM mission_events
         WHERE care_mission_id = $1 AND idempotency_key = $2
         LIMIT 1`,
        [mission.missionId, req.body.idempotencyKey]
      );
      if (dup.rows[0]) {
        const current = await loadAuthoritativePacket(db, mission.missionId);
        sendSuccess(res, 200, { deduplicated: true, ...current });
        return;
      }
    }

    const existing = await loadAuthoritativePacket(db, mission.missionId);
    if (existing.isClosed) {
      throw new AppError({
        statusCode: 409,
        code: 'PACKET_CLOSED',
        message: 'This clinical packet is closed and cannot be modified without an authorized reopening workflow.',
      });
    }

    const currentVer = existing.referralRequest?.current_packet_version ?? 0;
    if (
      typeof req.body.expectedPacketVersion === 'number' &&
      req.body.expectedPacketVersion !== currentVer
    ) {
      throw new AppError({
        statusCode: 409,
        code: 'VERSION_CONFLICT',
        message: `Packet version mismatch (expected v${req.body.expectedPacketVersion}, current v${currentVer}). Refresh and retry.`,
      });
    }

    const nowIso = new Date().toISOString();
    const summaryPayload: Record<string, unknown> = {
      entrySource: 'AMBULANCE_CREW',
      authorDisplayName: principal.displayName,
      summary: req.body.observations,
      observations: req.body.observations,
      patientReportedInfo: req.body.patientReportedInfo ?? null,
      allergiesReported: req.body.allergiesReported ?? null,
      medicalHistoryReported: req.body.medicalHistoryReported ?? null,
      handoverNotes: req.body.handoverNotes ?? null,
      manualVitals: req.body.manualVitals
        ? {
            ...req.body.manualVitals,
            source: 'MANUAL_CREW_RECORDED',
            verified: false,
            recordedAt: req.body.manualVitals.recordedAt ?? nowIso,
          }
        : null,
      submittedAt: nowIso,
    };

    let referralId = existing.referralRequest?.id ?? null;
    let packetId = existing.referralRequest?.packet_id ?? null;
    let nextVersion = currentVer + 1;
    let isFirst = false;

    if (!referralId || !packetId) {
      isFirst = true;
      nextVersion = 1;
      const orgId = mission.assignedOrganizationId ?? principal.memberships[0]?.organizationId;
      if (!orgId) {
        throw new AppError({
          statusCode: 400,
          code: 'ORG_MISSING',
          message: 'Sending organization could not be resolved for this unit.',
        });
      }
      const maxSeqRes = await db.query<{ max_seq: string | null }>(
        `SELECT MAX(attempt_sequence)::text AS max_seq
         FROM referral_requests WHERE care_mission_id = $1`,
        [mission.missionId]
      );
      const nextSeq = Number(maxSeqRes.rows[0]?.max_seq ?? '0') + 1;

      const rrIns = await db.query<{ id: string }>(
        `INSERT INTO referral_requests (
           care_mission_id, sending_organization_id, created_by_user_id,
           required_capability_code, clinical_priority_basis,
           attempt_sequence, status, current_packet_version, version_number,
           created_at, updated_at
         ) VALUES ($1,$2,$3,'EMERGENCY_CARE',$4,$5,'PENDING',1,1,$6,$6)
         RETURNING id`,
        [
          mission.missionId,
          orgId,
          principal.userId,
          req.body.observations.slice(0, 300),
          nextSeq,
          nowIso,
        ]
      );
      referralId = rrIns.rows[0]!.id;

      const rpIns = await db.query<{ id: string }>(
        `INSERT INTO referral_packets (referral_request_id, care_mission_id, latest_version_number, created_at)
         VALUES ($1,$2,1,$3)
         RETURNING id`,
        [referralId, mission.missionId, nowIso]
      );
      packetId = rpIns.rows[0]!.id;
    } else {
      await db.query(
        `UPDATE referral_requests
         SET current_packet_version = $2,
             version_number = version_number + 1,
             updated_at = $3
         WHERE id = $1`,
        [referralId, nextVersion, nowIso]
      );
      await db.query(
        `UPDATE referral_packets SET latest_version_number = $2 WHERE id = $1`,
        [packetId, nextVersion]
      );
    }

    await db.query(
      `INSERT INTO referral_packet_versions (
         referral_packet_id, version_number, information_provenance,
         authored_by_user_id, summary_payload, change_reason,
         requires_reacknowledgement, created_at
       ) VALUES ($1,$2,'AUTHORIZED_SOURCE',$3,$4::jsonb,$5,TRUE,$6)`,
      [
        packetId,
        nextVersion,
        principal.userId,
        JSON.stringify(summaryPayload),
        req.body.changeReason,
        nowIso,
      ]
    );

    const eventType = isFirst ? 'clinical_packet_submitted' : 'clinical_packet_updated_by_crew';
    await emitCoordinationEvent(db, {
      tenantId: mission.tenantId,
      missionId: mission.missionId,
      eventType,
      actorUserId: principal.userId,
      actorRole: 'AMBULANCE_CREW',
      organizationId: mission.assignedOrganizationId,
      reason: req.body.changeReason,
      payload: {
        referralId,
        packetId,
        versionNumber: nextVersion,
        entrySource: 'AMBULANCE_CREW',
        hasManualVitals: Boolean(req.body.manualVitals),
      },
      idempotencyKey: req.body.idempotencyKey,
      auditAction: isFirst ? 'CLINICAL_PACKET_CREATED' : 'CLINICAL_PACKET_VERSIONED_BY_CREW',
      entityType: 'referral_packets',
      entityId: packetId,
      notifyRole: 'CLINICIAN',
      notifyTitle: isFirst
        ? `New clinical packet on ${mission.missionCode}`
        : `Packet updated (v${nextVersion}) on ${mission.missionCode}`,
      notifyBody: `Ambulance crew submitted field observations (${req.body.changeReason}). Review pending.`,
    });

    const refreshed = await loadAuthoritativePacket(db, mission.missionId);
    sendSuccess(res, isFirst ? 201 : 200, {
      deduplicated: false,
      notice: 'Clinical packet recorded. Packet submission does not imply hospital acceptance or completed handover.',
      ...refreshed,
    });
  }
);

// POST /api/v1/coordination/missions/:missionId/clarifications — CLINICIAN ONLY
coordinationRouter.post(
  '/missions/:missionId/clarifications',
  requireCsrf,
  requireRoles('CLINICIAN'),
  validateRequest({ body: RequestClarificationSchema }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    if (!hasClinicianReviewPerm(principal.permissions)) {
      throw new AppError({
        statusCode: 403,
        code: 'CLINICIAN_REVIEW_PERMISSION_DENIED',
        message: 'Requires referral.review permission.',
      });
    }

    const mission = await assertMissionCoordinationAccess(
      db,
      principal,
      String(req.params['missionId'] ?? '')
    );
    const existing = await loadAuthoritativePacket(db, mission.missionId);
    if (!existing.referralRequest) {
      throw new AppError({
        statusCode: 404,
        code: 'PACKET_NOT_FOUND',
        message: 'No clinical packet has been submitted for this mission yet.',
      });
    }
    if (existing.isClosed) {
      throw new AppError({
        statusCode: 409,
        code: 'PACKET_CLOSED',
        message: 'Cannot request clarification on a closed packet.',
      });
    }

    const nowIso = new Date().toISOString();
    const taggedQuestion = `[${req.body.category}] ${req.body.question}`;
    const ins = await db.query<{
      id: string;
      question: string;
      status: string;
      requested_at: string;
    }>(
      `INSERT INTO referral_clarifications (
         referral_request_id, requested_by_user_id, question, status, requested_at
       ) VALUES ($1,$2,$3,'OPEN',$4)
       RETURNING id, question, status, requested_at`,
      [existing.referralRequest.id, principal.userId, taggedQuestion, nowIso]
    );
    const clarRow = ins.rows[0]!;

    if (['DRAFT', 'SUBMITTED', 'PENDING'].includes(existing.referralRequest.status)) {
      await db.query(
        `UPDATE referral_requests
         SET status = 'NEEDS_CLARIFICATION',
             version_number = version_number + 1,
             updated_at = $2
         WHERE id = $1`,
        [existing.referralRequest.id, nowIso]
      );
    }

    await emitCoordinationEvent(db, {
      tenantId: mission.tenantId,
      missionId: mission.missionId,
      eventType: 'clarification_requested',
      actorUserId: principal.userId,
      actorRole: 'CLINICIAN',
      organizationId: mission.assignedOrganizationId,
      reason: `Clinician requested clarification (${req.body.category}).`,
      payload: {
        referralId: existing.referralRequest.id,
        clarificationId: clarRow.id,
        category: req.body.category,
      },
      auditAction: 'CLARIFICATION_REQUESTED',
      entityType: 'referral_clarifications',
      entityId: clarRow.id,
      notifyRole: 'AMBULANCE_CREW',
      notifyTitle: `Clarification requested on ${mission.missionCode}`,
      notifyBody: `${req.body.question.slice(0, 140)}`,
    });

    const refreshed = await loadAuthoritativePacket(db, mission.missionId);
    sendSuccess(res, 201, { clarification: clarRow, ...refreshed });
  }
);

// POST /api/v1/coordination/missions/:missionId/clarifications/:clarificationId/respond — AMBULANCE_CREW ONLY
coordinationRouter.post(
  '/missions/:missionId/clarifications/:clarificationId/respond',
  requireCsrf,
  requireRoles('AMBULANCE_CREW'),
  validateRequest({ body: RespondClarificationSchema }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const mission = await assertMissionCoordinationAccess(
      db,
      principal,
      String(req.params['missionId'] ?? '')
    );
    const clarId = String(req.params['clarificationId'] ?? '');

    const existing = await loadAuthoritativePacket(db, mission.missionId);
    if (!existing.referralRequest || !existing.referralRequest.packet_id) {
      throw new AppError({
        statusCode: 404,
        code: 'PACKET_NOT_FOUND',
        message: 'No clinical packet exists for this mission.',
      });
    }
    if (existing.isClosed) {
      throw new AppError({
        statusCode: 409,
        code: 'PACKET_CLOSED',
        message: 'Cannot respond to a clarification on a closed packet.',
      });
    }

    const currentVer = existing.referralRequest.current_packet_version;
    if (
      typeof req.body.expectedPacketVersion === 'number' &&
      req.body.expectedPacketVersion !== currentVer
    ) {
      throw new AppError({
        statusCode: 409,
        code: 'VERSION_CONFLICT',
        message: `Packet version mismatch (expected v${req.body.expectedPacketVersion}, current v${currentVer}).`,
      });
    }

    const nowIso = new Date().toISOString();
    const updatedClar = await db.query<{ id: string; question: string; status: string }>(
      `UPDATE referral_clarifications
       SET response_text = $2,
           responded_by_user_id = $3,
           status = 'ANSWERED',
           responded_at = $4
       WHERE id = $1
         AND referral_request_id = $5
         AND status = 'OPEN'
       RETURNING id, question, status`,
      [clarId, req.body.responseText, principal.userId, nowIso, existing.referralRequest.id]
    );
    if (!updatedClar.rows[0]) {
      throw new AppError({
        statusCode: 404,
        code: 'CLARIFICATION_NOT_OPEN',
        message: 'Open clarification request not found on this mission packet.',
      });
    }

    // Append immutable packet version preserving prior clinician & crew history
    const latestPayload = existing.versions[0]?.summary_payload ?? {};
    const nextVersion = currentVer + 1;
    const newPayload = {
      ...latestPayload,
      entrySource: 'AMBULANCE_CREW',
      authorDisplayName: principal.displayName,
      observations: req.body.observationsUpdate ?? latestPayload['observations'] ?? latestPayload['summary'] ?? '',
      summary: req.body.observationsUpdate ?? latestPayload['summary'] ?? '',
      latestClarificationResponse: {
        clarificationId: clarId,
        responseText: req.body.responseText,
        respondedAt: nowIso,
        respondedBy: principal.displayName,
      },
    };

    await db.query(
      `INSERT INTO referral_packet_versions (
         referral_packet_id, version_number, information_provenance,
         authored_by_user_id, summary_payload, change_reason,
         requires_reacknowledgement, created_at
       ) VALUES ($1,$2,'AUTHORIZED_SOURCE',$3,$4::jsonb,$5,TRUE,$6)`,
      [
        existing.referralRequest.packet_id,
        nextVersion,
        principal.userId,
        JSON.stringify(newPayload),
        `Crew clarification response (re: ${clarId.slice(0, 8)})`,
        nowIso,
      ]
    );

    const remainingOpen = await db.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM referral_clarifications
       WHERE referral_request_id = $1 AND status = 'OPEN'`,
      [existing.referralRequest.id]
    );
    const openLeft = Number(remainingOpen.rows[0]?.cnt ?? '0');

    await db.query(
      `UPDATE referral_requests
       SET current_packet_version = $2,
           status = CASE WHEN $3 = 0 AND status = 'NEEDS_CLARIFICATION' THEN 'PENDING' ELSE status END,
           version_number = version_number + 1,
           updated_at = $4
       WHERE id = $1`,
      [existing.referralRequest.id, nextVersion, openLeft, nowIso]
    );
    await db.query(
      `UPDATE referral_packets SET latest_version_number = $2 WHERE id = $1`,
      [existing.referralRequest.packet_id, nextVersion]
    );

    await emitCoordinationEvent(db, {
      tenantId: mission.tenantId,
      missionId: mission.missionId,
      eventType: 'crew_clarification_submitted',
      actorUserId: principal.userId,
      actorRole: 'AMBULANCE_CREW',
      organizationId: mission.assignedOrganizationId,
      reason: 'Ambulance crew responded to clinician clarification request.',
      payload: {
        referralId: existing.referralRequest.id,
        clarificationId: clarId,
        versionNumber: nextVersion,
        remainingOpenClarifications: openLeft,
      },
      idempotencyKey: req.body.idempotencyKey,
      auditAction: 'CLARIFICATION_ANSWERED_BY_CREW',
      entityType: 'referral_clarifications',
      entityId: clarId,
      notifyRole: 'CLINICIAN',
      notifyTitle: `Clarification answered on ${mission.missionCode}`,
      notifyBody: `Crew updated packet to v${nextVersion}. Ready for clinician review.`,
    });

    const refreshed = await loadAuthoritativePacket(db, mission.missionId);
    sendSuccess(res, 200, { ...refreshed });
  }
);

// POST /api/v1/coordination/missions/:missionId/review — CLINICIAN ONLY
coordinationRouter.post(
  '/missions/:missionId/review',
  requireCsrf,
  requireRoles('CLINICIAN'),
  validateRequest({ body: ReviewPacketSchema }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    if (!hasClinicianReviewPerm(principal.permissions)) {
      throw new AppError({
        statusCode: 403,
        code: 'CLINICIAN_REVIEW_PERMISSION_DENIED',
        message: 'Requires referral.review permission.',
      });
    }

    const mission = await assertMissionCoordinationAccess(
      db,
      principal,
      String(req.params['missionId'] ?? '')
    );
    const existing = await loadAuthoritativePacket(db, mission.missionId);
    if (!existing.referralRequest || !existing.referralRequest.packet_id) {
      throw new AppError({
        statusCode: 404,
        code: 'PACKET_NOT_FOUND',
        message: 'No clinical packet exists for this mission.',
      });
    }
    if (existing.isClosed) {
      throw new AppError({
        statusCode: 409,
        code: 'PACKET_CLOSED',
        message: 'Closed packets cannot be reviewed again without authorized reopening.',
      });
    }

    const currentVer = existing.referralRequest.current_packet_version;
    if (
      typeof req.body.expectedPacketVersion === 'number' &&
      req.body.expectedPacketVersion !== currentVer
    ) {
      throw new AppError({
        statusCode: 409,
        code: 'VERSION_CONFLICT',
        message: `Packet changed (expected v${req.body.expectedPacketVersion}, current v${currentVer}). Refresh before submitting review.`,
      });
    }

    const targetVerNum = req.body.packetVersionNumber ?? currentVer;
    const targetVerRes = await db.query<{ id: string }>(
      `SELECT id FROM referral_packet_versions
       WHERE referral_packet_id = $1 AND version_number = $2
       LIMIT 1`,
      [existing.referralRequest.packet_id, targetVerNum]
    );
    const targetVerId = targetVerRes.rows[0]?.id;
    if (!targetVerId) {
      throw new AppError({
        statusCode: 404,
        code: 'PACKET_VERSION_NOT_FOUND',
        message: `Packet version v${targetVerNum} not found.`,
      });
    }

    const nowIso = new Date().toISOString();
    const revRes = await db.query<{ id: string; review_outcome: string; reviewed_at: string }>(
      `INSERT INTO referral_review_records (
         referral_packet_version_id, reviewer_user_id, review_outcome, review_note, reviewed_at
       ) VALUES ($1,$2,$3,$4,$5)
       RETURNING id, review_outcome, reviewed_at`,
      [targetVerId, principal.userId, req.body.outcome, req.body.reviewNote, nowIso]
    );
    const revRow = revRes.rows[0]!;

    await emitCoordinationEvent(db, {
      tenantId: mission.tenantId,
      missionId: mission.missionId,
      eventType:
        req.body.outcome === 'AWAITING_REVIEW'
          ? 'clinician_review_started'
          : 'clinical_packet_reviewed',
      actorUserId: principal.userId,
      actorRole: 'CLINICIAN',
      organizationId: mission.assignedOrganizationId,
      reason: `Clinician recorded review outcome: ${req.body.outcome}`,
      payload: {
        referralId: existing.referralRequest.id,
        packetVersionNumber: targetVerNum,
        reviewOutcome: req.body.outcome,
        doesNotChangeDispatchState: true,
        doesNotAcceptHospitalReferral: true,
      },
      auditAction: 'CLINICAL_PACKET_REVIEWED',
      entityType: 'referral_review_records',
      entityId: revRow.id,
      notifyRole: 'AMBULANCE_CREW',
      notifyTitle: `Clinician review: ${req.body.outcome} (${mission.missionCode})`,
      notifyBody: req.body.reviewNote.slice(0, 140),
    });

    const refreshed = await loadAuthoritativePacket(db, mission.missionId);
    sendSuccess(res, 201, {
      review: { ...revRow, version_number: targetVerNum, reviewer_name: principal.displayName },
      notice:
        'Clinician review recorded. This does not change dispatch state or count as receiving hospital acceptance.',
      ...refreshed,
    });
  }
);
