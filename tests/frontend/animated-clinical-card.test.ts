import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  AnimatedClinicalCard,
  type ClinicalCardVariant,
} from '../../frontend/src/components/ui/animated-clinical-card';

describe('AnimatedClinicalCard', () => {
  it('renders all supported clinical fields cleanly when populated', () => {
    const html = renderToStaticMarkup(
      React.createElement(AnimatedClinicalCard, {
        title: 'Referral Packet Review',
        subtitle: 'Test Patient Context',
        identifier: 'PKT-TEST-001',
        category: 'Emergency Cardiology',
        primaryValue: 'Version 2',
        status: { label: 'Pending Review', tone: 'amber' },
        priority: { label: 'High', tone: 'red' },
        metadata: [
          { label: 'Destination', value: 'Receiving Facility', key: 'dest' },
          { label: 'Mission Ref', value: 'MSN-TEST-001', mono: true, key: 'mission' },
        ],
        tags: ['Clarification Open', 'Capability Check'],
        dateLabel: 'Updated 30 Dec 2026',
        variant: 'amber',
      })
    );

    expect(html).toContain('Referral Packet Review');
    expect(html).toContain('Test Patient Context');
    expect(html).toContain('PKT-TEST-001');
    expect(html).toContain('Emergency Cardiology');
    expect(html).toContain('Version 2');
    expect(html).toContain('Pending Review');
    expect(html).toContain('High');
    expect(html).toContain('Destination');
    expect(html).toContain('Receiving Facility');
    expect(html).toContain('MSN-TEST-001');
    expect(html).toContain('Clarification Open');
    expect(html).toContain('Updated 30 Dec 2026');
  });

  it('omits empty optional sections cleanly for informational cards', () => {
    const html = renderToStaticMarkup(
      React.createElement(AnimatedClinicalCard, {
        title: 'Informational Record',
        metadata: [{ label: 'Empty Field', value: '' }],
        tags: ['', '   '],
      })
    );

    expect(html).toContain('Informational Record');
    expect(html).not.toContain('role="button"');
    expect(html).not.toContain('tabindex="0"');
    expect(html).not.toContain('<dl');
    expect(html).not.toContain('Empty Field');
  });

  it('renders button semantics and accessible label when clickable', () => {
    const html = renderToStaticMarkup(
      React.createElement(AnimatedClinicalCard, {
        title: 'Active Referral',
        identifier: 'MSN-042',
        status: { label: 'Accepted', tone: 'green' },
        onClick: () => {},
      })
    );

    expect(html).toContain('role="button"');
    expect(html).toContain('tabindex="0"');
    expect(html).toContain('aria-label="Active Referral, ID MSN-042, Status Accepted"');
    expect(html).toContain('cursor-pointer');
  });

  it('renders all controlled clinical variants without errors', () => {
    const variants: ClinicalCardVariant[] = ['neutral', 'blue', 'amber', 'green', 'red'];
    for (const variant of variants) {
      const html = renderToStaticMarkup(
        React.createElement(AnimatedClinicalCard, {
          title: `Variant ${variant}`,
          variant,
        })
      );
      expect(html).toContain(`Variant ${variant}`);
    }
  });
});
