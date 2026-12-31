import type { UserRole, WorkspaceType } from '../../../common/types/roles.js';

export const ASSISTANT_IDS = [
  'AST_PATIENT',
  'AST_DISPATCHER',
  'AST_AMBULANCE',
  'AST_HOSPITAL',
  'AST_CLINICIAN',
  'AST_ADMIN',
] as const;

export type AssistantId = (typeof ASSISTANT_IDS)[number];

export const ASSISTANT_NAMES = [
  'MIRA',
  'VECTOR',
  'RELAY',
  'HAVEN',
  'CLARITY',
  'SENTINEL',
] as const;

export type AssistantName = (typeof ASSISTANT_NAMES)[number];

export const ASSISTANT_LANGUAGE_CODES = ['en', 'hi'] as const;
export type AssistantLanguageCode = (typeof ASSISTANT_LANGUAGE_CODES)[number];

export type LocalizedText = Record<AssistantLanguageCode, string>;

export type VoiceGenderCategory = 'female' | 'male';

export interface AvatarConfig {
  /** Supplied PNG path under /assets/chatbot-avatars/ or null when missing/pending. */
  assetPath: string | null;
  assetStatus: 'AWAITING_OWNER_SCREENSHOT' | 'ATTACHED';
  fallbackInitials: string;
  themeAccentHex: string;
  altText: string;
  displayShape: 'circle' | 'rounded-square';
}

export interface VoiceConfigSpec {
  /** Zero-cost browser Web Speech API synthesis using 6 genuinely distinct voices. */
  enabled: boolean;
  provider: 'browser_web_speech' | 'unconfigured';
  voiceSlotId: string;
  voiceGender: VoiceGenderCategory;
  /** Ordered preference list of distinct real voice names across macOS, Windows, Edge, and Chrome. */
  preferredVoiceNames: readonly string[];
  speakingStyle: string;
  compatibleLanguages: readonly string[];
  speechRate: number;
  captionsDefaultOn: true;
}

/** Backwards-compatible alias kept for Prompt 1.2–1.4 consumers. */
export type VoiceConfigPlaceholder = VoiceConfigSpec;

export interface PersonalitySpec {
  archetype: string;
  primaryTraits: readonly string[];
  secondaryTraits: readonly string[];
  formality: 'warm-accessible' | 'calm-analytical' | 'concise-operational' | 'structured-clinical' | 'systematic-security';
  averageResponseLength: 'short-reassuring' | 'compact-structured' | 'ultra-concise' | 'measured-evidence-led' | 'systematic-thorough';
  formattingStyle: string;
  toneSummary: string;
  acknowledgementExamples: readonly string[];
  closingStyle: string;
  clarifyingStyle: string;
}

export interface AccessibilityConfig {
  captionsDefaultOn: true;
  textFallbackMandatory: true;
  keyboardShortcutHint: string;
  respectReducedMotion: true;
}

export interface AssistantIdentityRecord {
  assistantId: AssistantId;
  name: AssistantName;
  dashboardId: WorkspaceType;
  allowedRoles: readonly UserRole[];
  knowledgeBaseId: string;
  route: string;
  roleTitle: string;
  shortDescription: string;
  primaryLanguage: 'en-IN';
  supportedLanguages: readonly AssistantLanguageCode[];
  personality: PersonalitySpec;
  welcomeMessage: LocalizedText;
  firstTimeIntroduction: string;
  starterQuestions: readonly string[];
  permittedScope: readonly string[];
  prohibitedScope: readonly string[];
  uncertaintyResponse: string;
  unavailableFeatureResponse: string;
  errorResponse: string;
  terminology: readonly string[];
  visualIdentityDirection: string;
  avatarConfig: AvatarConfig;
  voiceConfig: VoiceConfigSpec;
  accessibilityConfig: AccessibilityConfig;
  /** Strictly server-side only — NEVER include in public/frontend responses. */
  systemPromptBlueprint: string;
  enabled: boolean;
}

/** Safe subset exposed to authenticated frontend workspaces (strips internal system prompts). */
export interface PublicAssistantProfile {
  assistantId: AssistantId;
  name: AssistantName;
  dashboardId: WorkspaceType;
  knowledgeBaseId: string;
  route: string;
  roleTitle: string;
  shortDescription: string;
  primaryLanguage: 'en-IN';
  supportedLanguages: readonly AssistantLanguageCode[];
  welcomeMessage: LocalizedText;
  firstTimeIntroduction: string;
  starterQuestions: readonly string[];
  avatarConfig: AvatarConfig;
  voiceConfig: VoiceConfigSpec;
  accessibilityConfig: AccessibilityConfig;
  enabled: boolean;
}
