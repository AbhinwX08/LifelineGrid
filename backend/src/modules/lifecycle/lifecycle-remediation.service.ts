import crypto from 'node:crypto';
import type { DatabaseClient } from '../../config/database.js';
import { AppError, Errors } from '../../common/errors/app-error.js';
import type { AuthenticatedPrincipal } from '../../common/types/roles.js';
import {
  acquireIdempotencyLock,
  computeRequestFingerprint,
  lookupIdempotencyRecord,
  recordIdempotencyKey,
} from '../../common/idempotency/idempotency.js';
import { enqueueDomainEvent } from '../events/domain-outbox.service.js';
import { dispatchInAppNotifications } from '../referrals/referral-notification.service.js';
import { canTransitionReferral, type ReferralStatus } from '../referrals/referral.types.js';
import {
  assertAndApplyMissionTransition,
  assertMissionNotTerminal,
  lockMissionForUpdate,
} from '../missions/mission-transition.helper.js';

export const CANCELLATION_REASON_CODES = [
  'ASSISTANCE_NO_LONGER_NEEDED',
  'ACCIDENTAL_REQUEST',
  'DUPLICATE_REQUEST',
  'ALTERNATIVE_TRANSPORT',
  'PATIENT_RECOVERED',
  'SAFETY_CONCERN',
  'OTHER',
] as const;
export type CancellationReasonCode = (typeof CANCELLATION_REASON_CODES)[number];

export const WITHDRAWAL_REASON_CODES = [
  'EMERGENCY_CAPACITY_LOSS',
  'CRITICAL_EQUIPMENT_FAILURE',
  'SPECIALIST_UNAVAILABLE',
  'FACILITY_DIVERSION',
  'SAFETY_INCIDENT',
  'WRONG_ACCEPTANCE',
  'OTHER',
] as const;
export type WithdrawalReasonCode = (typeof WITHDRAWAL_REASON_CODES)[number];

export const HANDOVER_REVIEW_STATUSES = [
  'RECEIVED',
  'ACCEPTED',
  'RETURNED_FOR_CLARIFICATION',
  'REJECTED',
  'SUPERSEDED',
] as const;
export type HandoverReviewStatus = (typeof HANDOVER_REVIEW_STATUSES)[number];

export const ENCOUNTER_DISPOSITION_CODES = [
  'DISCHARGED_HOME',
  'TRANSFERRED_INPATIENT',
  'TRANSFERRED_EXTERNAL',
  'LEFT_AGAINST_ADVICE',
  'DECEASED',
  'OTHER',
] as const;
export type EncounterDispositionCode = (typeof ENCOUNTER_DISPOSITION_CODES)[number];

const COMMITTED_MISSION_STATES = new Set<string>([
  'EN_ROUTE_TO_HOSPITAL',
  'EN_ROUTE_TO_FACILITY',
  'TRANSPORTING',
  'ARRIVED_AT_HOSPITAL',
  'ARRIVED_AT_FACILITY',
  'AT_RECEIVING_FACILITY',
  'HANDOVER_IN_PROGRESS',
  'HANDOVER_PENDING',
  'HANDED_OVER',
  'HANDOVER_COMPLETE',
  'HANDOVER_COMPLETED',
]);

async function runInTx<T>(db: DatabaseClient, fn: (tx: DatabaseClient) => Promise<T>): Promise<T> {
  return db.engine === 'postgres' ? db.withTransaction(fn) : fn(db);
}

async function writeAuditEvent(
  tx: DatabaseClient,
  input: {
    tenantId: string;
    actorUserId: string;
    actorRole: string;
    organizationId?: string | null;
    action: string;
    entityType: string;
    entityId: string;
    previousState?: Record<string, unknown> | null;
    newState?: Record<string, unknown> | null;
    reason?: string | null;
    source?: string;
    occurredAt: string;
  }
): Promise<void> {
  await tx.query(
    `INSERT INTO audit_events (
       tenant_id, actor_user_id, actor_role, organization_id,
       action, entity_type, entity_id,
       previous_state_ref, new_state_ref, reason, source, event_timestamp
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9::jsonb,$10,$11,$12)`,
    [
      input.tenantId,
      input.actorUserId,
      input.actorRole,
      input.organizationId ?? null,
      input.action,
      input.entityType,
      input.entityId,
      input.previousState ? JSON.stringify(input.previousState) : null,
      input.newState ? JSON.stringify(input.newState) : null,
      input.reason ?? null,
      input.source ?? 'LIFECYCLE_REMEDIATION',
      input.occurredAt,
    ]
  );
}

async function findRoleUsers(
  tx: DatabaseClient,
  tenantId: string,
  roleCode: 'DISPATCHER' | 'ADMIN'
): Promise<string[]> {
  const res = await tx.query<{ id: string }>(
    `SELECT DISTINCT u.id
     FROM users u
     JOIN user_roles ur ON ur.user_id = u.id
     JOIN roles r ON r.id = ur.role_id
     WHERE u.tenant_id = $1 AND r.code = $2 AND u.status = 'ACTIVE'`,
    [tenantId, roleCode]
  );
  return res.rows.map((r) => r.id);
}

async function isMissionOperationallyCommitted(
  tx: DatabaseClient,
  missionId: string,
  missionState: string
): Promise<{ committed: boolean; reasons: string[] }> {
  const reasons: string[] = [];
  if (COMMITTED_MISSION_STATES.has(missionState)) {
    reasons.push(`Mission state is ${missionState}`);
  }
  const activeHandover = await tx.query<{ id: string }>(
    `SELECT id FROM referral_handover_records WHERE care_mission_id = $1 LIMIT 1`,
    [missionId]
  );
  if (activeHandover.rows.length > 0) {
    reasons.push('Handover record already exists');
  }
  const admittedBed = await tx.query<{ id: string }>(
    `SELECT id FROM hospital_bed_reservations WHERE care_mission_id = $1 AND status = 'ADMITTED' LIMIT 1`,
    [missionId]
  );
  if (admittedBed.rows.length > 0) {
    reasons.push('Patient has an active ADMITTED hospital bed reservation');
  }
  const activeTransportCrew = await tx.query<{ id: string }>(
    `SELECT id FROM ambulance_assignments
     WHERE care_mission_id = $1 AND assignment_status IN ('AT_PICKUP','TRANSPORTING','AT_HOSPITAL')
     LIMIT 1`,
    [missionId]
  );
  if (activeTransportCrew.rows.length > 0) {
    reasons.push('Ambulance crew is at pickup, transporting, or at hospital');
  }
  return { committed: reasons.length > 0, reasons };
}

// =============================================================================
// L1: PATIENT CANCELLATION REQUEST & DISPATCHER REVIEW
// =============================================================================

