import { useState } from 'react';
import { AlertTriangle, BarChart3, Clock } from 'lucide-react';
import { ShowMoreToggle } from '../ui/ShowMoreToggle';
import { formatIstTime } from '../../utils/datetime';
import type {
  AdminAlertRow,
  AdminAnalyticsPayload,
  AdminAuditEventRow,
} from '../../services/admin.service';

interface AdminOverviewBottomProps {
  analytics: AdminAnalyticsPayload;
  auditEvents: AdminAuditEventRow[];
  alerts: AdminAlertRow[];
  onOpenAnalytics: () => void;
  onOpenAudit: () => void;
  onOpenAlerts: () => void;
}

export function AdminOverviewBottom({
  analytics,
  auditEvents,
  alerts,
  onOpenAnalytics,
  onOpenAudit,
  onOpenAlerts,
}: AdminOverviewBottomProps) {
  const [chartTab, setChartTab] = useState<'referrals' | 'missions'>('referrals');
  const [showAllAudit, setShowAllAudit] = useState(false);
  const [showAllAlerts, setShowAllAlerts] = useState(false);

  const bars =
    chartTab === 'referrals'
      ? [
          { label: 'Accepted', value: analytics.referrals.accepted, color: '#00c99a' },
          { label: 'Pending', value: analytics.referrals.pending, color: '#27e8f2' },
          { label: 'Declined', value: analytics.referrals.declined, color: '#ff7888' },
          { label: 'Unconf. Cap', value: analytics.referrals.unconfirmedCapacity, color: '#ffb547' },
        ]
      : [
          { label: 'Sample', value: analytics.missions.sampleSize, color: '#27e8f2' },
          { label: 'HO Init', value: analytics.handovers.initiated, color: '#7c5cfc' },
          { label: 'HO Done', value: analytics.handovers.completed, color: '#00c99a' },
        ];

  const maxVal = Math.max(1, ...bars.map((b) => b.value));

  return (
    <div className="grid min-w-0 gap-4 lg:grid-cols-12">
      {/* Platform Analytics */}
      <section className="lg-admin-panel min-w-0 p-4 lg:col-span-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <BarChart3 className="h-4 w-4 text-[#27e8f2]" aria-hidden="true" />
            <h2 className="font-display text-xs font-bold text-[#eaf7fc]">
              Platform Analytics (Synthetic DB)
            </h2>
          </div>
          <button
            type="button"
            onClick={onOpenAnalytics}
            className="cursor-pointer text-[11px] font-semibold text-[#27e8f2] hover:underline"
          >
            View Full Report →
          </button>
        </div>

        <div className="mt-2.5 flex gap-1.5">
          {(['referrals', 'missions'] as const).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setChartTab(k)}
              className={`cursor-pointer rounded-lg px-2.5 py-1 text-[10px] font-bold ${
                chartTab === k
                  ? 'bg-[#5b46d9] text-white'
                  : 'border border-[#17445b] bg-[#061c2c] text-[#a9c2d0]'
              }`}
            >
              {k === 'referrals' ? 'Referrals' : 'Missions & Handovers'}
            </button>
          ))}
        </div>

        <div className="mt-4 grid grid-cols-[repeat(auto-fit,minmax(72px,1fr))] items-end gap-3" role="img" aria-label={`Bar chart showing ${chartTab} database counts`}>
          {bars.map((b) => {
            const pct = Math.max(8, Math.round((b.value / maxVal) * 100));
            return (
              <div key={b.label} className="flex flex-col items-center gap-1.5">
                <span className="font-mono text-xs font-bold text-[#eaf7fc] tabular-nums">{b.value}</span>
                <div className="flex h-28 w-full items-end justify-center rounded-lg bg-[#051828]/80 px-2 pb-1">
                  <div
                    className="w-full max-w-[38px] rounded-t-md transition-all"
                    style={{ height: `${pct}%`, backgroundColor: b.color }}
                  />
                </div>
                <span className="truncate text-[10px] font-medium text-[#a9c2d0]">{b.label}</span>
              </div>
            );
          })}
        </div>
      </section>

      {/* Recent Activity (real append-only audit_events) */}
      <section className="lg-admin-panel min-w-0 p-4 lg:col-span-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Clock className="h-4 w-4 text-[#27e8f2]" aria-hidden="true" />
            <h2 className="font-display text-xs font-bold text-[#eaf7fc]">Recent Activity</h2>
          </div>
          <button
            type="button"
            onClick={onOpenAudit}
            className="cursor-pointer text-[11px] font-semibold text-[#27e8f2] hover:underline"
          >
            View All →
          </button>
        </div>

        {auditEvents.length === 0 ? (
          <p className="mt-4 text-xs text-[#96b3c4]">No audit events recorded yet.</p>
        ) : (
          <>
            <ul tabIndex={0} aria-label="Recent audit events" className="mt-3 max-h-[210px] space-y-2.5 overflow-y-auto pr-1">
              {(showAllAudit ? auditEvents.slice(0, 20) : auditEvents.slice(0, 5)).map((ev) => (
                <li key={ev.id} className="flex items-start gap-2.5 text-xs">
                  <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[#27e8f2]" aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <div className="flex justify-between gap-2">
                      <span className="truncate font-mono text-[11px] font-bold text-[#eaf7fc]">
                        {ev.action}
                      </span>
                      <span className="shrink-0 font-mono text-[11px] text-[#96b3c4]">
                        {formatIstTime(ev.event_timestamp)}
                      </span>
                    </div>
                    <p className="truncate text-[10px] text-[#a9c2d0]">
                      {ev.entity_type} · {ev.actor_role ?? 'SYSTEM'}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
            <ShowMoreToggle
              expanded={showAllAudit}
              onToggle={() => setShowAllAudit((prev) => !prev)}
              totalCount={Math.min(auditEvents.length, 20)}
              initialCount={5}
            />
          </>
        )}
      </section>

      {/* Active Alerts */}
      <section className="lg-admin-panel min-w-0 p-4 lg:col-span-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <AlertTriangle className="h-4 w-4 text-[#ff7888]" aria-hidden="true" />
            <h2 className="font-display text-xs font-bold text-[#eaf7fc]">Active Alerts</h2>
          </div>
          <button
            type="button"
            onClick={onOpenAlerts}
            className="cursor-pointer text-[11px] font-semibold text-[#27e8f2] hover:underline"
          >
            View All →
          </button>
        </div>

        {alerts.length === 0 ? (
          <p className="mt-4 text-xs text-[#7ef2d4]">No active alerts reported.</p>
        ) : (
          <>
            <ul tabIndex={0} aria-label="Active alerts" className="mt-3 max-h-[210px] space-y-2 overflow-y-auto pr-1">
              {(showAllAlerts ? alerts.slice(0, 20) : alerts.slice(0, 5)).map((al) => {
                const sevClass =
                  al.severity === 'CRITICAL' || al.severity === 'HIGH'
                    ? 'border-[#ff4d61]/45 bg-[#2a161c]/70 text-[#fecdd3]'
                    : 'border-[#ffb547]/45 bg-[#2a2114]/70 text-[#fde68a]';
                return (
                  <li key={al.id} className={`rounded-xl border px-3 py-2 text-[11px] ${sevClass}`}>
                    <p className="truncate font-bold">{al.title}</p>
                    <p className="mt-0.5 truncate font-mono text-[9px] opacity-85">
                      [{al.severity}] {al.source}
                    </p>
                  </li>
                );
              })}
            </ul>
            <ShowMoreToggle
              expanded={showAllAlerts}
              onToggle={() => setShowAllAlerts((prev) => !prev)}
              totalCount={Math.min(alerts.length, 20)}
              initialCount={5}
            />
          </>
        )}
      </section>
    </div>
  );
}
