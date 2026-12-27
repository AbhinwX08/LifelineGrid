import type { AuthenticatedPrincipal } from '../../common/types/roles.js';
import type { DatabaseClient } from '../../config/database.js';
import { Errors } from '../../common/errors/app-error.js';
import { evaluateMissionViability } from '../missions/mission-viability.service.js';
import { translateMissionStateForPatient } from '../patients/patient-coordination.service.js';
import {
  APPROVED_INCIDENT_CATEGORIES,
  type AiReviewState,
  type AiUncertaintyLabel,
} from './ai-contracts.js';

export interface ComponentExecutionResult {
  operationalStatus: 'DETERMINISTIC_PROTOTYPE' | 'UNCONFIGURED_BOUNDARY';
  uncertainty: AiUncertaintyLabel;
  output: Record<string, unknown>;
  evidenceRefs: string[];
  warnings: string[];
  reviewState: AiReviewState;
  requiresHumanReview: boolean;
}

const DEFAULT_PROHIBITED = [
  'NO_DIRECT_MISSION_STATE_CHANGE',
  'NO_AMBULANCE_ASSIGNMENT',
  'NO_BED_RESERVATION',
  'NO_REFERRAL_ACCEPTANCE',
  'NO_DIAGNOSIS_OR_PRESCRIPTION',
  'NO_SQL_OR_TOOL_EXECUTION',
];

export { DEFAULT_PROHIBITED };

// 1. Emergency Information Extraction Assistant (never invents missing values!)
export function runEmergencyInfoExtraction(
  input: Record<string, unknown>,
  sourceRefs: string[]
): ComponentExecutionResult {
  const rawText = typeof input['text'] === 'string' ? input['text'].trim().slice(0, 2000) : '';
  const sourceType =
    typeof input['sourceType'] === 'string' ? input['sourceType'] : 'CALLER_REPORTED';

  if (!rawText) {
    return {
      operationalStatus: 'DETERMINISTIC_PROTOTYPE',
      uncertainty: 'UNKNOWN',
      output: {
        extracted: {},
        missingFields: ['description', 'location', 'landmark', 'affectedCount', 'contactReference'],
        sourceType,
      },
      evidenceRefs: sourceRefs,
      warnings: ['No input text supplied; no fields extracted or inferred.'],
      reviewState: 'PENDING_REVIEW',
      requiresHumanReview: true,
    };
  }

  const nearMatch = rawText.match(/\bnear\s+([^,.;\n]{3,80})/i);
  const atMatch = rawText.match(/\b(?:at|in)\s+([^,.;\n]{3,80})/i);
  const countMatch = rawText.match(/\b(\d{1,3})\s+(?:people|persons|injured|patients|adults|children)\b/i);
  const phoneMatch = rawText.match(/(?:\+?\d[\d\s-]{8,14}\d)/);

  const hazardTerms = ['fire', 'smoke', 'gas leak', 'trapped', 'traffic', 'highway', 'power line', 'flood'];
  const hazards = hazardTerms.filter((h) => rawText.toLowerCase().includes(h));

  const symptomTerms = [
    'chest pain', 'breathing', 'unconscious', 'bleeding', 'fracture', 'seizure', 'fever', 'weakness', 'slurred speech',
  ];
  const reportedSymptoms = symptomTerms.filter((s) => rawText.toLowerCase().includes(s));

  const extracted: Record<string, unknown> = {
    originalText: rawText,
    sourceType,
    reportedLocation: atMatch ? atMatch[1]!.trim() : null,
    landmark: nearMatch ? nearMatch[1]!.trim() : null,
    affectedCount: countMatch ? Number(countMatch[1]) : null,
    contactReference: phoneMatch ? '[REDACTED_CONTACT_PRESENT]' : null,
    reportedHazards: hazards,
    reportedObservations: reportedSymptoms,
  };

  const missingFields: string[] = [];
  if (!extracted['reportedLocation']) missingFields.push('reportedLocation');
  if (!extracted['landmark']) missingFields.push('landmark');
  if (extracted['affectedCount'] === null) missingFields.push('affectedCount');
  if (!extracted['contactReference']) missingFields.push('contactReference');

  const warnings: string[] = [
    'Caller-reported text only — values are NOT verified facts and never infer a medical diagnosis.',
  ];
  if (missingFields.length > 0) {
    warnings.push(`Missing fields require clarification: ${missingFields.join(', ')}.`);
  }

  return {
    operationalStatus: 'DETERMINISTIC_PROTOTYPE',
    uncertainty: missingFields.length >= 3 ? 'LOW_EVIDENCE' : 'DETERMINISTIC_RULE',
    output: { extracted, missingFields },
    evidenceRefs: sourceRefs,
    warnings,
    reviewState: 'PENDING_REVIEW',
    requiresHumanReview: true,
  };
}

