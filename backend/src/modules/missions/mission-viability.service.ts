import crypto from 'node:crypto';
import type { DatabaseClient } from '../../config/database.js';
import { AppError, Errors } from '../../common/errors/app-error.js';
import type { AuthenticatedPrincipal } from '../../common/types/roles.js';
import { enqueueDomainEvent } from '../events/domain-outbox.service.js';
import { isBedLedgerTableAvailable } from '../hospitals/bed-ledger.service.js';
import { isSuspendedState, toTrustnetTruthState } from '../trustnet/trustnet.states.js';

export type ViabilityStatus =
  | 'VIABLE'
  | 'VIABLE_WITH_WARNINGS'
  | 'AT_RISK'
  | 'NON_VIABLE'
  | 'UNKNOWN'
  | 'EVALUATION_FAILED';

export type FreshnessClass = 'FRESH' | 'AGING' | 'STALE' | 'EXPIRED' | 'UNKNOWN';
export type RiskSeverity = 'INFO' | 'WARNING' | 'HIGH' | 'CRITICAL';

export const VIABILITY_FRESHNESS_POLICY_MINUTES = {
  ambulanceGpsFresh: 5,
  ambulanceGpsAging: 15,
  hospitalCapabilityFreshHours: 24,
  hospitalCapabilityAgingHours: 72,
  passportAgingBufferMinutes: 30,
} as const;

export interface ViabilityRiskItem {
  code: string;
  domain: 'AMBULANCE' | 'HOSPITAL' | 'TRANSPORT' | 'DATA' | 'WORKFLOW';
  severity: RiskSeverity;
  affectedResourceRef: string | null;
  responsibleRole: 'DISPATCHER' | 'HOSPITAL' | 'AMBULANCE_CREW' | 'CLINICIAN' | 'ADMIN';
  explanation: string;
  suggestedAction: string;
  requiresHumanIntervention: boolean;
}

export interface DimensionResult {
  status: ViabilityStatus;
  freshness: FreshnessClass;
  lastUpdatedAt: string | null;
  notes: string[];
}

export interface MissionViabilityReport {
  evaluationId: string;
  missionId: string;
  missionCode: string;
  missionState: string;
  evaluatedAt: string;
  overallStatus: ViabilityStatus;
  requiresHumanIntervention: boolean;
  automaticRecoveryPermitted: boolean;
  recommendedNextAction: string;
  dimensions: {
    ambulance: DimensionResult;
    hospital: DimensionResult;
    transport: DimensionResult;
    data: DimensionResult;
    workflow: DimensionResult;
  };
  reasonCodes: string[];
  risks: ViabilityRiskItem[];
  activeAlerts: Array<{
    id: string;
    severity: string;
    status: string;
    summary: string;
    detail: Record<string, unknown>;
    raised_at: string;
  }>;
  disclaimer: string;
}

// In-memory monitoring subsystem health (never masks worker failures as healthy missions)
const monitoringHealth = {
  startedAt: new Date().toISOString(),
  lastSweepAt: null as string | null,
  lastSuccessfulEvaluationAt: null as string | null,
  totalEvaluations: 0,
  failedEvaluations: 0,
  alertsRaised: 0,
  lastErrorCode: null as string | null,
};

export function getViabilityMonitoringHealth() {
  return {
    ...monitoringHealth,
    status:
      monitoringHealth.failedEvaluations > 0 && !monitoringHealth.lastSuccessfulEvaluationAt
        ? ('DEGRADED' as const)
        : ('HEALTHY' as const),
    freshnessPolicyMinutes: VIABILITY_FRESHNESS_POLICY_MINUTES,
    note: 'Monitoring infrastructure health is strictly separate from individual mission viability.',
  };
}

function classifyAgeMinutes(
  timestampIso: string | null,
  freshMaxMin: number,
  agingMaxMin: number,
  nowMs: number
): FreshnessClass {
  if (!timestampIso) return 'UNKNOWN';
  const ts = new Date(timestampIso).getTime();
  if (Number.isNaN(ts)) return 'UNKNOWN';
  const ageMin = Math.max(0, (nowMs - ts) / 60_000);
  if (ageMin <= freshMaxMin) return 'FRESH';
  if (ageMin <= agingMaxMin) return 'AGING';
  return 'STALE';
}