export async function requestMissionCancellation(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  missionId: string,
  input: {
    reasonCode: CancellationReasonCode;
    reasonDetail?: string;
    idempotencyKey?: string;
    reviewSlaMinutes?: number;
  }
) {
  if (principal.role !== 'PATIENT') {
    throw Errors.forbidden('Only the owning patient may submit a patient cancellation request.');
  }

  return runInTx(db, async (tx) => {
    const now = new Date();
    const nowIso = now.toISOString();
    const requestHash = computeRequestFingerprint({
      missionId,
      reasonCode: input.reasonCode,
      reasonDetail: input.reasonDetail ?? null,
    });

    if (input.idempotencyKey) {
      await acquireIdempotencyLock(tx, principal.tenantId, input.idempotencyKey);
      const cached = await lookupIdempotencyRecord(tx, {
        tenantId: principal.tenantId,
        key: input.idempotencyKey,
        expectedScope: 'L1_CANCEL_REQUEST',
        actorUserId: principal.userId,
        requestHash,
      });
      if (cached.hit && cached.resultEntityId) {
        const existing = await tx.query(
          `SELECT * FROM mission_cancellation_requests WHERE id = $1 AND tenant_id = $2`,
          [cached.resultEntityId, principal.tenantId]
        );
        if (existing.rows[0]) {
          return { request: existing.rows[0], deduplicated: true };
        }
      }
    }

    const mission = await lockMissionForUpdate(tx, missionId, principal.tenantId);

    // Ownership check (must be mission requester, linked patient profile, or participant).
    const ownCheck = await tx.query<{ id: string }>(
      `SELECT cm.id
       FROM care_missions cm
       LEFT JOIN emergency_requests er ON er.id = cm.emergency_request_id
       LEFT JOIN patient_profiles pp ON pp.id = cm.patient_profile_id
       LEFT JOIN mission_participants mp ON mp.care_mission_id = cm.id AND mp.user_id = $2
       WHERE cm.id = $1 AND cm.tenant_id = $3
         AND (er.requester_user_id = $2 OR pp.user_id = $2 OR mp.user_id = $2)
       LIMIT 1`,
      [missionId, principal.userId, principal.tenantId]
    );
    if (ownCheck.rows.length === 0) {
      throw Errors.forbidden('You do not own this Care Mission.');
    }

    assertMissionNotTerminal(mission.current_state);

    const activeRes = await tx.query<{ id: string; status: string }>(
      `SELECT id, status FROM mission_cancellation_requests
       WHERE care_mission_id = $1
         AND status IN ('PENDING_REVIEW', 'NEEDS_CLARIFICATION', 'ESCALATED')
       LIMIT 1`,
      [missionId]
    );
    if (activeRes.rows[0]) {
      throw new AppError({
        statusCode: 409,
        code: 'CANCELLATION_REQUEST_ALREADY_ACTIVE',
        message: `An active cancellation request (${activeRes.rows[0].status}) already exists for this Care Mission.`,
      });
    }

    const committed = await isMissionOperationallyCommitted(tx, missionId, mission.current_state);
    const slaMinutes = Math.min(Math.max(input.reviewSlaMinutes ?? 10, 1), 120);
    const dueAt = new Date(now.getTime() + slaMinutes * 60_000).toISOString();

    const ins = await tx.query<Record<string, unknown>>(
      `INSERT INTO mission_cancellation_requests (
         tenant_id, care_mission_id, requested_by_user_id, requested_by_role,
         reason_code, reason_detail, status, mission_state_at_request,
         operationally_committed, idempotency_key, due_at, created_at, updated_at
       ) VALUES ($1,$2,$3,$4,$5,$6,'PENDING_REVIEW',$7,$8,$9,$10,$11,$11)
       RETURNING *`,
      [
        principal.tenantId,
        missionId,
        principal.userId,
        principal.role,
        input.reasonCode,
        input.reasonDetail ?? null,
        mission.current_state,
        committed.committed,
        input.idempotencyKey ?? null,
        dueAt,
        nowIso,
      ]
    );
    const row = ins.rows[0]!;
    const requestId = String(row['id']);

    if (input.idempotencyKey) {
      await recordIdempotencyKey(tx, {
        tenantId: principal.tenantId,
        key: input.idempotencyKey,
        eventScope: 'L1_CANCEL_REQUEST',
        actorUserId: principal.userId,
        requestHash,
        resultEntityType: 'CANCELLATION_REQUEST',
        resultEntityId: requestId,
      });
    }

    await writeAuditEvent(tx, {
      tenantId: principal.tenantId,
      actorUserId: principal.userId,
      actorRole: principal.role,
      organizationId: principal.organizationId ?? null,
      action: 'PATIENT_CANCELLATION_REQUESTED',
      entityType: 'mission_cancellation_requests',
      entityId: requestId,
      newState: {
        careMissionId: missionId,
        reasonCode: input.reasonCode,
        operationallyCommitted: committed.committed,
        missionState: mission.current_state,
      },
      reason: input.reasonDetail ?? input.reasonCode,
      occurredAt: nowIso,
    });

    const dispatchers = await findRoleUsers(tx, principal.tenantId, 'DISPATCHER');
    if (dispatchers.length > 0) {
      await dispatchInAppNotifications(tx, {
        tenantId: principal.tenantId,
        careMissionId: missionId,
        recipientUserIds: dispatchers,
        eventType: 'mission.cancellation.requested',
        title: `Cancellation Requested — ${mission.mission_code}`,
        body: committed.committed
          ? `Patient requested cancellation (${input.reasonCode}). Mission is operationally committed; review carefully before deciding.`
          : `Patient requested cancellation (${input.reasonCode}). Pending dispatcher review.`,
        idempotencyBaseKey: `l1-cancel-req:${requestId}`,
      });
    }

    await enqueueDomainEvent(tx, {
      tenantId: principal.tenantId,
      eventType: 'mission.cancellation.requested',
      channelScope: 'MISSION',
      visibilityScope: 'PATIENT_VISIBLE',
      careMissionId: missionId,
      targetRole: 'DISPATCHER',
      payload: {
        requestId,
        missionCode: mission.mission_code,
        reasonCode: input.reasonCode,
        operationallyCommitted: committed.committed,
        dueAt,
      },
      isSimulated: false,
      occurredAt: nowIso,
    });

    return {
      request: row,
      operationallyCommitted: committed.committed,
      commitmentReasons: committed.reasons,
      deduplicated: false,
    };
  });
}

export async function listCancellationRequests(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  filters: { missionId?: string; status?: string; limit?: number } = {}
) {
  const limit = Math.min(Math.max(filters.limit ?? 50, 1), 200);
  const params: unknown[] = [principal.tenantId];
  const conditions: string[] = ['r.tenant_id = $1'];

  if (principal.role === 'PATIENT') {
    params.push(principal.userId);
    conditions.push(`r.requested_by_user_id = $${params.length}`);
  } else if (principal.role !== 'DISPATCHER' && principal.role !== 'ADMIN') {
    throw Errors.forbidden('You do not have permission to view cancellation requests.');
  }

  if (filters.missionId) {
    params.push(filters.missionId);
    conditions.push(`r.care_mission_id = $${params.length}`);
  }
  if (filters.status) {
    params.push(filters.status);
    conditions.push(`r.status = $${params.length}`);
  }

  params.push(limit);
  const res = await db.query(
    `SELECT r.*, cm.mission_code, cm.current_state AS current_mission_state,
            u.display_name AS requested_by_name
     FROM mission_cancellation_requests r
     JOIN care_missions cm ON cm.id = r.care_mission_id
     LEFT JOIN users u ON u.id = r.requested_by_user_id
     WHERE ${conditions.join(' AND ')}
     ORDER BY
       CASE WHEN r.status IN ('PENDING_REVIEW','ESCALATED','NEEDS_CLARIFICATION') THEN 0 ELSE 1 END,
       r.due_at ASC,
       r.created_at DESC
     LIMIT $${params.length}`,
    params
  );
  return res.rows;
}

