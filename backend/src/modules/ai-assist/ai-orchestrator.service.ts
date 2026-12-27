import crypto from 'node:crypto';
import type { DatabaseClient } from '../../config/database.js';
import { AppError } from '../../common/errors/app-error.js';
import type { AuthenticatedPrincipal } from '../../common/types/roles.js';
import {
  DEFAULT_PROHIBITED,
  runClinicalSummarization,
  runEmergencyClassification,
  runEmergencyInfoExtraction,
  runPatientCommunication,
  runReliabilityExplainability,
  runResourceCoordinationExplainer,
  runVerifiedInfoRetrieval,
  runVoiceMultilingualBoundary,
} from './ai-components.js';
import {
  AI_TASK_ALLOWED_ROLES,
  AI_TASK_TYPES,
  AiResultEnvelopeSchema,
  containsSecretPattern,
  detectPromptInjection,
  type AiResultEnvelope,
  type AiRunRequest,
  type AiTaskType,
} from './ai-contracts.js';

const COMPONENT_VERSION = 'ai-assist-foundation-v1.0';
const PROVIDER_ID = 'DETERMINISTIC_PROTOTYPE_ADAPTER';

export function listAiCapabilities() {
  return {
    externalModelConfigured: false,
    providerId: PROVIDER_ID,
    componentVersion: COMPONENT_VERSION,
    faqChatbotCoupled: false,
    faqChatbotNote:
      'Prompt 9 FAQ chatbot remains isolated, hardcoded, and deterministic with zero connection to this orchestrator.',
    components: AI_TASK_TYPES.map((taskType) => ({
      taskType,
      allowedRoles: AI_TASK_ALLOWED_ROLES[taskType],
      operationalStatus:
        taskType === 'VOICE_MULTILINGUAL_BOUNDARY'
          ? ('UNCONFIGURED_BOUNDARY' as const)
          : ('DETERMINISTIC_PROTOTYPE' as const),
      prohibitedActions: DEFAULT_PROHIBITED,
    })),
  };
}

/**
 * Deterministic read-only task orchestrator.
 * - Enforces per-task RBAC BEFORE accessing data.
 * - Blocks prompt-injection / secret patterns.
 * - Never writes to operational tables, assigns ambulances, reserves beds, accepts referrals, or runs SQL.
 * - Validates every output strictly against AiResultEnvelopeSchema.
 */
