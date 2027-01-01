import { createHash } from 'node:crypto';
import type { DatabaseClient } from '../../config/database.js';
import type { AuthenticatedPrincipal } from '../../common/types/roles.js';
import { AppError } from '../../common/errors/app-error.js';
import { evaluateMissionRecommendations } from '../allocation/ambulance-recommendation.service.js';
import { listRelayFleetVehicles, type RelayFleetVehicleDto } from './relay-fleet.service.js';

export const SCORING_VERSION = 'v1.0.0';

export type PerformanceCategory = 'EXCELLENT' | 'GOOD' | 'AVERAGE' | 'NEEDS_REVIEW';

export type CriterionStatus = 'VERIFIED' | 'PARTIAL' | 'FAILED' | 'UNKNOWN' | 'NEW_UNIT_NEUTRAL';
export type CriterionDomain = 'VEHICLE' | 'CREW' | 'COMBINED';

export interface ScoreCriterionBreakdown {
  key: string;
  label: string;
  domain: CriterionDomain;
  maxPoints: number;
  earnedPoints: number;
  status: CriterionStatus;
  evidenceSource: string;
  explanation: string;
  missingInfoNote: string | null;
  lastUpdatedAt: string | null;
}

export interface AmbulanceScoreHistoryEntry {
  id: string;
  calculationVersion: string;
  overallScore: number;
  performanceCategory: 'EXCELLENT' | 'GOOD' | 'AVERAGE' | 'NEEDS_REVIEW';
  fleetRank: number;
  fleetTotal: number;
  dataCompletenessPct: number;
  vehicleScore: number;
  crewScore: number;
  computedAt: string;
}

export interface AmbulanceScoreDto {
  ambulanceId: string;
  vehicleCode: string;
  category: string;
  categoryDisplayName: string;
  operatorName: string;
  zoneName: string | null;
  operationalStatus: string;
  trustnetStatus: string;
  checkinStatus: string;
  isCheckinExpired: boolean;
  isDemo: boolean;
  calculationVersion: string;
  overallScore: number;
  performanceCategory: 'EXCELLENT' | 'GOOD' | 'AVERAGE' | 'NEEDS_REVIEW';
  performanceLabel: 'Excellent' | 'Good' | 'Average' | 'Needs Review';
  fleetRank: number;
  fleetTotal: number;
  dataCompletenessPct: number;
  vehicleScore: number;
  crewScore: number;
  hasSufficientHistory: boolean;
  insufficientDataFields: string[];
  summaryExplanation: string;
  strengths: string[];
  weaknesses: string[];
  criteria: ScoreCriterionBreakdown[];
  sourceFingerprint: string;
  computedAt: string;
  dataProvenance: string;
}

export interface MissionSuitabilityCandidateDto {
  ambulanceId: string;
  vehicleCode: string;
  overallScore: number;
  overallRank: number;
  missionSuitabilityScore: number | null;
  missionRank: number | null;
  isEligible: boolean;
  failedMandatoryChecks: string[];
  etaLabel: string;
  etaSeconds: number | null;
  reserveBreached: boolean;
  capabilityStatus: string;
  explanation: string;
}

export interface RawScoringMetrics {
  ambulanceId: string;
  tenantId: string;
  vehicleCode: string;
  category: string;
  categoryDisplayName: string;
  operatorName: string;
  zoneName: string | null;
  operationalStatus: string;
  trustnetStatus: string;
  checkinStatus: string;
  isCheckinExpired: boolean;
  hasBlockingMaintenance: boolean;
  isDemo: boolean;
  lastVerifiedAt: string | null;
  lastUpdatedAt: string | null;
  // Equipment records
  equipTotal: number;
  equipOperational: number;
  equipMandatoryTotal: number;
  equipMandatoryOk: number;
  equipExpiredCount: number;
  // Maintenance records
  maintTotal: number;
  maintBlocking: number;
  maintCompleted: number;
  maintLatestAt: string | null;
  // Assignment & mission history
  assignTotal: number;
  assignAckCount: number;
  assignCompletedCount: number;
  assignDeclinedCount: number;
  assignLatestAt: string | null;
  // Handovers linked to this vehicle
  handoverTotal: number;
  handoverCompleted: number;
  // Crew count & shift freshness
  crewCount: number;
  crewCheckinAt: string | null;
}

export const SCORING_WEIGHTS = {
  readinessVerification: 20,
  crewReadiness: 15,
  vehicleAvailability: 15,
  equipmentCapability: 15,
  responseReliability: 10,
  workflowReliability: 10,
  dataFreshness: 10,
  maintenanceCompliance: 5,
} as const;

function round2(n: number): number {
  return Math.round(Math.max(0, n) * 100) / 100;
}

