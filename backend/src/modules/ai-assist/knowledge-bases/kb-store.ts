import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AssistantId, AssistantName } from '../identities/identity.types.js';
import {
  KbDatasetSchema,
  SharedKbDatasetSchema,
  type KbDatasetMeta,
  type KbDifficulty,
  type KbRecord,
} from './kb.schema.js';

export interface KbFileSpec {
  assistantId: AssistantId;
  chatbotName: AssistantName;
  knowledgeBaseId: string;
  dashboardLabel: string;
  datasetFile: string;
  idPrefix: string;
  datasetVersion: string;
}

/**
 * Strictly 1:1 isolated mapping between each dashboard assistant and its private JSON KB file.
 * Files live ONLY on the backend (never under frontend/public/).
 */
export const KB_FILE_SPECS: readonly KbFileSpec[] = [
  {
    assistantId: 'AST_PATIENT',
    chatbotName: 'MIRA',
    knowledgeBaseId: 'KB_PATIENT_DASHBOARD',
    dashboardLabel: 'Patient',
    datasetFile: 'mira.kb.json',
    idPrefix: 'MIRA-',
    datasetVersion: '1.0.0-blueprint-2026-11-13',
  },
  {
    assistantId: 'AST_DISPATCHER',
    chatbotName: 'VECTOR',
    knowledgeBaseId: 'KB_DISPATCHER_DASHBOARD',
    dashboardLabel: 'Dispatcher',
    datasetFile: 'vector.kb.json',
    idPrefix: 'VECTOR-',
    datasetVersion: '1.0.0-blueprint-2026-11-13',
  },
  {
    assistantId: 'AST_AMBULANCE',
    chatbotName: 'RELAY',
    knowledgeBaseId: 'KB_AMBULANCE_DASHBOARD',
    dashboardLabel: 'Ambulance Crew',
    datasetFile: 'relay.kb.json',
    idPrefix: 'RELAY-',
    datasetVersion: '1.0.0-blueprint-2026-11-13',
  },
  {
    assistantId: 'AST_HOSPITAL',
    chatbotName: 'HAVEN',
    knowledgeBaseId: 'KB_HOSPITAL_DASHBOARD',
    dashboardLabel: 'Hospital',
    datasetFile: 'haven.kb.json',
    idPrefix: 'HAVEN-',
    datasetVersion: '1.0.0-blueprint-2026-11-13',
  },
  {
    assistantId: 'AST_CLINICIAN',
    chatbotName: 'CLARITY',
    knowledgeBaseId: 'KB_CLINICIAN_DASHBOARD',
    dashboardLabel: 'Clinician',
    datasetFile: 'clarity.kb.json',
    idPrefix: 'CLARITY-',
    datasetVersion: '1.0.0-blueprint-2026-11-13',
  },
  {
    assistantId: 'AST_ADMIN',
    chatbotName: 'SENTINEL',
    knowledgeBaseId: 'KB_ADMIN_DASHBOARD',
    dashboardLabel: 'Admin',
    datasetFile: 'sentinel.kb.json',
    idPrefix: 'SENTINEL-',
    datasetVersion: '1.0.0-blueprint-2026-11-13',
  },
] as const;

export interface LoadedKbIndex {
  spec: KbFileSpec;
  meta: KbDatasetMeta;
  records: readonly KbRecord[];
  /** Pre-tokenized search index entries parallel to `records` for fast deterministic RAG. */
  searchEntries: readonly IndexedKbEntry[];
}

export interface IndexedKbEntry {
  record: KbRecord;
  normQuestion: string;
  normAnswer: string;
  normCategory: string;
  normFeature: string;
  questionTokens: ReadonlySet<string>;
  keywordTokens: ReadonlySet<string>;
  keywordPhrases: readonly string[];
  bodyTokens: ReadonlySet<string>;
  bigrams: ReadonlySet<string>;
}

const STOPWORDS = new Set([
  'a', 'an', 'the', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
  'of', 'in', 'to', 'for', 'on', 'with', 'at', 'by', 'from', 'as',
  'and', 'or', 'but', 'if', 'then', 'than', 'that', 'this', 'these', 'those',
  'it', 'its', 'they', 'them', 'their', 'we', 'our', 'you', 'your', 'me', 'my',
  'i', 'do', 'does', 'did', 'can', 'could', 'will', 'would', 'shall', 'should',
  'may', 'might', 'must', 'have', 'has', 'had', 'about', 'into', 'over', 'after',
  'before', 'during', 'between', 'how', 'what', 'when', 'where', 'why', 'who', 'which',
  'there', 'here', 'just', 'so', 'not', 'no', 'yes', 'any', 'all', 'some', 'more',
  'also', 'very', 'really', 'only', 'using', 'use', 'used', 'mean', 'means',
]);