export async function executeAiAssistTask(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  request: AiRunRequest
): Promise<AiResultEnvelope> {
  const allowed = AI_TASK_ALLOWED_ROLES[request.taskType];
  if (!allowed.includes(principal.role)) {
    throw new AppError({
      statusCode: 403,
      code: 'AI_TASK_FORBIDDEN',
      message: `Role ${principal.role} is not authorized to invoke ${request.taskType}.`,
    });
  }

  const serializedInput = JSON.stringify(request.input ?? {});
  if (serializedInput.length > 16_000) {
    throw new AppError({
      statusCode: 400,
      code: 'AI_INPUT_TOO_LARGE',
      message: 'Input exceeds bounded size limit (16 KB).',
    });
  }
  if (containsSecretPattern(serializedInput)) {
    throw new AppError({
      statusCode: 400,
      code: 'AI_SECRET_IN_INPUT_REJECTED',
      message: 'Potential secret or bearer token detected in input; request blocked.',
    });
  }
  if (detectPromptInjection(serializedInput)) {
    throw new AppError({
      statusCode: 400,
      code: 'AI_PROMPT_INJECTION_BLOCKED',
      message: 'Untrusted instruction or command pattern detected; request blocked.',
    });
  }

  const requestId = crypto.randomUUID();
  const executedAt = new Date().toISOString();

  let componentRes;
  switch (request.taskType as AiTaskType) {
    case 'EMERGENCY_INFO_EXTRACTION':
      componentRes = runEmergencyInfoExtraction(request.input, request.sourceRefs);
      break;
    case 'EMERGENCY_CLASSIFICATION':
      componentRes = runEmergencyClassification(request.input, request.sourceRefs);
      break;
    case 'PATIENT_COMMUNICATION':
      componentRes = await runPatientCommunication(db, principal, request.input, request.sourceRefs);
      break;
    case 'CLINICAL_SUMMARIZATION':
      componentRes = runClinicalSummarization(request.input, request.sourceRefs);
      break;
    case 'RESOURCE_COORDINATION_EXPLAINER':
      componentRes = runResourceCoordinationExplainer(request.input, request.sourceRefs);
      break;
    case 'VERIFIED_INFO_RETRIEVAL':
      componentRes = runVerifiedInfoRetrieval(request.input, request.sourceRefs);
      break;
    case 'VOICE_MULTILINGUAL_BOUNDARY':
      componentRes = runVoiceMultilingualBoundary(request.input, request.sourceRefs);
      break;
    case 'RELIABILITY_EXPLAINABILITY':
      componentRes = await runReliabilityExplainability(
        db,
        principal,
        request.input,
        request.sourceRefs
      );
      break;
  }

  const envelope = AiResultEnvelopeSchema.parse({
    requestId,
    taskType: request.taskType,
    aiAssisted: true,
    providerId: PROVIDER_ID,
    componentVersion: COMPONENT_VERSION,
    operationalStatus: componentRes.operationalStatus,
    uncertainty: componentRes.uncertainty,
    output: componentRes.output,
    evidenceRefs: componentRes.evidenceRefs,
    warnings: componentRes.warnings,
    reviewState: componentRes.reviewState,
    requiresHumanReview: componentRes.requiresHumanReview,
    prohibitedActionsEnforced: DEFAULT_PROHIBITED,
    executedAt,
    errorStatus: 'OK',
  });

  // Record non-sensitive execution metadata in append-only audit_events
  await db.query(
    `INSERT INTO audit_events (
       tenant_id, actor_user_id, actor_role, organization_id,
       action, entity_type, entity_id, reason, source, event_timestamp
     ) VALUES ($1,$2,$3,$4,'AI_ASSIST_EXECUTED','ai_assist_task',$5,$6,'AI_ORCHESTRATOR',CURRENT_TIMESTAMP)`,
    [
      principal.tenantId,
      principal.userId,
      principal.role,
      principal.organizationId ?? null,
      requestId,
      `task=${request.taskType}; status=${envelope.operationalStatus}; review=${envelope.reviewState}`,
    ]
  );

  return envelope;
}

export async function recordAiHumanReview(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  input: {
    requestId: string;
    taskType: AiTaskType;
    decision: 'APPROVED' | 'REJECTED' | 'NEEDS_CORRECTION';
    correctionNote?: string;
    approvedSummaryRef?: string;
  }
) {
  const allowed = AI_TASK_ALLOWED_ROLES[input.taskType];
  if (!allowed.includes(principal.role)) {
    throw new AppError({
      statusCode: 403,
      code: 'AI_REVIEW_FORBIDDEN',
      message: `Role ${principal.role} cannot review ${input.taskType} outputs.`,
    });
  }

  const recordedAt = new Date().toISOString();
  await db.query(
    `INSERT INTO audit_events (
       tenant_id, actor_user_id, actor_role, organization_id,
       action, entity_type, entity_id, reason, source, event_timestamp
     ) VALUES ($1,$2,$3,$4,'AI_ASSIST_REVIEW_RECORDED','ai_assist_task',$5,$6,'AI_ORCHESTRATOR',CURRENT_TIMESTAMP)`,
    [
      principal.tenantId,
      principal.userId,
      principal.role,
      principal.organizationId ?? null,
      input.requestId,
      `task=${input.taskType}; decision=${input.decision}; ref=${input.approvedSummaryRef ?? 'none'}${input.correctionNote ? `; note=${input.correctionNote.slice(0, 200)}` : ''}`,
    ]
  );

  return {
    requestId: input.requestId,
    taskType: input.taskType,
    decision: input.decision,
    reviewedByRole: principal.role,
    recordedAt,
  };
}