export function classifyPerformanceScore(score: number): {
  code: 'EXCELLENT' | 'GOOD' | 'AVERAGE' | 'NEEDS_REVIEW';
  label: 'Excellent' | 'Good' | 'Average' | 'Needs Review';
} {
  if (score >= 85) return { code: 'EXCELLENT', label: 'Excellent' };
  if (score >= 70) return { code: 'GOOD', label: 'Good' };
  if (score >= 50) return { code: 'AVERAGE', label: 'Average' };
  return { code: 'NEEDS_REVIEW', label: 'Needs Review' };
}

/**
 * Pure, deterministic, explainable ambulance scoring function.
 * - Never invents historical missions, GPS, inspections, or equipment.
 * - Applies documented neutral conservative baseline for brand-new units with 0 missions
 *   so newly onboarded ambulances are not unfairly penalized.
 * - Separates Vehicle Score from Crew Score cleanly.
 */
export function calculateAmbulanceScore(
  m: RawScoringMetrics,
  now: Date = new Date()
): Omit<AmbulanceScoreDto, 'fleetRank' | 'fleetTotal'> {
  const criteria: ScoreCriterionBreakdown[] = [];
  const insufficientDataFields: string[] = [];
  const strengths: string[] = [];
  const weaknesses: string[] = [];
  const nowMs = now.getTime();

  // 1. Mandatory Readiness & Verification (20 pts — COMBINED)
  let readPts = 0;
  let readStatus: CriterionStatus = 'FAILED';
  let readExp = '';
  let readMissing: string | null = null;
  if (m.trustnetStatus === 'VERIFIED_CURRENT') {
    readPts = 20;
    readStatus = 'VERIFIED';
    readExp = 'TrustNet operational verification is current and valid.';
    strengths.push('TrustNet verification current');
  } else if (m.trustnetStatus === 'STALE') {
    readPts = 9;
    readStatus = 'PARTIAL';
    readExp = 'Verification evidence exists but has become STALE and needs renewal (-11 pts).';
    weaknesses.push('Verification evidence stale');
  } else if (m.trustnetStatus === 'REPORTED') {
    readPts = 7;
    readStatus = 'PARTIAL';
    readExp = 'Self-reported only; awaiting independent verification (-13 pts).';
    weaknesses.push('Self-reported (unverified)');
    readMissing = 'Independent verification record pending';
    insufficientDataFields.push('Independent TrustNet verification');
  } else if (m.trustnetStatus === 'SUSPENDED') {
    readPts = 0;
    readStatus = 'FAILED';
    readExp = 'TrustNet verification is SUSPENDED — ineligible for dispatch (-20 pts).';
    weaknesses.push('TrustNet suspended');
  } else {
    readPts = 6;
    readStatus = 'UNKNOWN';
    readExp = 'Verification status is UNKNOWN — conservative baseline applied (-14 pts).';
    readMissing = 'Unknown / Not Verified TrustNet status';
    weaknesses.push('Verification unknown');
    insufficientDataFields.push('TrustNet status');
  }
  criteria.push({
    key: 'readiness_verification',
    label: 'Mandatory Readiness & Verification',
    domain: 'COMBINED',
    maxPoints: SCORING_WEIGHTS.readinessVerification,
    earnedPoints: round2(readPts),
    status: readStatus,
    evidenceSource: 'trustnet_passports',
    explanation: readExp,
    missingInfoNote: readMissing,
    lastUpdatedAt: m.lastVerifiedAt,
  });

  // 2. Crew Readiness & Valid Check-In (15 pts — CREW)
  let crewPts = 0;
  let crewStatus: CriterionStatus = 'FAILED';
  let crewExp = '';
  let crewMissing: string | null = null;
  if (m.crewCount === 0) {
    crewPts = 0;
    crewStatus = 'FAILED';
    crewExp = 'No active crew member mapped to this vehicle (-15 pts).';
    weaknesses.push('No crew mapped');
    crewMissing = 'Active crew assignment missing';
    insufficientDataFields.push('Crew mapping');
  } else if (!m.isCheckinExpired && m.checkinStatus === 'RENEWED') {
    crewPts = 15;
    crewStatus = 'VERIFIED';
    crewExp = `${m.crewCount} active crew mapped with valid RENEWED shift check-in.`;
    strengths.push('Crew check-in renewed');
  } else if (m.isCheckinExpired || m.checkinStatus === 'EXPIRED') {
    crewPts = 2;
    crewStatus = 'FAILED';
    crewExp = 'Crew shift check-in has EXPIRED and requires renewal (-13 pts).';
    weaknesses.push('Crew check-in expired');
  } else {
    crewPts = 6;
    crewStatus = 'UNKNOWN';
    crewExp = `Crew check-in status is ${m.checkinStatus} — conservative baseline applied (-9 pts).`;
    weaknesses.push('Crew check-in unconfirmed');
    crewMissing = 'Valid crew shift check-in not confirmed';
    insufficientDataFields.push('Crew shift check-in');
  }
  criteria.push({
    key: 'crew_readiness',
    label: 'Crew Readiness & Valid Check-In',
    domain: 'CREW',
    maxPoints: SCORING_WEIGHTS.crewReadiness,
    earnedPoints: round2(crewPts),
    status: crewStatus,
    evidenceSource: 'crew_members / crew_shift_records',
    explanation: crewExp,
    missingInfoNote: crewMissing,
    lastUpdatedAt: m.crewCheckinAt,
  });

  // 3. Vehicle Availability & Operational Status (15 pts — VEHICLE)
  let availPts = 0;
  let availStatus: CriterionStatus = 'PARTIAL';
  let availExp = '';
  switch (m.operationalStatus) {
    case 'AVAILABLE':
      availPts = 15;
      availStatus = 'VERIFIED';
      availExp = 'Vehicle is AVAILABLE for immediate dispatch evaluation.';
      strengths.push('Available for dispatch');
      break;
    case 'RETURNING':
      availPts = 10;
      availStatus = 'PARTIAL';
      availExp = 'Vehicle is RETURNING after handover — temporarily unavailable (-5 pts).';
      break;
    case 'ASSIGNED':
    case 'EN_ROUTE':
    case 'TRANSPORTING':
    case 'AT_RECEIVING_FACILITY':
      availPts = 8;
      availStatus = 'PARTIAL';
      availExp = `Vehicle is actively committed (${m.operationalStatus.replaceAll('_', ' ')}) — not free for new missions (-7 pts).`;
      break;
    case 'SUSPENDED':
    case 'OUT_OF_SERVICE':
      availPts = 0;
      availStatus = 'FAILED';
      availExp = `Vehicle is ${m.operationalStatus.replaceAll('_', ' ')} — cannot be dispatched (-15 pts).`;
      weaknesses.push(`Vehicle ${m.operationalStatus.replaceAll('_', ' ').toLowerCase()}`);
      break;
    default:
      availPts = 5;
      availStatus = 'UNKNOWN';
      availExp = `Operational status ${m.operationalStatus} requires review (-10 pts).`;
      insufficientDataFields.push('Operational availability');
  }
  criteria.push({
    key: 'vehicle_availability',
    label: 'Vehicle Availability & Operational Status',
    domain: 'VEHICLE',
    maxPoints: SCORING_WEIGHTS.vehicleAvailability,
    earnedPoints: round2(availPts),
    status: availStatus,
    evidenceSource: 'ambulances.operational_status',
    explanation: availExp,
    missingInfoNote: null,
    lastUpdatedAt: m.lastUpdatedAt,
  });

  // 4. Equipment & Capability Suitability (15 pts — VEHICLE)
  let equipPts = 0;
  let equipStatus: CriterionStatus = 'UNKNOWN';
  let equipExp = '';
  let equipMissing: string | null = null;
  if (m.equipTotal === 0) {
    equipPts = 6;
    equipStatus = 'UNKNOWN';
    equipExp = 'No equipment inventory records recorded for this unit — conservative neutral score applied (-9 pts).';
    equipMissing = 'Unknown / Not Verified equipment inventory';
    weaknesses.push('Equipment not recorded');
    insufficientDataFields.push('Equipment inventory');
  } else {
    const ratio = m.equipOperational / m.equipTotal;
    const mandatoryPenalty = m.equipMandatoryTotal > m.equipMandatoryOk ? 4 : 0;
    const expiredPenalty = m.equipExpiredCount > 0 ? Math.min(4, m.equipExpiredCount * 2) : 0;
    equipPts = Math.max(0, ratio * 15 - mandatoryPenalty - expiredPenalty);
    if (ratio === 1 && mandatoryPenalty === 0 && expiredPenalty === 0) {
      equipStatus = 'VERIFIED';
      equipExp = `${m.equipOperational}/${m.equipTotal} recorded equipment items operational with zero expiry defects.`;
      strengths.push(`${m.equipOperational}/${m.equipTotal} equipment operational`);
    } else if (m.equipOperational === 0) {
      equipStatus = 'FAILED';
      equipExp = `0/${m.equipTotal} equipment items operational (-15 pts).`;
      weaknesses.push('Equipment non-operational');
    } else {
      equipStatus = 'PARTIAL';
      equipExp = `${m.equipOperational}/${m.equipTotal} operational${mandatoryPenalty ? ' · mandatory item defect' : ''}${expiredPenalty ? ` · ${m.equipExpiredCount} expired` : ''}.`;
      weaknesses.push('Partial equipment readiness');
    }
  }
  criteria.push({
    key: 'equipment_capability',
    label: 'Equipment & Capability Suitability',
    domain: 'VEHICLE',
    maxPoints: SCORING_WEIGHTS.equipmentCapability,
    earnedPoints: round2(equipPts),
    status: equipStatus,
    evidenceSource: 'ambulance_equipment',
    explanation: equipExp,
    missingInfoNote: equipMissing,
    lastUpdatedAt: m.lastUpdatedAt,
  });

  // 5. Mission Response & Acknowledgement Reliability (10 pts — CREW)
  let respPts = 0;
  let respStatus: CriterionStatus = 'NEW_UNIT_NEUTRAL';
  let respExp = '';
  let respMissing: string | null = null;
  if (m.assignTotal === 0) {
    respPts = 6;
    respStatus = 'NEW_UNIT_NEUTRAL';
    respExp = 'No historical assignments yet — documented neutral baseline (6/10) avoids penalizing new units.';
    respMissing = 'Insufficient assignment history';
    insufficientDataFields.push('Assignment response history');
  } else {
    const ackRate = m.assignAckCount / m.assignTotal;
    const declinePenalty = m.assignDeclinedCount > 0 ? Math.min(3, m.assignDeclinedCount * 1.5) : 0;
    respPts = Math.max(0, ackRate * 10 - declinePenalty);
    respStatus = ackRate >= 0.75 && declinePenalty === 0 ? 'VERIFIED' : 'PARTIAL';
    respExp = `${m.assignAckCount}/${m.assignTotal} assignment offers explicitly acknowledged${m.assignDeclinedCount ? ` (${m.assignDeclinedCount} declined)` : ''}.`;
    if (ackRate >= 0.8 && m.assignTotal >= 2) strengths.push(`${Math.round(ackRate * 100)}% offer acknowledgement`);
    if (ackRate < 0.5) weaknesses.push('Low acknowledgement rate');
  }
  criteria.push({
    key: 'response_reliability',
    label: 'Mission Response & Acknowledgement Reliability',
    domain: 'CREW',
    maxPoints: SCORING_WEIGHTS.responseReliability,
    earnedPoints: round2(respPts),
    status: respStatus,
    evidenceSource: 'ambulance_assignments',
    explanation: respExp,
    missingInfoNote: respMissing,
    lastUpdatedAt: m.assignLatestAt,
  });

  // 6. Historical Mission Workflow Reliability (10 pts — COMBINED)
  let wfPts = 0;
  let wfStatus: CriterionStatus = 'NEW_UNIT_NEUTRAL';
  let wfExp = '';
  let wfMissing: string | null = null;
  if (m.assignTotal === 0) {
    wfPts = 6;
    wfStatus = 'NEW_UNIT_NEUTRAL';
    wfExp = 'No completed missions recorded yet — documented neutral baseline (6/10) avoids penalizing new units.';
    wfMissing = 'Insufficient completed mission history';
    insufficientDataFields.push('Completed mission history');
  } else if (m.handoverTotal > 0) {
    const hoRate = m.handoverCompleted / m.handoverTotal;
    wfPts = hoRate * 10;
    wfStatus = hoRate >= 0.8 ? 'VERIFIED' : 'PARTIAL';
    wfExp = `${m.handoverCompleted}/${m.handoverTotal} initiated handovers completed cleanly (${m.assignCompletedCount} completed assignments).`;
    if (hoRate === 1) strengths.push('100% handover completion');
  } else {
    const compRate = m.assignCompletedCount / m.assignTotal;
    wfPts = Math.max(5, compRate * 10);
    wfStatus = 'PARTIAL';
    wfExp = `${m.assignCompletedCount}/${m.assignTotal} assignments completed; no handover history finalized yet.`;
  }
  criteria.push({
    key: 'workflow_reliability',
    label: 'Historical Mission Workflow Reliability',
    domain: 'COMBINED',
    maxPoints: SCORING_WEIGHTS.workflowReliability,
    earnedPoints: round2(wfPts),
    status: wfStatus,
    evidenceSource: 'ambulance_assignments / referral_handover_records',
    explanation: wfExp,
    missingInfoNote: wfMissing,
    lastUpdatedAt: m.assignLatestAt,
  });

  // 7. Data Freshness & Verification Quality (10 pts — COMBINED)
  let freshPts = 0;
  let freshStatus: CriterionStatus = 'UNKNOWN';
  let freshExp = '';
  let freshMissing: string | null = null;
  const freshRef = m.lastVerifiedAt ?? m.crewCheckinAt ?? m.lastUpdatedAt;
  if (!freshRef) {
    freshPts = 3;
    freshStatus = 'UNKNOWN';
    freshExp = 'No verification or check-in timestamp recorded (-7 pts).';
    freshMissing = 'Verification timestamp missing';
    insufficientDataFields.push('Freshness timestamp');
  } else {
    const ageHours = Math.max(0, (nowMs - new Date(freshRef).getTime()) / 3_600_000);
    if (ageHours <= 24) {
      freshPts = 10;
      freshStatus = 'VERIFIED';
      freshExp = `Operational verification updated ${ageHours < 1 ? 'within the last hour' : `${Math.round(ageHours)}h ago`}.`;
    } else if (ageHours <= 168) {
      freshPts = 7;
      freshStatus = 'PARTIAL';
      freshExp = `Latest verification timestamp is ${Math.round(ageHours / 24)}d old (-3 pts).`;
    } else {
      freshPts = 3;
      freshStatus = 'PARTIAL';
      freshExp = `Latest verification timestamp is stale (>7 days old) (-7 pts).`;
      weaknesses.push('Aged verification data');
    }
  }
  criteria.push({
    key: 'data_freshness',
    label: 'Data Freshness & Verification Quality',
    domain: 'COMBINED',
    maxPoints: SCORING_WEIGHTS.dataFreshness,
    earnedPoints: round2(freshPts),
    status: freshStatus,
    evidenceSource: 'trustnet_passports / crew_shift_records',
    explanation: freshExp,
    missingInfoNote: freshMissing,
    lastUpdatedAt: freshRef,
  });

  // 8. Maintenance & Inspection Compliance (5 pts — VEHICLE)
  let maintPts = 0;
  let maintStatus: CriterionStatus = 'UNKNOWN';
  let maintExp = '';
  let maintMissing: string | null = null;
  if (m.hasBlockingMaintenance || m.maintBlocking > 0) {
    maintPts = 0;
    maintStatus = 'FAILED';
    maintExp = 'Active blocking/overdue maintenance restriction recorded (-5 pts).';
    weaknesses.push('Blocking maintenance');
  } else if (m.maintTotal === 0) {
    maintPts = 3;
    maintStatus = 'UNKNOWN';
    maintExp = 'No maintenance/inspection records logged yet — conservative neutral score (3/5) applied.';
    maintMissing = 'Unknown / Not Verified maintenance log';
    insufficientDataFields.push('Maintenance records');
  } else {
    maintPts = 5;
    maintStatus = 'VERIFIED';
    maintExp = `${m.maintCompleted}/${m.maintTotal} maintenance records compliant; no blocking restriction.`;
    strengths.push('Maintenance compliant');
  }
  criteria.push({
    key: 'maintenance_compliance',
    label: 'Maintenance & Inspection Compliance',
    domain: 'VEHICLE',
    maxPoints: SCORING_WEIGHTS.maintenanceCompliance,
    earnedPoints: round2(maintPts),
    status: maintStatus,
    evidenceSource: 'ambulance_maintenance_records',
    explanation: maintExp,
    missingInfoNote: maintMissing,
    lastUpdatedAt: m.maintLatestAt,
  });

  // Compute Overall, Vehicle-Only, Crew-Only, and Data Completeness %
  const overallScore = round2(criteria.reduce((sum, c) => sum + c.earnedPoints, 0));

  const vehCriteria = criteria.filter((c) => c.domain === 'VEHICLE');
  const vehEarned = vehCriteria.reduce((s, c) => s + c.earnedPoints, 0);
  const vehMax = vehCriteria.reduce((s, c) => s + c.maxPoints, 0) || 1;
  const vehicleScore = round2((vehEarned / vehMax) * 100);

  const crwCriteria = criteria.filter((c) => c.domain === 'CREW');
  const crwEarned = crwCriteria.reduce((s, c) => s + c.earnedPoints, 0);
  const crwMax = crwCriteria.reduce((s, c) => s + c.maxPoints, 0) || 1;
  const crewScore = round2((crwEarned / crwMax) * 100);

  const knownCount = criteria.filter(
    (c) => c.status === 'VERIFIED' || c.status === 'PARTIAL' || c.status === 'FAILED'
  ).length;
  const dataCompletenessPct = round2((knownCount / criteria.length) * 100);

  const { code: performanceCategory, label: performanceLabel } = classifyPerformanceScore(overallScore);

  const sourceFingerprint = createHash('sha256')
    .update(
      JSON.stringify({
        v: SCORING_VERSION,
        amb: m.ambulanceId,
        st: m.operationalStatus,
        tn: m.trustnetStatus,
        ci: m.checkinStatus,
        ce: m.isCheckinExpired,
        bm: m.hasBlockingMaintenance,
        eq: [m.equipTotal, m.equipOperational, m.equipMandatoryOk, m.equipExpiredCount],
        mt: [m.maintTotal, m.maintBlocking, m.maintCompleted],
        as: [m.assignTotal, m.assignAckCount, m.assignCompletedCount, m.assignDeclinedCount],
        ho: [m.handoverTotal, m.handoverCompleted],
        cr: m.crewCount,
      })
    )
    .digest('hex')
    .slice(0, 32);

  const summaryExplanation =
    strengths.length > 0 && weaknesses.length > 0
      ? `Strong: ${strengths[0]}. Limit: ${weaknesses[0]}.`
      : strengths.length > 0
        ? `Strong: ${strengths.slice(0, 2).join('; ')}.`
        : weaknesses.length > 0
          ? `Attention: ${weaknesses.slice(0, 2).join('; ')}.`
          : 'Balanced baseline; limited operational history.';

  return {
    ambulanceId: m.ambulanceId,
    vehicleCode: m.vehicleCode,
    category: m.category,
    categoryDisplayName: m.categoryDisplayName,
    operatorName: m.operatorName,
    zoneName: m.zoneName,
    operationalStatus: m.operationalStatus,
    trustnetStatus: m.trustnetStatus,
    checkinStatus: m.checkinStatus,
    isCheckinExpired: m.isCheckinExpired,
    isDemo: m.isDemo,
    calculationVersion: SCORING_VERSION,
    overallScore,
    performanceCategory,
    performanceLabel,
    dataCompletenessPct,
    vehicleScore,
    crewScore,
    hasSufficientHistory: m.assignTotal > 0,
    insufficientDataFields,
    summaryExplanation,
    strengths,
    weaknesses,
    criteria,
    sourceFingerprint,
    computedAt: now.toISOString(),
    dataProvenance: 'BACKEND_POSTGRES_COMPUTED_NON_PII',
  };
}

