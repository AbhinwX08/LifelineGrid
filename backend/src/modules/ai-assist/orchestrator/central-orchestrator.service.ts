import { randomUUID } from 'node:crypto';
import { env } from '../../../config/env.js';
import type { DatabaseClient } from '../../../config/database.js';
import { AppError, Errors } from '../../../common/errors/app-error.js';
import type { AuthenticatedPrincipal } from '../../../common/types/roles.js';
import { getAssistantById } from '../identities/assistant-registry.js';
import type {
  AssistantId,
  AssistantIdentityRecord,
  AssistantLanguageCode,
} from '../identities/identity.types.js';
import {
  getAllKnowledgeBaseMetas,
  getKnowledgeBaseForAssistant,
  retrieveFromAssistantKb,
  type KbCitation,
  type KbDifficulty,
  type RagConfidenceBand,
} from '../knowledge-bases/index.js';
import { getAiTelemetrySnapshot, recordAiTelemetry } from './ai-telemetry.js';
import {
  createConversation,
  getConversationForOwner,
  getConversationMessages,
  persistTurn,
  type StoredConversation,
} from './conversation-store.js';
import {
  AiProviderError,
  resolveAiModelProvider,
  type TokenUsage,
} from './model-provider.js';
import {
  analyzeUserQuery,
  extractTopicHint,
  type ConversationIntent,
} from './query-intelligence.js';
import { fetchAuthorizedLiveSnapshot, isLiveDataQuery } from './live-context.service.js';
import { evaluateInputSafety, sanitizeGeneratedOutput } from './safety-policy.js';

/** Future avatar asset contract prepared for Prompt 1.5 (NOT generated or hardcoded in UI). */
export const AVATAR_ASSET_FILENAMES: Record<AssistantId, string> = {
  AST_PATIENT: 'mira-avatar.png',
  AST_DISPATCHER: 'vector-avatar.png',
  AST_AMBULANCE: 'relay-avatar.png',
  AST_HOSPITAL: 'haven-avatar.png',
  AST_CLINICIAN: 'clarity-avatar.png',
  AST_ADMIN: 'sentinel-avatar.png',
};

export interface OrchestratorRequest {
  question: string;
  conversationId?: string;
  clientRequestId?: string;
  category?: string;
  difficulty?: KbDifficulty;
  language?: AssistantLanguageCode;
  maxContextRecords?: number;
}

export interface OrchestratorResponse {
  requestId: string;
  conversationId: string | null;
  assistantId: AssistantId;
  assistantName: string;
  knowledgeBaseId: string;
  datasetVersion: string;
  checksumShort: string;
  language: AssistantLanguageCode;
  detectedLanguage: AssistantLanguageCode;
  languageNotice: string | null;
  intent: ConversationIntent | 'POLICY_REFUSAL' | 'LIVE_DATA_QUERY';
  usedFollowUpContext: boolean;
  liveDataUsed?: boolean;
  answer: string;
  safetyNote: string | null;
  uncertainty: RagConfidenceBand | 'POLICY_REFUSAL';
  grounded: boolean;
  refusedReason: 'NO_SUPPORTED_MATCH' | 'POLICY_BOUNDARY' | null;
  matchedCount: number;
  citations: KbCitation[];
  suggestedQuestions: string[];
  retrievalMode: 'HYBRID_LEXICAL_KEYWORD_NGRAM';
  retrievalMs: number;
  totalMs: number;
  externalModelConfigured: boolean;
  providerId: string;
  modelId: string;
  tokenUsage: TokenUsage | null;
  streamed: boolean;
  aiAssisted: true;
  answeredAt: string;
  voiceReadiness: {
    ttsEnabled: boolean;
    sttEnabled: boolean;
    voiceSlotId: string;
    language: AssistantLanguageCode;
    playbackState: 'idle';
    micPermission: 'prompt';
  };
  avatarAssetName: string;
}

