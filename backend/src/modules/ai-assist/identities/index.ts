export {
  ASSISTANT_IDS,
  ASSISTANT_LANGUAGE_CODES,
  ASSISTANT_NAMES,
  type AccessibilityConfig,
  type AssistantId,
  type AssistantIdentityRecord,
  type AssistantLanguageCode,
  type AssistantName,
  type AvatarConfig,
  type LocalizedText,
  type PersonalitySpec,
  type PublicAssistantProfile,
  type VoiceConfigPlaceholder,
  type VoiceGenderCategory,
} from './identity.types.js';

export { GLOBAL_LIFELINE_SAFETY_RULES } from './global-safety-rules.js';

export {
  ASSISTANT_SYSTEM_PROMPTS,
  CLARITY_SYSTEM_PROMPT,
  HAVEN_SYSTEM_PROMPT,
  MIRA_SYSTEM_PROMPT,
  RELAY_SYSTEM_PROMPT,
  SENTINEL_SYSTEM_PROMPT,
  VECTOR_SYSTEM_PROMPT,
} from './system-prompts.js';

export {
  ASSISTANT_REGISTRY,
  getAssistantById,
  getAssistantForDashboard,
  getAuthorizedAssistantsForRole,
  toPublicAssistantProfile,
} from './assistant-registry.js';
