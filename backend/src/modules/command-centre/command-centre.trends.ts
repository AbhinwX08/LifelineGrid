import type { DatabaseClient } from '../../config/database.js';
import type { AuthenticatedPrincipal } from '../../common/types/roles.js';

export type TrendPeriod = 'Weekly' | 'Monthly' | 'Yearly';

export interface TrendSeries {
  key: string;
  title: string;
  unit: string;
  definition: string;
  labels: string[];
  data: number[];
  total: number;
  peak: number;
  sourceTable: string;
}

export interface OperationalTrendsPayload {
  period: TrendPeriod;
  dataOrigin: 'DATABASE_SYNTHETIC_DEMO';
  timeZone: 'UTC';
  capturedAt: string;
  metrics: {
    missionsCreated: TrendSeries;
    referralsAccepted: TrendSeries;
    trustnetActivity: TrendSeries;
  };
  referralAcceptance: {
    acceptedCount: number;
    totalCount: number;
    declinedCount: number;
    pendingCount: number;
    ratePercent: number | null;
    denominatorRule: 'All referral_requests in selected period and tenant scope';
  };
}

function buildBuckets(period: TrendPeriod, now: Date): Array<{ key: string; label: string }> {
  const buckets: Array<{ key: string; label: string }> = [];
  if (period === 'Yearly') {
    for (let i = 11; i >= 0; i--) {
      const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
      const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
      const label = d.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' });
      buckets.push({ key, label });
    }
    return buckets;
  }
  const days = period === 'Weekly' ? 7 : 30;
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - i));
    const key = d.toISOString().slice(0, 10);
    const label = d.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    });
    buckets.push({ key, label });
  }
  return buckets;
}

function sumCounts(buckets: Array<{ key: string; label: string }>, rows: Array<{ bucket: string; count: number | string }>) {
  const map = new Map<string, number>();
  for (const r of rows) {
    map.set(r.bucket, Number(r.count) || 0);
  }
  const data = buckets.map((b) => map.get(b.key) ?? 0);
  const total = data.reduce((a, b) => a + b, 0);
  const peak = data.reduce((a, b) => (b > a ? b : a), 0);
  return { data, total, peak };
}

export async function getOperationalTrends(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  period: TrendPeriod
): Promise<OperationalTrendsPayload> {
  const now = new Date();
  const buckets = buildBuckets(period, now);
  const labels = buckets.map((b) => b.label);
  const fmt = period === 'Yearly' ? 'YYYY-MM' : 'YYYY-MM-DD';
  const startIso =
    period === 'Yearly'
      ? new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11, 1)).toISOString()
      : new Date(
          Date.UTC(
            now.getUTCFullYear(),
            now.getUTCMonth(),
            now.getUTCDate() - (period === 'Weekly' ? 6 : 29)
          )
        ).toISOString();

  const [missionsRes, refAcceptedRes, refTotalsRes, trustnetRes] = await Promise.all([
    db.query<{ bucket: string; count: string }>(
      `SELECT TO_CHAR(created_at AT TIME ZONE 'UTC', $3) AS bucket, COUNT(*)::text AS count
       FROM care_missions
       WHERE tenant_id = $1 AND created_at >= $2::timestamptz
       GROUP BY 1
       ORDER BY 1 ASC`,
      [principal.tenantId, startIso, fmt]
    ),
    db.query<{ bucket: string; count: string }>(
      `SELECT TO_CHAR(rr.created_at AT TIME ZONE 'UTC', $3) AS bucket, COUNT(*)::text AS count
       FROM referral_requests rr
       JOIN care_missions cm ON cm.id = rr.care_mission_id
       WHERE cm.tenant_id = $1
         AND rr.created_at >= $2::timestamptz
         AND rr.status IN ('ACCEPTED', 'HANDOVER_ACKNOWLEDGED')
       GROUP BY 1
       ORDER BY 1 ASC`,
      [principal.tenantId, startIso, fmt]
    ),
    db.query<{ total: string; accepted: string; declined: string; pending: string }>(
      `SELECT COUNT(*)::text AS total,
              COUNT(*) FILTER (WHERE rr.status IN ('ACCEPTED', 'HANDOVER_ACKNOWLEDGED'))::text AS accepted,
              COUNT(*) FILTER (WHERE rr.status = 'DECLINED')::text AS declined,
              COUNT(*) FILTER (WHERE rr.status IN ('PENDING', 'SUBMITTED', 'NEEDS_CLARIFICATION'))::text AS pending
       FROM referral_requests rr
       JOIN care_missions cm ON cm.id = rr.care_mission_id
       WHERE cm.tenant_id = $1 AND rr.created_at >= $2::timestamptz`,
      [principal.tenantId, startIso]
    ),
    db.query<{ bucket: string; count: string }>(
      `SELECT TO_CHAR(event_timestamp AT TIME ZONE 'UTC', $3) AS bucket, COUNT(*)::text AS count
       FROM audit_events
       WHERE tenant_id = $1
         AND event_timestamp >= $2::timestamptz
         AND (
           action ILIKE '%TRUSTNET%'
           OR action ILIKE '%CHECKIN%'
           OR action ILIKE '%VERIFY%'
           OR entity_type ILIKE '%TRUSTNET%'
         )
       GROUP BY 1
       ORDER BY 1 ASC`,
      [principal.tenantId, startIso, fmt]
    ),
  ]);

  const mCounts = sumCounts(buckets, missionsRes.rows);
  const rCounts = sumCounts(buckets, refAcceptedRes.rows);
  const tCounts = sumCounts(buckets, trustnetRes.rows);

  const rt = refTotalsRes.rows[0] ?? { total: '0', accepted: '0', declined: '0', pending: '0' };
  const totalRefs = Number(rt.total) || 0;
  const acceptedRefs = Number(rt.accepted) || 0;
  const declinedRefs = Number(rt.declined) || 0;
  const pendingRefs = Number(rt.pending) || 0;

  return {
    period,
    dataOrigin: 'DATABASE_SYNTHETIC_DEMO',
    timeZone: 'UTC',
    capturedAt: now.toISOString(),
    metrics: {
      missionsCreated: {
        key: 'missionsCreated',
        title: 'Mission volume',
        unit: 'missions',
        definition: 'Count of care_missions created per UTC bucket inside tenant scope.',
        labels,
        data: mCounts.data,
        total: mCounts.total,
        peak: mCounts.peak,
        sourceTable: 'care_missions',
      },
      referralsAccepted: {
        key: 'referralsAccepted',
        title: 'Accepted referrals',
        unit: 'accepted',
        definition: 'Referral requests reaching ACCEPTED or HANDOVER_ACKNOWLEDGED created per UTC bucket.',
        labels,
        data: rCounts.data,
        total: rCounts.total,
        peak: rCounts.peak,
        sourceTable: 'referral_requests',
      },
      trustnetActivity: {
        key: 'trustnetActivity',
        title: 'TRUSTNET verification events',
        unit: 'events',
        definition: 'Explicitly logged verification & check-in audit events (activity count, not a quality score).',
        labels,
        data: tCounts.data,
        total: tCounts.total,
        peak: tCounts.peak,
        sourceTable: 'audit_events',
      },
    },
    referralAcceptance: {
      acceptedCount: acceptedRefs,
      totalCount: totalRefs,
      declinedCount: declinedRefs,
      pendingCount: pendingRefs,
      ratePercent: totalRefs > 0 ? Math.round((acceptedRefs / totalRefs) * 1000) / 10 : null,
      denominatorRule: 'All referral_requests in selected period and tenant scope',
    },
  };
}
