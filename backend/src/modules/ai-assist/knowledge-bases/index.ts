export {
  AssistantIdParamSchema,
  KB_DIFFICULTIES,
  KbAskRequestSchema,
  KbDatasetSchema,
  KbRecordSchema,
  type KbAskRequest,
  type KbCitation,
  type KbDatasetMeta,
  type KbDifficulty,
  type KbRecord,
  type RagAnswerResponse,
  type RagConfidenceBand,
} from './kb.schema.js';

export {
  KB_FILE_SPECS,
  getAllKnowledgeBaseMetas,
  getKnowledgeBaseForAssistant,
  getKnowledgeBaseMeta,
  normalizeText,
  reindexKnowledgeBases,
  tokenizeText,
  type IndexedKbEntry,
  type KbFileSpec,
  type LoadedKbIndex,
} from './kb-store.js';

export {
  askAssistant,
  registerOptionalLlmSynthesisHook,
  retrieveFromAssistantKb,
  type OptionalLlmSynthesisHook,
  type RagSynthesisContext,
  type RetrievalHit,
} from './kb-rag.service.js';
