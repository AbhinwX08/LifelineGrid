import type { DatabaseClient } from '../../config/database.js';
import { AppError, Errors } from '../../common/errors/app-error.js';
import type { AuthenticatedPrincipal } from '../../common/types/roles.js';
import { enqueueDomainEvent } from '../events/domain-outbox.service.js';
import type { OutboxBroadcast } from './mission.outbox.js';
import {
  MISSION_STATES,
  TERMINAL_STATES,
  toCanonicalStage,
  validateMissionTransition,
  type MissionState,
} from './mission.state-machine.js';

const VALID_MISSION_STATE_SET = new Set<string>(MISSION_STATES);

export interface LockedMissionRow {
  id: string;
  tenant_id: string;
  mission_code: string;
  current_state: MissionState;
  current_version_number: number;
  responsible_dispatcher_id: string | null;
  jurisdiction_code: string;
}

export function isKnownMissionState(state: string): state is MissionState {
  return VALID_MISSION_STATE_SET.has(state);
}

/**
 * Ensures a Care Mission state is recognized and not terminal.
 * Rejects unknown states (400 INVALID_TRANSITION) and terminal states (409 TERMINAL_STATE)
 * using the authoritative TERMINAL_STATES definition.
 */
export function assertMissionNotTerminal(currentState: string): asserts currentState is MissionState {
  if (!isKnownMissionState(currentState)) {
    throw new AppError({
      statusCode: 400,
      code: 'INVALID_TRANSITION',
      message: `Unrecognized Care Mission state: ${currentState}.`,
    });
  }
  if (TERMINAL_STATES.has(currentState)) {
    throw new AppError({
      statusCode: 409,
      code: 'TERMINAL_STATE',
      message: `Care Mission is ${currentState} and cannot be modified without an authorized reopen procedure.`,
    });
  }
}

/**
 * Locks the authoritative Care Mission row inside an existing transaction
 * and enforces strict tenant isolation.
 */
export async function lockMissionForUpdate(
  tx: DatabaseClient,
  missionId: string,
  tenantId: string
): Promise<LockedMissionRow> {
  const res = await tx.query<LockedMissionRow>(
    `SELECT id, tenant_id, mission_code, current_state, current_version_number,
            responsible_dispatcher_id, jurisdiction_code
     FROM care_missions
     WHERE id = $1
     FOR UPDATE`,
    [missionId]
  );
  const mission = res.rows[0];
  if (!mission || mission.tenant_id !== tenantId) {
    throw Errors.notFound('Care Mission not found.');
  }
  return mission;
}

export interface ApplyMissionTransitionParams {
  missionId: string;
  principal: AuthenticatedPrincipal;
  nextState: MissionState;
  expectedVersion?: number;
  reason?: string;
  closureEvidenceRef?: string;
  authorizedExceptionReason?: string;
  eventType?: string;
  source?: string;
  auditAction?: string;
  auditSource?: string;
  visibilityScope?: OutboxBroadcast['visibilityScope'];
  evidenceReference?: string | null;
  payload?: Record<string, unknown>;
  idempotencyKey?: string;
  occurredAt?: string;
  /** Optional already-locked row from caller to avoid redundant locking within the same tx. */
  lockedMission?: LockedMissionRow;
  /**
   * Internal orchestrator flag ONLY (e.g., assignment authorization, referral initiation).
   * Still enforces known/non-terminal state checks, FOR UPDATE lock, version bump,
   * mission_status_history, mission_events, domain_outbox_events, and audit_events.
   * Never expose to public transition HTTP endpoints.
   */
  allowOrchestratedJump?: boolean;
}

export interface AppliedMissionTransitionResult {
  missionId: string;
  missionCode: string;
  previousState: MissionState;
  canonicalPreviousStage: string;
  currentState: MissionState;
  canonicalCurrentStage: string;
  versionNumber: number;
  eventId: string;
  outboxEvent: OutboxBroadcast;
}

/**
 * Central transactional Care Mission state-transition engine.
 *
 * Guarantees:
 * - Locks `care_missions` with `SELECT ... FOR UPDATE` inside caller's transaction.
 * - Rejects unknown states (400), terminal states (409 TERMINAL_STATE), stale
 *   `expectedVersion` (409 CONCURRENT_MODIFICATION), invalid jumps (400), and
 *   unauthorized role transitions (403) using the authoritative state machine.
 * - Increments `current_version_number` exactly once per transition.
 * - Writes `mission_status_history`, `mission_events`, `mission_outbox_events`,
 *   `audit_events`, and (for terminal completion) `mission_closures` atomically.
 * - Returns `outboxEvent` so the caller publishes to `missionOutboxBus` strictly
 *   AFTER the database transaction commits.
 */