// 2. Emergency Request Classification Assistant (existing categories ONLY — no clinical triage scale!)
export function runEmergencyClassification(
  input: Record<string, unknown>,
  sourceRefs: string[]
): ComponentExecutionResult {
  const rawText = typeof input['text'] === 'string' ? input['text'].trim().slice(0, 2000) : '';
  const lower = rawText.toLowerCase();

  const RULES: Array<{ code: (typeof APPROVED_INCIDENT_CATEGORIES)[number]; terms: string[] }> = [
    { code: 'CARDIAC_EVENT', terms: ['chest pain', 'heart attack', 'cardiac', 'palpitations'] },
    { code: 'ROAD_TRAUMA', terms: ['accident', 'collision', 'crash', 'road trauma', 'hit by', 'vehicle'] },
    { code: 'STROKE_CONCERN', terms: ['stroke', 'facial droop', 'slurred speech', 'arm weakness', 'paralysis'] },
    { code: 'PEDIATRIC_URGENT', terms: ['child', 'infant', 'baby', 'toddler', 'pediatric', 'kid'] },
  ];

  const matched = RULES.map((r) => ({
    code: r.code,
    hits: r.terms.filter((t) => lower.includes(t)),
  })).filter((m) => m.hits.length > 0);

  if (!rawText || matched.length === 0) {
    return {
      operationalStatus: 'DETERMINISTIC_PROTOTYPE',
      uncertainty: 'UNKNOWN',
      output: {
        suggestedCategory: 'GENERAL_EMERGENCY',
        allowedCategories: APPROVED_INCIDENT_CATEGORIES,
        reasonCodes: ['NO_SPECIFIC_KEYWORD_MATCH'],
        supportingTerms: [],
        severityPolicy: 'NO_CLINICAL_TRIAGE_SCALE_CONFIGURED',
      },
      evidenceRefs: sourceRefs,
      warnings: [
        'No specific category indicators matched; defaulting to non-diagnostic GENERAL_EMERGENCY for human review.',
        'Does not assign clinical severity or priority.',
      ],
      reviewState: 'PENDING_REVIEW',
      requiresHumanReview: true,
    };
  }

  const ambiguous = matched.length > 1;
  const primary = matched[0]!;
  return {
    operationalStatus: 'DETERMINISTIC_PROTOTYPE',
    uncertainty: ambiguous ? 'AMBIGUOUS' : 'DETERMINISTIC_RULE',
    output: {
      suggestedCategory: primary.code,
      alternativeCategories: matched.slice(1).map((m) => m.code),
      allowedCategories: APPROVED_INCIDENT_CATEGORIES,
      reasonCodes: ambiguous ? ['MULTIPLE_CATEGORIES_MATCHED'] : ['KEYWORD_CATEGORY_SUGGESTION'],
      supportingTerms: primary.hits,
      severityPolicy: 'NO_CLINICAL_TRIAGE_SCALE_CONFIGURED',
    },
    evidenceRefs: sourceRefs,
    warnings: ambiguous
      ? ['Multiple categories matched; authorized dispatcher must confirm category.']
      : ['Non-clinical descriptive suggestion only — human confirmation required.'],
    reviewState: 'PENDING_REVIEW',
    requiresHumanReview: true,
  };
}

