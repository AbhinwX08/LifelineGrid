import { useMemo, useState } from 'react';
import { ArrowRight, ChevronDown, ChevronUp, Clock } from 'lucide-react';
import { ShowMoreToggle } from '../ui/ShowMoreToggle';
import type { HospitalActivityRow } from '../../services/hospital-ops.service';
import { formatIstDateTime, formatIstTime } from '../../utils/datetime';

export type ActivityCategory = 'ALL' | 'REFERRALS' | 'DECISIONS' | 'HANDOVER' | 'MISSION';

function classifyEvent(eventType: string): Exclude<ActivityCategory, 'ALL'> {
  const e = eventType.toUpperCase();
  if (e.includes('HANDOVER')) return 'HANDOVER';
  if (e.includes('ACCEPT') || e.includes('DECLIN') || e.includes('CANCEL') || e.includes('CLARIF')) {
    return 'DECISIONS';
  }
  if (e.includes('REFERRAL')) return 'REFERRALS';
  return 'MISSION';
}

function categoryBadgeClass(cat: Exclude<ActivityCategory, 'ALL'>): string {
  switch (cat) {
    case 'HANDOVER':
      return 'border-[#00c99a]/40 bg-[#00c99a]/15 text-[#7ef2d4]';
    case 'DECISIONS':
      return 'border-[#ffb547]/40 bg-[#ffb547]/15 text-[#ffd38f]';
    case 'REFERRALS':
      return 'border-[#27e8f2]/40 bg-[#27e8f2]/12 text-[#8df4f9]';
    default:
      return 'border-[#64748b]/50 bg-[#0d2131] text-[#b4c6d2]';
  }
}

