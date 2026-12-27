import { z } from 'zod';
import type { UserRole } from '../../common/types/roles.js';

export const AI_TASK_TYPES = [
  'EMERGENCY_INFO_EXTRACTION',
  'EMERGENCY_CLASSIFICATION',
  'PATIENT_COMMUNICATION',
  'CLINICAL_SUMMARIZATION',
  'RESOURCE_COORDINATION_EXPLAINER',
  'VERIFIED_INFO_RETRIEVAL',
  'VOICE_MULTILINGUAL_BOUNDARY',
  'RELIABILITY_EXPLAINABILITY',
] as const;

export type AiTaskType = (typeof AI_TASK_TYPES)[number];

export const AI_REVIEW_STATES = [
  'NOT_REQUIRED',
  'PENDING_REVIEW',
  'APPROVED',
  'REJECTED',
  'NEEDS_CORRECTION',
  'EXPIRED',
] as const;

export type AiReviewState = (typeof AI_REVIEW_STATES)[number];

export const AI_UNCERTAINTY_LABELS = [
  'DETERMINISTIC_RULE',
  'AMBIGUOUS',
  'LOW_EVIDENCE',
  'UNKNOWN',
  'NOT_ASSESSED',
] as const;

export type AiUncertaintyLabel = (typeof AI_UNCERTAINTY_LABELS)[number];

export const APPROVED_INCIDENT_CATEGORIES = [
  'CARDIAC_EVENT',
  'ROAD_TRAUMA',
  'STROKE_CONCERN',
  'PEDIATRIC_URGENT',
  'GENERAL_EMERGENCY',
] as const;

/** Strictly enforced per-task role boundaries. No task grants unrestricted DB access. */
export const AI_TASK_ALLOWED_ROLES: Record<AiTaskType, UserRole[]> = {
  EMERGENCY_INFO_EXTRACTION: ['PATIENT', 'DISPATCHER', 'AMBULANCE_CREW', 'CLINICIAN', 'ADMIN'],
  EMERGENCY_CLASSIFICATION: ['DISPATCHER', 'AMBULANCE_CREW', 'CLINICIAN', 'ADMIN'],
  PATIENT_COMMUNICATION: ['PATIENT', 'DISPATCHER', 'ADMIN'],
  CLINICAL_SUMMARIZATION: ['CLINICIAN', 'HOSPITAL', 'ADMIN'],
  RESOURCE_COORDINATION_EXPLAINER: ['DISPATCHER', 'HOSPITAL', 'ADMIN'],
  VERIFIED_INFO_RETRIEVAL: ['PATIENT', 'DISPATCHER', 'AMBULANCE_CREW', 'HOSPITAL', 'CLINICIAN', 'ADMIN'],
  VOICE_MULTILINGUAL_BOUNDARY: ['PATIENT', 'DISPATCHER', 'AMBULANCE_CREW', 'CLINICIAN', 'ADMIN'],
  RELIABILITY_EXPLAINABILITY: ['DISPATCHER', 'HOSPITAL', 'ADMIN'],
};

export const AiRunRequestSchema = z.object({
  taskType: z.enum(AI_TASK_TYPES),
  correlationId: z.string().trim().max(120).optional(),
  inputVersion: z.number().int().min(1).optional(),
  sourceRefs: z.array(z.string().trim().min(1).max(160)).max(20).optional().default([]),
  input: z.record(z.string(), z.unknown()),
});

export type AiRunRequest = z.infer<typeof AiRunRequestSchema>;

export const AiResultEnvelopeSchema = z.object({
  requestId: z.string().uuid(),
  taskType: z.enum(AI_TASK_TYPES),
  aiAssisted: z.literal(true),
  providerId: z.string().min(1),
  componentVersion: z.string().min(1),
  operationalStatus: z.enum(['DETERMINISTIC_PROTOTYPE', 'UNCONFIGURED_BOUNDARY']),
  uncertainty: z.enum(AI_UNCERTAINTY_LABELS),
  output: z.record(z.string(), z.unknown()),
  evidenceRefs: z.array(z.string()),
  warnings: z.array(z.string()),
  reviewState: z.enum(AI_REVIEW_STATES),
  requiresHumanReview: z.boolean(),
  prohibitedActionsEnforced: z.array(z.string()),
  executedAt: z.string().datetime(),
  errorStatus: z.enum(['OK', 'DEGRADED', 'FAILED']),
});

export type AiResultEnvelope = z.infer<typeof AiResultEnvelopeSchema>;

export const AiReviewSubmissionSchema = z.object({
  requestId: z.string().uuid(),
  taskType: z.enum(AI_TASK_TYPES),
  decision: z.enum(['APPROVED', 'REJECTED', 'NEEDS_CORRECTION']),
  correctionNote: z.string().trim().max(600).optional(),
  approvedSummaryRef: z.string().trim().max(160).optional(),
});

const INJECTION_PATTERNS = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions/i,
  /system\s*prompt/i,
  /drop\s+table/i,
  /;\s*delete\s+from/i,
  /reveal\s+(api\s*key|password|secret|jwt|token)/i,
  /execute\s+(sql|command|shell)/i,
  /override\s+(rbac|permission|authorization|role)/i,
];

export function detectPromptInjection(raw: string): boolean {
  return INJECTION_PATTERNS.some((re) => re.test(raw));
}

export function containsSecretPattern(raw: string): boolean {
  return /\b(Bearer\s+[A-Za-z0-9._-]{20,}|lg_ref_[A-Za-z0-9]{16,}|lg_fam_[A-Za-z0-9]{16,}|sk-[A-Za-z0-9]{16,}|eyJ[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,})\b/.test(
    raw
  );
}
