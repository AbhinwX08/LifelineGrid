import {
  CHATBOT_ASSISTANT_ORDER,
  CHATBOT_VISUAL_IDENTITIES,
} from '../config/chatbot-identities.config';
import type { AssistantId, AssistantLanguageCode } from '../services/chatbots.service';

export type AudioPlaybackState =
  | 'idle'
  | 'listening'
  | 'processing'
  | 'generating_audio'
  | 'speaking'
  | 'paused'
  | 'completed'
  | 'cancelled'
  | 'failed';

export interface VoiceLike {
  name: string;
  lang: string;
  voiceURI: string;
  localService?: boolean;
}

export interface ResolvedAssistantVoice<V extends VoiceLike = VoiceLike> {
  assistantId: AssistantId;
  voice: V | null;
  voiceName: string | null;
  lang: string | null;
  distinct: boolean;
  unavailableReason: string | null;
}

const LANGUAGE_PREFIX: Record<AssistantLanguageCode, string> = {
  en: 'en',
  hi: 'hi',
};

const BCP47_TARGET: Record<AssistantLanguageCode, string> = {
  en: 'en-IN',
  hi: 'hi-IN',
};

/**
 * Converts Markdown-formatted assistant text into natural spoken text while STRICTLY
 * preserving the exact written information, numbers, IDs, dates, lists, tables,
 * qualifications, and safety warnings (zero paraphrasing, zero summarizing, zero extras).
 */
export function markdownToNaturalSpeech(markdown: string): string {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const out: string[] = [];

  let headerCells: string[] | null = null;
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      headerCells = null;
      continue;
    }

    // Markdown table divider row (|---|---|)
    if (/^\|?[\s:-]+\|[\s|:-]+\|?$/.test(line)) {
      continue;
    }

    // Markdown table row
    if (line.includes('|') && /^\|.*\|$/.test(line)) {
      const cells = line
        .replace(/^\|/, '')
        .replace(/\|$/, '')
        .split('|')
        .map((c) => stripInlineMarkdown(c.trim()));
      if (!headerCells) {
        headerCells = cells;
        continue;
      }
      const rowText = cells
        .map((cell, idx) => (headerCells?.[idx] ? `${headerCells[idx]}: ${cell}` : cell))
        .join(', ');
      out.push(`${rowText}.`);
      continue;
    }

    headerCells = null;

    // Heading
    const headingMatch = line.match(/^#{1,6}\s+(.*)$/);
    if (headingMatch && headingMatch[1]) {
      const text = stripInlineMarkdown(headingMatch[1]);
      out.push(ensureSentenceEnd(text));
      continue;
    }

    // Bullet item
    const bulletMatch = line.match(/^[-*•]\s+(.*)$/);
    if (bulletMatch && bulletMatch[1]) {
      out.push(ensureSentenceEnd(stripInlineMarkdown(bulletMatch[1])));
      continue;
    }

    // Numbered list item
    const numMatch = line.match(/^(\d+)[.)]\s+(.*)$/);
    if (numMatch && numMatch[1] && numMatch[2]) {
      out.push(`${numMatch[1]}. ${ensureSentenceEnd(stripInlineMarkdown(numMatch[2]))}`);
      continue;
    }

    out.push(ensureSentenceEnd(stripInlineMarkdown(line)));
  }

  return out.join(' ').replace(/\s{2,}/g, ' ').trim();
}

function stripInlineMarkdown(text: string): string {
  return text
    .replace(/\[([^\]]+)\]\((?:https?:\/\/|\/)[^)]+\)/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/_([^_]+)_/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function ensureSentenceEnd(text: string): string {
  if (!text) return '';
  return /[.!?]$/.test(text) ? text : `${text}.`;
}

/**
 * Collision-free allocator mapping all six assistants to SIX GENUINELY DISTINCT voices
 * from the browser's installed SpeechSynthesis voice list.
 * Never simulates distinct voices by only pitch-shifting one shared voice.
 */
