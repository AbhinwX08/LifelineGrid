import { describe, expect, it } from 'vitest';
import {
  CONNECTION_NODES,
  HUB_VIEWBOX,
  MANAGEMENT_SUBSECTIONS,
  computeAlertSeveritySummary,
  computeAmbulanceStatusBreakdown,
} from '../../frontend/src/components/admin/connections/connectionsConfig';

describe('Admin Connections Hub config and helpers', () => {
  it('defines exactly 6 unique healthcare connections with deterministic delays', () => {
    expect(CONNECTION_NODES).toHaveLength(6);
    const ids = new Set(CONNECTION_NODES.map((n) => n.id));
    expect(ids.size).toBe(6);

    const expected = ['alerts', 'management', 'ambulances', 'trustnet', 'security', 'analytics'];
    expect(CONNECTION_NODES.map((n) => n.id)).toEqual(expected);

    for (const node of CONNECTION_NODES) {
      expect(node.x).toBeGreaterThan(0);
      expect(node.x).toBeLessThan(HUB_VIEWBOX.width);
      expect(node.y).toBeGreaterThan(0);
      expect(node.y).toBeLessThan(HUB_VIEWBOX.height);
      expect(typeof node.delay).toBe('number');
      expect(Number.isFinite(node.delay)).toBe(true);
      expect(node.path.startsWith('M ')).toBe(true);
    }
  });

  it('preserves all 5 Management subsections', () => {
    expect(MANAGEMENT_SUBSECTIONS.map((s) => s.id)).toEqual([
      'users',
      'hospitals',
      'dispatchers',
      'clinicians',
      'access',
    ]);
  });

  it('counts only active alerts by severity', () => {
    const summary = computeAlertSeveritySummary([
      { severity: 'CRITICAL', status: 'ACTIVE' },
      { severity: 'HIGH', status: 'OPEN' },
      { severity: 'MEDIUM' },
      { severity: 'CRITICAL', status: 'RESOLVED' },
      { severity: 'HIGH', status: 'CLOSED' },
    ]);
    expect(summary).toEqual({
      total: 3,
      critical: 1,
      high: 1,
      other: 1,
    });
  });

  it('aggregates ambulance operational status accurately without fabricating rows', () => {
    const breakdown = computeAmbulanceStatusBreakdown([
      { operational_status: 'AVAILABLE' },
      { operational_status: 'AVAILABLE' },
      { operational_status: 'EN_ROUTE' },
      {},
    ]);
    expect(breakdown).toEqual([
      { status: 'AVAILABLE', count: 2 },
      { status: 'EN_ROUTE', count: 1 },
      { status: 'UNKNOWN', count: 1 },
    ]);
  });
});
