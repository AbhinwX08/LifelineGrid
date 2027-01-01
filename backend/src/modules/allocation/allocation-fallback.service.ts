import crypto from 'node:crypto';
import type { DatabaseClient } from '../../config/database.js';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { AppError, Errors } from '../../common/errors/app-error.js';
import type { AuthenticatedPrincipal } from '../../common/types/roles.js';
import { enqueueDomainEvent } from '../events/domain-outbox.service.js';
import {
  assertAndApplyMissionTransition,
  isKnownMissionState,
  lockMissionForUpdate,
} from '../missions/mission-transition.helper.js';
import { missionOutboxBus, type OutboxBroadcast } from '../missions/mission.outbox.js';
import { ALGORITHM_VERSION, type EvaluatedCandidate } from './allocation.types.js';
import {
  computeDistrictCoverage,
  evaluateCoverageImpact,
} from './coverage-guard.service.js';
import {
  discoverAmbulanceCandidates,
  evaluateCandidateEligibility,
} from './eligibility-engine.service.js';
import { extractMissionRequirements } from './mission-requirements.service.js';
import { rankEvaluatedCandidates } from './recommendation-ranking.service.js';
import { estimateTravelFeasibility } from './travel-estimation.service.js';

export const ALLOWED_DECLINE_REASON_CODES = [
  'MECHANICAL_ISSUE',
  'CREW_FATIGUE_OR_SAFETY',
  'MISSING_REQUIRED_EQUIPMENT',
  'OPERATOR_UNAVAILABLE',
  'ROUTE_BLOCKED',
] as const;

export type AssignmentDeclineReasonCode = (typeof ALLOWED_DECLINE_REASON_CODES)[number];

export interface FallbackPolicy {
  maxAttempts: number;
  responseTimeoutSeconds: number;
  reliabilityWindowDays: number;
  reliabilityMinRequests: number;
  reliabilityReviewThresholdPct: number;
}

export function getAllocationFallbackPolicy(): FallbackPolicy {
  return {
    maxAttempts: env.ALLOCATION_MAX_FALLBACK_ATTEMPTS,
    responseTimeoutSeconds: env.ALLOCATION_RESPONSE_TIMEOUT_SECONDS,
    reliabilityWindowDays: env.ALLOCATION_RELIABILITY_WINDOW_DAYS,
    reliabilityMinRequests: env.ALLOCATION_RELIABILITY_MIN_REQUESTS,
    reliabilityReviewThresholdPct: env.ALLOCATION_RELIABILITY_REVIEW_THRESHOLD_PCT,
  };
}

export interface FallbackOutcome {
  outcome:
    | 'FALLBACK_ASSIGNED'
    | 'EXHAUSTED_NO_ELIGIBLE_RESOURCE'
    | 'MAX_ATTEMPTS_REACHED'
    | 'NO_ACTION_ALREADY_HANDLED'
    | 'MISSION_NOT_ACTIVE';
  missionId: string;
  previousAssignmentId: string;
  previousAmbulanceId: string;
  newAssignmentId: string | null;
  newAmbulanceId: string | null;
  newVehicleCode: string | null;
  attemptCount: number;
  maxAttempts: number;
  excludedAmbulanceIds: string[];
  algorithmVersion: string;
  reason: string;
}

function lockSuffix(tx: DatabaseClient): string {
  return tx.engine === 'postgres' ? ' FOR UPDATE' : '';
}

async function assertCrewOwnsAmbulance(
  tx: DatabaseClient,
  principal: AuthenticatedPrincipal,
  ambulanceId: string
): Promise<void> {
  if (principal.role === 'DISPATCHER' || principal.role === 'ADMIN') return;
  if (principal.role !== 'AMBULANCE_CREW') {
    throw Errors.forbidden('Only assigned ambulance crew, dispatchers, or admins may decline an assignment.');
  }
  const check = await tx.query<{ id: string }>(
    `SELECT cm.id
     FROM crew_members cm
     JOIN ambulance_crews ac ON ac.id = cm.crew_id AND ac.is_active = TRUE
     WHERE cm.user_id = $1 AND ac.ambulance_id = $2 AND cm.status = 'ACTIVE'
     LIMIT 1`,
    [principal.userId, ambulanceId]
  );
  if (!check.rows[0]) {
    throw Errors.forbidden('You are not actively assigned to this ambulance request.');
  }
}

