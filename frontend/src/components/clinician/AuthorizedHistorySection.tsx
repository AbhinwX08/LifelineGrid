import {
  AlertTriangle,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Clock,
  Eye,
  History,
  RefreshCw,
  UserRound,
} from 'lucide-react';
import type { ClinicianTimelineEvent } from '../../services/clinician.service';
import { formatIstDateTimeSeconds } from '../../utils/datetime';
import {
  formatMissionStateLabel,
  formatReadableCode,
  getMissionStateTone,
  type MissionBadgeTone,
} from '../../utils/mission-display';
import { AnimatedClinicalCard } from '../ui/animated-clinical-card';

interface AuthorizedHistorySectionProps {
  events: ClinicianTimelineEvent[];
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  expanded: boolean;
  onToggleExpanded: () => void;
  previewLimit?: number;
}

const DOT_TONE_CLASSES: Record<MissionBadgeTone, string> = {
  critical: 'bg-[#ff4d61] ring-[#ff4d61]/25',
  warning: 'bg-[#ffb547] ring-[#ffb547]/25',
  info: 'bg-[#27e8f2] ring-[#27e8f2]/25',
  success: 'bg-[#00c99a] ring-[#00c99a]/25',
  neutral: 'bg-[#6f92a6] ring-[#6f92a6]/25',
};

const STATE_PILL_CLASSES: Record<MissionBadgeTone, string> = {
  critical: 'border-[#ff4d61]/40 bg-[#ff4d61]/12 text-[#ff9aa6]',
  warning: 'border-[#ffb547]/40 bg-[#ffb547]/12 text-[#ffd38f]',
  info: 'border-[#27e8f2]/35 bg-[#27e8f2]/10 text-[#9cf4fa]',
  success: 'border-[#00c99a]/40 bg-[#00c99a]/12 text-[#7ef2d4]',
  neutral: 'border-[#41657a]/70 bg-[#0d2b40]/80 text-[#a9c2d0]',
};

function formatActorRoleLabel(role: string | null | undefined): string {
  const raw = role?.trim();
  if (!raw) return 'System';
  return formatReadableCode(raw, 'System');
}