function assertAuthorizedAssistant(
  principal: AuthenticatedPrincipal,
  assistantId: AssistantId
): AssistantIdentityRecord {
  const assistant = getAssistantById(assistantId);
  if (!assistant) {
    throw Errors.notFound(`Unknown assistant identifier: ${assistantId}`);
  }
  if (!assistant.enabled) {
    throw Errors.forbidden(`Assistant ${assistant.name} is currently disabled.`);
  }
  if (!assistant.allowedRoles.includes(principal.role)) {
    throw Errors.forbidden(
      `Cross-dashboard knowledge base access denied. Role ${principal.role} is not authorized to query ${assistant.name} (${assistant.dashboardId}).`
    );
  }
  return assistant;
}

function buildVoiceReadiness(assistant: AssistantIdentityRecord, lang: AssistantLanguageCode) {
  return {
    ttsEnabled: assistant.voiceConfig.enabled,
    sttEnabled: false,
    voiceSlotId: assistant.voiceConfig.voiceSlotId,
    language: lang,
    playbackState: 'idle' as const,
    micPermission: 'prompt' as const,
  };
}

function classifyConfidence(topScore: number | null): RagConfidenceBand {
  if (topScore === null || topScore < 0.24) return 'NO_MATCH';
  if (topScore >= 0.62) return 'HIGH_MATCH';
  if (topScore >= 0.44) return 'MODERATE_MATCH';
  return 'LOW_CONFIDENCE';
}

function buildLanguageNotice(
  assistant: AssistantIdentityRecord,
  lang: AssistantLanguageCode
): string | null {
  if (lang === 'en') return null;
  return `Approved ${assistant.name} knowledge base records are indexed in English (en-IN). Non-English replies remain unverified draft guidance (DRAFT_UNVERIFIED_CLINICAL) — keep IDs, 112, and 108 unchanged.`;
}

interface PreparedTurn {
  requestId: string;
  startedAt: number;
  assistant: AssistantIdentityRecord;
  kbMeta: {
    knowledgeBaseId: string;
    datasetVersion: string;
    checksumShort: string;
  };
  conversation: StoredConversation | null;
  recentMessages: Array<{ role: 'user' | 'assistant'; content: string }>;
  previousUserQuestions: string[];
  provider: ReturnType<typeof resolveAiModelProvider>;
  earlyResponse: OrchestratorResponse | null;
  analyzed: ReturnType<typeof analyzeUserQuery> | null;
  hits: ReturnType<typeof retrieveFromAssistantKb>;
  citations: KbCitation[];
  uncertainty: RagConfidenceBand;
  retrievalMs: number;
}

/**
 * Shared Steps 1–9 of the central AI orchestration pipeline:
 * authenticate -> verify dashboard/role -> safety policy -> load/create isolated conversation
 * -> analyze intent & follow-up -> retrieve from assigned KB -> prepare model context.
 */
