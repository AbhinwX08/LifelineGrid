import { useMemo, useState } from 'react';
import { Activity, ArrowRight, MapPin, ShieldAlert, Truck } from 'lucide-react';
import { ShowMoreToggle } from '../ui/ShowMoreToggle';
import type { MapMission } from '../../services/command-centre.service';

interface DispatcherActiveIncidentsPanelProps {
  missions: MapMission[];
  selectedMissionId: string | null;
  searchQuery: string;
  onSelectMission: (mission: MapMission) => void;
  onViewAll: () => void;
}

function relativeTime(iso: string | null): string {
  if (!iso) return '—';
  const mins = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60_000));
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

function severityMeta(m: MapMission) {
  if (m.hasActiveEscalation || m.canonicalStage === 'NO_ELIGIBLE_RESOURCE') {
    return {
      label: 'CRITICAL',
      badge: 'bg-[#c81e36] text-white',
      border: 'border-[#ff4d61]/55',
      iconTone: 'bg-[#ff4d61]/20 text-[#ff6b7d]',
    };
  }
  if (m.canonicalStage === 'AWAITING_ALLOCATION' || m.canonicalStage === 'CREATED') {
    return {
      label: 'HIGH',
      badge: 'bg-[#ffb547] text-[#1c1303]',
      border: 'border-[#ffb547]/45',
      iconTone: 'bg-[#ffb547]/18 text-[#ffb547]',
    };
  }
  return {
    label: 'STANDARD',
    badge: 'bg-[#35bceb] text-[#041824]',
    border: 'border-[#17445b]',
    iconTone: 'bg-[#35bceb]/18 text-[#35bceb]',
  };
}

export function DispatcherActiveIncidentsPanel({
  missions,
  selectedMissionId,
  searchQuery,
  onSelectMission,
  onViewAll,
}: DispatcherActiveIncidentsPanelProps) {
  const [filter, setFilter] = useState<'ALL' | 'ESCALATED' | 'UNASSIGNED'>('ALL');
  const [showAllIncidents, setShowAllIncidents] = useState(false);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return missions.filter((m) => {
      if (filter === 'ESCALATED' && !m.hasActiveEscalation) return false;
      if (filter === 'UNASSIGNED' && m.assignedAmbulanceCode) return false;
      if (!q) return true;
      return (
        m.missionCode.toLowerCase().includes(q) ||
        m.locationLabel.toLowerCase().includes(q) ||
        (m.assignedAmbulanceCode?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [missions, filter, searchQuery]);

  const capped = filtered.slice(0, 40);
  const visible = showAllIncidents ? capped : capped.slice(0, 8);

  return (
    <section className="lg-dispatch-panel flex h-full min-w-0 flex-col p-3.5">
      <div className="flex items-center justify-between gap-2 pb-2.5">
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-[#ff4d61] shadow-[0_0_8px_#ff4d61]" aria-hidden="true" />
          <h2 className="font-display text-sm font-bold text-[#eaf7fc]">
            Active Incidents ({filtered.length})
          </h2>
        </div>
        <button
          type="button"
          onClick={onViewAll}
          className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-semibold text-[#27e8f2] hover:underline"
        >
          <span>View All</span>
          <ArrowRight className="h-3 w-3" aria-hidden="true" />
        </button>
      </div>

      {/* Filter Pills */}
      <div className="mb-2.5 flex flex-wrap gap-1.5">
        {(['ALL', 'ESCALATED', 'UNASSIGNED'] as const).map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            className={`cursor-pointer rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold transition-colors ${
              filter === key
                ? 'border-[#27e8f2]/70 bg-[#00d5e8]/20 text-[#27e8f2]'
                : 'border-[#17445b] bg-[#061a2b] text-[#96b3c4] hover:text-[#eaf7fc]'
            }`}
          >
            {key}
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-[#17445b] p-5 text-center">
          <Activity className="h-6 w-6 text-[#96b3c4]" aria-hidden="true" />
          <p className="mt-2 text-xs font-semibold text-[#eaf7fc]">No matching incidents</p>
          <p className="mt-1 text-[11px] text-[#96b3c4]">Try clearing the search or filter.</p>
          {filter !== 'ALL' ? (
            <button
              type="button"
              onClick={() => setFilter('ALL')}
              className="mt-3 cursor-pointer rounded-full border border-[#27e8f2]/50 bg-[#0d2b40] px-3 py-1 text-[10px] font-semibold text-[#27e8f2] hover:bg-[#133b56]"
            >
              Reset Filter
            </button>
          ) : null}
        </div>
      ) : (
        <>
        <div className="space-y-2 overflow-y-auto pr-0.5" style={{ maxHeight: '420px' }}>
          {visible.map((m) => {
            const sev = severityMeta(m);
            const active = m.id === selectedMissionId;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => onSelectMission(m)}
                className={`w-full cursor-pointer rounded-xl border p-3 text-left transition-all ${
                  active
                    ? 'border-[#27e8f2] bg-[#0d2b40] shadow-[0_0_16px_-6px_rgba(39,232,242,0.55)]'
                    : `${sev.border} bg-[#061a2b]/85 hover:border-[#27e8f2]/55`
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={`rounded-md px-2 py-0.5 font-mono text-[9px] font-bold ${sev.badge}`}>
                    {sev.label}
                  </span>
                  <span className="font-mono text-[10px] text-[#96b3c4]">
                    {relativeTime(m.lastEventAt)}
                  </span>
                </div>

                <div className="mt-2 flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-mono text-xs font-bold text-[#eaf7fc]">
                      {m.missionCode}
                    </p>
                    <p className="mt-0.5 truncate text-[11px] text-[#a9c2d0]">
                      {m.canonicalStage.replaceAll('_', ' ')}
                    </p>
                  </div>
                  <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${sev.iconTone}`}>
                    {m.hasActiveEscalation ? (
                      <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <Activity className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                  </span>
                </div>

                <div className="mt-2 space-y-1 text-[10px] text-[#a9c2d0]">
                  <p className="flex items-center gap-1 truncate">
                    <MapPin className="h-3 w-3 shrink-0 text-[#27e8f2]" aria-hidden="true" />
                    <span className="truncate">{m.locationLabel}</span>
                  </p>
                  <p className="flex items-center gap-1 truncate font-mono text-[#7ef2d4]">
                    <Truck className="h-3 w-3 shrink-0" aria-hidden="true" />
                    <span>{m.assignedAmbulanceCode ?? 'Unassigned'}</span>
                  </p>
                </div>
              </button>
            );
          })}
        </div>
        <ShowMoreToggle
          expanded={showAllIncidents}
          onToggle={() => setShowAllIncidents((prev) => !prev)}
          totalCount={capped.length}
          initialCount={8}
        />
        </>
      )}
    </section>
  );
}
