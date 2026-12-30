import { describe, expect, it } from 'vitest';
import {
  formatCategoryDisplay,
  formatMissionStateLabel,
  formatReadableCode,
  formatSeverityDisplay,
  getMissionStateTone,
  getReferralClinicalVariant,
  stripDemoTag,
} from '../../frontend/src/utils/mission-display';

describe('mission-display helpers', () => {
  it('maps real backend mission states to readable clinical labels', () => {
    expect(formatMissionStateLabel('ON_SCENE')).toBe('On Scene');
    expect(formatMissionStateLabel('FACILITY_COORDINATION_PENDING')).toBe(
      'Facility Coordination Pending'
    );
    expect(formatMissionStateLabel('FACILITY_ACCEPTED')).toBe('Facility Accepted');
    expect(formatMissionStateLabel('EN_ROUTE_TO_PICKUP')).toBe('En Route to Pickup');
    expect(formatMissionStateLabel('EN_ROUTE_TO_HOSPITAL')).toBe('En Route to Hospital');
    expect(formatMissionStateLabel('HANDOVER_IN_PROGRESS')).toBe('Handover in Progress');
    expect(formatMissionStateLabel('ESCALATED_NO_ELIGIBLE_RESOURCE')).toBe(
      'Escalated — No Eligible Resource'
    );
  });

  it('gracefully formats unknown or missing mission states without losing information', () => {
    expect(formatMissionStateLabel('TRANSFER_TO_STEPDOWN')).toBe('Transfer to Stepdown');
    expect(formatMissionStateLabel(null)).toBe('Not available');
    expect(formatMissionStateLabel('')).toBe('Not available');
  });

  it('assigns semantic tones to mission states', () => {
    expect(getMissionStateTone('ESCALATED')).toBe('critical');
    expect(getMissionStateTone('FACILITY_COORDINATION_PENDING')).toBe('warning');
    expect(getMissionStateTone('FACILITY_ACCEPTED')).toBe('success');
    expect(getMissionStateTone('ON_SCENE')).toBe('info');
    expect(getMissionStateTone('CANCELLED')).toBe('neutral');
  });

  it('maps severity values accurately and never converts unspecified to LOW', () => {
    expect(formatSeverityDisplay('CRITICAL')).toEqual({
      raw: 'CRITICAL',
      label: 'Critical',
      tone: 'critical',
    });
    expect(formatSeverityDisplay('HIGH')).toEqual({
      raw: 'HIGH',
      label: 'High',
      tone: 'high',
    });
    expect(formatSeverityDisplay('MODERATE')).toEqual({
      raw: 'MODERATE',
      label: 'Moderate',
      tone: 'moderate',
    });
    expect(formatSeverityDisplay('LOW')).toEqual({
      raw: 'LOW',
      label: 'Low',
      tone: 'low',
    });
    expect(formatSeverityDisplay('UNSPECIFIED')).toEqual({
      raw: 'UNSPECIFIED',
      label: 'Unspecified',
      tone: 'unspecified',
    });
    expect(formatSeverityDisplay(null)).toEqual({
      raw: 'UNSPECIFIED',
      label: 'Unspecified',
      tone: 'unspecified',
    });
  });

  it('normalizes inconsistent category casing without abbreviating', () => {
    expect(formatCategoryDisplay('Medical emergency')).toBe('Medical Emergency');
    expect(formatCategoryDisplay('Other emergency')).toBe('Other Emergency');
    expect(formatCategoryDisplay('Road incident')).toBe('Road Incident');
    expect(formatCategoryDisplay('Suspected Cardiac Event')).toBe('Suspected Cardiac Event');
    expect(formatCategoryDisplay('Suspected Stroke / Neurological')).toBe(
      'Suspected Stroke / Neurological'
    );
    expect(formatCategoryDisplay(null)).toBe('Not available');
  });

  it('strips [DEMO] suffix for display while returning null for blank inputs', () => {
    expect(stripDemoTag('Kiran Desai [DEMO]')).toBe('Kiran Desai');
    expect(stripDemoTag('   ')).toBeNull();
    expect(stripDemoTag(null)).toBeNull();
  });

  it('formats referral codes, capabilities, and provenance into readable labels', () => {
    expect(formatReadableCode('APPROVED')).toBe('Approved');
    expect(formatReadableCode('NEEDS_REVISION')).toBe('Needs Revision');
    expect(formatReadableCode('TRAUMA_CARE')).toBe('Trauma Care');
    expect(formatReadableCode('GENERAL_EMERGENCY')).toBe('General Emergency');
    expect(formatReadableCode('CLINICIAN_ENTERED')).toBe('Clinician Entered');
    expect(formatReadableCode('UNCONFIRMED')).toBe('Unconfirmed');
    expect(formatReadableCode(null)).toBe('Not available');
  });

  it('maps referral statuses to semantic clinical card variants', () => {
    expect(getReferralClinicalVariant('APPROVED')).toBe('green');
    expect(getReferralClinicalVariant('ACCEPTED')).toBe('green');
    expect(getReferralClinicalVariant('NEEDS_CLARIFICATION')).toBe('amber');
    expect(getReferralClinicalVariant('UNCONFIRMED')).toBe('amber');
    expect(getReferralClinicalVariant('DECLINED')).toBe('red');
    expect(getReferralClinicalVariant('SUBMITTED')).toBe('blue');
    expect(getReferralClinicalVariant('EXPIRED')).toBe('neutral');
  });
});