export async function assertAndApplyMissionTransition(
  tx: DatabaseClient,
  params: ApplyMissionTransitionParams
): Promise<AppliedMissionTransitionResult> {
  const occurredAt = params.occurredAt ?? new Date().toISOString();
  const mission =
    params.lockedMission ??
    (await lockMissionForUpdate(tx, params.missionId, params.principal.tenantId));

  if (mission.tenant_id !== params.principal.tenantId) {
    throw Errors.notFound('Care Mission not found.');
  }

  if (!isKnownMissionState(mission.current_state)) {
    throw new AppError({
      statusCode: 400,
      code: 'INVALID_TRANSITION',
      message: `Unrecognized current Care Mission state: ${mission.current_state}.`,
    });
  }

  if (!isKnownMissionState(params.nextState)) {
    throw new AppError({
      statusCode: 400,
      code: 'INVALID_TRANSITION',
      message: `Unrecognized target Care Mission state: ${params.nextState}.`,
    });
  }

  if (TERMINAL_STATES.has(mission.current_state)) {
    throw new AppError({
      statusCode: 409,
      code: 'TERMINAL_STATE',
      message: `Care Mission is ${mission.current_state} and cannot be modified without an authorized reopen procedure.`,
    });
  }

  if (
    params.expectedVersion !== undefined &&
    mission.current_version_number !== params.expectedVersion
  ) {
    throw new AppError({
      statusCode: 409,
      code: 'CONCURRENT_MODIFICATION',
      message: `Version conflict: expected ${params.expectedVersion}, current version is ${mission.current_version_number}.`,
    });
  }

  const validation = validateMissionTransition({
    currentState: mission.current_state,
    nextState: params.nextState,
    actorRole: params.principal.role,
    reason: params.reason,
    closureEvidenceRef: params.closureEvidenceRef,
    authorizedExceptionReason: params.authorizedExceptionReason,
  });

  if (!validation.ok && !params.allowOrchestratedJump) {
    const statusCode =
      validation.code === 'FORBIDDEN_TRANSITION'
        ? 403
        : validation.code === 'TERMINAL_STATE'
          ? 409
          : 400;
    throw new AppError({
      statusCode,
      code: validation.code,
      message: validation.message,
    });
  }

  const nextVersion = mission.current_version_number + 1;
  const visibilityScope = params.visibilityScope ?? 'CARE_TEAM';
  const eventType = params.eventType ?? `state_${params.nextState.toLowerCase()}`;
  const source = params.source ?? 'API';
  const auditAction = params.auditAction ?? 'MISSION_STATE_TRANSITION';
  const auditSource = params.auditSource ?? 'MISSIONS_API';
  const evidenceRef = params.evidenceReference ?? params.closureEvidenceRef ?? null;

  await tx.query(
    `UPDATE care_missions
     SET current_state = $1,
         current_version_number = $2,
         updated_at = $3
     WHERE id = $4`,
    [params.nextState, nextVersion, occurredAt, mission.id]
  );

  if (params.nextState === 'CLOSED' || params.nextState === 'MISSION_COMPLETED') {
    await tx.query(
      `INSERT INTO mission_closures (
         care_mission_id, closure_type, closed_by_user_id,
         closure_evidence_ref, authorized_exception_reason, summary, closed_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7)
       ON CONFLICT (care_mission_id) DO NOTHING`,
      [
        mission.id,
        params.closureEvidenceRef ? 'HANDOVER_COMPLETED' : 'EXCEPTION_CLOSED',
        params.principal.userId,
        params.closureEvidenceRef ?? null,
        params.authorizedExceptionReason ?? null,
        params.reason || 'Mission closed through validated lifecycle transition.',
        occurredAt,
      ]
    );
  }

  // Cleanly release active resources and close open downstream records on cancellation
  // inside the SAME transaction (never leaves ambulances locked, stale offers open,
  // orphaned referrals active, or unadmitted bed reservations held).
  if (params.nextState === 'CANCELLED' || params.nextState === 'MISSION_CANCELLED') {
    const cancelReason = (params.reason ?? 'Care Mission cancelled.').trim().slice(0, 400);

    const activeAssigns = await tx.query<{ id: string; ambulance_id: string }>(
      `UPDATE ambulance_assignments
       SET assignment_status = 'CANCELLED',
           decline_note = COALESCE(decline_note, $2),
           completed_at = COALESCE(completed_at, $3)
       WHERE care_mission_id = $1
         AND assignment_status IN ('OFFERED','ACCEPTED','EN_ROUTE_TO_PICKUP','AT_PICKUP','TRANSPORTING','AT_HOSPITAL')
       RETURNING id, ambulance_id`,
      [mission.id, `[MISSION_CANCELLED] ${cancelReason}`, occurredAt]
    );

    for (const assign of activeAssigns.rows) {
      await tx.query(
        `INSERT INTO assignment_decisions (
           assignment_id, actor_user_id, decision_type, note, decided_at
         ) VALUES ($1,$2,'DISPATCHER_CANCELLED',$3,$4)`,
        [assign.id, params.principal.userId, `[MISSION_CANCELLED] ${cancelReason}`, occurredAt]
      );
      await tx.query(
        `UPDATE ambulances
         SET operational_status = 'AVAILABLE', updated_at = $2
         WHERE id = $1
           AND operational_status IN ('ASSIGNED','EN_ROUTE_TO_PATIENT')
           AND NOT EXISTS (
             SELECT 1 FROM ambulance_assignments other
             WHERE other.ambulance_id = $1
               AND other.id <> $3
               AND other.assignment_status IN ('OFFERED','ACCEPTED','EN_ROUTE_TO_PICKUP','AT_PICKUP','TRANSPORTING','AT_HOSPITAL')
           )`,
        [assign.ambulance_id, occurredAt, assign.id]
      );
    }

    const cancelledRefs = await tx.query<{ id: string }>(
      `UPDATE referral_requests
       SET status = 'CANCELLED',
           cancelled_by_user_id = $2,
           cancelled_at = $3,
           cancellation_reason = $4,
           version_number = version_number + 1,
           updated_at = $3
       WHERE care_mission_id = $1
         AND status IN ('PENDING','NEEDS_CLARIFICATION','CAPACITY_UNCONFIRMED','ACCEPTED')
       RETURNING id`,
      [mission.id, params.principal.userId, occurredAt, cancelReason]
    );

    for (const ref of cancelledRefs.rows) {
      await tx.query(
        `UPDATE referral_tokens SET token_state = 'CANCELLED'
         WHERE referral_request_id = $1
           AND token_state NOT IN ('HANDOVER_ACKNOWLEDGED','DECLINED','EXPIRED','SUPERSEDED','WITHDRAWN')`,
        [ref.id]
      );
      await tx.query(
        `UPDATE referral_recipients SET recipient_status = 'CANCELLED', responded_at = COALESCE(responded_at, $2)
         WHERE referral_request_id = $1
           AND recipient_status NOT IN ('HANDOVER_ACKNOWLEDGED','DECLINED','EXPIRED','SUPERSEDED','WITHDRAWN')`,
        [ref.id, occurredAt]
      );
    }

    const bedTableRes = await tx.query<{ exists: boolean }>(
      `SELECT EXISTS (
         SELECT 1 FROM information_schema.tables
         WHERE table_schema = current_schema() AND table_name = 'hospital_bed_reservations'
       ) AS exists`
    );
    if (bedTableRes.rows[0]?.exists) {
      const reservedBeds = await tx.query<{ id: string; ledger_id: string }>(
        `UPDATE hospital_bed_reservations
         SET status = 'CANCELLED',
             closed_at = COALESCE(closed_at, $2),
             updated_at = $2
         WHERE care_mission_id = $1
           AND status = 'RESERVED'
         RETURNING id, ledger_id`,
        [mission.id, occurredAt]
      );
      for (const bed of reservedBeds.rows) {
        await tx.query(
          `UPDATE hospital_bed_ledger
           SET reserved_beds = GREATEST(0, reserved_beds - 1),
               version_number = version_number + 1,
               updated_at = $2
           WHERE id = $1`,
          [bed.ledger_id, occurredAt]
        );
        await tx.query(
          `INSERT INTO hospital_bed_ledger_events (
             ledger_id, reservation_id, event_type, actor_user_id, delta_reserved, delta_occupied, reason
           ) VALUES ($1,$2,'CANCELLED',$3,-1,0,$4)`,
          [bed.ledger_id, bed.id, params.principal.userId, `Mission cancelled: ${cancelReason}`]
        );
      }
    }
  }

  await tx.query(
    `INSERT INTO mission_status_history (
       care_mission_id, previous_state, new_state, changed_by_user_id, reason, changed_at
     ) VALUES ($1,$2,$3,$4,$5,$6)`,
    [
      mission.id,
      mission.current_state,
      params.nextState,
      params.principal.userId,
      params.reason ?? null,
      occurredAt,
    ]
  );

  const eventPayload = {
    previousState: mission.current_state,
    nextState: params.nextState,
    version: nextVersion,
    ...(params.payload ?? {}),
  };

  const evRes = await tx.query<{ id: string }>(
    `INSERT INTO mission_events (
       care_mission_id, tenant_id, event_type, actor_user_id, actor_role,
       organization_id, source, idempotency_key, schema_version, reason,
       previous_state, new_state, evidence_reference,
       visibility_scope, payload, event_occurred_at
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,1,$9,$10,$11,$12,$13,$14::jsonb,$15)
     RETURNING id`,
    [
      mission.id,
      mission.tenant_id,
      eventType,
      params.principal.userId,
      params.principal.role,
      params.principal.organizationId ?? null,
      source,
      params.idempotencyKey ?? null,
      params.reason ?? null,
      mission.current_state,
      params.nextState,
      evidenceRef,
      visibilityScope,
      JSON.stringify(eventPayload),
      occurredAt,
    ]
  );
  const eventId = evRes.rows[0]!.id;

  await tx.query(
    `INSERT INTO mission_outbox_events (
       tenant_id, care_mission_id, mission_event_id, event_type, visibility_scope, payload
     ) VALUES ($1,$2,$3,$4,$5,$6::jsonb)`,
    [
      mission.tenant_id,
      mission.id,
      eventId,
      eventType,
      visibilityScope,
      JSON.stringify(eventPayload),
    ]
  );

  // Unified Phase 2 real-time spine: enqueue inside the SAME transaction so every
  // mission state transition gets a real monotonic sequenceId for Last-Event-ID replay.
  await enqueueDomainEvent(tx, {
    eventId,
    tenantId: mission.tenant_id,
    eventType: 'mission.status.changed',
    channelScope: 'MISSION',
    visibilityScope,
    careMissionId: mission.id,
    payload: {
      missionId: mission.id,
      missionCode: mission.mission_code,
      transitionEventType: eventType,
      ...eventPayload,
    },
    isSimulated: false,
    occurredAt,
  });

  // Emit a strictly minimal patient-safe milestone update (no internal payload/notes)
  // so authenticated patients receive real-time SSE updates for their own mission.
  const PATIENT_MILESTONE_STATES = new Set<MissionState>([
    'ASSIGNED',
    'CREW_ACKNOWLEDGED',
    'EN_ROUTE_TO_PATIENT',
    'EN_ROUTE_TO_PICKUP',
    'ON_SCENE',
    'ARRIVED_AT_PICKUP',
    'PATIENT_CONTACT_CONFIRMED',
    'EN_ROUTE_TO_HOSPITAL',
    'ARRIVED_AT_HOSPITAL',
    'HANDOVER_COMPLETED',
    'MISSION_COMPLETED',
    'CANCELLED',
    'MISSION_CANCELLED',
  ]);
  if (visibilityScope === 'CARE_TEAM' && PATIENT_MILESTONE_STATES.has(params.nextState)) {
    await enqueueDomainEvent(tx, {
      tenantId: mission.tenant_id,
      eventType: 'patient.status.changed',
      channelScope: 'MISSION',
      visibilityScope: 'PATIENT_VISIBLE',
      careMissionId: mission.id,
      payload: {
        missionId: mission.id,
        missionCode: mission.mission_code,
        previousState: mission.current_state,
        nextState: params.nextState,
        version: nextVersion,
      },
      isSimulated: false,
      occurredAt,
    });
  }

  await tx.query(
    `INSERT INTO audit_events (
       tenant_id, actor_user_id, actor_role, organization_id,
       action, entity_type, entity_id, previous_state_ref, new_state_ref,
       reason, source, event_timestamp
     ) VALUES ($1,$2,$3,$4,$5,'care_missions',$6,$7::jsonb,$8::jsonb,$9,$10,$11)`,
    [
      mission.tenant_id,
      params.principal.userId,
      params.principal.role,
      params.principal.organizationId ?? null,
      auditAction,
      mission.id,
      JSON.stringify({ state: mission.current_state, version: mission.current_version_number }),
      JSON.stringify({ state: params.nextState, version: nextVersion }),
      params.reason ?? null,
      auditSource,
      occurredAt,
    ]
  );

  const outboxEvent: OutboxBroadcast = {
    tenantId: mission.tenant_id,
    missionId: mission.id,
    eventId,
    eventType,
    visibilityScope,
    occurredAt,
  };

  return {
    missionId: mission.id,
    missionCode: mission.mission_code,
    previousState: mission.current_state,
    canonicalPreviousStage: toCanonicalStage(mission.current_state),
    currentState: params.nextState,
    canonicalCurrentStage: toCanonicalStage(params.nextState),
    versionNumber: nextVersion,
    eventId,
    outboxEvent,
  };
}
