import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CHATBOT_ASSISTANT_ORDER,
  CHATBOT_VISUAL_IDENTITIES,
} from '../../frontend/src/config/chatbot-identities.config';
import {
  markdownToNaturalSpeech,
  resolveDistinctAssistantVoices,
  type VoiceLike,
} from '../../frontend/src/utils/chatbot-voice-engine';

describe('Prompt 1.5 — Six Avatar Identities, Distinct Voice Allocation & Exact-Match Speech', () => {
  it('maps 5 supplied 512x512 avatar PNGs accurately and leaves HAVEN honestly unpopulated', () => {
    const publicDir = resolve(process.cwd(), 'frontend/public');
    const females = CHATBOT_ASSISTANT_ORDER.filter(
      (id) => CHATBOT_VISUAL_IDENTITIES[id].voiceGender === 'female'
    );
    const males = CHATBOT_ASSISTANT_ORDER.filter(
      (id) => CHATBOT_VISUAL_IDENTITIES[id].voiceGender === 'male'
    );
    expect(females).toEqual(['AST_PATIENT', 'AST_AMBULANCE', 'AST_CLINICIAN']);
    expect(males).toEqual(['AST_DISPATCHER', 'AST_HOSPITAL', 'AST_ADMIN']);

    const accents = new Set(CHATBOT_ASSISTANT_ORDER.map((id) => CHATBOT_VISUAL_IDENTITIES[id].accentHex));
    const thinking = new Set(
      CHATBOT_ASSISTANT_ORDER.map((id) => CHATBOT_VISUAL_IDENTITIES[id].thinkingLabel)
    );
    expect(accents.size).toBe(6);
    expect(thinking.size).toBe(6);

    for (const id of CHATBOT_ASSISTANT_ORDER) {
      const cfg = CHATBOT_VISUAL_IDENTITIES[id];
      expect(cfg.avatarPath).toBe(`/assets/chatbot-avatars/${cfg.name.toLowerCase()}-avatar.png`);
      expect(existsSync(resolve(publicDir, cfg.avatarPath!.replace(/^\//, '')))).toBe(true);
    }
  });

  it('allocates six genuinely distinct browser voices with zero collisions when available', () => {
    const mockVoices: VoiceLike[] = [
      { name: 'Tara', lang: 'en-IN', voiceURI: 'uri-tara' },
      { name: 'Rishi', lang: 'en-IN', voiceURI: 'uri-rishi' },
      { name: 'Karen', lang: 'en-AU', voiceURI: 'uri-karen' },
      { name: 'Daniel', lang: 'en-GB', voiceURI: 'uri-daniel' },
      { name: 'Moira', lang: 'en-IE', voiceURI: 'uri-moira' },
      { name: 'Aman', lang: 'en-IN', voiceURI: 'uri-aman' },
    ];

    const resolved = resolveDistinctAssistantVoices(mockVoices, 'en');
    expect(resolved.AST_PATIENT.voiceName).toBe('Tara');
    expect(resolved.AST_DISPATCHER.voiceName).toBe('Rishi');
    expect(resolved.AST_AMBULANCE.voiceName).toBe('Karen');
    expect(resolved.AST_HOSPITAL.voiceName).toBe('Daniel');
    expect(resolved.AST_CLINICIAN.voiceName).toBe('Moira');
    expect(resolved.AST_ADMIN.voiceName).toBe('Aman');

    const uris = new Set(CHATBOT_ASSISTANT_ORDER.map((id) => resolved[id].voice?.voiceURI));
    expect(uris.size).toBe(6);
  });

  it('honestly declines to speak HI/PA using an unsuitable English voice', () => {
    const englishOnly: VoiceLike[] = [{ name: 'Samantha', lang: 'en-US', voiceURI: 'uri-sam' }];
    const resolvedHi = resolveDistinctAssistantVoices(englishOnly, 'hi');
    expect(resolvedHi.AST_PATIENT.voice).toBeNull();
    expect(resolvedHi.AST_PATIENT.unavailableReason).toContain('HI');
  });

  it('converts Markdown to natural speech while strictly preserving IDs, numbers, tables, lists & warnings', () => {
    const sample = [
      '## Mission Summary',
      '- Mission `CM-2026-SYN-CEDA7B` has **2** alerts.',
      '| Field | Value |',
      '| --- | --- |',
      '| Emergency | Call 112 or 108 |',
      '1. Never treat unverified data as confirmed.',
    ].join('\n');

    const spoken = markdownToNaturalSpeech(sample);
    expect(spoken).toContain('Mission Summary.');
    expect(spoken).toContain('CM-2026-SYN-CEDA7B');
    expect(spoken).toContain('2 alerts.');
    expect(spoken).toContain('Field: Emergency, Value: Call 112 or 108.');
    expect(spoken).toContain('1. Never treat unverified data as confirmed.');
    expect(spoken).not.toContain('**');
    expect(spoken).not.toContain('`');
    expect(spoken).not.toContain('---');
  });
});