function combineWorstStatus(statuses: ViabilityStatus[]): ViabilityStatus {
  const rank: Record<ViabilityStatus, number> = {
    EVALUATION_FAILED: 5,
    NON_VIABLE: 4,
    AT_RISK: 3,
    UNKNOWN: 2,
    VIABLE_WITH_WARNINGS: 1,
    VIABLE: 0,
  };
  let worst: ViabilityStatus = 'VIABLE';
  for (const s of statuses) {
    if (rank[s] > rank[worst]) worst = s;
  }
  return worst;
}

/**
 * Canonical mission viability evaluation service.
 * Evaluates 5 independent dimensions strictly from authoritative backend records.
 * Never treats UNKNOWN as VIABLE; never silently reassigns resources or changes destinations.
 */
export async function evaluateMissionViability(
  db: DatabaseClient,
  tenantId: string,
  missionId: string,
  options?: { now?: Date }
): Promise<MissionViabilityReport> {
  const now = options?.now ?? new Date();
  const nowMs = now.getTime();
  const evaluatedAt = now.toISOString();
  const evaluationId = crypto.randomUUID();

  try {
    const mRes = await db.query<{
      id: string;
      tenant_id: string;
      mission_code: string;
      current_state: string;
      updated_at: string;
    }>(
      `SELECT id, tenant_id, mission_code, current_state, updated_at
       FROM care_missions
       WHERE id = $1 AND tenant_id = $2
       LIMIT 1`,
      [missionId, tenantId]
    );
    const mission = mRes.rows[0];
    if (!mission) {
      throw Errors.notFound('Care Mission not found.');
    }

    const [ambRes, refRes, alertsRes, ledgerAvailable] = await Promise.all([
      db.query<{
        assignment_id: string;
        assignment_status: string;
        ambulance_id: string;
        vehicle_code: string;
        operational_status: string;
        readiness_state: string;
        operator_auth_status: string;
        current_latitude: number | null;
        current_longitude: number | null;
        last_location_at: string | null;
        passport_status: string | null;
        passport_expiry: string | null;
      }>(
        `SELECT aa.id AS assignment_id, aa.assignment_status,
                a.id AS ambulance_id, a.vehicle_code, a.operational_status, a.readiness_state,
                ao.authorization_status AS operator_auth_status,
                a.current_latitude, a.current_longitude, a.last_location_at,
                tp.verification_status AS passport_status, tp.expiry_timestamp AS passport_expiry
         FROM ambulance_assignments aa
         JOIN ambulances a ON a.id = aa.ambulance_id
         JOIN ambulance_operators ao ON ao.id = a.operator_id
         LEFT JOIN trustnet_passports tp
           ON tp.tenant_id = a.tenant_id AND tp.resource_type = 'AMBULANCE' AND tp.resource_id = a.id
         WHERE aa.care_mission_id = $1
         ORDER BY aa.assigned_at DESC
         LIMIT 1`,
        [missionId]
      ),
      db.query<{
        id: string;
        status: string;
        receiving_hospital_id: string | null;
        hospital_name: string | null;
        operating_status: string | null;
        required_capability_code: string;
        capacity_confirmation_state: string;
        expires_at: string | null;
        eta_min_seconds: number | null;
        eta_max_seconds: number | null;
        eta_source: string | null;
        is_simulated_eta: boolean | null;
        cap_verification_state: string | null;
        cap_last_verified_at: string | null;
        updated_at: string;
      }>(
        `SELECT rr.id, rr.status, rr.receiving_hospital_id, h.name AS hospital_name,
                h.operating_status, rr.required_capability_code, rr.capacity_confirmation_state,
                rr.expires_at, rr.eta_min_seconds, rr.eta_max_seconds, rr.eta_source,
                rr.is_simulated_eta, fc.verification_state AS cap_verification_state,
                fc.last_verified_at AS cap_last_verified_at, rr.updated_at
         FROM referral_requests rr
         LEFT JOIN hospitals h ON h.id = rr.receiving_hospital_id
         LEFT JOIN facility_capabilities fc
           ON fc.hospital_id = rr.receiving_hospital_id
          AND fc.capability_code = rr.required_capability_code
         WHERE rr.care_mission_id = $1
         ORDER BY rr.attempt_sequence DESC
         LIMIT 1`,
        [missionId]
      ),
      db.query<{
        id: string;
        severity: string;
        status: string;
        summary: string;
        detail: Record<string, unknown>;
        raised_at: string;
      }>(
        `SELECT id, severity, status, summary, detail, raised_at
         FROM mission_exceptions
         WHERE care_mission_id = $1 AND status IN ('OPEN', 'ACKNOWLEDGED')
         ORDER BY raised_at DESC
         LIMIT 30`,
        [missionId]
      ),
      isBedLedgerTableAvailable(db),
    ]);

    const risks: ViabilityRiskItem[] = [];
    const amb = ambRes.rows[0] ?? null;
    const ref = refRes.rows[0] ?? null;

    // -------------------------------------------------------------------------
    // A. AMBULANCE DIMENSION
    // -------------------------------------------------------------------------
    const ambNotes: string[] = [];
    let ambStatus: ViabilityStatus = 'VIABLE';
    let ambFreshness: FreshnessClass = 'UNKNOWN';

    if (!amb) {
      ambStatus = 'UNKNOWN';
      ambNotes.push('No ambulance assignment recorded for this mission.');
      risks.push({
        code: 'AMBULANCE_UNAVAILABLE',
        domain: 'AMBULANCE',
        severity: 'WARNING',
        affectedResourceRef: null,
        responsibleRole: 'DISPATCHER',
        explanation: 'Mission has no assigned ambulance yet.',
        suggestedAction: 'Run eligibility-first ambulance recommendation and assign an eligible unit.',
        requiresHumanIntervention: true,
      });
    } else {
      if (amb.assignment_status === 'DECLINED' || amb.assignment_status === 'CANCELLED') {
        ambStatus = 'NON_VIABLE';
        ambNotes.push(`Latest assignment (${amb.vehicle_code}) is ${amb.assignment_status}.`);
        risks.push({
          code: amb.assignment_status === 'DECLINED' ? 'AMBULANCE_DECLINED' : 'AMBULANCE_ASSIGNMENT_WITHDRAWN',
          domain: 'AMBULANCE',
          severity: 'CRITICAL',
          affectedResourceRef: amb.vehicle_code,
          responsibleRole: 'DISPATCHER',
          explanation: `Assigned ambulance ${amb.vehicle_code} is ${amb.assignment_status}.`,
          suggestedAction: 'Trigger bounded fallback allocation to the next eligible ambulance.',
          requiresHumanIntervention: true,
        });
      }
      if (amb.operator_auth_status !== 'AUTHORIZED' || isSuspendedState(amb.readiness_state)) {
        ambStatus = 'NON_VIABLE';
        ambNotes.push(`Ambulance ${amb.vehicle_code} authorization/readiness invalid (${amb.operator_auth_status}/${amb.readiness_state}).`);
        risks.push({
          code: 'AMBULANCE_UNAVAILABLE',
          domain: 'AMBULANCE',
          severity: 'CRITICAL',
          affectedResourceRef: amb.vehicle_code,
          responsibleRole: 'DISPATCHER',
          explanation: `Unit ${amb.vehicle_code} is no longer authorized or is suspended.`,
          suggestedAction: 'Reassign an authorized eligible unit via fallback allocation.',
          requiresHumanIntervention: true,
        });
      }

      const tnTruth = toTrustnetTruthState(amb.passport_status ?? amb.readiness_state);
      if (amb.passport_expiry && new Date(amb.passport_expiry).getTime() <= nowMs) {
        ambStatus = combineWorstStatus([ambStatus, 'AT_RISK']);
        ambFreshness = 'EXPIRED';
        risks.push({
          code: 'AMBULANCE_READINESS_EXPIRED',
          domain: 'AMBULANCE',
          severity: 'HIGH',
          affectedResourceRef: amb.vehicle_code,
          responsibleRole: 'AMBULANCE_CREW',
          explanation: `TRUSTNET passport for ${amb.vehicle_code} has expired.`,
          suggestedAction: 'Complete shift check-in verification or select another eligible unit.',
          requiresHumanIntervention: true,
        });
      } else if (tnTruth !== 'VERIFIED_CURRENT') {
        ambStatus = combineWorstStatus([ambStatus, 'AT_RISK']);
        ambNotes.push(`TRUSTNET readiness is ${tnTruth}.`);
        risks.push({
          code: 'AMBULANCE_CAPABILITY_UNVERIFIED',
          domain: 'AMBULANCE',
          severity: 'WARNING',
          affectedResourceRef: amb.vehicle_code,
          responsibleRole: 'AMBULANCE_CREW',
          explanation: `Readiness evidence for ${amb.vehicle_code} is ${tnTruth}.`,
          suggestedAction: 'Verify current crew shift readiness.',
          requiresHumanIntervention: true,
        });
      }

      const gpsFresh = classifyAgeMinutes(
        amb.last_location_at,
        VIABILITY_FRESHNESS_POLICY_MINUTES.ambulanceGpsFresh,
        VIABILITY_FRESHNESS_POLICY_MINUTES.ambulanceGpsAging,
        nowMs
      );
      if (ambFreshness !== 'EXPIRED') ambFreshness = gpsFresh;
      if (amb.current_latitude === null || amb.current_longitude === null || gpsFresh === 'UNKNOWN') {
        ambStatus = combineWorstStatus([ambStatus, 'VIABLE_WITH_WARNINGS']);
        risks.push({
          code: 'AMBULANCE_LOCATION_UNKNOWN',
          domain: 'AMBULANCE',
          severity: 'WARNING',
          affectedResourceRef: amb.vehicle_code,
          responsibleRole: 'AMBULANCE_CREW',
          explanation: `GPS coordinates unavailable for ${amb.vehicle_code}; location not fabricated.`,
          suggestedAction: 'Confirm unit position via crew radio or device update.',
          requiresHumanIntervention: false,
        });
      } else if (gpsFresh === 'STALE') {
        ambStatus = combineWorstStatus([ambStatus, 'AT_RISK']);
        risks.push({
          code: 'AMBULANCE_LOCATION_STALE',
          domain: 'AMBULANCE',
          severity: 'HIGH',
          affectedResourceRef: amb.vehicle_code,
          responsibleRole: 'AMBULANCE_CREW',
          explanation: `Last known GPS for ${amb.vehicle_code} is stale (last update: ${amb.last_location_at}).`,
          suggestedAction: 'Request crew location refresh; preserve last known position.',
          requiresHumanIntervention: true,
        });
      }
    }

    // -------------------------------------------------------------------------
    // B. HOSPITAL DIMENSION (including bed ledger check when 0017 active)
    // -------------------------------------------------------------------------
    const hospNotes: string[] = [];
    let hospStatus: ViabilityStatus = 'VIABLE';
    let hospFreshness: FreshnessClass = 'UNKNOWN';

    if (!ref) {
      hospStatus = 'UNKNOWN';
      hospNotes.push('No hospital referral initiated yet.');
    } else {
      if (ref.status === 'DECLINED' || ref.status === 'CANCELLED' || ref.status === 'EXPIRED') {
        hospStatus = 'NON_VIABLE';
        risks.push({
          code: 'HOSPITAL_REFERRAL_DECLINED',
          domain: 'HOSPITAL',
          severity: 'CRITICAL',
          affectedResourceRef: ref.hospital_name ?? ref.receiving_hospital_id,
          responsibleRole: 'DISPATCHER',
          explanation: `Referral to ${ref.hospital_name ?? 'hospital'} is ${ref.status}.`,
          suggestedAction: 'Evaluate alternative eligible hospitals and send a new referral.',
          requiresHumanIntervention: true,
        });
      } else if (ref.status === 'NEEDS_CLARIFICATION') {
        hospStatus = combineWorstStatus([hospStatus, 'AT_RISK']);
        risks.push({
          code: 'REFERRAL_PENDING_CLARIFICATION',
          domain: 'WORKFLOW',
          severity: 'HIGH',
          affectedResourceRef: ref.hospital_name,
          responsibleRole: 'CLINICIAN',
          explanation: `${ref.hospital_name ?? 'Receiving hospital'} requested clarification prior to acceptance.`,
          suggestedAction: 'Respond to open clarification request.',
          requiresHumanIntervention: true,
        });
      } else if (ref.expires_at && new Date(ref.expires_at).getTime() <= nowMs && ref.status === 'PENDING') {
        hospStatus = 'NON_VIABLE';
        risks.push({
          code: 'VERIFICATION_EXPIRED',
          domain: 'HOSPITAL',
          severity: 'HIGH',
          affectedResourceRef: ref.hospital_name,
          responsibleRole: 'DISPATCHER',
          explanation: 'Referral offer validity window expired without explicit hospital acceptance.',
          suggestedAction: 'Re-send or select an alternative eligible hospital.',
          requiresHumanIntervention: true,
        });
      }

      if (ref.operating_status === 'CLOSED' || ref.operating_status === 'FULL_DIVERSION') {
        hospStatus = 'NON_VIABLE';
        risks.push({
          code: 'HOSPITAL_UNAVAILABLE',
          domain: 'HOSPITAL',
          severity: 'CRITICAL',
          affectedResourceRef: ref.hospital_name,
          responsibleRole: 'HOSPITAL',
          explanation: `${ref.hospital_name ?? 'Receiving hospital'} operating status is ${ref.operating_status}.`,
          suggestedAction: 'Re-evaluate alternative eligible hospitals immediately.',
          requiresHumanIntervention: true,
        });
      }

      if (ref.cap_verification_state === 'SUSPENDED_OUT_OF_SERVICE') {
        hospStatus = 'NON_VIABLE';
        hospFreshness = 'EXPIRED';
        risks.push({
          code: 'HOSPITAL_CAPABILITY_UNVERIFIED',
          domain: 'HOSPITAL',
          severity: 'CRITICAL',
          affectedResourceRef: ref.hospital_name,
          responsibleRole: 'HOSPITAL',
          explanation: `Required capability ${ref.required_capability_code} is SUSPENDED_OUT_OF_SERVICE.`,
          suggestedAction: 'Confirm status with hospital or re-route via alternative referral.',
          requiresHumanIntervention: true,
        });
      } else if (ref.cap_verification_state === 'VERIFIED_CURRENT') {
        hospFreshness = classifyAgeMinutes(
          ref.cap_last_verified_at,
          VIABILITY_FRESHNESS_POLICY_MINUTES.hospitalCapabilityFreshHours * 60,
          VIABILITY_FRESHNESS_POLICY_MINUTES.hospitalCapabilityAgingHours * 60,
          nowMs
        );
        if (hospFreshness === 'STALE') {
          hospStatus = combineWorstStatus([hospStatus, 'AT_RISK']);
          risks.push({
            code: 'HOSPITAL_CAPABILITY_STALE',
            domain: 'HOSPITAL',
            severity: 'WARNING',
            affectedResourceRef: ref.hospital_name,
            responsibleRole: 'HOSPITAL',
            explanation: `Verification for ${ref.required_capability_code} at ${ref.hospital_name} is stale.`,
            suggestedAction: 'Request capability re-verification.',
            requiresHumanIntervention: true,
          });
        }
      } else {
        hospStatus = combineWorstStatus([hospStatus, 'AT_RISK']);
        hospFreshness = 'UNKNOWN';
        risks.push({
          code: 'HOSPITAL_CAPABILITY_UNVERIFIED',
          domain: 'HOSPITAL',
          severity: 'WARNING',
          affectedResourceRef: ref.hospital_name,
          responsibleRole: 'HOSPITAL',
          explanation: `Required capability ${ref.required_capability_code} is ${ref.cap_verification_state ?? 'UNKNOWN'}.`,
          suggestedAction: 'Verify capability before treating destination as confirmed.',
          requiresHumanIntervention: true,
        });
      }

      if (ledgerAvailable && ref.receiving_hospital_id) {
        const resCheck = await db.query<{ status: string; expires_at: string | null }>(
          `SELECT status, expires_at FROM hospital_bed_reservations
           WHERE care_mission_id = $1 AND hospital_id = $2
           ORDER BY reserved_at DESC
           LIMIT 1`,
          [missionId, ref.receiving_hospital_id]
        );
        const hold = resCheck.rows[0];
        if (hold) {
          if (hold.status === 'EXPIRED' || (hold.status === 'RESERVED' && hold.expires_at && new Date(hold.expires_at).getTime() <= nowMs)) {
            hospStatus = combineWorstStatus([hospStatus, 'AT_RISK']);
            risks.push({
              code: 'HOSPITAL_BED_RESERVATION_EXPIRED',
              domain: 'HOSPITAL',
              severity: 'HIGH',
              affectedResourceRef: ref.hospital_name,
              responsibleRole: 'HOSPITAL',
              explanation: 'Bed reservation hold has expired and requires reconciliation or renewal.',
              suggestedAction: 'Reconcile bed ledger and re-confirm reservation if capacity exists.',
              requiresHumanIntervention: true,
            });
          } else if (hold.status === 'RESERVED' || hold.status === 'ADMITTED') {
            hospNotes.push(`Bed reservation status: ${hold.status}.`);
          }
        }
      } else if (ref.capacity_confirmation_state === 'UNCONFIRMED') {
        hospStatus = combineWorstStatus([hospStatus, 'VIABLE_WITH_WARNINGS']);
        hospNotes.push('Capacity is UNCONFIRMED.');
      }
    }

    // -------------------------------------------------------------------------
    // C. TRANSPORT DIMENSION
    // -------------------------------------------------------------------------
    const transportNotes: string[] = [];
    let transportStatus: ViabilityStatus = 'VIABLE';
    let transportFreshness: FreshnessClass = 'UNKNOWN';

    if (!ref?.receiving_hospital_id) {
      transportStatus = 'UNKNOWN';
      transportNotes.push('No destination hospital selected.');
    } else if (ref.eta_min_seconds === null || ref.eta_max_seconds === null) {
      transportStatus = 'VIABLE_WITH_WARNINGS';
      risks.push({
        code: 'ETA_UNAVAILABLE',
        domain: 'TRANSPORT',
        severity: 'INFO',
        affectedResourceRef: ref.hospital_name,
        responsibleRole: 'DISPATCHER',
        explanation: 'ETA unavailable; routing source did not provide travel time.',
        suggestedAction: 'Verify route feasibility manually.',
        requiresHumanIntervention: false,
      });
    } else {
      transportFreshness = ref.is_simulated_eta ? 'AGING' : 'FRESH';
      if (ref.is_simulated_eta) {
        transportStatus = 'VIABLE_WITH_WARNINGS';
        transportNotes.push(`ETA uses ${ref.eta_source ?? 'SIMULATED_HAVERSINE_FALLBACK'} (no live traffic).`);
      }
    }

    // -------------------------------------------------------------------------
    // D. DATA & E. WORKFLOW DIMENSIONS
    // -------------------------------------------------------------------------
    const dataFreshness = combineFreshness([ambFreshness, hospFreshness, transportFreshness]);
    const dataStatus: ViabilityStatus =
      dataFreshness === 'EXPIRED'
        ? 'AT_RISK'
        : dataFreshness === 'STALE'
          ? 'AT_RISK'
          : dataFreshness === 'UNKNOWN'
            ? 'UNKNOWN'
            : dataFreshness === 'AGING'
              ? 'VIABLE_WITH_WARNINGS'
              : 'VIABLE';

    const workflowStatus: ViabilityStatus =
      !amb && !ref
        ? 'UNKNOWN'
        : ref?.status === 'NEEDS_CLARIFICATION'
          ? 'AT_RISK'
          : ambStatus === 'NON_VIABLE' || hospStatus === 'NON_VIABLE'
            ? 'NON_VIABLE'
            : 'VIABLE';

    const overallStatus = combineWorstStatus([
      ambStatus,
      hospStatus,
      transportStatus,
      dataStatus,
      workflowStatus,
    ]);

    const reasonCodes = Array.from(new Set(risks.map((r) => r.code)));
    const requiresHumanIntervention = risks.some((r) => r.requiresHumanIntervention);

    monitoringHealth.totalEvaluations++;
    monitoringHealth.lastSuccessfulEvaluationAt = evaluatedAt;

    return {
      evaluationId,
      missionId: mission.id,
      missionCode: mission.mission_code,
      missionState: mission.current_state,
      evaluatedAt,
      overallStatus,
      requiresHumanIntervention,
      automaticRecoveryPermitted: overallStatus === 'NON_VIABLE' && ambStatus === 'NON_VIABLE',
      recommendedNextAction:
        overallStatus === 'VIABLE'
          ? 'Continue standard operational monitoring.'
          : overallStatus === 'NON_VIABLE'
            ? 'Immediate dispatcher intervention required: trigger fallback allocation or alternative hospital workflow.'
            : overallStatus === 'AT_RISK'
              ? 'Review highlighted warnings and refresh stale/unverified resource evidence.'
              : 'Confirm missing operational data before assuming viability.',
      dimensions: {
        ambulance: {
          status: ambStatus,
          freshness: ambFreshness,
          lastUpdatedAt: amb?.last_location_at ?? null,
          notes: ambNotes,
        },
        hospital: {
          status: hospStatus,
          freshness: hospFreshness,
          lastUpdatedAt: ref?.cap_last_verified_at ?? ref?.updated_at ?? null,
          notes: hospNotes,
        },
        transport: {
          status: transportStatus,
          freshness: transportFreshness,
          lastUpdatedAt: ref?.updated_at ?? null,
          notes: transportNotes,
        },
        data: {
          status: dataStatus,
          freshness: dataFreshness,
          lastUpdatedAt: mission.updated_at,
          notes: [`Aggregated freshness classification: ${dataFreshness}.`],
        },
        workflow: {
          status: workflowStatus,
          freshness: 'FRESH',
          lastUpdatedAt: mission.updated_at,
          notes: [`Mission state: ${mission.current_state}.`],
        },
      },
      reasonCodes,
      risks,
      activeAlerts: alertsRes.rows,
      disclaimer:
        'Operational viability assessment only (synthetic prototype) — never a clinical diagnosis or autonomous dispatch override.',
    };
  } catch (err) {
    monitoringHealth.failedEvaluations++;
    monitoringHealth.lastErrorCode = err instanceof AppError ? err.code : 'EVALUATION_ERROR';
    if (err instanceof AppError) throw err;
    throw new AppError({
      statusCode: 500,
      code: 'VIABILITY_EVALUATION_FAILED',
      message: 'Mission viability evaluation failed; mission status is not assumed viable.',
    });
  }
}