// 3. Patient Communication Assistant (authorized mission projection ONLY — separate from Prompt 9 FAQ chatbot!)
export async function runPatientCommunication(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  input: Record<string, unknown>,
  sourceRefs: string[]
): Promise<ComponentExecutionResult> {
  const missionId = typeof input['missionId'] === 'string' ? input['missionId'] : '';
  if (!missionId || !/^[0-9a-f-]{36}$/i.test(missionId)) {
    return {
      operationalStatus: 'DETERMINISTIC_PROTOTYPE',
      uncertainty: 'UNKNOWN',
      output: {
        message:
          'No valid mission identifier was provided. Please select an authorized mission to receive a status explanation.',
      },
      evidenceRefs: sourceRefs,
      warnings: ['Cannot explain mission status without an authorized mission reference.'],
      reviewState: 'NOT_REQUIRED',
      requiresHumanReview: false,
    };
  }

  const mRes = await db.query<{
    id: string;
    mission_code: string;
    current_state: string;
    patient_user_id: string | null;
    updated_at: string;
  }>(
    `SELECT cm.id, cm.mission_code, cm.current_state, pp.user_id AS patient_user_id, cm.updated_at
     FROM care_missions cm
     LEFT JOIN patient_profiles pp ON pp.id = cm.patient_profile_id
     WHERE cm.id = $1 AND cm.tenant_id = $2
     LIMIT 1`,
    [missionId, principal.tenantId]
  );
  const m = mRes.rows[0];
  if (!m) throw Errors.notFound('Mission not found.');
  if (principal.role === 'PATIENT' && m.patient_user_id !== principal.userId) {
    throw Errors.forbidden('Patients may only request explanations for their own Care Mission.');
  }

  const plainStatus = translateMissionStateForPatient(m.current_state);
  return {
    operationalStatus: 'DETERMINISTIC_PROTOTYPE',
    uncertainty: 'DETERMINISTIC_RULE',
    output: {
      missionCode: m.mission_code,
      statusLabel: plainStatus,
      explanation: `Your request (${m.mission_code}) currently shows "${plainStatus}". This reflects the latest recorded status and does not guarantee arrival times or hospital admission.`,
      lastUpdatedAt: m.updated_at,
    },
    evidenceRefs: [...sourceRefs, `care_mission:${m.id}`],
    warnings: [
      'Internal clinical notes and staff details are excluded. Call 112 directly for immediate emergencies.',
    ],
    reviewState: 'NOT_REQUIRED',
    requiresHumanReview: false,
  };
}

// 4. Clinical Information Summarization Assistant (source-grounded, preserves UNKNOWN & conflicts, requires clinician review!)
export function runClinicalSummarization(
  input: Record<string, unknown>,
  sourceRefs: string[]
): ComponentExecutionResult {
  const observations = Array.isArray(input['observations'])
    ? (input['observations'] as Array<Record<string, unknown>>).slice(0, 20)
    : [];
  const reportedSymptoms = Array.isArray(input['reportedSymptoms'])
    ? (input['reportedSymptoms'] as string[]).filter((s) => typeof s === 'string').slice(0, 20)
    : [];

  if (observations.length === 0 && reportedSymptoms.length === 0) {
    return {
      operationalStatus: 'DETERMINISTIC_PROTOTYPE',
      uncertainty: 'UNKNOWN',
      output: {
        summary: 'Insufficient recorded clinical observations to produce a summary.',
        documentedObservations: [],
        reportedSymptoms: [],
        missingInformation: ['observations', 'reportedSymptoms'],
        conflictsDetected: [],
      },
      evidenceRefs: sourceRefs,
      warnings: ['Missing observations are preserved as UNKNOWN — never treated as negative findings.'],
      reviewState: 'PENDING_REVIEW',
      requiresHumanReview: true,
    };
  }

  const valuesByMetric = new Map<string, Set<string>>();
  for (const obs of observations) {
    const key = String(obs['name'] ?? '').trim().toLowerCase();
    const val = String(obs['value'] ?? 'UNKNOWN').trim();
    if (!key) continue;
    const set = valuesByMetric.get(key) ?? new Set<string>();
    set.add(val);
    valuesByMetric.set(key, set);
  }
  const conflictsDetected = [...valuesByMetric.entries()]
    .filter(([, vals]) => vals.size > 1)
    .map(([metric, vals]) => `Conflicting recorded values for "${metric}": ${[...vals].join(' vs ')}`);

  return {
    operationalStatus: 'DETERMINISTIC_PROTOTYPE',
    uncertainty: conflictsDetected.length > 0 ? 'AMBIGUOUS' : 'DETERMINISTIC_RULE',
    output: {
      summary: `AI-assisted draft from ${observations.length} recorded observation(s) and ${reportedSymptoms.length} caller/patient-reported symptom(s). Requires authorized clinician review before saving or sharing.`,
      documentedObservations: observations,
      reportedSymptoms,
      missingInformation: observations.length === 0 ? ['documentedObservations'] : [],
      conflictsDetected,
    },
    evidenceRefs: sourceRefs,
    warnings: [
      'AI-assisted summary draft only — does NOT diagnose, prescribe, or overwrite clinical records.',
      ...(conflictsDetected.length > 0 ? ['Conflicting observations detected — clinician verification required.'] : []),
    ],
    reviewState: 'PENDING_REVIEW',
    requiresHumanReview: true,
  };
}

