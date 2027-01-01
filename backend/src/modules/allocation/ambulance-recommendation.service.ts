import type { DatabaseClient } from '../../config/database.js';
import { AppError, Errors } from '../../common/errors/app-error.js';
import {
  acquireIdempotencyLock,
  computeRequestFingerprint,
  lookupIdempotencyRecord,
  recordIdempotencyKey,
} from '../../common/idempotency/idempotency.js';
import type { AuthenticatedPrincipal } from '../../common/types/roles.js';
import { enqueueDomainEvent } from '../events/domain-outbox.service.js';
import {
  assertAndApplyMissionTransition,
  isKnownMissionState,
} from '../missions/mission-transition.helper.js';
import {
  TERMINAL_STATES,
  validateMissionTransition,
  type MissionState,
} from '../missions/mission.state-machine.js';
import { missionOutboxBus, type OutboxBroadcast } from '../missions/mission.outbox.js';
import {
  ALGORITHM_VERSION,
  POLICY_VERSION,
  RANKING_WEIGHTS,
  RECOMMENDATION_TTL_MINUTES,
  type EvaluatedCandidate,
} from './allocation.types.js';
import {
  computeDistrictCoverage,
  evaluateCoverageImpact,
  type DistrictCoverageSummary,
} from './coverage-guard.service.js';
import {
  discoverAmbulanceCandidates,
  evaluateCandidateEligibility,
} from './eligibility-engine.service.js';
import { extractMissionRequirements } from './mission-requirements.service.js';
import { rankEvaluatedCandidates } from './recommendation-ranking.service.js';
import { estimateTravelFeasibility } from './travel-estimation.service.js';

