import { getBcp47ForLanguage, type SupportedLanguage } from '../i18n/messages';

export type SpeechProviderKind = 'BROWSER_LOCAL_WEB_SPEECH' | 'UNCONFIGURED';

export interface TranscriptRecord {
  /** Exact raw recognized transcript — NEVER silently overwritten by edits or translations. */
  originalTranscript: string;
  editedTranscript: string;
  detectedLanguage: SupportedLanguage;
  provider: SpeechProviderKind;
  capturedAt: string;
  /** Confidence stays null when provider does not supply calibrated confidence. */
  providerConfidence: number | null;
  status: 'DRAFT' | 'CONFIRMED' | 'ERROR' | 'UNAVAILABLE';
  userConfirmed: boolean;
  /** Raw audio is NEVER stored or uploaded. */
  audioRetained: false;
}

export interface SpeechRecognitionCtor {
  new (): {
    lang: string;
    interimResults: boolean;
    continuous: boolean;
    maxAlternatives: number;
    onresult: ((ev: { results: ArrayLike<{ 0?: { transcript?: string; confidence?: number } }> }) => void) | null;
    onerror: ((ev: { error?: string }) => void) | null;
    onend: (() => void) | null;
    start(): void;
    stop(): void;
    abort(): void;
  };
}

export function getBrowserSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as Record<string, unknown>;
  const ctor = w['SpeechRecognition'] ?? w['webkitSpeechRecognition'];
  return typeof ctor === 'function' ? (ctor as SpeechRecognitionCtor) : null;
}

export function isSpeechSynthesisSupported(): boolean {
  return typeof window !== 'undefined' && typeof window.speechSynthesis !== 'undefined';
}

export function createDraftTranscript(input: {
  rawTranscript: string;
  language: SupportedLanguage;
  providerConfidence?: number | null;
  provider?: SpeechProviderKind;
  nowIso?: string;
}): TranscriptRecord {
  const cleaned = input.rawTranscript.trim();
  return {
    originalTranscript: cleaned,
    editedTranscript: cleaned,
    detectedLanguage: input.language,
    provider: input.provider ?? 'BROWSER_LOCAL_WEB_SPEECH',
    capturedAt: input.nowIso ?? new Date().toISOString(),
    providerConfidence:
      typeof input.providerConfidence === 'number' &&
      Number.isFinite(input.providerConfidence) &&
      input.providerConfidence >= 0 &&
      input.providerConfidence <= 1
        ? input.providerConfidence
        : null,
    status: cleaned ? 'DRAFT' : 'ERROR',
    userConfirmed: false,
    audioRetained: false,
  };
}

export function confirmTranscript(
  record: TranscriptRecord,
  editedText: string
): TranscriptRecord {
  return {
    ...record,
    // Always preserve the original unedited transcript!
    originalTranscript: record.originalTranscript,
    editedTranscript: editedText.trim(),
    status: 'CONFIRMED',
    userConfirmed: true,
  };
}

const SENSITIVE_SPEECH_PATTERNS = [
  /\b(password|token|secret|api\s*key|jwt|lg_ref_|lg_fam_|otp|diagnosis|prescription|dosage)\b/i,
];

/**
 * Prevents accidentally speaking secrets, tokens, or sensitive clinical details aloud
 * on shared emergency devices.
 */
export function isSafeToSpeak(text: string): boolean {
  if (!text || !text.trim()) return false;
  return !SENSITIVE_SPEECH_PATTERNS.some((re) => re.test(text));
}

export function speakSafeStatus(
  text: string,
  language: SupportedLanguage,
  onEnd?: () => void
): { started: boolean; reason?: string } {
  if (!isSafeToSpeak(text)) {
    return {
      started: false,
      reason: 'Blocked: sensitive clinical or credential text is not spoken aloud.',
    };
  }
  if (!isSpeechSynthesisSupported()) {
    return { started: false, reason: 'Speech synthesis is not supported in this browser.' };
  }
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = getBcp47ForLanguage(language);
    utterance.rate = 0.95;
    if (onEnd) {
      utterance.onend = onEnd;
      utterance.onerror = onEnd;
    }
    window.speechSynthesis.speak(utterance);
    return { started: true };
  } catch {
    return { started: false, reason: 'Unable to play spoken status in this browser.' };
  }
}

export function stopSpeech(): void {
  if (!isSpeechSynthesisSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // Ignore stop errors safely
  }
}