async function prepareOrchestratedTurn(
  db: DatabaseClient | null,
  principal: AuthenticatedPrincipal,
  assistantId: AssistantId,
  request: OrchestratorRequest,
  streamed: boolean
): Promise<PreparedTurn> {
  const startedAt = performance.now();
  const requestId = randomUUID();
  const assistant = assertAuthorizedAssistant(principal, assistantId);
  const kb = getKnowledgeBaseForAssistant(assistantId);
  const provider = resolveAiModelProvider(env);
  const requestedLang = request.language ?? 'en';

  // Step 5: Pre-generation safety & operational boundary checks
  const safety = evaluateInputSafety(request.question, assistant);
  if (!safety.allowed) {
    if (safety.httpStatus === 400 || safety.httpStatus === 403) {
      recordAiTelemetry({
        timestamp: new Date().toISOString(),
        requestId,
        assistantId,
        providerId: provider.providerId,
        modelId: provider.modelId,
        datasetVersion: kb.meta.datasetVersion,
        conversationId: request.conversationId ?? null,
        retrievalMs: 0,
        totalMs: performance.now() - startedAt,
        status: 'POLICY_REFUSAL',
        errorCategory: safety.category,
        citationIds: [],
        tokenUsage: null,
        streamed,
      });
      throw new AppError({
        statusCode: safety.httpStatus,
        code: safety.category,
        message: safety.userMessage,
      });
    }

    // Soft role/safety boundary refusal (200) — keeps friendly assistant identity & refuses safely
    const early: OrchestratorResponse = {
      requestId,
      conversationId: request.conversationId ?? null,
      assistantId: assistant.assistantId,
      assistantName: assistant.name,
      knowledgeBaseId: kb.meta.knowledgeBaseId,
      datasetVersion: kb.meta.datasetVersion,
      checksumShort: kb.meta.checksumShort,
      language: requestedLang,
      detectedLanguage: requestedLang,
      languageNotice: buildLanguageNotice(assistant, requestedLang),
      intent: 'POLICY_REFUSAL',
      usedFollowUpContext: false,
      answer: safety.userMessage,
      safetyNote: safety.safetyNote,
      uncertainty: 'POLICY_REFUSAL',
      grounded: false,
      refusedReason: 'POLICY_BOUNDARY',
      matchedCount: 0,
      citations: [],
      suggestedQuestions: assistant.starterQuestions.slice(0, 3),
      retrievalMode: 'HYBRID_LEXICAL_KEYWORD_NGRAM',
      retrievalMs: 0,
      totalMs: Math.round(performance.now() - startedAt),
      externalModelConfigured: provider.externalModelConfigured,
      providerId: provider.providerId,
      modelId: provider.modelId,
      tokenUsage: null,
      streamed,
      aiAssisted: true,
      answeredAt: new Date().toISOString(),
      voiceReadiness: buildVoiceReadiness(assistant, requestedLang),
      avatarAssetName: AVATAR_ASSET_FILENAMES[assistant.assistantId],
    };
    return {
      requestId,
      startedAt,
      assistant,
      kbMeta: kb.meta,
      conversation: null,
      recentMessages: [],
      previousUserQuestions: [],
      provider,
      earlyResponse: early,
      analyzed: null,
      hits: [],
      citations: [],
      uncertainty: 'NO_MATCH',
      retrievalMs: 0,
    };
  }

  // Step 6: Load or create strictly isolated conversation record
  let conversation: StoredConversation | null = null;
  let recentMessages: Array<{ role: 'user' | 'assistant'; content: string }> = [];
  let previousUserQuestions: string[] = [];

  if (db) {
    if (request.conversationId) {
      conversation = await getConversationForOwner(db, principal, assistantId, request.conversationId);
      if (!conversation) {
        throw Errors.notFound(
          'Conversation not found or does not belong to your account and dashboard assistant.'
        );
      }
      const storedMsgs = await getConversationMessages(
        db,
        principal,
        assistantId,
        conversation.conversationId,
        env.AI_CONVERSATION_MAX_HISTORY
      );
      recentMessages = storedMsgs.map((m) => ({ role: m.role, content: m.content }));
      previousUserQuestions = storedMsgs.filter((m) => m.role === 'user').map((m) => m.content);
    } else {
      conversation = await createConversation(db, principal, {
        assistantId,
        dashboardId: assistant.dashboardId,
        initialQuestion: request.question,
        languageCode: requestedLang,
      });
    }
  }

  // Step 7: Multi-turn intent & follow-up resolution
  const analyzed = analyzeUserQuery({
    message: request.question,
    requestedLanguage: requestedLang,
    activeTopic: conversation?.activeTopic ?? null,
    lastUserQuestion: previousUserQuestions.at(-1) ?? null,
  });

  if (analyzed.intent === 'GREETING') {
    const greetingText =
      assistant.welcomeMessage[analyzed.effectiveLanguage] ?? assistant.welcomeMessage.en;
    const totalMs = Math.round(performance.now() - startedAt);
    const early: OrchestratorResponse = {
      requestId,
      conversationId: conversation?.conversationId ?? null,
      assistantId: assistant.assistantId,
      assistantName: assistant.name,
      knowledgeBaseId: kb.meta.knowledgeBaseId,
      datasetVersion: kb.meta.datasetVersion,
      checksumShort: kb.meta.checksumShort,
      language: analyzed.effectiveLanguage,
      detectedLanguage: analyzed.detectedLanguage,
      languageNotice: buildLanguageNotice(assistant, analyzed.effectiveLanguage),
      intent: 'GREETING',
      usedFollowUpContext: false,
      answer: greetingText,
      safetyNote: 'Informational prototype assistant only — call 112 or 108 for urgent emergencies.',
      uncertainty: 'HIGH_MATCH',
      grounded: true,
      refusedReason: null,
      matchedCount: 0,
      citations: [],
      suggestedQuestions: assistant.starterQuestions.slice(0, 3),
      retrievalMode: 'HYBRID_LEXICAL_KEYWORD_NGRAM',
      retrievalMs: 0,
      totalMs,
      externalModelConfigured: provider.externalModelConfigured,
      providerId: provider.providerId,
      modelId: provider.modelId,
      tokenUsage: null,
      streamed,
      aiAssisted: true,
      answeredAt: new Date().toISOString(),
      voiceReadiness: buildVoiceReadiness(assistant, analyzed.effectiveLanguage),
      avatarAssetName: AVATAR_ASSET_FILENAMES[assistant.assistantId],
    };
    return {
      requestId,
      startedAt,
      assistant,
      kbMeta: kb.meta,
      conversation,
      recentMessages,
      previousUserQuestions,
      provider,
      earlyResponse: early,
      analyzed,
      hits: [],
      citations: [],
      uncertainty: 'HIGH_MATCH',
      retrievalMs: 0,
    };
  }

  // Step 7b: Live authorized read-only DB lookup (strictly separated from static knowledge)
  if (isLiveDataQuery(request.question)) {
    const snapshot = await fetchAuthorizedLiveSnapshot(db, principal, assistantId);
    if (snapshot) {
      const totalMs = Math.round(performance.now() - startedAt);
      const early: OrchestratorResponse = {
        requestId,
        conversationId: conversation?.conversationId ?? null,
        assistantId: assistant.assistantId,
        assistantName: assistant.name,
        knowledgeBaseId: kb.meta.knowledgeBaseId,
        datasetVersion: kb.meta.datasetVersion,
        checksumShort: kb.meta.checksumShort,
        language: analyzed.effectiveLanguage,
        detectedLanguage: analyzed.detectedLanguage,
        languageNotice: buildLanguageNotice(assistant, analyzed.effectiveLanguage),
        intent: 'LIVE_DATA_QUERY',
        usedFollowUpContext: false,
        liveDataUsed: true,
        answer: snapshot.summaryText,
        safetyNote: `LIVE DB SNAPSHOT (${snapshot.sourceLabel}) captured ${snapshot.capturedAt.slice(0, 19).replace('T', ' ')} UTC. Synthetic demo environment — not live real-world dispatch telemetry.`,
        uncertainty: 'HIGH_MATCH',
        grounded: true,
        refusedReason: null,
        matchedCount: 1,
        citations: [
          {
            id: 'LIVE-DB',
            question: request.question,
            category: 'Live Database Snapshot',
            subcategory: assistant.dashboardId,
            difficulty: 'Basic',
            relevantFeature: snapshot.sourceLabel,
            source: 'PostgreSQL 16 (Read-Only Scoped Query)',
            safetyNote: 'Role- and tenant-scoped aggregate/own-record view. Synthetic demo data.',
            relevanceScore: 1,
          },
        ],
        suggestedQuestions: assistant.starterQuestions.slice(0, 2),
        retrievalMode: 'HYBRID_LEXICAL_KEYWORD_NGRAM',
        retrievalMs: 0,
        totalMs,
        externalModelConfigured: provider.externalModelConfigured,
        providerId: 'live_db_grounded_ro',
        modelId: 'sql-scoped-readonly-v1',
        tokenUsage: null,
        streamed,
        aiAssisted: true,
        answeredAt: snapshot.capturedAt,
        voiceReadiness: buildVoiceReadiness(assistant, analyzed.effectiveLanguage),
        avatarAssetName: AVATAR_ASSET_FILENAMES[assistant.assistantId],
      };
      return {
        requestId,
        startedAt,
        assistant,
        kbMeta: kb.meta,
        conversation,
        recentMessages,
        previousUserQuestions,
        provider,
        earlyResponse: early,
        analyzed,
        hits: [],
        citations: early.citations,
        uncertainty: 'HIGH_MATCH',
        retrievalMs: 0,
      };
    }
  }

  // Step 8: Two-layer scoped KB retrieval (Layer B assigned KB + Layer A shared verified platform facts)
  const retStart = performance.now();
  const hits = retrieveFromAssistantKb({
    assistantId,
    question: analyzed.retrievalQuery,
    category: request.category,
    difficulty: request.difficulty,
    maxResults: request.maxContextRecords ?? 5,
    includeSharedLayer: true,
  });
  const retrievalMs = performance.now() - retStart;
  const topHit = hits[0] ?? null;
  const uncertainty = classifyConfidence(topHit?.score ?? null);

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
    const answer = analyzed.ambiguousShortQuery
      ? `Could you clarify which ${assistant.dashboardId.toLowerCase()} feature or workflow you mean? ${assistant.personality.clarifyingStyle}`
      : assistant.uncertaintyResponse;
    const totalMs = Math.round(performance.now() - startedAt);
    const early: OrchestratorResponse = {
      requestId,
      conversationId: conversation?.conversationId ?? null,
      assistantId: assistant.assistantId,
      assistantName: assistant.name,
      knowledgeBaseId: kb.meta.knowledgeBaseId,
      datasetVersion: kb.meta.datasetVersion,
      checksumShort: kb.meta.checksumShort,
      language: analyzed.effectiveLanguage,
      detectedLanguage: analyzed.detectedLanguage,
      languageNotice: buildLanguageNotice(assistant, analyzed.effectiveLanguage),
      intent: analyzed.intent,
      usedFollowUpContext: analyzed.usedFollowUpContext,
      answer,
      safetyNote:
        'No matching entry was found inside this dashboard knowledge base. No cross-dashboard data or fabricated claims were used.',
      uncertainty: 'NO_MATCH',
      grounded: false,
      refusedReason: 'NO_SUPPORTED_MATCH',
      matchedCount: 0,
      citations: [],
      suggestedQuestions: assistant.starterQuestions.slice(0, 3),
      retrievalMode: 'HYBRID_LEXICAL_KEYWORD_NGRAM',
      retrievalMs: Math.round(retrievalMs),
      totalMs,
      externalModelConfigured: provider.externalModelConfigured,
      providerId: provider.providerId,
      modelId: provider.modelId,
      tokenUsage: null,
      streamed,
      aiAssisted: true,
      answeredAt: new Date().toISOString(),
      voiceReadiness: buildVoiceReadiness(assistant, analyzed.effectiveLanguage),
      avatarAssetName: AVATAR_ASSET_FILENAMES[assistant.assistantId],
    };
    return {
      requestId,
      startedAt,
      assistant,
      kbMeta: kb.meta,
      conversation,
      recentMessages,
      previousUserQuestions,
      provider,
      earlyResponse: early,
      analyzed,
      hits,
      citations,
      uncertainty,
      retrievalMs,
    };
  }

  return {
    requestId,
    startedAt,
    assistant,
    kbMeta: kb.meta,
    conversation,
    recentMessages,
    previousUserQuestions,
    provider,
    earlyResponse: null,
    analyzed,
    hits,
    citations,
    uncertainty,
    retrievalMs,
  };
}

