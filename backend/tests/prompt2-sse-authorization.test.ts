import { describe, expect, it } from 'vitest';
import {
  isEventAuthorizedForRecipient,
  type DomainEventEnvelope,
} from '../src/modules/events/domain-events.types.js';

function makeEvent(overrides: Partial<DomainEventEnvelope>): DomainEventEnvelope {
  return {
    sequenceId: '101',
    eventId: 'evt-test-1',
    tenantId: 'tenant-1',
    eventType: 'mission.assigned',
    channelScope: 'MISSION',
    visibilityScope: 'CARE_TEAM',
    careMissionId: 'mission-new-99',
    targetRole: null,
    targetOrgId: 'org-ems-alpha',
    targetUserId: null,
    payload: { missionId: 'mission-new-99', vehicleCode: 'AMB-04' },
    isSimulated: false,
    occurredAt: new Date().toISOString(),
    ...overrides,
  };
}

describe('Prompt 2 — Six-Dashboard SSE Event Authorization', () => {
  it('blocks MISSION-scoped mission.assigned from idle AMBULANCE_CREW not explicitly assigned to the mission (strict cross-vehicle isolation)', () => {
    const event = makeEvent({});
    expect(
      isEventAuthorizedForRecipient(event, {
        tenantId: 'tenant-1',
        userId: 'crew-alpha-unassigned',
        role: 'AMBULANCE_CREW',
        organizationIds: ['org-ems-alpha'],
        authorizedMissionIds: new Set(), // Idle / different vehicle in same EMS org
      })
    ).toBe(false);

    expect(
      isEventAuthorizedForRecipient(event, {
        tenantId: 'tenant-1',
        userId: 'crew-alpha-assigned',
        role: 'AMBULANCE_CREW',
        organizationIds: ['org-ems-alpha'],
        authorizedMissionIds: new Set(['mission-new-99']),
      })
    ).toBe(true);
  });

  it('blocks mission.assigned from unrelated ambulance operators and other tenants', () => {
    const event = makeEvent({});
    expect(
      isEventAuthorizedForRecipient(event, {
        tenantId: 'tenant-1',
        userId: 'crew-beta-1',
        role: 'AMBULANCE_CREW',
        organizationIds: ['org-ems-beta'],
        authorizedMissionIds: new Set(),
      })
    ).toBe(false);

    expect(
      isEventAuthorizedForRecipient(event, {
        tenantId: 'tenant-2',
        userId: 'crew-alpha-1',
        role: 'AMBULANCE_CREW',
        organizationIds: ['org-ems-alpha'],
        authorizedMissionIds: new Set(),
      })
    ).toBe(false);
  });

  it('blocks CARE_TEAM mission.assigned from PATIENT role', () => {
    const event = makeEvent({ visibilityScope: 'CARE_TEAM' });
    expect(
      isEventAuthorizedForRecipient(event, {
        tenantId: 'tenant-1',
        userId: 'patient-1',
        role: 'PATIENT',
        organizationIds: [],
        authorizedMissionIds: new Set(['mission-new-99']),
      })
    ).toBe(false);
  });

  it('delivers PATIENT_VISIBLE mission.assigned only to the owning patient', () => {
    const event = makeEvent({ visibilityScope: 'PATIENT_VISIBLE' });
    expect(
      isEventAuthorizedForRecipient(event, {
        tenantId: 'tenant-1',
        userId: 'patient-owner',
        role: 'PATIENT',
        organizationIds: [],
        authorizedMissionIds: new Set(['mission-new-99']),
      })
    ).toBe(true);

    expect(
      isEventAuthorizedForRecipient(event, {
        tenantId: 'tenant-1',
        userId: 'patient-other',
        role: 'PATIENT',
        organizationIds: [],
        authorizedMissionIds: new Set(['mission-other-1']),
      })
    ).toBe(false);
  });

  it('delivers trustnet.shift.updated to DISPATCHER/ADMIN/CREW and blocks PATIENT', () => {
    const shiftEvent = makeEvent({
      eventType: 'trustnet.shift.updated',
      channelScope: 'TENANT',
      visibilityScope: 'CARE_TEAM',
      careMissionId: null,
      targetOrgId: null,
    });

    expect(
      isEventAuthorizedForRecipient(shiftEvent, {
        tenantId: 'tenant-1',
        userId: 'disp-1',
        role: 'DISPATCHER',
        organizationIds: [],
      })
    ).toBe(true);
    expect(
      isEventAuthorizedForRecipient(shiftEvent, {
        tenantId: 'tenant-1',
        userId: 'admin-1',
        role: 'ADMIN',
        organizationIds: [],
      })
    ).toBe(true);
    expect(
      isEventAuthorizedForRecipient(shiftEvent, {
        tenantId: 'tenant-1',
        userId: 'crew-1',
        role: 'AMBULANCE_CREW',
        organizationIds: ['org-ems-alpha'],
      })
    ).toBe(true);
    expect(
      isEventAuthorizedForRecipient(shiftEvent, {
        tenantId: 'tenant-1',
        userId: 'pat-1',
        role: 'PATIENT',
        organizationIds: [],
      })
    ).toBe(false);
  });
});
