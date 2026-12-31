import { z } from 'zod';
import {
  ASSISTANT_IDS,
  ASSISTANT_LANGUAGE_CODES,
  ASSISTANT_NAMES,
  type AssistantId,
  type AssistantName,
} from '../identities/identity.types.js';

export const KB_DIFFICULTIES = ['Basic', 'Intermediate', 'Advanced', 'Scenario'] as const;
export type KbDifficulty = (typeof KB_DIFFICULTIES)[number];

/**
 * Canonical schema for every Q&A record inside the six supplied knowledge bases.
 * Matches Dashboard_1.json – Dashboard_6.json field-for-field with zero loss of metadata.
 */
export const KbRecordSchema = z.object({
  id: z
    .string()
    .trim()
    .regex(/^(MIRA|VECTOR|RELAY|HAVEN|CLARITY|SENTINEL)-\d{3}$/, 'Invalid Q&A record ID format.'),
  chatbot: z.enum(ASSISTANT_NAMES),
  dashboard: z.string().trim().min(2).max(60),
  category: z.string().trim().min(2).max(80),
  subcategory: z.string().trim().min(2).max(100),
  difficulty: z.enum(KB_DIFFICULTIES),
  question: z.string().trim().min(3).max(500),
  answer: z.string().trim().min(5).max(4000),
  relevant_feature: z.string().trim().min(2).max(200),
  source: z.string().trim().min(2).max(240),
  safety_note: z.string().trim().min(2).max(1000),
  keywords: z.array(z.string().trim().min(1).max(80)).min(1).max(40),
});

export type KbRecord = z.infer<typeof KbRecordSchema>;

export const KbDatasetSchema = z.array(KbRecordSchema).min(1).max(5000);

/** Schema for Layer A shared verified platform/hackathon-judge knowledge records. */
export const SharedKbRecordSchema = KbRecordSchema.extend({
  id: z.string().trim().regex(/^SHARED-\d{3}$/, 'Invalid shared record ID format.'),
  chatbot: z.literal('SHARED'),
  dashboard: z.literal('Platform'),
});

export const SharedKbDatasetSchema = z.array(SharedKbRecordSchema).min(1).max(500);

export interface KbDatasetMeta {
  assistantId: AssistantId;
  chatbotName: AssistantName;
  knowledgeBaseId: string;
  dashboardLabel: string;
  datasetFile: string;
  datasetVersion: string;
  sha256: string;
  checksumShort: string;
  recordCount: number;
  categories: Record<string, number>;
  difficultyCounts: Record<KbDifficulty, number>;
  loadedAt: string;
}

export interface KbAskRequest {
  question: string;
  conversationId?: string;
  clientRequestId?: string;
  category?: string;
  difficulty?: KbDifficulty;
  language?: (typeof ASSISTANT_LANGUAGE_CODES)[number];
  maxContextRecords?: number;
}

export const KbAskRequestSchema = z.object({
  question: z.string().trim().min(2, 'Please enter a question (at least 2 characters).').max(600),
  conversationId: z.string().uuid('Invalid conversation identifier.').optional(),
  clientRequestId: z.string().trim().min(4).max(120).optional(),
  category: z.string().trim().min(1).max(80).optional(),
  difficulty: z.enum(KB_DIFFICULTIES).optional(),
  language: z.enum(ASSISTANT_LANGUAGE_CODES).optional().default('en'),
  maxContextRecords: z.number().int().min(1).max(5).optional().default(5),
});

export const AssistantIdParamSchema = z.object({
  assistantId: z.enum(ASSISTANT_IDS),
});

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

export type RagConfidenceBand = 'HIGH_MATCH' | 'MODERATE_MATCH' | 'LOW_CONFIDENCE' | 'NO_MATCH';

export interface RagAnswerResponse {
  requestId: string;
  assistantId: AssistantId;
  assistantName: AssistantName;
  knowledgeBaseId: string;
  datasetVersion: string;
  checksumShort: string;
  language: (typeof ASSISTANT_LANGUAGE_CODES)[number];
  languageNotice: string | null;
  answer: string;
  safetyNote: string | null;
  uncertainty: RagConfidenceBand;
  grounded: boolean;
  refusedReason: 'NO_SUPPORTED_MATCH' | null;
  matchedCount: number;
  citations: KbCitation[];
  suggestedQuestions: string[];
  retrievalMode: 'HYBRID_LEXICAL_KEYWORD_NGRAM';
  externalModelConfigured: false;
  providerId: 'lifeline-kb-rag-v1';
  aiAssisted: true;
  answeredAt: string;
}