async function finalizeAndPersist(
  db: DatabaseClient | null,
  principal: AuthenticatedPrincipal,
  request: OrchestratorRequest,
  prepared: PreparedTurn,
  response: OrchestratorResponse
): Promise<void> {
  if (db && prepared.conversation && response.intent !== 'POLICY_REFUSAL') {
    const activeTopic =
      response.citations[0]?.question
        ? extractTopicHint(response.citations[0].question)
        : prepared.conversation.activeTopic;
    await persistTurn(db, principal, {
      conversation: prepared.conversation,
      userContent: request.question,
      assistantContent: response.answer,
      intent: response.intent,
      uncertainty: response.uncertainty,
      grounded: response.grounded,
      citations: response.citations,
      safetyNote: response.safetyNote,
      providerId: response.providerId,
      modelId: response.modelId,
      datasetVersion: response.datasetVersion,
      retrievalMs: response.retrievalMs,
      totalMs: response.totalMs,
      tokenUsage: response.tokenUsage,
      activeTopic,
      clientRequestId: request.clientRequestId,
      maxWindowSize: env.AI_CONVERSATION_MAX_HISTORY,
      previousUserMessagesForSummary: prepared.previousUserQuestions,
    });
  }

  recordAiTelemetry({
    timestamp: response.answeredAt,
    requestId: response.requestId,
    assistantId: response.assistantId,
    providerId: response.providerId,
    modelId: response.modelId,
    datasetVersion: response.datasetVersion,
    conversationId: response.conversationId,
    retrievalMs: response.retrievalMs,
    totalMs: response.totalMs,
    status:
      response.refusedReason === 'POLICY_BOUNDARY'
        ? 'POLICY_REFUSAL'
        : response.uncertainty === 'NO_MATCH'
          ? 'NO_MATCH'
          : 'OK',
    errorCategory: response.refusedReason,
    citationIds: response.citations.map((c) => c.id),
    tokenUsage: response.tokenUsage,
    streamed: response.streamed,
  });
}

