import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { TrustnetStatusBadge } from '../../frontend/src/components/trustnet/TrustnetStatusBadge';
import {
  TRUSTNET_STATUS_LABEL,
  formatCategoryLabel,
  formatEvidenceTypeLabel,
  formatRecordStatusLabel,
  formatSourceLabel,
  formatTrustnetStatusLabel,
  normalizeTrustnetStatus,
} from '../../frontend/src/components/trustnet/trustnetPresentation';

describe('trustnetPresentation', () => {
  it('maps every canonical verification status to plain language', () => {
    expect(TRUSTNET_STATUS_LABEL.VERIFIED_CURRENT).toBe('Verified');
    expect(TRUSTNET_STATUS_LABEL.REPORTED).toBe('Reported');
    expect(TRUSTNET_STATUS_LABEL.STALE).toBe('Outdated');
    expect(TRUSTNET_STATUS_LABEL.UNKNOWN).toBe('Unknown');
    expect(TRUSTNET_STATUS_LABEL.SUSPENDED).toBe('Suspended');
  });

  it('normalizes SUSPENDED_OUT_OF_SERVICE to SUSPENDED', () => {
    expect(normalizeTrustnetStatus('SUSPENDED_OUT_OF_SERVICE')).toBe('SUSPENDED');
    expect(formatTrustnetStatusLabel('SUSPENDED_OUT_OF_SERVICE')).toBe('Suspended');
  });

  it('safely maps unknown or empty values to Unknown (never Verified)', () => {
    for (const raw of [null, undefined, '', '   ', 'MYSTERY_STATE', 'PENDING_REVIEW', 'OK']) {
      expect(normalizeTrustnetStatus(raw)).toBe('UNKNOWN');
      expect(formatTrustnetStatusLabel(raw)).toBe('Unknown');
    }
  });

  it('formats capability and verification categories into readable labels', () => {
    expect(formatCategoryLabel('GENERAL_MEDICINE')).toBe('General Medicine');
    expect(formatCategoryLabel('FACILITY_AVAILABILITY')).toBe('Facility Status');
    expect(formatCategoryLabel('HOSPITAL_CAPABILITY')).toBe('Hospital Capability');
    expect(formatCategoryLabel('CRITICAL_CARE')).toBe('Critical Care');
    expect(formatCategoryLabel('NEONATAL_ICU')).toBe('Neonatal ICU');
    expect(formatCategoryLabel(null)).toBe('General');
  });

  it('formats evidence types and source names while preserving normal text', () => {
    expect(formatEvidenceTypeLabel('CAPABILITY_VERIFICATION')).toBe('Capability Check');
    expect(formatEvidenceTypeLabel('AVAILABILITY_SNAPSHOT')).toBe('Bed Update');
    expect(formatSourceLabel('FACILITY_DESK_REPORT')).toBe('Hospital Desk');
    expect(formatSourceLabel('Northgate Ops Desk')).toBe('Northgate Ops Desk');
  });

  it('formats hospital performance record statuses clearly', () => {
    expect(formatRecordStatusLabel('FACTUAL_RECORD_AVAILABLE')).toBe('Records Available');
    expect(formatRecordStatusLabel('INSUFFICIENT_HISTORY')).toBe('Not Enough Data');
    expect(formatRecordStatusLabel(undefined)).toBe('Not Enough Data');
  });

  it('shows explicit DEMO provenance on TrustnetStatusBadge for synthetic channels without hiding scenario state', () => {
    const html = renderToStaticMarkup(
      createElement(TrustnetStatusBadge, {
        status: 'VERIFIED_CURRENT',
        sourceChannel: 'SIMULATION_HOSPITAL_PORTAL',
      })
    );
    expect(html).toContain('Verified');
    expect(html).toContain('DEMO');
    expect(html).toContain('SIMULATED DEMO provenance');

    const nonDemoHtml = renderToStaticMarkup(
      createElement(TrustnetStatusBadge, {
        status: 'VERIFIED_CURRENT',
        sourceChannel: 'LIVE_HOSPITAL_API',
      })
    );
    expect(nonDemoHtml).toContain('Verified');
    expect(nonDemoHtml).not.toContain('DEMO');
  });
});