export async function decideMissionCancellation(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  requestId: string,
  input: {
    decision: 'ACCEPT' | 'REJECT' | 'REQUEST_CLARIFICATION' | 'ESCALATE';
    dispatcherNote?: string;
    clarificationQuestion?: string;
    expectedVersion?: number;
    idempotencyKey?: string;
  }
) {
  if (principal.role !== 'DISPATCHER' && principal.role !== 'ADMIN') {
    throw Errors.forbidden('Only Dispatchers or Administrators may decide patient cancellation requests.');
  }
  if (input.decision === 'REJECT' && (!input.dispatcherNote || input.dispatcherNote.trim().length < 3)) {
    throw new AppError({
      statusCode: 400,
      code: 'REASON_REQUIRED',
      message: 'A clear dispatcherNote is required when rejecting a cancellation request.',
    });
  }
  if (
    input.decision === 'REQUEST_CLARIFICATION' &&
    (!input.clarificationQuestion || input.clarificationQuestion.trim().length < 5)
  ) {
    throw new AppError({
      statusCode: 400,
      code: 'CLARIFICATION_QUESTION_REQUIRED',
      message: 'A clarificationQuestion is required when requesting patient clarification.',
    });
  }

  return runInTx(db, async (tx) => {
    const nowIso = new Date().toISOString();
    const reqRes = await tx.query<{
      id: string;
      tenant_id: string;
      care_mission_id: string;
      requested_by_user_id: string;
      status: string;
      version_number: number;
      operationally_committed: boolean;
    }>(
      `SELECT id, tenant_id, care_mission_id, requested_by_user_id, status,
              version_number, operationally_committed
       FROM mission_cancellation_requests
       WHERE id = $1
       FOR UPDATE`,
      [requestId]
    );
    const reqRow = reqRes.rows[0];
    if (!reqRow || reqRow.tenant_id !== principal.tenantId) {
      throw Errors.notFound('Cancellation request not found.');
    }

    if (input.expectedVersion !== undefined && reqRow.version_number !== input.expectedVersion) {
      throw new AppError({
        statusCode: 409,
        code: 'VERSION_CONFLICT',
        message: 'This cancellation request was modified by another operator. Please refresh.',
      });
    }

    if (!['PENDING_REVIEW', 'NEEDS_CLARIFICATION', 'ESCALATED'].includes(reqRow.status)) {
      throw new AppError({
        statusCode: 409,
        code: 'REQUEST_ALREADY_DECIDED',
        message: `Cancellation request is already ${reqRow.status}.`,
      });
    }

    const mission = await lockMissionForUpdate(tx, reqRow.care_mission_id, principal.tenantId);
    const committed = await isMissionOperationallyCommitted(tx, mission.id, mission.current_state);

    let nextStatus: string;
    let nextMissionState = mission.current_state;
    let escalationId: string | null = null;

    if (input.decision === 'ACCEPT') {
      assertMissionNotTerminal(mission.current_state);
      if (committed.committed) {
        throw new AppError({
          statusCode: 409,
          code: 'MISSION_OPERATIONALLY_COMMITTED',
          message: `Cannot directly cancel committed mission (${committed.reasons.join('; ')}). Use ESCALATE for supervisor review or REJECT.`,
        });
      }

      // Safely transition mission via canonical engine (never silently drops history).
      const transition = await assertAndApplyMissionTransition(tx, {
        missionId: mission.id,
        principal,
        nextState: 'MISSION_CANCELLED',
        lockedMission: mission,
        reason: input.dispatcherNote ?? 'Authorized patient cancellation request accepted.',
        eventType: 'mission.cancelled.patient_request',
        source: 'L1_CANCELLATION_REVIEW',
        auditAction: 'MISSION_CANCELLED_BY_PATIENT_REQUEST',
        visibilityScope: 'PATIENT_VISIBLE',
        allowOrchestratedJump: true,
        idempotencyKey: input.idempotencyKey,
        occurredAt: nowIso,
      });
      nextMissionState = transition.currentState;

      // Release uncommitted ambulance assignments cleanly without deleting history.
      await tx.query(
        `UPDATE ambulance_assignments
         SET assignment_status = 'CANCELLED'
         WHERE care_mission_id = $1
           AND assignment_status IN ('OFFERED', 'ACCEPTED')`,
        [mission.id]
      );

      // Cancel uncommitted pending referrals cleanly without erasing prior decision rows.
      await tx.query(
        `UPDATE referral_requests
         SET status = 'CANCELLED',
             cancelled_by_user_id = $2,
             cancelled_at = $3,
             cancellation_reason = $4,
             version_number = version_number + 1
         WHERE care_mission_id = $1
           AND status IN ('DRAFT', 'SUBMITTED', 'PENDING', 'NEEDS_CLARIFICATION', 'CAPACITY_UNCONFIRMED')`,
        [mission.id, principal.userId, nowIso, input.dispatcherNote ?? 'Patient cancellation approved']
      );

      // Resolve any open cancellation escalations for this request.
      await tx.query(
        `UPDATE lifecycle_escalations
         SET escalation_status = 'RESOLVED', resolved_at = $2
         WHERE tenant_id = $1 AND entity_type = 'CANCELLATION_REQUEST'
           AND entity_id = $3 AND escalation_status IN ('OPEN', 'ACKNOWLEDGED')`,
        [principal.tenantId, nowIso, requestId]
      );

      nextStatus = 'ACCEPTED';
    } else if (input.decision === 'REJECT') {
      nextStatus = 'REJECTED';
      await tx.query(
        `UPDATE lifecycle_escalations
         SET escalation_status = 'RESOLVED', resolved_at = $2
         WHERE tenant_id = $1 AND entity_type = 'CANCELLATION_REQUEST'
           AND entity_id = $3 AND escalation_status IN ('OPEN', 'ACKNOWLEDGED')`,
        [principal.tenantId, nowIso, requestId]
      );
    } else if (input.decision === 'REQUEST_CLARIFICATION') {
      nextStatus = 'NEEDS_CLARIFICATION';
    } else {
      nextStatus = 'ESCALATED';
      const esc = await tx.query<{ id: string }>(
        `INSERT INTO lifecycle_escalations (
           tenant_id, entity_type, entity_id, care_mission_id,
           escalation_kind, severity, summary, detected_at
         ) VALUES ($1,'CANCELLATION_REQUEST',$2,$3,'COMMITTED_CANCELLATION_ESCALATED','CRITICAL',$4,$5)
         ON CONFLICT (tenant_id, entity_type, entity_id, escalation_kind)
           WHERE escalation_status = 'OPEN'
           DO NOTHING
         RETURNING id`,
        [
          principal.tenantId,
          requestId,
          mission.id,
          `Cancellation request on ${mission.mission_code} escalated (${committed.reasons.join('; ') || 'Dispatcher escalation'}).`,
          nowIso,
        ]
      );
      escalationId = esc.rows[0]?.id ?? null;
    }

    const updatedRes = await tx.query<Record<string, unknown>>(
      `UPDATE mission_cancellation_requests
       SET status = $2,
           dispatcher_note = COALESCE($3, dispatcher_note),
           clarification_question = COALESCE($4, clarification_question),
           decided_by_user_id = CASE WHEN $2 IN ('ACCEPTED','REJECTED') THEN $5 ELSE decided_by_user_id END,
           decided_at = CASE WHEN $2 IN ('ACCEPTED','REJECTED') THEN $6::timestamptz ELSE decided_at END,
           mission_state_at_decision = $7,
           operationally_committed = $8,
           version_number = version_number + 1,
           updated_at = $6::timestamptz
       WHERE id = $1
       RETURNING *`,
      [
        requestId,
        nextStatus,
        input.dispatcherNote ?? null,
        input.clarificationQuestion ?? null,
        principal.userId,
        nowIso,
        nextMissionState,
        committed.committed,
      ]
    );

    await writeAuditEvent(tx, {
      tenantId: principal.tenantId,
      actorUserId: principal.userId,
      actorRole: principal.role,
      organizationId: principal.organizationId ?? null,
      action: `CANCELLATION_REQUEST_${nextStatus}`,
      entityType: 'mission_cancellation_requests',
      entityId: requestId,
      previousState: { status: reqRow.status, missionState: mission.current_state },
      newState: { status: nextStatus, missionState: nextMissionState, escalationId },
      reason: input.dispatcherNote ?? input.clarificationQuestion ?? input.decision,
      occurredAt: nowIso,
    });

    await dispatchInAppNotifications(tx, {
      tenantId: principal.tenantId,
      careMissionId: mission.id,
      recipientUserIds: [reqRow.requested_by_user_id],
      eventType: `mission.cancellation.${nextStatus.toLowerCase()}`,
      title: `Cancellation Request ${nextStatus.replaceAll('_', ' ')} — ${mission.mission_code}`,
      body:
        input.decision === 'ACCEPT'
          ? 'Your cancellation request was accepted and the Care Mission has been cancelled.'
          : input.decision === 'REJECT'
            ? `Your cancellation request was rejected: ${input.dispatcherNote}`
            : input.decision === 'REQUEST_CLARIFICATION'
              ? `Dispatcher asked for clarification: ${input.clarificationQuestion}`
              : 'Your cancellation request has been escalated for supervisor review.',
      idempotencyBaseKey: `l1-cancel-dec:${requestId}:${nextStatus}:${reqRow.version_number}`,
    });

    await enqueueDomainEvent(tx, {
      tenantId: principal.tenantId,
      eventType: `mission.cancellation.${nextStatus.toLowerCase()}`,
      channelScope: 'MISSION',
      visibilityScope: 'PATIENT_VISIBLE',
      careMissionId: mission.id,
      targetUserId: reqRow.requested_by_user_id,
      payload: {
        requestId,
        missionCode: mission.mission_code,
        status: nextStatus,
        missionState: nextMissionState,
        escalationId,
      },
      isSimulated: false,
      occurredAt: nowIso,
    });

    return {
      request: updatedRes.rows[0]!,
      missionState: nextMissionState,
      escalationId,
    };
  });
}

export async function respondCancellationClarification(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  requestId: string,
  responseText: string
) {
  if (principal.role !== 'PATIENT') {
    throw Errors.forbidden('Only the requesting patient may respond to a cancellation clarification.');
  }
  return runInTx(db, async (tx) => {
    const nowIso = new Date().toISOString();
    const res = await tx.query<Record<string, unknown>>(
      `UPDATE mission_cancellation_requests
       SET clarification_response = $3,
           status = 'PENDING_REVIEW',
           version_number = version_number + 1,
           updated_at = $4::timestamptz
       WHERE id = $1
         AND tenant_id = $2
         AND requested_by_user_id = $5
         AND status = 'NEEDS_CLARIFICATION'
       RETURNING *`,
      [requestId, principal.tenantId, responseText.trim(), nowIso, principal.userId]
    );
    if (!res.rows[0]) {
      throw new AppError({
        statusCode: 409,
        code: 'CLARIFICATION_NOT_OPEN',
        message: 'No open clarification request found for this cancellation request.',
      });
    }
    return { request: res.rows[0] };
  });
}