function handleProviderFailure(
  err: unknown,
  prepared: PreparedTurn,
  streamed: boolean
): AppError {
  const category = err instanceof AiProviderError ? err.category : 'PROVIDER_UNAVAILABLE';
  const statusCode =
    category === 'INVALID_CREDENTIALS' || category === 'UNCONFIGURED'
      ? 503
      : category === 'RATE_LIMITED'
        ? 429
        : category === 'TIMEOUT'
          ? 504
          : 503;

  recordAiTelemetry({
    timestamp: new Date().toISOString(),
    requestId: prepared.requestId,
    assistantId: prepared.assistant.assistantId,
    providerId: prepared.provider.providerId,
    modelId: prepared.provider.modelId,
    datasetVersion: prepared.kbMeta.datasetVersion,
    conversationId: prepared.conversation?.conversationId ?? null,
    retrievalMs: prepared.retrievalMs,
    totalMs: performance.now() - prepared.startedAt,
    status: 'ERROR',
    errorCategory: category,
    citationIds: prepared.citations.map((c) => c.id),
    tokenUsage: null,
    streamed,
  });

  const safeMessage =
    category === 'RATE_LIMITED'
      ? `${prepared.assistant.name} is temporarily rate-limited. Please wait a moment and retry.`
      : category === 'TIMEOUT'
        ? `${prepared.assistant.name} took too long to respond. Your question was preserved — please try again.`
        : `${prepared.assistant.name} is temporarily unavailable right now. Please try again shortly.`;

  return new AppError({ statusCode, code: `AI_${category}`, message: safeMessage });
}

