import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  HelpCircle,
  PlugZap,
  RefreshCw,
  ServerCrash,
  X,
} from 'lucide-react';
import type { AdminServiceHealthRow } from '../../../services/admin.service';
import { formatIstTime } from '../../../utils/datetime';
import {
  normalizeServiceStatus,
  serviceBadgeClasses,
  sortServicesByPriority,
  type CanonicalServiceStatus,
  type PlatformOverallStatus,
} from './statusTypes';

interface PlatformHealthPopoverProps {
  id: string;
  platformStatus: PlatformOverallStatus;
  services: ReadonlyArray<AdminServiceHealthRow>;
  capturedAt: string | null;
  onRefresh: () => void;
  onOpenSystemHealth: () => void;
  onClose: () => void;
}

function StatusIcon({ status }: { status: CanonicalServiceStatus }) {
  switch (status) {
    case 'HEALTHY':
      return <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#7ef2d4]" aria-hidden="true" />;
    case 'DEGRADED':
      return <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#ffd38f]" aria-hidden="true" />;
    case 'UNAVAILABLE':
      return <ServerCrash className="h-3.5 w-3.5 shrink-0 text-[#ff9aa6]" aria-hidden="true" />;
    case 'NOT_CONFIGURED':
      return <PlugZap className="h-3.5 w-3.5 shrink-0 text-[#9fd8ef]" aria-hidden="true" />;
    case 'UNKNOWN':
      return <HelpCircle className="h-3.5 w-3.5 shrink-0 text-[#b7cfdd]" aria-hidden="true" />;
  }
}

export function PlatformHealthPopover({
  id,
  platformStatus,
  services,
  capturedAt,
  onRefresh,
  onOpenSystemHealth,
  onClose,
}: PlatformHealthPopoverProps) {
  const sorted = sortServicesByPriority(services);
  const healthyCount = services.filter((s) => normalizeServiceStatus(s.status) === 'HEALTHY').length;
  const unavailableCount = services.filter(
    (s) => normalizeServiceStatus(s.status) === 'UNAVAILABLE'
  ).length;
  const degradedCount = services.filter(
    (s) => normalizeServiceStatus(s.status) === 'DEGRADED'
  ).length;
  const optionalCount = services.filter((s) => {
    const n = normalizeServiceStatus(s.status);
    return n === 'NOT_CONFIGURED' || n === 'UNKNOWN';
  }).length;

  const overallBadge =
    platformStatus === 'Operational'
      ? 'border-[#00c99a]/45 bg-[#00c99a]/15 text-[#7ef2d4]'
      : platformStatus === 'Degraded'
        ? 'border-[#ffb547]/45 bg-[#ffb547]/15 text-[#ffd38f]'
        : 'border-[#ff4d61]/55 bg-[#ff4d61]/18 text-[#ff9aa6]';

  return (
    <div
      id={id}
      role="dialog"
      aria-label="Platform Health details"
      className="lg-admin-popover-in fixed inset-x-3 bottom-3 z-50 flex max-h-[75vh] flex-col overflow-hidden rounded-2xl border border-[#27e8f2]/35 bg-[#061a2b]/98 shadow-2xl backdrop-blur-xl sm:absolute sm:inset-x-auto sm:top-full sm:bottom-auto sm:left-0 sm:mt-2 sm:w-[390px] sm:max-h-[480px]"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2 border-b border-[#17445b]/80 bg-[#051624]/90 px-4 py-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Activity className="h-4 w-4 text-[#27e8f2]" aria-hidden="true" />
            <h3 className="font-display text-sm font-bold text-[#eaf7fc]">Platform Health</h3>
            <span
              className={`rounded-full border px-2 py-0.5 font-mono text-[9.5px] font-bold ${overallBadge}`}
            >
              {platformStatus}
            </span>
          </div>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-[10.5px] text-[#96b3c4]">
            <span>
              {healthyCount}/{services.length} healthy
            </span>
            {unavailableCount > 0 ? (
              <span className="font-semibold text-[#ff9aa6]">
                · {unavailableCount} unavailable
              </span>
            ) : null}
            {degradedCount > 0 ? (
              <span className="font-semibold text-[#ffd38f]">· {degradedCount} degraded</span>
            ) : null}
            {optionalCount > 0 ? <span>· {optionalCount} optional/unknown</span> : null}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={onRefresh}
            aria-label="Refresh platform health"
            title="Refresh"
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-[#17445b] bg-[#092337] text-[#a9c2d0] transition-colors hover:border-[#27e8f2]/55 hover:text-[#27e8f2]"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Platform Health panel"
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-[#17445b] bg-[#092337] text-[#a9c2d0] transition-colors hover:border-[#27e8f2]/55 hover:text-[#eaf7fc]"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Services list (critical / unavailable first) */}
      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-2.5">
        {sorted.length === 0 ? (
          <p className="rounded-xl border border-dashed border-[#17445b] p-4 text-center text-xs text-[#96b3c4]">
            No service health checks reported by the backend.
          </p>
        ) : (
          <ul className="space-y-1.5" aria-label="Backend service health checks">
            {sorted.map((s) => {
              const canon = normalizeServiceStatus(s.status);
              const isUnavailable = canon === 'UNAVAILABLE';
              return (
                <li
                  key={s.key}
                  className={`rounded-xl border px-3 py-2 text-xs ${
                    isUnavailable
                      ? 'lg-admin-critical-pulse border-[#ff4d61]/55 bg-[#2a161c]/80'
                      : canon === 'DEGRADED'
                        ? 'border-[#ffb547]/45 bg-[#2a2114]/60'
                        : 'border-[#17445b]/80 bg-[#071f31]/90'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-2 font-semibold text-[#eaf7fc]">
                      <StatusIcon status={canon} />
                      <span className="truncate">{s.label}</span>
                    </span>
                    <span
                      className={`shrink-0 rounded-full border px-2 py-0.5 font-mono text-[9px] font-bold ${serviceBadgeClasses(canon)}`}
                    >
                      {s.status}
                    </span>
                  </div>
                  {s.detail ? (
                    <p className="mt-1 pl-5.5 text-[10.5px] leading-snug text-[#9ebcd0]">
                      {s.detail}
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Footer: honest freshness + full diagnostics link */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#17445b]/80 bg-[#051624]/95 px-4 py-2.5 text-[10.5px]">
        <span className="flex items-center gap-1 font-mono text-[#8eb0c3]">
          <Clock className="h-3 w-3" aria-hidden="true" />
          <span>
            {capturedAt ? `Checked ${formatIstTime(capturedAt)}` : 'Freshness unavailable'}
          </span>
        </span>
        <button
          type="button"
          onClick={() => {
            onClose();
            onOpenSystemHealth();
          }}
          className="inline-flex cursor-pointer items-center gap-1 font-semibold text-[#27e8f2] hover:underline"
        >
          <span>View Diagnostics</span>
          <ArrowRight className="h-3 w-3" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
