import { describe, expect, it } from 'vitest';
import {
  PUBLIC_FOOTER_COLUMNS,
  PUBLIC_MOBILE_SECONDARY_LINKS,
  PUBLIC_NAV_LINKS,
  PUBLIC_SECTION_IDS,
  isValidPublicSectionId,
} from '../../frontend/src/components/public/public-nav';

describe('Public landing page navigation architecture (Prompt 4.1)', () => {
  it('defines unique primary navigation IDs matching PUBLIC_SECTION_IDS', () => {
    const ids = PUBLIC_NAV_LINKS.map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) {
      expect(Object.values(PUBLIC_SECTION_IDS)).toContain(id);
      expect(isValidPublicSectionId(id)).toBe(true);
    }
    expect(isValidPublicSectionId('non-existent')).toBe(false);
  });

  it('has zero duplicate destinations in PUBLIC_FOOTER_COLUMNS', () => {
    const allTargets = PUBLIC_FOOTER_COLUMNS.flatMap((col) => col.links.map((l) => l.to));
    expect(new Set(allTargets).size).toBe(allTargets.length);
  });

  it('links all six primary sections, future scope, trustnet, and six workspaces from footer', () => {
    const allTargets = new Set(PUBLIC_FOOTER_COLUMNS.flatMap((col) => col.links.map((l) => l.to)));
    for (const link of PUBLIC_NAV_LINKS) {
      expect(allTargets.has(link.href)).toBe(true);
    }
    expect(allTargets.has('/#future-scope')).toBe(true);
    expect(allTargets.has('/#trustnet')).toBe(true);

    for (const ws of ['PATIENT', 'DISPATCHER', 'AMBULANCE', 'HOSPITAL', 'CLINICIAN', 'ADMIN']) {
      expect(allTargets.has(`/login?workspace=${ws}`)).toBe(true);
    }
  });

  it('exposes secondary public destinations in mobile drawer', () => {
    const mobileTargets = new Set(PUBLIC_MOBILE_SECONDARY_LINKS.map((l) => l.to));
    expect(PUBLIC_NAV_LINKS.some((l) => l.href === '/#future-scope')).toBe(true);
    expect(mobileTargets.has('/#trustnet')).toBe(true);
    expect(mobileTargets.has('/public-stats')).toBe(true);
    expect(mobileTargets.has('/trust')).toBe(true);
  });
});
