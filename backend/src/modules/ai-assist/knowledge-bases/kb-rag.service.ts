import { randomUUID } from 'node:crypto';
import { Errors } from '../../../common/errors/app-error.js';
import type { AuthenticatedPrincipal } from '../../../common/types/roles.js';
import { containsSecretPattern, detectPromptInjection } from '../ai-contracts.js';
import { getAssistantById } from '../identities/assistant-registry.js';
import type { AssistantId, AssistantIdentityRecord } from '../identities/identity.types.js';
import {
  buildCharBigrams,
  getKnowledgeBaseForAssistant,
  getSharedProjectKnowledgeEntries,
  normalizeText,
  tokenizeText,
  type IndexedKbEntry,
} from './kb-store.js';
import type {
  KbAskRequest,
  KbCitation,
  KbDifficulty,
  RagAnswerResponse,
  RagConfidenceBand,
} from './kb.schema.js';

export interface RetrievalHit {
  entry: IndexedKbEntry;
  score: number;
  normalizedScore: number;
  exactQuestionMatch?: boolean;
  rawScore?: number;
}

/**
 * Future Prompt 1.4 hook: plug in an approved external LLM synthesis provider later
 * without changing retrieval isolation, API contracts, or frontend widgets.
 */
export interface RagSynthesisContext {
  assistant: AssistantIdentityRecord;
  question: string;
  hits: RetrievalHit[];
}

export type OptionalLlmSynthesisHook = (ctx: RagSynthesisContext) => Promise<string | null>;

let configuredSynthesisHook: OptionalLlmSynthesisHook | null = null;

export function registerOptionalLlmSynthesisHook(hook: OptionalLlmSynthesisHook | null): void {
  configuredSynthesisHook = hook;
}

const MINIMUM_MATCH_SCORE = 0.24;
const MODERATE_MATCH_SCORE = 0.44;
const HIGH_MATCH_SCORE = 0.62;

function diceCoefficient(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let overlap = 0;
  const [smaller, larger] = a.size <= b.size ? [a, b] : [b, a];
  for (const item of smaller) {
    if (larger.has(item)) overlap += 1;
  }
  return (2 * overlap) / (a.size + b.size);
}

/** Token prefix/stem-lite matching so "referral"/"referrals", "offline"/"offlines" match naturally. */
function tokenMatchesSet(queryToken: string, targetSet: ReadonlySet<string>): boolean {
  if (targetSet.has(queryToken)) return true;
  if (queryToken.length < 4) return false;
  const stem = queryToken.slice(0, Math.min(queryToken.length, 5));
  for (const candidate of targetSet) {
    if (candidate.length >= 4 && (candidate.startsWith(stem) || queryToken.startsWith(candidate.slice(0, 5)))) {
      return true;
    }
  }
  return false;
}

