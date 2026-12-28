import { describe, expect, it } from 'vitest';
import {
  groupEntriesByIstDate,
  groupNotifications,
  presentNotification,
  type RawDispatcherNotification,
} from '../../frontend/src/components/dispatcher/notificationPresenter';

describe('notificationPresenter', () => {
  it('transforms emergency intake into concise critical card and preserves raw metadata', () => {
    const raw: RawDispatcherNotification = {
      id: 'n-1',
      eventType: 'NEW_EMERGENCY_INTAKE',
      rawTitle: 'New Emergency Intake CM-2026-SYN-3622DF',
      rawBody:
        'Category: MEDICAL_EMERGENCY · Source: PATIENT_PORTAL · Landmark: Sector 17 Plaza, Chandigarh [SYNTHETIC-E2E-TEST]',
      timestamp: '2026-12-27T14:02:00.000Z',
      source: 'DB_NOTIFICATION',
      missionCode: 'CM-2026-SYN-3622DF',
    };

    const p = presentNotification(raw);
    expect(p.priority).toBe('critical');
    expect(p.category).toBe('emergency');
    expect(p.isSynthetic).toBe(true);
    expect(p.title).toBe('Medical emergency reported');
    expect(p.summary).not.toContain('SYNTHETIC-E2E-TEST');
    expect(p.details.rawBody).toContain('SYNTHETIC-E2E-TEST');
    expect(p.groupingKey).toBeNull();
  });

  it('never groups unrelated critical emergencies', () => {
    const items = [
      presentNotification({
        id: 'e-1',
        eventType: 'MISSION_ESCALATED',
        rawTitle: 'Incident escalated: CM-TRI-2026-0091',
        rawBody: 'AWAITING_ALLOCATION · ZONE-PANCHKULA Sector 2 [DEMO]',
        timestamp: '2026-12-28T05:00:00.000Z',
        source: 'LIVE_OPERATIONAL',
        isEscalated: true,
        missionId: 'm-1',
        zoneName: 'Panchkula Sector Belt [DEMO]',
      }),
      presentNotification({
        id: 'e-2',
        eventType: 'MISSION_ESCALATED',
        rawTitle: 'Incident escalated: CM-TRI-2026-0078',
        rawBody: 'AWAITING_ALLOCATION · ZONE-CHANDIGARH Sector 34 [DEMO]',
        timestamp: '2026-12-28T06:00:00.000Z',
        source: 'LIVE_OPERATIONAL',
        isEscalated: true,
        missionId: 'm-2',
        zoneName: 'Chandigarh Central [DEMO]',
      }),
    ];

    const entries = groupNotifications(items);
    expect(entries).toHaveLength(2);
    expect(entries.every((e) => e.kind === 'single')).toBe(true);
  });

  it('groups repetitive resource verification alerts while preserving children', () => {
    const items = [
      presentNotification({
        id: 'tn-1',
        eventType: 'TRUSTNET_SUSPENDED',
        rawTitle: 'Resource verification suspended',
        rawBody: 'AMB-A1 suspended',
        timestamp: '2026-12-27T10:00:00.000Z',
        source: 'LIVE_OPERATIONAL',
        isSuspended: true,
        resourceCode: 'AMB-A1',
      }),
      presentNotification({
        id: 'tn-2',
        eventType: 'TRUSTNET_STALE',
        rawTitle: 'Resource evidence stale',
        rawBody: 'AMB-B2 expired',
        timestamp: '2026-12-27T11:00:00.000Z',
        source: 'LIVE_OPERATIONAL',
        isStale: true,
        resourceCode: 'AMB-B2',
      }),
    ];

    const entries = groupNotifications(items);
    expect(entries).toHaveLength(1);
    const group = entries[0]!;
    expect(group.kind).toBe('group');
    if (group.kind === 'group') {
      expect(group.title).toBe('2 resources require attention');
      expect(group.summary).toBe('1 suspended · 1 expired');
      expect(group.children).toHaveLength(2);
    }
  });

  it('groups hospital capacity updates and buckets by IST date', () => {
    const now = new Date('2026-12-28T09:00:00.000Z');
    const items = [
      presentNotification({
        id: 'h-1',
        eventType: 'HOSPITAL_CAPACITY_UPDATE',
        rawTitle: 'Chandigarh Sector 16 General [DEMO]',
        rawBody: '2 pending referral(s) · Capacity: UNCONFIRMED',
        timestamp: '2026-12-28T08:00:00.000Z',
        source: 'LIVE_OPERATIONAL',
        hospitalName: 'Chandigarh Sector 16 General [DEMO]',
        pendingReferrals: 2,
        capacityState: 'UNCONFIRMED',
      }),
      presentNotification({
        id: 'h-2',
        eventType: 'HOSPITAL_CAPACITY_UPDATE',
        rawTitle: 'Mohali Regional Hospital [DEMO]',
        rawBody: '1 pending referral(s) · Capacity: UNCONFIRMED',
        timestamp: '2026-12-28T07:00:00.000Z',
        source: 'LIVE_OPERATIONAL',
        hospitalName: 'Mohali Regional Hospital [DEMO]',
        pendingReferrals: 1,
        capacityState: 'UNCONFIRMED',
      }),
    ];

    const entries = groupNotifications(items);
    const buckets = groupEntriesByIstDate(entries, now);
    expect(buckets).toHaveLength(1);
    expect(buckets[0]?.label).toBe('Today');
  });
});
