import type { DatabaseClient } from '../../../config/database.js';
import type { AuthenticatedPrincipal } from '../../../common/types/roles.js';
import type { AssistantId, AssistantLanguageCode } from '../identities/identity.types.js';
import type { KbCitation } from '../knowledge-bases/kb.schema.js';
import type { TokenUsage } from './model-provider.js';

export interface StoredConversation {
  conversationId: string;
  assistantId: AssistantId;
  dashboardId: string;
  title: string;
  summaryText: string | null;
  activeTopic: string | null;
  languageCode: AssistantLanguageCode;
  messageCount: number;
  createdAt: string;
  updatedAt: string;
  lastMessageAt: string;
}

export interface StoredMessage {
  messageId: string;
  conversationId: string;
  role: 'user' | 'assistant';
  content: string;
  intent: string | null;
  uncertainty: string | null;
  grounded: boolean | null;
  citations: KbCitation[];
  safetyNote: string | null;
  providerId: string | null;
  modelId: string | null;
  datasetVersion: string | null;
  retrievalMs: number | null;
  totalMs: number | null;
  createdAt: string;
}

function normalizeTitle(raw: string): string {
  const clean = raw.replace(/\s+/g, ' ').trim();
  if (!clean) return 'New conversation';
  return clean.length <= 64 ? clean : `${clean.slice(0, 61)}…`;
}

/** Ensures caller strictly owns this conversation inside THIS exact tenant & assistant. */
export async function getConversationForOwner(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  assistantId: AssistantId,
  conversationId: string
): Promise<StoredConversation | null> {
  const res = await db.query<{
    conversation_id: string;
    assistant_id: AssistantId;
    dashboard_id: string;
    title: string;
    summary_text: string | null;
    active_topic: string | null;
    language_code: AssistantLanguageCode;
    message_count: number;
    created_at: Date | string;
    updated_at: Date | string;
    last_message_at: Date | string;
  }>(
    `SELECT conversation_id, assistant_id, dashboard_id, title, summary_text, active_topic,
            language_code, message_count, created_at, updated_at, last_message_at
       FROM chatbot_conversations
      WHERE conversation_id = $1
        AND tenant_id = $2
        AND user_id = $3
        AND assistant_id = $4
        AND is_archived = FALSE
      LIMIT 1`,
    [conversationId, principal.tenantId, principal.userId, assistantId]
  );

  const row = res.rows[0];
  if (!row) return null;
  return {
    conversationId: row.conversation_id,
    assistantId: row.assistant_id,
    dashboardId: row.dashboard_id,
    title: row.title,
    summaryText: row.summary_text,
    activeTopic: row.active_topic,
    languageCode: row.language_code,
    messageCount: Number(row.message_count),
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
    lastMessageAt: new Date(row.last_message_at).toISOString(),
  };
}

export async function createConversation(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  params: {
    assistantId: AssistantId;
    dashboardId: string;
    initialQuestion: string;
    languageCode: AssistantLanguageCode;
  }
): Promise<StoredConversation> {
  const title = normalizeTitle(params.initialQuestion);
  const res = await db.query<{
    conversation_id: string;
    assistant_id: AssistantId;
    dashboard_id: string;
    title: string;
    summary_text: string | null;
    active_topic: string | null;
    language_code: AssistantLanguageCode;
    message_count: number;
    created_at: Date | string;
    updated_at: Date | string;
    last_message_at: Date | string;
  }>(
    `INSERT INTO chatbot_conversations (
       tenant_id, user_id, assistant_id, dashboard_id, title, language_code
     ) VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING conversation_id, assistant_id, dashboard_id, title, summary_text, active_topic,
               language_code, message_count, created_at, updated_at, last_message_at`,
    [
      principal.tenantId,
      principal.userId,
      params.assistantId,
      params.dashboardId,
      title,
      params.languageCode,
    ]
  );

  const row = res.rows[0]!;
  return {
    conversationId: row.conversation_id,
    assistantId: row.assistant_id,
    dashboardId: row.dashboard_id,
    title: row.title,
    summaryText: row.summary_text,
    activeTopic: row.active_topic,
    languageCode: row.language_code,
    messageCount: Number(row.message_count),
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
    lastMessageAt: new Date(row.last_message_at).toISOString(),
  };
}

