import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  AnimatedManagementCard,
  AnimatedManagementCardSkeleton,
} from '../../frontend/src/components/ui/animated-management-card';

describe('AnimatedManagementCard', () => {
  it('renders healthcare management record fields and semantic top border', () => {
    const html = renderToStaticMarkup(
      createElement(AnimatedManagementCard, {
        category: 'Hospital Facility',
        title: 'City General Hospital',
        subtitle: 'H-CHD-16',
        leading: 'CG',
        statusLabel: 'VERIFIED_CURRENT',
        variant: 'emerald',
        metadata: [
          { label: 'Operating', value: 'OPEN', mono: true },
          { label: 'Reported Beds', value: '12 / 40', mono: true },
        ],
        tags: ['TRAUMA', 'ICU'],
        footerText: 'Facility Code: H-CHD-16',
      })
    );

    expect(html).toContain('City General Hospital');
    expect(html).toContain('H-CHD-16');
    expect(html).toContain('VERIFIED_CURRENT');
    expect(html).toContain('12 / 40');
    expect(html).toContain('TRAUMA');
    expect(html).toContain('border-t-[#00c99a]');
  });

  it('renders progressive-disclosure Details toggle when details prop is provided', () => {
    const html = renderToStaticMarkup(
      createElement(AnimatedManagementCard, {
        title: 'Dr. Test Clinician',
        leading: 'TC',
        details: createElement('p', null, 'License Ref: MED-001'),
      })
    );

    expect(html).toContain('Details');
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain('MED-001');
  });

  it('renders matching skeleton placeholder', () => {
    const html = renderToStaticMarkup(createElement(AnimatedManagementCardSkeleton));
    expect(html).toContain('aria-hidden="true"');
  });
});
