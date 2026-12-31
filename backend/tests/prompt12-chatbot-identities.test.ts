import { describe, expect, it } from 'vitest';
import {
  ASSISTANT_IDS,
  ASSISTANT_NAMES,
  ASSISTANT_REGISTRY,
  GLOBAL_LIFELINE_SAFETY_RULES,
  getAssistantById,
  getAssistantForDashboard,
  getAuthorizedAssistantsForRole,
  toPublicAssistantProfile,
} from '../src/modules/ai-assist/identities/index.js';
import { USER_ROLES, WORKSPACE_TYPES } from '../src/common/types/roles.js';

describe('Prompt 1.2 — Six Unique Lifeline Grid AI Assistant Identities', () => {
  it('defines exactly six unique assistants matching fixed names, dashboards, and isolated KBs', () => {
    expect(ASSISTANT_REGISTRY).toHaveLength(6);
    expect(ASSISTANT_REGISTRY.map((a) => a.assistantId)).toEqual([...ASSISTANT_IDS]);
    expect(ASSISTANT_REGISTRY.map((a) => a.name)).toEqual([
      'MIRA',
      'VECTOR',
      'RELAY',
      'HAVEN',
      'CLARITY',
      'SENTINEL',
    ]);
    expect([...ASSISTANT_NAMES]).toEqual(['MIRA', 'VECTOR', 'RELAY', 'HAVEN', 'CLARITY', 'SENTINEL']);

    const dashboards = new Set(ASSISTANT_REGISTRY.map((a) => a.dashboardId));
    const kbs = new Set(ASSISTANT_REGISTRY.map((a) => a.knowledgeBaseId));
    const accents = new Set(ASSISTANT_REGISTRY.map((a) => a.avatarConfig.themeAccentHex));
    const welcomes = new Set(ASSISTANT_REGISTRY.map((a) => a.welcomeMessage.en));

    expect(dashboards.size).toBe(6);
    expect(kbs.size).toBe(6);
    expect(accents.size).toBe(6);
    expect(welcomes.size).toBe(6);

    for (const ws of WORKSPACE_TYPES) {
      expect(getAssistantForDashboard(ws)).not.toBeNull();
    }
  });

  it('gives each assistant a distinct system prompt containing global safety rules and its exact identity', () => {
    const prompts = new Set(ASSISTANT_REGISTRY.map((a) => a.systemPromptBlueprint));
    expect(prompts.size).toBe(6);

    for (const assistant of ASSISTANT_REGISTRY) {
      expect(assistant.systemPromptBlueprint).toContain(GLOBAL_LIFELINE_SAFETY_RULES);
      expect(assistant.systemPromptBlueprint).toContain(`NAME: ${assistant.name}`);
      expect(assistant.systemPromptBlueprint).toContain(assistant.knowledgeBaseId);
      expect(assistant.starterQuestions.length).toBeGreaterThanOrEqual(5);
      expect(assistant.welcomeMessage.en).toContain(assistant.name);
      expect(assistant.welcomeMessage.hi).toContain(assistant.name);
      expect(assistant.supportedLanguages).toEqual(['en', 'hi']);
    }
  });

  it('strictly isolates authorized assistant lookup per role', () => {
    for (const role of USER_ROLES) {
      const authorized = getAuthorizedAssistantsForRole(role);
      expect(authorized).toHaveLength(1);
      expect(authorized[0]!.allowedRoles).toContain(role);
    }

    expect(getAssistantById('AST_PATIENT')?.name).toBe('MIRA');
    expect(getAssistantById('AST_DISPATCHER')?.name).toBe('VECTOR');
    expect(getAssistantById('AST_AMBULANCE')?.name).toBe('RELAY');
    expect(getAssistantById('AST_HOSPITAL')?.name).toBe('HAVEN');
    expect(getAssistantById('AST_CLINICIAN')?.name).toBe('CLARITY');
    expect(getAssistantById('AST_ADMIN')?.name).toBe('SENTINEL');
  });

  it('strips internal system prompt and server-only scope fields from public profiles', () => {
    for (const assistant of ASSISTANT_REGISTRY) {
      const pub = toPublicAssistantProfile(assistant);
      expect(pub).not.toHaveProperty('systemPromptBlueprint');
      expect(pub).not.toHaveProperty('permittedScope');
      expect(pub).not.toHaveProperty('prohibitedScope');
      expect(pub).not.toHaveProperty('allowedRoles');
      expect(pub.name).toBe(assistant.name);
      expect(pub.knowledgeBaseId).toBe(assistant.knowledgeBaseId);
    }
  });

  it('configures 3 female + 3 male distinct browser voice identities and attaches 5 supplied portraits (HAVEN pending)', () => {
    const females = ASSISTANT_REGISTRY.filter((a) => a.voiceConfig.voiceGender === 'female');
    const males = ASSISTANT_REGISTRY.filter((a) => a.voiceConfig.voiceGender === 'male');
    const voiceSlots = new Set(ASSISTANT_REGISTRY.map((a) => a.voiceConfig.voiceSlotId));
    const primaryVoices = new Set(ASSISTANT_REGISTRY.map((a) => a.voiceConfig.preferredVoiceNames[0]));

    expect(females.map((a) => a.name).sort()).toEqual(['CLARITY', 'MIRA', 'RELAY']);
    expect(males.map((a) => a.name).sort()).toEqual(['HAVEN', 'SENTINEL', 'VECTOR']);
    expect(voiceSlots.size).toBe(6);
    expect(primaryVoices.size).toBe(6);

    for (const assistant of ASSISTANT_REGISTRY) {
      expect(assistant.voiceConfig.enabled).toBe(true);
      expect(assistant.voiceConfig.provider).toBe('browser_web_speech');
      expect(assistant.voiceConfig.captionsDefaultOn).toBe(true);
      expect(assistant.avatarConfig.assetPath).toBe(`/assets/chatbot-avatars/${assistant.name.toLowerCase()}-avatar.png`);
      expect(assistant.avatarConfig.assetStatus).toBe('ATTACHED');
    }
  });
});