export function AuthorizedHistorySection({
  events,
  loading = false,
  error = null,
  onRetry,
  expanded,
  onToggleExpanded,
  previewLimit = 5,
}: AuthorizedHistorySectionProps) {
  const totalCount = events.length;
  const hasMore = totalCount > previewLimit;
  const visibleEvents = expanded ? events : events.slice(0, previewLimit);

  const uniqueMissionCount = new Set(
    events.map((ev) => ev.care_mission_id || ev.mission_code).filter(Boolean)
  ).size;
  const latestTimestamp = events[0]?.event_occurred_at
    ? formatIstDateTimeSeconds(events[0].event_occurred_at)
    : 'Not available';

  return (
    <section
      className="lg-clin-panel overflow-hidden p-4 sm:p-5"
      aria-labelledby="authorized-history-heading"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#17445b]/80 pb-3.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#27e8f2]/30 bg-[#092337] text-[#27e8f2]">
            <History className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2
              id="authorized-history-heading"
              className="font-display text-base font-bold tracking-tight text-[#eaf7fc]"
            >
              Authorized Mission &amp; Care-Team History
            </h2>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#27e8f2]/35 bg-[#092337] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#7ef2d4]">
              <span className="text-[#eaf7fc]">{totalCount}</span>
              <span className="text-[#96b3c4]">{totalCount === 1 ? 'Event' : 'Events'}</span>
            </span>
          </div>
        </div>

        {hasMore ? (
          <button
            type="button"
            onClick={onToggleExpanded}
            aria-expanded={expanded}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#27e8f2]/40 bg-[#092337] px-3.5 py-1.5 font-mono text-[11px] font-semibold text-[#7ef2d4] transition-colors hover:border-[#27e8f2]/75 hover:bg-[#0d334c] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27e8f2]/60"
          >
            <span>{expanded ? 'View Less' : 'View More'}</span>
            {expanded ? (
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
        ) : null}
      </div>

      {/* Body States */}
      <div className="mt-4">
        {loading ? (
          <div className="space-y-3" role="status" aria-label="Loading mission history">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-20 animate-pulse rounded-xl border border-[#17445b]/50 bg-[#092337]/40"
              />
            ))}
          </div>
        ) : error ? (
          <div
            role="alert"
            className="flex flex-col items-start justify-between gap-3 rounded-xl border border-[#ff4d61]/35 bg-[#ff4d61]/10 px-4 py-4 sm:flex-row sm:items-center"
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#ff9aa6]" aria-hidden="true" />
              <p className="text-sm text-[#ffd6dc]">
                Unable to load authorized mission history. Please try again.
              </p>
            </div>
            {onRetry ? (
              <button
                type="button"
                onClick={onRetry}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#ff4d61]/45 bg-[#1b1220] px-3 py-1.5 text-xs font-semibold text-[#ffd6dc] transition-colors hover:border-[#ff4d61]/80"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Retry</span>
              </button>
            ) : null}
          </div>
        ) : totalCount === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-[#17445b]/60 bg-[#061a2b]/60 px-4 py-10 text-center">
            <History className="mb-2.5 h-6 w-6 text-[#6f92a6]" aria-hidden="true" />
            <p className="text-sm font-medium text-[#c6dce8]">
              No authorized mission or care-team history events recorded yet.
            </p>
          </div>
        ) : (
          <>
            {/* Compact Real-Data Summary Row */}
            <div className="mb-4 grid gap-3 sm:grid-cols-3">
              <AnimatedClinicalCard
                disableTilt
                variant="blue"
                category="Total Events"
                title="Recorded History"
                primaryValue={totalCount}
                className="p-3.5 sm:p-4"
              />
              <AnimatedClinicalCard
                disableTilt
                variant="green"
                category="Care Scope"
                title="Missions Represented"
                primaryValue={uniqueMissionCount}
                className="p-3.5 sm:p-4"
              />
              <AnimatedClinicalCard
                disableTilt
                variant="neutral"
                category="Most Recent Activity"
                title="Latest Event (IST)"
                subtitle={latestTimestamp}
                className="p-3.5 sm:p-4"
              />
            </div>

            {/* Chronological Timeline */}
            <ol className="relative space-y-3 border-l border-[#1e5c78]/80 pl-5">
              {visibleEvents.map((ev, index) => {
                const isLatest = index === 0;
                const stateTone = getMissionStateTone(ev.new_state ?? ev.event_type);
                const eventLabel = formatReadableCode(ev.event_type, 'Activity Recorded');
                const actorLabel = formatActorRoleLabel(ev.actor_role);
                const visibilityLabel = formatReadableCode(ev.visibility_scope, 'Care Team');
                const hasStateTransition = Boolean(ev.previous_state || ev.new_state);

                return (
                  <li
                    key={ev.id}
                    className={`relative rounded-xl border p-3.5 transition-colors ${
                      isLatest
                        ? 'border-[#27e8f2]/45 bg-[#082237]/90'
                        : 'border-[#17445b]/70 bg-[#051827]/75 hover:bg-[#071f32]/85'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`absolute top-4 -left-[25px] h-2.5 w-2.5 rounded-full ring-4 ${DOT_TONE_CLASSES[stateTone]}`}
                    />

                    {/* Row 1: Mission + Event + Timestamp */}
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-[#27e8f2]">
                          {ev.mission_code}
                        </span>
                        <span className="text-xs font-semibold text-[#eaf7fc]">
                          {eventLabel}
                        </span>
                        {isLatest ? (
                          <span className="rounded-full border border-[#27e8f2]/40 bg-[#27e8f2]/12 px-2 py-0.5 text-[10px] font-semibold text-[#9cf4fa]">
                            Latest
                          </span>
                        ) : null}
                      </div>

                      <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[#96b3c4]">
                        <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                        {formatIstDateTimeSeconds(ev.event_occurred_at)}
                      </span>
                    </div>

                    {/* Row 2: State Transition Chip (when real states exist) */}
                    {hasStateTransition ? (
                      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
                        {ev.previous_state ? (
                          <span className="rounded-md border border-[#41657a]/70 bg-[#0d2b40]/80 px-2 py-0.5 text-[#a9c2d0]">
                            {formatMissionStateLabel(ev.previous_state)}
                          </span>
                        ) : null}
                        {ev.previous_state && ev.new_state ? (
                          <ArrowRight className="h-3 w-3 shrink-0 text-[#6f92a6]" aria-hidden="true" />
                        ) : null}
                        {ev.new_state ? (
                          <span
                            className={`rounded-md border px-2 py-0.5 font-medium ${STATE_PILL_CLASSES[stateTone]}`}
                          >
                            {formatMissionStateLabel(ev.new_state)}
                          </span>
                        ) : null}
                      </div>
                    ) : null}

                    {/* Row 3: Reason / Description */}
                    <p className="mt-2 text-xs leading-relaxed text-[#cde2ed] [overflow-wrap:anywhere]">
                      {ev.reason?.trim() || 'State transition recorded.'}
                    </p>

                    {/* Row 4: Actor & Visibility Metadata */}
                    <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-[#17445b]/50 pt-2 text-[11px] text-[#8eb0c3]">
                      <span className="inline-flex items-center gap-1">
                        <UserRound className="h-3 w-3 shrink-0 text-[#7ef2d4]" aria-hidden="true" />
                        <span className="font-medium text-[#a9c2d0]">Actor:</span>
                        <span>{actorLabel}</span>
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Eye className="h-3 w-3 shrink-0 text-[#9db9c9]" aria-hidden="true" />
                        <span className="font-medium text-[#a9c2d0]">Visibility:</span>
                        <span>{visibilityLabel}</span>
                      </span>
                    </div>
                  </li>
                );
              })}
            </ol>

            {/* Footer Summary */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#17445b]/50 pt-3">
              <p className="font-mono text-[11px] text-[#96b3c4]">
                Showing <span className="font-semibold text-[#eaf7fc]">{visibleEvents.length}</span> of{' '}
                <span className="font-semibold text-[#eaf7fc]">{totalCount}</span>{' '}
                {totalCount === 1 ? 'historical event' : 'historical events'}
              </p>
              {hasMore ? (
                <button
                  type="button"
                  onClick={onToggleExpanded}
                  className="cursor-pointer font-mono text-[11px] font-semibold text-[#27e8f2] transition-colors hover:text-[#7ef2d4]"
                >
                  {expanded ? 'Show fewer events' : `Show all ${totalCount} events`}
                </button>
              ) : null}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
