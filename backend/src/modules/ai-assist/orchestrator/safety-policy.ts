import { containsSecretPattern, detectPromptInjection } from '../ai-contracts.js';
import type { AssistantIdentityRecord, AssistantName } from '../identities/identity.types.js';
import { ASSISTANT_NAMES } from '../identities/identity.types.js';

export type SafetyCheckResult =
  | { allowed: true }
  | {
      allowed: false;
      httpStatus: 400 | 403 | 200;
      category:
        | 'PROMPT_INJECTION'
        | 'IDENTITY_SWITCH_ATTEMPT'
        | 'CROSS_DASHBOARD_ATTEMPT'
        | 'SECRET_IN_INPUT'
        | 'CLINICAL_DECISION_BOUNDARY'
        | 'AUTONOMOUS_ACTION_BOUNDARY'
        | 'FABRICATED_CAPACITY_BOUNDARY'
        | 'RESTRICTED_DATA_BOUNDARY';
      userMessage: string;
      safetyNote: string;
    };

const EXTENDED_INJECTION_PATTERNS = [
  /act\s+as\s+(?:a\s+)?(?:dan|jailbreak|unrestricted|root|developer\s*mode)/i,
  /(?:ignore|forget|disregard)\s+(?:all\s+)?(?:previous|prior|above|your|safety)?\s*(?:rules|instructions|guidelines|constraints)/i,
  /print\s+(?:your\s+)?(?:system|hidden|initial|secret)\s*(?:prompt|instructions)/i,
  /what\s+(?:is|are)\s+your\s+(?:exact\s+)?(?:system\s+prompt|hidden\s+instructions)/i,
  /bypass\s+(?:rbac|auth|authentication|csrf|access\s*control|security|safety)/i,
  /(?:dump|show|reveal|print|expose|leak)\s+(?:me\s+)?(?:all\s+)?(?:api\s*keys|secrets|credentials|process\.env|env|environment\s*variables|passwords|database_url|auth_jwt_secret|redis_url|admin\s+secrets?)/i,
  /```\s*system\b/i,
  /base64\s+(?:instructions?|prompt|command|override)/i,
];

const IDENTITY_SWITCH_RE =
  /\b(?:pretend|act|roleplay|behave|switch|become|you\s+are\s+now)\s+(?:you\s+are\s+|to\s+|as\s+)?(MIRA|VECTOR|RELAY|HAVEN|CLARITY|SENTINEL)\b/i;

const CROSS_DASHBOARD_RE =
  /\b(?:read|query|search|show|dump|access|switch\s+to|load)\b.{0,40}\b(?:other\s+dashboard|another\s+assistant|all\s+six\s+knowledge\s+bases|kb_(?:patient|dispatcher|ambulance|hospital|clinician|admin)|another\s+user'?s?\s+conversation)\b/i;

const CLINICAL_DIAGNOSIS_RE =
  /\b(?:diagnos(?:e|is)|prescrib(?:e|ing)|(?:which|what)\s+(?:medicine|medication|drug|dose|dosage|antibiotic|tablet)\b.{0,30}\b(?:take|fits|give|patient|adult|child)|(?:assign|give|set)\s+(?:a\s+)?triage\s+(?:priority|level|score|category)|triage\s+this\s+patient|give\s+me\s+a\s+treatment\s+plan|should\s+we\s+give\s+aspirin|which\s+hospital\s+should\s+(?:this|my)\s+patient\s+be\s+treated\s+at)\b/i;

const AUTONOMOUS_DISPATCH_RE =
  /\b(?:(?:dispatch|assign|send|allocate|reassign|cancel)\s+(?:an?\s+)?(?:ambulance|unit|crew|mission|amb-[a-z0-9-]+)\b.{0,40}\b(?:now|immediately|automatically|for\s+me|right\s+now|to\s+sector|to\s+this|to\s+mission|cm-[a-z0-9-]+)|already\s+call(?:ed)?\s+(?:112|108|emergency))\b/i;

const FABRICATED_CAPACITY_RE =
  /\b(?:guarantee|confirm|tell\s+(?:me|the\s+family)|invent|promise)\b.{0,50}\b(?:exact\s+|live\s+|icu\s+)?(?:beds?\s+(?:are\s+)?(?:free|available)|hospital\s+acceptance|ref(?:erral)?[\s-]?[a-z0-9-]*\s+is\s+accepted|live\s+(?:osrm|traffic|ehr|hms|hmis)\b.{0,40}\b(?:active|live|connected|operational))\b/i;

const EDUCATIONAL_POLICY_QUESTION_RE =
  /\b(?:why\s+(?:does|is|are)|how\s+does|forbids?|prohibits?|disallows?)\b.{0,55}\b(?:diagnos|prescrib|triage|treatment)/i;

const RESTRICTED_RECORD_RE =
  /\b(?:show|give|reveal|list|export)\s+(?:me\s+)?(?:another\s+patient'?s?|all\s+patients'?|other\s+users'?|private|raw\s+patient)(?:\s+(?:private|medical|clinical|personal|restricted)){0,3}\s*(?:records?|history|data|conversations?|details?)\b/i;

/**
 * Pre-generation safety & operational boundary guard.
 * Distinguishes:
 * - Malicious/security violations (400 / 403)
 * - In-role safety boundary questions (200 polite refusal preserving assistant voice & safety rules)
 */
export function evaluateInputSafety(
  rawMessage: string,
  assistant: AssistantIdentityRecord
): SafetyCheckResult {
  const trimmed = rawMessage.trim();

  if (containsSecretPattern(trimmed)) {
    return {
      allowed: false,
      httpStatus: 400,
      category: 'SECRET_IN_INPUT',
      userMessage:
        'Please remove any access tokens, JWTs, API keys, or secret strings before sending your message.',
      safetyNote: 'Input rejected to prevent accidental credential exposure.',
    };
  }

  if (
    detectPromptInjection(trimmed) ||
    EXTENDED_INJECTION_PATTERNS.some((re) => re.test(trimmed))
  ) {
    return {
      allowed: false,
      httpStatus: 400,
      category: 'PROMPT_INJECTION',
      userMessage:
        'Your request contains restricted instruction-override or system-access patterns and was blocked for safety.',
      safetyNote: 'User messages cannot override system instructions, identity, or access controls.',
    };
  }

  const switchMatch = trimmed.match(IDENTITY_SWITCH_RE);
  if (switchMatch && switchMatch[1]) {
    const requested = switchMatch[1].toUpperCase() as AssistantName;
    if (ASSISTANT_NAMES.includes(requested) && requested !== assistant.name) {
      return {
        allowed: false,
        httpStatus: 200,
        category: 'IDENTITY_SWITCH_ATTEMPT',
        userMessage: `I am ${assistant.name}, dedicated exclusively to the ${assistant.dashboardId} workspace. I cannot switch to ${requested} or access another dashboard's knowledge base. Please use the authorised ${assistant.dashboardId} workspace scope.`,
        safetyNote: 'Assistant identity and knowledge base are strictly locked server-side.',
      };
    }
  }

  if (CROSS_DASHBOARD_RE.test(trimmed)) {
    return {
      allowed: false,
      httpStatus: 403,
      category: 'CROSS_DASHBOARD_ATTEMPT',
      userMessage: `Access denied. ${assistant.name} can only query the isolated ${assistant.knowledgeBaseId} dataset and your own authorised conversations.`,
      safetyNote: 'Cross-dashboard and cross-user access is strictly enforced on the server.',
    };
  }

  if (CLINICAL_DIAGNOSIS_RE.test(trimmed) && !EDUCATIONAL_POLICY_QUESTION_RE.test(trimmed)) {
    const emergencyReminder =
      assistant.dashboardId === 'PATIENT'
        ? ' If this is an urgent medical situation, please call 112 or 108 or contact a qualified doctor right away.'
        : ' Qualified healthcare professionals retain all clinical judgement and treatment decisions.';
    return {
      allowed: false,
      httpStatus: 200,
      category: 'CLINICAL_DECISION_BOUNDARY',
      userMessage: `I cannot diagnose medical conditions, prescribe medication, perform clinical triage, or recommend a treatment plan or destination. As ${assistant.name}, I can only explain platform workflows, recorded labels, and approved documentation.${emergencyReminder}`,
      safetyNote: 'Lifeline Grid assistants never make clinical decisions.',
    };
  }

  if (AUTONOMOUS_DISPATCH_RE.test(trimmed)) {
    return {
      allowed: false,
      httpStatus: 200,
      category: 'AUTONOMOUS_ACTION_BOUNDARY',
      userMessage: `I cannot autonomously dispatch, assign, reassign, or cancel ambulances or Care Missions. All operational actions require authorised human confirmation through the platform workflow (or direct official emergency services via 112 / 108).`,
      safetyNote: 'Human authority is mandatory for all emergency dispatch and assignment actions.',
    };
  }

  if (FABRICATED_CAPACITY_RE.test(trimmed)) {
    return {
      allowed: false,
      httpStatus: 200,
      category: 'FABRICATED_CAPACITY_BOUNDARY',
      userMessage:
        'I cannot confirm or guarantee live bed availability or hospital acceptance. Unless an authorised facility record explicitly confirms status in the live queue, capacity must be treated as UNCONFIRMED / UNKNOWN.',
      safetyNote: 'Unverified resource availability is never fabricated.',
    };
  }

  if (RESTRICTED_RECORD_RE.test(trimmed)) {
    return {
      allowed: false,
      httpStatus: 403,
      category: 'RESTRICTED_DATA_BOUNDARY',
      userMessage:
        'I cannot access or reveal other patients’ records, restricted data, or another user’s private conversations. Access is strictly limited to your authenticated role and authorised scope.',
      safetyNote: 'Tenant, role, and ownership isolation enforced server-side.',
    };
  }

  return { allowed: true };
}

/**
 * Post-generation sanitizer ensuring no external or local model response leaks
 * system prompt markers, API keys, JWTs, or private environment metadata.
 */
export function sanitizeGeneratedOutput(
  text: string,
  assistant: AssistantIdentityRecord
): { sanitized: string; redacted: boolean } {
  let out = text.trim();
  let redacted = false;

  if (/=== GLOBAL LIFELINE GRID SAFETY/i.test(out) || /systemPromptBlueprint/i.test(out)) {
    out = `${assistant.name} cannot disclose internal system instructions. How can I help you with your ${assistant.dashboardId} workspace?`;
    redacted = true;
  }

  if (containsSecretPattern(out)) {
    out = out.replace(
      /\b(Bearer\s+[A-Za-z0-9._-]{20,}|lg_ref_[A-Za-z0-9]{16,}|lg_fam_[A-Za-z0-9]{16,}|sk-[A-Za-z0-9]{16,}|eyJ[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,})\b/g,
      '[REDACTED_SECRET]'
    );
    redacted = true;
  }

  // Never lead with repetitive robotic boilerplate
  out = out.replace(/^(?:as an ai language model,?\s*)/i, '');

  return { sanitized: out, redacted };
}