function combineFreshness(list: FreshnessClass[]): FreshnessClass {
  const rank: Record<FreshnessClass, number> = {
    EXPIRED: 4,
    STALE: 3,
    UNKNOWN: 2,
    AGING: 1,
    FRESH: 0,
  };
  let worst: FreshnessClass = 'FRESH';
  for (const f of list) {
    if (rank[f] > rank[worst]) worst = f;
  }
  return worst;
}

/**
 * Evaluates viability and persists deduplicated alerts in mission_exceptions +
 * canonical domain_outbox_events + audit_events.
 */
export async function evaluateAndPersistMissionViability(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  missionId: string,
  options?: { triggerSource?: string; now?: Date }
): Promise<MissionViabilityReport> {
  const report = await evaluateMissionViability(db, principal.tenantId, missionId, {
    now: options?.now,
  });

  await db.withTransaction(async (tx) => {
    const existingRes = await tx.query<{ id: string; summary: string; status: string }>(
      `SELECT id, summary, status FROM mission_exceptions
       WHERE care_mission_id = $1 AND status IN ('OPEN', 'ACKNOWLEDGED')`,
      [missionId]
    );
    const existingSummaries = new Set(existingRes.rows.map((r) => r.summary));

    // Persist deduplicated alerts for HIGH/CRITICAL risks only (never spam duplicate alerts!)
    for (const risk of report.risks) {
      if (risk.severity !== 'HIGH' && risk.severity !== 'CRITICAL') continue;
      const summaryKey = `[VIABILITY:${risk.code}] ${risk.explanation}`.slice(0, 240);
      if (existingSummaries.has(summaryKey)) continue;

      await tx.query(
        `INSERT INTO mission_exceptions (
           care_mission_id, tenant_id, exception_type, severity, status, summary, detail, raised_by_user_id
         ) VALUES ($1,$2,'OTHER',$3,'OPEN',$4,$5::jsonb,$6)`,
        [
          missionId,
          principal.tenantId,
          risk.severity,
          summaryKey,
          JSON.stringify({
            source: 'MISSION_VIABILITY',
            code: risk.code,
            domain: risk.domain,
            responsibleRole: risk.responsibleRole,
            suggestedAction: risk.suggestedAction,
            evaluationId: report.evaluationId,
          }),
          principal.userId,
        ]
      );
      existingSummaries.add(summaryKey);
      monitoringHealth.alertsRaised++;
    }

    const eventType =
      report.overallStatus === 'NON_VIABLE'
        ? 'mission.viability.non_viable'
        : report.overallStatus === 'AT_RISK'
          ? 'mission.viability.at_risk'
          : report.overallStatus === 'VIABLE'
            ? 'mission.viability.recovered'
            : 'mission.viability.evaluated';

    await enqueueDomainEvent(tx, {
      tenantId: principal.tenantId,
      eventType,
      channelScope: 'MISSION',
      visibilityScope: 'CARE_TEAM',
      careMissionId: missionId,
      payload: {
        evaluationId: report.evaluationId,
        overallStatus: report.overallStatus,
        reasonCodes: report.reasonCodes,
        requiresHumanIntervention: report.requiresHumanIntervention,
        triggerSource: options?.triggerSource ?? 'MANUAL_EVALUATION',
      },
      isSimulated: false,
      occurredAt: report.evaluatedAt,
    });

    await tx.query(
      `INSERT INTO audit_events (
         tenant_id, actor_user_id, actor_role, organization_id,
         action, entity_type, entity_id, new_state_ref, reason, source, event_timestamp
       ) VALUES ($1,$2,$3,$4,'MISSION_VIABILITY_EVALUATED','CARE_MISSION',$5,$6::jsonb,$7,'MISSION_VIABILITY',$8)`,
      [
        principal.tenantId,
        principal.userId,
        principal.role,
        principal.organizationId ?? null,
        missionId,
        JSON.stringify({
          evaluationId: report.evaluationId,
          overallStatus: report.overallStatus,
          reasonCodes: report.reasonCodes,
          triggerSource: options?.triggerSource ?? 'MANUAL_EVALUATION',
        }),
        `Viability evaluated as ${report.overallStatus}.`,
        report.evaluatedAt,
      ]
    );
  });

  // Reload active alerts after persistence
  const refreshed = await db.query<{
    id: string;
    severity: string;
    status: string;
    summary: string;
    detail: Record<string, unknown>;
    raised_at: string;
  }>(
    `SELECT id, severity, status, summary, detail, raised_at
     FROM mission_exceptions
     WHERE care_mission_id = $1 AND status IN ('OPEN', 'ACKNOWLEDGED')
     ORDER BY raised_at DESC
     LIMIT 30`,
    [missionId]
  );
  report.activeAlerts = refreshed.rows;
  return report;
}