function formatEventTitle(eventType: string): string {
  const clean = eventType.replaceAll('_', ' ').toLowerCase();
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

interface HospitalRecentActivityCardProps {
  recentActivity: HospitalActivityRow[];
  loadError?: string | null;
  onOpenIncoming: () => void;
}

export function HospitalRecentActivityCard({
  recentActivity,
  loadError = null,
  onOpenIncoming,
}: HospitalRecentActivityCardProps) {
  const [filter, setFilter] = useState<ActivityCategory>('ALL');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);

  // Deduplicate by authoritative id and sort strictly descending by valid event_occurred_at
  const normalized = useMemo(() => {
    const seen = new Set<string>();
    const list: Array<HospitalActivityRow & { category: Exclude<ActivityCategory, 'ALL'>; tsMs: number }> = [];
    for (const ev of recentActivity) {
      if (seen.has(ev.id)) continue;
      seen.add(ev.id);
      const parsed = Date.parse(ev.event_occurred_at);
      list.push({
        ...ev,
        category: classifyEvent(ev.event_type),
        tsMs: Number.isFinite(parsed) ? parsed : -1,
      });
    }
    list.sort((a, b) => b.tsMs - a.tsMs);
    return list;
  }, [recentActivity]);

  const categoryCounts = useMemo(() => {
    const counts: Record<Exclude<ActivityCategory, 'ALL'>, number> = {
      REFERRALS: 0,
      DECISIONS: 0,
      HANDOVER: 0,
      MISSION: 0,
    };
    for (const ev of normalized) counts[ev.category] += 1;
    return counts;
  }, [normalized]);

  const filtered = useMemo(
    () => (filter === 'ALL' ? normalized : normalized.filter((ev) => ev.category === filter)),
    [normalized, filter]
  );

  const visible = showAll ? filtered.slice(0, 25) : filtered.slice(0, 4);

  return (
    <div className="lg-hosp-panel flex min-w-0 flex-col p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-sm font-bold text-[#eaf7fc]">Recent Activity</h2>
        <button
          type="button"
          onClick={onOpenIncoming}
          className="inline-flex shrink-0 cursor-pointer items-center gap-1 text-[10px] font-semibold text-[#27e8f2] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27e8f2]"
        >
          <span>ED &amp; Incoming</span>
          <ArrowRight className="h-3 w-3" aria-hidden="true" />
        </button>
      </div>

      {/* Only render filter chips for categories that actually exist in the current events */}
      {normalized.length > 0 ? (
        <div className="mt-2.5 flex flex-wrap gap-1" role="tablist" aria-label="Filter recent hospital activity">
          <button
            type="button"
            role="tab"
            aria-selected={filter === 'ALL'}
            onClick={() => setFilter('ALL')}
            className={`cursor-pointer rounded-full px-2 py-0.5 text-[9.5px] font-bold transition-colors ${
              filter === 'ALL'
                ? 'bg-[#077d73] text-white'
                : 'border border-[#17445b] bg-[#061a2b] text-[#a9c2d0] hover:text-white'
            }`}
          >
            All ({normalized.length})
          </button>
          {(['REFERRALS', 'DECISIONS', 'HANDOVER', 'MISSION'] as const)
            .filter((cat) => categoryCounts[cat] > 0)
            .map((cat) => (
              <button
                key={cat}
                type="button"
                role="tab"
                aria-selected={filter === cat}
                onClick={() => setFilter(cat)}
                className={`cursor-pointer rounded-full px-2 py-0.5 text-[9.5px] font-bold transition-colors ${
                  filter === cat
                    ? 'bg-[#077d73] text-white'
                    : 'border border-[#17445b] bg-[#061a2b] text-[#a9c2d0] hover:text-white'
                }`}
              >
                {cat.charAt(0) + cat.slice(1).toLowerCase()} ({categoryCounts[cat]})
              </button>
            ))}
        </div>
      ) : null}

      {loadError && normalized.length === 0 ? (
        <p className="mt-4 rounded-xl border border-[#ff4d61]/40 bg-[#ff4d61]/10 p-3 text-[11px] text-[#ff9aa6]">
          Unable to load mission activity events right now.
        </p>
      ) : normalized.length === 0 ? (
        <p className="mt-4 text-[11px] text-[#96b3c4]">
          No recent mission events recorded for referrals addressed to this hospital.
        </p>
      ) : filtered.length === 0 ? (
        <div className="mt-4 rounded-xl border border-dashed border-[#17445b] p-3 text-center">
          <p className="text-[11px] text-[#96b3c4]">No activity matching this filter.</p>
          <button
            type="button"
            onClick={() => setFilter('ALL')}
            className="mt-1 cursor-pointer text-[10px] font-semibold text-[#27e8f2] hover:underline"
          >
            Show all activity
          </button>
        </div>
      ) : (
        <>
          <ul
            tabIndex={0}
            aria-label="Recent hospital mission events"
            className="mt-2.5 max-h-[210px] space-y-1.5 overflow-y-auto pr-1"
          >
            {visible.map((ev) => {
              const isOpen = expandedId === ev.id;
              return (
                <li
                  key={ev.id}
                  className="rounded-xl border border-[#17445b]/80 bg-[#061a2b]/90 px-2.5 py-2 text-[11px]"
                >
                  <button
                    type="button"
                    onClick={() => setExpandedId(isOpen ? null : ev.id)}
                    aria-expanded={isOpen}
                    className="flex w-full cursor-pointer items-start justify-between gap-2 text-left"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className={`rounded-full border px-1.5 py-0.2 font-mono text-[8px] font-bold ${categoryBadgeClass(ev.category)}`}>
                          {ev.category}
                        </span>
                        <span className="truncate font-semibold text-[#eaf7fc]">
                          {formatEventTitle(ev.event_type)}
                        </span>
                      </div>
                      <p className="mt-0.5 flex flex-wrap items-center gap-1.5 font-mono text-[9.5px] text-[#96b3c4]">
                        <span className="text-[#27e8f2]">{ev.mission_code}</span>
                        <span>·</span>
                        <span className="inline-flex items-center gap-0.5">
                          <Clock className="h-2.5 w-2.5" aria-hidden="true" />
                          {ev.tsMs > 0 ? formatIstTime(ev.event_occurred_at) : 'Time unavailable'}
                        </span>
                      </p>
                    </div>
                    {isOpen ? (
                      <ChevronUp className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#96b3c4]" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#96b3c4]" aria-hidden="true" />
                    )}
                  </button>

                  {isOpen ? (
                    <div className="mt-2 space-y-1 border-t border-[#17445b]/70 pt-2 font-mono text-[9.5px] text-[#c6dce8]">
                      <p>
                        Timestamp:{' '}
                        <span className="text-[#eaf7fc]">
                          {ev.tsMs > 0 ? formatIstDateTime(ev.event_occurred_at) : 'Not recorded'}
                        </span>
                      </p>
                      <p>
                        Actor role:{' '}
                        <span className="text-[#eaf7fc]">{ev.actor_role ?? 'Not recorded'}</span>
                      </p>
                      {ev.previous_state || ev.new_state ? (
                        <p>
                          Transition:{' '}
                          <span className="text-[#7ef2d4]">
                            {ev.previous_state ?? '—'} → {ev.new_state ?? '—'}
                          </span>
                        </p>
                      ) : null}
                      {ev.reason ? (
                        <p className="font-sans text-[10px] text-[#a9c2d0]">Reason: {ev.reason}</p>
                      ) : null}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
          <ShowMoreToggle
            expanded={showAll}
            onToggle={() => setShowAll((prev) => !prev)}
            totalCount={Math.min(filtered.length, 25)}
            initialCount={4}
          />
        </>
      )}
    </div>
  );
}