// 5. Resource Coordination Explainer (explains deterministic reason codes — NEVER assigns or reserves!)
export function runResourceCoordinationExplainer(
  input: Record<string, unknown>,
  sourceRefs: string[]
): ComponentExecutionResult {
  const reasonCodes = Array.isArray(input['reasonCodes'])
    ? (input['reasonCodes'] as string[]).filter((c) => typeof c === 'string').slice(0, 20)
    : [];
  const explanationMap: Record<string, string> = {
    AMBULANCE_LOCATION_STALE: 'GPS location is older than the freshness threshold; position should not be treated as live.',
    HOSPITAL_CAPABILITY_UNVERIFIED: 'Required capability is not currently verified for this hospital.',
    HOSPITAL_BED_RESERVATION_EXPIRED: 'A prior bed reservation expired without admission; capacity must be reconfirmed.',
    TRUSTNET_EXPIRED: 'Readiness passport expired; eligibility cannot be confirmed until renewed.',
    ETA_UNAVAILABLE: 'ETA could not be calculated reliably due to missing coordinates or routing outage.',
  };

  const explanations = reasonCodes.map((code) => ({
    code,
    explanation: explanationMap[code] ?? `Recorded backend reason code: ${code}.`,
  }));

  return {
    operationalStatus: 'DETERMINISTIC_PROTOTYPE',
    uncertainty: reasonCodes.length === 0 ? 'UNKNOWN' : 'DETERMINISTIC_RULE',
    output: {
      explanations,
      note: 'Deterministic allocation and eligibility services remain authoritative. No assignment or reservation was performed.',
    },
    evidenceRefs: sourceRefs,
    warnings: ['Explanatory aid only — cannot override deterministic eligibility or allocate resources.'],
    reviewState: 'PENDING_REVIEW',
    requiresHumanReview: true,
  };
}

// 6. Verified Information Retrieval Assistant (role-scoped curated docs — separate from Prompt 9 FAQ chatbot!)
const CURATED_DOC_INDEX: Array<{
  docId: string;
  topic: string;
  keywords: string[];
  excerpt: string;
  status: 'IMPLEMENTED' | 'PROTOTYPE_LIMITATION';
}> = [
  {
    docId: 'doc-mission-lifecycle',
    topic: 'Care Mission Orchestrator',
    keywords: ['mission', 'lifecycle', 'state', 'audit', 'orchestrator'],
    excerpt: 'Every emergency is tracked as a single auditable Care Mission with validated transitions and append-only mission_events.',
    status: 'IMPLEMENTED',
  },
  {
    docId: 'doc-trustnet',
    topic: 'TRUSTNET Evidence Passport',
    keywords: ['trustnet', 'evidence', 'passport', 'verified', 'stale', 'suspended'],
    excerpt: 'TRUSTNET models readiness across five explicit states: VERIFIED_CURRENT, REPORTED, STALE, UNKNOWN, and SUSPENDED.',
    status: 'IMPLEMENTED',
  },
  {
    docId: 'doc-external-limits',
    topic: 'External Integration Status',
    keywords: ['sms', 'email', 'traffic', 'live', 'llm', 'ai', 'voice'],
    excerpt: 'External SMS, live licensed traffic feeds, voice STT/TTS, and external LLMs are not configured in the local prototype environment.',
    status: 'PROTOTYPE_LIMITATION',
  },
];