/**
 * Shared transactional bounded fallback routine.
 * - Excludes all previously declined / timed-out / cancelled ambulances for the mission.
 * - Evaluates hard eligibility gates STRICTLY before deterministic ranking.
 * - Never fabricates an assignment when exhausted — escalates via assertAndApplyMissionTransition.
 */
async function attemptBoundedFallbackTx(
  tx: DatabaseClient,
  params: {
    missionId: string;
    principal: AuthenticatedPrincipal;
    previousAssignmentId: string;
    previousAmbulanceId: string;
    triggerKind: 'DECLINED' | 'TIMEOUT' | 'UNAVAILABLE';
    triggerReason: string;
    policy: FallbackPolicy;
    now: Date;
  }
): Promise<{ result: FallbackOutcome; outboxEvents: OutboxBroadcast[] }> {
  const outboxEvents: OutboxBroadcast[] = [];
  const nowIso = params.now.toISOString();

  // Gather all prior attempts for this mission (immutable history)
  const historyRes = await tx.query<{ ambulance_id: string; assignment_status: string }>(
    `SELECT ambulance_id, assignment_status
     FROM ambulance_assignments
     WHERE care_mission_id = $1
     ORDER BY assigned_at ASC`,
    [params.missionId]
  );
  const attemptCount = historyRes.rows.length;
  const excludedIds = Array.from(new Set(historyRes.rows.map((r) => r.ambulance_id)));
  const excludedSet = new Set(excludedIds);

  // If max fallback attempts already consumed, escalate cleanly to manual review
  if (attemptCount >= params.policy.maxAttempts) {
    const lockedMission = await lockMissionForUpdate(tx, params.missionId, params.principal.tenantId);
    if (
      isKnownMissionState(lockedMission.current_state) &&
      !['CLOSED', 'CANCELLED', 'MISSION_COMPLETED', 'MISSION_CANCELLED', 'ESCALATED_NO_ELIGIBLE_RESOURCE'].includes(
        lockedMission.current_state
      )
    ) {
      const esc = await assertAndApplyMissionTransition(tx, {
        missionId: params.missionId,
        principal: params.principal,
        nextState: 'ESCALATED_NO_ELIGIBLE_RESOURCE',
        eventType: 'allocation_max_attempts_exhausted',
        source: 'ALLOCATION_FALLBACK',
        auditAction: 'MISSION_ESCALATED_FALLBACK_EXHAUSTED',
        auditSource: 'ALLOCATION_FALLBACK',
        reason: `Automatic fallback stopped after ${attemptCount}/${params.policy.maxAttempts} attempts (${params.triggerReason}). Manual review required.`,
        payload: { attemptCount, maxAttempts: params.policy.maxAttempts, excludedIds },
        visibilityScope: 'CARE_TEAM',
        occurredAt: nowIso,
        lockedMission,
        allowOrchestratedJump: true,
      });
      outboxEvents.push(esc.outboxEvent);
    }

    await tx.query(
      `INSERT INTO mission_exceptions (
         care_mission_id, tenant_id, exception_type, severity, status, summary, detail, raised_by_user_id
       ) VALUES ($1,$2,'OTHER','HIGH','OPEN',$3,$4::jsonb,$5)`,
      [
        params.missionId,
        params.principal.tenantId,
        `Fallback max attempts reached (${attemptCount}/${params.policy.maxAttempts})`,
        JSON.stringify({ triggerKind: params.triggerKind, excludedIds, algorithmVersion: ALGORITHM_VERSION }),
        params.principal.userId,
      ]
    );
    await enqueueDomainEvent(tx, {
      tenantId: params.principal.tenantId,
      eventType: 'alert.triggered',
      channelScope: 'ROLE',
      visibilityScope: 'CARE_TEAM',
      careMissionId: params.missionId,
      targetRole: 'DISPATCHER',
      payload: {
        category: 'ALLOCATION_FALLBACK_EXHAUSTED',
        missionId: params.missionId,
        attemptCount,
        maxAttempts: params.policy.maxAttempts,
      },
      isSimulated: false,
      occurredAt: nowIso,
    });

    return {
      outboxEvents,
      result: {
        outcome: 'MAX_ATTEMPTS_REACHED',
        missionId: params.missionId,
        previousAssignmentId: params.previousAssignmentId,
        previousAmbulanceId: params.previousAmbulanceId,
        newAssignmentId: null,
        newAmbulanceId: null,
        newVehicleCode: null,
        attemptCount,
        maxAttempts: params.policy.maxAttempts,
        excludedAmbulanceIds: excludedIds,
        algorithmVersion: ALGORITHM_VERSION,
        reason: `Reached maximum fallback attempts (${params.policy.maxAttempts}). Escalated for dispatcher review.`,
      },
    };
  }

  // Evaluate remaining candidates via existing eligibility-first + deterministic ranking engine
  const requirements = await extractMissionRequirements(tx, params.principal.tenantId, params.missionId);
  const candidates = await discoverAmbulanceCandidates(tx, params.principal.tenantId);
  const coverageBefore = await computeDistrictCoverage(tx, params.principal.tenantId, {
    now: params.now,
  });
  const coverageByZone = new Map(coverageBefore.map((z) => [z.zoneId, z]));

  const evaluated: EvaluatedCandidate[] = candidates
    .filter((cand) => !excludedSet.has(cand.ambulance_id))
    .map((cand) => {
      const baseEval = evaluateCandidateEligibility(cand, requirements, params.now);
      const zoneSummary = coverageByZone.get(cand.service_zone_id);
      const eligibleBeforeInZone = zoneSummary?.verifiedEligibleCount ?? 0;
      const covImpact = evaluateCoverageImpact(cand, eligibleBeforeInZone, baseEval.isEligible);
      const travel = estimateTravelFeasibility(
        cand.current_latitude,
        cand.current_longitude,
        requirements.latitude,
        requirements.longitude
      );
      return {
        candidate: cand,
        ...baseEval,
        travel,
        coverageImpact: covImpact,
        rankPosition: null,
        compositeScore: null,
        recommendationExplanation: null,
      };
    });

  const ranked = rankEvaluatedCandidates(evaluated, requirements, params.now);
  const topCandidate = ranked.ranked.find((c) => c.isEligible && c.rankPosition !== null);

  if (!topCandidate) {
    const lockedMission = await lockMissionForUpdate(tx, params.missionId, params.principal.tenantId);
    if (
      isKnownMissionState(lockedMission.current_state) &&
      !['CLOSED', 'CANCELLED', 'MISSION_COMPLETED', 'MISSION_CANCELLED', 'ESCALATED_NO_ELIGIBLE_RESOURCE'].includes(
        lockedMission.current_state
      )
    ) {
      const esc = await assertAndApplyMissionTransition(tx, {
        missionId: params.missionId,
        principal: params.principal,
        nextState: 'ESCALATED_NO_ELIGIBLE_RESOURCE',
        eventType: 'allocation_no_eligible_fallback',
        source: 'ALLOCATION_FALLBACK',
        auditAction: 'MISSION_ESCALATED_NO_CANDIDATE',
        auditSource: 'ALLOCATION_FALLBACK',
        reason: `No eligible remaining ambulance after ${params.triggerKind} (${params.triggerReason}).`,
        payload: { attemptCount, excludedIds, evaluatedRemaining: evaluated.length },
        visibilityScope: 'CARE_TEAM',
        occurredAt: nowIso,
        lockedMission,
        allowOrchestratedJump: true,
      });
      outboxEvents.push(esc.outboxEvent);
    }

    await tx.query(
      `INSERT INTO mission_exceptions (
         care_mission_id, tenant_id, exception_type, severity, status, summary, detail, raised_by_user_id
       ) VALUES ($1,$2,'OTHER','HIGH','OPEN',$3,$4::jsonb,$5)`,
      [
        params.missionId,
        params.principal.tenantId,
        'No eligible ambulance remaining after fallback evaluation',
        JSON.stringify({ triggerKind: params.triggerKind, excludedIds, algorithmVersion: ALGORITHM_VERSION }),
        params.principal.userId,
      ]
    );
    await enqueueDomainEvent(tx, {
      tenantId: params.principal.tenantId,
      eventType: 'alert.triggered',
      channelScope: 'ROLE',
      visibilityScope: 'CARE_TEAM',
      careMissionId: params.missionId,
      targetRole: 'DISPATCHER',
      payload: {
        category: 'NO_ELIGIBLE_AMBULANCE',
        missionId: params.missionId,
        attemptCount,
      },
      isSimulated: false,
      occurredAt: nowIso,
    });

    return {
      outboxEvents,
      result: {
        outcome: 'EXHAUSTED_NO_ELIGIBLE_RESOURCE',
        missionId: params.missionId,
        previousAssignmentId: params.previousAssignmentId,
        previousAmbulanceId: params.previousAmbulanceId,
        newAssignmentId: null,
        newAmbulanceId: null,
        newVehicleCode: null,
        attemptCount,
        maxAttempts: params.policy.maxAttempts,
        excludedAmbulanceIds: excludedIds,
        algorithmVersion: ALGORITHM_VERSION,
        reason: 'All remaining candidates failed mandatory eligibility checks. Escalated for manual review.',
      },
    };
  }

  // Atomically reserve the winning fallback ambulance (conditional UPDATE prevents double-booking)
  const reserveRes = await tx.query<{ id: string; vehicle_code: string }>(
    `UPDATE ambulances
     SET operational_status = 'ASSIGNED', updated_at = $2
     WHERE id = $1
       AND tenant_id = $3
       AND operational_status = 'AVAILABLE'
     RETURNING id, vehicle_code`,
    [topCandidate.candidate.ambulance_id, nowIso, params.principal.tenantId]
  );

  if (!reserveRes.rows[0]) {
    throw new AppError({
      statusCode: 409,
      code: 'RESERVATION_CONFLICT',
      message: `Fallback candidate ${topCandidate.candidate.vehicle_code} was reserved concurrently. Retry fallback.`,
    });
  }

  const newAssignmentId = crypto.randomUUID();
  await tx.query(
    `INSERT INTO ambulance_assignments (
       id, care_mission_id, ambulance_id, decided_by_user_id,
       assignment_status, is_override, assigned_at
     ) VALUES ($1,$2,$3,$4,'OFFERED',FALSE,$5)`,
    [
      newAssignmentId,
      params.missionId,
      topCandidate.candidate.ambulance_id,
      params.principal.userId,
      nowIso,
    ]
  );

  await tx.query(
    `INSERT INTO assignment_decisions (
       assignment_id, actor_user_id, decision_type, note, decided_at
     ) VALUES ($1,$2,'DISPATCHER_ASSIGNED',$3,$4)`,
    [
      newAssignmentId,
      params.principal.userId,
      `Automatic fallback attempt #${attemptCount + 1} (${ALGORITHM_VERSION}) triggered by ${params.triggerKind}: ${params.triggerReason}`,
      nowIso,
    ]
  );

  const lockedMission = await lockMissionForUpdate(tx, params.missionId, params.principal.tenantId);
  if (
    isKnownMissionState(lockedMission.current_state) &&
    !['CLOSED', 'CANCELLED', 'MISSION_COMPLETED', 'MISSION_CANCELLED'].includes(lockedMission.current_state)
  ) {
    const tr = await assertAndApplyMissionTransition(tx, {
      missionId: params.missionId,
      principal: params.principal,
      nextState: 'ASSIGNMENT_PENDING',
      eventType: 'fallback_ambulance_assigned',
      source: 'ALLOCATION_FALLBACK',
      auditAction: 'ALLOCATION_FALLBACK_ASSIGNED',
      auditSource: 'ALLOCATION_FALLBACK',
      reason: `Fallback assigned ${topCandidate.candidate.vehicle_code} after ${params.triggerKind}.`,
      payload: {
        previousAssignmentId: params.previousAssignmentId,
        previousAmbulanceId: params.previousAmbulanceId,
        newAssignmentId,
        newAmbulanceId: topCandidate.candidate.ambulance_id,
        newVehicleCode: topCandidate.candidate.vehicle_code,
        attemptNumber: attemptCount + 1,
        algorithmVersion: ALGORITHM_VERSION,
        compositeScore: topCandidate.compositeScore,
      },
      visibilityScope: 'PATIENT_VISIBLE',
      occurredAt: nowIso,
      lockedMission,
      allowOrchestratedJump: true,
    });
    outboxEvents.push(tr.outboxEvent);
  }

  const fallbackOpOrgRes = await tx.query<{ organization_id: string }>(
    `SELECT ao.organization_id
     FROM ambulances a
     JOIN ambulance_operators ao ON ao.id = a.operator_id
     WHERE a.id = $1 AND a.tenant_id = $2`,
    [topCandidate.candidate.ambulance_id, params.principal.tenantId]
  );
  const fallbackOperatorOrgId = fallbackOpOrgRes.rows[0]?.organization_id ?? null;

  await enqueueDomainEvent(tx, {
    tenantId: params.principal.tenantId,
    eventType: 'mission.assigned',
    channelScope: 'MISSION',
    visibilityScope: 'PATIENT_VISIBLE',
    careMissionId: params.missionId,
    targetOrgId: fallbackOperatorOrgId,
    payload: {
      missionId: params.missionId,
      assignmentId: newAssignmentId,
      ambulanceId: topCandidate.candidate.ambulance_id,
      vehicleCode: topCandidate.candidate.vehicle_code,
      isFallback: true,
      attemptNumber: attemptCount + 1,
    },
    isSimulated: false,
    occurredAt: nowIso,
  });

  logger.info(
    {
      missionId: params.missionId,
      triggerKind: params.triggerKind,
      previousAmbulanceId: params.previousAmbulanceId,
      newAmbulanceId: topCandidate.candidate.ambulance_id,
      attemptNumber: attemptCount + 1,
    },
    'Automatic ambulance fallback assigned next eligible candidate'
  );

  return {
    outboxEvents,
    result: {
      outcome: 'FALLBACK_ASSIGNED',
      missionId: params.missionId,
      previousAssignmentId: params.previousAssignmentId,
      previousAmbulanceId: params.previousAmbulanceId,
      newAssignmentId,
      newAmbulanceId: topCandidate.candidate.ambulance_id,
      newVehicleCode: topCandidate.candidate.vehicle_code,
      attemptCount: attemptCount + 1,
      maxAttempts: params.policy.maxAttempts,
      excludedAmbulanceIds: excludedIds,
      algorithmVersion: ALGORITHM_VERSION,
      reason: `Assigned next eligible unit ${topCandidate.candidate.vehicle_code} (rank #1 remaining).`,
    },
  };
}