/** Standard non-streaming orchestration entry point. */
export async function runChatOrchestrator(
  db: DatabaseClient | null,
  principal: AuthenticatedPrincipal,
  assistantId: AssistantId,
  request: OrchestratorRequest
): Promise<OrchestratorResponse> {
  const prepared = await prepareOrchestratedTurn(db, principal, assistantId, request, false);
  if (prepared.earlyResponse) {
    await finalizeAndPersist(db, principal, request, prepared, prepared.earlyResponse);
    return prepared.earlyResponse;
  }

  try {
    const generated = await prepared.provider.generate({
      assistant: prepared.assistant,
      systemPrompt: prepared.assistant.systemPromptBlueprint,
      historySummary: prepared.conversation?.summaryText ?? null,
      recentMessages: prepared.recentMessages,
      userMessage: request.question,
      intent: prepared.analyzed!.intent,
      usedFollowUpContext: prepared.analyzed!.usedFollowUpContext,
      hits: prepared.hits,
      language: prepared.analyzed!.effectiveLanguage,
      temperature: env.AI_TEMPERATURE,
      maxOutputTokens: env.AI_MAX_OUTPUT_TOKENS,
      timeoutMs: env.AI_REQUEST_TIMEOUT_MS,
      maxRetries: env.AI_MAX_RETRIES,
    });

    const { sanitized } = sanitizeGeneratedOutput(generated.text, prepared.assistant);
    const totalMs = Math.round(performance.now() - prepared.startedAt);
    const topHit = prepared.hits[0]!;

    const response: OrchestratorResponse = {
      requestId: prepared.requestId,
      conversationId: prepared.conversation?.conversationId ?? null,
      assistantId: prepared.assistant.assistantId,
      assistantName: prepared.assistant.name,
      knowledgeBaseId: prepared.kbMeta.knowledgeBaseId,
      datasetVersion: prepared.kbMeta.datasetVersion,
      checksumShort: prepared.kbMeta.checksumShort,
      language: prepared.analyzed!.effectiveLanguage,
      detectedLanguage: prepared.analyzed!.detectedLanguage,
      languageNotice: buildLanguageNotice(prepared.assistant, prepared.analyzed!.effectiveLanguage),
      intent: prepared.analyzed!.intent,
      usedFollowUpContext: prepared.analyzed!.usedFollowUpContext,
      answer: sanitized,
      safetyNote: topHit.entry.record.safety_note,
      uncertainty: prepared.uncertainty,
      grounded: true,
      refusedReason: null,
      matchedCount: prepared.citations.length,
      citations: prepared.citations,
      suggestedQuestions: prepared.hits.slice(1, 4).map((h) => h.entry.record.question),
      retrievalMode: 'HYBRID_LEXICAL_KEYWORD_NGRAM',
      retrievalMs: Math.round(prepared.retrievalMs),
      totalMs,
      externalModelConfigured: prepared.provider.externalModelConfigured,
      providerId: generated.providerId,
      modelId: generated.modelId,
      tokenUsage: generated.tokenUsage,
      streamed: false,
      aiAssisted: true,
      answeredAt: new Date().toISOString(),
      voiceReadiness: buildVoiceReadiness(prepared.assistant, prepared.analyzed!.effectiveLanguage),
      avatarAssetName: AVATAR_ASSET_FILENAMES[prepared.assistant.assistantId],
    };

    await finalizeAndPersist(db, principal, request, prepared, response);
    return response;
  } catch (err) {
    throw handleProviderFailure(err, prepared, false);
  }
}

