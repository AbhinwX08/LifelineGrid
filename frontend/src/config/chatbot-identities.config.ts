import type { AssistantId } from '../services/chatbots.service';

export type HeroDecorativeMotif =
  | 'heart'
  | 'radar'
  | 'zap'
  | 'hospital'
  | 'activity'
  | 'shield';

export interface ChatbotVisualThemeConfig {
  assistantId: AssistantId;
  name: string;
  displayName: string;
  dashboardLabel: string;
  avatarPath: string | null;
  avatarAssetName: string;
  avatarMissingNotice: string | null;
  fallbackInitials: string;
  altText: string;
  personalityTagline: string;
  greetingLine: string;
  statusCaption: string;
  heroDecorativeMotif: HeroDecorativeMotif;
  accentHex: string;
  secondaryHex: string;
  glowRgb: string;
  borderGlowHex: string;
  wavePrimaryHex: string;
  waveSecondaryHex: string;
  surfaceTint: string;
  headerGradient: string;
  userBubbleBg: string;
  userBubbleText: string;
  thinkingLabel: string;
  voiceGender: 'female' | 'male';
  voiceLabel: string;
  preferredVoiceNames: readonly string[];
  speechRate: number;
  speakingStyle: string;
}

/**
 * Central visual identity & voice configuration for all six Lifeline Grid AI assistants.
 * Luminous obsidian-navy glassmorphic design language modeled directly on the approved
 * reference image, with subtle hue & motif individualization for each assistant.
 *
 * Security rule: frontend config is ONLY for visual presentation. The authenticated
 * assistant identity, role permissions, and knowledge base are strictly enforced server-side
 * by /api/v1/chatbots/me and /api/v1/chatbots/:assistantId/*.
 */