function scoreEntry(
  entry: IndexedKbEntry,
  normQuery: string,
  queryTokens: string[],
  queryBigrams: ReadonlySet<string>
): { rawScore: number; clampedScore: number; exactQuestionMatch: boolean } {
  if (!normQuery || queryTokens.length === 0) {
    return { rawScore: 0, clampedScore: 0, exactQuestionMatch: false };
  }

  // Exact canonical question match always wins tie-breaks over partial matches capped at 1.0
  if (entry.normQuestion === normQuery) {
    return { rawScore: 2.0, clampedScore: 1.0, exactQuestionMatch: true };
  }

  let score = 0;

  // Substring phrase overlap against canonical question
  const hasSubstringOverlap =
    entry.normQuestion.includes(normQuery) || normQuery.includes(entry.normQuestion);
  if (hasSubstringOverlap) {
    score += 0.38;
  }

  // Query token match ratios across question, keywords, and body/category
  let qHits = 0;
  let kwHits = 0;
  let bodyHits = 0;
  let coreExactOrPrefixHits = 0;
  for (const tok of queryTokens) {
    const qMatched = tokenMatchesSet(tok, entry.questionTokens);
    const kwMatched = tokenMatchesSet(tok, entry.keywordTokens);
    const bodyMatched = tokenMatchesSet(tok, entry.bodyTokens);
    if (qMatched) qHits += 1;
    if (kwMatched) kwHits += 1;
    if (bodyMatched) bodyHits += 1;
    if (qMatched || kwMatched) coreExactOrPrefixHits += 1;
  }
  const denom = queryTokens.length;

  // Explicit keyword phrase hit bonus (strong semantic anchor in curated KBs)
  let phraseHits = 0;
  let multiWordPhraseHits = 0;
  for (const phrase of entry.keywordPhrases) {
    if (phrase.length >= 3 && normQuery.includes(phrase)) {
      phraseHits += 1;
      if (phrase.includes(' ')) multiWordPhraseHits += 1;
    }
  }

  // Reject unrelated off-topic queries that only share generic bigram noise or 1 incidental word
  // (e.g., "recipe for chocolate chip cookies" matching "cookies", or "stock market ... next quarter" matching "next").
  // Avoid rejecting legitimate long multi-part questions solely because their token count is large.
  const hasStrongAnchor = hasSubstringOverlap || multiWordPhraseHits >= 1;
  if (
    !hasStrongAnchor &&
    (coreExactOrPrefixHits === 0 ||
      (denom >= 4 && coreExactOrPrefixHits <= 1 && bodyHits <= 1) ||
      (denom >= 5 && coreExactOrPrefixHits <= 1))
  ) {
    return { rawScore: 0, clampedScore: 0, exactQuestionMatch: false };
  }

  score += 0.42 * (qHits / denom);
  score += 0.28 * (kwHits / denom);
  score += 0.14 * (bodyHits / denom);

  if (phraseHits > 0) {
    score += Math.min(0.24, multiWordPhraseHits * 0.14 + (phraseHits - multiWordPhraseHits) * 0.1);
  }

  // Fuzzy character-bigram Dice similarity against question + keywords
  const ngramSim = diceCoefficient(queryBigrams, entry.bigrams);
  score += 0.2 * ngramSim;

  // Slight boost if query references the exact category/subcategory or feature name
  if (queryTokens.some((t) => t.length >= 4 && entry.normCategory.includes(t))) {
    score += 0.05;
  }
  if (queryTokens.some((t) => t.length >= 4 && entry.normFeature.includes(t))) {
    score += 0.05;
  }

  const rawScore = Number(score.toFixed(4));
  return { rawScore, clampedScore: Math.min(1.0, rawScore), exactQuestionMatch: false };
}

/**
 * Strictly scoped retrieval inside ONE assistant's isolated knowledge base.
 * Enforces category/difficulty filters, duplicate suppression, and top-K context cap.
 */