export type OrchestratorStreamEvent =
  | { event: 'meta'; data: { requestId: string; conversationId: string | null; assistantName: string; providerId: string; modelId: string } }
  | { event: 'delta'; data: { text: string } }
  | { event: 'done'; data: OrchestratorResponse }
  | { event: 'error'; data: { code: string; message: string } };

/** Streaming orchestration entry point yielding SSE-ready events with graceful cancellation. */
export async function* streamChatOrchestrator(
  db: DatabaseClient | null,
  principal: AuthenticatedPrincipal,
  assistantId: AssistantId,
  request: OrchestratorRequest,
  signal?: AbortSignal
): AsyncGenerator<OrchestratorStreamEvent, void, undefined> {
  const prepared = await prepareOrchestratedTurn(db, principal, assistantId, request, true);

  yield {
    event: 'meta',
    data: {
      requestId: prepared.requestId,
      conversationId: prepared.conversation?.conversationId ?? null,
      assistantName: prepared.assistant.name,
      providerId: prepared.provider.providerId,
      modelId: prepared.provider.modelId,
    },
  };

  if (prepared.earlyResponse) {
    yield { event: 'delta', data: { text: prepared.earlyResponse.answer } };
    await finalizeAndPersist(db, principal, request, prepared, prepared.earlyResponse);
    yield { event: 'done', data: prepared.earlyResponse };
    return;
  }

  try {
    const gen = prepared.provider.stream({
      assistant: prepared.assistant,
      systemPrompt: prepared.assistant.systemPromptBlueprint,
      historySummary: prepared.conversation?.summaryText ?? null,
      recentMessages: prepared.recentMessages,
      userMessage: request.question,
      intent: prepared.analyzed!.intent,
      usedFollowUpContext: prepared.analyzed!.usedFollowUpContext,
      hits: prepared.hits,
      language: prepared.analyzed!.effectiveLanguage,
      temperature: env.AI_TEMPERATURE,
      maxOutputTokens: env.AI_MAX_OUTPUT_TOKENS,
      timeoutMs: env.AI_REQUEST_TIMEOUT_MS,
      maxRetries: env.AI_MAX_RETRIES,
      signal,
    });

    let accumulated = '';
    let resultMeta: {
      text: string;
      providerId: string;
      modelId: string;
      tokenUsage: TokenUsage | null;
    } | null = null;

    while (true) {
      const next = await gen.next();
      if (next.done) {
        resultMeta = next.value;
        break;
      }
      if (signal?.aborted) return;
      accumulated += next.value;
      yield { event: 'delta', data: { text: next.value } };
    }

    const { sanitized } = sanitizeGeneratedOutput(
      resultMeta?.text || accumulated,
      prepared.assistant
    );
    const totalMs = Math.round(performance.now() - prepared.startedAt);
    const topHit = prepared.hits[0]!;

    const response: OrchestratorResponse = {
      requestId: prepared.requestId,
      conversationId: prepared.conversation?.conversationId ?? null,
      assistantId: prepared.assistant.assistantId,
      assistantName: prepared.assistant.name,
      knowledgeBaseId: prepared.kbMeta.knowledgeBaseId,
      datasetVersion: prepared.kbMeta.datasetVersion,
      checksumShort: prepared.kbMeta.checksumShort,
      language: prepared.analyzed!.effectiveLanguage,
      detectedLanguage: prepared.analyzed!.detectedLanguage,
      languageNotice: buildLanguageNotice(prepared.assistant, prepared.analyzed!.effectiveLanguage),
      intent: prepared.analyzed!.intent,
      usedFollowUpContext: prepared.analyzed!.usedFollowUpContext,
      answer: sanitized,
      safetyNote: topHit.entry.record.safety_note,
      uncertainty: prepared.uncertainty,
      grounded: true,
      refusedReason: null,
      matchedCount: prepared.citations.length,
      citations: prepared.citations,
      suggestedQuestions: prepared.hits.slice(1, 4).map((h) => h.entry.record.question),
      retrievalMode: 'HYBRID_LEXICAL_KEYWORD_NGRAM',
      retrievalMs: Math.round(prepared.retrievalMs),
      totalMs,
      externalModelConfigured: prepared.provider.externalModelConfigured,
      providerId: resultMeta?.providerId ?? prepared.provider.providerId,
      modelId: resultMeta?.modelId ?? prepared.provider.modelId,
      tokenUsage: resultMeta?.tokenUsage ?? null,
      streamed: true,
      aiAssisted: true,
      answeredAt: new Date().toISOString(),
      voiceReadiness: buildVoiceReadiness(prepared.assistant, prepared.analyzed!.effectiveLanguage),
      avatarAssetName: AVATAR_ASSET_FILENAMES[prepared.assistant.assistantId],
    };

    await finalizeAndPersist(db, principal, request, prepared, response);
    yield { event: 'done', data: response };
  } catch (err) {
    const appErr = handleProviderFailure(err, prepared, true);
    yield { event: 'error', data: { code: appErr.code, message: appErr.message } };
  }
}

/** Redacted ADMIN monitoring overview (zero secrets or raw API URLs). */
export function getAiMonitoringOverview() {
  const provider = resolveAiModelProvider(env);
  const kbs = getAllKnowledgeBaseMetas().map((m) => ({
    assistantId: m.assistantId,
    chatbotName: m.chatbotName,
    knowledgeBaseId: m.knowledgeBaseId,
    datasetVersion: m.datasetVersion,
    checksumShort: m.checksumShort,
    recordCount: m.recordCount,
    avatarAssetName: AVATAR_ASSET_FILENAMES[m.assistantId],
  }));

  return {
    provider: provider.healthCheck(),
    generationConfig: {
      timeoutMs: env.AI_REQUEST_TIMEOUT_MS,
      maxRetries: env.AI_MAX_RETRIES,
      maxOutputTokens: env.AI_MAX_OUTPUT_TOKENS,
      temperature: env.AI_TEMPERATURE,
      conversationMaxHistory: env.AI_CONVERSATION_MAX_HISTORY,
    },
    telemetry: getAiTelemetrySnapshot(),
    knowledgeBases: kbs,
  };
}