// =============================================================================
// L2: HOSPITAL WITHDRAWAL OF AN ACCEPTED REFERRAL
// =============================================================================

export async function withdrawAcceptedReferral(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  referralId: string,
  input: {
    withdrawalReasonCode: WithdrawalReasonCode;
    explanation: string;
    expectedVersion?: number;
    idempotencyKey?: string;
  }
) {
  if (principal.role !== 'HOSPITAL' || !principal.organizationId) {
    throw Errors.forbidden('Only authorized receiving hospital staff may withdraw an accepted referral.');
  }

  return runInTx(db, async (tx) => {
    const nowIso = new Date().toISOString();
    const requestHash = computeRequestFingerprint({
      referralId,
      withdrawalReasonCode: input.withdrawalReasonCode,
      explanation: input.explanation,
    });

    if (input.idempotencyKey) {
      await acquireIdempotencyLock(tx, principal.tenantId, input.idempotencyKey);
      const cached = await lookupIdempotencyRecord(tx, {
        tenantId: principal.tenantId,
        key: input.idempotencyKey,
        expectedScope: 'L2_REFERRAL_WITHDRAW',
        actorUserId: principal.userId,
        requestHash,
      });
      if (cached.hit && cached.resultEntityId) {
        const prev = await tx.query(
          `SELECT * FROM referral_withdrawals WHERE id = $1 AND tenant_id = $2`,
          [cached.resultEntityId, principal.tenantId]
        );
        if (prev.rows[0]) {
          return { withdrawal: prev.rows[0], deduplicated: true };
        }
      }
    }

    const refRes = await tx.query<{
      id: string;
      tenant_id: string;
      care_mission_id: string;
      receiving_hospital_id: string;
      hospital_org_id: string;
      hospital_name: string;
      mission_code: string;
      status: ReferralStatus;
      version_number: number;
    }>(
      `SELECT rr.id, cm.tenant_id, rr.care_mission_id, rr.receiving_hospital_id,
              h.organization_id AS hospital_org_id, h.name AS hospital_name,
              cm.mission_code, rr.status, rr.version_number
       FROM referral_requests rr
       JOIN hospitals h ON h.id = rr.receiving_hospital_id
       JOIN care_missions cm ON cm.id = rr.care_mission_id
       WHERE rr.id = $1
       FOR UPDATE OF rr`,
      [referralId]
    );
    const refRow = refRes.rows[0];
    if (!refRow || refRow.tenant_id !== principal.tenantId) {
      throw Errors.notFound('Referral not found.');
    }
    if (refRow.hospital_org_id !== principal.organizationId) {
      throw Errors.forbidden('You can only withdraw referrals belonging to your own hospital.');
    }
    if (input.expectedVersion !== undefined && refRow.version_number !== input.expectedVersion) {
      throw new AppError({
        statusCode: 409,
        code: 'VERSION_CONFLICT',
        message: 'Referral was updated concurrently. Please refresh before withdrawing.',
      });
    }
    if (refRow.status !== 'ACCEPTED' || !canTransitionReferral(refRow.status, 'WITHDRAWN')) {
      throw new AppError({
        statusCode: 409,
        code: 'REFERRAL_NOT_WITHDRAWABLE',
        message: `Only ACCEPTED referrals may be withdrawn by the receiving hospital (current status: ${refRow.status}).`,
      });
    }

    // Check downstream commitments before permitting withdrawal.
    const handoverCheck = await tx.query<{ id: string }>(
      `SELECT id FROM referral_handover_records WHERE referral_request_id = $1 LIMIT 1`,
      [referralId]
    );
    if (handoverCheck.rows.length > 0) {
      throw new AppError({
        statusCode: 409,
        code: 'HANDOVER_ALREADY_RECORDED',
        message: 'Cannot withdraw referral after patient handover has been recorded.',
      });
    }

    const admittedBed = await tx.query<{ id: string }>(
      `SELECT id FROM hospital_bed_reservations
       WHERE referral_request_id = $1 AND status = 'ADMITTED'
       LIMIT 1`,
      [referralId]
    );
    if (admittedBed.rows.length > 0) {
      throw new AppError({
        statusCode: 409,
        code: 'PATIENT_ALREADY_ADMITTED',
        message: 'Cannot withdraw referral after a patient bed reservation is ADMITTED.',
      });
    }

    // Release any unadmitted RESERVED bed reservation atomically.
    let releasedBedReservationId: string | null = null;
    const reservedBed = await tx.query<{ id: string; ledger_id: string }>(
      `SELECT id, ledger_id FROM hospital_bed_reservations
       WHERE referral_request_id = $1 AND status = 'RESERVED'
       FOR UPDATE
       LIMIT 1`,
      [referralId]
    );
    if (reservedBed.rows[0]) {
      const rBed = reservedBed.rows[0];
      releasedBedReservationId = rBed.id;
      await tx.query(
        `UPDATE hospital_bed_reservations
         SET status = 'RELEASED', closed_at = $2, notes = $3, updated_at = $2
         WHERE id = $1`,
        [rBed.id, nowIso, `Released due to hospital withdrawal (${input.withdrawalReasonCode})`]
      );
      await tx.query(
        `UPDATE hospital_bed_ledger
         SET reserved_beds = GREATEST(0, reserved_beds - 1),
             version_number = version_number + 1,
             updated_at = $2
         WHERE id = $1`,
        [rBed.ledger_id, nowIso]
      );
      await tx.query(
        `INSERT INTO hospital_bed_ledger_events (
           ledger_id, reservation_id, event_type, actor_user_id, delta_reserved, delta_occupied, reason, occurred_at
         ) VALUES ($1,$2,'RELEASED',$3,-1,0,$4,$5)`,
        [rBed.ledger_id, rBed.id, principal.userId, `L2 withdrawal: ${input.withdrawalReasonCode}`, nowIso]
      );
    }

    // Preserve original referral_decisions (ACCEPTED history remains immutable!).
    const wIns = await tx.query<Record<string, unknown>>(
      `INSERT INTO referral_withdrawals (
         tenant_id, referral_request_id, care_mission_id, hospital_id,
         withdrawn_by_user_id, previous_referral_status, withdrawal_reason_code,
         explanation, downstream_handover_checked, bed_reservation_released_id,
         idempotency_key, withdrawn_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,TRUE,$9,$10,$11)
       RETURNING *`,
      [
        principal.tenantId,
        referralId,
        refRow.care_mission_id,
        refRow.receiving_hospital_id,
        principal.userId,
        refRow.status,
        input.withdrawalReasonCode,
        input.explanation.trim(),
        releasedBedReservationId,
        input.idempotencyKey ?? null,
        nowIso,
      ]
    );
    const withdrawal = wIns.rows[0]!;
    const withdrawalId = String(withdrawal['id']);

    await tx.query(
      `UPDATE referral_requests
       SET status = 'WITHDRAWN',
           cancellation_reason = $2,
           version_number = version_number + 1
       WHERE id = $1`,
      [referralId, `Hospital withdrawal (${input.withdrawalReasonCode}): ${input.explanation.trim()}`]
    );
    await tx.query(
      `UPDATE referral_tokens SET token_state = 'WITHDRAWN' WHERE referral_request_id = $1`,
      [referralId]
    );
    await tx.query(
      `UPDATE referral_recipients SET recipient_status = 'WITHDRAWN' WHERE referral_request_id = $1`,
      [referralId]
    );

    if (input.idempotencyKey) {
      await recordIdempotencyKey(tx, {
        tenantId: principal.tenantId,
        key: input.idempotencyKey,
        eventScope: 'L2_REFERRAL_WITHDRAW',
        actorUserId: principal.userId,
        requestHash,
        resultEntityType: 'REFERRAL_WITHDRAWAL',
        resultEntityId: withdrawalId,
      });
    }

    // Create immediate L5 escalation so Dispatcher sees replacement hospital is required.
    const esc = await tx.query<{ id: string }>(
      `INSERT INTO lifecycle_escalations (
         tenant_id, entity_type, entity_id, care_mission_id,
         escalation_kind, severity, summary, detected_at
       ) VALUES ($1,'REFERRAL_WITHDRAWAL',$2,$3,'REFERRAL_WITHDRAWN_UNASSIGNED','HIGH',$4,$5)
       ON CONFLICT (tenant_id, entity_type, entity_id, escalation_kind)
         WHERE escalation_status = 'OPEN'
         DO NOTHING
       RETURNING id`,
      [
        principal.tenantId,
        withdrawalId,
        refRow.care_mission_id,
        `${refRow.hospital_name} withdrew accepted referral for ${refRow.mission_code} (${input.withdrawalReasonCode}). Re-referral required.`,
        nowIso,
      ]
    );

    await writeAuditEvent(tx, {
      tenantId: principal.tenantId,
      actorUserId: principal.userId,
      actorRole: principal.role,
      organizationId: principal.organizationId,
      action: 'REFERRAL_WITHDRAWN_BY_HOSPITAL',
      entityType: 'referral_requests',
      entityId: referralId,
      previousState: { status: refRow.status },
      newState: {
        status: 'WITHDRAWN',
        withdrawalId,
        withdrawalReasonCode: input.withdrawalReasonCode,
        releasedBedReservationId,
      },
      reason: input.explanation.trim(),
      occurredAt: nowIso,
    });

    const dispatchers = await findRoleUsers(tx, principal.tenantId, 'DISPATCHER');
    if (dispatchers.length > 0) {
      await dispatchInAppNotifications(tx, {
        tenantId: principal.tenantId,
        careMissionId: refRow.care_mission_id,
        referralRequestId: referralId,
        recipientOrganizationId: refRow.hospital_org_id,
        recipientUserIds: dispatchers,
        eventType: 'referral.withdrawn',
        title: `Accepted Referral Withdrawn — ${refRow.mission_code}`,
        body: `${refRow.hospital_name} withdrew acceptance (${input.withdrawalReasonCode}). Assign an alternate receiving hospital.`,
        idempotencyBaseKey: `l2-ref-withdraw:${withdrawalId}`,
      });
    }

    await enqueueDomainEvent(tx, {
      tenantId: principal.tenantId,
      eventType: 'referral.withdrawn',
      channelScope: 'MISSION',
      visibilityScope: 'CARE_TEAM',
      careMissionId: refRow.care_mission_id,
      targetRole: 'DISPATCHER',
      payload: {
        referralId,
        withdrawalId,
        hospitalId: refRow.receiving_hospital_id,
        hospitalName: refRow.hospital_name,
        missionCode: refRow.mission_code,
        reasonCode: input.withdrawalReasonCode,
        releasedBedReservationId,
        escalationId: esc.rows[0]?.id ?? null,
      },
      isSimulated: false,
      occurredAt: nowIso,
    });

    return {
      withdrawal,
      referralStatus: 'WITHDRAWN',
      releasedBedReservationId,
      escalationId: esc.rows[0]?.id ?? null,
      deduplicated: false,
    };
  });
}