export function normalizeText(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function tokenizeText(raw: string, dropStopwords = true): string[] {
  const norm = normalizeText(raw);
  if (!norm) return [];
  const rawTokens = norm.split(' ').filter((t) => t.length >= 2);
  if (!dropStopwords) return rawTokens;
  const filtered = rawTokens.filter((t) => !STOPWORDS.has(t));
  return filtered.length > 0 ? filtered : rawTokens;
}

export function buildCharBigrams(raw: string): Set<string> {
  const compact = normalizeText(raw).replace(/\s+/g, ' ');
  const out = new Set<string>();
  if (compact.length < 2) {
    if (compact.length === 1) out.add(compact);
    return out;
  }
  for (let i = 0; i < compact.length - 1; i += 1) {
    out.add(compact.slice(i, i + 2));
  }
  return out;
}

function buildSearchEntry(record: KbRecord): IndexedKbEntry {
  const normQuestion = normalizeText(record.question);
  const normAnswer = normalizeText(record.answer);
  const normCategory = normalizeText(`${record.category} ${record.subcategory}`);
  const normFeature = normalizeText(record.relevant_feature);
  const keywordPhrases = record.keywords.map((k) => normalizeText(k)).filter(Boolean);
  const keywordTokens = new Set<string>();
  for (const kw of record.keywords) {
    for (const tok of tokenizeText(kw)) {
      keywordTokens.add(tok);
    }
  }
  const questionTokens = new Set(tokenizeText(record.question));
  const bodyTokens = new Set(
    tokenizeText(`${record.category} ${record.subcategory} ${record.relevant_feature} ${record.answer}`)
  );
  const bigrams = buildCharBigrams(`${record.question} ${record.keywords.join(' ')}`);

  return {
    record,
    normQuestion,
    normAnswer,
    normCategory,
    normFeature,
    questionTokens,
    keywordTokens,
    keywordPhrases,
    bodyTokens,
    bigrams,
  };
}

function resolveKbDirectory(): string {
  const envDir = process.env.CHATBOT_KB_DIR?.trim();
  if (envDir) {
    return resolve(envDir);
  }
  const currentDir = dirname(fileURLToPath(import.meta.url));
  if (existsSync(join(currentDir, 'mira.kb.json'))) {
    return currentDir;
  }
  // When running compiled code from backend/dist/modules/ai-assist/knowledge-bases,
  // fall back cleanly to the private source folder without exposing files publicly.
  const srcFallback = resolve(currentDir, '../../../../src/modules/ai-assist/knowledge-bases');
  if (existsSync(join(srcFallback, 'mira.kb.json'))) {
    return srcFallback;
  }
  return currentDir;
}

function loadSingleKb(spec: KbFileSpec, kbDir: string): LoadedKbIndex {
  const filePath = join(kbDir, spec.datasetFile);
  if (!existsSync(filePath)) {
    throw new Error(`Knowledge base file missing for ${spec.chatbotName}: ${spec.datasetFile}`);
  }
  const rawBuffer = readFileSync(filePath);
  const sha256 = createHash('sha256').update(rawBuffer).digest('hex');

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawBuffer.toString('utf8'));
  } catch (err) {
    throw new Error(
      `Invalid JSON in knowledge base ${spec.datasetFile}: ${err instanceof Error ? err.message : 'parse error'}`
    );
  }

  const records = KbDatasetSchema.parse(parsedJson);

  // Strict per-KB isolation & duplicate checks during ingest/indexing
  const seenIds = new Set<string>();
  const seenQuestions = new Set<string>();
  const categories: Record<string, number> = {};
  const difficultyCounts: Record<KbDifficulty, number> = {
    Basic: 0,
    Intermediate: 0,
    Advanced: 0,
    Scenario: 0,
  };

  for (const record of records) {
    if (record.chatbot !== spec.chatbotName) {
      throw new Error(
        `Isolation breach in ${spec.datasetFile}: expected chatbot ${spec.chatbotName}, found ${record.chatbot} (${record.id}).`
      );
    }
    if (record.dashboard !== spec.dashboardLabel) {
      throw new Error(
        `Dashboard mismatch in ${spec.datasetFile}: expected "${spec.dashboardLabel}", found "${record.dashboard}" (${record.id}).`
      );
    }
    if (!record.id.startsWith(spec.idPrefix)) {
      throw new Error(
        `ID prefix mismatch in ${spec.datasetFile}: expected prefix ${spec.idPrefix}, found ${record.id}.`
      );
    }
    if (seenIds.has(record.id)) {
      throw new Error(`Duplicate record ID detected in ${spec.datasetFile}: ${record.id}`);
    }
    seenIds.add(record.id);

    const normQ = normalizeText(record.question);
    if (seenQuestions.has(normQ)) {
      throw new Error(`Duplicate normalized question detected in ${spec.datasetFile}: ${record.id}`);
    }
    seenQuestions.add(normQ);

    categories[record.category] = (categories[record.category] ?? 0) + 1;
    difficultyCounts[record.difficulty] += 1;
  }

  const meta: KbDatasetMeta = {
    assistantId: spec.assistantId,
    chatbotName: spec.chatbotName,
    knowledgeBaseId: spec.knowledgeBaseId,
    dashboardLabel: spec.dashboardLabel,
    datasetFile: spec.datasetFile,
    datasetVersion: spec.datasetVersion,
    sha256,
    checksumShort: sha256.slice(0, 12),
    recordCount: records.length,
    categories,
    difficultyCounts,
    loadedAt: new Date().toISOString(),
  };

  return {
    spec,
    meta,
    records,
    searchEntries: records.map(buildSearchEntry),
  };
}

