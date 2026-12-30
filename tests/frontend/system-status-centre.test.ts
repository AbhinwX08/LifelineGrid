import { describe, expect, it } from 'vitest';
import {
  computeOverallPlatformStatus,
  isIncidentActiveCritical,
  isIncidentResolved,
  normalizeServiceStatus,
  normalizeSeverity,
  sortAlertsByPriority,
  sortIncidentsByPriority,
  sortServicesByPriority,
} from '../../frontend/src/components/admin/status-centre/statusTypes';

describe('System Status Centre normalization & prioritization', () => {
  it('computes authoritative platform status without mislabeling optional adapters as degraded', () => {
    expect(
      computeOverallPlatformStatus(
        [
          { key: 'api', label: 'REST API', status: 'HEALTHY', detail: 'ok' },
          { key: 'ext', label: 'External SMS', status: 'NOT_CONFIGURED', detail: 'optional' },
          { key: 'sweep', label: 'Sweeps', status: 'UNKNOWN', detail: 'on-demand' },
        ],
        false
      )
    ).toBe('Operational');

    expect(
      computeOverallPlatformStatus(
        [
          { key: 'api', label: 'REST API', status: 'HEALTHY', detail: 'ok' },
          { key: 'sse', label: 'SSE', status: 'DEGRADED', detail: 'fallback' },
        ],
        false
      )
    ).toBe('Degraded');

    expect(
      computeOverallPlatformStatus(
        [{ key: 'db', label: 'Database', status: 'UNAVAILABLE', detail: 'down' }],
        false
      )
    ).toBe('Unavailable');

    expect(computeOverallPlatformStatus([], false)).toBe('Unavailable');
    expect(
      computeOverallPlatformStatus(
        [{ key: 'api', label: 'REST API', status: 'HEALTHY', detail: 'ok' }],
        true
      )
    ).toBe('Unavailable');
  });

  it('orders unavailable and degraded services before healthy ones', () => {
    const sorted = sortServicesByPriority([
      { key: 'a', label: 'REST API', status: 'HEALTHY', detail: '' },
      { key: 'b', label: 'SMS', status: 'NOT_CONFIGURED', detail: '' },
      { key: 'c', label: 'SSE', status: 'DEGRADED', detail: '' },
      { key: 'd', label: 'Database', status: 'UNAVAILABLE', detail: '' },
      { key: 'e', label: 'Sweeps', status: 'UNKNOWN', detail: '' },
    ]);
    expect(sorted.map((s) => normalizeServiceStatus(s.status))).toEqual([
      'UNAVAILABLE',
      'DEGRADED',
      'UNKNOWN',
      'NOT_CONFIGURED',
      'HEALTHY',
    ]);
  });

  it('prioritizes critical active alerts and stops critical pulse once acknowledged or resolved', () => {
    expect(normalizeSeverity('CRITICAL_SAFETY')).toBe('CRITICAL');
    expect(
      isIncidentActiveCritical({
        id: '1',
        severity: 'CRITICAL',
        source_component: 'DB',
        summary: 'Outage',
        incident_status: 'OPEN',
      })
    ).toBe(true);
    expect(
      isIncidentActiveCritical({
        id: '2',
        severity: 'CRITICAL',
        source_component: 'DB',
        summary: 'Outage',
        incident_status: 'ACKNOWLEDGED',
      })
    ).toBe(false);
    expect(isIncidentResolved('RESOLVED')).toBe(true);
    expect(isIncidentResolved('ACKNOWLEDGED')).toBe(false);

    const sortedAlerts = sortAlertsByPriority([
      { id: '1', severity: 'LOW', source: 'INT', title: 'Low', recommendedAction: '' },
      { id: '2', severity: 'CRITICAL', source: 'FLEET', title: 'Crit', recommendedAction: '' },
      { id: '3', severity: 'HIGH', source: 'TRUST', title: 'High', recommendedAction: '' },
    ]);
    expect(sortedAlerts.map((a) => a.id)).toEqual(['2', '3', '1']);

    const sortedIncidents = sortIncidentsByPriority([
      { id: 'res', severity: 'CRITICAL', source_component: 'A', summary: 'r', incident_status: 'RESOLVED' },
      { id: 'ack', severity: 'HIGH', source_component: 'A', summary: 'a', incident_status: 'ACKNOWLEDGED' },
      { id: 'open-low', severity: 'LOW', source_component: 'A', summary: 'l', incident_status: 'OPEN' },
      { id: 'open-crit', severity: 'CRITICAL', source_component: 'A', summary: 'c', incident_status: 'OPEN' },
    ]);
    expect(sortedIncidents.map((i) => i.id)).toEqual(['open-crit', 'open-low', 'ack', 'res']);
  });
});
