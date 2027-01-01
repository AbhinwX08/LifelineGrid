import { apiDelete, apiGet, apiPost } from './http-client';
import { detectRouteWorkspace, readScopedCsrfToken } from '../utils/active-workspace-scope';

export type AssistantId =
  | 'AST_PATIENT'
  | 'AST_DISPATCHER'
  | 'AST_AMBULANCE'
  | 'AST_HOSPITAL'
  | 'AST_CLINICIAN'
  | 'AST_ADMIN';

export type AssistantLanguageCode = 'en' | 'hi';
export type KbDifficulty = 'Basic' | 'Intermediate' | 'Advanced' | 'Scenario';

export interface PublicAssistantProfile {
  assistantId: AssistantId;
  name: string;
  dashboardId: string;
  knowledgeBaseId: string;
  route: string;
  roleTitle: string;
  shortDescription: string;
  primaryLanguage: 'en-IN';
  supportedLanguages: AssistantLanguageCode[];
  welcomeMessage: Record<AssistantLanguageCode, string>;
  firstTimeIntroduction: string;
  starterQuestions: string[];
  /** Future configurable avatar filename contract (Prompt 1.5). Not rendered until attached. */
  avatarAssetName?: string;
  avatarConfig: {
    assetPath: string | null;
    assetStatus: 'AWAITING_OWNER_SCREENSHOT' | 'ATTACHED';
    fallbackInitials: string;
    themeAccentHex: string;
    altText: string;
    displayShape: 'circle' | 'rounded-square';
  };
  voiceConfig: {
    enabled: boolean;
    provider: 'browser_web_speech' | 'unconfigured';
    voiceSlotId: string;
    voiceGender: 'female' | 'male';
    preferredVoiceNames?: string[];
    speakingStyle?: string;
    compatibleLanguages: string[];
    speechRate: number;
    captionsDefaultOn: true;
  };
  accessibilityConfig: {
    captionsDefaultOn: true;
    textFallbackMandatory: true;
    keyboardShortcutHint: string;
    respectReducedMotion: true;
  };
  enabled: boolean;
}

export interface AssistantKnowledgeBaseMeta {
  knowledgeBaseId: string;
  datasetVersion: string;
  checksumShort: string;
  recordCount: number;
  categories: Record<string, number>;
  difficultyCounts: Record<KbDifficulty, number>;
  loadedAt: string;
}

export interface ProviderSummary {
  providerId: string;
  modelId: string;
  mode: 'local_grounded' | 'external_http' | 'unconfigured';
  available: boolean;
  externalModelConfigured: boolean;
}

export interface MyAssistantPayload {
  assistant: PublicAssistantProfile;
  knowledgeBase: AssistantKnowledgeBaseMeta;
  provider?: ProviderSummary;
}

export interface KbCitation {
  id: string;
  question: string;
  category: string;
  subcategory: string;
  difficulty: KbDifficulty;
  relevantFeature: string;
  source: string;
  safetyNote: string;
  relevanceScore: number;
}

export interface RagAnswerResponse {
  requestId: string;
  conversationId: string | null;
  assistantId: AssistantId;
  assistantName: string;
  knowledgeBaseId: string;
  datasetVersion: string;
  checksumShort: string;
  language: AssistantLanguageCode;
  detectedLanguage?: AssistantLanguageCode;
  languageNotice: string | null;
  intent?: string;
  usedFollowUpContext?: boolean;
  answer: string;
  safetyNote: string | null;
  uncertainty: 'HIGH_MATCH' | 'MODERATE_MATCH' | 'LOW_CONFIDENCE' | 'NO_MATCH' | 'POLICY_REFUSAL';
  grounded: boolean;
  refusedReason: 'NO_SUPPORTED_MATCH' | 'POLICY_BOUNDARY' | null;
  matchedCount: number;
  citations: KbCitation[];
  suggestedQuestions: string[];
  retrievalMode: 'HYBRID_LEXICAL_KEYWORD_NGRAM';
  retrievalMs?: number;
  totalMs?: number;
  externalModelConfigured: boolean;
  providerId: string;
  modelId?: string;
  streamed?: boolean;
  aiAssisted: true;
  answeredAt: string;
  avatarAssetName?: string;
  voiceReadiness?: {
    ttsEnabled: boolean;
    sttEnabled: boolean;
    voiceSlotId: string;
    language: AssistantLanguageCode;
    playbackState: 'idle';
    micPermission: 'prompt';
  };
}

export interface ConversationSummary {
  conversationId: string;
  assistantId: AssistantId;
  dashboardId: string;
  title: string;
  activeTopic: string | null;
  messageCount: number;
  lastMessageAt: string;
}

export interface StoredConversationMessage {
  messageId: string;
  conversationId: string;
  role: 'user' | 'assistant';
  content: string;
  uncertainty: RagAnswerResponse['uncertainty'] | null;
  grounded: boolean | null;
  citations: KbCitation[];
  safetyNote: string | null;
  providerId: string | null;
  createdAt: string;
}