// =============================================================================
// L3: CLINICIAN HANDOVER REVIEW (RETURN / REJECT / SUPERSEDE / RESUBMIT)
// =============================================================================

export async function reviewHandoverRecord(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  handoverRecordId: string,
  input: {
    reviewStatus: HandoverReviewStatus;
    reasonCode?: string;
    reviewNotes?: string;
    supersedesReviewId?: string;
    idempotencyKey?: string;
  }
) {
  if (principal.role !== 'CLINICIAN' && principal.role !== 'HOSPITAL' && principal.role !== 'ADMIN') {
    throw Errors.forbidden('Only receiving clinicians, hospital staff, or admins may review handovers.');
  }
  if (
    (input.reviewStatus === 'RETURNED_FOR_CLARIFICATION' || input.reviewStatus === 'REJECTED') &&
    (!input.reviewNotes || input.reviewNotes.trim().length < 5)
  ) {
    throw new AppError({
      statusCode: 400,
      code: 'REVIEW_NOTES_REQUIRED',
      message: 'Clear reviewNotes (at least 5 characters) are required when returning or rejecting a handover.',
    });
  }

  return runInTx(db, async (tx) => {
    const nowIso = new Date().toISOString();
    const requestHash = computeRequestFingerprint({
      handoverRecordId,
      reviewStatus: input.reviewStatus,
      reasonCode: input.reasonCode ?? null,
      reviewNotes: input.reviewNotes ?? null,
      supersedesReviewId: input.supersedesReviewId ?? null,
    });

    if (input.idempotencyKey) {
      await acquireIdempotencyLock(tx, principal.tenantId, input.idempotencyKey);
      const cached = await lookupIdempotencyRecord(tx, {
        tenantId: principal.tenantId,
        key: input.idempotencyKey,
        expectedScope: 'L3_HANDOVER_REVIEW',
        actorUserId: principal.userId,
        requestHash,
      });
      if (cached.hit && cached.resultEntityId) {
        const prev = await tx.query(
          `SELECT * FROM handover_reviews WHERE id = $1 AND tenant_id = $2`,
          [cached.resultEntityId, principal.tenantId]
        );
        if (prev.rows[0]) return { review: prev.rows[0], deduplicated: true };
      }
    }

    const hoRes = await tx.query<{
      id: string;
      care_mission_id: string;
      handed_over_by_user_id: string | null;
      tenant_id: string;
      mission_code: string;
    }>(
      `SELECT hr.id, hr.care_mission_id, hr.handed_over_by_user_id, cm.tenant_id, cm.mission_code
       FROM referral_handover_records hr
       JOIN care_missions cm ON cm.id = hr.care_mission_id
       WHERE hr.id = $1`,
      [handoverRecordId]
    );
    const ho = hoRes.rows[0];
    if (!ho || ho.tenant_id !== principal.tenantId) {
      throw Errors.notFound('Handover record not found.');
    }

    const seqRes = await tx.query<{ max_seq: string }>(
      `SELECT COALESCE(MAX(resubmission_sequence), 0)::text AS max_seq
       FROM handover_reviews
       WHERE handover_record_id = $1`,
      [handoverRecordId]
    );
    const nextSeq = Number(seqRes.rows[0]?.max_seq ?? '0') + 1;

    // If resubmitting / superseding a prior review, mark the prior review SUPERSEDED (without deleting history).
    if (input.supersedesReviewId) {
      const priorCheck = await tx.query<{ id: string }>(
        `SELECT id FROM handover_reviews
         WHERE id = $1 AND handover_record_id = $2 AND tenant_id = $3`,
        [input.supersedesReviewId, handoverRecordId, principal.tenantId]
      );
      if (priorCheck.rows.length === 0) {
        throw Errors.notFound('Prior handover review to supersede not found.');
      }
      await tx.query(
        `UPDATE handover_reviews SET review_status = 'SUPERSEDED' WHERE id = $1`,
        [input.supersedesReviewId]
      );
    }

    const ins = await tx.query<Record<string, unknown>>(
      `INSERT INTO handover_reviews (
         tenant_id, handover_record_id, care_mission_id,
         reviewer_user_id, reviewer_role, review_status,
         reason_code, review_notes, supersedes_review_id,
         resubmission_sequence, idempotency_key, reviewed_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
       RETURNING *`,
      [
        principal.tenantId,
        handoverRecordId,
        ho.care_mission_id,
        principal.userId,
        principal.role,
        input.reviewStatus,
        input.reasonCode ?? null,
        input.reviewNotes?.trim() ?? null,
        input.supersedesReviewId ?? null,
        nextSeq,
        input.idempotencyKey ?? null,
        nowIso,
      ]
    );
    const review = ins.rows[0]!;
    const reviewId = String(review['id']);

    if (input.reviewStatus === 'ACCEPTED') {
      await tx.query(
        `UPDATE lifecycle_escalations
         SET escalation_status = 'RESOLVED', resolved_at = $2
         WHERE tenant_id = $1 AND entity_type = 'HANDOVER_REVIEW'
           AND entity_id = $3 AND escalation_status IN ('OPEN','ACKNOWLEDGED')`,
        [principal.tenantId, nowIso, handoverRecordId]
      );
    }

    if (input.idempotencyKey) {
      await recordIdempotencyKey(tx, {
        tenantId: principal.tenantId,
        key: input.idempotencyKey,
        eventScope: 'L3_HANDOVER_REVIEW',
        actorUserId: principal.userId,
        requestHash,
        resultEntityType: 'HANDOVER_REVIEW',
        resultEntityId: reviewId,
      });
    }

    await writeAuditEvent(tx, {
      tenantId: principal.tenantId,
      actorUserId: principal.userId,
      actorRole: principal.role,
      organizationId: principal.organizationId ?? null,
      action: `HANDOVER_REVIEW_${input.reviewStatus}`,
      entityType: 'handover_reviews',
      entityId: reviewId,
      newState: {
        handoverRecordId,
        careMissionId: ho.care_mission_id,
        reviewStatus: input.reviewStatus,
        resubmissionSequence: nextSeq,
        missionAutoCancelled: false,
      },
      reason: input.reviewNotes?.trim() ?? input.reasonCode ?? input.reviewStatus,
      occurredAt: nowIso,
    });

    const notifyTargets = [
      ...(ho.handed_over_by_user_id ? [ho.handed_over_by_user_id] : []),
      ...(await findRoleUsers(tx, principal.tenantId, 'DISPATCHER')),
    ];
    if (notifyTargets.length > 0) {
      await dispatchInAppNotifications(tx, {
        tenantId: principal.tenantId,
        careMissionId: ho.care_mission_id,
        recipientUserIds: notifyTargets,
        eventType: 'handover.review.recorded',
        title: `Handover ${input.reviewStatus.replaceAll('_', ' ')} — ${ho.mission_code}`,
        body:
          input.reviewNotes?.trim() ||
          `Handover review status recorded as ${input.reviewStatus}. Original handover record preserved; Care Mission was NOT auto-cancelled.`,
        idempotencyBaseKey: `l3-ho-rev:${reviewId}`,
      });
    }

    await enqueueDomainEvent(tx, {
      tenantId: principal.tenantId,
      eventType: 'handover.review.recorded',
      channelScope: 'MISSION',
      visibilityScope: 'CARE_TEAM',
      careMissionId: ho.care_mission_id,
      payload: {
        reviewId,
        handoverRecordId,
        missionCode: ho.mission_code,
        reviewStatus: input.reviewStatus,
        resubmissionSequence: nextSeq,
        missionAutoCancelled: false,
      },
      isSimulated: false,
      occurredAt: nowIso,
    });

    return { review, missionAutoCancelled: false, deduplicated: false };
  });
}

