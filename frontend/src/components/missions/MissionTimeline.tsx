import { Clock } from 'lucide-react';
import { formatIstDateTime } from '../../utils/datetime';

export interface AuthoritativeTimelineEvent {
  id: string;
  label: string;
  occurredAt: string;
  previousState?: string | null;
  newState?: string | null;
  source?: string | null;
  detail?: string | null;
}

/**
 * Deduplicates by event ID and sorts chronologically ascending.
 * Never fabricates timestamps or invents missing intermediate milestones.
 */
export function normalizeTimelineEvents(
  events: AuthoritativeTimelineEvent[]
): AuthoritativeTimelineEvent[] {
  const seen = new Set<string>();
  const unique: AuthoritativeTimelineEvent[] = [];
  for (const ev of events) {
    if (!ev || !ev.id || !ev.occurredAt || seen.has(ev.id)) continue;
    const ms = new Date(ev.occurredAt).getTime();
    if (Number.isNaN(ms)) continue;
    seen.add(ev.id);
    unique.push(ev);
  }
  return unique.sort(
    (a, b) => new Date(a.occurredAt).getTime() - new Date(b.occurredAt).getTime()
  );
}

interface MissionTimelineProps {
  events: AuthoritativeTimelineEvent[];
  emptyMessage?: string;
}

export function MissionTimeline({
  events,
  emptyMessage = 'No recorded mission events yet.',
}: MissionTimelineProps) {
  const ordered = normalizeTimelineEvents(events);

  if (ordered.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-[#17445b] p-3 text-xs text-[#a9c2d0]">
        {emptyMessage}
      </p>
    );
  }

  return (
    <ol aria-label="Mission timeline" className="space-y-2 border-l border-[#17445b] pl-4">
      {ordered.map((ev) => (
        <li key={ev.id} className="relative text-xs">
          <span
            aria-hidden="true"
            className="absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full border border-[#27e8f2] bg-[#061a2b]"
          />
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="font-semibold text-[#eaf7fc]">{ev.label}</span>
            <time
              dateTime={ev.occurredAt}
              className="inline-flex items-center gap-1 font-mono text-[11px] text-[#88aec2]"
            >
              <Clock className="h-3 w-3" aria-hidden="true" />
              {formatIstDateTime(ev.occurredAt)}
            </time>
          </div>
          {(ev.previousState || ev.newState || ev.source) && (
            <p className="mt-0.5 font-mono text-[10px] text-[#9cb9c9]">
              {ev.previousState && ev.newState
                ? `${ev.previousState} → ${ev.newState}`
                : ev.newState ?? ''}
              {ev.source ? ` · Source: ${ev.source}` : ''}
            </p>
          )}
          {ev.detail && <p className="mt-0.5 text-[11px] text-[#cde3ee]">{ev.detail}</p>}
        </li>
      ))}
    </ol>
  );
}
