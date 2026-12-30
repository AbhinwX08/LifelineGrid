import { useState } from 'react';
import { AlertTriangle, Clock } from 'lucide-react';
import { ShowMoreToggle } from '../ui/ShowMoreToggle';
import { formatIstTime } from '../../utils/datetime';
import type {
  AdminAlertRow,
  AdminAuditEventRow,
} from '../../services/admin.service';

interface AdminOverviewBottomProps {
  auditEvents: AdminAuditEventRow[];
  alerts: AdminAlertRow[];
  onOpenAudit: () => void;
  onOpenAlerts: () => void;
}

export function AdminOverviewBottom({
  auditEvents,
  alerts,
  onOpenAudit,
  onOpenAlerts,
}: AdminOverviewBottomProps) {
  const [showAllAudit, setShowAllAudit] = useState(false);
  const [showAllAlerts, setShowAllAlerts] = useState(false);

  return (
    <div className="grid min-w-0 gap-4 lg:grid-cols-12">
      {/* Recent Activity (real append-only audit_events) */}
      <section className="lg-admin-panel min-w-0 p-4 lg:col-span-7">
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
            <ul
              tabIndex={0}
              aria-label="Recent audit events"
              className="mt-3 max-h-[210px] space-y-2.5 overflow-y-auto pr-1"
            >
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
      <section className="lg-admin-panel min-w-0 p-4 lg:col-span-5">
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
            <ul
              tabIndex={0}
              aria-label="Active alerts"
              className="mt-3 max-h-[210px] space-y-2 overflow-y-auto pr-1"
            >
              {(showAllAlerts ? alerts.slice(0, 20) : alerts.slice(0, 5)).map((al) => {
                const sevClass =
                  al.severity === 'CRITICAL'
                    ? 'border-[#ff4d61]/55 bg-[#2a161c]/80 text-[#fecdd3]'
                    : al.severity === 'HIGH'
                      ? 'border-[#fb923c]/45 bg-[#261a14]/70 text-[#fed7aa]'
                      : 'border-[#ffb547]/40 bg-[#2a2114]/65 text-[#fde68a]';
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
