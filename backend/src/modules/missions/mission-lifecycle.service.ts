import crypto from 'node:crypto';
import type { DatabaseClient } from '../../config/database.js';
import { AppError, Errors } from '../../common/errors/app-error.js';
import type { AuthenticatedPrincipal } from '../../common/types/roles.js';
import {
  dispatchInAppNotifications,
  findHospitalStaffUserIds,
} from '../referrals/referral-notification.service.js';
import { createReferral } from '../referrals/referral.service.js';
import { enqueueDomainEvent } from '../events/domain-outbox.service.js';
import {
  acquireIdempotencyLock,
  computeRequestFingerprint,
  lookupIdempotencyRecord,
  recordIdempotencyKey,
} from '../../common/idempotency/idempotency.js';
import { missionOutboxBus, type OutboxBroadcast } from './mission.outbox.js';
import { toCanonicalStage, type MissionState } from './mission.state-machine.js';
import {
  assertAndApplyMissionTransition,
  assertMissionNotTerminal,
  lockMissionForUpdate,
} from './mission-transition.helper.js';

function generateHandoverReference(): string {
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `HO-${new Date().getUTCFullYear()}-${suffix}`;
}

export const ETA_SOURCE_STATES = [
  'SIMULATED_HAVERSINE_FALLBACK',
  'MANUAL_CREW_UPDATE',
  'VERIFIED_ROUTING_PROVIDER',
  'UNAVAILABLE',
] as const;

export type EtaSourceState = (typeof ETA_SOURCE_STATES)[number];

async function assertAssignedCrewAccess(
  tx: DatabaseClient,
  missionId: string,
  principal: AuthenticatedPrincipal
): Promise<{ assignmentId: string; ambulanceId: string; vehicleCode: string; assignmentStatus: string }> {
  const res = await tx.query<{
    assignment_id: string;
    ambulance_id: string;
    vehicle_code: string;
    assignment_status: string;
  }>(
    `SELECT aa.id AS assignment_id, aa.ambulance_id, a.vehicle_code, aa.assignment_status
     FROM ambulance_assignments aa
     JOIN ambulances a ON a.id = aa.ambulance_id
     JOIN ambulance_crews ac ON ac.ambulance_id = a.id AND ac.is_active = TRUE
     JOIN crew_members cm ON cm.crew_id = ac.id AND cm.user_id = $2
     WHERE aa.care_mission_id = $1
       AND aa.assignment_status IN ('OFFERED','ACCEPTED','EN_ROUTE_TO_PICKUP','AT_PICKUP','TRANSPORTING','AT_HOSPITAL')
     ORDER BY aa.assigned_at DESC
     LIMIT 1`,
    [missionId, principal.userId]
  );
  const row = res.rows[0];
  if (!row) {
    throw Errors.forbidden(
      'You are not an authorized crew member on the ambulance assigned to this Care Mission.'
    );
  }
  return {
    assignmentId: row.assignment_id,
    ambulanceId: row.ambulance_id,
    vehicleCode: row.vehicle_code,
    assignmentStatus: row.assignment_status,
  };
}