export async function listConversationsForOwner(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  assistantId: AssistantId,
  limit = 20
): Promise<StoredConversation[]> {
  const safeLimit = Math.min(50, Math.max(1, limit));
  const res = await db.query<{
    conversation_id: string;
    assistant_id: AssistantId;
    dashboard_id: string;
    title: string;
    summary_text: string | null;
    active_topic: string | null;
    language_code: AssistantLanguageCode;
    message_count: number;
    created_at: Date | string;
    updated_at: Date | string;
    last_message_at: Date | string;
  }>(
    `SELECT conversation_id, assistant_id, dashboard_id, title, summary_text, active_topic,
            language_code, message_count, created_at, updated_at, last_message_at
       FROM chatbot_conversations
      WHERE tenant_id = $1
        AND user_id = $2
        AND assistant_id = $3
        AND is_archived = FALSE
      ORDER BY last_message_at DESC
      LIMIT $4`,
    [principal.tenantId, principal.userId, assistantId, safeLimit]
  );

  return res.rows.map((row) => ({
    conversationId: row.conversation_id,
    assistantId: row.assistant_id,
    dashboardId: row.dashboard_id,
    title: row.title,
    summaryText: row.summary_text,
    activeTopic: row.active_topic,
    languageCode: row.language_code,
    messageCount: Number(row.message_count),
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
    lastMessageAt: new Date(row.last_message_at).toISOString(),
  }));
}

export async function getConversationMessages(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  assistantId: AssistantId,
  conversationId: string,
  limit = 50
): Promise<StoredMessage[]> {
  const safeLimit = Math.min(100, Math.max(1, limit));
  const res = await db.query<{
    message_id: string;
    conversation_id: string;
    role: 'user' | 'assistant';
    content: string;
    intent: string | null;
    uncertainty: string | null;
    grounded: boolean | null;
    citations_json: KbCitation[] | string;
    safety_note: string | null;
    provider_id: string | null;
    model_id: string | null;
    dataset_version: string | null;
    retrieval_ms: number | null;
    total_ms: number | null;
    created_at: Date | string;
  }>(
    `SELECT message_id, conversation_id, role, content, intent, uncertainty, grounded,
            citations_json, safety_note, provider_id, model_id, dataset_version,
            retrieval_ms, total_ms, created_at
       FROM chatbot_messages
      WHERE conversation_id = $1
        AND tenant_id = $2
        AND user_id = $3
        AND assistant_id = $4
      ORDER BY created_at ASC
      LIMIT $5`,
    [conversationId, principal.tenantId, principal.userId, assistantId, safeLimit]
  );

  return res.rows.map((r) => ({
    messageId: r.message_id,
    conversationId: r.conversation_id,
    role: r.role,
    content: r.content,
    intent: r.intent,
    uncertainty: r.uncertainty,
    grounded: r.grounded,
    citations: Array.isArray(r.citations_json)
      ? r.citations_json
      : typeof r.citations_json === 'string'
        ? (JSON.parse(r.citations_json) as KbCitation[])
        : [],
    safetyNote: r.safety_note,
    providerId: r.provider_id,
    modelId: r.model_id,
    datasetVersion: r.dataset_version,
    retrievalMs: r.retrieval_ms === null ? null : Number(r.retrieval_ms),
    totalMs: r.total_ms === null ? null : Number(r.total_ms),
    createdAt: new Date(r.created_at).toISOString(),
  }));
}

/** Keeps compact privacy-safe rolling summary when conversations grow beyond the sliding window. */
function buildRollingSummary(existing: string | null, oldestUserTopics: string[]): string | null {
  if (oldestUserTopics.length === 0) return existing;
  const deduped = Array.from(
    new Set(
      [
        ...(existing ? existing.split('; ').filter(Boolean) : []),
        ...oldestUserTopics.map((t) => t.replace(/\s+/g, ' ').trim().slice(0, 60)),
      ].filter(Boolean)
    )
  ).slice(-6);
  return deduped.join('; ');
}