/**
 * Explicit provider rejection with mandatory structured reason code + bounded automatic fallback.
 * Prevents duplicate declines, preserves full assignment history, and protects against race with accept/timeout.
 */
export async function declineAssignmentAndFallback(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  input: {
    missionId: string;
    assignmentId: string;
    declineReasonCode: AssignmentDeclineReasonCode;
    explanation?: string;
    now?: Date;
  }
): Promise<FallbackOutcome> {
  const now = input.now ?? new Date();
  const nowIso = now.toISOString();
  const policy = getAllocationFallbackPolicy();

  const { result, outboxEvents } = await db.withTransaction(async (tx) => {
    const aRes = await tx.query<{
      id: string;
      care_mission_id: string;
      ambulance_id: string;
      assignment_status: string;
      tenant_id: string;
      mission_state: string;
    }>(
      `SELECT aa.id, aa.care_mission_id, aa.ambulance_id, aa.assignment_status,
              cm.tenant_id, cm.current_state AS mission_state
       FROM ambulance_assignments aa
       JOIN care_missions cm ON cm.id = aa.care_mission_id
       WHERE aa.id = $1 AND aa.care_mission_id = $2${lockSuffix(tx)}`,
      [input.assignmentId, input.missionId]
    );
    const assignment = aRes.rows[0];
    if (!assignment || assignment.tenant_id !== principal.tenantId) {
      throw Errors.notFound('Ambulance assignment not found for this mission.');
    }

    await assertCrewOwnsAmbulance(tx, principal, assignment.ambulance_id);

    if (['CLOSED', 'CANCELLED', 'MISSION_COMPLETED', 'MISSION_CANCELLED'].includes(assignment.mission_state)) {
      return {
        outboxEvents: [],
        result: {
          outcome: 'MISSION_NOT_ACTIVE' as const,
          missionId: input.missionId,
          previousAssignmentId: assignment.id,
          previousAmbulanceId: assignment.ambulance_id,
          newAssignmentId: null,
          newAmbulanceId: null,
          newVehicleCode: null,
          attemptCount: 0,
          maxAttempts: policy.maxAttempts,
          excludedAmbulanceIds: [assignment.ambulance_id],
          algorithmVersion: ALGORITHM_VERSION,
          reason: `Mission is terminal (${assignment.mission_state}); fallback skipped.`,
        },
      };
    }

    // Compare-and-set: only an OFFERED request can be declined cleanly
    const upd = await tx.query<{ id: string }>(
      `UPDATE ambulance_assignments
       SET assignment_status = 'DECLINED',
           decline_reason_code = $2,
           decline_note = $3,
           completed_at = $4
       WHERE id = $1 AND assignment_status = 'OFFERED'
       RETURNING id`,
      [
        assignment.id,
        input.declineReasonCode,
        input.explanation?.trim() || null,
        nowIso,
      ]
    );
    if (!upd.rows[0]) {
      return {
        outboxEvents: [],
        result: {
          outcome: 'NO_ACTION_ALREADY_HANDLED' as const,
          missionId: input.missionId,
          previousAssignmentId: assignment.id,
          previousAmbulanceId: assignment.ambulance_id,
          newAssignmentId: null,
          newAmbulanceId: null,
          newVehicleCode: null,
          attemptCount: 0,
          maxAttempts: policy.maxAttempts,
          excludedAmbulanceIds: [assignment.ambulance_id],
          algorithmVersion: ALGORITHM_VERSION,
          reason: `Assignment was already handled (status=${assignment.assignment_status}).`,
        },
      };
    }

    // Release declined ambulance safely back to AVAILABLE if still ASSIGNED
    await tx.query(
      `UPDATE ambulances
       SET operational_status = 'AVAILABLE', updated_at = $2
       WHERE id = $1 AND operational_status = 'ASSIGNED'`,
      [assignment.ambulance_id, nowIso]
    );

    await tx.query(
      `INSERT INTO assignment_decisions (
         assignment_id, actor_user_id, decision_type, decline_reason_code, note, decided_at
       ) VALUES ($1,$2,'CREW_DECLINED',$3,$4,$5)`,
      [
        assignment.id,
        principal.userId,
        input.declineReasonCode,
        input.explanation?.trim() || `Declined with code ${input.declineReasonCode}`,
        nowIso,
      ]
    );

    await enqueueDomainEvent(tx, {
      tenantId: principal.tenantId,
      eventType: 'ambulance.status.changed',
      channelScope: 'MISSION',
      visibilityScope: 'CARE_TEAM',
      careMissionId: input.missionId,
      payload: {
        missionId: input.missionId,
        assignmentId: assignment.id,
        ambulanceId: assignment.ambulance_id,
        outcome: 'CREW_DECLINED',
        declineReasonCode: input.declineReasonCode,
      },
      isSimulated: false,
      occurredAt: nowIso,
    });

    return attemptBoundedFallbackTx(tx, {
      missionId: input.missionId,
      principal,
      previousAssignmentId: assignment.id,
      previousAmbulanceId: assignment.ambulance_id,
      triggerKind: 'DECLINED',
      triggerReason: `${input.declineReasonCode}${input.explanation ? `: ${input.explanation.trim()}` : ''}`,
      policy,
      now,
    });
  });

  for (const ev of outboxEvents) {
    missionOutboxBus.publish(ev);
  }
  return result;
}

