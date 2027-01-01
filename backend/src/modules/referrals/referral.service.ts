import crypto from 'node:crypto';
import type { DatabaseClient } from '../../config/database.js';
import { AppError, Errors } from '../../common/errors/app-error.js';
import type { AuthenticatedPrincipal } from '../../common/types/roles.js';
import { generateOpaqueToken, hashOpaqueToken } from '../auth/auth.tokens.js';
import {
  assertAndApplyMissionTransition,
  isKnownMissionState,
} from '../missions/mission-transition.helper.js';
import {
  TERMINAL_STATES,
  validateMissionTransition,
  type MissionState,
} from '../missions/mission.state-machine.js';
import { enqueueDomainEvent } from '../events/domain-outbox.service.js';
import {
  acquireIdempotencyLock,
  computeRequestFingerprint,
  lookupIdempotencyRecord,
  recordIdempotencyKey,
} from '../../common/idempotency/idempotency.js';
import { missionOutboxBus, type OutboxBroadcast } from '../missions/mission.outbox.js';
import { estimateTravelFeasibility } from '../allocation/travel-estimation.service.js';
import { reserveHospitalBedInTx } from '../hospitals/bed-ledger.service.js';
import {
  ACTIONABLE_BY_HOSPITAL_STATUSES,
  ACTIVE_PENDING_STATUSES,
  REFERRAL_DEFAULT_TTL_MINUTES,
  type ArrivalStatus,
  type CapacityConfirmationState,
  type DeclineReasonCode,
  type ReferralStatus,
} from './referral.types.js';
import {
  dispatchInAppNotifications,
  findAssignedAmbulanceCrewUserIds,
  findHospitalStaffUserIds,
} from './referral-notification.service.js';

function assertDispatcherOrAdmin(principal: AuthenticatedPrincipal): void {
  if (principal.role !== 'DISPATCHER' && principal.role !== 'ADMIN') {
    throw Errors.forbidden(
      'Only authorized dispatchers or platform administrators may perform this referral operation.'
    );
  }
}

function assertHospitalActor(principal: AuthenticatedPrincipal): void {
  if (principal.role !== 'HOSPITAL') {
    throw Errors.forbidden(
      'Only authorized receiving hospital staff may accept, decline, or request clarification on a referral.'
    );
  }
  if (!principal.organizationId) {
    throw Errors.forbidden('Hospital user is not bound to an authorized facility organization.');
  }
}

function assertJurisdictionAllowed(
  principal: AuthenticatedPrincipal,
  jurisdictionCode: string
): void {
  if (
    principal.role === 'DISPATCHER' &&
    principal.jurisdictionCodes.length > 0 &&
    !principal.jurisdictionCodes.includes(jurisdictionCode)
  ) {
    throw Errors.forbidden('Mission is outside your authorized jurisdiction.');
  }
}

function generatePublicReferralRef(): string {
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `REF-${new Date().getUTCFullYear()}-${suffix}`;
}

async function resolveUserHospital(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal
): Promise<{ id: string; organization_id: string; name: string; facility_code: string; jurisdiction_code: string }> {
  assertHospitalActor(principal);
  const res = await db.query<{
    id: string;
    organization_id: string;
    name: string;
    facility_code: string;
    jurisdiction_code: string;
  }>(
    `SELECT id, organization_id, name, facility_code, jurisdiction_code
     FROM hospitals
     WHERE tenant_id = $1 AND organization_id = $2
     LIMIT 1`,
    [principal.tenantId, principal.organizationId]
  );
  if (!res.rows[0]) {
    throw Errors.forbidden('No registered receiving hospital found for your organization.');
  }
  return res.rows[0];
}

