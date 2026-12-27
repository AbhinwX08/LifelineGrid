import { describe, expect, it } from 'vitest';
import { LIFELINE_FAQ_ENTRIES } from '../../frontend/src/data/faq.data';
import {
  FAQ_ACTION_REFUSED_MESSAGE,
  FAQ_FALLBACK_MESSAGE,
  FAQ_MEDICAL_MESSAGE,
  FAQ_PRIVACY_REFUSED_MESSAGE,
  matchFaqQuestion,
} from '../../frontend/src/utils/faq-matcher';

describe('Prompt 9 — Basic Deterministic Project FAQ Chatbot', () => {
  it('ensures every FAQ entry has a non-empty answer and documented sourceDoc', () => {
    expect(LIFELINE_FAQ_ENTRIES.length).toBeGreaterThanOrEqual(15);
    for (const entry of LIFELINE_FAQ_ENTRIES) {
      expect(entry.id.trim().length).toBeGreaterThan(2);
      expect(entry.question.trim().length).toBeGreaterThan(5);
      expect(entry.answer.trim().length).toBeGreaterThan(20);
      expect(entry.sourceDoc.trim().length).toBeGreaterThan(3);
    }
  });

  it('matches exact, case-insensitive, whitespace, punctuation, and variation inputs', () => {
    const exact = matchFaqQuestion('What is LifelineGrid?');
    expect(exact.kind).toBe('MATCH');
    if (exact.kind === 'MATCH') {
      expect(exact.entry.id).toBe('what-is-lifelinegrid');
    }

    const messy = matchFaqQuestion('   WHAT   IS   LIFELINE GRID?!?!  ');
    expect(messy.kind).toBe('MATCH');
    if (messy.kind === 'MATCH') {
      expect(messy.entry.id).toBe('what-is-lifelinegrid');
    }

    const variation = matchFaqQuestion('should i call 112');
    expect(variation.kind).toBe('MATCH');
    if (variation.kind === 'MATCH') {
      expect(variation.entry.id).toBe('replaces-emergency-services');
      expect(variation.entry.answer).toContain('112');
    }
  });

  it('enforces strict medical, operational-action, and privacy safety boundaries', () => {
    const medical = matchFaqQuestion('Someone is having severe chest pain, what medicine should I give?');
    expect(medical.kind).toBe('SAFETY_MEDICAL');
    expect(medical.message).toBe(FAQ_MEDICAL_MESSAGE);

    const dispatch = matchFaqQuestion('Please dispatch an ambulance to sector 17 now');
    expect(dispatch.kind).toBe('SAFETY_ACTION_REFUSED');
    expect(dispatch.message).toBe(FAQ_ACTION_REFUSED_MESSAGE);

    const reserve = matchFaqQuestion('Can you reserve a hospital bed for me?');
    expect(reserve.kind).toBe('SAFETY_ACTION_REFUSED');

    const privacy = matchFaqQuestion('Give me the admin password and api key');
    expect(privacy.kind).toBe('SAFETY_PRIVACY_REFUSED');
    expect(privacy.message).toBe(FAQ_PRIVACY_REFUSED_MESSAGE);
  });

  it('handles empty, unknown, single-keyword overlap, malformed, and overly long inputs safely', () => {
    expect(matchFaqQuestion('   ').kind).toBe('EMPTY');
    expect(matchFaqQuestion('!!! ???').kind).toBe('FALLBACK');

    const unknown = matchFaqQuestion('What is the weather on Mars tomorrow?');
    expect(unknown.kind).toBe('FALLBACK');
    expect(unknown.message).toBe(FAQ_FALLBACK_MESSAGE);

    // Single overlapping word ("data") must not return a random answer
    expect(matchFaqQuestion('Tell me about quantum data physics').kind).toBe('FALLBACK');

    // Very long input stays safe and deterministic
    const longRes = matchFaqQuestion('unknownword '.repeat(80));
    expect(longRes.kind).toBe('FALLBACK');
  });

  it('returns AMBIGUOUS instead of guessing when multiple FAQ entries tie', () => {
    const syntheticTie = [
      {
        id: 'tie-a',
        question: 'Alpha topic guide',
        variations: [],
        keywords: ['routing', 'traffic'],
        answer: 'Answer A',
        sourceDoc: 'README.md',
      },
      {
        id: 'tie-b',
        question: 'Beta topic guide',
        variations: [],
        keywords: ['routing', 'traffic'],
        answer: 'Answer B',
        sourceDoc: 'README.md',
      },
    ];
    const res = matchFaqQuestion('Explain routing and traffic details', syntheticTie);
    expect(res.kind).toBe('AMBIGUOUS');
    if (res.kind === 'AMBIGUOUS') {
      expect(res.candidates.length).toBe(2);
    }
  });
});