/**
 * Sweeps OFFERED assignments exceeding the configured response timeout and triggers bounded fallback.
 * Uses compare-and-set (`WHERE assignment_status = 'OFFERED'`) so a racing acceptance ALWAYS wins cleanly.
 */
export async function sweepTimedOutAssignments(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  options?: { missionId?: string; now?: Date; timeoutSeconds?: number }
): Promise<{ timedOutCount: number; outcomes: FallbackOutcome[] }> {
  const now = options?.now ?? new Date();
  const nowIso = now.toISOString();
  const policy = getAllocationFallbackPolicy();
  const timeoutSec = options?.timeoutSeconds ?? policy.responseTimeoutSeconds;
  const cutoffIso = new Date(now.getTime() - timeoutSec * 1000).toISOString();

  const candidates = await db.query<{
    id: string;
    care_mission_id: string;
    ambulance_id: string;
  }>(
    `SELECT aa.id, aa.care_mission_id, aa.ambulance_id
     FROM ambulance_assignments aa
     JOIN care_missions cm ON cm.id = aa.care_mission_id
     WHERE cm.tenant_id = $1
       AND aa.assignment_status = 'OFFERED'
       AND aa.assigned_at <= $2
       AND ($3::uuid IS NULL OR aa.care_mission_id = $3::uuid)
     ORDER BY aa.assigned_at ASC`,
    [principal.tenantId, cutoffIso, options?.missionId ?? null]
  );

  const outcomes: FallbackOutcome[] = [];
  for (const row of candidates.rows) {
    const { result, outboxEvents } = await db.withTransaction(async (tx) => {
      const upd = await tx.query<{ id: string }>(
        `UPDATE ambulance_assignments
         SET assignment_status = 'CANCELLED',
             decline_note = 'ALLOCATION_TIMEOUT',
             completed_at = $2
         WHERE id = $1 AND assignment_status = 'OFFERED'
         RETURNING id`,
        [row.id, nowIso]
      );
      if (!upd.rows[0]) {
        return {
          outboxEvents: [],
          result: {
            outcome: 'NO_ACTION_ALREADY_HANDLED' as const,
            missionId: row.care_mission_id,
            previousAssignmentId: row.id,
            previousAmbulanceId: row.ambulance_id,
            newAssignmentId: null,
            newAmbulanceId: null,
            newVehicleCode: null,
            attemptCount: 0,
            maxAttempts: policy.maxAttempts,
            excludedAmbulanceIds: [row.ambulance_id],
            algorithmVersion: ALGORITHM_VERSION,
            reason: 'Assignment was accepted or cancelled concurrently before timeout fired.',
          },
        };
      }

      const orgRes = await tx.query<{ organization_id: string }>(
        `SELECT ao.organization_id
         FROM ambulances a
         JOIN ambulance_operators ao ON ao.id = a.operator_id
         WHERE a.id = $1
         LIMIT 1`,
        [row.ambulance_id]
      );
      const timedOutOrgId = orgRes.rows[0]?.organization_id ?? null;

      await tx.query(
        `UPDATE ambulances
         SET operational_status = 'AVAILABLE', updated_at = $2
         WHERE id = $1 AND operational_status = 'ASSIGNED'`,
        [row.ambulance_id, nowIso]
      );
      await tx.query(
        `INSERT INTO assignment_decisions (
           assignment_id, actor_user_id, decision_type, note, decided_at
         ) VALUES ($1,$2,'DISPATCHER_CANCELLED',$3,$4)`,
        [
          row.id,
          principal.userId,
          `[ALLOCATION_TIMEOUT] Response deadline (${timeoutSec}s) exceeded without crew confirmation.`,
          nowIso,
        ]
      );

      await enqueueDomainEvent(tx, {
        tenantId: principal.tenantId,
        eventType: 'ambulance.status.changed',
        channelScope: 'MISSION',
        visibilityScope: 'CARE_TEAM',
        careMissionId: row.care_mission_id,
        targetOrgId: timedOutOrgId,
        payload: {
          missionId: row.care_mission_id,
          assignmentId: row.id,
          ambulanceId: row.ambulance_id,
          outcome: 'ALLOCATION_TIMEOUT',
          timeoutSeconds: timeoutSec,
        },
        isSimulated: false,
        occurredAt: nowIso,
      });

      return attemptBoundedFallbackTx(tx, {
        missionId: row.care_mission_id,
        principal,
        previousAssignmentId: row.id,
        previousAmbulanceId: row.ambulance_id,
        triggerKind: 'TIMEOUT',
        triggerReason: `No response within ${timeoutSec}s`,
        policy,
        now,
      });
    });

    for (const ev of outboxEvents) {
      missionOutboxBus.publish(ev);
    }
    outcomes.push(result);
  }

  return {
    timedOutCount: outcomes.filter((o) => o.outcome !== 'NO_ACTION_ALREADY_HANDLED').length,
    outcomes,
  };
}