export async function listHandoverReviews(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  handoverRecordId?: string
) {
  if (!['CLINICIAN', 'HOSPITAL', 'DISPATCHER', 'ADMIN', 'AMBULANCE_CREW'].includes(principal.role)) {
    throw Errors.forbidden('Not authorized to view handover reviews.');
  }
  const params: unknown[] = [principal.tenantId];
  const where = ['hr.tenant_id = $1'];
  if (handoverRecordId) {
    params.push(handoverRecordId);
    where.push(`hr.handover_record_id = $${params.length}`);
  }
  const res = await db.query(
    `SELECT hr.*, u.display_name AS reviewer_name, cm.mission_code
     FROM handover_reviews hr
     JOIN care_missions cm ON cm.id = hr.care_mission_id
     LEFT JOIN users u ON u.id = hr.reviewer_user_id
     WHERE ${where.join(' AND ')}
     ORDER BY hr.resubmission_sequence DESC, hr.reviewed_at DESC
     LIMIT 100`,
    params
  );
  return res.rows;
}

export async function listHandoverQueueForReview(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal
) {
  if (!['CLINICIAN', 'HOSPITAL', 'DISPATCHER', 'ADMIN'].includes(principal.role)) {
    throw Errors.forbidden('Not authorized to list handover review queue.');
  }
  const res = await db.query(
    `SELECT rhr.id, rhr.care_mission_id, rhr.referral_request_id, rhr.receiving_hospital_id,
            rhr.handover_status, rhr.handover_notes, rhr.handed_over_at,
            cm.mission_code, cm.patient_profile_id, h.name AS hospital_name,
            latest.review_status AS latest_review_status,
            latest.id AS latest_review_id,
            latest.resubmission_sequence AS latest_review_sequence,
            latest.review_notes AS latest_review_notes
     FROM referral_handover_records rhr
     JOIN care_missions cm ON cm.id = rhr.care_mission_id
     JOIN hospitals h ON h.id = rhr.receiving_hospital_id
     LEFT JOIN LATERAL (
       SELECT id, review_status, resubmission_sequence, review_notes
       FROM handover_reviews hr
       WHERE hr.handover_record_id = rhr.id
       ORDER BY hr.resubmission_sequence DESC, hr.reviewed_at DESC
       LIMIT 1
     ) latest ON TRUE
     WHERE cm.tenant_id = $1
     ORDER BY rhr.handed_over_at DESC
     LIMIT 50`,
    [principal.tenantId]
  );
  return res.rows;
}

// =============================================================================
// L4: CLINICAL ENCOUNTER DISCHARGE (SEPARATE FROM BED / MISSION / REFERRAL)
// =============================================================================