export const CHATBOT_VISUAL_IDENTITIES: Record<AssistantId, ChatbotVisualThemeConfig> = {
  AST_PATIENT: {
    assistantId: 'AST_PATIENT',
    name: 'MIRA',
    displayName: 'Mira',
    dashboardLabel: 'Patient',
    avatarPath: '/assets/chatbot-avatars/mira-avatar.png',
    avatarAssetName: 'mira-avatar.png',
    avatarMissingNotice: null,
    fallbackInitials: 'MR',
    altText: 'Portrait of MIRA, the LIFELINE GRID patient assistant.',
    personalityTagline: 'Compassionate · Reassuring · Clear',
    greetingLine: 'Hi there!',
    statusCaption: 'Always here to help!',
    heroDecorativeMotif: 'heart',
    accentHex: '#38bdf8',
    secondaryHex: '#2dd4bf',
    glowRgb: '44, 212, 255',
    borderGlowHex: '#43d4ff',
    wavePrimaryHex: '#0c7794',
    waveSecondaryHex: '#15c0e8',
    surfaceTint: 'rgba(56, 189, 248, 0.10)',
    headerGradient:
      'linear-gradient(180deg, rgba(16,66,96,0.68) 0%, rgba(7,30,50,0.88) 100%)',
    userBubbleBg: 'linear-gradient(135deg, #27d3f3 0%, #38bdf8 100%)',
    userBubbleText: '#031524',
    thinkingLabel: 'MIRA is preparing a clear response…',
    voiceGender: 'female',
    voiceLabel: 'Warm Feminine Voice',
    preferredVoiceNames: ['Tara', 'Microsoft Neerja', 'Google UK English Female', 'Moira', 'Samantha'],
    speechRate: 0.94,
    speakingStyle: 'Warm, gentle, calm conversational delivery.',
  },
  AST_DISPATCHER: {
    assistantId: 'AST_DISPATCHER',
    name: 'VECTOR',
    displayName: 'Vector',
    dashboardLabel: 'Dispatcher',
    avatarPath: '/assets/chatbot-avatars/vector-avatar.png',
    avatarAssetName: 'vector-avatar.png',
    avatarMissingNotice: null,
    fallbackInitials: 'VC',
    altText: 'Portrait of VECTOR, the LIFELINE GRID dispatcher assistant.',
    personalityTagline: 'Analytical · Precise · Composed',
    greetingLine: 'Ops online.',
    statusCaption: 'Coordination ready',
    heroDecorativeMotif: 'radar',
    accentHex: '#27e8f2',
    secondaryHex: '#3b82f6',
    glowRgb: '39, 232, 242',
    borderGlowHex: '#35e8f2',
    wavePrimaryHex: '#0d5e87',
    waveSecondaryHex: '#22d3ee',
    surfaceTint: 'rgba(39, 232, 242, 0.09)',
    headerGradient:
      'linear-gradient(180deg, rgba(12,60,92,0.72) 0%, rgba(5,24,42,0.90) 100%)',
    userBubbleBg: 'linear-gradient(135deg, #27e8f2 0%, #38bdf8 100%)',
    userBubbleText: '#031320',
    thinkingLabel: 'VECTOR is analysing your question…',
    voiceGender: 'male',
    voiceLabel: 'Composed Masculine Voice',
    preferredVoiceNames: ['Rishi', 'Microsoft Prabhat', 'Google UK English Male', 'Daniel', 'Fred'],
    speechRate: 1.0,
    speakingStyle: 'Structured, analytical, clear enunciation.',
  },
  AST_AMBULANCE: {
    assistantId: 'AST_AMBULANCE',
    name: 'RELAY',
    displayName: 'Relay',
    dashboardLabel: 'Ambulance Crew',
    avatarPath: '/assets/chatbot-avatars/relay-avatar.png',
    avatarAssetName: 'relay-avatar.png',
    avatarMissingNotice: null,
    fallbackInitials: 'RL',
    altText: 'Portrait of RELAY, the LIFELINE GRID ambulance crew assistant.',
    personalityTagline: 'Direct · Practical · Dependable',
    greetingLine: 'Copy, crew!',
    statusCaption: 'Field radio standby',
    heroDecorativeMotif: 'zap',
    accentHex: '#14b8a6',
    secondaryHex: '#0ea5e9',
    glowRgb: '20, 210, 195',
    borderGlowHex: '#2dd4bf',
    wavePrimaryHex: '#0b6d6c',
    waveSecondaryHex: '#1cd2c2',
    surfaceTint: 'rgba(20, 184, 166, 0.10)',
    headerGradient:
      'linear-gradient(180deg, rgba(11,68,72,0.70) 0%, rgba(5,26,40,0.90) 100%)',
    userBubbleBg: 'linear-gradient(135deg, #2dd4bf 0%, #0ea5e9 100%)',
    userBubbleText: '#031821',
    thinkingLabel: 'RELAY is checking crew workflow guidance…',
    voiceGender: 'female',
    voiceLabel: 'Energetic Feminine Voice',
    preferredVoiceNames: ['Karen', 'Microsoft Aria', 'Google US English', 'Tessa', 'Samantha'],
    speechRate: 1.06,
    speakingStyle: 'Alert, brisk, concise and practical.',
  },
  AST_HOSPITAL: {
    assistantId: 'AST_HOSPITAL',
    name: 'HAVEN',
    displayName: 'Haven',
    dashboardLabel: 'Hospital',
    avatarPath: '/assets/chatbot-avatars/haven-avatar.png',
    avatarAssetName: 'haven-avatar.png',
    avatarMissingNotice: null,
    fallbackInitials: 'HV',
    altText: 'Portrait of HAVEN, the LIFELINE GRID hospital assistant.',
    personalityTagline: 'Professional · Organised · Calm',
    greetingLine: 'Hello!',
    statusCaption: 'Referral desk ready',
    heroDecorativeMotif: 'hospital',
    accentHex: '#60a5fa',
    secondaryHex: '#cbd5e1',
    glowRgb: '96, 175, 255',
    borderGlowHex: '#60b0ff',
    wavePrimaryHex: '#184e8d',
    waveSecondaryHex: '#5ca9ff',
    surfaceTint: 'rgba(96, 165, 250, 0.10)',
    headerGradient:
      'linear-gradient(180deg, rgba(22,58,108,0.68) 0%, rgba(6,24,44,0.90) 100%)',
    userBubbleBg: 'linear-gradient(135deg, #60a5fa 0%, #93c5fd 100%)',
    userBubbleText: '#041428',
    thinkingLabel: 'HAVEN is reviewing referral documentation…',
    voiceGender: 'male',
    voiceLabel: 'Mature Masculine Voice',
    preferredVoiceNames: ['Daniel', 'Microsoft George', 'Microsoft Guy', 'Google UK English Male', 'Aman'],
    speechRate: 0.96,
    speakingStyle: 'Measured, calm, polished professional delivery.',
  },
  AST_CLINICIAN: {
    assistantId: 'AST_CLINICIAN',
    name: 'CLARITY',
    displayName: 'Clarity',
    dashboardLabel: 'Clinician',
    avatarPath: '/assets/chatbot-avatars/clarity-avatar.png',
    avatarAssetName: 'clarity-avatar.png',
    avatarMissingNotice: null,
    fallbackInitials: 'CL',
    altText: 'Portrait of CLARITY, the LIFELINE GRID clinician assistant.',
    personalityTagline: 'Evidence-Conscious · Thoughtful · Precise',
    greetingLine: 'Hello!',
    statusCaption: 'Provenance first',
    heroDecorativeMotif: 'activity',
    accentHex: '#67e8f9',
    secondaryHex: '#cbd5e1',
    glowRgb: '103, 232, 249',
    borderGlowHex: '#67e8f9',
    wavePrimaryHex: '#155c78',
    waveSecondaryHex: '#67e8f9',
    surfaceTint: 'rgba(103, 232, 249, 0.09)',
    headerGradient:
      'linear-gradient(180deg, rgba(16,62,84,0.68) 0%, rgba(6,25,42,0.90) 100%)',
    userBubbleBg: 'linear-gradient(135deg, #67e8f9 0%, #cbd5e1 100%)',
    userBubbleText: '#041522',
    thinkingLabel: 'CLARITY is checking documented evidence…',
    voiceGender: 'female',
    voiceLabel: 'Articulate Feminine Voice',
    preferredVoiceNames: ['Moira', 'Tessa', 'Microsoft Libby', 'Microsoft Jenny', 'Samantha'],
    speechRate: 0.95,
    speakingStyle: 'Articulate, deliberate, measured clinical clarity.',
  },
  AST_ADMIN: {
    assistantId: 'AST_ADMIN',
    name: 'SENTINEL',
    displayName: 'Sentinel',
    dashboardLabel: 'Admin',
    avatarPath: '/assets/chatbot-avatars/sentinel-avatar.png',
    avatarAssetName: 'sentinel-avatar.png',
    avatarMissingNotice: null,
    fallbackInitials: 'SN',
    altText: 'Portrait of SENTINEL, the LIFELINE GRID admin assistant.',
    personalityTagline: 'Structured · Security-Conscious · Reliable',
    greetingLine: 'Ready.',
    statusCaption: 'Governance active',
    heroDecorativeMotif: 'shield',
    accentHex: '#94a3b8',
    secondaryHex: '#22d3ee',
    glowRgb: '125, 196, 224',
    borderGlowHex: '#5cc4e8',
    wavePrimaryHex: '#1f4a66',
    waveSecondaryHex: '#38bdd8',
    surfaceTint: 'rgba(148, 163, 184, 0.10)',
    headerGradient:
      'linear-gradient(180deg, rgba(26,48,68,0.74) 0%, rgba(5,18,32,0.92) 100%)',
    userBubbleBg: 'linear-gradient(135deg, #cbd5e1 0%, #67e8f9 100%)',
    userBubbleText: '#04111e',
    thinkingLabel: 'SENTINEL is verifying governance guidance…',
    voiceGender: 'male',
    voiceLabel: 'Deep Authoritative Voice',
    preferredVoiceNames: ['Aman', 'Microsoft Ryan', 'Microsoft David', 'Ralph', 'Daniel'],
    speechRate: 0.92,
    speakingStyle: 'Deep, mature, deliberate and authoritative.',
  },
};

export const CHATBOT_ASSISTANT_ORDER: readonly AssistantId[] = [
  'AST_PATIENT',
  'AST_DISPATCHER',
  'AST_AMBULANCE',
  'AST_HOSPITAL',
  'AST_CLINICIAN',
  'AST_ADMIN',
] as const;

export function getChatbotVisualIdentity(assistantId: AssistantId): ChatbotVisualThemeConfig {
  return CHATBOT_VISUAL_IDENTITIES[assistantId];
}