export async function getMissionAssignmentHistory(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  missionId: string
) {
  const mCheck = await db.query<{ tenant_id: string }>(
    `SELECT tenant_id FROM care_missions WHERE id = $1 LIMIT 1`,
    [missionId]
  );
  if (!mCheck.rows[0] || mCheck.rows[0].tenant_id !== principal.tenantId) {
    throw Errors.notFound('Care Mission not found.');
  }

  const res = await db.query(
    `SELECT aa.id, aa.care_mission_id, aa.ambulance_id, a.vehicle_code,
            aa.assignment_status, aa.is_override, aa.override_reason,
            aa.decline_reason_code, aa.decline_note,
            aa.assigned_at, aa.acknowledged_at, aa.completed_at,
            CASE WHEN aa.decline_note = 'ALLOCATION_TIMEOUT' THEN 'TIMEOUT'
                 WHEN aa.assignment_status = 'DECLINED' THEN 'EXPLICIT_REJECTION'
                 WHEN aa.assignment_status = 'CANCELLED' THEN 'SYSTEM_CANCELLED'
                 ELSE aa.assignment_status END AS outcome_category
     FROM ambulance_assignments aa
     JOIN ambulances a ON a.id = aa.ambulance_id
     WHERE aa.care_mission_id = $1
     ORDER BY aa.assigned_at ASC`,
    [missionId]
  );
  return {
    missionId,
    policy: getAllocationFallbackPolicy(),
    attempts: res.rows,
  };
}