async function fetchRawMetricsMap(
  db: DatabaseClient,
  fleet: RelayFleetVehicleDto[]
): Promise<Map<string, RawScoringMetrics>> {
  const ids = fleet.map((v) => v.ambulanceId);
  const map = new Map<string, RawScoringMetrics>();
  if (ids.length === 0) return map;

  const [eqRes, maintRes, asgRes, hoRes, ambMetaRes] = await Promise.all([
    db.query<{
      ambulance_id: string;
      total: number;
      operational: number;
      mand_total: number;
      mand_ok: number;
      expired_cnt: number;
    }>(
      `SELECT ambulance_id,
              COUNT(*)::int AS total,
              COUNT(*) FILTER (WHERE operational_condition = 'OPERATIONAL')::int AS operational,
              COUNT(*) FILTER (WHERE is_mandatory = true)::int AS mand_total,
              COUNT(*) FILTER (WHERE is_mandatory = true AND operational_condition = 'OPERATIONAL')::int AS mand_ok,
              COUNT(*) FILTER (WHERE expiry_date IS NOT NULL AND expiry_date < CURRENT_DATE)::int AS expired_cnt
       FROM ambulance_equipment
       WHERE ambulance_id = ANY($1::uuid[])
       GROUP BY ambulance_id`,
      [ids]
    ),
    db.query<{
      ambulance_id: string;
      total: number;
      blocking: number;
      completed: number;
      latest_at: string | null;
    }>(
      `SELECT ambulance_id,
              COUNT(*)::int AS total,
              COUNT(*) FILTER (WHERE maintenance_status IN ('OVERDUE','OUT_OF_SERVICE','REQUIRED_UNRESOLVED'))::int AS blocking,
              COUNT(*) FILTER (WHERE maintenance_status = 'COMPLETED')::int AS completed,
              MAX(updated_at)::text AS latest_at
       FROM ambulance_maintenance_records
       WHERE ambulance_id = ANY($1::uuid[])
       GROUP BY ambulance_id`,
      [ids]
    ),
    db.query<{
      ambulance_id: string;
      total: number;
      ack_cnt: number;
      comp_cnt: number;
      decl_cnt: number;
      latest_at: string | null;
    }>(
      `SELECT ambulance_id,
              COUNT(*)::int AS total,
              COUNT(*) FILTER (WHERE acknowledged_at IS NOT NULL)::int AS ack_cnt,
              COUNT(*) FILTER (WHERE assignment_status = 'COMPLETED')::int AS comp_cnt,
              COUNT(*) FILTER (WHERE decline_reason_code IS NOT NULL)::int AS decl_cnt,
              MAX(assigned_at)::text AS latest_at
       FROM ambulance_assignments
       WHERE ambulance_id = ANY($1::uuid[])
       GROUP BY ambulance_id`,
      [ids]
    ),
    db.query<{
      ambulance_id: string;
      total: number;
      completed: number;
    }>(
      `SELECT sending_ambulance_id AS ambulance_id,
              COUNT(*)::int AS total,
              COUNT(*) FILTER (WHERE handover_status = 'HANDOVER_COMPLETED')::int AS completed
       FROM referral_handover_records
       WHERE sending_ambulance_id = ANY($1::uuid[])
       GROUP BY sending_ambulance_id`,
      [ids]
    ),
    db.query<{
      id: string;
      tenant_id: string;
      last_verified_at: string | null;
      updated_at: string | null;
    }>(
      `SELECT id, tenant_id, last_verified_at::text, updated_at::text
       FROM ambulances
       WHERE id = ANY($1::uuid[])`,
      [ids]
    ),
  ]);

  const eqMap = new Map(eqRes.rows.map((r) => [r.ambulance_id, r]));
  const mtMap = new Map(maintRes.rows.map((r) => [r.ambulance_id, r]));
  const asMap = new Map(asgRes.rows.map((r) => [r.ambulance_id, r]));
  const hoMap = new Map(hoRes.rows.map((r) => [r.ambulance_id, r]));
  const metaMap = new Map(ambMetaRes.rows.map((r) => [r.id, r]));

  for (const v of fleet) {
    const eq = eqMap.get(v.ambulanceId);
    const mt = mtMap.get(v.ambulanceId);
    const asg = asMap.get(v.ambulanceId);
    const ho = hoMap.get(v.ambulanceId);
    const meta = metaMap.get(v.ambulanceId);

    map.set(v.ambulanceId, {
      ambulanceId: v.ambulanceId,
      tenantId: meta?.tenant_id ?? '',
      vehicleCode: v.vehicleCode,
      category: v.category,
      categoryDisplayName: v.categoryDisplayName,
      operatorName: v.operatorName,
      zoneName: v.zoneName,
      operationalStatus: v.operationalStatus,
      trustnetStatus: v.trustnetStatus,
      checkinStatus: v.checkinStatus,
      isCheckinExpired: v.isCheckinExpired,
      hasBlockingMaintenance: v.hasBlockingMaintenance,
      isDemo: v.isDemo,
      lastVerifiedAt: meta?.last_verified_at ?? null,
      lastUpdatedAt: meta?.updated_at ?? null,
      equipTotal: eq?.total ?? 0,
      equipOperational: eq?.operational ?? 0,
      equipMandatoryTotal: eq?.mand_total ?? 0,
      equipMandatoryOk: eq?.mand_ok ?? 0,
      equipExpiredCount: eq?.expired_cnt ?? 0,
      maintTotal: mt?.total ?? 0,
      maintBlocking: mt?.blocking ?? 0,
      maintCompleted: mt?.completed ?? 0,
      maintLatestAt: mt?.latest_at ?? null,
      assignTotal: asg?.total ?? 0,
      assignAckCount: asg?.ack_cnt ?? 0,
      assignCompletedCount: asg?.comp_cnt ?? 0,
      assignDeclinedCount: asg?.decl_cnt ?? 0,
      assignLatestAt: asg?.latest_at ?? null,
      handoverTotal: ho?.total ?? 0,
      handoverCompleted: ho?.completed ?? 0,
      crewCount: v.crewCount,
      crewCheckinAt: v.nextCheckinDue ?? null,
    });
  }

  return map;
}

