import { useMemo } from 'react';
import { Download } from 'lucide-react';
import type { AdminAnalyticsPayload } from '../../../services/admin.service';
import { ReferenceRadialRingCard } from './ReferenceRadialRingCard';
import { formatOptionalMetric, type RadialSegmentDatum } from './dataMetrics';

interface AdminReportsInsightsPanelProps {
  analytics: AdminAnalyticsPayload;
  exportingCsv: boolean;
  onExportAuditCsv: () => void;
}

export function AdminReportsInsightsPanel({
  analytics,
  exportingCsv,
  onExportAuditCsv,
}: AdminReportsInsightsPanelProps) {
  const referralItems: RadialSegmentDatum[] = useMemo(() => {
    const otherOrExpired = Math.max(
      0,
      analytics.referrals.sampleSize -
        analytics.referrals.accepted -
        analytics.referrals.pending -
        analytics.referrals.declined
    );
    const items: RadialSegmentDatum[] = [
      {
        id: 'rep-accepted',
        label: 'Accepted',
        value: analytics.referrals.accepted,
        color: '#00c99a',
        description: 'Accepted or handover-acknowledged referrals.',
      },
      {
        id: 'rep-pending',
        label: 'Pending',
        value: analytics.referrals.pending,
        color: '#27e8f2',
        description: 'Pending or awaiting clarification.',
      },
      {
        id: 'rep-declined',
        label: 'Declined',
        value: analytics.referrals.declined,
        color: '#ff4d61',
        description: 'Explicitly declined referrals.',
      },
    ];
    if (otherOrExpired > 0) {
      items.push({
        id: 'rep-expired',
        label: 'Expired / Other',
        value: otherOrExpired,
        color: '#f59e0b',
        description: 'Expired or other non-active referral outcomes.',
      });
    }
    return items;
  }, [analytics.referrals]);

  const handoverItems: RadialSegmentDatum[] = useMemo(() => {
    const inProgress = Math.max(
      0,
      analytics.handovers.initiated - analytics.handovers.completed
    );
    return [
      {
        id: 'rep-ho-done',
        label: 'Completed',
        value: analytics.handovers.completed,
        color: '#00c99a',
        description: 'Handover records completed.',
      },
      {
        id: 'rep-ho-pending',
        label: 'In Progress',
        value: inProgress,
        color: '#7c5cfc',
        description: 'Initiated handovers not yet completed.',
      },
    ];
  }, [analytics.handovers]);

  return (
    <div className="space-y-4">
      {/* Header with honest origin label & real CSV export */}
      <section className="lg-admin-panel flex flex-wrap items-center justify-between gap-3 p-4">
        <div>
          <h2 className="font-display text-base font-bold text-[#eaf7fc]">
            Reports &amp; Insights Snapshot
          </h2>
          <p className="mt-0.5 text-xs text-[#9ebcd0]">
            Derived from persisted database records (synthetic demo environment). No fabricated trends or growth deltas.
          </p>
        </div>

        <button
          type="button"
          onClick={onExportAuditCsv}
          disabled={exportingCsv}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#077d73] px-3.5 py-2 text-xs font-bold text-white transition-opacity hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{exportingCsv ? 'Exporting…' : 'Export Redacted Audit CSV'}</span>
        </button>
      </section>

      {/* Summary metric tiles */}
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            label: 'Missions Sample',
            value: String(analytics.missions.sampleSize),
            detail: `Avg assign: ${formatOptionalMetric(analytics.missions.avgMinutesToAssignment, ' min')}`,
          },
          {
            label: 'Crew Acknowledgement',
            value: formatOptionalMetric(analytics.missions.avgMinutesToCrewAck, ' min'),
            detail: 'Persisted assignment → ack',
          },
          {
            label: 'Referrals Sample',
            value: String(analytics.referrals.sampleSize),
            detail: `${analytics.referrals.accepted} accepted · ${analytics.referrals.declined} declined`,
          },
          {
            label: 'Handover Duration',
            value: formatOptionalMetric(analytics.handovers.avgDurationMinutes, ' min'),
            detail: `${analytics.handovers.completed} done / ${analytics.handovers.initiated} init`,
          },
        ].map((card) => (
          <div
            key={card.label}
            className="rounded-2xl border border-[#17445b] bg-[#061c2c] p-4"
          >
            <p className="font-mono text-[10px] font-bold uppercase tracking-wide text-[#8eb0c3]">
              {card.label}
            </p>
            <p className="mt-1.5 font-display text-2xl font-extrabold text-[#eaf7fc] tabular-nums">
              {card.value}
            </p>
            <p className="mt-1 text-[11px] text-[#9ebcd0]">{card.detail}</p>
          </div>
        ))}
      </section>

      {/* Side-by-side Reference Radial Rings */}
      <div className="grid gap-4 xl:grid-cols-2">
        <ReferenceRadialRingCard
          items={referralItems}
          title="Referral Outcomes"
          subtitle={`n=${analytics.referrals.sampleSize} referral records`}
          sourceTag="SYNTHETIC DB"
          unitLabel="referrals"
          ariaLabel="Referral outcomes radial donut chart"
        />
        <ReferenceRadialRingCard
          items={handoverItems}
          title="Handover Completion"
          subtitle={`n=${analytics.handovers.initiated} initiated handovers (${analytics.missions.sampleSize} missions)`}
          sourceTag="SYNTHETIC DB"
          unitLabel="handovers"
          ariaLabel="Handover completion radial donut chart"
        />
      </div>
    </div>
  );
}