/**
 * Transparent provider reliability monitoring foundation.
 * - Uses ONLY eligible assignment requests as denominator (never penalizes ineligible exclusions).
 * - Distinguishes explicit rejections from timeouts and cancellations.
 * - Flags `reviewRecommended` strictly for human administrative review — NEVER auto-suspends!
 */
export async function getProviderReliabilityReport(
  db: DatabaseClient,
  tenantId: string,
  options?: { windowDays?: number }
) {
  const policy = getAllocationFallbackPolicy();
  const windowDays = Math.min(Math.max(options?.windowDays ?? policy.reliabilityWindowDays, 1), 365);
  const sinceIso = new Date(Date.now() - windowDays * 86_400_000).toISOString();

  const res = await db.query<{
    operator_id: string;
    organization_name: string;
    authorization_status: string;
    total_offered: string;
    accepted_count: string;
    explicit_declines: string;
    timeouts: string;
    other_cancelled: string;
  }>(
    `SELECT
       ao.id AS operator_id,
       o.name AS organization_name,
       ao.authorization_status,
       COUNT(aa.id)::text AS total_offered,
       COUNT(aa.id) FILTER (WHERE aa.assignment_status IN ('ACCEPTED','EN_ROUTE_TO_PICKUP','AT_PICKUP','TRANSPORTING','AT_HOSPITAL','COMPLETED'))::text AS accepted_count,
       COUNT(aa.id) FILTER (WHERE aa.assignment_status = 'DECLINED')::text AS explicit_declines,
       COUNT(aa.id) FILTER (WHERE aa.assignment_status = 'CANCELLED' AND aa.decline_note = 'ALLOCATION_TIMEOUT')::text AS timeouts,
       COUNT(aa.id) FILTER (WHERE aa.assignment_status = 'CANCELLED' AND COALESCE(aa.decline_note, '') <> 'ALLOCATION_TIMEOUT')::text AS other_cancelled
     FROM ambulance_operators ao
     JOIN organizations o ON o.id = ao.organization_id
     LEFT JOIN ambulances a ON a.operator_id = ao.id
     LEFT JOIN ambulance_assignments aa
       ON aa.ambulance_id = a.id
      AND aa.assigned_at >= $2
     WHERE ao.tenant_id = $1
     GROUP BY ao.id, o.name, ao.authorization_status
     ORDER BY o.name ASC`,
    [tenantId, sinceIso]
  );

  const reasonsRes = await db.query<{
    operator_id: string;
    decline_reason_code: string;
    cnt: string;
  }>(
    `SELECT a.operator_id, aa.decline_reason_code, COUNT(*)::text AS cnt
     FROM ambulance_assignments aa
     JOIN ambulances a ON a.id = aa.ambulance_id
     WHERE a.tenant_id = $1
       AND aa.assigned_at >= $2
       AND aa.assignment_status = 'DECLINED'
       AND aa.decline_reason_code IS NOT NULL
     GROUP BY a.operator_id, aa.decline_reason_code`,
    [tenantId, sinceIso]
  );

  const reasonMap = new Map<string, Record<string, number>>();
  for (const r of reasonsRes.rows) {
    const bucket = reasonMap.get(r.operator_id) ?? {};
    bucket[r.decline_reason_code] = Number(r.cnt);
    reasonMap.set(r.operator_id, bucket);
  }

  const operators = res.rows.map((row) => {
    const eligibleOffers = Number(row.total_offered);
    const explicitDeclines = Number(row.explicit_declines);
    const timeouts = Number(row.timeouts);
    const declineRatePct =
      eligibleOffers > 0 ? Number(((explicitDeclines / eligibleOffers) * 100).toFixed(1)) : 0;
    const timeoutRatePct =
      eligibleOffers > 0 ? Number(((timeouts / eligibleOffers) * 100).toFixed(1)) : 0;
    const reviewRecommended =
      eligibleOffers >= policy.reliabilityMinRequests &&
      declineRatePct + timeoutRatePct >= policy.reliabilityReviewThresholdPct;

    return {
      operatorId: row.operator_id,
      organizationName: row.organization_name,
      authorizationStatus: row.authorization_status,
      eligibleOffers,
      acceptedCount: Number(row.accepted_count),
      explicitDeclines,
      timeouts,
      otherCancelled: Number(row.other_cancelled),
      declineRatePct,
      timeoutRatePct,
      reasonBreakdown: reasonMap.get(row.operator_id) ?? {},
      reviewRecommended,
      autoSuspended: false, // Never auto-suspend — requires authorized human admin review.
    };
  });

  return {
    windowDays,
    policy,
    disclaimer:
      'Advisory monitoring only. Providers are never auto-suspended; only eligible assignment requests are counted.',
    operators,
  };
}