async function persistScoreSnapshots(
  db: DatabaseClient,
  scores: AmbulanceScoreDto[],
  metricsMap: Map<string, RawScoringMetrics>
): Promise<void> {
  // Non-blocking audit persistence; duplicates safely ignored by unique fingerprint index.
  for (const s of scores) {
    const tenantId = metricsMap.get(s.ambulanceId)?.tenantId;
    if (!tenantId) continue;
    await db.query(
      `INSERT INTO ambulance_score_snapshots (
         tenant_id, ambulance_id, vehicle_code, calculation_version,
         overall_score, performance_category, fleet_rank, fleet_total,
         data_completeness_pct, vehicle_score, crew_score,
         source_fingerprint, breakdown_json, strengths_json, weaknesses_json, is_demo
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb,$14::jsonb,$15::jsonb,$16)
       ON CONFLICT (ambulance_id, calculation_version, source_fingerprint) DO NOTHING`,
      [
        tenantId,
        s.ambulanceId,
        s.vehicleCode,
        s.calculationVersion,
        s.overallScore,
        s.performanceCategory,
        s.fleetRank,
        s.fleetTotal,
        s.dataCompletenessPct,
        s.vehicleScore,
        s.crewScore,
        s.sourceFingerprint,
        JSON.stringify(s.criteria),
        JSON.stringify(s.strengths),
        JSON.stringify(s.weaknesses),
        s.isDemo,
      ]
    );
  }
}