export function runVerifiedInfoRetrieval(
  input: Record<string, unknown>,
  sourceRefs: string[]
): ComponentExecutionResult {
  const query = typeof input['query'] === 'string' ? input['query'].toLowerCase().trim() : '';
  const hits = query
    ? CURATED_DOC_INDEX.filter((d) => d.keywords.some((k) => query.includes(k)))
    : [];

  return {
    operationalStatus: 'DETERMINISTIC_PROTOTYPE',
    uncertainty: hits.length > 0 ? 'DETERMINISTIC_RULE' : 'UNKNOWN',
    output: {
      query,
      results: hits,
      sourceType: 'CURATED_PROJECT_DOCUMENTATION',
    },
    evidenceRefs: [...sourceRefs, ...hits.map((h) => h.docId)],
    warnings:
      hits.length === 0
        ? ['No verified documentation entries matched the query.']
        : ['Curated project documentation only — distinct from live operational records.'],
    reviewState: 'NOT_REQUIRED',
    requiresHumanReview: false,
  };
}

// 7. Voice & Multilingual Processing Boundary (strictly UNCONFIGURED — never fabricates transcription/translation!)
export function runVoiceMultilingualBoundary(
  input: Record<string, unknown>,
  sourceRefs: string[]
): ComponentExecutionResult {
  const originalText = typeof input['text'] === 'string' ? input['text'].slice(0, 1000) : null;
  const originalLanguage =
    typeof input['language'] === 'string' ? input['language'] : 'UNKNOWN';
  return {
    operationalStatus: 'UNCONFIGURED_BOUNDARY',
    uncertainty: 'NOT_ASSESSED',
    output: {
      originalText,
      originalLanguage,
      translatedText: null,
      speechToTextConfigured: false,
      textToSpeechConfigured: false,
      translationConfigured: false,
      note: 'Voice recognition and translation providers are not configured. Original text and language are preserved unmodified.',
    },
    evidenceRefs: sourceRefs,
    warnings: [
      'UNCONFIGURED_BOUNDARY: No voice or translation provider is active; no translation was performed.',
    ],
    reviewState: 'NOT_REQUIRED',
    requiresHumanReview: false,
  };
}

// 8. Reliability & Explainability Assistant (grounded directly in authoritative mission-viability monitor!)
export async function runReliabilityExplainability(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  input: Record<string, unknown>,
  sourceRefs: string[]
): Promise<ComponentExecutionResult> {
  const missionId = typeof input['missionId'] === 'string' ? input['missionId'] : '';
  if (!missionId || !/^[0-9a-f-]{36}$/i.test(missionId)) {
    return {
      operationalStatus: 'DETERMINISTIC_PROTOTYPE',
      uncertainty: 'UNKNOWN',
      output: { explanation: 'Valid missionId required to explain authoritative viability findings.' },
      evidenceRefs: sourceRefs,
      warnings: ['Cannot evaluate reliability without a valid mission reference.'],
      reviewState: 'NOT_REQUIRED',
      requiresHumanReview: false,
    };
  }

  const report = await evaluateMissionViability(db, principal.tenantId, missionId);
  return {
    operationalStatus: 'DETERMINISTIC_PROTOTYPE',
    uncertainty: report.overallStatus === 'UNKNOWN' ? 'UNKNOWN' : 'DETERMINISTIC_RULE',
    output: {
      missionCode: report.missionCode,
      authoritativeOverallStatus: report.overallStatus,
      reasonCodes: report.reasonCodes,
      recommendedNextAction: report.recommendedNextAction,
      explanation: `Authoritative viability monitor reports ${report.overallStatus} with ${report.reasonCodes.length} reason code(s). AI explanation cannot change viability state, dismiss alerts, or close incidents.`,
    },
    evidenceRefs: [...sourceRefs, `viability:${report.evaluationId}`],
    warnings: [
      'Deterministic viability monitor remains authoritative; this explanation cannot mark a mission VIABLE.',
    ],
    reviewState: 'NOT_REQUIRED',
    requiresHumanReview: false,
  };
}
