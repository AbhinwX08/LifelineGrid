import { describe, expect, it } from 'vitest';
import { COMPACT_TIMELINE_PHASES } from '../../frontend/src/components/public/FutureScopeSection';
import {
  CONTACT_CATEGORIES,
  CONTACT_CONFIG,
  validateContactForm,
} from '../../frontend/src/components/public/ContactSection';
import { FUTURE_SCOPE_ITEMS } from '../../frontend/src/data/future-scope.data';

describe('Six chatbot LIVE status consistency', () => {
  it('marks six-ai-assistants as CURRENTLY_IMPLEMENTED / Live in timeline and data source', () => {
    const presentPhase = COMPACT_TIMELINE_PHASES.find((p) => p.id === 'PRESENT');
    const timelineItem = presentPhase?.items.find((i) => i.id === 'six-ai-assistants');
    expect(timelineItem).toBeDefined();
    expect(timelineItem?.status).toBe('CURRENTLY_IMPLEMENTED');
    expect(timelineItem?.shortStatus).toBe('Live');
    expect(timelineItem?.note).toContain('MIRA');
    expect(timelineItem?.note).toContain('HAVEN');
    expect(timelineItem?.note.toLowerCase()).not.toContain('haven photo pending');

    const dataItem = FUTURE_SCOPE_ITEMS.find((i) => i.id === 'six-ai-assistants');
    expect(dataItem).toBeDefined();
    expect(dataItem?.status).toBe('CURRENTLY_IMPLEMENTED');
    expect(dataItem?.limitations.toLowerCase()).not.toContain('haven portrait upload');
  });
});

describe('ContactSection config and validation', () => {
  it('exposes the owner-supplied support email and leaves unconfigured fields null', () => {
    expect(CONTACT_CONFIG.email).toBe('lifelinegridsupport@gmail.com');
    expect(CONTACT_CONFIG.phone).toBeNull();
    expect(CONTACT_CONFIG.address).toBeNull();
    expect(CONTACT_CONFIG.officeHours).toBeNull();
  });

  it('exposes all five Lifeline Grid enquiry categories', () => {
    const ids = CONTACT_CATEGORIES.map((c) => c.id);
    expect(ids).toEqual(['general', 'technical', 'account', 'partnership', 'feedback']);
  });

  it('rejects empty and invalid submissions with clear per-field errors', () => {
    const emptyErrors = validateContactForm({
      name: '',
      email: '',
      category: '',
      subject: '',
      message: '',
    });
    expect(emptyErrors.name).toBeTruthy();
    expect(emptyErrors.email).toBeTruthy();
    expect(emptyErrors.category).toBeTruthy();
    expect(emptyErrors.subject).toBeTruthy();
    expect(emptyErrors.message).toBeTruthy();

    const invalidEmailErrors = validateContactForm({
      name: 'Asha',
      email: 'not-an-email',
      category: 'general',
      subject: 'Hello',
      message: 'This is a valid message longer than 15 chars.',
    });
    expect(invalidEmailErrors.email).toBeTruthy();
    expect(invalidEmailErrors.name).toBeUndefined();
    expect(invalidEmailErrors.subject).toBeUndefined();
    expect(invalidEmailErrors.message).toBeUndefined();
  });

  it('accepts a valid enquiry payload', () => {
    const errors = validateContactForm({
      name: 'Dr. Asha Mehta',
      email: 'asha.mehta@hospital.example',
      category: 'partnership',
      subject: 'Supervised Pilot Enquiry',
      message: 'We would like to review the synthetic Care Mission workflow with our team.',
    });
    expect(Object.keys(errors)).toHaveLength(0);
  });
});