export async function listFleetScores(
  db: DatabaseClient,
  options?: { tenantId?: string | null; currentUserId?: string | null; persist?: boolean }
): Promise<AmbulanceScoreDto[]> {
  const fleet = await listRelayFleetVehicles(db, {
    tenantId: options?.tenantId ?? null,
    currentUserId: options?.currentUserId ?? null,
  });
  if (fleet.length === 0) return [];

  const metricsMap = await fetchRawMetricsMap(db, fleet);
  const now = new Date();
  const rawScores = fleet.map((v) => calculateAmbulanceScore(metricsMap.get(v.ambulanceId)!, now));

  // Deterministic ranking: score DESC, completeness DESC, vehicleCode ASC
  rawScores.sort((a, b) => {
    if (b.overallScore !== a.overallScore) return b.overallScore - a.overallScore;
    if (b.dataCompletenessPct !== a.dataCompletenessPct) {
      return b.dataCompletenessPct - a.dataCompletenessPct;
    }
    return a.vehicleCode.localeCompare(b.vehicleCode);
  });

  const ranked: AmbulanceScoreDto[] = rawScores.map((s, idx) => ({
    ...s,
    fleetRank: idx + 1,
    fleetTotal: rawScores.length,
  }));

  if (options?.persist !== false) {
    await persistScoreSnapshots(db, ranked, metricsMap).catch(() => {
      // Never break read availability if snapshot persistence encounters a transient error
    });
  }

  return ranked;
}