/**
 * Acknowledges an active viability alert.
 * IMPORTANT: Acknowledgment does NOT resolve the underlying problem!
 */
export async function acknowledgeViabilityAlert(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  missionId: string,
  alertId: string,
  note?: string
) {
  if (principal.role === 'PATIENT') {
    throw Errors.forbidden('Patients cannot acknowledge internal operational viability alerts.');
  }
  const nowIso = new Date().toISOString();

  return db.withTransaction(async (tx) => {
    const existingRes = await tx.query<{
      id: string;
      status: string;
      detail: Record<string, unknown>;
    }>(
      `SELECT id, status, detail FROM mission_exceptions
       WHERE id = $1 AND care_mission_id = $2 AND tenant_id = $3
       LIMIT 1`,
      [alertId, missionId, principal.tenantId]
    );
    const alert = existingRes.rows[0];
    if (!alert) {
      throw Errors.notFound('Viability alert not found for this mission.');
    }
    if (alert.status === 'RESOLVED') {
      throw new AppError({
        statusCode: 409,
        code: 'ALERT_ALREADY_RESOLVED',
        message: 'Alert is already resolved.',
      });
    }

    const updatedDetail = {
      ...(alert.detail ?? {}),
      acknowledgment: {
        userId: principal.userId,
        role: principal.role,
        organizationId: principal.organizationId ?? null,
        acknowledgedAt: nowIso,
        note: note?.trim() || null,
      },
    };

    const upd = await tx.query(
      `UPDATE mission_exceptions
       SET status = 'ACKNOWLEDGED',
           detail = $2::jsonb
       WHERE id = $1
       RETURNING id, care_mission_id, severity, status, summary, detail, raised_at`,
      [alert.id, JSON.stringify(updatedDetail)]
    );

    await enqueueDomainEvent(tx, {
      tenantId: principal.tenantId,
      eventType: 'mission.viability.alert.acknowledged',
      channelScope: 'MISSION',
      visibilityScope: 'CARE_TEAM',
      careMissionId: missionId,
      payload: { alertId: alert.id, acknowledgedByUserId: principal.userId },
      isSimulated: false,
      occurredAt: nowIso,
    });

    return upd.rows[0];
  });
}

