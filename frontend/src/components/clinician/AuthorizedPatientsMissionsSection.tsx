import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Info,
  MinusCircle,
  RefreshCw,
  ShieldAlert,
  Users,
} from 'lucide-react';
import type { ClinicianMissionSummary } from '../../services/clinician.service';
import {
  formatCategoryDisplay,
  formatMissionStateLabel,
  formatSeverityDisplay,
  getMissionStateTone,
  stripDemoTag,
  type MissionBadgeTone,
  type SeverityBadgeTone,
} from '../../utils/mission-display';

interface AuthorizedPatientsMissionsSectionProps {
  missions: ClinicianMissionSummary[];
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  expanded: boolean;
  onToggleExpanded: () => void;
  previewLimit?: number;
}

const SEVERITY_BADGE_STYLES: Record<SeverityBadgeTone, string> = {
  critical: 'border-[#ff4d61]/45 bg-[#ff4d61]/14 text-[#ff9aa6]',
  high: 'border-[#fb923c]/45 bg-[#fb923c]/14 text-[#fdba74]',
  moderate: 'border-[#facc15]/40 bg-[#facc15]/12 text-[#fde047]',
  low: 'border-[#00c99a]/40 bg-[#00c99a]/12 text-[#7ef2d4]',
  unspecified: 'border-[#41657a]/70 bg-[#0d2b40]/80 text-[#a9c2d0]',
};

const STATE_BADGE_STYLES: Record<MissionBadgeTone, string> = {
  critical: 'border-[#ff4d61]/40 bg-[#ff4d61]/12 text-[#ff9aa6]',
  warning: 'border-[#ffb547]/40 bg-[#ffb547]/12 text-[#ffd38f]',
  info: 'border-[#27e8f2]/35 bg-[#27e8f2]/10 text-[#9cf4fa]',
  success: 'border-[#00c99a]/40 bg-[#00c99a]/12 text-[#7ef2d4]',
  neutral: 'border-[#41657a]/70 bg-[#0d2b40]/80 text-[#a9c2d0]',
};