const kbCache = new Map<AssistantId, LoadedKbIndex>();

function getSpecForAssistant(assistantId: AssistantId): KbFileSpec {
  const spec = KB_FILE_SPECS.find((s) => s.assistantId === assistantId);
  if (!spec) {
    throw new Error(`No knowledge base configured for assistantId: ${assistantId}`);
  }
  return spec;
}

/**
 * Loads (or returns cached) isolated knowledge base for exactly ONE assistant.
 * Never merges records across dashboards.
 */
export function getKnowledgeBaseForAssistant(assistantId: AssistantId): LoadedKbIndex {
  const cached = kbCache.get(assistantId);
  if (cached) return cached;

  const spec = getSpecForAssistant(assistantId);
  const loaded = loadSingleKb(spec, resolveKbDirectory());
  kbCache.set(assistantId, loaded);
  return loaded;
}

/** Returns public-safe KB metadata (counts, categories, version, checksum) without raw Q&A dump. */
export function getKnowledgeBaseMeta(assistantId: AssistantId): KbDatasetMeta {
  return getKnowledgeBaseForAssistant(assistantId).meta;
}

/** Re-validates and re-indexes one or all knowledge bases (plus Layer A shared KB) after updates. */
export function reindexKnowledgeBases(assistantId?: AssistantId): KbDatasetMeta[] {
  const kbDir = resolveKbDirectory();
  // Always refresh Layer A shared verified platform KB on reindex so edits take effect immediately.
  sharedKbCache = null;
  getSharedProjectKnowledgeEntries();

  if (assistantId) {
    const spec = getSpecForAssistant(assistantId);
    const loaded = loadSingleKb(spec, kbDir);
    kbCache.set(assistantId, loaded);
    return [loaded.meta];
  }
  const results: KbDatasetMeta[] = [];
  for (const spec of KB_FILE_SPECS) {
    const loaded = loadSingleKb(spec, kbDir);
    kbCache.set(spec.assistantId, loaded);
    results.push(loaded.meta);
  }
  return results;
}

/** Convenience accessor returning metadata summary across all six isolated KBs. */
export function getAllKnowledgeBaseMetas(): KbDatasetMeta[] {
  return KB_FILE_SPECS.map((spec) => getKnowledgeBaseMeta(spec.assistantId));
}

let sharedKbCache: readonly IndexedKbEntry[] | null = null;

/**
 * Layer A — Shared verified platform, live-stack, schema & hackathon-judge knowledge base.
 * Kept strictly separate from the six Layer B role-specific datasets (`mira.kb.json` … `sentinel.kb.json`).
 */
export function getSharedProjectKnowledgeEntries(): readonly IndexedKbEntry[] {
  if (sharedKbCache) return sharedKbCache;

  const kbDir = resolveKbDirectory();
  const filePath = join(kbDir, 'shared-project.kb.json');
  if (!existsSync(filePath)) {
    return [];
  }
  const rawJson: unknown = JSON.parse(readFileSync(filePath, 'utf8'));
  const validated = SharedKbDatasetSchema.parse(rawJson);

  const seenIds = new Set<string>();
  const seenQuestions = new Set<string>();
  for (const rec of validated) {
    if (seenIds.has(rec.id)) {
      throw new Error(`Duplicate ID in shared-project.kb.json: ${rec.id}`);
    }
    seenIds.add(rec.id);
    const normQ = normalizeText(rec.question);
    if (seenQuestions.has(normQ)) {
      throw new Error(`Duplicate question in shared-project.kb.json: ${rec.id}`);
    }
    seenQuestions.add(normQ);
  }

  sharedKbCache = validated.map((r) => buildSearchEntry(r as unknown as KbRecord));
  return sharedKbCache;
}
