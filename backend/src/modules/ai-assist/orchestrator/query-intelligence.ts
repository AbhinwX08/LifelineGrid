import type { AssistantLanguageCode } from '../identities/identity.types.js';

export type ConversationIntent =
  | 'GREETING'
  | 'DETAIL_REQUEST'
  | 'CONCISE_REQUEST'
  | 'FOLLOW_UP_CONTEXT'
  | 'STANDARD_KB_QUERY';

export interface AnalyzedQuery {
  originalMessage: string;
  retrievalQuery: string;
  intent: ConversationIntent;
  detectedLanguage: AssistantLanguageCode;
  effectiveLanguage: AssistantLanguageCode;
  usedFollowUpContext: boolean;
  ambiguousShortQuery: boolean;
}

const GREETING_RE =
  /^(?:hi|hello|hey|namaste|sat\s*sri\s*akal|good\s+(?:morning|afternoon|evening)|thanks|thank\s+you|ok|okay)[!.\s]*$/i;

const DETAIL_RE =
  /\b(?:more\s+detail(?:s|ed)?|explain\s+(?:further|in\s+detail|more|deeply)|walk\s+me\s+through|step[\s-]by[\s-]step|elaborate|full\s+explanation|how\s+does\s+(?:it|that)\s+work\s+in\s+detail)\b/i;

const CONCISE_RE =
  /\b(?:brief(?:ly)?|short(?:ly)?|tldr|tl;dr|quick\s+summary|in\s+one\s+(?:line|sentence)|simply|plain\s+terms?)\b/i;

const FOLLOW_UP_PRONOUN_RE =
  /\b(?:it|its|that|this|they|them|those|these|same\s+(?:one|process|feature|thing)|above|previous|more\s+about)\b/i;

const DEVANAGARI_RE = /[\u0900-\u097F]/;

export function detectMessageLanguage(text: string): AssistantLanguageCode {
  if (DEVANAGARI_RE.test(text)) return 'hi';
  return 'en';
}

export function extractTopicHint(question: string): string {
  return question
    .replace(/[?!.,;:()[\]{}"']/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 90);
}

/**
 * Analyzes user intent, script/language, and multi-turn anaphora/follow-up context.
 * Resolves references like "How is its status updated?" against prior turns strictly
 * inside the SAME assistant's conversation without leaking across dashboards.
 */
export function analyzeUserQuery(params: {
  message: string;
  requestedLanguage?: AssistantLanguageCode;
  activeTopic?: string | null;
  lastUserQuestion?: string | null;
}): AnalyzedQuery {
  const originalMessage = params.message.trim();
  const detectedLanguage = detectMessageLanguage(originalMessage);
  const effectiveLanguage =
    detectedLanguage !== 'en'
      ? detectedLanguage
      : params.requestedLanguage ?? 'en';

  if (GREETING_RE.test(originalMessage)) {
    return {
      originalMessage,
      retrievalQuery: originalMessage,
      intent: 'GREETING',
      detectedLanguage,
      effectiveLanguage,
      usedFollowUpContext: false,
      ambiguousShortQuery: false,
    };
  }

  const wantsDetail = DETAIL_RE.test(originalMessage);
  const wantsConcise = CONCISE_RE.test(originalMessage);
  const wordCount = originalMessage.split(/\s+/).filter(Boolean).length;
  const hasPronounFollowUp = FOLLOW_UP_PRONOUN_RE.test(originalMessage) && wordCount <= 14;
  const contextAnchor = params.activeTopic?.trim() || params.lastUserQuestion?.trim() || '';

  let retrievalQuery = originalMessage;
  let usedFollowUpContext = false;

  if (contextAnchor && (hasPronounFollowUp || wantsDetail || wantsConcise || wordCount <= 4)) {
    // Augment retrieval strictly with the prior conversation topic so RAG finds related entries
    retrievalQuery = `${contextAnchor} ${originalMessage}`.trim();
    usedFollowUpContext = true;
  }

  let intent: ConversationIntent = 'STANDARD_KB_QUERY';
  if (wantsDetail) intent = 'DETAIL_REQUEST';
  else if (wantsConcise) intent = 'CONCISE_REQUEST';
  else if (usedFollowUpContext) intent = 'FOLLOW_UP_CONTEXT';

  const ambiguousShortQuery =
    !usedFollowUpContext &&
    wordCount <= 2 &&
    originalMessage.length < 16 &&
    !/^(trustnet|offline|referral|handover|coverage|vitals|consent|dlq|audit|rbac)$/i.test(
      originalMessage
    );

  return {
    originalMessage,
    retrievalQuery,
    intent,
    detectedLanguage,
    effectiveLanguage,
    usedFollowUpContext,
    ambiguousShortQuery,
  };
}