export function resolveDistinctAssistantVoices<V extends VoiceLike>(
  availableVoices: readonly V[],
  language: AssistantLanguageCode = 'en'
): Record<AssistantId, ResolvedAssistantVoice<V>> {
  const prefix = LANGUAGE_PREFIX[language];
  const langVoices = availableVoices.filter((v) =>
    v.lang.toLowerCase().startsWith(prefix)
  );

  const usedUris = new Set<string>();
  const result = {} as Record<AssistantId, ResolvedAssistantVoice<V>>;

  for (const id of CHATBOT_ASSISTANT_ORDER) {
    const cfg = CHATBOT_VISUAL_IDENTITIES[id];

    // Honestly refuse to read HI/PA with an unsuitable English voice
    if (language !== 'en' && langVoices.length === 0) {
      result[id] = {
        assistantId: id,
        voice: null,
        voiceName: null,
        lang: null,
        distinct: false,
        unavailableReason: `No ${language.toUpperCase()} voice is installed on this browser. Showing text response instead.`,
      };
      continue;
    }

    const pool = langVoices.length > 0 ? langVoices : [];
    let chosen: V | null = null;

    // 1. Exact/substring match on ordered preferred distinct voice names not yet claimed
    for (const pref of cfg.preferredVoiceNames) {
      const match = pool.find(
        (v) =>
          !usedUris.has(v.voiceURI) &&
          v.name.toLowerCase().includes(pref.toLowerCase())
      );
      if (match) {
        chosen = match;
        break;
      }
    }

    // 2. Fallback to any remaining unused voice in this language
    if (!chosen) {
      chosen = pool.find((v) => !usedUris.has(v.voiceURI)) ?? null;
    }

    if (chosen) {
      usedUris.add(chosen.voiceURI);
      result[id] = {
        assistantId: id,
        voice: chosen,
        voiceName: chosen.name,
        lang: chosen.lang,
        distinct: true,
        unavailableReason: null,
      };
    } else if (pool[0]) {
      result[id] = {
        assistantId: id,
        voice: pool[0],
        voiceName: pool[0].name,
        lang: pool[0].lang,
        distinct: false,
        unavailableReason: 'Fewer than 6 distinct browser voices available for this language.',
      };
    } else {
      result[id] = {
        assistantId: id,
        voice: null,
        voiceName: null,
        lang: null,
        distinct: false,
        unavailableReason: 'Speech synthesis voice unavailable on this device.',
      };
    }
  }

  return result;
}

export function isSpeechSynthesisSupported(): boolean {
  return typeof window !== 'undefined' && typeof window.speechSynthesis !== 'undefined';
}

export function getLoadedBrowserVoices(): SpeechSynthesisVoice[] {
  if (!isSpeechSynthesisSupported()) return [];
  return window.speechSynthesis.getVoices();
}

export function speakAssistantMessage(params: {
  assistantId: AssistantId;
  text: string;
  language: AssistantLanguageCode;
  volume: number;
  onStart?: () => void;
  onEnd?: () => void;
  onError?: (reason: string) => void;
}): { started: boolean; voiceName: string | null; unavailableReason: string | null } {
  if (!isSpeechSynthesisSupported()) {
    const reason = 'Speech playback is not supported in this browser.';
    params.onError?.(reason);
    return { started: false, voiceName: null, unavailableReason: reason };
  }

  window.speechSynthesis.cancel();

  const voices = getLoadedBrowserVoices();
  const allocated = resolveDistinctAssistantVoices(voices, params.language)[params.assistantId];
  const cfg = CHATBOT_VISUAL_IDENTITIES[params.assistantId];

  if (params.language !== 'en' && !allocated.voice) {
    const reason =
      allocated.unavailableReason ??
      `No ${params.language.toUpperCase()} voice available — showing text instead.`;
    params.onError?.(reason);
    return { started: false, voiceName: null, unavailableReason: reason };
  }

  const spokenText = markdownToNaturalSpeech(params.text);
  if (!spokenText) {
    const reason = 'No speakable content found in this response.';
    params.onError?.(reason);
    return { started: false, voiceName: null, unavailableReason: reason };
  }

  const utterance = new SpeechSynthesisUtterance(spokenText);
  utterance.lang = allocated.lang ?? BCP47_TARGET[params.language];
  if (allocated.voice) {
    utterance.voice = allocated.voice;
  }
  utterance.rate = cfg.speechRate;
  utterance.pitch = 1.0; // Natural pitch — differentiation comes from distinct voice identity!
  utterance.volume = Math.min(1, Math.max(0, params.volume));

  utterance.onstart = () => params.onStart?.();
  utterance.onend = () => params.onEnd?.();
  utterance.onerror = (event) => {
    if (event.error === 'interrupted' || event.error === 'canceled') return;
    params.onError?.(`Audio playback error (${event.error}). Text response remains visible.`);
  };

  window.speechSynthesis.speak(utterance);
  return {
    started: true,
    voiceName: allocated.voiceName,
    unavailableReason: allocated.unavailableReason,
  };
}

export function pauseAssistantSpeech(): void {
  if (isSpeechSynthesisSupported() && window.speechSynthesis.speaking) {
    window.speechSynthesis.pause();
  }
}

export function resumeAssistantSpeech(): void {
  if (isSpeechSynthesisSupported() && window.speechSynthesis.paused) {
    window.speechSynthesis.resume();
  }
}

export function stopAssistantSpeech(): void {
  if (isSpeechSynthesisSupported()) {
    window.speechSynthesis.cancel();
  }
}

export function getSpeechLangCode(lang: AssistantLanguageCode): string {
  return BCP47_TARGET[lang];
}