export async function fetchMyAssistantApi(signal?: AbortSignal): Promise<MyAssistantPayload> {
  const res = await apiGet<MyAssistantPayload>('/chatbots/me', signal);
  return res.data;
}

export async function askAssistantApi(
  assistantId: AssistantId,
  payload: {
    question: string;
    conversationId?: string;
    clientRequestId?: string;
    category?: string;
    difficulty?: KbDifficulty;
    language?: AssistantLanguageCode;
  }
): Promise<RagAnswerResponse> {
  const res = await apiPost<RagAnswerResponse>(`/chatbots/${assistantId}/ask`, payload);
  return res.data;
}

export async function listConversationsApi(
  assistantId: AssistantId
): Promise<ConversationSummary[]> {
  const res = await apiGet<{ conversations: ConversationSummary[] }>(
    `/chatbots/${assistantId}/conversations`
  );
  return res.data.conversations;
}

export async function loadConversationApi(
  assistantId: AssistantId,
  conversationId: string
): Promise<{ conversation: ConversationSummary; messages: StoredConversationMessage[] }> {
  const res = await apiGet<{
    conversation: ConversationSummary;
    messages: StoredConversationMessage[];
  }>(`/chatbots/${assistantId}/conversations/${conversationId}`);
  return res.data;
}

export async function archiveConversationApi(
  assistantId: AssistantId,
  conversationId: string
): Promise<void> {
  await apiDelete<{ archived: boolean }>(
    `/chatbots/${assistantId}/conversations/${conversationId}`
  );
}

/**
 * Streams an orchestrated assistant turn over SSE (`meta` -> `delta` -> `done` / `error`).
 * Preserves HttpOnly cookie auth + X-CSRF-Token header and supports AbortController cancellation.
 */
export async function streamAssistantApi(
  assistantId: AssistantId,
  payload: {
    question: string;
    conversationId?: string;
    clientRequestId?: string;
    category?: string;
    difficulty?: KbDifficulty;
    language?: AssistantLanguageCode;
  },
  handlers: {
    signal?: AbortSignal;
    onMeta?: (meta: { requestId: string; conversationId: string | null; providerId: string }) => void;
    onDelta?: (text: string) => void;
    onDone?: (response: RagAnswerResponse) => void;
  }
): Promise<void> {
  const configuredBase = import.meta.env.VITE_API_BASE_URL?.trim();
  const base = configuredBase ? configuredBase.replace(/\/+$/, '') : '/api/v1';
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'text/event-stream',
  };
  const activeWs = detectRouteWorkspace();
  if (activeWs) headers['X-Lifeline-Workspace'] = activeWs;
  const csrf = readScopedCsrfToken(activeWs);
  if (csrf) headers['X-CSRF-Token'] = csrf;

  const response = await fetch(`${base}/chatbots/${assistantId}/stream`, {
    method: 'POST',
    credentials: 'include',
    headers,
    body: JSON.stringify(payload),
    signal: handlers.signal,
  });

  if (!response.ok) {
    let errMsg =
      response.status === 429
        ? 'Too many requests right now. Please wait a few seconds and retry.'
        : `Assistant request failed (HTTP ${response.status}).`;
    try {
      const rawText = await response.text();
      if (rawText) {
        const json = JSON.parse(rawText) as { error?: { message?: string }; message?: string };
        if (json.error?.message) errMsg = json.error.message;
        else if (typeof json.message === 'string' && json.message.trim()) errMsg = json.message;
      }
    } catch {
      // Keep status-aware fallback message when response body is plain text (e.g., proxy 429/502)
    }
    throw new Error(errMsg);
  }

  if (!response.body) {
    throw new Error('Streaming response unavailable.');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let currentEvent = 'message';
  let sawDone = false;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const blocks = buffer.split(/\r?\n\r?\n/);
    buffer = blocks.pop() ?? '';

    for (const block of blocks) {
      const lines = block.split(/\r?\n/);
      let dataLine = '';
      currentEvent = 'message';
      for (const rawLine of lines) {
        if (rawLine.startsWith('event:')) {
          currentEvent = rawLine.slice(6).trim();
        } else if (rawLine.startsWith('data:')) {
          dataLine += rawLine.slice(5).trim();
        }
      }
      if (!dataLine) continue;
      const parsed = JSON.parse(dataLine) as Record<string, unknown>;
      if (currentEvent === 'meta' && handlers.onMeta) {
        handlers.onMeta(
          parsed as { requestId: string; conversationId: string | null; providerId: string }
        );
      } else if (currentEvent === 'delta' && handlers.onDelta) {
        const piece = typeof parsed.text === 'string' ? parsed.text : '';
        if (piece) handlers.onDelta(piece);
      } else if (currentEvent === 'done' && handlers.onDone) {
        sawDone = true;
        handlers.onDone(parsed as unknown as RagAnswerResponse);
      } else if (currentEvent === 'error') {
        throw new Error(
          typeof parsed.message === 'string'
            ? parsed.message
            : 'Assistant stream was interrupted. Please retry.'
        );
      }
    }
  }

  if (!sawDone) {
    throw new Error('Stream ended unexpectedly before completion. Please retry.');
  }
}