export async function persistTurn(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  params: {
    conversation: StoredConversation;
    userContent: string;
    assistantContent: string;
    intent: string;
    uncertainty: 'HIGH_MATCH' | 'MODERATE_MATCH' | 'LOW_CONFIDENCE' | 'NO_MATCH' | 'POLICY_REFUSAL';
    grounded: boolean;
    citations: KbCitation[];
    safetyNote: string | null;
    providerId: string;
    modelId: string;
    datasetVersion: string;
    retrievalMs: number;
    totalMs: number;
    tokenUsage: TokenUsage | null;
    activeTopic: string | null;
    clientRequestId?: string;
    maxWindowSize: number;
    previousUserMessagesForSummary: string[];
  }
): Promise<void> {
  const { conversation } = params;
  await db.withTransaction(async (tx) => {
    const insertedUser = await tx.query(
      `INSERT INTO chatbot_messages (
         conversation_id, tenant_id, user_id, assistant_id, client_request_id, role, content, intent
       ) VALUES ($1,$2,$3,$4,$5,'user',$6,$7)
       ON CONFLICT (conversation_id, role, client_request_id)
       WHERE client_request_id IS NOT NULL
       DO NOTHING`,
      [
        conversation.conversationId,
        principal.tenantId,
        principal.userId,
        conversation.assistantId,
        params.clientRequestId ?? null,
        params.userContent,
        params.intent,
      ]
    );

    const insertedBot = await tx.query(
      `INSERT INTO chatbot_messages (
         conversation_id, tenant_id, user_id, assistant_id, client_request_id, role, content,
         intent, uncertainty, grounded, citations_json, safety_note, provider_id, model_id,
         dataset_version, retrieval_ms, total_ms, token_usage_json
       ) VALUES ($1,$2,$3,$4,$5,'assistant',$6,$7,$8,$9,$10::jsonb,$11,$12,$13,$14,$15,$16,$17::jsonb)
       ON CONFLICT (conversation_id, role, client_request_id)
       WHERE client_request_id IS NOT NULL
       DO NOTHING`,
      [
        conversation.conversationId,
        principal.tenantId,
        principal.userId,
        conversation.assistantId,
        params.clientRequestId ?? null,
        params.assistantContent,
        params.intent,
        params.uncertainty,
        params.grounded,
        JSON.stringify(params.citations),
        params.safetyNote,
        params.providerId,
        params.modelId,
        params.datasetVersion,
        Math.max(0, Math.round(params.retrievalMs)),
        Math.max(0, Math.round(params.totalMs)),
        params.tokenUsage ? JSON.stringify(params.tokenUsage) : null,
      ]
    );

    const insertedDelta = (insertedUser.rowCount ?? 0) + (insertedBot.rowCount ?? 0);
    if (insertedDelta === 0) {
      // Idempotent duplicate retry — do NOT inflate message_count or mutate timestamps/summaries.
      return;
    }

    const overflow =
      conversation.messageCount + insertedDelta > params.maxWindowSize
        ? params.previousUserMessagesForSummary.slice(0, 2)
        : [];
    const nextSummary = buildRollingSummary(conversation.summaryText, overflow);

    await tx.query(
      `UPDATE chatbot_conversations
          SET message_count = message_count + $7,
              summary_text = $2,
              active_topic = COALESCE($3, active_topic),
              updated_at = CURRENT_TIMESTAMP,
              last_message_at = CURRENT_TIMESTAMP
        WHERE conversation_id = $1
          AND tenant_id = $4
          AND user_id = $5
          AND assistant_id = $6`,
      [
        conversation.conversationId,
        nextSummary,
        params.activeTopic,
        principal.tenantId,
        principal.userId,
        conversation.assistantId,
        insertedDelta,
      ]
    );
  });
}

export async function archiveConversationForOwner(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  assistantId: AssistantId,
  conversationId: string
): Promise<boolean> {
  const res = await db.query(
    `UPDATE chatbot_conversations
        SET is_archived = TRUE, updated_at = CURRENT_TIMESTAMP
      WHERE conversation_id = $1
        AND tenant_id = $2
        AND user_id = $3
        AND assistant_id = $4
        AND is_archived = FALSE`,
    [conversationId, principal.tenantId, principal.userId, assistantId]
  );
  return (res.rowCount ?? 0) > 0;
}