async function emitEventAndAudit(
  tx: DatabaseClient,
  input: {
    missionId: string;
    tenantId: string;
    eventType: string;
    actorUserId: string;
    actorRole: string;
    organizationId: string | null;
    previousState?: string | null;
    newState?: string | null;
    evidenceReference?: string | null;
    reason: string;
    payload: Record<string, unknown>;
    visibilityScope: OutboxBroadcast['visibilityScope'];
    idempotencyKey?: string;
    auditAction: string;
    occurredAt: string;
  }
): Promise<OutboxBroadcast> {
  const evRes = await tx.query<{ id: string }>(
    `INSERT INTO mission_events (
       care_mission_id, tenant_id, event_type, actor_user_id, actor_role,
       organization_id, source, idempotency_key, schema_version, reason,
       previous_state, new_state, evidence_reference,
       visibility_scope, payload, event_occurred_at
     ) VALUES ($1,$2,$3,$4,$5,$6,'MISSION_LIFECYCLE',$7,1,$8,$9,$10,$11,$12,$13::jsonb,$14)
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
      input.previousState ?? null,
      input.newState ?? null,
      input.evidenceReference ?? null,
      input.visibilityScope,
      JSON.stringify(input.payload),
      input.occurredAt,
    ]
  );
  const eventId = evRes.rows[0]!.id;

  await tx.query(
    `INSERT INTO mission_outbox_events (
       tenant_id, care_mission_id, mission_event_id, event_type, visibility_scope, payload
     ) VALUES ($1,$2,$3,$4,$5,$6::jsonb)`,
    [input.tenantId, input.missionId, eventId, input.eventType, input.visibilityScope, JSON.stringify(input.payload)]
  );
  await enqueueDomainEvent(tx, {
    eventId,
    tenantId: input.tenantId,
    eventType: 'mission.event.recorded',
    channelScope: 'MISSION',
    visibilityScope: input.visibilityScope,
    careMissionId: input.missionId,
    payload: {
      missionId: input.missionId,
      eventType: input.eventType,
      reason: input.reason,
      ...input.payload,
    },
    isSimulated: false,
    occurredAt: input.occurredAt,
  });

  await tx.query(
    `INSERT INTO audit_events (
       tenant_id, actor_user_id, actor_role, organization_id,
       action, entity_type, entity_id, reason, source, event_timestamp
     ) VALUES ($1,$2,$3,$4,$5,'care_missions',$6,$7,'MISSION_LIFECYCLE',$8)`,
    [
      input.tenantId,
      input.actorUserId,
      input.actorRole,
      input.organizationId,
      input.auditAction,
      input.missionId,
      input.reason,
      input.occurredAt,
    ]
  );

  return {
    tenantId: input.tenantId,
    missionId: input.missionId,
    eventId,
    eventType: input.eventType,
    visibilityScope: input.visibilityScope,
    occurredAt: input.occurredAt,
  };
}

/**
 * Crew acknowledges receipt of assigned mission.
 * Strictly AMBULANCE_CREW assigned to the ambulance — dispatcher cannot impersonate crew!
 */
export async function acknowledgeMissionAssignment(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  missionId: string,
  input?: { note?: string; idempotencyKey?: string }
) {
  if (principal.role !== 'AMBULANCE_CREW') {
    throw Errors.forbidden(
      'Only the assigned ambulance crew may acknowledge mission receipt (dispatchers cannot impersonate crew).'
    );
  }
  const nowIso = new Date().toISOString();
  let published: OutboxBroadcast | null = null;

  const res = await db.withTransaction(async (tx) => {
    const requestHash = input?.idempotencyKey
      ? computeRequestFingerprint({
          missionId,
          note: input?.note ?? null,
        })
      : '';

    if (input?.idempotencyKey) {
      await acquireIdempotencyLock(tx, principal.tenantId, input.idempotencyKey);
    }

    // Lock the mission row FIRST so concurrent acknowledge retries serialize cleanly
    // before checking idempotency (fixes real Postgres race where both saw 0 rows).
    const mission = await lockMissionForUpdate(tx, missionId, principal.tenantId);

    if (input?.idempotencyKey) {
      const idem = await lookupIdempotencyRecord(tx, {
        tenantId: principal.tenantId,
        key: input.idempotencyKey,
        expectedScope: 'MISSION_ACKNOWLEDGE',
        actorUserId: principal.userId,
        requestHash,
      });
      if (idem.hit) {
        const currentAssign = await tx.query<{ assignment_status: string }>(
          `SELECT assignment_status FROM ambulance_assignments WHERE care_mission_id = $1 ORDER BY assigned_at DESC LIMIT 1`,
          [missionId]
        );
        return {
          deduplicated: true,
          missionId,
          currentState: mission.current_state,
          versionNumber: mission.current_version_number,
          assignmentStatus: currentAssign.rows[0]?.assignment_status ?? 'ACCEPTED',
        };
      }

      const existing = await tx.query<{ id: string }>(
        `SELECT id FROM mission_events WHERE care_mission_id = $1 AND idempotency_key = $2`,
        [missionId, input.idempotencyKey]
      );
      if (existing.rows[0]) {
        const currentAssign = await tx.query<{ assignment_status: string }>(
          `SELECT assignment_status FROM ambulance_assignments WHERE care_mission_id = $1 ORDER BY assigned_at DESC LIMIT 1`,
          [missionId]
        );
        return {
          deduplicated: true,
          missionId,
          currentState: mission.current_state,
          versionNumber: mission.current_version_number,
          assignmentStatus: currentAssign.rows[0]?.assignment_status ?? 'ACCEPTED',
        };
      }
    }

    const crew = await assertAssignedCrewAccess(tx, missionId, principal);

    // If a hospital referral already advanced mission.current_state past assignment
    // (e.g. FACILITY_COORDINATION_PENDING) before the crew acknowledged their offer,
    // record the crew acknowledgement on the authoritative assignment without
    // reverting or corrupting the mission/referral state.
    const POST_ASSIGNMENT_COORD_STATES = new Set<string>([
      'FACILITY_COORDINATION_PENDING',
      'REFERRAL_PENDING',
      'FACILITY_ACCEPTED',
      'DESTINATION_ACCEPTED',
    ]);
    const preserveReferralState =
      crew.assignmentStatus === 'OFFERED' &&
      POST_ASSIGNMENT_COORD_STATES.has(mission.current_state);

    let previousState = mission.current_state;
    let currentState = mission.current_state;
    let versionNumber = mission.current_version_number;

    if (preserveReferralState) {
      published = await emitEventAndAudit(tx, {
        missionId,
        tenantId: mission.tenant_id,
        eventType: 'crew_acknowledged',
        actorUserId: principal.userId,
        actorRole: principal.role,
        organizationId: principal.organizationId ?? null,
        previousState: mission.current_state,
        newState: mission.current_state,
        reason:
          input?.note ??
          `${crew.vehicleCode} crew acknowledged mission receipt during active facility coordination (${mission.current_state}).`,
        payload: {
          ambulanceId: crew.ambulanceId,
          vehicleCode: crew.vehicleCode,
          assignmentId: crew.assignmentId,
          preservedMissionState: mission.current_state,
        },
        visibilityScope: 'CARE_TEAM',
        idempotencyKey: input?.idempotencyKey,
        auditAction: 'MISSION_CREW_ACKNOWLEDGED',
        occurredAt: nowIso,
      });
    } else {
      const applied = await assertAndApplyMissionTransition(tx, {
        missionId,
        principal,
        lockedMission: mission,
        nextState: 'CREW_ACKNOWLEDGED',
        eventType: 'crew_acknowledged',
        source: 'MISSION_LIFECYCLE',
        auditAction: 'MISSION_CREW_ACKNOWLEDGED',
        auditSource: 'MISSION_LIFECYCLE',
        reason: input?.note ?? `${crew.vehicleCode} crew acknowledged mission receipt.`,
        payload: { ambulanceId: crew.ambulanceId, vehicleCode: crew.vehicleCode },
        visibilityScope: 'CARE_TEAM',
        idempotencyKey: input?.idempotencyKey,
        occurredAt: nowIso,
      });
      previousState = applied.previousState;
      currentState = applied.currentState;
      versionNumber = applied.versionNumber;
      published = applied.outboxEvent;
    }

    await tx.query(
      `UPDATE ambulance_assignments
       SET assignment_status = 'ACCEPTED', acknowledged_at = COALESCE(acknowledged_at, $2)
       WHERE id = $1`,
      [crew.assignmentId, nowIso]
    );
    await tx.query(
      `INSERT INTO assignment_decisions (assignment_id, actor_user_id, decision_type, note, decided_at)
       VALUES ($1,$2,'CREW_ACCEPTED',$3,$4)`,
      [crew.assignmentId, principal.userId, input?.note ?? 'Crew acknowledged mission receipt.', nowIso]
    );
    await tx.query(
      `INSERT INTO mission_participants (care_mission_id, organization_id, user_id, participant_role, access_scope, joined_at)
       SELECT $1, $2, $3, 'AMBULANCE_CREW', 'ASSIGNED_CREW', $4
       WHERE $2::uuid IS NOT NULL
         AND NOT EXISTS (
           SELECT 1 FROM mission_participants
           WHERE care_mission_id = $1 AND user_id = $3 AND participant_role = 'AMBULANCE_CREW'
         )`,
      [missionId, principal.organizationId ?? null, principal.userId, nowIso]
    );

    if (mission.responsible_dispatcher_id) {
      await dispatchInAppNotifications(tx, {
        tenantId: mission.tenant_id,
        careMissionId: missionId,
        recipientUserIds: [mission.responsible_dispatcher_id],
        eventType: 'CREW_ACKNOWLEDGED',
        title: `Crew Acknowledged ${mission.mission_code}`,
        body: `Unit ${crew.vehicleCode} acknowledged receipt of the mission.`,
        idempotencyBaseKey: `crew-ack:${missionId}:${crew.assignmentId}`,
      });
    }

    if (input?.idempotencyKey) {
      await recordIdempotencyKey(tx, {
        tenantId: principal.tenantId,
        key: input.idempotencyKey,
        eventScope: 'MISSION_ACKNOWLEDGE',
        actorUserId: principal.userId,
        requestHash,
        resultEntityType: 'care_mission',
        resultEntityId: missionId,
      });
    }

    return {
      deduplicated: false,
      missionId,
      vehicleCode: crew.vehicleCode,
      assignmentStatus: 'ACCEPTED',
      previousState,
      currentState,
      versionNumber,
      preservedReferralState: preserveReferralState,
    };
  });

  if (published) missionOutboxBus.publish(published);
  return res;
}

/**
 * Fast, minimal operational escalation action.
 * Never diagnoses, never recommends treatment, never auto-changes hospital!
 */
export async function escalateMission(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  missionId: string,
  input: {
    category:
      | 'CONDITION_CHANGE_REPORTED'
      | 'OPERATIONAL_DELAY'
      | 'ROUTE_HAZARD'
      | 'EQUIPMENT_ISSUE'
      | 'HANDOVER_DELAY'
      | 'OTHER';
    note: string;
    idempotencyKey?: string;
  }
) {
  if (!['AMBULANCE_CREW', 'DISPATCHER', 'HOSPITAL', 'ADMIN'].includes(principal.role)) {
    throw Errors.forbidden('Insufficient permissions to escalate this mission.');
  }
  const nowIso = new Date().toISOString();
  let published: OutboxBroadcast | null = null;

  const out = await db.withTransaction(async (tx) => {
    if (input.idempotencyKey) {
      const existing = await tx.query<{ id: string }>(
        `SELECT id FROM mission_events WHERE care_mission_id = $1 AND idempotency_key = $2`,
        [missionId, input.idempotencyKey]
      );
      if (existing.rows[0]) {
        return { deduplicated: true, missionId };
      }
    }

    const mission = await lockMissionForUpdate(tx, missionId, principal.tenantId);
    assertMissionNotTerminal(mission.current_state);

    if (principal.role === 'AMBULANCE_CREW') {
      await assertAssignedCrewAccess(tx, missionId, principal);
    } else if (principal.role === 'DISPATCHER') {
      if (
        principal.jurisdictionCodes.length > 0 &&
        !principal.jurisdictionCodes.includes(mission.jurisdiction_code)
      ) {
        throw Errors.forbidden('Mission is outside your authorized jurisdiction.');
      }
    } else if (principal.role === 'HOSPITAL') {
      const check = await tx.query(
        `SELECT 1 FROM referral_requests rr JOIN hospitals h ON h.id = rr.receiving_hospital_id
         WHERE rr.care_mission_id = $1 AND h.organization_id = $2`,
        [missionId, principal.organizationId ?? null]
      );
      if (!check.rows[0]) {
        throw Errors.forbidden('Cannot escalate a mission not referred to your hospital.');
      }
    }

    // Record active escalation WITHOUT overwriting current lifecycle state
    await tx.query(
      `UPDATE care_missions
       SET has_active_escalation = TRUE,
           active_escalation_category = $2,
           active_escalation_at = $3,
           updated_at = $3
       WHERE id = $1`,
      [missionId, input.category, nowIso]
    );
    await tx.query(
      `INSERT INTO mission_exceptions (
         care_mission_id, tenant_id, exception_type, severity, status,
         summary, detail, raised_by_user_id
       ) VALUES ($1,$2,'OTHER','HIGH','OPEN',$3,$4::jsonb,$5)`,
      [
        missionId,
        mission.tenant_id,
        `Operational escalation (${input.category}): ${input.note.trim()}`,
        JSON.stringify({ category: input.category, actorRole: principal.role }),
        principal.userId,
      ]
    );

    published = await emitEventAndAudit(tx, {
      missionId,
      tenantId: mission.tenant_id,
      eventType: 'mission_escalated_alert',
      actorUserId: principal.userId,
      actorRole: principal.role,
      organizationId: principal.organizationId ?? null,
      previousState: mission.current_state,
      newState: mission.current_state,
      reason: `[${input.category}] ${input.note.trim()}`,
      payload: { category: input.category },
      visibilityScope: 'CARE_TEAM',
      idempotencyKey: input.idempotencyKey,
      auditAction: 'MISSION_ESCALATED',
      occurredAt: nowIso,
    });

    // Notify dispatcher & accepted receiving hospital (if one exists)
    const recipients: string[] = [];
    if (mission.responsible_dispatcher_id) recipients.push(mission.responsible_dispatcher_id);

    const hospRes = await tx.query<{ hospital_id: string; org_id: string }>(
      `SELECT h.id AS hospital_id, h.organization_id AS org_id
       FROM referral_requests rr JOIN hospitals h ON h.id = rr.receiving_hospital_id
       WHERE rr.care_mission_id = $1 AND rr.status = 'ACCEPTED' LIMIT 1`,
      [missionId]
    );
    if (hospRes.rows[0]) {
      const staff = await findHospitalStaffUserIds(tx, hospRes.rows[0].hospital_id, hospRes.rows[0].org_id);
      recipients.push(...staff);
    }

    await dispatchInAppNotifications(tx, {
      tenantId: mission.tenant_id,
      careMissionId: missionId,
      recipientUserIds: recipients,
      eventType: 'MISSION_ESCALATED',
      title: `Escalation Alert: ${mission.mission_code} (${input.category})`,
      body: input.note.trim().slice(0, 200),
      idempotencyBaseKey: `esc:${missionId}:${nowIso}`,
    });

    return {
      deduplicated: false,
      missionId,
      currentState: mission.current_state,
      hasActiveEscalation: true,
      category: input.category,
      escalatedAt: nowIso,
    };
  });

  if (published) missionOutboxBus.publish(published);
  return out;
}

/**
 * Updates mission ETA with strict provenance validation.
 * NEVER labels simulated or manual updates as verified routing!
 */
export async function updateMissionEta(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  missionId: string,
  input: {
    etaMinSeconds: number;
    etaMaxSeconds: number;
    etaSource: EtaSourceState;
    lastLocationUpdatedAt?: string;
    idempotencyKey?: string;
  }
) {
  if (!['AMBULANCE_CREW', 'DISPATCHER', 'ADMIN'].includes(principal.role)) {
    throw Errors.forbidden('Insufficient permissions to update mission ETA.');
  }
  const nowIso = new Date().toISOString();
  const isSimulated = input.etaSource === 'SIMULATED_HAVERSINE_FALLBACK';
  let published: OutboxBroadcast | null = null;

  const result = await db.withTransaction(async (tx) => {
    const mission = await lockMissionForUpdate(tx, missionId, principal.tenantId);
    assertMissionNotTerminal(mission.current_state);
    if (principal.role === 'AMBULANCE_CREW') {
      await assertAssignedCrewAccess(tx, missionId, principal);
    }

    await tx.query(
      `UPDATE care_missions
       SET latest_eta_min_seconds = $2,
           latest_eta_max_seconds = $3,
           latest_eta_source = $4,
           latest_eta_is_simulated = $5,
           latest_eta_updated_at = $6,
           last_location_updated_at = COALESCE($7, last_location_updated_at),
           updated_at = $6
       WHERE id = $1`,
      [
        missionId,
        input.etaMinSeconds,
        input.etaMaxSeconds,
        input.etaSource,
        isSimulated,
        nowIso,
        input.lastLocationUpdatedAt ?? null,
      ]
    );

    // Keep active accepted/pending referral ETA in sync
    await tx.query(
      `UPDATE referral_requests
       SET eta_min_seconds = $2,
           eta_max_seconds = $3,
           eta_source = $4,
           is_simulated_eta = $5,
           eta_updated_at = $6,
           updated_at = $6
       WHERE care_mission_id = $1
         AND status IN ('PENDING','NEEDS_CLARIFICATION','CAPACITY_UNCONFIRMED','ACCEPTED')`,
      [missionId, input.etaMinSeconds, input.etaMaxSeconds, input.etaSource, isSimulated, nowIso]
    );

    published = await emitEventAndAudit(tx, {
      missionId,
      tenantId: mission.tenant_id,
      eventType: 'mission_eta_updated',
      actorUserId: principal.userId,
      actorRole: principal.role,
      organizationId: principal.organizationId ?? null,
      previousState: mission.current_state,
      newState: mission.current_state,
      reason: `ETA range updated: ${Math.round(input.etaMinSeconds / 60)}–${Math.round(input.etaMaxSeconds / 60)} min (${input.etaSource}).`,
      payload: {
        etaMinSeconds: input.etaMinSeconds,
        etaMaxSeconds: input.etaMaxSeconds,
        etaSource: input.etaSource,
        isSimulated,
      },
      visibilityScope: 'CARE_TEAM',
      idempotencyKey: input.idempotencyKey,
      auditAction: 'MISSION_ETA_UPDATED',
      occurredAt: nowIso,
    });

    return {
      missionId,
      etaMinSeconds: input.etaMinSeconds,
      etaMaxSeconds: input.etaMaxSeconds,
      etaSource: input.etaSource,
      isSimulated,
      updatedAt: nowIso,
    };
  });

  if (published) missionOutboxBus.publish(published);
  return result;
}

/**
 * Guarded destination change workflow:
 * - Never deletes or rewrites historical referrals.
 * - If a PENDING referral exists, creates a replacement PENDING referral via Prompt 07 referral service.
 * - If an ACCEPTED referral already exists, sets DESTINATION_CHANGE_PENDING & records an auditable request
 *   without auto-cancelling the existing accepted hospital!
 */
export async function requestDestinationChange(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  missionId: string,
  input: {
    newReceivingHospitalId: string;
    reason: string;
    requiredCapabilityCode?: string;
    idempotencyKey?: string;
  }
) {
  if (principal.role !== 'DISPATCHER' && principal.role !== 'ADMIN') {
    throw Errors.forbidden('Only authorized dispatchers or administrators may request destination changes.');
  }

  const mRes = await db.query<{
    id: string;
    tenant_id: string;
    current_state: MissionState;
    jurisdiction_code: string;
  }>(
    `SELECT id, tenant_id, current_state, jurisdiction_code FROM care_missions WHERE id = $1`,
    [missionId]
  );
  const mission = mRes.rows[0];
  if (!mission || mission.tenant_id !== principal.tenantId) {
    throw Errors.notFound('Care Mission not found.');
  }
  assertMissionNotTerminal(mission.current_state);

  const activeRefs = await db.query<{ id: string; status: string; receiving_hospital_id: string | null }>(
    `SELECT id, status, receiving_hospital_id
     FROM referral_requests
     WHERE care_mission_id = $1
       AND status IN ('ACCEPTED', 'PENDING', 'NEEDS_CLARIFICATION', 'CAPACITY_UNCONFIRMED')
     ORDER BY attempt_sequence DESC`,
    [missionId]
  );

  const accepted = activeRefs.rows.find((r) => r.status === 'ACCEPTED');
  const pending = activeRefs.rows.find((r) => r.status !== 'ACCEPTED');

  // Guarded path when an ACCEPTED referral already exists: do NOT auto-cancel it!
  if (accepted) {
    const nowIso = new Date().toISOString();
    let published: OutboxBroadcast | null = null;
    const dedup = await db.withTransaction(async (tx) => {
      if (input.idempotencyKey) {
        const existing = await tx.query<{ id: string }>(
          `SELECT id FROM mission_events WHERE care_mission_id = $1 AND idempotency_key = $2`,
          [missionId, input.idempotencyKey]
        );
        if (existing.rows[0]) {
          return true;
        }
      }
      const applied = await assertAndApplyMissionTransition(tx, {
        missionId,
        principal,
        nextState: 'DESTINATION_CHANGE_PENDING',
        eventType: 'destination_change_requested',
        source: 'MISSION_LIFECYCLE',
        auditAction: 'DESTINATION_CHANGE_REQUESTED',
        auditSource: 'MISSION_LIFECYCLE',
        reason: `Destination change requested (existing accepted referral preserved): ${input.reason}`,
        payload: {
          existingAcceptedReferralId: accepted.id,
          requestedHospitalId: input.newReceivingHospitalId,
        },
        visibilityScope: 'CARE_TEAM',
        idempotencyKey: input.idempotencyKey,
        occurredAt: nowIso,
      });
      published = applied.outboxEvent;
      return false;
    });
    if (published) missionOutboxBus.publish(published);
    return {
      deduplicated: dedup,
      mode: 'GUARDED_ACCEPTED_EXISTS',
      existingAcceptedReferralId: accepted.id,
      message:
        'Existing accepted referral preserved. Cancel the accepted referral explicitly only after replacement coordination is confirmed.',
      currentState: 'DESTINATION_CHANGE_PENDING',
    };
  }

  // Safe path when no ACCEPTED referral exists: supersede pending referral cleanly via Prompt 07 service!
  const created = await createReferral(db, principal, {
    missionId,
    receivingHospitalId: input.newReceivingHospitalId,
    requiredCapabilityCode: input.requiredCapabilityCode,
    operationalSummary: `Destination change: ${input.reason}`,
    supersedeActivePendingId: pending?.id,
    idempotencyKey: input.idempotencyKey,
  });

  await db.query(
    `UPDATE care_missions SET destination_change_pending_referral_id = $2 WHERE id = $1`,
    [missionId, created.referral.id]
  );

  return {
    mode: 'PENDING_REPLACEMENT_CREATED',
    supersededReferralId: pending?.id ?? null,
    referral: created.referral,
  };
}

/**
 * Records explicit arrival at receiving hospital.
 * Does NOT mark handover complete!
 */
export async function recordHospitalArrival(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  missionId: string,
  input?: { note?: string; idempotencyKey?: string }
) {
  if (!['HOSPITAL', 'AMBULANCE_CREW', 'DISPATCHER', 'ADMIN'].includes(principal.role)) {
    throw Errors.forbidden('Insufficient permissions to record hospital arrival.');
  }
  const nowIso = new Date().toISOString();
  let published: OutboxBroadcast | null = null;

  const res = await db.withTransaction(async (tx) => {
    const mission = await lockMissionForUpdate(tx, missionId, principal.tenantId);

    if (principal.role === 'AMBULANCE_CREW') {
      await assertAssignedCrewAccess(tx, missionId, principal);
    } else if (principal.role === 'HOSPITAL') {
      const hCheck = await tx.query(
        `SELECT 1 FROM referral_requests rr JOIN hospitals h ON h.id = rr.receiving_hospital_id
         WHERE rr.care_mission_id = $1 AND h.organization_id = $2`,
        [missionId, principal.organizationId ?? null]
      );
      if (!hCheck.rows[0]) {
        throw Errors.forbidden('Cannot record arrival for a mission not referred to your hospital.');
      }
    }

    const applied = await assertAndApplyMissionTransition(tx, {
      missionId,
      principal,
      lockedMission: mission,
      nextState: 'ARRIVED_AT_HOSPITAL',
      eventType: 'hospital_arrival_confirmed',
      source: 'MISSION_LIFECYCLE',
      auditAction: 'MISSION_HOSPITAL_ARRIVAL',
      auditSource: 'MISSION_LIFECYCLE',
      reason: input?.note ?? 'Arrival confirmed at receiving hospital (handover NOT yet completed).',
      payload: { handoverCompleted: false },
      visibilityScope: 'CARE_TEAM',
      idempotencyKey: input?.idempotencyKey,
      occurredAt: nowIso,
    });

    await tx.query(
      `UPDATE referral_requests
       SET arrival_status = 'ARRIVED', arrived_at = COALESCE(arrived_at, $2), updated_at = $2
       WHERE care_mission_id = $1 AND status IN ('ACCEPTED','PENDING','NEEDS_CLARIFICATION')`,
      [missionId, nowIso]
    );

    published = applied.outboxEvent;

    return {
      missionId,
      currentState: applied.currentState,
      versionNumber: applied.versionNumber,
      arrivedAt: nowIso,
    };
  });

  if (published) missionOutboxBus.publish(published);
  return res;
}

/**
 * Initiates structured hospital handover (HANDOVER_IN_PROGRESS).
 * Requires arrival state and an existing referral; hospital MUST explicitly acknowledge completion!
 */
export async function initiateHandover(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  missionId: string,
  input?: { handoverNotes?: string; outstandingIssue?: string; idempotencyKey?: string }
) {
  if (!['AMBULANCE_CREW', 'DISPATCHER', 'ADMIN'].includes(principal.role)) {
    throw Errors.forbidden('Only assigned crew, dispatchers, or admins may initiate handover.');
  }
  const nowIso = new Date().toISOString();
  let published: OutboxBroadcast | null = null;

  const out = await db.withTransaction(async (tx) => {
    const mission = await lockMissionForUpdate(tx, missionId, principal.tenantId);

    if (principal.role === 'AMBULANCE_CREW') {
      await assertAssignedCrewAccess(tx, missionId, principal);
    }

    assertMissionNotTerminal(mission.current_state);

    if (
      !['ARRIVED_AT_HOSPITAL', 'ARRIVED_AT_FACILITY', 'AT_RECEIVING_FACILITY', 'HANDOVER_PENDING'].includes(
        mission.current_state
      )
    ) {
      throw new AppError({
        statusCode: 409,
        code: 'ARRIVAL_REQUIRED_BEFORE_HANDOVER',
        message: `Cannot initiate handover while mission is in state ${mission.current_state}. Confirm hospital arrival first.`,
      });
    }

    const refRes = await tx.query<{
      id: string;
      receiving_hospital_id: string;
      org_id: string;
      token_id: string | null;
    }>(
      `SELECT rr.id, rr.receiving_hospital_id, h.organization_id AS org_id,
              (SELECT id FROM referral_tokens rt WHERE rt.referral_request_id = rr.id ORDER BY created_at DESC LIMIT 1) AS token_id
       FROM referral_requests rr
       JOIN hospitals h ON h.id = rr.receiving_hospital_id
       WHERE rr.care_mission_id = $1 AND rr.status IN ('ACCEPTED','HANDOVER_ACKNOWLEDGED')
       ORDER BY rr.attempt_sequence DESC LIMIT 1`,
      [missionId]
    );
    const ref = refRes.rows[0];
    if (!ref) {
      throw new AppError({
        statusCode: 409,
        code: 'ACCEPTED_REFERRAL_REQUIRED',
        message: 'An explicitly ACCEPTED receiving hospital referral is required before initiating standard handover.',
      });
    }

    const ambRes = await tx.query<{ ambulance_id: string }>(
      `SELECT ambulance_id FROM ambulance_assignments WHERE care_mission_id = $1 ORDER BY assigned_at DESC LIMIT 1`,
      [missionId]
    );

    const handoverRef = generateHandoverReference();
    let hoRes: { rows: Array<{ id: string }> };
    try {
      hoRes = await tx.query<{ id: string }>(
        `INSERT INTO referral_handover_records (
           care_mission_id, referral_request_id, referral_token_id,
           receiving_hospital_id, sending_ambulance_id,
           initiated_by_user_id, initiated_at,
           handover_reference, handover_status, handover_notes, outstanding_issue, handed_over_at
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'HANDOVER_IN_PROGRESS',$9,$10,$7)
         RETURNING id`,
        [
          missionId,
          ref.id,
          ref.token_id,
          ref.receiving_hospital_id,
          ambRes.rows[0]?.ambulance_id ?? null,
          principal.userId,
          nowIso,
          handoverRef,
          input?.handoverNotes?.trim() || null,
          input?.outstandingIssue?.trim() || null,
        ]
      );
    } catch (err) {
      if ((err as { code?: string })?.code === '23505') {
        throw new AppError({
          statusCode: 409,
          code: 'HANDOVER_ALREADY_IN_PROGRESS',
          message: 'A handover is already in progress for this Care Mission.',
        });
      }
      throw err;
    }

    const applied = await assertAndApplyMissionTransition(tx, {
      missionId,
      principal,
      lockedMission: mission,
      nextState: 'HANDOVER_IN_PROGRESS',
      eventType: 'handover_initiated',
      source: 'MISSION_LIFECYCLE',
      auditAction: 'HANDOVER_INITIATED',
      auditSource: 'MISSION_LIFECYCLE',
      evidenceReference: handoverRef,
      reason: `Handover ${handoverRef} initiated; awaiting explicit hospital acknowledgement.`,
      payload: { handoverId: hoRes.rows[0]!.id, handoverReference: handoverRef },
      visibilityScope: 'CARE_TEAM',
      idempotencyKey: input?.idempotencyKey,
      occurredAt: nowIso,
    });

    await tx.query(
      `UPDATE referral_requests SET arrival_status = 'HANDOVER_INITIATED', updated_at = $2 WHERE id = $1`,
      [ref.id, nowIso]
    );

    published = applied.outboxEvent;

    const staffIds = await findHospitalStaffUserIds(tx, ref.receiving_hospital_id, ref.org_id);
    await dispatchInAppNotifications(tx, {
      tenantId: mission.tenant_id,
      careMissionId: missionId,
      referralRequestId: ref.id,
      recipientOrganizationId: ref.org_id,
      recipientUserIds: staffIds,
      eventType: 'HANDOVER_INITIATED',
      title: `Handover Awaiting Acknowledgement (${mission.mission_code})`,
      body: `Handover ${handoverRef} initiated. Explicit hospital acknowledgement required.`,
      idempotencyBaseKey: `ho-init:${hoRes.rows[0]!.id}`,
    });

    return {
      handoverId: hoRes.rows[0]!.id,
      handoverReference: handoverRef,
      handoverStatus: 'HANDOVER_IN_PROGRESS',
      missionState: applied.currentState,
      versionNumber: applied.versionNumber,
    };
  });

  if (published) missionOutboxBus.publish(published);
  return out;
}

/**
 * Hospital explicitly acknowledges handover initiation.
 * Strictly HOSPITAL role bound to the receiving hospital!
 */
export async function acknowledgeHandover(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  missionId: string,
  input?: { note?: string; outstandingIssue?: string }
) {
  if (principal.role !== 'HOSPITAL') {
    throw Errors.forbidden('Only an authorized receiving hospital representative may acknowledge handover.');
  }
  const nowIso = new Date().toISOString();
  let published: OutboxBroadcast | null = null;

  const out = await db.withTransaction(async (tx) => {
    const hoRes = await tx.query<{
      id: string;
      handover_reference: string;
      handover_status: string;
      receiving_hospital_id: string;
      hospital_org_id: string;
      tenant_id: string;
    }>(
      `SELECT ho.id, ho.handover_reference, ho.handover_status, ho.receiving_hospital_id,
              h.organization_id AS hospital_org_id, cm.tenant_id
       FROM referral_handover_records ho
       JOIN hospitals h ON h.id = ho.receiving_hospital_id
       JOIN care_missions cm ON cm.id = ho.care_mission_id
       WHERE ho.care_mission_id = $1
       ORDER BY ho.handed_over_at DESC
       LIMIT 1
       FOR UPDATE OF ho`,
      [missionId]
    );
    const ho = hoRes.rows[0];
    if (!ho || ho.tenant_id !== principal.tenantId) {
      throw Errors.notFound('No active handover record found for this Care Mission.');
    }
    if (ho.hospital_org_id !== principal.organizationId) {
      throw Errors.forbidden('You cannot acknowledge handover for another hospital.');
    }

    // Idempotent retry protection: do not overwrite timestamps or emit duplicate events
    // if this handover was already acknowledged or completed.
    if (ho.handover_status === 'ACKNOWLEDGED' || ho.handover_status === 'HANDOVER_COMPLETED') {
      return {
        deduplicated: true,
        handoverId: ho.id,
        handoverReference: ho.handover_reference,
        handoverStatus: ho.handover_status,
        acknowledgedAt: null,
      };
    }

    await tx.query(
      `UPDATE referral_handover_records
       SET acknowledged_by_user_id = $2,
           acknowledged_at = COALESCE(acknowledged_at, $3),
           handover_status = 'ACKNOWLEDGED',
           outstanding_issue = COALESCE($4, outstanding_issue),
           handover_notes = COALESCE($5, handover_notes)
       WHERE id = $1`,
      [ho.id, principal.userId, nowIso, input?.outstandingIssue ?? null, input?.note ?? null]
    );

    published = await emitEventAndAudit(tx, {
      missionId,
      tenantId: ho.tenant_id,
      eventType: 'handover_hospital_acknowledged',
      actorUserId: principal.userId,
      actorRole: principal.role,
      organizationId: principal.organizationId ?? null,
      evidenceReference: ho.handover_reference,
      reason: input?.note ?? `Receiving hospital acknowledged handover ${ho.handover_reference}.`,
      payload: { handoverId: ho.id, handoverReference: ho.handover_reference },
      visibilityScope: 'CARE_TEAM',
      auditAction: 'HANDOVER_ACKNOWLEDGED',
      occurredAt: nowIso,
    });

    return {
      handoverId: ho.id,
      handoverReference: ho.handover_reference,
      handoverStatus: 'ACKNOWLEDGED',
      acknowledgedAt: nowIso,
    };
  });

  if (published) missionOutboxBus.publish(published);
  return out;
}

/**
 * Completes handover and advances mission to HANDOVER_COMPLETED.
 * Strictly requires prior explicit hospital acknowledgement!
 */
export async function completeHandover(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  missionId: string,
  input?: { note?: string }
) {
  if (principal.role !== 'HOSPITAL') {
    throw Errors.forbidden('Only an authorized receiving hospital representative may complete handover.');
  }
  const nowIso = new Date().toISOString();
  let published: OutboxBroadcast | null = null;

  const out = await db.withTransaction(async (tx) => {
    const mission = await lockMissionForUpdate(tx, missionId, principal.tenantId);

    const hoRes = await tx.query<{
      id: string;
      handover_reference: string;
      handover_status: string;
      referral_request_id: string | null;
      acknowledged_by_user_id: string | null;
      sending_ambulance_id: string | null;
      hospital_org_id: string;
      tenant_id: string;
      mission_state: MissionState;
    }>(
      `SELECT ho.id, ho.handover_reference, ho.handover_status, ho.referral_request_id,
              ho.acknowledged_by_user_id, ho.sending_ambulance_id,
              h.organization_id AS hospital_org_id, cm.tenant_id, cm.current_state AS mission_state
       FROM referral_handover_records ho
       JOIN hospitals h ON h.id = ho.receiving_hospital_id
       JOIN care_missions cm ON cm.id = ho.care_mission_id
       WHERE ho.care_mission_id = $1
       ORDER BY ho.handed_over_at DESC
       LIMIT 1
       FOR UPDATE OF ho`,
      [missionId]
    );
    const ho = hoRes.rows[0];
    if (!ho || ho.tenant_id !== principal.tenantId) {
      throw Errors.notFound('No active handover record found for this Care Mission.');
    }
    if (ho.hospital_org_id !== principal.organizationId) {
      throw Errors.forbidden('You cannot complete handover for another hospital.');
    }

    // Idempotent retry protection: repeated completion returns the already-completed handover
    // without emitting duplicate completion/audit/outbox records.
    if (ho.handover_status === 'HANDOVER_COMPLETED') {
      return {
        deduplicated: true,
        handoverId: ho.id,
        handoverReference: ho.handover_reference,
        handoverStatus: 'HANDOVER_COMPLETED',
        missionState: ho.mission_state,
        versionNumber: mission.current_version_number,
        completedAt: null,
      };
    }
    if (!ho.acknowledged_by_user_id) {
      throw new AppError({
        statusCode: 409,
        code: 'HOSPITAL_ACK_REQUIRED',
        message: 'Handover cannot complete until a hospital representative explicitly acknowledges it.',
      });
    }

    const applied = await assertAndApplyMissionTransition(tx, {
      missionId,
      principal,
      lockedMission: mission,
      nextState: 'HANDOVER_COMPLETED',
      eventType: 'handover_completed',
      source: 'MISSION_LIFECYCLE',
      auditAction: 'HANDOVER_COMPLETED',
      auditSource: 'MISSION_LIFECYCLE',
      evidenceReference: ho.handover_reference,
      reason: `Handover ${ho.handover_reference} completed with explicit hospital acknowledgement.`,
      payload: { handoverId: ho.id, handoverReference: ho.handover_reference },
      visibilityScope: 'CARE_TEAM',
      occurredAt: nowIso,
    });

    await tx.query(
      `UPDATE referral_handover_records
       SET handover_status = 'HANDOVER_COMPLETED',
           completed_at = $2,
           handover_notes = COALESCE($3, handover_notes)
       WHERE id = $1`,
      [ho.id, nowIso, input?.note ?? null]
    );
    await enqueueDomainEvent(tx, {
      tenantId: principal.tenantId,
      eventType: 'clinical.handover.acknowledged',
      channelScope: 'ORG',
      visibilityScope: 'CARE_TEAM',
      careMissionId: missionId,
      targetOrgId: principal.organizationId ?? null,
      payload: {
        missionId,
        handoverId: ho.id,
        handoverReference: ho.handover_reference,
        referralRequestId: ho.referral_request_id,
        handoverStatus: 'HANDOVER_COMPLETED',
      },
      isSimulated: false,
      occurredAt: nowIso,
    });
    if (ho.referral_request_id) {
      await tx.query(
        `UPDATE referral_requests
         SET status = 'HANDOVER_ACKNOWLEDGED', arrival_status = 'HANDOVER_COMPLETED', updated_at = $2
         WHERE id = $1`,
        [ho.referral_request_id, nowIso]
      );
      await tx.query(
        `UPDATE referral_tokens SET token_state = 'HANDOVER_ACKNOWLEDGED' WHERE referral_request_id = $1`,
        [ho.referral_request_id]
      );
    }
    await tx.query(
      `UPDATE ambulance_assignments
       SET assignment_status = 'COMPLETED', completed_at = $2
       WHERE care_mission_id = $1
         AND assignment_status IN ('OFFERED','ACCEPTED','EN_ROUTE_TO_PICKUP','AT_PICKUP','TRANSPORTING','AT_HOSPITAL')`,
      [missionId, nowIso]
    );
    if (ho.sending_ambulance_id) {
      await tx.query(
        `UPDATE ambulances SET operational_status = 'RETURNING', updated_at = $2 WHERE id = $1`,
        [ho.sending_ambulance_id, nowIso]
      );
    }

    published = applied.outboxEvent;

    return {
      handoverId: ho.id,
      handoverReference: ho.handover_reference,
      handoverStatus: 'HANDOVER_COMPLETED',
      missionState: applied.currentState,
      versionNumber: applied.versionNumber,
      completedAt: nowIso,
    };
  });

  if (published) missionOutboxBus.publish(published);
  return out;
}

/**
 * Rich operational mission feed for Dispatcher, Ambulance Crew, and Hospital panels.
 */
export async function listOperationalMissions(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  options?: { filter?: string }
) {
  const params: unknown[] = [principal.tenantId];
  let scopeClause = '';

  if (principal.role === 'AMBULANCE_CREW') {
    params.push(principal.userId);
    scopeClause = ` AND EXISTS (
      SELECT 1 FROM ambulance_assignments aa
      JOIN ambulance_crews ac ON ac.ambulance_id = aa.ambulance_id AND ac.is_active = TRUE
      JOIN crew_members cm ON cm.crew_id = ac.id AND cm.user_id = $${params.length}
      WHERE aa.care_mission_id = c.id
    )`;
  } else if (principal.role === 'HOSPITAL') {
    params.push(principal.organizationId ?? null);
    scopeClause = ` AND EXISTS (
      SELECT 1 FROM referral_requests rr
      JOIN hospitals h ON h.id = rr.receiving_hospital_id
      WHERE rr.care_mission_id = c.id AND h.organization_id = $${params.length}
    )`;
  } else if (principal.role === 'DISPATCHER' && principal.jurisdictionCodes.length > 0) {
    params.push(principal.jurisdictionCodes);
    scopeClause = ` AND c.jurisdiction_code = ANY($${params.length}::text[])`;
  } else if (principal.role === 'PATIENT') {
    params.push(principal.userId);
    scopeClause = ` AND er.requester_user_id = $${params.length}`;
  }

  const res = await db.query(
    `SELECT c.id, c.mission_code, c.current_state, c.current_version_number,
            c.jurisdiction_code, c.has_active_escalation, c.active_escalation_category,
            c.latest_eta_min_seconds, c.latest_eta_max_seconds,
            c.latest_eta_source, c.latest_eta_is_simulated, c.latest_eta_updated_at,
            c.updated_at,
            loc.location_label, loc.location_confidence,
            aa.vehicle_code AS assigned_ambulance_code,
            aa.assignment_status AS crew_assignment_status,
            aa.acknowledged_at AS crew_acknowledged_at,
            rr.hospital_name AS receiving_hospital_name,
            rr.status AS referral_status,
            rr.capacity_confirmation_state,
            rr.arrival_status,
            ho.handover_reference,
            ho.handover_status,
            ev.event_type AS latest_event_type,
            ev.event_occurred_at AS latest_event_at
     FROM care_missions c
     JOIN emergency_requests er ON er.id = c.emergency_request_id
     JOIN incident_location_records loc ON loc.id = c.location_record_id
     LEFT JOIN LATERAL (
       SELECT a.vehicle_code, asg.assignment_status, asg.acknowledged_at
       FROM ambulance_assignments asg
       JOIN ambulances a ON a.id = asg.ambulance_id
       WHERE asg.care_mission_id = c.id
       ORDER BY asg.assigned_at DESC LIMIT 1
     ) aa ON TRUE
     LEFT JOIN LATERAL (
       SELECT req.status, req.capacity_confirmation_state, req.arrival_status, h.name AS hospital_name
       FROM referral_requests req
       LEFT JOIN hospitals h ON h.id = req.receiving_hospital_id
       WHERE req.care_mission_id = c.id
       ORDER BY
         CASE WHEN req.status IN ('ACCEPTED','HANDOVER_ACKNOWLEDGED') THEN 0 ELSE 1 END,
         req.attempt_sequence DESC
       LIMIT 1
     ) rr ON TRUE
     LEFT JOIN LATERAL (
       SELECT handover_reference, handover_status
       FROM referral_handover_records
       WHERE care_mission_id = c.id
       ORDER BY handed_over_at DESC LIMIT 1
     ) ho ON TRUE
     LEFT JOIN LATERAL (
       SELECT event_type, event_occurred_at
       FROM mission_events
       WHERE care_mission_id = c.id
       ORDER BY event_occurred_at DESC LIMIT 1
     ) ev ON TRUE
     WHERE c.tenant_id = $1${scopeClause}
     ORDER BY c.updated_at DESC
     LIMIT 50`,
    params
  );

  // Explicit field minimization for PATIENT role!
  if (principal.role === 'PATIENT') {
    return (res.rows as Array<Record<string, any>>).map((r) => ({
      id: r['id'],
      missionCode: r['mission_code'],
      canonicalStage: toCanonicalStage(String(r['current_state'])),
      ambulanceAssigned: Boolean(r['assigned_ambulance_code']),
      etaMinSeconds: r['latest_eta_min_seconds'],
      etaMaxSeconds: r['latest_eta_max_seconds'],
      etaSource: r['latest_eta_source'] ?? 'UNAVAILABLE',
      isSimulatedEta: Boolean(r['latest_eta_is_simulated']),
      receivingHospitalStatus: r['referral_status'] ?? 'NONE',
      updatedAt: r['updated_at'],
    }));
  }

  let rows = (res.rows as Array<Record<string, any>>).map((r) => ({
    id: r['id'] as string,
    missionCode: r['mission_code'] as string,
    currentState: r['current_state'] as string,
    canonicalStage: toCanonicalStage(String(r['current_state'])),
    versionNumber: Number(r['current_version_number']),
    jurisdictionCode: r['jurisdiction_code'] as string,
    locationLabel: r['location_label'] as string,
    locationConfidence: r['location_confidence'] as string,
    assignedAmbulanceCode: r['assigned_ambulance_code'] as string | null,
    crewAssignmentStatus: r['crew_assignment_status'] as string | null,
    crewAcknowledgedAt: r['crew_acknowledged_at'] as string | null,
    receivingHospitalName: r['receiving_hospital_name'] as string | null,
    referralStatus: r['referral_status'] as string | null,
    capacityConfirmationState: r['capacity_confirmation_state'] as string | null,
    arrivalStatus: r['arrival_status'] as string | null,
    handoverReference: r['handover_reference'] as string | null,
    handoverStatus: r['handover_status'] as string | null,
    hasActiveEscalation: Boolean(r['has_active_escalation']),
    activeEscalationCategory: r['active_escalation_category'] as string | null,
    etaMinSeconds: r['latest_eta_min_seconds'] as number | null,
    etaMaxSeconds: r['latest_eta_max_seconds'] as number | null,
    etaSource: (r['latest_eta_source'] as string | null) ?? 'UNAVAILABLE',
    isSimulatedEta: r['latest_eta_is_simulated'] !== false,
    etaUpdatedAt: r['latest_eta_updated_at'] as string | null,
    latestEventType: r['latest_event_type'] as string | null,
    latestEventAt: r['latest_event_at'] as string | null,
    updatedAt: r['updated_at'] as string,
  }));

  if (options?.filter && options.filter !== 'ALL') {
    const f = options.filter;
    rows = rows.filter((r) => {
      if (f === 'ESCALATED') return r.hasActiveEscalation || r.canonicalStage === 'MISSION_ESCALATED';
      if (f === 'AWAITING_ALLOCATION') return r.canonicalStage === 'AWAITING_ALLOCATION' || r.canonicalStage === 'CREATED';
      if (f === 'AWAITING_ACK') return r.canonicalStage === 'RESOURCE_ASSIGNED';
      if (f === 'EN_ROUTE') return r.canonicalStage === 'EN_ROUTE_TO_PATIENT' || r.canonicalStage === 'EN_ROUTE_TO_HOSPITAL';
      if (f === 'ON_SCENE') return r.canonicalStage === 'ON_SCENE' || r.canonicalStage === 'PATIENT_CONTACT_CONFIRMED';
      if (f === 'AWAITING_HANDOVER') return r.canonicalStage === 'ARRIVED_AT_HOSPITAL' || r.canonicalStage === 'HANDOVER_IN_PROGRESS';
      if (f === 'COMPLETED') return r.canonicalStage === 'MISSION_COMPLETED' || r.canonicalStage === 'HANDOVER_COMPLETED';
      return true;
    });
  }

  return rows;
}