export async function getVehicleScoreWithHistory(
  db: DatabaseClient,
  vehicleCodeOrId: string,
  options?: { tenantId?: string | null; currentUserId?: string | null }
): Promise<{ score: AmbulanceScoreDto; history: AmbulanceScoreHistoryEntry[] }> {
  const scores = await listFleetScores(db, { ...options, persist: true });
  const target = scores.find(
    (s) =>
      s.vehicleCode.toUpperCase() === vehicleCodeOrId.toUpperCase() ||
      s.ambulanceId === vehicleCodeOrId
  );
  if (!target) {
    throw new AppError({
      statusCode: 404,
      code: 'AMBULANCE_NOT_FOUND',
      message: `Ambulance ${vehicleCodeOrId} not found in fleet score registry.`,
    });
  }

  const histRes = await db.query<{
    id: string;
    calculation_version: string;
    overall_score: string;
    performance_category: 'EXCELLENT' | 'GOOD' | 'AVERAGE' | 'NEEDS_REVIEW';
    fleet_rank: number;
    fleet_total: number;
    data_completeness_pct: string;
    vehicle_score: string;
    crew_score: string;
    computed_at: string;
  }>(
    `SELECT id, calculation_version, overall_score, performance_category,
            fleet_rank, fleet_total, data_completeness_pct,
            vehicle_score, crew_score, computed_at::text
     FROM ambulance_score_snapshots
     WHERE ambulance_id = $1
     ORDER BY computed_at DESC
     LIMIT 12`,
    [target.ambulanceId]
  );

  const history: AmbulanceScoreHistoryEntry[] = histRes.rows.map((r) => ({
    id: r.id,
    calculationVersion: r.calculation_version,
    overallScore: Number(r.overall_score),
    performanceCategory: r.performance_category,
    fleetRank: r.fleet_rank,
    fleetTotal: r.fleet_total,
    dataCompletenessPct: Number(r.data_completeness_pct),
    vehicleScore: Number(r.vehicle_score),
    crewScore: Number(r.crew_score),
    computedAt: r.computed_at,
  }));

  return { score: target, history };
}

