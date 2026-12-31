import { describe, expect, it } from 'vitest';
import {
  isEventAuthorizedForRecipient,
  type DomainEventEnvelope,
} from '../src/modules/events/domain-events.types.js';

function referralEvent(overrides: Partial<DomainEventEnvelope>): DomainEventEnvelope {
  return {
    sequenceId: '501',
    eventId: 'evt-ref-1',
    tenantId: 'tenant-1',
    eventType: 'referral.accepted',
    channelScope: 'MISSION',
    visibilityScope: 'CARE_TEAM',
    careMissionId: 'mission-ref-1',
    targetRole: null,
    targetOrgId: 'org-hosp-city',
    targetUserId: null,
    payload: { referralId: 'ref-1', hospitalId: 'hosp-city' },
    isSimulated: false,
    occurredAt: new Date().toISOString(),
    ...overrides,
  };
}

describe('Prompt 3 — Referral Domain Event Org Targeting & Privacy', () => {
  it('delivers referral.accepted immediately to the receiving hospital org even before missionId is in authorizedMissionIds', () => {
    expect(
      isEventAuthorizedForRecipient(referralEvent({}), {
        tenantId: 'tenant-1',
        userId: 'ed-user-1',
        role: 'HOSPITAL',
        organizationIds: ['org-hosp-city'],
        authorizedMissionIds: new Set(),
      })
    ).toBe(true);
  });

  it('blocks referral.accepted from unrelated hospitals, cross-tenant users, and patients', () => {
    expect(
      isEventAuthorizedForRecipient(referralEvent({}), {
        tenantId: 'tenant-1',
        userId: 'ed-other',
        role: 'HOSPITAL',
        organizationIds: ['org-hosp-other'],
        authorizedMissionIds: new Set(),
      })
    ).toBe(false);

    expect(
      isEventAuthorizedForRecipient(referralEvent({}), {
        tenantId: 'tenant-2',
        userId: 'ed-user-1',
        role: 'HOSPITAL',
        organizationIds: ['org-hosp-city'],
        authorizedMissionIds: new Set(),
      })
    ).toBe(false);

    expect(
      isEventAuthorizedForRecipient(referralEvent({}), {
        tenantId: 'tenant-1',
        userId: 'patient-1',
        role: 'PATIENT',
        organizationIds: [],
        authorizedMissionIds: new Set(['mission-ref-1']),
      })
    ).toBe(false);
  });
});
