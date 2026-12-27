import { describe, expect, it } from 'vitest';
import { LIFELINE_FAQ_ENTRIES } from '../../frontend/src/data/faq.data';
import {
  FUTURE_ROADMAP,
  PLATFORM_LIMITATIONS,
  STAKEHOLDER_GUIDES,
  TRUST_PORTAL_META,
  VERIFICATION_CONCEPTS,
  WORKFLOW_STAGES,
} from '../../frontend/src/data/trust-portal.content';

describe('Prompt 15 — Public Trust Portal, Transparency Content & Verified FAQ Metadata', () => {
  it('ensures every FAQ entry is categorized, published, reviewed, and backed by a source reference', () => {
    const ids = new Set<string>();
    for (const entry of LIFELINE_FAQ_ENTRIES) {
      expect(ids.has(entry.id)).toBe(false);
      ids.add(entry.id);
      expect(entry.category).toBeTruthy();
      expect(entry.publicationStatus).toBe('PUBLISHED');
      expect(entry.lastReviewed).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(entry.sourceDoc.trim().length).toBeGreaterThan(3);
    }
  });

  it('enforces honest non-fabricated public transparency content and roadmap labeling', () => {
    expect(TRUST_PORTAL_META.emergencyNotice).toContain('112');
    expect(TRUST_PORTAL_META.emergencyNotice).toContain('does NOT replace');
    expect(WORKFLOW_STAGES.length).toBeGreaterThanOrEqual(8);
    expect(STAKEHOLDER_GUIDES.length).toBe(5);
    expect(PLATFORM_LIMITATIONS.length).toBeGreaterThanOrEqual(6);

    // Verification statuses cover all 6 canonical public concepts
    expect(VERIFICATION_CONCEPTS.map((v) => v.status)).toEqual([
      'VERIFIED',
      'UNVERIFIED',
      'STALE',
      'EXPIRED',
      'UNKNOWN',
      'UNAVAILABLE',
    ]);

    // Every roadmap item must be explicitly labeled PLANNED or EXPLORATORY
    for (const item of FUTURE_ROADMAP) {
      expect(['PLANNED', 'EXPLORATORY']).toContain(item.status);
    }

    // No unsupported hype claims ("99% reliable", "fastest emergency response")
    const serialized = JSON.stringify({
      WORKFLOW_STAGES,
      STAKEHOLDER_GUIDES,
      PLATFORM_LIMITATIONS,
      FUTURE_ROADMAP,
    }).toLowerCase();
    expect(serialized).not.toContain('99%');
    expect(serialized).not.toContain('guaranteed');
    expect(serialized).not.toContain('fastest emergency');
  });
});