export async function openClinicalEncounter(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  input: {
    careMissionId?: string;
    patientProfileId?: string;
    hospitalId: string;
    handoverRecordId?: string;
    initialStatus?: 'OPEN' | 'UNDER_OBSERVATION';
    idempotencyKey?: string;
  }
) {
  if (principal.role !== 'CLINICIAN' && principal.role !== 'ADMIN') {
    throw Errors.forbidden('Only authorized clinicians may open a clinical encounter.');
  }

  return runInTx(db, async (tx) => {
    const nowIso = new Date().toISOString();
    const requestHash = computeRequestFingerprint(input);
    if (input.idempotencyKey) {
      await acquireIdempotencyLock(tx, principal.tenantId, input.idempotencyKey);
      const cached = await lookupIdempotencyRecord(tx, {
        tenantId: principal.tenantId,
        key: input.idempotencyKey,
        expectedScope: 'L4_ENCOUNTER_OPEN',
        actorUserId: principal.userId,
        requestHash,
      });
      if (cached.hit && cached.resultEntityId) {
        const prev = await tx.query(
          `SELECT * FROM clinical_encounters WHERE id = $1 AND tenant_id = $2`,
          [cached.resultEntityId, principal.tenantId]
        );
        if (prev.rows[0]) return { encounter: prev.rows[0], deduplicated: true };
      }
    }

    const hosp = await tx.query<{ id: string }>(
      `SELECT id FROM hospitals WHERE id = $1 AND tenant_id = $2`,
      [input.hospitalId, principal.tenantId]
    );
    if (hosp.rows.length === 0) {
      throw Errors.notFound('Hospital not found in this tenant.');
    }

    if (input.careMissionId) {
      const mRes = await tx.query<{ id: string }>(
        `SELECT id FROM care_missions WHERE id = $1 AND tenant_id = $2`,
        [input.careMissionId, principal.tenantId]
      );
      if (mRes.rows.length === 0) {
        throw Errors.notFound('Care Mission not found in this tenant.');
      }
    }

    if (input.handoverRecordId) {
      const dupEnc = await tx.query<{ id: string; encounter_code: string; encounter_status: string }>(
        `SELECT id, encounter_code, encounter_status
         FROM clinical_encounters
         WHERE tenant_id = $1 AND handover_record_id = $2
         ORDER BY opened_at DESC
         LIMIT 1`,
        [principal.tenantId, input.handoverRecordId]
      );
      if (dupEnc.rows[0]) {
        throw new AppError({
          statusCode: 409,
          code: 'ENCOUNTER_ALREADY_EXISTS',
          message: `Clinical encounter ${dupEnc.rows[0].encounter_code} (${dupEnc.rows[0].encounter_status}) already exists for this handover record.`,
        });
      }
    }

    const code = `ENC-${new Date().getUTCFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const ins = await tx.query<Record<string, unknown>>(
      `INSERT INTO clinical_encounters (
         tenant_id, encounter_code, care_mission_id, patient_profile_id,
         hospital_id, handover_record_id, attending_clinician_user_id,
         encounter_status, idempotency_key, opened_at, created_at, updated_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$10,$10)
       RETURNING *`,
      [
        principal.tenantId,
        code,
        input.careMissionId ?? null,
        input.patientProfileId ?? null,
        input.hospitalId,
        input.handoverRecordId ?? null,
        principal.userId,
        input.initialStatus ?? 'OPEN',
        input.idempotencyKey ?? null,
        nowIso,
      ]
    );
    const encounter = ins.rows[0]!;
    const encounterId = String(encounter['id']);

    if (input.idempotencyKey) {
      await recordIdempotencyKey(tx, {
        tenantId: principal.tenantId,
        key: input.idempotencyKey,
        eventScope: 'L4_ENCOUNTER_OPEN',
        actorUserId: principal.userId,
        requestHash,
        resultEntityType: 'CLINICAL_ENCOUNTER',
        resultEntityId: encounterId,
      });
    }

    await writeAuditEvent(tx, {
      tenantId: principal.tenantId,
      actorUserId: principal.userId,
      actorRole: principal.role,
      organizationId: principal.organizationId ?? null,
      action: 'CLINICAL_ENCOUNTER_OPENED',
      entityType: 'clinical_encounters',
      entityId: encounterId,
      newState: {
        encounterCode: code,
        careMissionId: input.careMissionId ?? null,
        hospitalId: input.hospitalId,
        status: input.initialStatus ?? 'OPEN',
      },
      occurredAt: nowIso,
    });

    await enqueueDomainEvent(tx, {
      tenantId: principal.tenantId,
      eventType: 'clinical.encounter.opened',
      channelScope: input.careMissionId ? 'MISSION' : 'TENANT',
      visibilityScope: 'CARE_TEAM',
      careMissionId: input.careMissionId ?? null,
      payload: {
        encounterId,
        encounterCode: code,
        hospitalId: input.hospitalId,
        handoverRecordId: input.handoverRecordId ?? null,
        status: input.initialStatus ?? 'OPEN',
      },
      isSimulated: false,
      occurredAt: nowIso,
    });

    return { encounter, deduplicated: false };
  });
}

export async function dischargeClinicalEncounter(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  encounterId: string,
  input: {
    dispositionCode: EncounterDispositionCode;
    dischargeSummary: string;
    followUpInstructions?: string;
    expectedVersion?: number;
    idempotencyKey?: string;
  }
) {
  if (principal.role !== 'CLINICIAN' && principal.role !== 'ADMIN') {
    throw Errors.forbidden('Only authorized clinicians may discharge a clinical encounter.');
  }

  return runInTx(db, async (tx) => {
    const nowIso = new Date().toISOString();
    const requestHash = computeRequestFingerprint({
      encounterId,
      dispositionCode: input.dispositionCode,
      dischargeSummary: input.dischargeSummary,
      followUpInstructions: input.followUpInstructions ?? null,
    });

    if (input.idempotencyKey) {
      await acquireIdempotencyLock(tx, principal.tenantId, input.idempotencyKey);
      const cached = await lookupIdempotencyRecord(tx, {
        tenantId: principal.tenantId,
        key: input.idempotencyKey,
        expectedScope: 'L4_ENCOUNTER_DISCHARGE',
        actorUserId: principal.userId,
        requestHash,
      });
      if (cached.hit && cached.resultEntityId) {
        const prev = await tx.query(
          `SELECT * FROM clinical_encounters WHERE id = $1 AND tenant_id = $2`,
          [cached.resultEntityId, principal.tenantId]
        );
        if (prev.rows[0]) {
          return {
            encounter: prev.rows[0],
            deduplicated: true,
            separationNotice:
              'Clinical encounter discharge does NOT automatically discharge hospital beds, complete ambulance missions, close referrals, or close emergency cases.',
          };
        }
      }
    }

    const encRes = await tx.query<{
      id: string;
      tenant_id: string;
      encounter_code: string;
      care_mission_id: string | null;
      encounter_status: string;
      version_number: number;
    }>(
      `SELECT id, tenant_id, encounter_code, care_mission_id, encounter_status, version_number
       FROM clinical_encounters
       WHERE id = $1
       FOR UPDATE`,
      [encounterId]
    );
    const enc = encRes.rows[0];
    if (!enc || enc.tenant_id !== principal.tenantId) {
      throw Errors.notFound('Clinical encounter not found.');
    }
    if (input.expectedVersion !== undefined && enc.version_number !== input.expectedVersion) {
      throw new AppError({
        statusCode: 409,
        code: 'VERSION_CONFLICT',
        message: 'Encounter was modified concurrently. Please refresh before discharging.',
      });
    }
    if (enc.encounter_status === 'DISCHARGED') {
      throw new AppError({
        statusCode: 409,
        code: 'ENCOUNTER_ALREADY_DISCHARGED',
        message: 'This clinical encounter is already DISCHARGED.',
      });
    }

    const upd = await tx.query<Record<string, unknown>>(
      `UPDATE clinical_encounters
       SET encounter_status = 'DISCHARGED',
           disposition_code = $2,
           discharge_summary = $3,
           follow_up_instructions = $4,
           discharged_by_user_id = $5,
           discharged_at = $6::timestamptz,
           version_number = version_number + 1,
           updated_at = $6::timestamptz
       WHERE id = $1
       RETURNING *`,
      [
        encounterId,
        input.dispositionCode,
        input.dischargeSummary.trim(),
        input.followUpInstructions?.trim() ?? null,
        principal.userId,
        nowIso,
      ]
    );

    // Resolve open overdue-encounter escalations cleanly.
    await tx.query(
      `UPDATE lifecycle_escalations
       SET escalation_status = 'RESOLVED', resolved_at = $2
       WHERE tenant_id = $1 AND entity_type = 'CLINICAL_ENCOUNTER'
         AND entity_id = $3 AND escalation_status IN ('OPEN','ACKNOWLEDGED')`,
      [principal.tenantId, nowIso, encounterId]
    );

    if (input.idempotencyKey) {
      await recordIdempotencyKey(tx, {
        tenantId: principal.tenantId,
        key: input.idempotencyKey,
        eventScope: 'L4_ENCOUNTER_DISCHARGE',
        actorUserId: principal.userId,
        requestHash,
        resultEntityType: 'CLINICAL_ENCOUNTER',
        resultEntityId: encounterId,
      });
    }

    await writeAuditEvent(tx, {
      tenantId: principal.tenantId,
      actorUserId: principal.userId,
      actorRole: principal.role,
      organizationId: principal.organizationId ?? null,
      action: 'CLINICAL_ENCOUNTER_DISCHARGED',
      entityType: 'clinical_encounters',
      entityId: encounterId,
      previousState: { encounterStatus: enc.encounter_status },
      newState: {
        encounterStatus: 'DISCHARGED',
        dispositionCode: input.dispositionCode,
        bedAutoDischarged: false,
        missionAutoClosed: false,
        referralAutoClosed: false,
      },
      reason: input.dischargeSummary.trim(),
      occurredAt: nowIso,
    });

    await enqueueDomainEvent(tx, {
      tenantId: principal.tenantId,
      eventType: 'clinical.encounter.discharged',
      channelScope: enc.care_mission_id ? 'MISSION' : 'TENANT',
      visibilityScope: 'CARE_TEAM',
      careMissionId: enc.care_mission_id,
      payload: {
        encounterId,
        encounterCode: enc.encounter_code,
        dispositionCode: input.dispositionCode,
        bedAutoDischarged: false,
        missionAutoClosed: false,
      },
      isSimulated: false,
      occurredAt: nowIso,
    });

    return {
      encounter: upd.rows[0]!,
      deduplicated: false,
      separationNotice:
        'Clinical encounter discharge does NOT automatically discharge hospital beds, complete ambulance missions, close referrals, or close emergency cases.',
    };
  });
}

export async function listClinicalEncounters(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  filters: { status?: string; limit?: number } = {}
) {
  if (!['CLINICIAN', 'HOSPITAL', 'DISPATCHER', 'ADMIN'].includes(principal.role)) {
    throw Errors.forbidden('Not authorized to view clinical encounters.');
  }
  const limit = Math.min(Math.max(filters.limit ?? 50, 1), 200);
  const params: unknown[] = [principal.tenantId];
  const where = ['ce.tenant_id = $1'];
  if (filters.status) {
    params.push(filters.status);
    where.push(`ce.encounter_status = $${params.length}`);
  }
  params.push(limit);
  const res = await db.query(
    `SELECT ce.*, cm.mission_code, h.name AS hospital_name,
            u.display_name AS attending_clinician_name
     FROM clinical_encounters ce
     LEFT JOIN care_missions cm ON cm.id = ce.care_mission_id
     JOIN hospitals h ON h.id = ce.hospital_id
     LEFT JOIN users u ON u.id = ce.attending_clinician_user_id
     WHERE ${where.join(' AND ')}
     ORDER BY ce.opened_at DESC
     LIMIT $${params.length}`,
    params
  );
  return res.rows;
}

// =============================================================================
// L5: IDEMPOTENT LIFECYCLE ESCALATION SWEEP & SENTINEL MONITORING
// =============================================================================

export async function sweepLifecycleEscalations(
  db: DatabaseClient,
  tenantId: string,
  options: {
    now?: Date;
    handoverReviewOverdueMinutes?: number;
    encounterOpenOverdueHours?: number;
  } = {}
): Promise<{ createdCount: number; byKind: Record<string, number> }> {
  const now = options.now ?? new Date();
  const nowIso = now.toISOString();
  const handoverCutoff = new Date(
    now.getTime() - (options.handoverReviewOverdueMinutes ?? 30) * 60_000
  ).toISOString();
  const encounterCutoff = new Date(
    now.getTime() - (options.encounterOpenOverdueHours ?? 24) * 3_600_000
  ).toISOString();

  const byKind: Record<string, number> = {
    CANCELLATION_REVIEW_OVERDUE: 0,
    HANDOVER_REVIEW_OVERDUE: 0,
    ENCOUNTER_OPEN_OVERDUE: 0,
  };

  // 1) Overdue L1 cancellation requests (never auto-cancels or auto-rejects!)
  const overdueCancel = await db.query<{ id: string; care_mission_id: string; mission_code: string }>(
    `SELECT r.id, r.care_mission_id, cm.mission_code
     FROM mission_cancellation_requests r
     JOIN care_missions cm ON cm.id = r.care_mission_id
     WHERE r.tenant_id = $1
       AND r.status IN ('PENDING_REVIEW', 'NEEDS_CLARIFICATION')
       AND r.due_at < $2::timestamptz`,
    [tenantId, nowIso]
  );
  for (const row of overdueCancel.rows) {
    const ins = await db.query<{ id: string }>(
      `INSERT INTO lifecycle_escalations (
         tenant_id, entity_type, entity_id, care_mission_id,
         escalation_kind, severity, summary, detected_at
       ) VALUES ($1,'CANCELLATION_REQUEST',$2,$3,'CANCELLATION_REVIEW_OVERDUE','HIGH',$4,$5)
       ON CONFLICT (tenant_id, entity_type, entity_id, escalation_kind)
         WHERE escalation_status = 'OPEN'
         DO NOTHING
       RETURNING id`,
      [
        tenantId,
        row.id,
        row.care_mission_id,
        `Cancellation request for ${row.mission_code} exceeded review SLA. Manual Dispatcher decision required.`,
        nowIso,
      ]
    );
    if (ins.rows[0]) byKind['CANCELLATION_REVIEW_OVERDUE']! += 1;
  }

  // 2) Overdue L3 handover reviews (never auto-accepts or auto-cancels!)
  const overdueHo = await db.query<{ id: string; care_mission_id: string; mission_code: string }>(
    `SELECT rhr.id, rhr.care_mission_id, cm.mission_code
     FROM referral_handover_records rhr
     JOIN care_missions cm ON cm.id = rhr.care_mission_id
     WHERE cm.tenant_id = $1
       AND rhr.handed_over_at < $2::timestamptz
       AND NOT EXISTS (
         SELECT 1 FROM handover_reviews hr
         WHERE hr.handover_record_id = rhr.id AND hr.review_status = 'ACCEPTED'
       )`,
    [tenantId, handoverCutoff]
  );
  for (const row of overdueHo.rows) {
    const ins = await db.query<{ id: string }>(
      `INSERT INTO lifecycle_escalations (
         tenant_id, entity_type, entity_id, care_mission_id,
         escalation_kind, severity, summary, detected_at
       ) VALUES ($1,'HANDOVER_REVIEW',$2,$3,'HANDOVER_REVIEW_OVERDUE','MEDIUM',$4,$5)
       ON CONFLICT (tenant_id, entity_type, entity_id, escalation_kind)
         WHERE escalation_status = 'OPEN'
         DO NOTHING
       RETURNING id`,
      [
        tenantId,
        row.id,
        row.care_mission_id,
        `Handover for ${row.mission_code} has not received clinician ACCEPTED review within SLA.`,
        nowIso,
      ]
    );
    if (ins.rows[0]) byKind['HANDOVER_REVIEW_OVERDUE']! += 1;
  }

  // 3) Long-open L4 clinical encounters (never auto-discharges!)
  const overdueEnc = await db.query<{
    id: string;
    care_mission_id: string | null;
    encounter_code: string;
  }>(
    `SELECT id, care_mission_id, encounter_code
     FROM clinical_encounters
     WHERE tenant_id = $1
       AND encounter_status IN ('OPEN', 'UNDER_OBSERVATION')
       AND opened_at < $2::timestamptz`,
    [tenantId, encounterCutoff]
  );
  for (const row of overdueEnc.rows) {
    const ins = await db.query<{ id: string }>(
      `INSERT INTO lifecycle_escalations (
         tenant_id, entity_type, entity_id, care_mission_id,
         escalation_kind, severity, summary, detected_at
       ) VALUES ($1,'CLINICAL_ENCOUNTER',$2,$3,'ENCOUNTER_OPEN_OVERDUE','MEDIUM',$4,$5)
       ON CONFLICT (tenant_id, entity_type, entity_id, escalation_kind)
         WHERE escalation_status = 'OPEN'
         DO NOTHING
       RETURNING id`,
      [
        tenantId,
        row.id,
        row.care_mission_id,
        `Clinical encounter ${row.encounter_code} remains open past monitoring threshold. Clinician review required.`,
        nowIso,
      ]
    );
    if (ins.rows[0]) byKind['ENCOUNTER_OPEN_OVERDUE']! += 1;
  }

  const createdCount =
    byKind['CANCELLATION_REVIEW_OVERDUE']! +
    byKind['HANDOVER_REVIEW_OVERDUE']! +
    byKind['ENCOUNTER_OPEN_OVERDUE']!;

  return { createdCount, byKind };
}

export async function listLifecycleEscalations(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  filters: { status?: string; limit?: number } = {}
) {
  if (principal.role !== 'ADMIN' && principal.role !== 'DISPATCHER') {
    throw Errors.forbidden('Only Administrators or Dispatchers may view lifecycle escalations.');
  }
  const limit = Math.min(Math.max(filters.limit ?? 50, 1), 200);
  const params: unknown[] = [principal.tenantId];
  const where = ['e.tenant_id = $1'];
  if (filters.status) {
    params.push(filters.status);
    where.push(`e.escalation_status = $${params.length}`);
  }
  params.push(limit);
  const res = await db.query(
    `SELECT e.*, cm.mission_code, u.display_name AS acknowledged_by_name
     FROM lifecycle_escalations e
     LEFT JOIN care_missions cm ON cm.id = e.care_mission_id
     LEFT JOIN users u ON u.id = e.acknowledged_by_user_id
     WHERE ${where.join(' AND ')}
     ORDER BY
       CASE WHEN e.escalation_status = 'OPEN' THEN 0 WHEN e.escalation_status = 'ACKNOWLEDGED' THEN 1 ELSE 2 END,
       CASE WHEN e.severity = 'CRITICAL' THEN 0 WHEN e.severity = 'HIGH' THEN 1 ELSE 2 END,
       e.detected_at DESC
     LIMIT $${params.length}`,
    params
  );
  const summaryRes = await db.query<{
    open_count: string;
    acknowledged_count: string;
    resolved_count: string;
  }>(
    `SELECT
       COUNT(*) FILTER (WHERE escalation_status = 'OPEN')::text AS open_count,
       COUNT(*) FILTER (WHERE escalation_status = 'ACKNOWLEDGED')::text AS acknowledged_count,
       COUNT(*) FILTER (WHERE escalation_status = 'RESOLVED')::text AS resolved_count
     FROM lifecycle_escalations
     WHERE tenant_id = $1`,
    [principal.tenantId]
  );
  return {
    escalations: res.rows,
    summary: {
      open: Number(summaryRes.rows[0]?.open_count ?? '0'),
      acknowledged: Number(summaryRes.rows[0]?.acknowledged_count ?? '0'),
      resolved: Number(summaryRes.rows[0]?.resolved_count ?? '0'),
    },
  };
}

export async function acknowledgeLifecycleEscalation(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  escalationId: string,
  note: string
) {
  if (principal.role !== 'ADMIN' && principal.role !== 'DISPATCHER') {
    throw Errors.forbidden('Only Administrators or Dispatchers may acknowledge lifecycle escalations.');
  }
  return runInTx(db, async (tx) => {
    const nowIso = new Date().toISOString();
    const upd = await tx.query<Record<string, unknown>>(
      `UPDATE lifecycle_escalations
       SET escalation_status = 'ACKNOWLEDGED',
           acknowledged_by_user_id = $3,
           acknowledged_at = $4::timestamptz,
           acknowledgement_note = $5
       WHERE id = $1 AND tenant_id = $2 AND escalation_status = 'OPEN'
       RETURNING *`,
      [escalationId, principal.tenantId, principal.userId, nowIso, note.trim()]
    );
    if (!upd.rows[0]) {
      throw new AppError({
        statusCode: 409,
        code: 'ESCALATION_NOT_OPEN',
        message: 'Lifecycle escalation not found or already acknowledged/resolved.',
      });
    }
    await writeAuditEvent(tx, {
      tenantId: principal.tenantId,
      actorUserId: principal.userId,
      actorRole: principal.role,
      organizationId: principal.organizationId ?? null,
      action: 'LIFECYCLE_ESCALATION_ACKNOWLEDGED',
      entityType: 'lifecycle_escalations',
      entityId: escalationId,
      newState: { escalationStatus: 'ACKNOWLEDGED' },
      reason: note.trim(),
      occurredAt: nowIso,
    });
    return { escalation: upd.rows[0] };
  });
}