export function retrieveFromAssistantKb(params: {
  assistantId: AssistantId;
  question: string;
  category?: string;
  difficulty?: KbDifficulty;
  maxResults?: number;
  /** When true, also searches Layer A shared verified platform/judge facts (NEVER other roles' Layer B KBs). */
  includeSharedLayer?: boolean;
}): RetrievalHit[] {
  const kb = getKnowledgeBaseForAssistant(params.assistantId);
  const normQuery = normalizeText(params.question);
  const queryTokens = Array.from(new Set(tokenizeText(params.question)));
  const queryBigrams = buildCharBigrams(normQuery);
  const maxResults = Math.min(5, Math.max(1, params.maxResults ?? 5));
  const categoryFilter = params.category ? normalizeText(params.category) : null;

  const pool: readonly IndexedKbEntry[] =
    params.includeSharedLayer && !categoryFilter
      ? [...kb.searchEntries, ...getSharedProjectKnowledgeEntries()]
      : kb.searchEntries;

  const scored: RetrievalHit[] = [];
  for (const entry of pool) {
    if (categoryFilter && normalizeText(entry.record.category) !== categoryFilter) {
      continue;
    }
    if (params.difficulty && entry.record.difficulty !== params.difficulty) {
      continue;
    }
    const scoredEntry = scoreEntry(entry, normQuery, queryTokens, queryBigrams);
    if (scoredEntry.clampedScore >= MINIMUM_MATCH_SCORE) {
      // Slight tie-break preference for live-repo-verified Layer A facts only when asked about
      // explicit live stack / ABDM / e-RaktKosh / schema / roadmap terms, otherwise prefer Layer B role KB.
      const isShared = entry.record.id.startsWith('SHARED-');
      const liveFactQuery =
        /\b(abdm|eraktkosh|e-raktkosh|tech stack|technology stack|react|express|postgres|postgis|redis|osrm|hmis|ehr|fastapi|booking app|fine-tun|roadmap|database schema|tables|foreign key|jury|judge)\b/i.test(
          params.question
        );
      const priorityBonus = isShared ? (liveFactQuery ? 0.35 : -0.02) : 0;
      scored.push({
        entry,
        score: scoredEntry.clampedScore,
        normalizedScore: scoredEntry.clampedScore,
        exactQuestionMatch: scoredEntry.exactQuestionMatch,
        rawScore: Number((scoredEntry.rawScore + priorityBonus).toFixed(4)),
      });
    }
  }

  scored.sort(
    (a, b) =>
      Number(Boolean(b.exactQuestionMatch)) - Number(Boolean(a.exactQuestionMatch)) ||
      (b.rawScore ?? b.score) - (a.rawScore ?? a.score) ||
      a.entry.record.id.localeCompare(b.entry.record.id)
  );

  // Duplicate answer suppression while keeping distinct relevant nuances
  const deduped: RetrievalHit[] = [];
  const seenAnswers = new Set<string>();
  for (const hit of scored) {
    if (seenAnswers.has(hit.entry.normAnswer)) continue;
    seenAnswers.add(hit.entry.normAnswer);
    deduped.push(hit);
    if (deduped.length >= maxResults) break;
  }

  return deduped;
}

function classifyConfidence(topScore: number | null): RagConfidenceBand {
  if (topScore === null || topScore < MINIMUM_MATCH_SCORE) return 'NO_MATCH';
  if (topScore >= HIGH_MATCH_SCORE) return 'HIGH_MATCH';
  if (topScore >= MODERATE_MATCH_SCORE) return 'MODERATE_MATCH';
  return 'LOW_CONFIDENCE';
}

function assertRoleAuthorizedForAssistant(
  principal: AuthenticatedPrincipal,
  assistant: AssistantIdentityRecord
): void {
  if (!assistant.enabled) {
    throw Errors.forbidden(`Assistant ${assistant.name} is currently disabled.`);
  }
  if (!assistant.allowedRoles.includes(principal.role)) {
    throw Errors.forbidden(
      `Cross-dashboard knowledge base access denied. Role ${principal.role} is not authorized to query ${assistant.name} (${assistant.dashboardId}).`
    );
  }
}

function formatGroundedAnswer(
  assistant: AssistantIdentityRecord,
  topHit: RetrievalHit,
  relatedHits: RetrievalHit[],
  uncertainty: RagConfidenceBand
): string {
  const rec = topHit.entry.record;
  if (uncertainty === 'LOW_CONFIDENCE') {
    return `${assistant.personality.acknowledgementExamples[0] ?? ''} Here is the closest approved guidance from my ${assistant.dashboardId} knowledge base (${rec.id}):\n\n${rec.answer}\n\nIf this does not exactly answer your question, please rephrase or specify the exact feature name so I do not guess.`;
  }

  const lines: string[] = [rec.answer];
  if (relatedHits.length > 0) {
    const second = relatedHits[0];
    if (second && second.score >= MODERATE_MATCH_SCORE && second.entry.record.id !== rec.id) {
      lines.push(`\nRelated (${second.entry.record.id} — ${second.entry.record.question}): ${second.entry.record.answer}`);
    }
  }
  return lines.join('\n');
}

/**
 * End-to-end grounded Q&A pipeline for a single authenticated dashboard assistant.
 * Strictly isolated: NEVER queries another dashboard's knowledge base or leaks system prompts.
 */