/**
 * Bounded scheduled sweep across active non-terminal missions.
 */
export async function sweepActiveMissionsViability(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  options?: { limit?: number }
) {
  const limit = Math.min(Math.max(1, options?.limit ?? 25), 100);
  const startedAt = new Date().toISOString();
  monitoringHealth.lastSweepAt = startedAt;

  const missionsRes = await db.query<{ id: string }>(
    `SELECT id FROM care_missions
     WHERE tenant_id = $1
       AND current_state NOT IN ('CLOSED', 'CANCELLED', 'MISSION_COMPLETED', 'MISSION_CANCELLED')
     ORDER BY updated_at ASC
     LIMIT $2`,
    [principal.tenantId, limit]
  );

  const summary: Array<{ missionId: string; overallStatus: ViabilityStatus; riskCount: number }> = [];
  for (const m of missionsRes.rows) {
    try {
      const report = await evaluateAndPersistMissionViability(db, principal, m.id, {
        triggerSource: 'SCHEDULED_SWEEP',
      });
      summary.push({
        missionId: m.id,
        overallStatus: report.overallStatus,
        riskCount: report.risks.length,
      });
    } catch {
      summary.push({ missionId: m.id, overallStatus: 'EVALUATION_FAILED', riskCount: 0 });
    }
  }

  return {
    sweptAt: startedAt,
    scannedCount: missionsRes.rows.length,
    limit,
    results: summary,
    health: getViabilityMonitoringHealth(),
  };
}