/**
 * Mission-specific suitability scoring strictly AFTER mandatory eligibility gates.
 * High overall score NEVER overrides a failed mandatory requirement!
 */
export async function computeMissionSuitabilityScores(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  missionId: string
): Promise<{
  missionId: string;
  scoringVersion: string;
  eligibleCount: number;
  excludedCount: number;
  candidates: MissionSuitabilityCandidateDto[];
}> {
  const [fleetScores, evaluation] = await Promise.all([
    listFleetScores(db, {
      tenantId: principal.tenantId,
      currentUserId: principal.userId,
      persist: true,
    }),
    evaluateMissionRecommendations(db, principal, missionId, {
      changeReason: 'Mission-specific suitability & fleet ranking evaluation.',
    }),
  ]);

  const scoreByAmb = new Map(fleetScores.map((s) => [s.ambulanceId, s]));
  const rawList = evaluation.candidates ?? [];
  const candidates: MissionSuitabilityCandidateDto[] = rawList.map((c) => {
    const overall = scoreByAmb.get(c.ambulanceId);
    const failedChecks = (c.gates ?? [])
      .filter((chk) => !chk.passed)
      .map((chk) => chk.gateCode.replaceAll('_', ' '));

    // Strictly enforce safety rule: ineligible -> suitability score ALWAYS null & rank ALWAYS null!
    const isEligible = Boolean(c.isEligible);
    const missionScore = isEligible
      ? round2(c.compositeScore ?? overall?.overallScore ?? 0)
      : null;
    const etaLabel =
      c.etaMinSeconds != null && c.etaMaxSeconds != null
        ? `${Math.round(c.etaMinSeconds / 60)}–${Math.round(c.etaMaxSeconds / 60)} min${c.isSimulatedEta ? ' (simulated)' : ''}`
        : 'ETA unavailable';

    return {
      ambulanceId: c.ambulanceId,
      vehicleCode: c.vehicleCode,
      overallScore: overall?.overallScore ?? 0,
      overallRank: overall?.fleetRank ?? 0,
      missionSuitabilityScore: missionScore,
      missionRank: isEligible ? (c.rankPosition ?? null) : null,
      isEligible,
      failedMandatoryChecks: failedChecks,
      etaLabel,
      etaSeconds: c.etaSeconds ?? null,
      reserveBreached: Boolean(c.reserveBreached),
      capabilityStatus: c.capabilityMatchStatus ?? 'UNKNOWN',
      explanation: isEligible
        ? c.recommendationExplanation ?? 'Passed all 8 mandatory safety gates.'
        : `INELIGIBLE — failed mandatory gate(s): ${failedChecks.join(', ') || 'See eligibility engine'}. High overall score cannot override safety checks.`,
    };
  });

  candidates.sort((a, b) => {
    if (a.isEligible !== b.isEligible) return a.isEligible ? -1 : 1;
    if (a.isEligible && b.isEligible) {
      return (b.missionSuitabilityScore ?? 0) - (a.missionSuitabilityScore ?? 0);
    }
    return b.overallScore - a.overallScore;
  });

  return {
    missionId,
    scoringVersion: SCORING_VERSION,
    eligibleCount: evaluation.eligibleCount,
    excludedCount: evaluation.excludedCount,
    candidates,
  };
}