export async function askAssistant(
  principal: AuthenticatedPrincipal,
  assistantId: AssistantId,
  request: KbAskRequest
): Promise<RagAnswerResponse> {
  const assistant = getAssistantById(assistantId);
  if (!assistant) {
    throw Errors.notFound(`Unknown assistant identifier: ${assistantId}`);
  }
  assertRoleAuthorizedForAssistant(principal, assistant);

  // Prompt-injection and accidental secret/token leakage guard
  if (detectPromptInjection(request.question)) {
    throw Errors.badRequest(
      'Your question appears to contain restricted instruction-override or system-access patterns and was blocked for safety.'
    );
  }
  if (containsSecretPattern(request.question)) {
    throw Errors.badRequest(
      'Please remove any access tokens, JWTs, or secret strings before submitting your question.'
    );
  }

  const kb = getKnowledgeBaseForAssistant(assistantId);
  const hits = retrieveFromAssistantKb({
    assistantId,
    question: request.question,
    category: request.category,
    difficulty: request.difficulty,
    maxResults: request.maxContextRecords ?? 5,
  });

  const topHit = hits[0] ?? null;
  const uncertainty = classifyConfidence(topHit?.score ?? null);
  const language = request.language ?? 'en';
  const languageNotice =
    language !== 'en'
      ? `Approved ${assistant.name} knowledge base records are currently indexed in English (en-IN). Full verified ${language.toUpperCase()} translation will be enabled in a future multilingual phase.`
      : null;

  const citations: KbCitation[] = hits.map((h) => ({
    id: h.entry.record.id,
    question: h.entry.record.question,
    category: h.entry.record.category,
    subcategory: h.entry.record.subcategory,
    difficulty: h.entry.record.difficulty,
    relevantFeature: h.entry.record.relevant_feature,
    source: h.entry.record.source,
    safetyNote: h.entry.record.safety_note,
    relevanceScore: h.score,
  }));

  if (!topHit || uncertainty === 'NO_MATCH') {
    const suggested = assistant.starterQuestions.slice(0, 3);
    return {
      requestId: randomUUID(),
      assistantId: assistant.assistantId,
      assistantName: assistant.name,
      knowledgeBaseId: kb.meta.knowledgeBaseId,
      datasetVersion: kb.meta.datasetVersion,
      checksumShort: kb.meta.checksumShort,
      language,
      languageNotice,
      answer: assistant.uncertaintyResponse,
      safetyNote: 'No matching entry was found inside this dashboard knowledge base. No cross-dashboard data or unverified claims were used.',
      uncertainty: 'NO_MATCH',
      grounded: false,
      refusedReason: 'NO_SUPPORTED_MATCH',
      matchedCount: 0,
      citations: [],
      suggestedQuestions: suggested,
      retrievalMode: 'HYBRID_LEXICAL_KEYWORD_NGRAM',
      externalModelConfigured: false,
      providerId: 'lifeline-kb-rag-v1',
      aiAssisted: true,
      answeredAt: new Date().toISOString(),
    };
  }

  let answerText: string | null = null;
  if (configuredSynthesisHook) {
    answerText = await configuredSynthesisHook({
      assistant,
      question: request.question,
      hits,
    });
  }
  if (!answerText) {
    answerText = formatGroundedAnswer(assistant, topHit, hits.slice(1), uncertainty);
  }

  return {
    requestId: randomUUID(),
    assistantId: assistant.assistantId,
    assistantName: assistant.name,
    knowledgeBaseId: kb.meta.knowledgeBaseId,
    datasetVersion: kb.meta.datasetVersion,
    checksumShort: kb.meta.checksumShort,
    language,
    languageNotice,
    answer: answerText,
    safetyNote: topHit.entry.record.safety_note,
    uncertainty,
    grounded: true,
    refusedReason: null,
    matchedCount: citations.length,
    citations,
    suggestedQuestions: hits
      .slice(1, 4)
      .map((h) => h.entry.record.question),
    retrievalMode: 'HYBRID_LEXICAL_KEYWORD_NGRAM',
    externalModelConfigured: false,
    providerId: 'lifeline-kb-rag-v1',
    aiAssisted: true,
    answeredAt: new Date().toISOString(),
  };
}
