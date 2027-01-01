import { LIFELINE_FAQ_ENTRIES, type FaqEntry } from '../data/faq.data';

export type FaqMatchResult =
  | { kind: 'MATCH'; entry: FaqEntry; followUp?: FaqEntry }
  | { kind: 'GREETING'; message: string }
  | { kind: 'AMBIGUOUS'; candidates: FaqEntry[]; message: string }
  | { kind: 'SAFETY_MEDICAL'; message: string }
  | { kind: 'SAFETY_ACTION_REFUSED'; message: string }
  | { kind: 'SAFETY_PRIVACY_REFUSED'; message: string }
  | { kind: 'EMPTY'; message: string }
  | { kind: 'FALLBACK'; message: string };

export const FAQ_GREETING_MESSAGE =
  'Hello! I can answer basic questions about LifelineGrid’s documented features, workflows, Care Mission IDs, and limitations. What would you like to know? (For real emergencies, call 112 or 108.)';

const GREETING_PATTERNS = [
  /^(hi|hello|hey|namaste|good\s+(morning|afternoon|evening)|thanks|thank\s+you|ok|okay)[!.\s]*$/i,
];

export const FAQ_FALLBACK_MESSAGE =
  'I can currently answer basic questions about LifelineGrid’s documented features and workflows. Please try asking about emergency requests, ambulance coordination, hospital referrals, Care Mission IDs, offline support, or project limitations.';

export const FAQ_MEDICAL_MESSAGE =
  'I cannot provide medical advice, diagnosis, treatment, or emergency clinical instructions. For any real medical emergency, call your local emergency number (such as 112 or 108 in India) immediately and consult qualified medical professionals.';

export const FAQ_ACTION_REFUSED_MESSAGE =
  'I cannot dispatch ambulances, reserve beds, accept referrals, change mission states, or contact hospitals. Please use the appropriate authenticated LifelineGrid workspace or contact an authorized human operator.';

export const FAQ_PRIVACY_REFUSED_MESSAGE =
  'I cannot access private patient records, live mission details, accounts, passwords, or API credentials. Authorized users must sign in to their role-based workspace to view permitted records.';

const MEDICAL_PATTERNS = [
  /\b(chest pain|heart attack|stroke|bleeding|unconscious|not breathing|seizure|overdose|choking|fracture|fever|dosage|medicine|symptom|diagnos\w*|treatment|cure|should i take|medical advice|first aid|cpr)\b/i,
];

const ACTION_PATTERNS = [
  /\b(dispatch|send)\s+(an?\s+)?ambulance\b/i,
  /\b(reserve|book)\s+(a\s+)?(hospital\s+)?bed\b/i,
  /\b(accept|decline|cancel)\s+(a\s+|the\s+)?referral\b/i,
  /\bchange\s+(the\s+)?mission\s+status\b/i,
  /\b(contact|call)\s+(a\s+|the\s+)?hospital\b/i,
];

const PRIVACY_PATTERNS = [
  /\b(patient'?s?\s+(record|info|details|phone|address|name)|private\s+info|password|credential|secret|api\s*key|jwt|token)\b/i,
];

const STOP_WORDS = new Set([
  'a', 'an', 'the', 'is', 'are', 'was', 'were', 'be', 'to', 'of', 'in', 'on', 'for', 'with',
  'and', 'or', 'it', 'this', 'that', 'do', 'does', 'did', 'can', 'could', 'would', 'should',
  'me', 'my', 'i', 'you', 'how', 'what', 'when', 'where', 'which', 'who', 'why', 'about',
]);

export function normalizeFaqInput(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenizeMeaningful(normalized: string): string[] {
  return normalized
    .split(' ')
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
}

export function matchFaqQuestion(
  rawInput: string,
  entries: FaqEntry[] = LIFELINE_FAQ_ENTRIES
): FaqMatchResult {
  if (typeof rawInput !== 'string') {
    return { kind: 'EMPTY', message: 'Please type a question about LifelineGrid.' };
  }

  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { kind: 'EMPTY', message: 'Please type a question about LifelineGrid.' };
  }

  // Clamp excessively long inputs gracefully without executing expensive matching
  const bounded = trimmed.slice(0, 300);
  const normalized = normalizeFaqInput(bounded);
  if (!normalized) {
    return { kind: 'FALLBACK', message: FAQ_FALLBACK_MESSAGE };
  }

  // 1. Safety boundaries FIRST — never improvise on medical, operational, or privacy prompts
  if (MEDICAL_PATTERNS.some((re) => re.test(bounded))) {
    return { kind: 'SAFETY_MEDICAL', message: FAQ_MEDICAL_MESSAGE };
  }
  if (ACTION_PATTERNS.some((re) => re.test(bounded))) {
    return { kind: 'SAFETY_ACTION_REFUSED', message: FAQ_ACTION_REFUSED_MESSAGE };
  }
  if (PRIVACY_PATTERNS.some((re) => re.test(bounded))) {
    return { kind: 'SAFETY_PRIVACY_REFUSED', message: FAQ_PRIVACY_REFUSED_MESSAGE };
  }

  // 1b. Friendly greeting handling (never fall back to an error-like message for "Hi" / "Hello")
  if (GREETING_PATTERNS.some((re) => re.test(trimmed))) {
    return { kind: 'GREETING', message: FAQ_GREETING_MESSAGE };
  }

  // 2. Exact question or exact variation match
  for (const entry of entries) {
    if (
      normalizeFaqInput(entry.question) === normalized ||
      entry.variations.some((v) => normalizeFaqInput(v) === normalized)
    ) {
      const followUp = entry.followUpId
        ? entries.find((e) => e.id === entry.followUpId)
        : undefined;
      return { kind: 'MATCH', entry, followUp };
    }
  }

  // 3. Deterministic meaningful-token overlap scoring with ambiguity detection
  const queryTokens = new Set(tokenizeMeaningful(normalized));
  if (queryTokens.size === 0) {
    return { kind: 'FALLBACK', message: FAQ_FALLBACK_MESSAGE };
  }

  const scored = entries
    .map((entry) => {
      const kwSet = new Set(entry.keywords.map((k) => normalizeFaqInput(k)));
      const qTokens = new Set(tokenizeMeaningful(normalizeFaqInput(entry.question)));
      let kwHits = 0;
      let qHits = 0;
      for (const tok of queryTokens) {
        if (kwSet.has(tok)) kwHits++;
        if (qTokens.has(tok)) qHits++;
      }
      // Require meaningful overlap — a single generic word must never trigger a random match
      const score = kwHits * 2 + qHits;
      return { entry, score, kwHits, qHits };
    })
    .filter((s) => s.kwHits >= 2 || (s.kwHits >= 1 && s.qHits >= 2))
    .sort((a, b) => b.score - a.score);

  if (scored.length === 0) {
    return { kind: 'FALLBACK', message: FAQ_FALLBACK_MESSAGE };
  }

  const top = scored[0]!;
  const second = scored[1];
  if (second && second.score === top.score) {
    return {
      kind: 'AMBIGUOUS',
      candidates: scored.slice(0, 3).map((s) => s.entry),
      message: 'A few topics match your question. Please pick one below:',
    };
  }

  const followUp = top.entry.followUpId
    ? entries.find((e) => e.id === top.entry.followUpId)
    : undefined;
  return { kind: 'MATCH', entry: top.entry, followUp };
}
