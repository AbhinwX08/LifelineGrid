import { logger } from '../../../config/logger.js';
import type { AssistantId } from '../identities/identity.types.js';
import type { TokenUsage } from './model-provider.js';

export interface AiTelemetryRecord {
  timestamp: string;
  requestId: string;
  assistantId: AssistantId;
  providerId: string;
  modelId: string;
  datasetVersion: string;
  conversationId: string | null;
  retrievalMs: number;
  totalMs: number;
  status: 'OK' | 'NO_MATCH' | 'POLICY_REFUSAL' | 'ERROR';
  errorCategory: string | null;
  citationIds: string[];
  tokenUsage: TokenUsage | null;
  streamed: boolean;
}

const MAX_RING_SIZE = 200;
const telemetryRing: AiTelemetryRecord[] = [];

/**
 * Privacy-safe AI telemetry logger & rolling ring buffer.
 * NEVER records raw user questions, secrets, or personal patient text.
 */
export function recordAiTelemetry(entry: AiTelemetryRecord): void {
  telemetryRing.push(entry);
  if (telemetryRing.length > MAX_RING_SIZE) {
    telemetryRing.shift();
  }

  logger.info(
    {
      component: 'ai-orchestrator',
      requestId: entry.requestId,
      assistantId: entry.assistantId,
      providerId: entry.providerId,
      modelId: entry.modelId,
      status: entry.status,
      errorCategory: entry.errorCategory,
      retrievalMs: Math.round(entry.retrievalMs),
      totalMs: Math.round(entry.totalMs),
      citationCount: entry.citationIds.length,
      streamed: entry.streamed,
      datasetVersion: entry.datasetVersion,
    },
    'Chatbot orchestration completed'
  );
}

export function getAiTelemetrySnapshot() {
  const byAssistant: Record<
    string,
    {
      requests: number;
      errors: number;
      refusals: number;
      noMatches: number;
      avgTotalMs: number;
      avgRetrievalMs: number;
      lastRequestAt: string | null;
    }
  > = {};

  for (const r of telemetryRing) {
    const bucket = (byAssistant[r.assistantId] ??= {
      requests: 0,
      errors: 0,
      refusals: 0,
      noMatches: 0,
      avgTotalMs: 0,
      avgRetrievalMs: 0,
      lastRequestAt: null,
    });
    const prevTotalSum = bucket.avgTotalMs * bucket.requests;
    const prevRetSum = bucket.avgRetrievalMs * bucket.requests;
    bucket.requests += 1;
    if (r.status === 'ERROR') bucket.errors += 1;
    if (r.status === 'POLICY_REFUSAL') bucket.refusals += 1;
    if (r.status === 'NO_MATCH') bucket.noMatches += 1;
    bucket.avgTotalMs = Number(((prevTotalSum + r.totalMs) / bucket.requests).toFixed(1));
    bucket.avgRetrievalMs = Number(((prevRetSum + r.retrievalMs) / bucket.requests).toFixed(1));
    bucket.lastRequestAt = r.timestamp;
  }

  return {
    sampleWindowSize: telemetryRing.length,
    maxWindowSize: MAX_RING_SIZE,
    byAssistant,
    recentEvents: telemetryRing.slice(-15).map((r) => ({
      timestamp: r.timestamp,
      assistantId: r.assistantId,
      providerId: r.providerId,
      status: r.status,
      errorCategory: r.errorCategory,
      retrievalMs: Math.round(r.retrievalMs),
      totalMs: Math.round(r.totalMs),
      citationCount: r.citationIds.length,
      streamed: r.streamed,
    })),
  };
}
