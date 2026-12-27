import { describe, expect, it } from 'vitest';
import {
  SUPPORTED_LANGUAGES,
  TRANSLATION_CATALOG,
  getBcp47ForLanguage,
  normalizeLanguage,
  translate,
} from '../../frontend/src/i18n/messages';
import {
  confirmTranscript,
  createDraftTranscript,
  isSafeToSpeak,
} from '../../frontend/src/utils/voice-accessibility';

describe('Prompt 13 — Voice Assistance, Multilingual Catalog & Speech Accessibility', () => {
  it('provides complete en, hi, pa translation catalogs with safe English fallback and non-translation of codes', () => {
    expect(SUPPORTED_LANGUAGES.map((l) => l.code)).toEqual(['en', 'hi', 'pa']);
    const enKeys = Object.keys(TRANSLATION_CATALOG.en).sort();
    expect(Object.keys(TRANSLATION_CATALOG.hi).sort()).toEqual(enKeys);
    expect(Object.keys(TRANSLATION_CATALOG.pa).sort()).toEqual(enKeys);

    expect(normalizeLanguage('hi-IN')).toBe('hi');
    expect(normalizeLanguage('pa-Guru')).toBe('pa');
    expect(normalizeLanguage('fr-FR')).toBe('en'); // unsupported safely falls back to default en
    expect(getBcp47ForLanguage('hi')).toBe('hi-IN');

    // Missing key returns key verbatim rather than inventing text
    expect(translate('hi', 'CM-2026-0001')).toBe('CM-2026-0001');
    // Authoritative stale location phrasing never claims ambulance is arriving
    expect(translate('en', 'status.STALE_LOCATION')).toContain('not available');
    // Non-English languages clearly flagged unverified
    expect(
      SUPPORTED_LANGUAGES.find((l) => l.code === 'hi')?.reviewStatus
    ).toBe('DRAFT_UNVERIFIED_CLINICAL');
    expect(
      SUPPORTED_LANGUAGES.find((l) => l.code === 'pa')?.reviewStatus
    ).toBe('DRAFT_UNVERIFIED_CLINICAL');
  });

  it('preserves original transcript separately from edits, never retains audio, and never invents confidence', () => {
    const empty = createDraftTranscript({ rawTranscript: '   ', language: 'en' });
    expect(empty.status).toBe('ERROR');
    expect(empty.userConfirmed).toBe(false);
    expect(empty.audioRetained).toBe(false);
    expect(empty.providerConfidence).toBeNull();

    const draft = createDraftTranscript({
      rawTranscript: 'Near bus stand not breathing',
      language: 'en',
      providerConfidence: 1.5, // invalid out-of-range confidence rejected -> null
    });
    expect(draft.status).toBe('DRAFT');
    expect(draft.userConfirmed).toBe(false);
    expect(draft.providerConfidence).toBeNull();
    expect(draft.audioRetained).toBe(false);

    const confirmed = confirmTranscript(draft, 'Near main bus stand, caller says not breathing');
    expect(confirmed.userConfirmed).toBe(true);
    expect(confirmed.status).toBe('CONFIRMED');
    // Original transcript strictly preserved!
    expect(confirmed.originalTranscript).toBe('Near bus stand not breathing');
    expect(confirmed.editedTranscript).toBe('Near main bus stand, caller says not breathing');
  });

  it('blocks speaking secrets, tokens, and sensitive clinical terms aloud on shared devices', () => {
    expect(isSafeToSpeak('Call 112 immediately for life-threatening emergencies.')).toBe(true);
    expect(isSafeToSpeak('Your request has been received.')).toBe(true);
    expect(isSafeToSpeak('Your password is secret')).toBe(false);
    expect(isSafeToSpeak('Share token lg_ref_123456')).toBe(false);
    expect(isSafeToSpeak('Patient diagnosis pending prescription')).toBe(false);
    expect(isSafeToSpeak('   ')).toBe(false);
  });
});