function assertDispatcherOrAdmin(principal: AuthenticatedPrincipal): void {
  if (principal.role !== 'DISPATCHER' && principal.role !== 'ADMIN') {
    throw Errors.forbidden(
      'Only authorized dispatchers or administrators may evaluate or authorize ambulance recommendations.'
    );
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

async function resolveRuleSetId(db: DatabaseClient, tenantId: string): Promise<string> {
  const res = await db.query<{ id: string }>(
    `SELECT id FROM eligibility_rule_sets
     WHERE tenant_id = $1 AND is_active = TRUE
     ORDER BY version_number DESC LIMIT 1`,
    [tenantId]
  );
  if (!res.rows[0]) {
    throw Errors.internal('No active eligibility_rule_sets record found for tenant.');
  }
  return res.rows[0].id;
}

export interface PersistedRecommendationDTO {
  recommendationId: string;
  missionId: string;
  missionCode: string;
  algorithmVersion: string;
  policyVersion: string;
  decisionStatus: string;
  eligibleCount: number;
  excludedCount: number;
  hasNoEligibleResource: boolean;
  escalationRequired: boolean;
  explanationSummary: string;
  rankingWeights: Record<string, number>;
  evaluatedAt: string;
  expiresAt: string | null;
  isExpired: boolean;
  isSnapshotStale: boolean;
  staleReason: string | null;
  coverageSummary: DistrictCoverageSummary[];
  requirements: Record<string, unknown>;
  candidates: Array<{
    candidateId: string;
    ambulanceId: string;
    vehicleCode: string;
    operatorName: string;
    ambulanceTypeCode: string;
    homeZoneId: string | null;
    homeZoneCode: string | null;
    isCrossDistrict: boolean;
    isEligible: boolean;
    rankPosition: number | null;
    compositeScore: number | null;
    distanceMeters: number | null;
    etaSeconds: number | null;
    etaMinSeconds: number | null;
    etaMaxSeconds: number | null;
    etaSource: string | null;
    isSimulatedEta: boolean;
    distanceBasis: string | null;
    routeConfidence: string | null;
    readinessFreshnessState: string;
    passportExpiry: string | null;
    shiftNextCheckinDue: string | null;
    liveRevalidationPassed: boolean;
    liveExclusionReasons: string[];
    liveReserveBreached: boolean;
    capabilityMatchStatus: string | null;
    coverageImpactLevel: string | null;
    remainingEligibleAfter: number | null;
    minReserveUnits: number | null;
    reserveBreached: boolean;
    exclusionCodes: string[];
    exclusionReason: string | null;
    recommendationExplanation: string | null;
    explanation: Record<string, unknown>;
    failedGateCodes: string[];
    gates: Array<{
      gateCode: string;
      passed: boolean;
      observedValue: string | null;
      expectedValue: string | null;
      detail: string;
    }>;
  }>;
}

export async function evaluateMissionRecommendations(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  missionId: string,
  overrides?: {
    requiredVehicleCategory?: string;
    requiredCapabilities?: string[];
    requiredEquipmentCodes?: string[];
    changeReason?: string;
  }
): Promise<PersistedRecommendationDTO> {
  assertDispatcherOrAdmin(principal);
  const now = new Date();
  const evaluatedAtIso = now.toISOString();
  const defaultExpiresMs = now.getTime() + RECOMMENDATION_TTL_MINUTES * 60_000;

  const requirements = await extractMissionRequirements(
    db,
    principal.tenantId,
    missionId,
    overrides
  );
  assertJurisdictionAllowed(principal, requirements.jurisdictionCode);

  const ruleSetId = await resolveRuleSetId(db, principal.tenantId);
  const discovered = await discoverAmbulanceCandidates(db, principal.tenantId);

  // First pass: mandatory 8-gate eligibility evaluation
  const prelim = discovered.map((candidate) => ({
    candidate,
    elig: evaluateCandidateEligibility(candidate, requirements, now),
    travel: estimateTravelFeasibility(
      candidate.current_latitude,
      candidate.current_longitude,
      requirements.latitude,
      requirements.longitude
    ),
  }));

  // Cap recommendation snapshot validity at the earliest expiry among eligible candidates
  // so a snapshot can NEVER appear fresh after a candidate's TRUSTNET evidence or crew
  // shift acknowledgement expires.
  let cappedExpiresMs = defaultExpiresMs;
  for (const row of prelim) {
    if (!row.elig.isEligible) continue;
    if (row.candidate.passport_expiry) {
      const pMs = new Date(row.candidate.passport_expiry).getTime();
      if (Number.isFinite(pMs) && pMs < cappedExpiresMs) cappedExpiresMs = pMs;
    }
    if (row.candidate.active_shift_next_due) {
      const sMs = new Date(row.candidate.active_shift_next_due).getTime();
      if (Number.isFinite(sMs) && sMs < cappedExpiresMs) cappedExpiresMs = sMs;
    }
  }
  const expiresAtIso = new Date(Math.max(now.getTime() + 1_000, cappedExpiresMs)).toISOString();

  // Count how many units in each zone are currently verified eligible for THIS evaluation
  const zoneEligibleCounts = new Map<string, number>();
  for (const row of prelim) {
    if (row.elig.isEligible) {
      zoneEligibleCounts.set(
        row.candidate.service_zone_id,
        (zoneEligibleCounts.get(row.candidate.service_zone_id) ?? 0) + 1
      );
    }
  }

  // Second pass: Coverage Guard advisory per candidate
  const evaluated: EvaluatedCandidate[] = prelim.map(({ candidate, elig, travel }) => {
    const eligibleBefore = zoneEligibleCounts.get(candidate.service_zone_id) ?? 0;
    const coverageImpact = evaluateCoverageImpact(candidate, eligibleBefore, elig.isEligible);
    return {
      candidate,
      isEligible: elig.isEligible,
      trustnetState: elig.trustnetState,
      gates: elig.gates,
      failedGateCodes: elig.failedGateCodes,
      exclusionCodes: elig.exclusionCodes,
      exclusionReasons: elig.exclusionReasons,
      capabilityMatch: elig.capabilityMatch,
      travel,
      coverageImpact,
      isCrossDistrict: elig.isCrossDistrict,
      rankPosition: null,
      compositeScore: null,
      recommendationExplanation: null,
    };
  });

  const rankingResult = rankEvaluatedCandidates(evaluated, requirements, now);
  const coverageSummary = await computeDistrictCoverage(db, principal.tenantId, { now });

  let outboxToPublish: OutboxBroadcast | null = null;

  const recommendationId = await db.withTransaction(async (tx) => {
    // Supersede any previous PENDING_REVIEW recommendation for this mission
    await tx.query(
      `UPDATE ambulance_recommendations
       SET decision_status = 'SUPERSEDED'
       WHERE care_mission_id = $1 AND decision_status = 'PENDING_REVIEW'`,
      [missionId]
    );

    const recRes = await tx.query<{ id: string }>(
      `INSERT INTO ambulance_recommendations (
         care_mission_id, rule_set_id, requested_by_user_id,
         eligible_count, excluded_count, has_no_eligible_resource, escalation_required,
         ranking_weights, explanation_summary, evaluated_at,
         algorithm_version, policy_version, decision_status, expires_at,
         coverage_summary_json, requirements_snapshot_json
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,$11,$12,$13,$14,$15::jsonb,$16::jsonb)
       RETURNING id`,
      [
        missionId,
        ruleSetId,
        principal.userId,
        rankingResult.eligibleCount,
        rankingResult.excludedCount,
        rankingResult.hasNoEligibleResource,
        rankingResult.escalationRequired,
        JSON.stringify(RANKING_WEIGHTS),
        rankingResult.explanationSummary,
        evaluatedAtIso,
        ALGORITHM_VERSION,
        POLICY_VERSION,
        rankingResult.hasNoEligibleResource ? 'ESCALATED' : 'PENDING_REVIEW',
        expiresAtIso,
        JSON.stringify(coverageSummary),
        JSON.stringify(requirements),
      ]
    );
    const recId = recRes.rows[0]!.id;

    for (const item of rankingResult.ranked) {
      const exclText = item.isEligible ? null : item.exclusionReasons.join(' | ');
      const capabilityFitScore =
        item.capabilityMatch.status === 'COMPLETE'
          ? 100
          : item.capabilityMatch.status === 'UNKNOWN'
            ? 40
            : 0;

      const explanationPayload = {
        trustnetState: item.trustnetState,
        capabilityMatch: item.capabilityMatch,
        travel: item.travel,
        coverageImpact: item.coverageImpact,
        isCrossDistrict: item.isCrossDistrict,
      };

      const candRes = await tx.query<{ id: string }>(
        `INSERT INTO recommendation_candidates (
           recommendation_id, ambulance_id, is_eligible, rank_position, composite_score,
           road_eta_seconds, eta_min_seconds, eta_max_seconds, distance_meters,
           route_confidence, readiness_freshness_state, capability_fit_score,
           coverage_impact_level, recommendation_explanation, exclusion_reason,
           eta_source, is_simulated_eta, distance_basis, home_zone_id, home_zone_code,
           remaining_eligible_after, min_reserve_units, reserve_breached,
           exclusion_codes, capability_match_status, explanation_json
         ) VALUES (
           $1,$2,$3,$4,$5,
           $6,$7,$8,$9,
           $10,$11,$12,
           $13,$14,$15,
           $16,$17,$18,$19,$20,
           $21,$22,$23,
           $24,$25,$26::jsonb
         )
         RETURNING id`,
        [
          recId,
          item.candidate.ambulance_id,
          item.isEligible,
          item.rankPosition,
          item.compositeScore,
          item.travel.etaSeconds,
          item.travel.etaMinSeconds,
          item.travel.etaMaxSeconds,
          item.travel.distanceMeters,
          item.travel.routeConfidence,
          item.trustnetState,
          capabilityFitScore,
          item.coverageImpact.impactLevel,
          item.recommendationExplanation,
          exclText,
          item.travel.etaSource,
          item.travel.isSimulated,
          item.travel.distanceBasis,
          item.coverageImpact.homeZoneId,
          item.coverageImpact.homeZoneCode,
          item.coverageImpact.eligibleAfter,
          item.coverageImpact.minReserveUnits,
          item.coverageImpact.reserveBreached,
          item.exclusionCodes,
          item.capabilityMatch.status,
          JSON.stringify(explanationPayload),
        ]
      );
      const candidateId = candRes.rows[0]!.id;

      const warningCodes: string[] = [];
      if (item.coverageImpact.reserveBreached) warningCodes.push('COVERAGE_RESERVE_BREACH');
      else if (item.coverageImpact.severity === 'ADVISORY') warningCodes.push('COVERAGE_GUARD_ADVISORY');
      if (item.isCrossDistrict) warningCodes.push('CROSS_DISTRICT_SUPPORT');
      if (item.travel.etaSource === 'UNAVAILABLE') warningCodes.push('LOCATION_UNAVAILABLE');

      const eligRes = await tx.query<{ id: string }>(
        `INSERT INTO eligibility_results (
           recommendation_candidate_id, all_mandatory_gates_passed,
           failed_gate_codes, warning_codes, evaluated_at
         ) VALUES ($1,$2,$3,$4,$5)
         RETURNING id`,
        [candidateId, item.isEligible, item.failedGateCodes, warningCodes, evaluatedAtIso]
      );
      const eligibilityResultId = eligRes.rows[0]!.id;

      for (const gate of item.gates) {
        await tx.query(
          `INSERT INTO eligibility_rule_results (
             eligibility_result_id, gate_code, is_mandatory, passed,
             observed_value, expected_value, detail
           ) VALUES ($1,$2,TRUE,$3,$4,$5,$6)`,
          [
            eligibilityResultId,
            gate.gateCode,
            gate.passed,
            gate.observedValue,
            gate.expectedValue,
            gate.detail,
          ]
        );
      }

      if (item.isEligible || item.coverageImpact.reserveBreached) {
        await tx.query(
          `INSERT INTO coverage_impact_records (
             recommendation_id, ambulance_id, service_zone_id,
             available_units_before, available_units_after, min_recommended_units,
             severity, warning_message, recorded_at
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
          [
            recId,
            item.candidate.ambulance_id,
            item.coverageImpact.homeZoneId,
            item.coverageImpact.eligibleBefore,
            item.coverageImpact.eligibleAfter,
            item.coverageImpact.minReserveUnits,
            item.coverageImpact.severity,
            item.coverageImpact.warningMessage,
            evaluatedAtIso,
          ]
        );
      }
    }

    // Persist point-in-time coverage snapshots for auditability
    for (const z of coverageSummary) {
      await tx.query(
        `INSERT INTO coverage_snapshots (
           tenant_id, service_zone_id, recommendation_id,
           registered_count, operationally_available_count, committed_count,
           verified_eligible_count, min_reserve_units, reserve_margin, captured_at
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [
          principal.tenantId,
          z.zoneId,
          recId,
          z.registeredCount,
          z.operationallyAvailableCount,
          z.committedCount,
          z.verifiedEligibleCount,
          z.minReserveUnits,
          z.reserveMargin,
          evaluatedAtIso,
        ]
      );
    }

    const evRes = await tx.query<{ id: string }>(
      `INSERT INTO mission_events (
         care_mission_id, tenant_id, event_type, actor_user_id, actor_role,
         organization_id, payload, source, schema_version, reason,
         visibility_scope, event_occurred_at
       ) VALUES ($1,$2,'recommendation_generated',$3,$4,$5,$6::jsonb,'ALLOCATION_ENGINE',1,$7,'INTERNAL',$8)
       RETURNING id`,
      [
        missionId,
        principal.tenantId,
        principal.userId,
        principal.role,
        principal.organizationId ?? null,
        JSON.stringify({
          recommendationId: recId,
          eligibleCount: rankingResult.eligibleCount,
          excludedCount: rankingResult.excludedCount,
          escalationRequired: rankingResult.escalationRequired,
          algorithmVersion: ALGORITHM_VERSION,
        }),
        overrides?.changeReason ?? rankingResult.explanationSummary,
        evaluatedAtIso,
      ]
    );

    if (rankingResult.hasNoEligibleResource) {
      const existingExc = await tx.query<{ id: string; detail: Record<string, unknown> | null }>(
        `SELECT id, detail
         FROM mission_exceptions
         WHERE care_mission_id = $1
           AND tenant_id = $2
           AND exception_type = 'NO_ELIGIBLE_AMBULANCE'
           AND status IN ('OPEN', 'ACKNOWLEDGED')
         ORDER BY raised_at DESC
         LIMIT 1`,
        [missionId, principal.tenantId]
      );
      if (existingExc.rows[0]) {
        const prevCount = Number(existingExc.rows[0].detail?.['occurrenceCount'] ?? 1);
        await tx.query(
          `UPDATE mission_exceptions
           SET detail = $1::jsonb
           WHERE id = $2`,
          [
            JSON.stringify({
              ...(existingExc.rows[0].detail ?? {}),
              recommendationId: recId,
              excludedCount: rankingResult.excludedCount,
              lastEvaluatedAt: evaluatedAtIso,
              occurrenceCount: Number.isFinite(prevCount) ? prevCount + 1 : 2,
            }),
            existingExc.rows[0].id,
          ]
        );
      } else {
        await tx.query(
          `INSERT INTO mission_exceptions (
             care_mission_id, tenant_id, exception_type, severity, status,
             summary, detail, raised_by_user_id
           ) VALUES ($1,$2,'NO_ELIGIBLE_AMBULANCE','CRITICAL','OPEN',$3,$4::jsonb,$5)`,
          [
            missionId,
            principal.tenantId,
            'No verified eligible ambulance passed mandatory gates.',
            JSON.stringify({
              recommendationId: recId,
              excludedCount: rankingResult.excludedCount,
              lastEvaluatedAt: evaluatedAtIso,
              occurrenceCount: 1,
            }),
            principal.userId,
          ]
        );
      }
    }

    await tx.query(
      `INSERT INTO mission_outbox_events (
         tenant_id, care_mission_id, mission_event_id, event_type, visibility_scope, payload
       ) VALUES ($1,$2,$3,'recommendation_generated','INTERNAL',$4::jsonb)`,
      [
        principal.tenantId,
        missionId,
        evRes.rows[0]!.id,
        JSON.stringify({ recommendationId: recId, eligibleCount: rankingResult.eligibleCount }),
      ]
    );
    await enqueueDomainEvent(tx, {
      eventId: evRes.rows[0]!.id,
      tenantId: principal.tenantId,
      eventType: 'mission.event.recorded',
      channelScope: 'MISSION',
      visibilityScope: 'INTERNAL',
      careMissionId: missionId,
      payload: {
        missionId,
        eventType: 'recommendation_generated',
        recommendationId: recId,
        eligibleCount: rankingResult.eligibleCount,
      },
      isSimulated: false,
      occurredAt: evaluatedAtIso,
    });

    outboxToPublish = {
      tenantId: principal.tenantId,
      missionId,
      eventId: evRes.rows[0]!.id,
      eventType: 'recommendation_generated',
      visibilityScope: 'INTERNAL',
      occurredAt: evaluatedAtIso,
    };

    await tx.query(
      `INSERT INTO audit_events (
         tenant_id, actor_user_id, actor_role, organization_id,
         action, entity_type, entity_id, reason, source, event_timestamp
       ) VALUES ($1,$2,$3,$4,'RECOMMENDATION_EVALUATED','ambulance_recommendations',$5,$6,'ALLOCATION_ENGINE',$7)`,
      [
        principal.tenantId,
        principal.userId,
        principal.role,
        principal.organizationId ?? null,
        recId,
        rankingResult.explanationSummary,
        evaluatedAtIso,
      ]
    );

    return recId;
  });

  if (outboxToPublish) {
    missionOutboxBus.publish(outboxToPublish);
  }

  return getRecommendationById(db, principal, missionId, recommendationId);
}

export async function getMissionRecommendations(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  missionId: string
): Promise<PersistedRecommendationDTO[]> {
  assertDispatcherOrAdmin(principal);
  const missionRes = await db.query<{ id: string; tenant_id: string; jurisdiction_code: string }>(
    `SELECT id, tenant_id, jurisdiction_code FROM care_missions WHERE id = $1`,
    [missionId]
  );
  const mission = missionRes.rows[0];
  if (!mission || mission.tenant_id !== principal.tenantId) {
    throw Errors.notFound('Care Mission not found.');
  }
  assertJurisdictionAllowed(principal, mission.jurisdiction_code);

  const recsRes = await db.query<{ id: string }>(
    `SELECT id FROM ambulance_recommendations
     WHERE care_mission_id = $1
     ORDER BY evaluated_at DESC
     LIMIT 10`,
    [missionId]
  );

  const results: PersistedRecommendationDTO[] = [];
  for (const r of recsRes.rows) {
    results.push(await getRecommendationById(db, principal, missionId, r.id));
  }
  return results;
}

export async function getRecommendationById(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  missionId: string,
  recommendationId: string
): Promise<PersistedRecommendationDTO> {
  assertDispatcherOrAdmin(principal);

  const recRes = await db.query<{
    id: string;
    care_mission_id: string;
    mission_code: string;
    tenant_id: string;
    jurisdiction_code: string;
    algorithm_version: string;
    policy_version: string;
    decision_status: string;
    eligible_count: number;
    excluded_count: number;
    has_no_eligible_resource: boolean;
    escalation_required: boolean;
    explanation_summary: string;
    ranking_weights: Record<string, number>;
    evaluated_at: string;
    expires_at: string | null;
    coverage_summary_json: DistrictCoverageSummary[];
    requirements_snapshot_json: Record<string, unknown>;
  }>(
    `SELECT ar.*, cm.mission_code, cm.tenant_id, cm.jurisdiction_code
     FROM ambulance_recommendations ar
     JOIN care_missions cm ON cm.id = ar.care_mission_id
     WHERE ar.id = $1 AND ar.care_mission_id = $2`,
    [recommendationId, missionId]
  );
  const rec = recRes.rows[0];
  if (!rec || rec.tenant_id !== principal.tenantId) {
    throw Errors.notFound('Recommendation not found for this Care Mission.');
  }
  assertJurisdictionAllowed(principal, rec.jurisdiction_code);

  const candRes = await db.query<{
    id: string;
    ambulance_id: string;
    vehicle_code: string;
    operator_name: string;
    ambulance_type_code: string;
    home_zone_id: string | null;
    home_zone_code: string | null;
    is_eligible: boolean;
    rank_position: number | null;
    composite_score: string | null;
    distance_meters: number | null;
    road_eta_seconds: number | null;
    eta_min_seconds: number | null;
    eta_max_seconds: number | null;
    eta_source: string | null;
    is_simulated_eta: boolean;
    distance_basis: string | null;
    route_confidence: string | null;
    readiness_freshness_state: string;
    capability_match_status: string | null;
    coverage_impact_level: string | null;
    remaining_eligible_after: number | null;
    min_reserve_units: number | null;
    reserve_breached: boolean;
    exclusion_codes: string[] | null;
    exclusion_reason: string | null;
    recommendation_explanation: string | null;
    explanation_json: Record<string, unknown> | null;
    failed_gate_codes: string[] | null;
    gates: Array<{
      gateCode: string;
      passed: boolean;
      observedValue: string | null;
      expectedValue: string | null;
      detail: string;
    }> | null;
  }>(
    `SELECT rc.*,
            a.vehicle_code,
            ao.operator_name,
            at.code AS ambulance_type_code,
            er.failed_gate_codes,
            (
              SELECT COALESCE(
                json_agg(
                  json_build_object(
                    'gateCode', err.gate_code,
                    'passed', err.passed,
                    'observedValue', err.observed_value,
                    'expectedValue', err.expected_value,
                    'detail', err.detail
                  )
                  ORDER BY err.gate_code
                ),
                '[]'::json
              )
              FROM eligibility_rule_results err
              WHERE err.eligibility_result_id = er.id
            ) AS gates
     FROM recommendation_candidates rc
     JOIN ambulances a ON a.id = rc.ambulance_id
     JOIN ambulance_operators ao ON ao.id = a.operator_id
     JOIN ambulance_types at ON at.id = a.ambulance_type_id
     LEFT JOIN eligibility_results er ON er.recommendation_candidate_id = rc.id
     WHERE rc.recommendation_id = $1
     ORDER BY
       CASE WHEN rc.is_eligible THEN 0 ELSE 1 END,
       rc.rank_position ASC NULLS LAST,
       a.vehicle_code ASC`,
    [recommendationId]
  );

  const reqZoneId =
    typeof rec.requirements_snapshot_json?.['serviceZoneId'] === 'string'
      ? rec.requirements_snapshot_json['serviceZoneId']
      : null;

  const now = new Date();
  const nowMs = now.getTime();
  const isTimeExpired =
    rec.decision_status === 'PENDING_REVIEW' &&
    rec.expires_at !== null &&
    new Date(rec.expires_at).getTime() <= nowMs;

  // Cross-check persisted candidates against live authoritative DB records so the UI
  // never shows an actionable dispatch button for a unit whose evidence, crew shift,
  // or availability changed after the snapshot was taken.
  const liveByAmbId = new Map<string, ReturnType<typeof evaluateCandidateEligibility>>();
  const liveCandidateRows = new Map<
    string,
    Awaited<ReturnType<typeof discoverAmbulanceCandidates>>[number]
  >();
  const liveZoneEligibleCounts = new Map<string, number>();
  let liveCheckError = false;
  if (rec.decision_status === 'PENDING_REVIEW' || rec.decision_status === 'EXPIRED') {
    try {
      const liveRows = await discoverAmbulanceCandidates(db, principal.tenantId);
      const snapshotReq = rec.requirements_snapshot_json ?? {};
      const liveReq = await extractMissionRequirements(db, principal.tenantId, missionId, {
        requiredVehicleCategory:
          typeof snapshotReq['requiredVehicleCategory'] === 'string'
            ? snapshotReq['requiredVehicleCategory']
            : undefined,
        requiredCapabilities: Array.isArray(snapshotReq['requiredCapabilities'])
          ? (snapshotReq['requiredCapabilities'] as string[])
          : undefined,
        requiredEquipmentCodes: Array.isArray(snapshotReq['requiredEquipmentCodes'])
          ? (snapshotReq['requiredEquipmentCodes'] as string[])
          : undefined,
      });
      for (const row of liveRows) {
        liveCandidateRows.set(row.ambulance_id, row);
        const elig = evaluateCandidateEligibility(row, liveReq, now);
        liveByAmbId.set(row.ambulance_id, elig);
        if (elig.isEligible) {
          liveZoneEligibleCounts.set(
            row.service_zone_id,
            (liveZoneEligibleCounts.get(row.service_zone_id) ?? 0) + 1
          );
        }
      }
    } catch {
      liveCheckError = true;
    }
  }

  const staleUnits: string[] = [];
  const mappedCandidates = candRes.rows.map((c) => {
    const liveRow = liveCandidateRows.get(c.ambulance_id);
    const liveElig = liveByAmbId.get(c.ambulance_id);
    const liveRevalidationPassed = liveElig ? liveElig.isEligible : c.is_eligible;
    const liveExclusionReasons = liveElig && !liveElig.isEligible ? liveElig.exclusionReasons : [];
    const liveReserveBreached =
      liveRow && liveElig && liveElig.isEligible
        ? evaluateCoverageImpact(
            liveRow,
            liveZoneEligibleCounts.get(liveRow.service_zone_id) ?? 0,
            true
          ).reserveBreached
        : Boolean(c.reserve_breached);

    if (
      (rec.decision_status === 'PENDING_REVIEW' || rec.decision_status === 'EXPIRED') &&
      c.is_eligible &&
      liveElig &&
      !liveElig.isEligible
    ) {
      staleUnits.push(c.vehicle_code);
    }

    return {
      candidateId: c.id,
      ambulanceId: c.ambulance_id,
      vehicleCode: c.vehicle_code,
      operatorName: c.operator_name,
      ambulanceTypeCode: c.ambulance_type_code,
      homeZoneId: c.home_zone_id,
      homeZoneCode: c.home_zone_code,
      isCrossDistrict: Boolean(reqZoneId && c.home_zone_id && c.home_zone_id !== reqZoneId),
      isEligible: c.is_eligible,
      rankPosition: c.rank_position,
      compositeScore: c.composite_score === null ? null : Number(c.composite_score),
      distanceMeters: c.distance_meters,
      etaSeconds: c.road_eta_seconds,
      etaMinSeconds: c.eta_min_seconds,
      etaMaxSeconds: c.eta_max_seconds,
      etaSource: c.eta_source,
      isSimulatedEta: Boolean(c.is_simulated_eta),
      distanceBasis: c.distance_basis,
      routeConfidence: c.route_confidence,
      readinessFreshnessState: c.readiness_freshness_state,
      passportExpiry: liveRow?.passport_expiry ?? null,
      shiftNextCheckinDue: liveRow?.active_shift_next_due ?? null,
      liveRevalidationPassed,
      liveExclusionReasons,
      liveReserveBreached,
      capabilityMatchStatus: c.capability_match_status,
      coverageImpactLevel: c.coverage_impact_level,
      remainingEligibleAfter: c.remaining_eligible_after,
      minReserveUnits: c.min_reserve_units,
      reserveBreached: Boolean(c.reserve_breached),
      exclusionCodes: Array.isArray(c.exclusion_codes) ? c.exclusion_codes : [],
      exclusionReason: c.exclusion_reason,
      recommendationExplanation: c.recommendation_explanation,
      explanation: c.explanation_json ?? {},
      failedGateCodes: Array.isArray(c.failed_gate_codes) ? c.failed_gate_codes : [],
      gates: Array.isArray(c.gates) ? c.gates : [],
    };
  });

  const isSnapshotStale =
    !liveCheckError && (isTimeExpired || staleUnits.length > 0);
  const isExpired = isTimeExpired || staleUnits.length > 0;
  const staleReason = isTimeExpired
    ? 'Recommendation snapshot validity window has expired. Re-evaluate before assigning.'
    : staleUnits.length > 0
      ? `Live readiness changed for previously eligible unit(s): ${staleUnits.join(', ')}. Re-evaluate before assigning.`
      : null;

  return {
    recommendationId: rec.id,
    missionId: rec.care_mission_id,
    missionCode: rec.mission_code,
    algorithmVersion: rec.algorithm_version ?? ALGORITHM_VERSION,
    policyVersion: rec.policy_version ?? POLICY_VERSION,
    decisionStatus: isExpired ? 'EXPIRED' : rec.decision_status,
    eligibleCount: rec.eligible_count,
    excludedCount: rec.excluded_count,
    hasNoEligibleResource: rec.has_no_eligible_resource,
    escalationRequired: rec.escalation_required,
    explanationSummary: rec.explanation_summary,
    rankingWeights: rec.ranking_weights ?? RANKING_WEIGHTS,
    evaluatedAt: rec.evaluated_at,
    expiresAt: rec.expires_at,
    isExpired,
    isSnapshotStale,
    staleReason,
    coverageSummary: Array.isArray(rec.coverage_summary_json) ? rec.coverage_summary_json : [],
    requirements: rec.requirements_snapshot_json ?? {},
    candidates: mappedCandidates,
  };
}

export interface AcceptOrOverrideInput {
  missionId: string;
  recommendationId: string;
  ambulanceId: string;
  mode: 'ACCEPT' | 'OVERRIDE_COVERAGE';
  overrideReason?: string;
  idempotencyKey?: string;
}

/**
 * Dispatcher-authorized acceptance or coverage-reserve override.
 * Always REVALIDATES live DB eligibility + TRUSTNET + Coverage Guard inside a transaction.
 * NEVER allows overriding SUSPENDED or failed mandatory eligibility gates!
 */
export async function acceptOrOverrideRecommendation(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  input: AcceptOrOverrideInput
) {
  assertDispatcherOrAdmin(principal);
  if (input.mode === 'OVERRIDE_COVERAGE') {
    if (!input.overrideReason || input.overrideReason.trim().length < 5) {
      throw Errors.badRequest(
        'An explicit override reason (at least 5 characters) is required for coverage reserve overrides.'
      );
    }
  }

  let outboxToPublish: OutboxBroadcast | null = null;
  const now = new Date();
  const nowIso = now.toISOString();

  const requestHash = input.idempotencyKey
    ? computeRequestFingerprint({
        missionId: input.missionId,
        recommendationId: input.recommendationId,
        ambulanceId: input.ambulanceId,
        mode: input.mode,
        overrideReason: input.overrideReason?.trim() ?? null,
      })
    : '';

  const result = await db.withTransaction(async (tx) => {
    // Serialize concurrent retries sharing (tenantId, idempotencyKey) and verify
    // scope, actor ownership, and payload fingerprint.
    if (input.idempotencyKey) {
      await acquireIdempotencyLock(tx, principal.tenantId, input.idempotencyKey);
      const idem = await lookupIdempotencyRecord(tx, {
        tenantId: principal.tenantId,
        key: input.idempotencyKey,
        expectedScope: 'ASSIGNMENT_ACCEPT',
        actorUserId: principal.userId,
        requestHash,
      });
      if (idem.hit && idem.resultEntityId) {
        const existingAssign = await tx.query(
          `SELECT * FROM ambulance_assignments WHERE id = $1`,
          [idem.resultEntityId]
        );
        if (existingAssign.rows[0]) {
          return { deduplicated: true, assignment: existingAssign.rows[0] };
        }
      }
    }

    // Lock mission & recommendation rows
    const missionRes = await tx.query<{
      id: string;
      tenant_id: string;
      mission_code: string;
      jurisdiction_code: string;
      current_state: string;
    }>(
      `SELECT id, tenant_id, mission_code, jurisdiction_code, current_state
       FROM care_missions
       WHERE id = $1
       FOR UPDATE`,
      [input.missionId]
    );
    const mission = missionRes.rows[0];
    if (!mission || mission.tenant_id !== principal.tenantId) {
      throw Errors.notFound('Care Mission not found.');
    }
    assertJurisdictionAllowed(principal, mission.jurisdiction_code);

    if (TERMINAL_STATES.has(mission.current_state as MissionState)) {
      throw Errors.conflict(`Cannot assign an ambulance to a ${mission.current_state} mission.`);
    }

    const POST_TRANSPORT_NO_ASSIGN_STATES = new Set<string>([
      'EN_ROUTE_TO_HOSPITAL',
      'EN_ROUTE_TO_FACILITY',
      'TRANSPORTING',
      'ARRIVED_AT_HOSPITAL',
      'ARRIVED_AT_FACILITY',
      'AT_RECEIVING_FACILITY',
      'HANDOVER_PENDING',
      'HANDOVER_IN_PROGRESS',
      'HANDED_OVER',
      'HANDOVER_COMPLETE',
      'HANDOVER_COMPLETED',
    ]);
    if (POST_TRANSPORT_NO_ASSIGN_STATES.has(mission.current_state)) {
      throw new AppError({
        statusCode: 409,
        code: 'INVALID_MISSION_STATE_FOR_ASSIGNMENT',
        message: `Cannot assign or reassign a primary ambulance while mission is in state ${mission.current_state}.`,
      });
    }

    const recRes = await tx.query<{
      id: string;
      decision_status: string;
      expires_at: string | null;
      requirements_snapshot_json: Record<string, unknown> | null;
    }>(
      `SELECT id, decision_status, expires_at, requirements_snapshot_json
       FROM ambulance_recommendations
       WHERE id = $1 AND care_mission_id = $2
       FOR UPDATE`,
      [input.recommendationId, input.missionId]
    );
    const rec = recRes.rows[0];
    if (!rec) {
      throw Errors.notFound('Recommendation not found for this Care Mission.');
    }

    if (rec.decision_status === 'SUPERSEDED') {
      throw new AppError({
        statusCode: 409,
        code: 'RECOMMENDATION_SUPERSEDED',
        message:
          'This recommendation has been superseded by a newer evaluation. Please refresh recommendations.',
      });
    }

    if (rec.expires_at && new Date(rec.expires_at).getTime() <= now.getTime()) {
      await tx.query(
        `UPDATE ambulance_recommendations SET decision_status = 'EXPIRED' WHERE id = $1`,
        [rec.id]
      );
      throw new AppError({
        statusCode: 409,
        code: 'RECOMMENDATION_EXPIRED',
        message: 'This recommendation snapshot has expired. Please re-evaluate before assigning.',
      });
    }

    // Lock the selected ambulance row to prevent double-allocation races
    const ambLock = await tx.query<{ id: string; vehicle_code: string; operational_status: string }>(
      `SELECT id, vehicle_code, operational_status
       FROM ambulances
       WHERE id = $1 AND tenant_id = $2
       FOR UPDATE`,
      [input.ambulanceId, principal.tenantId]
    );
    if (!ambLock.rows[0]) {
      throw Errors.notFound('Selected ambulance not found.');
    }

    // LIVE REVALIDATION — never trust stale recommendation snapshots!
    const snapshotReq = rec.requirements_snapshot_json ?? {};
    const liveRequirements = await extractMissionRequirements(
      tx,
      principal.tenantId,
      input.missionId,
      {
        requiredVehicleCategory:
          typeof snapshotReq['requiredVehicleCategory'] === 'string'
            ? snapshotReq['requiredVehicleCategory']
            : undefined,
        requiredCapabilities: Array.isArray(snapshotReq['requiredCapabilities'])
          ? (snapshotReq['requiredCapabilities'] as string[])
          : undefined,
        requiredEquipmentCodes: Array.isArray(snapshotReq['requiredEquipmentCodes'])
          ? (snapshotReq['requiredEquipmentCodes'] as string[])
          : undefined,
      }
    );

    const liveCandidates = await discoverAmbulanceCandidates(tx, principal.tenantId);
    const liveSelected = liveCandidates.find((c) => c.ambulance_id === input.ambulanceId);
    if (!liveSelected) {
      throw Errors.notFound('Selected ambulance not found during live revalidation.');
    }

    const liveElig = evaluateCandidateEligibility(liveSelected, liveRequirements, now);
    if (!liveElig.isEligible) {
      const code = liveElig.exclusionCodes.includes('RESOURCE_SUSPENDED')
        ? 'RESOURCE_SUSPENDED'
        : liveElig.exclusionCodes.includes('RESOURCE_ALREADY_ASSIGNED')
          ? 'RESOURCE_ALREADY_ASSIGNED'
          : 'RESOURCE_NO_LONGER_ELIGIBLE';
      throw new AppError({
        statusCode: 409,
        code,
        message: `Mandatory eligibility revalidation failed for ${liveSelected.vehicle_code} (cannot be overridden): ${liveElig.exclusionReasons.join(' | ')}`,
      });
    }

    // Recompute live Coverage Guard count in the ambulance's home zone
    const zoneEligibleBefore = liveCandidates.filter((c) => {
      if (c.service_zone_id !== liveSelected.service_zone_id) return false;
      return evaluateCandidateEligibility(c, liveRequirements, now).isEligible;
    }).length;
    const liveCoverage = evaluateCoverageImpact(liveSelected, zoneEligibleBefore, true);

    if (liveCoverage.reserveBreached && input.mode !== 'OVERRIDE_COVERAGE') {
      throw new AppError({
        statusCode: 409,
        code: 'COVERAGE_RESERVE_BREACH_REQUIRES_OVERRIDE',
        message: `${liveCoverage.warningMessage} Use the explicit coverage override action with a documented reason.`,
      });
    }

    // Determine top recommended ambulance for audit override tracking
    const topRecRes = await tx.query<{ ambulance_id: string }>(
      `SELECT ambulance_id FROM recommendation_candidates
       WHERE recommendation_id = $1 AND is_eligible = TRUE AND rank_position = 1
       LIMIT 1`,
      [rec.id]
    );
    const recommendedAmbId = topRecRes.rows[0]?.ambulance_id ?? input.ambulanceId;
    const isOverride =
      input.mode === 'OVERRIDE_COVERAGE' || recommendedAmbId !== input.ambulanceId;
    const effectiveReason =
      input.overrideReason?.trim() ||
      (recommendedAmbId !== input.ambulanceId
        ? `Dispatcher selected eligible unit ${liveSelected.vehicle_code} instead of #1 ranked suggestion.`
        : null);

    let assignmentRow: Record<string, unknown>;
    try {
      const assignRes = await tx.query<Record<string, unknown>>(
        `INSERT INTO ambulance_assignments (
           care_mission_id, ambulance_id, recommendation_id, recommended_ambulance_id,
           decided_by_user_id, assignment_status, is_override, override_reason, assigned_at
         ) VALUES ($1,$2,$3,$4,$5,'OFFERED',$6,$7,$8)
         RETURNING *`,
        [
          input.missionId,
          input.ambulanceId,
          rec.id,
          recommendedAmbId,
          principal.userId,
          isOverride,
          effectiveReason,
          nowIso,
        ]
      );
      assignmentRow = assignRes.rows[0]!;
    } catch (err) {
      const pgCode = (err as { code?: string })?.code;
      if (pgCode === '23505') {
        throw new AppError({
          statusCode: 409,
          code: 'CONCURRENT_ASSIGNMENT_CONFLICT',
          message: 'Another active assignment already exists for this mission or ambulance.',
        });
      }
      throw err;
    }

    const assignmentId = String(assignmentRow['id']);

    await tx.query(
      `INSERT INTO assignment_decisions (
         assignment_id, actor_user_id, decision_type, note, decided_at
       ) VALUES ($1,$2,$3,$4,$5)`,
      [
        assignmentId,
        principal.userId,
        input.mode === 'OVERRIDE_COVERAGE' ? 'OVERRIDDEN' : 'DISPATCHER_ASSIGNED',
        effectiveReason ?? `Dispatcher accepted eligible unit ${liveSelected.vehicle_code}.`,
        nowIso,
      ]
    );

    if (isOverride) {
      await tx.query(
        `INSERT INTO assignment_override_records (
           assignment_id, recommended_ambulance_id, selected_ambulance_id,
           dispatcher_user_id, override_reason, overridden_at
         ) VALUES ($1,$2,$3,$4,$5,$6)`,
        [
          assignmentId,
          recommendedAmbId,
          input.ambulanceId,
          principal.userId,
          effectiveReason!,
          nowIso,
        ]
      );
    }

    if (liveCoverage.reserveBreached && input.mode === 'OVERRIDE_COVERAGE') {
      await tx.query(
        `INSERT INTO coverage_overrides (
           tenant_id, care_mission_id, recommendation_id, assignment_id,
           ambulance_id, home_zone_id, authorized_by_user_id,
           eligible_before, eligible_after, min_reserve_units, override_reason, overridden_at
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
        [
          principal.tenantId,
          input.missionId,
          rec.id,
          assignmentId,
          input.ambulanceId,
          liveCoverage.homeZoneId,
          principal.userId,
          liveCoverage.eligibleBefore,
          liveCoverage.eligibleAfter,
          liveCoverage.minReserveUnits,
          input.overrideReason!.trim(),
          nowIso,
        ]
      );
    }

    // Update ambulance operational status & status history
    await tx.query(
      `UPDATE ambulances
       SET operational_status = 'ASSIGNED', updated_at = $2
       WHERE id = $1`,
      [input.ambulanceId, nowIso]
    );
    await tx.query(
      `INSERT INTO ambulance_status_history (
         ambulance_id, previous_status, new_status, changed_by_user_id, reason, source, changed_at
       ) VALUES ($1,$2,'ASSIGNED',$3,$4,'ALLOCATION_ENGINE',$5)`,
      [
        input.ambulanceId,
        liveSelected.operational_status,
        principal.userId,
        `Offered assignment for mission ${mission.mission_code}.`,
        nowIso,
      ]
    );

    await tx.query(
      `UPDATE ambulance_recommendations SET decision_status = $2 WHERE id = $1`,
      [rec.id, input.mode === 'OVERRIDE_COVERAGE' ? 'OVERRIDDEN' : 'ACCEPTED']
    );

    // Update mission state strictly via the centralized transition engine
    // (preserves FOR UPDATE lock, version bump, history, audit & domain outbox).
    const preAssignStates = new Set([
      'RECEIVED',
      'CREATED',
      'INTAKE_REVIEW',
      'ASSESSING',
      'AWAITING_RESOURCE_RECOMMENDATION',
      'AWAITING_DISPATCHER_DECISION',
      'RECOMMENDATION_READY',
      'ESCALATED_NO_ELIGIBLE_RESOURCE',
      'NO_ELIGIBLE_RESOURCE',
    ]);
    if (preAssignStates.has(mission.current_state) && isKnownMissionState(mission.current_state)) {
      await assertAndApplyMissionTransition(tx, {
        missionId: input.missionId,
        principal,
        nextState: 'ASSIGNMENT_PENDING',
        eventType: 'assignment_state_pending',
        source: 'ALLOCATION_ENGINE',
        auditAction: 'MISSION_STATE_TRANSITION',
        auditSource: 'ALLOCATION_ENGINE',
        reason: `Dispatcher proposed ${liveSelected.vehicle_code}.`,
        payload: {
          assignmentId,
          recommendationId: rec.id,
          ambulanceId: input.ambulanceId,
          vehicleCode: liveSelected.vehicle_code,
        },
        visibilityScope: 'CARE_TEAM',
        occurredAt: nowIso,
        allowOrchestratedJump: true,
      });
      await tx.query(
        `UPDATE care_missions
         SET responsible_dispatcher_id = COALESCE(responsible_dispatcher_id, $2)
         WHERE id = $1`,
        [input.missionId, principal.userId]
      );
    }

    const eventType =
      input.mode === 'OVERRIDE_COVERAGE' ? 'coverage_override_authorized' : 'assignment_proposed';
    const evRes = await tx.query<{ id: string }>(
      `INSERT INTO mission_events (
         care_mission_id, tenant_id, event_type, actor_user_id, actor_role,
         organization_id, payload, source, idempotency_key, schema_version, reason,
         visibility_scope, event_occurred_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,'ALLOCATION_ENGINE',$8,1,$9,'CARE_TEAM',$10)
       RETURNING id`,
      [
        input.missionId,
        principal.tenantId,
        eventType,
        principal.userId,
        principal.role,
        principal.organizationId ?? null,
        JSON.stringify({
          assignmentId,
          recommendationId: rec.id,
          ambulanceId: input.ambulanceId,
          vehicleCode: liveSelected.vehicle_code,
          reserveBreached: liveCoverage.reserveBreached,
          isOverride,
        }),
        input.idempotencyKey ?? null,
        effectiveReason ?? `Dispatcher authorized assignment offer for ${liveSelected.vehicle_code}.`,
        nowIso,
      ]
    );

    await tx.query(
      `INSERT INTO mission_outbox_events (
         tenant_id, care_mission_id, mission_event_id, event_type, visibility_scope, payload
       ) VALUES ($1,$2,$3,$4,'CARE_TEAM',$5::jsonb)`,
      [
        principal.tenantId,
        input.missionId,
        evRes.rows[0]!.id,
        eventType,
        JSON.stringify({ assignmentId, vehicleCode: liveSelected.vehicle_code }),
      ]
    );
    const opOrgRes = await tx.query<{ organization_id: string }>(
      `SELECT ao.organization_id
       FROM ambulances a
       JOIN ambulance_operators ao ON ao.id = a.operator_id
       WHERE a.id = $1 AND a.tenant_id = $2`,
      [liveSelected.ambulance_id, principal.tenantId]
    );
    const assignedOperatorOrgId = opOrgRes.rows[0]?.organization_id ?? null;

    await enqueueDomainEvent(tx, {
      eventId: evRes.rows[0]!.id,
      tenantId: principal.tenantId,
      eventType: 'mission.assigned',
      channelScope: 'MISSION',
      visibilityScope: 'CARE_TEAM',
      careMissionId: input.missionId,
      targetOrgId: assignedOperatorOrgId,
      payload: {
        missionId: input.missionId,
        eventType,
        assignmentId,
        vehicleCode: liveSelected.vehicle_code,
      },
      isSimulated: false,
      occurredAt: nowIso,
    });

    outboxToPublish = {
      tenantId: principal.tenantId,
      missionId: input.missionId,
      eventId: evRes.rows[0]!.id,
      eventType,
      visibilityScope: 'CARE_TEAM',
      occurredAt: nowIso,
    };

    if (input.idempotencyKey) {
      await recordIdempotencyKey(tx, {
        tenantId: principal.tenantId,
        key: input.idempotencyKey,
        eventScope: 'ASSIGNMENT_ACCEPT',
        actorUserId: principal.userId,
        requestHash,
        resultEntityType: 'ambulance_assignment',
        resultEntityId: assignmentId,
      });
    }

    await tx.query(
      `INSERT INTO audit_events (
         tenant_id, actor_user_id, actor_role, organization_id,
         action, entity_type, entity_id, reason, source, event_timestamp
       ) VALUES ($1,$2,$3,$4,$5,'ambulance_assignments',$6,$7,'ALLOCATION_ENGINE',$8)`,
      [
        principal.tenantId,
        principal.userId,
        principal.role,
        principal.organizationId ?? null,
        input.mode === 'OVERRIDE_COVERAGE'
          ? 'COVERAGE_OVERRIDE_ASSIGNMENT'
          : 'RECOMMENDATION_ACCEPTED',
        assignmentId,
        effectiveReason ?? `Assigned ${liveSelected.vehicle_code} via recommendation ${rec.id}.`,
        nowIso,
      ]
    );

    return {
      deduplicated: false,
      assignment: assignmentRow,
      coverageImpact: liveCoverage,
      vehicleCode: liveSelected.vehicle_code,
    };
  });

  if (outboxToPublish) {
    missionOutboxBus.publish(outboxToPublish);
  }

  return result;
}

export async function getDistrictCoverageList(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal
) {
  assertDispatcherOrAdmin(principal);
  return computeDistrictCoverage(db, principal.tenantId);
}

export async function getDistrictCoverageDetail(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  districtId: string
) {
  assertDispatcherOrAdmin(principal);
  const rows = await computeDistrictCoverage(db, principal.tenantId, { zoneId: districtId });
  if (!rows[0]) {
    throw Errors.notFound('Service zone / district not found.');
  }
  return rows[0];
}

export async function getDistrictResources(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  districtId: string
) {
  assertDispatcherOrAdmin(principal);
  const coverage = await getDistrictCoverageDetail(db, principal, districtId);
  const candidates = await discoverAmbulanceCandidates(db, principal.tenantId, {
    zoneId: districtId,
  });
  return {
    district: coverage,
    resources: candidates.map((c) => ({
      ambulanceId: c.ambulance_id,
      vehicleCode: c.vehicle_code,
      operatorName: c.operator_name,
      ambulanceTypeCode: c.ambulance_type_code,
      operationalStatus: c.operational_status,
      readinessState: c.readiness_state,
      passportStatus: c.passport_status,
      hasActiveAssignment: c.has_active_assignment,
      activeCrewCount: c.active_crew_count,
      activeShiftStatus: c.active_shift_status,
      activeShiftCheckinStatus: c.active_shift_checkin_status,
      serviceCapabilities: c.service_capabilities,
    })),
  };
}