async function appendReferralMissionEvent(
  tx: DatabaseClient,
  input: {
    missionId: string;
    tenantId: string;
    eventType: string;
    actorUserId: string | null;
    actorRole: string;
    organizationId: string | null;
    targetOrgId?: string | null;
    payload: Record<string, unknown>;
    reason: string;
    visibilityScope: OutboxBroadcast['visibilityScope'];
    idempotencyKey?: string;
    occurredAt: string;
  }
): Promise<OutboxBroadcast> {
  const evRes = await tx.query<{ id: string }>(
    `INSERT INTO mission_events (
       care_mission_id, tenant_id, event_type, actor_user_id, actor_role,
       organization_id, payload, source, idempotency_key, schema_version, reason,
       visibility_scope, event_occurred_at
     ) VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,'REFERRAL_ORCHESTRATOR',$8,1,$9,$10,$11)
     RETURNING id`,
    [
      input.missionId,
      input.tenantId,
      input.eventType,
      input.actorUserId,
      input.actorRole,
      input.organizationId,
      JSON.stringify(input.payload),
      input.idempotencyKey ?? null,
      input.reason,
      input.visibilityScope,
      input.occurredAt,
    ]
  );
  const eventId = evRes.rows[0]!.id;

  await tx.query(
    `INSERT INTO mission_outbox_events (
       tenant_id, care_mission_id, mission_event_id, event_type, visibility_scope, payload
     ) VALUES ($1,$2,$3,$4,$5,$6::jsonb)`,
    [
      input.tenantId,
      input.missionId,
      eventId,
      input.eventType,
      input.visibilityScope,
      JSON.stringify(input.payload),
    ]
  );
  await enqueueDomainEvent(tx, {
    eventId,
    tenantId: input.tenantId,
    eventType: 'mission.event.recorded',
    channelScope: 'MISSION',
    visibilityScope: input.visibilityScope,
    careMissionId: input.missionId,
    targetOrgId: input.targetOrgId ?? null,
    payload: {
      missionId: input.missionId,
      eventType: input.eventType,
      reason: input.reason,
      ...input.payload,
    },
    isSimulated: false,
    occurredAt: input.occurredAt,
  });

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
 * Transitions expired unaccepted referrals to EXPIRED (never silently accepts!).
 * Transaction-safe with FOR UPDATE SKIP LOCKED on PostgreSQL so racing hospital
 * acceptance always wins cleanly without being overwritten by expiry.
 */
export async function sweepExpiredReferrals(
  db: DatabaseClient,
  tenantId: string,
  hospitalId?: string,
  options?: { now?: Date }
): Promise<number> {
  const nowIso = (options?.now ?? new Date()).toISOString();

  const runWork = async (tx: DatabaseClient): Promise<number> => {
    const params: unknown[] = [tenantId, nowIso];
    let hospFilter = '';
    if (hospitalId) {
      params.push(hospitalId);
      hospFilter = ` AND rr.receiving_hospital_id = $${params.length}`;
    }

    const lockClause = tx.engine === 'postgres' ? ' FOR UPDATE OF rr SKIP LOCKED' : '';
    const candidates = await tx.query<{
      id: string;
      care_mission_id: string;
      receiving_hospital_id: string | null;
      status: string;
    }>(
      `SELECT rr.id, rr.care_mission_id, rr.receiving_hospital_id, rr.status
       FROM referral_requests rr
       JOIN care_missions cm ON cm.id = rr.care_mission_id
       WHERE cm.tenant_id = $1
         AND rr.status IN ('PENDING', 'NEEDS_CLARIFICATION', 'CAPACITY_UNCONFIRMED')
         AND rr.expires_at IS NOT NULL
         AND rr.expires_at <= $2${hospFilter}${lockClause}`,
      params
    );

    let expiredCount = 0;
    for (const row of candidates.rows) {
      const upd = await tx.query<{ id: string }>(
        `UPDATE referral_requests
         SET status = 'EXPIRED', updated_at = $2, version_number = version_number + 1
         WHERE id = $1
           AND status IN ('PENDING', 'NEEDS_CLARIFICATION', 'CAPACITY_UNCONFIRMED')
           AND expires_at IS NOT NULL
           AND expires_at <= $2
         RETURNING id`,
        [row.id, nowIso]
      );
      if (!upd.rows[0]) continue;
      expiredCount += 1;

      await tx.query(
        `UPDATE referral_tokens SET token_state = 'EXPIRED'
         WHERE referral_request_id = $1 AND token_state IN ('PENDING', 'NEEDS_CLARIFICATION', 'CAPACITY_UNCONFIRMED')`,
        [row.id]
      );
      await tx.query(
        `UPDATE referral_recipients SET recipient_status = 'EXPIRED'
         WHERE referral_request_id = $1 AND recipient_status IN ('PENDING', 'NEEDS_CLARIFICATION', 'CAPACITY_UNCONFIRMED')`,
        [row.id]
      );
      await tx.query(
        `INSERT INTO referral_expiry_records (
           referral_token_id, expired_at, previous_state, timeout_policy_minutes, resolution_note
         )
         SELECT rt.id, $2, $4, $3, 'Referral expired without explicit hospital acceptance.'
         FROM referral_tokens rt WHERE rt.referral_request_id = $1`,
        [row.id, nowIso, REFERRAL_DEFAULT_TTL_MINUTES, row.status]
      );
      await tx.query(
        `INSERT INTO audit_events (
           tenant_id, actor_user_id, actor_role, organization_id,
           action, entity_type, entity_id, previous_state_ref, new_state_ref,
           reason, source, event_timestamp
         ) VALUES ($1, NULL, 'SYSTEM', NULL, 'REFERRAL_EXPIRED', 'referral_requests', $2, $3::jsonb, $4::jsonb, $5, 'LIFECYCLE_SWEEP', $6)`,
        [
          tenantId,
          row.id,
          JSON.stringify({ status: row.status }),
          JSON.stringify({ status: 'EXPIRED' }),
          `Referral expired after ${REFERRAL_DEFAULT_TTL_MINUTES} minute policy without hospital acceptance.`,
          nowIso,
        ]
      );
      await enqueueDomainEvent(tx, {
        tenantId,
        eventType: 'referral.expired',
        channelScope: 'MISSION',
        visibilityScope: 'CARE_TEAM',
        careMissionId: row.care_mission_id,
        payload: {
          referralId: row.id,
          previousStatus: row.status,
          status: 'EXPIRED',
          receivingHospitalId: row.receiving_hospital_id,
        },
        isSimulated: false,
        occurredAt: nowIso,
      });
    }

    return expiredCount;
  };

  return db.engine === 'postgres' ? db.withTransaction(runWork) : runWork(db);
}

export async function getMyHospitalIdentity(db: DatabaseClient, principal: AuthenticatedPrincipal) {
  const hospital = await resolveUserHospital(db, principal);
  return hospital;
}

export interface CreateReferralInput {
  missionId: string;
  receivingHospitalId: string;
  requiredCapabilityCode?: string;
  clinicalPriorityBasis?: string;
  requiredSetupTags?: string[];
  operationalSummary?: string;
  affordabilityNote?: string;
  ttlMinutes?: number;
  supersedeActivePendingId?: string;
  idempotencyKey?: string;
}

/**
 * Dispatcher creates a real, database-backed referral request.
 * Sending a referral sets status = PENDING (or CAPACITY_UNCONFIRMED when noted).
 * It NEVER marks a hospital as ACCEPTED!
 */
export async function createReferral(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  input: CreateReferralInput
) {
  assertDispatcherOrAdmin(principal);
  const now = new Date();
  const nowIso = now.toISOString();
  const ttlMinutes = input.ttlMinutes ?? REFERRAL_DEFAULT_TTL_MINUTES;
  const expiresAtIso = new Date(now.getTime() + ttlMinutes * 60_000).toISOString();
  const outboxEvents: OutboxBroadcast[] = [];

  const result = await db.withTransaction(async (tx) => {
    const requestHash = input.idempotencyKey
      ? computeRequestFingerprint({
          missionId: input.missionId,
          receivingHospitalId: input.receivingHospitalId,
          requiredCapabilityCode: input.requiredCapabilityCode ?? null,
          clinicalPriorityBasis: input.clinicalPriorityBasis ?? null,
          requiredSetupTags: input.requiredSetupTags ?? [],
          operationalSummary: input.operationalSummary ?? null,
          affordabilityNote: input.affordabilityNote ?? null,
          ttlMinutes,
          supersedeActivePendingId: input.supersedeActivePendingId ?? null,
        })
      : null;

    if (input.idempotencyKey) {
      await acquireIdempotencyLock(tx, principal.tenantId, input.idempotencyKey);
      const existing = await lookupIdempotencyRecord(tx, {
        tenantId: principal.tenantId,
        key: input.idempotencyKey,
        expectedScope: 'REFERRAL_CREATE',
        actorUserId: principal.userId,
        requestHash: requestHash!,
      });
      if (existing.hit && existing.resultEntityId) {
        return {
          deduplicated: true,
          referralId: existing.resultEntityId,
        };
      }
    }

    const mRes = await tx.query<{
      id: string;
      tenant_id: string;
      mission_code: string;
      jurisdiction_code: string;
      current_state: string;
      sending_org_id: string | null;
      latitude: number | null;
      longitude: number | null;
      category_code: string;
    }>(
      `SELECT cm.id, cm.tenant_id, cm.mission_code, cm.jurisdiction_code, cm.current_state,
              loc.latitude, loc.longitude, ic.code AS category_code,
              $2::uuid AS sending_org_id
       FROM care_missions cm
       JOIN incident_location_records loc ON loc.id = cm.location_record_id
       JOIN emergency_requests er ON er.id = cm.emergency_request_id
       JOIN incident_categories ic ON ic.id = er.incident_category_id
       WHERE cm.id = $1
       FOR UPDATE OF cm`,
      [input.missionId, principal.organizationId ?? null]
    );
    const mission = mRes.rows[0];
    if (!mission || mission.tenant_id !== principal.tenantId) {
      throw Errors.notFound('Care Mission not found.');
    }
    assertJurisdictionAllowed(principal, mission.jurisdiction_code);

    if (TERMINAL_STATES.has(mission.current_state as MissionState)) {
      throw new AppError({
        statusCode: 409,
        code: 'MISSION_TERMINAL_STATE',
        message: `Cannot create a referral for a ${mission.current_state} Care Mission.`,
      });
    }

    // Resolve sending organization safely
    let sendingOrgId = principal.organizationId ?? null;
    if (!sendingOrgId) {
      const orgRes = await tx.query<{ id: string }>(
        `SELECT id FROM organizations WHERE tenant_id = $1 ORDER BY created_at ASC LIMIT 1`,
        [principal.tenantId]
      );
      sendingOrgId = orgRes.rows[0]?.id ?? null;
    }
    if (!sendingOrgId) {
      throw Errors.badRequest('Unable to resolve sending organization for referral.');
    }

    // Validate receiving hospital exists, belongs to tenant & jurisdiction, and is not closed
    const hRes = await tx.query<{
      id: string;
      organization_id: string;
      name: string;
      facility_code: string;
      jurisdiction_code: string;
      operating_status: string;
      latitude: number | null;
      longitude: number | null;
    }>(
      `SELECT id, organization_id, name, facility_code, jurisdiction_code,
              operating_status, latitude, longitude
       FROM hospitals
       WHERE id = $1 AND tenant_id = $2`,
      [input.receivingHospitalId, principal.tenantId]
    );
    const hospital = hRes.rows[0];
    if (!hospital) {
      throw Errors.notFound('Receiving hospital not found.');
    }
    if (hospital.jurisdiction_code !== mission.jurisdiction_code) {
      throw Errors.forbidden('Receiving hospital is outside the mission jurisdiction.');
    }
    if (hospital.operating_status === 'CLOSED') {
      throw new AppError({
        statusCode: 409,
        code: 'HOSPITAL_CLOSED',
        message: `${hospital.name} is currently CLOSED and cannot accept new referrals.`,
      });
    }

    // Check existing ACCEPTED referral — never silently replace an accepted destination!
    const acceptedCheck = await tx.query<{ id: string; receiving_hospital_id: string | null }>(
      `SELECT id, receiving_hospital_id FROM referral_requests
       WHERE care_mission_id = $1 AND status IN ('ACCEPTED', 'HANDOVER_ACKNOWLEDGED')
       LIMIT 1`,
      [input.missionId]
    );
    if (acceptedCheck.rows[0]) {
      throw new AppError({
        statusCode: 409,
        code: 'ACCEPTED_REFERRAL_EXISTS',
        message:
          'This mission already has an explicitly ACCEPTED receiving hospital referral. Cancel it through an authorized workflow before referring elsewhere.',
      });
    }

    // Check active pending referral to same hospital
    const sameHospPending = await tx.query<{ id: string; status: string }>(
      `SELECT id, status FROM referral_requests
       WHERE care_mission_id = $1
         AND receiving_hospital_id = $2
         AND status IN ('PENDING', 'NEEDS_CLARIFICATION', 'CAPACITY_UNCONFIRMED')
       LIMIT 1`,
      [input.missionId, hospital.id]
    );
    if (sameHospPending.rows[0] && sameHospPending.rows[0].id !== input.supersedeActivePendingId) {
      throw new AppError({
        statusCode: 409,
        code: 'DUPLICATE_ACTIVE_REFERRAL',
        message: `An active referral (${sameHospPending.rows[0].status}) is already open for ${hospital.name} on this mission.`,
      });
    }

    // Lookup active ambulance assignment if available
    const assignRes = await tx.query<{ id: string; ambulance_id: string; vehicle_code: string }>(
      `SELECT aa.id, aa.ambulance_id, a.vehicle_code
       FROM ambulance_assignments aa
       JOIN ambulances a ON a.id = aa.ambulance_id
       WHERE aa.care_mission_id = $1
         AND aa.assignment_status IN ('OFFERED', 'ACCEPTED', 'EN_ROUTE_TO_PICKUP', 'AT_PICKUP', 'TRANSPORTING', 'AT_HOSPITAL')
       ORDER BY aa.assigned_at DESC
       LIMIT 1`,
      [input.missionId]
    );
    const activeAmb = assignRes.rows[0] ?? null;

    // Resolve ED department for recipient row
    const deptRes = await tx.query<{ id: string }>(
      `SELECT id FROM hospital_departments
       WHERE hospital_id = $1 AND is_active = TRUE
       ORDER BY CASE WHEN department_code = 'EMERGENCY_ED' THEN 0 ELSE 1 END
       LIMIT 1`,
      [hospital.id]
    );

    // Check current hospital capacity observation (separate from capability!)
    const capRes = await tx.query<{
      capacity_status: string;
      verification_state: string;
      expires_at: string;
      observed_at: string;
      available_beds: number;
    }>(
      `SELECT capacity_status, verification_state, expires_at, observed_at, available_beds
       FROM facility_capacity_records
       WHERE hospital_id = $1
       ORDER BY observed_at DESC
       LIMIT 1`,
      [hospital.id]
    );
    const latestCap = capRes.rows[0];
    let capacityState: CapacityConfirmationState = 'UNCONFIRMED';
    let capacitySource: string | null = null;
    let capacityConfirmedAt: string | null = null;
    if (
      latestCap &&
      latestCap.verification_state === 'VERIFIED_CURRENT' &&
      new Date(latestCap.expires_at).getTime() > now.getTime()
    ) {
      capacityState =
        latestCap.capacity_status === 'DIVERTING'
          ? 'DIVERTING'
          : latestCap.capacity_status === 'CONSTRAINED' || latestCap.available_beds === 0
            ? 'CONSTRAINED'
            : 'CONFIRMED_AVAILABLE';
      capacitySource = 'VERIFIED_CAPACITY_OBSERVATION';
      capacityConfirmedAt = latestCap.observed_at;
    }

    const travel = estimateTravelFeasibility(
      mission.latitude,
      mission.longitude,
      hospital.latitude,
      hospital.longitude
    );

    const reqCapCode =
      input.requiredCapabilityCode ||
      (mission.category_code === 'CARDIAC_EVENT' ? 'CRITICAL_CARE' : 'EMERGENCY_ED');

    const seqRes = await tx.query<{ next_seq: number }>(
      `SELECT COALESCE(MAX(attempt_sequence), 0) + 1 AS next_seq
       FROM referral_requests WHERE care_mission_id = $1`,
      [input.missionId]
    );
    const attemptSeq = Number(seqRes.rows[0]?.next_seq ?? 1);

    const initialStatus: ReferralStatus =
      capacityState === 'UNCONFIRMED' ? 'PENDING' : 'PENDING';

    const refRes = await tx.query<{ id: string }>(
      `INSERT INTO referral_requests (
         care_mission_id, sending_organization_id, created_by_user_id,
         receiving_hospital_id, assigned_ambulance_id, incident_category_code,
         required_capability_code, clinical_priority_basis, affordability_note,
         attempt_sequence, status, current_packet_version, is_re_referral,
         required_setup_tags, eta_min_seconds, eta_max_seconds, eta_source,
         is_simulated_eta, eta_updated_at,
         capacity_confirmation_state, capacity_confirmation_source, capacity_confirmed_at,
         expires_at, version_number, arrival_status, created_at, updated_at
       ) VALUES (
         $1,$2,$3,
         $4,$5,$6,
         $7,$8,$9,
         $10,$11,1,$12,
         $13,$14,$15,$16,
         $17,$18,
         $19,$20,$21,
         $22,1,$23,$24,$24
       ) RETURNING id`,
      [
        input.missionId,
        sendingOrgId,
        principal.userId,
        hospital.id,
        activeAmb?.ambulance_id ?? null,
        mission.category_code,
        reqCapCode,
        input.clinicalPriorityBasis ?? 'Dispatcher-submitted operational coordination referral (non-diagnostic).',
        input.affordabilityNote ?? null,
        attemptSeq,
        initialStatus,
        attemptSeq > 1,
        input.requiredSetupTags ?? [],
        travel.etaMinSeconds,
        travel.etaMaxSeconds,
        travel.etaSource,
        travel.isSimulated,
        nowIso,
        capacityState,
        capacitySource,
        capacityConfirmedAt,
        expiresAtIso,
        activeAmb ? 'EN_ROUTE' : 'NOT_DISPATCHED',
        nowIso,
      ]
    );
    const referralId = refRes.rows[0]!.id;

    // Supersede explicitly targeted previous pending referral (never silently deletes!)
    if (input.supersedeActivePendingId) {
      const supRes = await tx.query(
        `UPDATE referral_requests
         SET status = 'SUPERSEDED',
             superseded_by_referral_id = $2,
             version_number = version_number + 1,
             updated_at = $3
         WHERE id = $1
           AND care_mission_id = $4
           AND status IN ('PENDING', 'NEEDS_CLARIFICATION', 'CAPACITY_UNCONFIRMED')`,
        [input.supersedeActivePendingId, referralId, nowIso, input.missionId]
      );
      if (supRes.rowCount && supRes.rowCount > 0) {
        await tx.query(
          `UPDATE referral_tokens SET token_state = 'SUPERSEDED' WHERE referral_request_id = $1`,
          [input.supersedeActivePendingId]
        );
        await tx.query(
          `UPDATE referral_recipients SET recipient_status = 'SUPERSEDED' WHERE referral_request_id = $1`,
          [input.supersedeActivePendingId]
        );
      }
    }

    // Create minimal versioned referral packet (never duplicates full patient profile)
    const pktRes = await tx.query<{ id: string }>(
      `INSERT INTO referral_packets (referral_request_id, care_mission_id, latest_version_number, created_at)
       VALUES ($1,$2,1,$3) RETURNING id`,
      [referralId, input.missionId, nowIso]
    );
    await tx.query(
      `INSERT INTO referral_packet_versions (
         referral_packet_id, version_number, information_provenance,
         authored_by_user_id, summary_payload, change_reason, requires_reacknowledgement, created_at
       ) VALUES ($1,1,'AUTHORIZED_SOURCE',$2,$3::jsonb,'Initial referral request created by dispatcher.',TRUE,$4)`,
      [
        pktRes.rows[0]!.id,
        principal.userId,
        JSON.stringify({
          incidentCategory: mission.category_code,
          requiredCapabilityCode: reqCapCode,
          requiredSetupTags: input.requiredSetupTags ?? [],
          operationalNote: input.operationalSummary ?? null,
          ambulanceCode: activeAmb?.vehicle_code ?? null,
          etaRangeLabel: travel.etaRangeLabel,
          etaSource: travel.etaSource,
          isSimulatedEta: true,
        }),
        nowIso,
      ]
    );

    // Issue hashed opaque referral token (plaintext never stored!)
    const rawSecret = `lg_ref_${generateOpaqueToken(24)}`;
    const tokenHash = hashOpaqueToken(rawSecret);
    const publicRef = generatePublicReferralRef();
    const tokRes = await tx.query<{ id: string }>(
      `INSERT INTO referral_tokens (
         public_reference, token_hash, hash_algorithm, referral_request_id,
         care_mission_id, sending_organization_id, receiving_hospital_id,
         version_number, token_state, created_at, expires_at
       ) VALUES ($1,$2,'SHA-256',$3,$4,$5,$6,1,'PENDING',$7,$8)
       RETURNING id`,
      [publicRef, tokenHash, referralId, input.missionId, sendingOrgId, hospital.id, nowIso, expiresAtIso]
    );

    await tx.query(
      `INSERT INTO referral_recipients (
         referral_request_id, referral_token_id, hospital_id, department_id,
         priority_rank, suitability_rationale, recipient_status, sent_at
       ) VALUES ($1,$2,$3,$4,$5,$6,'PENDING',$7)`,
      [
        referralId,
        tokRes.rows[0]!.id,
        hospital.id,
        deptRes.rows[0]?.id ?? null,
        attemptSeq,
        `Requested capability: ${reqCapCode}; capacity state at send: ${capacityState}.`,
        nowIso,
      ]
    );

    // Ensure receiving hospital organization is recorded as a mission participant
    await tx.query(
      `INSERT INTO mission_participants (care_mission_id, organization_id, participant_role, access_scope, joined_at)
       SELECT $1, $2, 'HOSPITAL', 'REFERRAL_SCOPED', $3
       WHERE NOT EXISTS (
         SELECT 1 FROM mission_participants
         WHERE care_mission_id = $1 AND organization_id = $2 AND participant_role = 'HOSPITAL'
       )`,
      [input.missionId, hospital.organization_id, nowIso]
    );

    // Emit append-only mission event (visibility: CARE_TEAM; also emit patient-safe summary)
    outboxEvents.push(
      await appendReferralMissionEvent(tx, {
        missionId: input.missionId,
        tenantId: principal.tenantId,
        eventType: attemptSeq > 1 ? 'alternative_referral_sent' : 'referral_sent',
        actorUserId: principal.userId,
        actorRole: principal.role,
        organizationId: sendingOrgId,
        targetOrgId: hospital.organization_id,
        payload: {
          referralId,
          publicReference: publicRef,
          receivingHospitalId: hospital.id,
          receivingHospitalName: hospital.name,
          attemptSequence: attemptSeq,
          status: 'PENDING',
          capacityConfirmationState: capacityState,
          etaSource: travel.etaSource,
          isSimulatedEta: true,
        },
        reason: `Referral sent to ${hospital.name}; awaiting explicit hospital response.`,
        visibilityScope: 'CARE_TEAM',
        idempotencyKey: input.idempotencyKey,
        occurredAt: nowIso,
      })
    );

    // Transition mission to FACILITY_COORDINATION_PENDING strictly via the centralized
    // transition engine (preserves FOR UPDATE lock, version bump, history, audit & domain outbox).
    const coordEligibleStates = new Set([
      'RECEIVED',
      'CREATED',
      'INTAKE_REVIEW',
      'ASSESSING',
      'AWAITING_RESOURCE_RECOMMENDATION',
      'AWAITING_DISPATCHER_DECISION',
      'RECOMMENDATION_READY',
      'ASSIGNMENT_PENDING',
      'ASSIGNED',
      'CREW_ACKNOWLEDGED',
      'EN_ROUTE_TO_PICKUP',
      'ARRIVED_AT_PICKUP',
      'PATIENT_ONBOARD',
      'PATIENT_PICKED_UP',
    ]);
    if (coordEligibleStates.has(mission.current_state) && isKnownMissionState(mission.current_state)) {
      const applied = await assertAndApplyMissionTransition(tx, {
        missionId: input.missionId,
        principal,
        nextState: 'FACILITY_COORDINATION_PENDING',
        eventType: 'referral_coordination_started',
        source: 'REFERRAL_ORCHESTRATOR',
        auditAction: 'MISSION_STATE_TRANSITION',
        auditSource: 'REFERRAL_ORCHESTRATOR',
        reason: `Referral ${publicRef} sent to ${hospital.name}.`,
        payload: { referralId, publicRef, hospitalId: hospital.id, hospitalName: hospital.name },
        visibilityScope: 'CARE_TEAM',
        occurredAt: nowIso,
        allowOrchestratedJump: true,
      });
      outboxEvents.push(applied.outboxEvent);
    }

    // Closed-loop in-app notifications to receiving hospital staff (no patient PII!)
    const staffIds = await findHospitalStaffUserIds(tx, hospital.id, hospital.organization_id);
    await dispatchInAppNotifications(tx, {
      tenantId: principal.tenantId,
      careMissionId: input.missionId,
      referralRequestId: referralId,
      recipientOrganizationId: hospital.organization_id,
      recipientUserIds: staffIds,
      eventType: 'REFERRAL_SENT',
      title: `Incoming Referral ${publicRef} (${mission.mission_code})`,
      body: `New referral awaiting explicit review for ${mission.category_code}. Status: PENDING. Capacity: ${capacityState}.`,
      idempotencyBaseKey: `ref-sent:${referralId}`,
    });

    if (input.idempotencyKey) {
      await recordIdempotencyKey(tx, {
        tenantId: principal.tenantId,
        key: input.idempotencyKey,
        eventScope: 'REFERRAL_CREATE',
        resultEntityType: 'referral_request',
        resultEntityId: referralId,
        actorUserId: principal.userId,
        requestHash: requestHash!,
      });
    }

    await tx.query(
      `INSERT INTO audit_events (tenant_id, actor_user_id, actor_role, organization_id, action, entity_type, entity_id, reason, source, event_timestamp)
       VALUES ($1,$2,$3,$4,'REFERRAL_CREATED','referral_requests',$5,$6,'REFERRAL_ORCHESTRATOR',$7)`,
      [
        principal.tenantId,
        principal.userId,
        principal.role,
        sendingOrgId,
        referralId,
        `Created PENDING referral ${publicRef} to ${hospital.name} (attempt #${attemptSeq}).`,
        nowIso,
      ]
    );

    return { deduplicated: false, referralId };
  });

  for (const ev of outboxEvents) {
    missionOutboxBus.publish(ev);
  }

  const referral = await getReferralDetailInternal(db, result.referralId);
  return { deduplicated: result.deduplicated, referral };
}

export type CrewCertificationSummaryStatus =
  | 'VERIFIED_CURRENT'
  | 'PARTIALLY_VERIFIED'
  | 'STALE'
  | 'EXPIRED'
  | 'SUSPENDED'
  | 'UNVERIFIED'
  | 'NO_CREW_ASSIGNED';

export interface CrewCertificationSummary {
  status: CrewCertificationSummaryStatus;
  totalCrew: number;
  verifiedCurrentCount: number;
  unverifiedCount: number;
  staleCount: number;
  expiredCount: number;
  suspendedCount: number;
  earliestExpiresAt: string | null;
  label: string;
  source: 'crew_members_and_trustnet_passports' | 'unavailable';
}

export interface RawCrewCertificationRow {
  certificationRole: string;
  verifiedState: string | null;
  expiresAt: string | null;
  memberStatus: string | null;
}

/**
 * Pure, non-fabricating aggregator for active crew certification state.
 * Never returns VERIFIED_CURRENT when crew_members.certification_verified_state is NULL,
 * expired, stale, or suspended. Strips all personal identifiers and credential numbers.
 */
export function summarizeCrewCertification(
  rows: readonly RawCrewCertificationRow[],
  todayIsoDate: string = new Date().toISOString().slice(0, 10)
): CrewCertificationSummary {
  if (rows.length === 0) {
    return {
      status: 'NO_CREW_ASSIGNED',
      totalCrew: 0,
      verifiedCurrentCount: 0,
      unverifiedCount: 0,
      staleCount: 0,
      expiredCount: 0,
      suspendedCount: 0,
      earliestExpiresAt: null,
      label: 'Crew cert unavailable',
      source: 'unavailable',
    };
  }

  let verifiedCurrentCount = 0;
  let unverifiedCount = 0;
  let staleCount = 0;
  let expiredCount = 0;
  let suspendedCount = 0;
  let earliestExpiresAt: string | null = null;

  for (const r of rows) {
    const exp = r.expiresAt ? String(r.expiresAt).slice(0, 10) : null;
    if (exp && (!earliestExpiresAt || exp < earliestExpiresAt)) {
      earliestExpiresAt = exp;
    }

    if (r.memberStatus === 'SUSPENDED' || r.verifiedState === 'SUSPENDED') {
      suspendedCount++;
    } else if (exp && exp < todayIsoDate) {
      expiredCount++;
    } else if (r.verifiedState === 'EXPIRED') {
      expiredCount++;
    } else if (r.verifiedState === 'STALE') {
      staleCount++;
    } else if (r.verifiedState === 'VERIFIED_CURRENT') {
      verifiedCurrentCount++;
    } else {
      unverifiedCount++;
    }
  }

  const totalCrew = rows.length;
  let status: CrewCertificationSummaryStatus;
  let label: string;

  if (suspendedCount > 0) {
    status = 'SUSPENDED';
    label = `Crew cert suspended (${suspendedCount}/${totalCrew})`;
  } else if (expiredCount > 0) {
    status = 'EXPIRED';
    label = `Crew cert expired (${expiredCount}/${totalCrew})`;
  } else if (verifiedCurrentCount === totalCrew) {
    status = 'VERIFIED_CURRENT';
    label = `Crew cert verified (${verifiedCurrentCount}/${totalCrew})`;
  } else if (verifiedCurrentCount > 0) {
    status = 'PARTIALLY_VERIFIED';
    label = `Crew cert partial (${verifiedCurrentCount}/${totalCrew})`;
  } else if (staleCount > 0) {
    status = 'STALE';
    label = `Crew cert stale (${staleCount}/${totalCrew})`;
  } else {
    status = 'UNVERIFIED';
    label = `Crew cert unverified (${totalCrew})`;
  }

  return {
    status,
    totalCrew,
    verifiedCurrentCount,
    unverifiedCount,
    staleCount,
    expiredCount,
    suspendedCount,
    earliestExpiresAt,
    label,
    source: 'crew_members_and_trustnet_passports',
  };
}

async function getReferralDetailInternal(db: DatabaseClient, referralId: string) {
  const res = await db.query(
    `SELECT rr.*,
            cm.mission_code,
            cm.tenant_id,
            cm.jurisdiction_code,
            cm.current_state AS mission_state,
            h.name AS receiving_hospital_name,
            h.facility_code AS receiving_hospital_code,
            h.organization_id AS receiving_organization_id,
            h.operating_status AS hospital_operating_status,
            so.name AS sending_organization_name,
            a.vehicle_code AS assigned_ambulance_code,
            tp.verification_status AS unit_trust_status,
            tp.verification_timestamp AS unit_trust_verified_at,
            tp.expiry_timestamp AS unit_trust_expires_at,
            (
              SELECT COALESCE(
                json_agg(
                  json_build_object(
                    'certificationRole', cr.certification_role,
                    'verifiedState', cr.certification_verified_state,
                    'expiresAt', cr.certification_expires_at,
                    'memberStatus', cr.status
                  )
                ),
                '[]'::json
              )
              FROM ambulance_crews ac
              JOIN crew_members cr ON cr.crew_id = ac.id
              WHERE ac.ambulance_id = rr.assigned_ambulance_id
                AND ac.is_active = TRUE
            ) AS assigned_crew_certs,
            rt.public_reference,
            rt.token_state,
            au.display_name AS accepted_by_name,
            du.display_name AS declined_by_name,
            cu.display_name AS cancelled_by_name,
            (
              SELECT COALESCE(
                json_agg(
                  json_build_object(
                    'id', rc.id,
                    'question', rc.question,
                    'requestedByUserId', rc.requested_by_user_id,
                    'requestedAt', rc.requested_at,
                    'responseText', rc.response_text,
                    'respondedByUserId', rc.responded_by_user_id,
                    'respondedAt', rc.responded_at,
                    'status', rc.status
                  )
                  ORDER BY rc.requested_at ASC
                ),
                '[]'::json
              )
              FROM referral_clarifications rc
              WHERE rc.referral_request_id = rr.id
            ) AS clarifications,
            (
              SELECT COALESCE(
                json_agg(
                  json_build_object(
                    'id', rd.id,
                    'decision', rd.decision,
                    'decidedByUserId', rd.decided_by_user_id,
                    'declineReasonCode', rd.decline_reason_code,
                    'reasonDetail', rd.reason_detail,
                    'conditionsNote', rd.conditions_note,
                    'acknowledgedVersionNumber', rd.acknowledged_version_number,
                    'decidedAt', rd.decided_at
                  )
                  ORDER BY rd.decided_at ASC
                ),
                '[]'::json
              )
              FROM referral_decisions rd
              WHERE rd.referral_request_id = rr.id
            ) AS decisions
     FROM referral_requests rr
     JOIN care_missions cm ON cm.id = rr.care_mission_id
     LEFT JOIN hospitals h ON h.id = rr.receiving_hospital_id
     LEFT JOIN organizations so ON so.id = rr.sending_organization_id
     LEFT JOIN ambulances a ON a.id = rr.assigned_ambulance_id
     LEFT JOIN LATERAL (
       SELECT verification_status, verification_timestamp, expiry_timestamp
       FROM trustnet_passports
       WHERE resource_type = 'AMBULANCE'
         AND resource_id = rr.assigned_ambulance_id
         AND tenant_id = cm.tenant_id
       ORDER BY updated_at DESC LIMIT 1
     ) tp ON rr.assigned_ambulance_id IS NOT NULL
     LEFT JOIN LATERAL (
       SELECT public_reference, token_state
       FROM referral_tokens
       WHERE referral_request_id = rr.id
       ORDER BY created_at DESC LIMIT 1
     ) rt ON TRUE
     LEFT JOIN users au ON au.id = rr.accepted_by_user_id
     LEFT JOIN users du ON du.id = rr.declined_by_user_id
     LEFT JOIN users cu ON cu.id = rr.cancelled_by_user_id
     WHERE rr.id = $1`,
    [referralId]
  );

  const row = res.rows[0] as Record<string, any> | undefined;
  if (!row) {
    throw Errors.notFound('Referral not found.');
  }

  return {
    id: row['id'] as string,
    careMissionId: row['care_mission_id'] as string,
    missionCode: row['mission_code'] as string,
    missionState: row['mission_state'] as string,
    tenantId: row['tenant_id'] as string,
    jurisdictionCode: row['jurisdiction_code'] as string,
    publicReference: row['public_reference'] as string | null,
    attemptSequence: Number(row['attempt_sequence']),
    status: row['status'] as ReferralStatus,
    versionNumber: Number(row['version_number'] ?? 1),
    currentPacketVersion: Number(row['current_packet_version'] ?? 1),
    sendingOrganizationId: row['sending_organization_id'] as string,
    sendingOrganizationName: row['sending_organization_name'] as string | null,
    receivingHospitalId: row['receiving_hospital_id'] as string | null,
    receivingHospitalCode: row['receiving_hospital_code'] as string | null,
    receivingHospitalName: row['receiving_hospital_name'] as string | null,
    receivingOrganizationId: row['receiving_organization_id'] as string | null,
    assignedAmbulanceId: row['assigned_ambulance_id'] as string | null,
    assignedAmbulanceCode: row['assigned_ambulance_code'] as string | null,
    unitTrustStatus: (row['unit_trust_status'] as string | null) ?? null,
    unitTrustVerifiedAt: (row['unit_trust_verified_at'] as string | null) ?? null,
    unitTrustExpiresAt: (row['unit_trust_expires_at'] as string | null) ?? null,
    crewCertification: summarizeCrewCertification(
      Array.isArray(row['assigned_crew_certs'])
        ? (row['assigned_crew_certs'] as RawCrewCertificationRow[])
        : []
    ),
    incidentCategoryCode: row['incident_category_code'] as string | null,
    requiredCapabilityCode: row['required_capability_code'] as string,
    requiredSetupTags: Array.isArray(row['required_setup_tags']) ? row['required_setup_tags'] : [],
    etaMinSeconds: row['eta_min_seconds'] as number | null,
    etaMaxSeconds: row['eta_max_seconds'] as number | null,
    etaSource: row['eta_source'] as string | null,
    isSimulatedEta: Boolean(row['is_simulated_eta']),
    etaUpdatedAt: row['eta_updated_at'] as string | null,
    capacityConfirmationState: (row['capacity_confirmation_state'] as CapacityConfirmationState) ?? 'UNCONFIRMED',
    capacityConfirmationSource: row['capacity_confirmation_source'] as string | null,
    capacityConfirmedAt: row['capacity_confirmed_at'] as string | null,
    arrivalStatus: (row['arrival_status'] as ArrivalStatus) ?? 'NOT_DISPATCHED',
    arrivedAt: row['arrived_at'] as string | null,
    expiresAt: row['expires_at'] as string | null,
    acceptedByUserId: row['accepted_by_user_id'] as string | null,
    acceptedByName: row['accepted_by_name'] as string | null,
    acceptedAt: row['accepted_at'] as string | null,
    receivingInstructions: row['receiving_instructions'] as string | null,
    declinedByUserId: row['declined_by_user_id'] as string | null,
    declinedByName: row['declined_by_name'] as string | null,
    declinedAt: row['declined_at'] as string | null,
    declineReasonCode: row['decline_reason_code'] as string | null,
    declineExplanation: row['decline_explanation'] as string | null,
    cancelledByUserId: row['cancelled_by_user_id'] as string | null,
    cancelledByName: row['cancelled_by_name'] as string | null,
    cancelledAt: row['cancelled_at'] as string | null,
    cancellationReason: row['cancellation_reason'] as string | null,
    supersededByReferralId: row['superseded_by_referral_id'] as string | null,
    clarifications: Array.isArray(row['clarifications']) ? row['clarifications'] : [],
    decisions: Array.isArray(row['decisions']) ? row['decisions'] : [],
    createdAt: row['created_at'] as string,
    updatedAt: row['updated_at'] as string,
  };
}

export async function getReferralDetail(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  referralId: string
) {
  await sweepExpiredReferrals(db, principal.tenantId);
  const referral = await getReferralDetailInternal(db, referralId);

  if (referral.tenantId !== principal.tenantId) {
    throw Errors.forbidden('Referral belongs to a different tenant.');
  }

  if (principal.role === 'HOSPITAL') {
    if (!principal.organizationId || referral.receivingOrganizationId !== principal.organizationId) {
      throw Errors.forbidden('You may only access referrals addressed to your own hospital.');
    }
    return referral;
  }

  if (principal.role === 'DISPATCHER') {
    assertJurisdictionAllowed(principal, referral.jurisdictionCode);
    return referral;
  }

  if (principal.role === 'ADMIN') {
    return referral;
  }

  if (principal.role === 'AMBULANCE_CREW') {
    const crewCheck = await db.query(
      `SELECT 1 FROM ambulance_assignments aa
       JOIN ambulance_crews ac ON ac.ambulance_id = aa.ambulance_id AND ac.is_active = TRUE
       JOIN crew_members cm ON cm.crew_id = ac.id AND cm.user_id = $2
       WHERE aa.care_mission_id = $1`,
      [referral.careMissionId, principal.userId]
    );
    if (!crewCheck.rows[0]) {
      throw Errors.forbidden('You are not assigned to this Care Mission.');
    }
    return referral;
  }

  throw Errors.forbidden('Insufficient permissions to access hospital referral details.');
}

export async function listHospitalIncomingReferrals(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  hospitalId: string,
  options?: {
    status?: string;
    sort?: 'NEWEST' | 'OLDEST_PENDING' | 'ETA';
    limit?: number;
    offset?: number;
  }
) {
  // Strictly isolate hospitals from one another!
  if (principal.role === 'HOSPITAL') {
    const myHospital = await resolveUserHospital(db, principal);
    if (myHospital.id !== hospitalId) {
      throw Errors.forbidden('Access denied: you may only view referrals addressed to your own hospital.');
    }
  } else if (principal.role === 'ADMIN' || principal.role === 'DISPATCHER') {
    const check = await db.query<{ tenant_id: string; jurisdiction_code: string }>(
      `SELECT tenant_id, jurisdiction_code FROM hospitals WHERE id = $1`,
      [hospitalId]
    );
    if (!check.rows[0] || check.rows[0].tenant_id !== principal.tenantId) {
      throw Errors.notFound('Hospital not found.');
    }
    if (principal.role === 'DISPATCHER') {
      assertJurisdictionAllowed(principal, check.rows[0].jurisdiction_code);
    }
  } else {
    throw Errors.forbidden('Insufficient permissions to access hospital incoming referrals.');
  }

  await sweepExpiredReferrals(db, principal.tenantId, hospitalId);

  const limit = Math.min(Math.max(options?.limit ?? 50, 1), 100);
  const offset = Math.max(options?.offset ?? 0, 0);
  const params: unknown[] = [hospitalId, principal.tenantId];
  let statusFilter = '';
  if (options?.status && options.status !== 'ALL') {
    params.push(options.status);
    statusFilter = ` AND rr.status = $${params.length}`;
  }

  const orderBy =
    options?.sort === 'OLDEST_PENDING'
      ? `CASE WHEN rr.status IN ('PENDING','NEEDS_CLARIFICATION','CAPACITY_UNCONFIRMED') THEN 0 ELSE 1 END ASC, rr.created_at ASC`
      : options?.sort === 'ETA'
        ? `rr.eta_min_seconds ASC NULLS LAST, rr.created_at DESC`
        : `rr.created_at DESC`;

  params.push(limit, offset);
  const res = await db.query<{ id: string }>(
    `SELECT rr.id
     FROM referral_requests rr
     JOIN care_missions cm ON cm.id = rr.care_mission_id
     WHERE rr.receiving_hospital_id = $1
       AND cm.tenant_id = $2${statusFilter}
     ORDER BY ${orderBy}
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );

  const referrals = [];
  for (const row of res.rows) {
    referrals.push(await getReferralDetailInternal(db, row.id));
  }
  return referrals;
}

export async function listMissionReferrals(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  missionId: string
) {
  assertDispatcherOrAdmin(principal);
  const mRes = await db.query<{ tenant_id: string; jurisdiction_code: string }>(
    `SELECT tenant_id, jurisdiction_code FROM care_missions WHERE id = $1`,
    [missionId]
  );
  if (!mRes.rows[0] || mRes.rows[0].tenant_id !== principal.tenantId) {
    throw Errors.notFound('Care Mission not found.');
  }
  assertJurisdictionAllowed(principal, mRes.rows[0].jurisdiction_code);
  await sweepExpiredReferrals(db, principal.tenantId);

  const rows = await db.query<{ id: string }>(
    `SELECT id FROM referral_requests WHERE care_mission_id = $1 ORDER BY attempt_sequence DESC`,
    [missionId]
  );
  const referrals = [];
  for (const r of rows.rows) {
    referrals.push(await getReferralDetailInternal(db, r.id));
  }
  return referrals;
}

/**
 * Explicit hospital acceptance action — ONLY an authorized user of the receiving hospital may call this.
 * Never auto-accepts; preserves separation between ACCEPTED and capacity confirmation state.
 */
export async function acceptReferral(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  referralId: string,
  input: {
    expectedVersion?: number;
    receivingInstructions?: string;
    capacityConfirmationState?: CapacityConfirmationState;
    reserveBed?: boolean;
    departmentId?: string;
    bedCategory?: 'GENERAL' | 'ED' | 'ICU' | 'HDU' | 'ISOLATION' | 'PEDIATRIC';
    reservationTtlMinutes?: number;
    reservationIdempotencyKey?: string;
  }
) {
  const hospital = await resolveUserHospital(db, principal);
  const nowIso = new Date().toISOString();
  const outboxEvents: OutboxBroadcast[] = [];

  await db.withTransaction(async (tx) => {
    const locked = await tx.query<{
      id: string;
      care_mission_id: string;
      receiving_hospital_id: string | null;
      status: ReferralStatus;
      version_number: number;
      current_packet_version: number;
      expires_at: string | null;
      capacity_confirmation_state: CapacityConfirmationState;
      responsible_dispatcher_id: string | null;
      created_by_user_id: string;
      mission_state: string;
      tenant_id: string;
    }>(
      `SELECT rr.id, rr.care_mission_id, rr.receiving_hospital_id, rr.status,
              rr.version_number, rr.current_packet_version, rr.expires_at,
              rr.capacity_confirmation_state, rr.created_by_user_id,
              cm.responsible_dispatcher_id, cm.current_state AS mission_state, cm.tenant_id
       FROM referral_requests rr
       JOIN care_missions cm ON cm.id = rr.care_mission_id
       WHERE rr.id = $1
       FOR UPDATE OF rr`,
      [referralId]
    );
    const ref = locked.rows[0];
    if (!ref || ref.tenant_id !== principal.tenantId) {
      throw Errors.notFound('Referral not found.');
    }
    if (ref.receiving_hospital_id !== hospital.id) {
      throw Errors.forbidden('You cannot accept a referral addressed to another hospital.');
    }
    if (input.expectedVersion !== undefined && ref.version_number !== input.expectedVersion) {
      throw new AppError({
        statusCode: 409,
        code: 'CONCURRENT_REFERRAL_MODIFICATION',
        message: 'This referral was updated by another user. Please refresh before accepting.',
      });
    }
    if (ref.expires_at && new Date(ref.expires_at).getTime() <= Date.now()) {
      await tx.query(
        `UPDATE referral_requests SET status = 'EXPIRED', updated_at = $2, version_number = version_number + 1 WHERE id = $1`,
        [referralId, nowIso]
      );
      throw new AppError({
        statusCode: 409,
        code: 'REFERRAL_EXPIRED',
        message: 'This referral has expired without acceptance and cannot be accepted.',
      });
    }
    if (!ACTIONABLE_BY_HOSPITAL_STATUSES.has(ref.status)) {
      throw new AppError({
        statusCode: 409,
        code: 'INVALID_REFERRAL_STATE',
        message: `Referral in state ${ref.status} cannot be accepted.`,
      });
    }

    const tokRes = await tx.query<{ id: string; token_state: string }>(
      `SELECT id, token_state FROM referral_tokens WHERE referral_request_id = $1 ORDER BY version_number DESC, created_at DESC LIMIT 1`,
      [referralId]
    );
    if (!tokRes.rows[0]) {
      throw Errors.internal('Referral token missing for referral.');
    }
    if (
      ['WITHDRAWN', 'CANCELLED', 'EXPIRED', 'SUPERSEDED'].includes(tokRes.rows[0].token_state)
    ) {
      throw new AppError({
        statusCode: 409,
        code: 'REFERRAL_TOKEN_REVOKED',
        message: `Referral cannot be accepted because its active token is ${tokRes.rows[0].token_state}.`,
      });
    }

    // Separate fact: acceptance does NOT automatically prove confirmed capacity!
    const capState = input.capacityConfirmationState ?? ref.capacity_confirmation_state;
    const capConfirmedAt =
      input.capacityConfirmationState && input.capacityConfirmationState !== 'UNCONFIRMED'
        ? nowIso
        : null;
    const capSource = capConfirmedAt ? 'HOSPITAL_ACCEPTANCE_DECLARATION' : null;

    try {
      await tx.query(
        `UPDATE referral_requests
         SET status = 'ACCEPTED',
             accepted_by_user_id = $2,
             accepted_at = $3,
             receiving_instructions = $4,
             capacity_confirmation_state = $5,
             capacity_confirmation_source = COALESCE($6, capacity_confirmation_source),
             capacity_confirmed_at = COALESCE($7, capacity_confirmed_at),
             version_number = version_number + 1,
             updated_at = $3
         WHERE id = $1`,
        [
          referralId,
          principal.userId,
          nowIso,
          input.receivingInstructions?.trim() || null,
          capState,
          capSource,
          capConfirmedAt,
        ]
      );
    } catch (err) {
      if ((err as { code?: string })?.code === '23505') {
        throw new AppError({
          statusCode: 409,
          code: 'ACCEPTED_REFERRAL_EXISTS',
          message: 'Another hospital has already been accepted for this Care Mission.',
        });
      }
      throw err;
    }

    await tx.query(
      `UPDATE referral_tokens SET token_state = 'ACCEPTED' WHERE id = $1`,
      [tokRes.rows[0].id]
    );
    await tx.query(
      `UPDATE referral_recipients SET recipient_status = 'ACCEPTED', responded_at = $2 WHERE referral_request_id = $1`,
      [referralId, nowIso]
    );
    await tx.query(
      `INSERT INTO referral_decisions (
         referral_request_id, referral_token_id, hospital_id, decided_by_user_id,
         acknowledged_version_number, decision, conditions_note, decided_at
       ) VALUES ($1,$2,$3,$4,$5,'ACCEPTED',$6,$7)`,
      [
        referralId,
        tokRes.rows[0].id,
        hospital.id,
        principal.userId,
        ref.current_packet_version,
        input.receivingInstructions?.trim() || null,
        nowIso,
      ]
    );

    if (ref.mission_state === 'FACILITY_COORDINATION_PENDING' || ref.mission_state === 'REFERRAL_PENDING') {
      const applied = await assertAndApplyMissionTransition(tx, {
        missionId: ref.care_mission_id,
        principal,
        nextState: 'FACILITY_ACCEPTED',
        eventType: 'facility_accepted',
        source: 'REFERRAL_ORCHESTRATOR',
        auditAction: 'MISSION_STATE_TRANSITION',
        auditSource: 'REFERRAL_ORCHESTRATOR',
        reason: `Explicitly accepted by ${hospital.name}.`,
        payload: {
          referralId,
          hospitalId: hospital.id,
          hospitalName: hospital.name,
          capacityConfirmationState: capState,
        },
        visibilityScope: 'CARE_TEAM',
        occurredAt: nowIso,
      });
      outboxEvents.push(applied.outboxEvent);
    }

    outboxEvents.push(
      await appendReferralMissionEvent(tx, {
        missionId: ref.care_mission_id,
        tenantId: principal.tenantId,
        eventType: 'referral_accepted',
        actorUserId: principal.userId,
        actorRole: principal.role,
        organizationId: hospital.organization_id,
        payload: {
          referralId,
          hospitalId: hospital.id,
          hospitalName: hospital.name,
          capacityConfirmationState: capState,
        },
        reason: `Explicitly accepted by authorized user at ${hospital.name}.`,
        visibilityScope: 'CARE_TEAM',
        occurredAt: nowIso,
      })
    );

    const crewUsers = await findAssignedAmbulanceCrewUserIds(tx, ref.care_mission_id);
    const recipients = [
      ref.responsible_dispatcher_id ?? '',
      ref.created_by_user_id,
      ...crewUsers,
    ].filter(Boolean);
    await dispatchInAppNotifications(tx, {
      tenantId: principal.tenantId,
      careMissionId: ref.care_mission_id,
      referralRequestId: referralId,
      recipientOrganizationId: hospital.organization_id,
      recipientUserIds: recipients,
      eventType: 'REFERRAL_ACCEPTED',
      title: `Referral Accepted by ${hospital.name}`,
      body: `Explicitly accepted at ${nowIso}. Capacity confirmation: ${capState}.`,
      idempotencyBaseKey: `ref-accepted:${referralId}`,
    });

    // Optional atomic bed reservation routed through canonical bed-ledger.service.ts
    // inside the SAME transaction: if ledger lacks beds, acceptance rolls back!
    let reservedBedId: string | null = null;
    if (input.reserveBed) {
      if (!input.departmentId || !input.bedCategory) {
        throw new AppError({
          statusCode: 400,
          code: 'VALIDATION_ERROR',
          message: 'departmentId and bedCategory are required when reserveBed=true.',
        });
      }
      const bedResult = await reserveHospitalBedInTx(tx, principal, hospital.id, {
        departmentId: input.departmentId,
        bedCategory: input.bedCategory,
        careMissionId: ref.care_mission_id,
        referralRequestId: referralId,
        ttlMinutes: input.reservationTtlMinutes,
        idempotencyKey: input.reservationIdempotencyKey ?? null,
        notes: `Atomic hold for referral ${referralId}`,
      });
      reservedBedId = bedResult.reservation.id;
    }

    await tx.query(
      `INSERT INTO audit_events (tenant_id, actor_user_id, actor_role, organization_id, action, entity_type, entity_id, new_state_ref, reason, source, event_timestamp)
       VALUES ($1,$2,$3,$4,'REFERRAL_ACCEPTED','referral_requests',$5,$6::jsonb,$7,'REFERRAL_ORCHESTRATOR',$8)`,
      [
        principal.tenantId,
        principal.userId,
        principal.role,
        hospital.organization_id,
        referralId,
        JSON.stringify({
          hospitalId: hospital.id,
          capacityConfirmationState: capState,
          bedReservationId: reservedBedId,
        }),
        `Explicit hospital acceptance by ${hospital.name} (capacity state: ${capState}).`,
        nowIso,
      ]
    );

    await enqueueDomainEvent(tx, {
      tenantId: principal.tenantId,
      eventType: 'referral.accepted',
      channelScope: 'MISSION',
      visibilityScope: 'CARE_TEAM',
      careMissionId: ref.care_mission_id,
      targetOrgId: hospital.organization_id,
      payload: {
        referralId,
        hospitalId: hospital.id,
        hospitalName: hospital.name,
        capacityConfirmationState: capState,
        bedReservationId: reservedBedId,
      },
      isSimulated: false,
      occurredAt: nowIso,
    });
  });

  for (const ev of outboxEvents) {
    missionOutboxBus.publish(ev);
  }
  return getReferralDetailInternal(db, referralId);
}

/**
 * Explicit hospital decline action with mandatory structured reason.
 * Preserves the original referral forever; NEVER auto-creates a second referral.
 */
export async function declineReferral(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  referralId: string,
  input: {
    declineReasonCode: DeclineReasonCode;
    explanation?: string;
    expectedVersion?: number;
  }
) {
  const hospital = await resolveUserHospital(db, principal);
  if (input.declineReasonCode === 'OTHER' && (!input.explanation || input.explanation.trim().length < 5)) {
    throw Errors.badRequest('An explanation (at least 5 characters) is required when decline reason is OTHER.');
  }
  const nowIso = new Date().toISOString();
  const outboxEvents: OutboxBroadcast[] = [];

  await db.withTransaction(async (tx) => {
    const locked = await tx.query<{
      id: string;
      care_mission_id: string;
      receiving_hospital_id: string | null;
      status: ReferralStatus;
      version_number: number;
      current_packet_version: number;
      responsible_dispatcher_id: string | null;
      created_by_user_id: string;
      tenant_id: string;
    }>(
      `SELECT rr.id, rr.care_mission_id, rr.receiving_hospital_id, rr.status,
              rr.version_number, rr.current_packet_version, rr.created_by_user_id,
              cm.responsible_dispatcher_id, cm.tenant_id
       FROM referral_requests rr
       JOIN care_missions cm ON cm.id = rr.care_mission_id
       WHERE rr.id = $1
       FOR UPDATE OF rr`,
      [referralId]
    );
    const ref = locked.rows[0];
    if (!ref || ref.tenant_id !== principal.tenantId) {
      throw Errors.notFound('Referral not found.');
    }
    if (ref.receiving_hospital_id !== hospital.id) {
      throw Errors.forbidden('You cannot decline a referral addressed to another hospital.');
    }
    if (input.expectedVersion !== undefined && ref.version_number !== input.expectedVersion) {
      throw new AppError({
        statusCode: 409,
        code: 'CONCURRENT_REFERRAL_MODIFICATION',
        message: 'This referral was updated by another user. Please refresh before declining.',
      });
    }
    if (!ACTIONABLE_BY_HOSPITAL_STATUSES.has(ref.status)) {
      throw new AppError({
        statusCode: 409,
        code: 'INVALID_REFERRAL_STATE',
        message: `Referral in state ${ref.status} cannot be declined.`,
      });
    }

    const tokRes = await tx.query<{ id: string }>(
      `SELECT id FROM referral_tokens WHERE referral_request_id = $1 ORDER BY created_at DESC LIMIT 1`,
      [referralId]
    );

    await tx.query(
      `UPDATE referral_requests
       SET status = 'DECLINED',
           declined_by_user_id = $2,
           declined_at = $3,
           decline_reason_code = $4,
           decline_explanation = $5,
           version_number = version_number + 1,
           updated_at = $3
       WHERE id = $1`,
      [referralId, principal.userId, nowIso, input.declineReasonCode, input.explanation?.trim() || null]
    );

    if (tokRes.rows[0]) {
      await tx.query(`UPDATE referral_tokens SET token_state = 'DECLINED' WHERE id = $1`, [tokRes.rows[0].id]);
      await tx.query(
        `INSERT INTO referral_decisions (
           referral_request_id, referral_token_id, hospital_id, decided_by_user_id,
           acknowledged_version_number, decision, decline_reason_code, reason_detail, decided_at
         ) VALUES ($1,$2,$3,$4,$5,'DECLINED',$6,$7,$8)`,
        [
          referralId,
          tokRes.rows[0].id,
          hospital.id,
          principal.userId,
          ref.current_packet_version,
          input.declineReasonCode,
          input.explanation?.trim() || null,
          nowIso,
        ]
      );
    }

    await tx.query(
      `UPDATE referral_recipients SET recipient_status = 'DECLINED', responded_at = $2 WHERE referral_request_id = $1`,
      [referralId, nowIso]
    );

    outboxEvents.push(
      await appendReferralMissionEvent(tx, {
        missionId: ref.care_mission_id,
        tenantId: principal.tenantId,
        eventType: 'referral_declined',
        actorUserId: principal.userId,
        actorRole: principal.role,
        organizationId: hospital.organization_id,
        payload: {
          referralId,
          hospitalId: hospital.id,
          hospitalName: hospital.name,
          declineReasonCode: input.declineReasonCode,
        },
        reason: `Declined by ${hospital.name}: ${input.declineReasonCode}${input.explanation ? ` — ${input.explanation.trim()}` : ''}`,
        visibilityScope: 'CARE_TEAM',
        occurredAt: nowIso,
      })
    );

    const recipients = [ref.responsible_dispatcher_id ?? '', ref.created_by_user_id].filter(Boolean);
    await dispatchInAppNotifications(tx, {
      tenantId: principal.tenantId,
      careMissionId: ref.care_mission_id,
      referralRequestId: referralId,
      recipientOrganizationId: hospital.organization_id,
      recipientUserIds: recipients,
      eventType: 'REFERRAL_DECLINED',
      title: `Referral Declined by ${hospital.name}`,
      body: `Reason: ${input.declineReasonCode}. Dispatcher must review an alternative destination.`,
      idempotencyBaseKey: `ref-declined:${referralId}`,
    });

    await tx.query(
      `INSERT INTO audit_events (tenant_id, actor_user_id, actor_role, organization_id, action, entity_type, entity_id, reason, source, event_timestamp)
       VALUES ($1,$2,$3,$4,'REFERRAL_DECLINED','referral_requests',$5,$6,'REFERRAL_ORCHESTRATOR',$7)`,
      [
        principal.tenantId,
        principal.userId,
        principal.role,
        hospital.organization_id,
        referralId,
        `Hospital decline (${input.declineReasonCode}) by ${hospital.name}.`,
        nowIso,
      ]
    );
  });

  for (const ev of outboxEvents) {
    missionOutboxBus.publish(ev);
  }
  return getReferralDetailInternal(db, referralId);
}

export async function requestClarification(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  referralId: string,
  question: string
) {
  const hospital = await resolveUserHospital(db, principal);
  const nowIso = new Date().toISOString();
  const outboxEvents: OutboxBroadcast[] = [];

  await db.withTransaction(async (tx) => {
    const locked = await tx.query<{
      id: string;
      care_mission_id: string;
      receiving_hospital_id: string | null;
      status: ReferralStatus;
      responsible_dispatcher_id: string | null;
      created_by_user_id: string;
      tenant_id: string;
    }>(
      `SELECT rr.id, rr.care_mission_id, rr.receiving_hospital_id, rr.status,
              rr.created_by_user_id, cm.responsible_dispatcher_id, cm.tenant_id
       FROM referral_requests rr
       JOIN care_missions cm ON cm.id = rr.care_mission_id
       WHERE rr.id = $1
       FOR UPDATE OF rr`,
      [referralId]
    );
    const ref = locked.rows[0];
    if (!ref || ref.tenant_id !== principal.tenantId) throw Errors.notFound('Referral not found.');
    if (ref.receiving_hospital_id !== hospital.id) {
      throw Errors.forbidden('You cannot request clarification on another hospital’s referral.');
    }
    if (!ACTIVE_PENDING_STATUSES.has(ref.status)) {
      throw new AppError({
        statusCode: 409,
        code: 'INVALID_REFERRAL_STATE',
        message: `Cannot request clarification for referral in state ${ref.status}.`,
      });
    }

    await tx.query(
      `INSERT INTO referral_clarifications (referral_request_id, requested_by_user_id, question, status, requested_at)
       VALUES ($1,$2,$3,'OPEN',$4)`,
      [referralId, principal.userId, question.trim(), nowIso]
    );
    await tx.query(
      `UPDATE referral_requests
       SET status = 'NEEDS_CLARIFICATION', version_number = version_number + 1, updated_at = $2
       WHERE id = $1`,
      [referralId, nowIso]
    );
    await tx.query(
      `UPDATE referral_tokens SET token_state = 'NEEDS_CLARIFICATION' WHERE referral_request_id = $1`,
      [referralId]
    );
    await tx.query(
      `UPDATE referral_recipients SET recipient_status = 'NEEDS_CLARIFICATION' WHERE referral_request_id = $1`,
      [referralId]
    );

    outboxEvents.push(
      await appendReferralMissionEvent(tx, {
        missionId: ref.care_mission_id,
        tenantId: principal.tenantId,
        eventType: 'referral_clarification_requested',
        actorUserId: principal.userId,
        actorRole: principal.role,
        organizationId: hospital.organization_id,
        payload: { referralId, hospitalId: hospital.id, status: 'NEEDS_CLARIFICATION' },
        reason: `Hospital requested clarification: ${question.trim()}`,
        visibilityScope: 'CARE_TEAM',
        occurredAt: nowIso,
      })
    );

    const recipients = [ref.responsible_dispatcher_id ?? '', ref.created_by_user_id].filter(Boolean);
    await dispatchInAppNotifications(tx, {
      tenantId: principal.tenantId,
      careMissionId: ref.care_mission_id,
      referralRequestId: referralId,
      recipientOrganizationId: hospital.organization_id,
      recipientUserIds: recipients,
      eventType: 'REFERRAL_CLARIFICATION_REQUESTED',
      title: `Clarification Requested by ${hospital.name}`,
      body: 'Hospital requested additional operational details before responding.',
      idempotencyBaseKey: `ref-clar-req:${referralId}:${nowIso}`,
    });
  });

  for (const ev of outboxEvents) {
    missionOutboxBus.publish(ev);
  }
  return getReferralDetailInternal(db, referralId);
}

export async function respondClarification(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  referralId: string,
  input: { clarificationId?: string; responseText: string }
) {
  assertDispatcherOrAdmin(principal);
  const nowIso = new Date().toISOString();
  const outboxEvents: OutboxBroadcast[] = [];

  await db.withTransaction(async (tx) => {
    const locked = await tx.query<{
      id: string;
      care_mission_id: string;
      receiving_hospital_id: string | null;
      status: ReferralStatus;
      tenant_id: string;
      jurisdiction_code: string;
      hospital_org_id: string | null;
      hospital_name: string | null;
    }>(
      `SELECT rr.id, rr.care_mission_id, rr.receiving_hospital_id, rr.status,
              cm.tenant_id, cm.jurisdiction_code,
              h.organization_id AS hospital_org_id, h.name AS hospital_name
       FROM referral_requests rr
       JOIN care_missions cm ON cm.id = rr.care_mission_id
       LEFT JOIN hospitals h ON h.id = rr.receiving_hospital_id
       WHERE rr.id = $1
       FOR UPDATE OF rr`,
      [referralId]
    );
    const ref = locked.rows[0];
    if (!ref || ref.tenant_id !== principal.tenantId) throw Errors.notFound('Referral not found.');
    assertJurisdictionAllowed(principal, ref.jurisdiction_code);
    if (ref.status !== 'NEEDS_CLARIFICATION') {
      throw new AppError({
        statusCode: 409,
        code: 'INVALID_REFERRAL_STATE',
        message: `Referral is in state ${ref.status}, not NEEDS_CLARIFICATION.`,
      });
    }

    let clarUpdate;
    if (input.clarificationId) {
      clarUpdate = await tx.query(
        `UPDATE referral_clarifications
         SET response_text = $2, responded_by_user_id = $3, status = 'ANSWERED', responded_at = $4
         WHERE id = $1 AND referral_request_id = $5 AND status = 'OPEN'`,
        [input.clarificationId, input.responseText.trim(), principal.userId, nowIso, referralId]
      );
    } else {
      clarUpdate = await tx.query(
        `UPDATE referral_clarifications
         SET response_text = $2, responded_by_user_id = $3, status = 'ANSWERED', responded_at = $4
         WHERE id = (
           SELECT id FROM referral_clarifications
           WHERE referral_request_id = $1 AND status = 'OPEN'
           ORDER BY requested_at ASC LIMIT 1
         )`,
        [referralId, input.responseText.trim(), principal.userId, nowIso]
      );
    }
    if (!clarUpdate.rowCount) {
      throw Errors.notFound('No open clarification request found to answer.');
    }

    // Clarification response returns referral to PENDING — NEVER silently becomes ACCEPTED!
    await tx.query(
      `UPDATE referral_requests
       SET status = 'PENDING', version_number = version_number + 1, updated_at = $2
       WHERE id = $1`,
      [referralId, nowIso]
    );
    await tx.query(
      `UPDATE referral_tokens SET token_state = 'PENDING' WHERE referral_request_id = $1`,
      [referralId]
    );
    await tx.query(
      `UPDATE referral_recipients SET recipient_status = 'PENDING' WHERE referral_request_id = $1`,
      [referralId]
    );

    outboxEvents.push(
      await appendReferralMissionEvent(tx, {
        missionId: ref.care_mission_id,
        tenantId: principal.tenantId,
        eventType: 'referral_clarification_answered',
        actorUserId: principal.userId,
        actorRole: principal.role,
        organizationId: principal.organizationId ?? null,
        payload: { referralId, status: 'PENDING' },
        reason: 'Dispatcher responded to clarification; awaiting explicit hospital decision.',
        visibilityScope: 'CARE_TEAM',
        occurredAt: nowIso,
      })
    );

    if (ref.receiving_hospital_id && ref.hospital_org_id) {
      const staffIds = await findHospitalStaffUserIds(tx, ref.receiving_hospital_id, ref.hospital_org_id);
      await dispatchInAppNotifications(tx, {
        tenantId: principal.tenantId,
        careMissionId: ref.care_mission_id,
        referralRequestId: referralId,
        recipientOrganizationId: ref.hospital_org_id,
        recipientUserIds: staffIds,
        eventType: 'REFERRAL_CLARIFICATION_ANSWERED',
        title: 'Clarification Response Received',
        body: 'Dispatcher provided requested operational information. Referral awaits explicit decision.',
        idempotencyBaseKey: `ref-clar-ans:${referralId}:${nowIso}`,
      });
    }
  });

  for (const ev of outboxEvents) {
    missionOutboxBus.publish(ev);
  }
  return getReferralDetailInternal(db, referralId);
}

export async function cancelReferral(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  referralId: string,
  reason: string
) {
  assertDispatcherOrAdmin(principal);
  const nowIso = new Date().toISOString();
  const outboxEvents: OutboxBroadcast[] = [];

  await db.withTransaction(async (tx) => {
    const locked = await tx.query<{
      id: string;
      care_mission_id: string;
      receiving_hospital_id: string | null;
      status: ReferralStatus;
      tenant_id: string;
      jurisdiction_code: string;
      hospital_org_id: string | null;
    }>(
      `SELECT rr.id, rr.care_mission_id, rr.receiving_hospital_id, rr.status,
              cm.tenant_id, cm.jurisdiction_code, h.organization_id AS hospital_org_id
       FROM referral_requests rr
       JOIN care_missions cm ON cm.id = rr.care_mission_id
       LEFT JOIN hospitals h ON h.id = rr.receiving_hospital_id
       WHERE rr.id = $1
       FOR UPDATE OF rr`,
      [referralId]
    );
    const ref = locked.rows[0];
    if (!ref || ref.tenant_id !== principal.tenantId) throw Errors.notFound('Referral not found.');
    assertJurisdictionAllowed(principal, ref.jurisdiction_code);
    if (!['PENDING', 'NEEDS_CLARIFICATION', 'CAPACITY_UNCONFIRMED', 'ACCEPTED'].includes(ref.status)) {
      throw new AppError({
        statusCode: 409,
        code: 'INVALID_REFERRAL_STATE',
        message: `Referral in state ${ref.status} cannot be cancelled.`,
      });
    }

    await tx.query(
      `UPDATE referral_requests
       SET status = 'CANCELLED',
           cancelled_by_user_id = $2,
           cancelled_at = $3,
           cancellation_reason = $4,
           version_number = version_number + 1,
           updated_at = $3
       WHERE id = $1`,
      [referralId, principal.userId, nowIso, reason.trim()]
    );
    await tx.query(
      `UPDATE referral_tokens SET token_state = 'CANCELLED' WHERE referral_request_id = $1`,
      [referralId]
    );
    await tx.query(
      `UPDATE referral_recipients SET recipient_status = 'CANCELLED', responded_at = $2 WHERE referral_request_id = $1`,
      [referralId, nowIso]
    );

    outboxEvents.push(
      await appendReferralMissionEvent(tx, {
        missionId: ref.care_mission_id,
        tenantId: principal.tenantId,
        eventType: 'referral_cancelled',
        actorUserId: principal.userId,
        actorRole: principal.role,
        organizationId: principal.organizationId ?? null,
        payload: { referralId, status: 'CANCELLED' },
        reason: `Referral cancelled: ${reason.trim()}`,
        visibilityScope: 'CARE_TEAM',
        occurredAt: nowIso,
      })
    );

    if (ref.receiving_hospital_id && ref.hospital_org_id) {
      const staffIds = await findHospitalStaffUserIds(tx, ref.receiving_hospital_id, ref.hospital_org_id);
      await dispatchInAppNotifications(tx, {
        tenantId: principal.tenantId,
        careMissionId: ref.care_mission_id,
        referralRequestId: referralId,
        recipientOrganizationId: ref.hospital_org_id,
        recipientUserIds: staffIds,
        eventType: 'REFERRAL_CANCELLED',
        title: 'Incoming Referral Cancelled',
        body: `Dispatcher cancelled referral. Reason: ${reason.trim()}`,
        idempotencyBaseKey: `ref-cancel:${referralId}`,
      });
    }

    await tx.query(
      `INSERT INTO audit_events (tenant_id, actor_user_id, actor_role, organization_id, action, entity_type, entity_id, reason, source, event_timestamp)
       VALUES ($1,$2,$3,$4,'REFERRAL_CANCELLED','referral_requests',$5,$6,'REFERRAL_ORCHESTRATOR',$7)`,
      [principal.tenantId, principal.userId, principal.role, principal.organizationId ?? null, referralId, reason.trim(), nowIso]
    );
  });

  for (const ev of outboxEvents) {
    missionOutboxBus.publish(ev);
  }
  return getReferralDetailInternal(db, referralId);
}

export async function updateReferralEta(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  referralId: string,
  input: { etaMinSeconds: number; etaMaxSeconds: number; etaSource?: string; isSimulatedEta?: boolean }
) {
  if (!['DISPATCHER', 'ADMIN', 'AMBULANCE_CREW'].includes(principal.role)) {
    throw Errors.forbidden('Insufficient permissions to update referral ETA.');
  }
  const nowIso = new Date().toISOString();
  const outboxEvents: OutboxBroadcast[] = [];

  await db.withTransaction(async (tx) => {
    const res = await tx.query<{
      id: string;
      care_mission_id: string;
      receiving_hospital_id: string | null;
      hospital_org_id: string | null;
      tenant_id: string;
      arrival_status: string;
    }>(
      `SELECT rr.id, rr.care_mission_id, rr.receiving_hospital_id,
              h.organization_id AS hospital_org_id, cm.tenant_id, rr.arrival_status
       FROM referral_requests rr
       JOIN care_missions cm ON cm.id = rr.care_mission_id
       LEFT JOIN hospitals h ON h.id = rr.receiving_hospital_id
       WHERE rr.id = $1
       FOR UPDATE OF rr`,
      [referralId]
    );
    const ref = res.rows[0];
    if (!ref || ref.tenant_id !== principal.tenantId) throw Errors.notFound('Referral not found.');

    const etaSource = input.etaSource ?? 'SIMULATED_HAVERSINE_FALLBACK';
    const isSimulated = input.isSimulatedEta ?? true;

    await tx.query(
      `UPDATE referral_requests
       SET eta_min_seconds = $2,
           eta_max_seconds = $3,
           eta_source = $4,
           is_simulated_eta = $5,
           eta_updated_at = $6,
           arrival_status = CASE WHEN arrival_status IN ('NOT_DISPATCHED', 'EN_ROUTE') THEN 'ETA_UPDATED' ELSE arrival_status END,
           updated_at = $6
       WHERE id = $1`,
      [referralId, input.etaMinSeconds, input.etaMaxSeconds, etaSource, isSimulated, nowIso]
    );

    outboxEvents.push(
      await appendReferralMissionEvent(tx, {
        missionId: ref.care_mission_id,
        tenantId: principal.tenantId,
        eventType: 'referral_eta_updated',
        actorUserId: principal.userId,
        actorRole: principal.role,
        organizationId: principal.organizationId ?? null,
        payload: {
          referralId,
          etaMinSeconds: input.etaMinSeconds,
          etaMaxSeconds: input.etaMaxSeconds,
          etaSource,
          isSimulatedEta: isSimulated,
        },
        reason: `ETA range updated (${Math.round(input.etaMinSeconds / 60)}–${Math.round(input.etaMaxSeconds / 60)} min, ${etaSource}).`,
        visibilityScope: 'CARE_TEAM',
        occurredAt: nowIso,
      })
    );

    if (ref.receiving_hospital_id && ref.hospital_org_id) {
      const staffIds = await findHospitalStaffUserIds(tx, ref.receiving_hospital_id, ref.hospital_org_id);
      await dispatchInAppNotifications(tx, {
        tenantId: principal.tenantId,
        careMissionId: ref.care_mission_id,
        referralRequestId: referralId,
        recipientOrganizationId: ref.hospital_org_id,
        recipientUserIds: staffIds,
        eventType: 'REFERRAL_ETA_UPDATED',
        title: 'Incoming ETA Updated',
        body: `Updated arrival estimate: ${Math.round(input.etaMinSeconds / 60)}–${Math.round(input.etaMaxSeconds / 60)} min (${isSimulated ? 'SIMULATED' : etaSource}).`,
        idempotencyBaseKey: `ref-eta:${referralId}:${input.etaMinSeconds}-${input.etaMaxSeconds}`,
      });
    }
  });

  for (const ev of outboxEvents) {
    missionOutboxBus.publish(ev);
  }
  return getReferralDetailInternal(db, referralId);
}

export async function updateArrivalStatus(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  referralId: string,
  arrivalStatus: ArrivalStatus
) {
  if (!['DISPATCHER', 'ADMIN', 'AMBULANCE_CREW', 'HOSPITAL'].includes(principal.role)) {
    throw Errors.forbidden('Insufficient permissions to update arrival status.');
  }
  const nowIso = new Date().toISOString();
  const outboxEvents: OutboxBroadcast[] = [];

  await db.withTransaction(async (tx) => {
    const res = await tx.query<{
      id: string;
      care_mission_id: string;
      receiving_hospital_id: string | null;
      hospital_org_id: string | null;
      tenant_id: string;
      status: ReferralStatus;
    }>(
      `SELECT rr.id, rr.care_mission_id, rr.receiving_hospital_id,
              h.organization_id AS hospital_org_id, cm.tenant_id, rr.status
       FROM referral_requests rr
       JOIN care_missions cm ON cm.id = rr.care_mission_id
       LEFT JOIN hospitals h ON h.id = rr.receiving_hospital_id
       WHERE rr.id = $1
       FOR UPDATE OF rr`,
      [referralId]
    );
    const ref = res.rows[0];
    if (!ref || ref.tenant_id !== principal.tenantId) throw Errors.notFound('Referral not found.');
    if (principal.role === 'HOSPITAL' && ref.hospital_org_id !== principal.organizationId) {
      throw Errors.forbidden('Cannot update arrival status for another hospital’s referral.');
    }

    await tx.query(
      `UPDATE referral_requests
       SET arrival_status = $2,
           arrived_at = CASE WHEN $2 = 'ARRIVED' AND arrived_at IS NULL THEN $3 ELSE arrived_at END,
           updated_at = $3
       WHERE id = $1`,
      [referralId, arrivalStatus, nowIso]
    );

    outboxEvents.push(
      await appendReferralMissionEvent(tx, {
        missionId: ref.care_mission_id,
        tenantId: principal.tenantId,
        eventType: `referral_arrival_${arrivalStatus.toLowerCase()}`,
        actorUserId: principal.userId,
        actorRole: principal.role,
        organizationId: principal.organizationId ?? null,
        payload: { referralId, arrivalStatus },
        reason: `Explicit arrival coordination status update: ${arrivalStatus}.`,
        visibilityScope: 'CARE_TEAM',
        occurredAt: nowIso,
      })
    );
  });

  for (const ev of outboxEvents) {
    missionOutboxBus.publish(ev);
  }
  return getReferralDetailInternal(db, referralId);
}

export async function getMissionReferralTimeline(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  missionId: string
) {
  const mRes = await db.query<{
    id: string;
    tenant_id: string;
    mission_code: string;
    jurisdiction_code: string;
    requester_user_id: string | null;
  }>(
    `SELECT cm.id, cm.tenant_id, cm.mission_code, cm.jurisdiction_code, er.requester_user_id
     FROM care_missions cm
     JOIN emergency_requests er ON er.id = cm.emergency_request_id
     WHERE cm.id = $1`,
    [missionId]
  );
  const mission = mRes.rows[0];
  if (!mission || mission.tenant_id !== principal.tenantId) {
    throw Errors.notFound('Care Mission not found.');
  }

  // Patient gets strictly minimized status (no internal comments, staff names, or hospital private notes!)
  if (principal.role === 'PATIENT') {
    if (mission.requester_user_id !== principal.userId) {
      throw Errors.forbidden('You can only view referral status for your own Care Mission.');
    }
    const safeRows = await db.query<{
      attempt_sequence: number;
      status: string;
      hospital_name: string | null;
      updated_at: string;
    }>(
      `SELECT rr.attempt_sequence, rr.status, h.name AS hospital_name, rr.updated_at
       FROM referral_requests rr
       LEFT JOIN hospitals h ON h.id = rr.receiving_hospital_id
       WHERE rr.care_mission_id = $1
       ORDER BY rr.attempt_sequence ASC`,
      [missionId]
    );
    return {
      missionId: mission.id,
      missionCode: mission.mission_code,
      scope: 'PATIENT_MINIMIZED',
      referrals: safeRows.rows.map((r) => ({
        attemptSequence: r.attempt_sequence,
        status: r.status,
        label:
          r.status === 'ACCEPTED'
            ? `Accepted by ${r.hospital_name ?? 'receiving hospital'}`
            : r.status === 'DECLINED'
              ? 'Hospital declined — reviewing alternative destination'
              : r.status === 'PENDING' || r.status === 'NEEDS_CLARIFICATION'
                ? 'Hospital response pending'
                : r.status,
        updatedAt: r.updated_at,
      })),
      events: [],
    };
  }

  if (principal.role === 'DISPATCHER') {
    assertJurisdictionAllowed(principal, mission.jurisdiction_code);
  } else if (principal.role !== 'ADMIN') {
    throw Errors.forbidden('Insufficient permissions to view full mission referral timeline.');
  }

  const refRows = await db.query<{ id: string }>(
    `SELECT id FROM referral_requests WHERE care_mission_id = $1 ORDER BY attempt_sequence ASC`,
    [missionId]
  );
  const referrals = [];
  for (const r of refRows.rows) {
    referrals.push(await getReferralDetailInternal(db, r.id));
  }

  const evRows = await db.query(
    `SELECT id, event_type, actor_role, reason, payload, event_occurred_at, received_at
     FROM mission_events
     WHERE care_mission_id = $1
       AND event_type LIKE 'referral_%' OR (care_mission_id = $1 AND event_type = 'alternative_referral_sent')
     ORDER BY event_occurred_at ASC`,
    [missionId]
  );

  return {
    missionId: mission.id,
    missionCode: mission.mission_code,
    scope: 'FULL_OPERATIONAL',
    referrals,
    events: evRows.rows,
  };
}

export async function getMyNotifications(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal
) {
  const res = await db.query(
    `SELECT id, care_mission_id, channel, event_type, title, body, is_read, read_at, created_at
     FROM notification_records
     WHERE tenant_id = $1 AND recipient_user_id = $2
     ORDER BY created_at DESC
     LIMIT 30`,
    [principal.tenantId, principal.userId]
  );
  return res.rows;
}

async function recordHospitalReferralMilestone(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  referralId: string,
  kind: 'RECEIVED' | 'REVIEW_STARTED',
  note?: string
) {
  const hospital = await resolveUserHospital(db, principal);
  const nowIso = new Date().toISOString();
  const outboxEvents: OutboxBroadcast[] = [];

  await db.withTransaction(async (tx) => {
    const rRes = await tx.query<{
      id: string;
      care_mission_id: string;
      receiving_hospital_id: string | null;
      status: ReferralStatus;
      tenant_id: string;
      responsible_dispatcher_id: string | null;
      created_by_user_id: string;
    }>(
      `SELECT rr.id, rr.care_mission_id, rr.receiving_hospital_id, rr.status,
              cm.tenant_id, cm.responsible_dispatcher_id, rr.created_by_user_id
       FROM referral_requests rr
       JOIN care_missions cm ON cm.id = rr.care_mission_id
       WHERE rr.id = $1`,
      [referralId]
    );
    const ref = rRes.rows[0];
    if (!ref || ref.tenant_id !== principal.tenantId) {
      throw Errors.notFound('Referral not found.');
    }
    if (ref.receiving_hospital_id !== hospital.id) {
      throw Errors.forbidden('You cannot act on a referral addressed to another hospital.');
    }
    if (!ACTIONABLE_BY_HOSPITAL_STATUSES.has(ref.status)) {
      throw new AppError({
        statusCode: 409,
        code: 'INVALID_REFERRAL_STATE',
        message: `Cannot record ${kind} for referral in state ${ref.status}.`,
      });
    }

    const missionEventType = kind === 'RECEIVED' ? 'referral_received' : 'referral_review_started';
    const domainEventType = kind === 'RECEIVED' ? 'referral.received' : 'referral.review.started';
    const auditAction =
      kind === 'RECEIVED' ? 'REFERRAL_RECEIPT_ACKNOWLEDGED' : 'REFERRAL_REVIEW_STARTED';
    const reason =
      note?.trim() ||
      (kind === 'RECEIVED'
        ? `${hospital.name} acknowledged receipt of referral.`
        : `${hospital.name} began operational review of referral.`);

    outboxEvents.push(
      await appendReferralMissionEvent(tx, {
        missionId: ref.care_mission_id,
        tenantId: principal.tenantId,
        eventType: missionEventType,
        actorUserId: principal.userId,
        actorRole: principal.role,
        organizationId: hospital.organization_id,
        payload: { referralId, hospitalId: hospital.id, hospitalName: hospital.name },
        reason,
        visibilityScope: 'CARE_TEAM',
        occurredAt: nowIso,
      })
    );

    await enqueueDomainEvent(tx, {
      tenantId: principal.tenantId,
      eventType: domainEventType,
      channelScope: 'MISSION',
      visibilityScope: 'CARE_TEAM',
      careMissionId: ref.care_mission_id,
      targetOrgId: hospital.organization_id,
      payload: { referralId, hospitalId: hospital.id, hospitalName: hospital.name },
      isSimulated: false,
      occurredAt: nowIso,
    });

    await tx.query(
      `INSERT INTO audit_events (
         tenant_id, actor_user_id, actor_role, organization_id,
         action, entity_type, entity_id, reason, source, event_timestamp
       ) VALUES ($1,$2,$3,$4,$5,'referral_requests',$6,$7,'REFERRAL_ORCHESTRATOR',$8)`,
      [
        principal.tenantId,
        principal.userId,
        principal.role,
        hospital.organization_id,
        auditAction,
        referralId,
        reason,
        nowIso,
      ]
    );

    const recipients = [ref.responsible_dispatcher_id ?? '', ref.created_by_user_id].filter(Boolean);
    await dispatchInAppNotifications(tx, {
      tenantId: principal.tenantId,
      careMissionId: ref.care_mission_id,
      referralRequestId: referralId,
      recipientOrganizationId: hospital.organization_id,
      recipientUserIds: recipients,
      eventType: auditAction,
      title: `${hospital.name}: ${kind === 'RECEIVED' ? 'Referral Received' : 'Review Started'}`,
      body: reason,
      idempotencyBaseKey: `ref-${kind.toLowerCase()}:${referralId}`,
    });
  });

  for (const ev of outboxEvents) {
    missionOutboxBus.publish(ev);
  }
  return getReferralDetailInternal(db, referralId);
}

export function acknowledgeReferralReceipt(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  referralId: string,
  note?: string
) {
  return recordHospitalReferralMilestone(db, principal, referralId, 'RECEIVED', note);
}

export function startReferralReview(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  referralId: string,
  note?: string
) {
  return recordHospitalReferralMilestone(db, principal, referralId, 'REVIEW_STARTED', note);
}