function SeverityBadge({ severity }: { severity: string | null | undefined }) {
  const { label, tone } = formatSeverityDisplay(severity);
  const Icon =
    tone === 'critical'
      ? ShieldAlert
      : tone === 'high'
        ? AlertTriangle
        : tone === 'moderate'
          ? AlertCircle
          : tone === 'low'
            ? CheckCircle2
            : MinusCircle;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold leading-tight tracking-wide whitespace-nowrap ${SEVERITY_BADGE_STYLES[tone]}`}
    >
      <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

function MissionStateBadge({ state }: { state: string | null | undefined }) {
  const label = formatMissionStateLabel(state);
  const tone = getMissionStateTone(state);
  const Icon =
    tone === 'critical'
      ? ShieldAlert
      : tone === 'warning'
        ? Clock
        : tone === 'success'
          ? CheckCircle2
          : tone === 'info'
            ? Info
            : MinusCircle;

  return (
    <span
      title={state ? `Mission state: ${state}` : undefined}
      className={`inline-flex max-w-full items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-medium leading-snug ${STATE_BADGE_STYLES[tone]}`}
    >
      <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span className="[overflow-wrap:anywhere]">{label}</span>
    </span>
  );
}

function TableSkeleton() {
  return (
    <div className="space-y-2.5 py-2" role="status" aria-label="Loading authorized patients and missions">
      {[0, 1, 2, 3, 4].map((row) => (
        <div
          key={row}
          className="grid grid-cols-2 gap-3 rounded-lg border border-[#17445b]/50 bg-[#092337]/40 px-4 py-3 md:grid-cols-6"
        >
          <div className="h-4 w-24 animate-pulse rounded bg-[#17445b]/60" />
          <div className="space-y-1.5">
            <div className="h-3.5 w-28 animate-pulse rounded bg-[#17445b]/60" />
            <div className="h-2.5 w-20 animate-pulse rounded bg-[#17445b]/40" />
          </div>
          <div className="hidden h-4 w-28 animate-pulse rounded bg-[#17445b]/50 md:block" />
          <div className="hidden h-5 w-16 animate-pulse rounded-full bg-[#17445b]/50 md:block" />
          <div className="hidden h-5 w-32 animate-pulse rounded-md bg-[#17445b]/50 md:block" />
          <div className="hidden h-4 w-24 animate-pulse rounded bg-[#17445b]/50 md:block" />
        </div>
      ))}
    </div>
  );
}

export function AuthorizedPatientsMissionsSection({
  missions,
  loading = false,
  error = null,
  onRetry,
  expanded,
  onToggleExpanded,
  previewLimit = 5,
}: AuthorizedPatientsMissionsSectionProps) {
  const totalCount = missions.length;
  const hasMore = totalCount > previewLimit;
  const visibleMissions = expanded ? missions : missions.slice(0, previewLimit);

  return (
    <section
      className="lg-clin-panel overflow-hidden p-4 sm:p-5"
      aria-labelledby="authorized-patients-missions-heading"
    >
      {/* Section Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#17445b]/80 pb-3.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#27e8f2]/30 bg-[#092337] text-[#27e8f2]">
            <Users className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2
              id="authorized-patients-missions-heading"
              className="font-display text-base font-bold tracking-tight text-[#eaf7fc]"
            >
              My Authorized Patients &amp; Missions
            </h2>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#27e8f2]/35 bg-[#092337] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#7ef2d4]">
              <span className="text-[#eaf7fc]">{totalCount}</span>
              <span className="text-[#96b3c4]">
                {totalCount === 1 ? 'Authorized Record' : 'Authorized Records'}
              </span>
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
          <TableSkeleton />
        ) : error ? (
          <div
            role="alert"
            className="flex flex-col items-start justify-between gap-3 rounded-xl border border-[#ff4d61]/35 bg-[#ff4d61]/10 px-4 py-4 sm:flex-row sm:items-center"
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#ff9aa6]" aria-hidden="true" />
              <p className="text-sm text-[#ffd6dc]">
                Unable to load authorized patient and mission records. Please try again.
              </p>
            </div>
            {onRetry ? (
              <button
                type="button"
                onClick={onRetry}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#ff4d61]/45 bg-[#1b1220] px-3 py-1.5 text-xs font-semibold text-[#ffd6dc] transition-colors hover:border-[#ff4d61]/80 hover:bg-[#2a1729]"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Retry</span>
              </button>
            ) : null}
          </div>
        ) : totalCount === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-[#17445b]/60 bg-[#061a2b]/60 px-4 py-10 text-center">
            <Users className="mb-2.5 h-6 w-6 text-[#6f92a6]" aria-hidden="true" />
            <p className="text-sm font-medium text-[#c6dce8]">
              No authorized patients or missions available.
            </p>
          </div>
        ) : (
          <>
            {/* Desktop & Tablet Table View */}
            <div className="hidden overflow-x-auto rounded-xl border border-[#17445b]/70 bg-[#051624]/60 md:block">
              <table className="w-full table-fixed border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#17445b] bg-[#092337]/85 text-[11px] font-semibold tracking-wider text-[#9db9c9] uppercase">
                    <th scope="col" className="w-[16%] px-4 py-3">
                      Mission
                    </th>
                    <th scope="col" className="w-[18%] px-4 py-3">
                      Patient
                    </th>
                    <th scope="col" className="w-[18%] px-4 py-3">
                      Category
                    </th>
                    <th scope="col" className="w-[12%] px-4 py-3">
                      Severity
                    </th>
                    <th scope="col" className="w-[21%] px-4 py-3">
                      State
                    </th>
                    <th scope="col" className="w-[15%] px-4 py-3">
                      Zone
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#17445b]/55">
                  {visibleMissions.map((m) => {
                    const patientName = stripDemoTag(m.patient_display_name) ?? 'Not available';
                    const patientCode = m.patient_ref_code?.trim() || 'Not available';
                    const categoryLabel = formatCategoryDisplay(m.incident_category_name);
                    const zoneLabel = stripDemoTag(m.zone_name) ?? 'Not available';

                    return (
                      <tr
                        key={m.id}
                        className="align-middle transition-colors hover:bg-[#0d2b40]/55"
                      >
                        <td className="px-4 py-3.5">
                          <span
                            title={`Mission ID: ${m.mission_code}`}
                            className="inline-block font-mono text-[12px] font-bold tracking-tight text-[#27e8f2] [overflow-wrap:anywhere]"
                          >
                            {m.mission_code || 'Not available'}
                          </span>
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="min-w-0">
                            <div className="text-[13px] font-semibold leading-snug text-[#eaf7fc] [overflow-wrap:anywhere]">
                              {patientName}
                            </div>
                            <div className="mt-0.5 font-mono text-[10px] leading-tight text-[#8eb0c3] [overflow-wrap:anywhere]">
                              {patientCode}
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-[12px] leading-snug text-[#cde2ed] [overflow-wrap:anywhere]">
                          {categoryLabel}
                        </td>
                        <td className="px-4 py-3.5">
                          <SeverityBadge severity={m.reported_severity} />
                        </td>
                        <td className="px-4 py-3.5">
                          <MissionStateBadge state={m.current_state} />
                        </td>
                        <td className="px-4 py-3.5 text-[12px] leading-snug text-[#b4cddb] [overflow-wrap:anywhere]">
                          {zoneLabel}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Card View */}
            <div className="space-y-3 md:hidden">
              {visibleMissions.map((m) => {
                const patientName = stripDemoTag(m.patient_display_name) ?? 'Not available';
                const patientCode = m.patient_ref_code?.trim() || 'Not available';
                const categoryLabel = formatCategoryDisplay(m.incident_category_name);
                const zoneLabel = stripDemoTag(m.zone_name) ?? 'Not available';

                return (
                  <article
                    key={m.id}
                    className="rounded-xl border border-[#17445b]/70 bg-[#051624]/70 p-3.5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#17445b]/50 pb-2.5">
                      <div className="min-w-0">
                        <span className="block font-mono text-[10px] font-medium uppercase tracking-wider text-[#8eb0c3]">
                          Mission
                        </span>
                        <span className="mt-0.5 block font-mono text-[13px] font-bold text-[#27e8f2] [overflow-wrap:anywhere]">
                          {m.mission_code || 'Not available'}
                        </span>
                      </div>
                      <SeverityBadge severity={m.reported_severity} />
                    </div>

                    <dl className="mt-2.5 grid grid-cols-1 gap-2.5 text-xs">
                      <div>
                        <dt className="font-mono text-[10px] uppercase tracking-wider text-[#8eb0c3]">
                          Patient
                        </dt>
                        <dd className="mt-0.5">
                          <span className="block text-[13px] font-semibold text-[#eaf7fc]">
                            {patientName}
                          </span>
                          <span className="block font-mono text-[10px] text-[#8eb0c3]">
                            {patientCode}
                          </span>
                        </dd>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <dt className="font-mono text-[10px] uppercase tracking-wider text-[#8eb0c3]">
                            Category
                          </dt>
                          <dd className="mt-0.5 text-[12px] text-[#cde2ed] [overflow-wrap:anywhere]">
                            {categoryLabel}
                          </dd>
                        </div>
                        <div>
                          <dt className="font-mono text-[10px] uppercase tracking-wider text-[#8eb0c3]">
                            Zone
                          </dt>
                          <dd className="mt-0.5 text-[12px] text-[#b4cddb] [overflow-wrap:anywhere]">
                            {zoneLabel}
                          </dd>
                        </div>
                      </div>

                      <div>
                        <dt className="mb-1 font-mono text-[10px] uppercase tracking-wider text-[#8eb0c3]">
                          State
                        </dt>
                        <dd>
                          <MissionStateBadge state={m.current_state} />
                        </dd>
                      </div>
                    </dl>
                  </article>
                );
              })}
            </div>

            {/* Record Summary Footer */}
            <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-[#17445b]/50 pt-3">
              <p className="font-mono text-[11px] text-[#96b3c4]">
                Showing <span className="font-semibold text-[#eaf7fc]">{visibleMissions.length}</span> of{' '}
                <span className="font-semibold text-[#eaf7fc]">{totalCount}</span>{' '}
                {totalCount === 1 ? 'authorized record' : 'authorized records'}
              </p>
              {hasMore ? (
                <button
                  type="button"
                  onClick={onToggleExpanded}
                  className="cursor-pointer font-mono text-[11px] font-semibold text-[#27e8f2] transition-colors hover:text-[#7ef2d4]"
                >
                  {expanded ? 'Show fewer records' : `Show all ${totalCount} records`}
                </button>
              ) : null}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
