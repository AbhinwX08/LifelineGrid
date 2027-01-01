import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BellOff,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  FilterX,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Timer,
  X,
} from 'lucide-react';
import {
  fetchDeadLetterEventsApi,
  fetchEventHealthApi,
  replayDeadLetterEventApi,
  type DeadLetterChannelScope,
  type DeadLetterErrorCategory,
  type DeadLetterEventDto,
  type EventHealthPayload,
} from '../../services/admin.service';
import { ApiClientError } from '../../services/http-client';
import { formatIstDateTime } from '../../utils/datetime';
import { MetallicButton } from '../ui/button-metallic';
import { AdminLifecycleEscalationsCard } from '../lifecycle/AdminLifecycleEscalationsCard';

interface AdminEventsDlqPanelProps {
  refreshSignal?: number;
}

const STALE_AFTER_MS = 120_000;

const OVERALL_TONE: Record<EventHealthPayload['outbox']['overallStatus'], string> = {
  HEALTHY: 'border-[#00c99a]/45 bg-[#00c99a]/15 text-[#7ef2d4]',
  DELAYED: 'border-[#ffb547]/45 bg-[#ffb547]/15 text-[#ffd38f]',
  RETRYING: 'border-[#27e8f2]/45 bg-[#27e8f2]/15 text-[#9cf4fa]',
  DEAD_LETTERED: 'border-[#ff4d61]/55 bg-[#ff4d61]/18 text-[#ff9aa6]',
  REDIS_UNAVAILABLE: 'border-[#ff4d61]/55 bg-[#ff4d61]/18 text-[#ff9aa6]',
  DB_UNAVAILABLE: 'border-[#ff4d61]/55 bg-[#ff4d61]/18 text-[#ff9aa6]',
};

const CHANNEL_SCOPES: ReadonlyArray<DeadLetterChannelScope> = [
  'TENANT',
  'ROLE',
  'ORG',
  'USER',
  'MISSION',
];

const ERROR_CATEGORIES: ReadonlyArray<DeadLetterErrorCategory> = [
  'REDIS_ERROR',
  'TIMEOUT',
  'CONNECTION_ERROR',
  'PAYLOAD_ERROR',
  'UNKNOWN',
];

function formatNullableCount(val: number | null | undefined, loading: boolean): string {
  if (typeof val === 'number' && Number.isFinite(val)) return String(val);
  return loading ? '…' : '—';
}

export function AdminEventsDlqPanel({ refreshSignal = 0 }: AdminEventsDlqPanelProps) {
  const [health, setHealth] = useState<EventHealthPayload | null>(null);
  const [events, setEvents] = useState<DeadLetterEventDto[]>([]);
  const [totalCount, setTotalCount] = useState<number | null>(null);
  const [hasMore, setHasMore] = useState(false);

  const [eventTypeFilter, setEventTypeFilter] = useState('');
  const [channelFilter, setChannelFilter] = useState<DeadLetterChannelScope | ''>('');
  const [categoryFilter, setCategoryFilter] = useState<DeadLetterErrorCategory | ''>('');
  const [pageSize, setPageSize] = useState<number>(25);
  const [offset, setOffset] = useState<number>(0);

  const [loading, setLoading] = useState(true);
  const [lastRefreshedAt, setLastRefreshedAt] = useState<string | null>(null);
  const [isStale, setIsStale] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unauthorized, setUnauthorized] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; message: string } | null>(
    null
  );

  const [pendingReplay, setPendingReplay] = useState<DeadLetterEventDto | null>(null);
  const [replayingId, setReplayingId] = useState<string | null>(null);

  const requestSeqRef = useRef(0);
  const lastTriggerRef = useRef<HTMLButtonElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);

  const loadAll = useCallback(
    async (signal?: AbortSignal) => {
      const seq = ++requestSeqRef.current;
      setLoading(true);
      try {
        const [healthRes, dlqRes] = await Promise.all([
          fetchEventHealthApi(signal),
          fetchDeadLetterEventsApi(
            {
              limit: pageSize,
              offset,
              eventType: eventTypeFilter.trim() || undefined,
              channelScope: channelFilter || undefined,
              errorCategory: categoryFilter || undefined,
            },
            signal
          ),
        ]);
        if (signal?.aborted || seq !== requestSeqRef.current) return;
        setHealth(healthRes.data);
        setEvents(dlqRes.data.events ?? []);
        setTotalCount(
          typeof dlqRes.data.totalCount === 'number'
            ? dlqRes.data.totalCount
            : (dlqRes.data.events?.length ?? 0)
        );
        setHasMore(Boolean(dlqRes.data.hasMore));
        setLastRefreshedAt(new Date().toISOString());
        setIsStale(false);
        setUnauthorized(false);
        setError(null);
      } catch (err) {
        if (signal?.aborted || seq !== requestSeqRef.current) return;
        if (err instanceof ApiClientError && (err.statusCode === 401 || err.statusCode === 403)) {
          // Clear cached operational data immediately when session expires or permission is revoked.
          setHealth(null);
          setEvents([]);
          setTotalCount(null);
          setHasMore(false);
          setUnauthorized(true);
          setError(
            err.statusCode === 401
              ? 'Your administrator session has expired. Please sign in again to inspect event health and DLQ records.'
              : 'You do not have administrator authorization to view event health or the dead-letter queue.'
          );
        } else {
          setIsStale(true);
          setError(
            err instanceof Error
              ? err.message
              : 'Unable to load event outbox health and dead-letter queue.'
          );
        }
      } finally {
        if (!signal?.aborted && seq === requestSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [pageSize, offset, eventTypeFilter, channelFilter, categoryFilter]
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadAll(controller.signal);
    return () => controller.abort();
  }, [loadAll, refreshSignal]);

  // Mark data stale automatically after STALE_AFTER_MS without hammering the backend.
  useEffect(() => {
    if (!lastRefreshedAt) return;
    const elapsed = Date.now() - new Date(lastRefreshedAt).getTime();
    const remaining = Math.max(0, STALE_AFTER_MS - elapsed);
    const id = window.setTimeout(() => setIsStale(true), remaining);
    return () => window.clearTimeout(id);
  }, [lastRefreshedAt]);

  // Accessible modal dialog: move focus in on open, trap Tab, close on Escape, restore focus on close.
  const closeDialog = useCallback(() => {
    setPendingReplay(null);
    window.setTimeout(() => {
      lastTriggerRef.current?.focus();
    }, 0);
  }, []);

  useEffect(() => {
    if (!pendingReplay) return;
    cancelBtnRef.current?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !replayingId) {
        e.preventDefault();
        closeDialog();
        return;
      }
      if (e.key === 'Tab' && dialogRef.current) {
        const focusables = dialogRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (focusables.length === 0) return;
        const first = focusables[0]!;
        const last = focusables[focusables.length - 1]!;
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pendingReplay, replayingId, closeDialog]);

  const confirmReplay = async () => {
    if (!pendingReplay) return;
    const target = pendingReplay;
    setReplayingId(target.sequenceId);
    setFeedback(null);
    try {
      const res = await replayDeadLetterEventApi(target.sequenceId);
      setFeedback({
        kind: 'success',
        message: `Replay requested for event #${target.sequenceId} (${target.eventType}). Status: ${res.data.status}. Publication and downstream processing run asynchronously and are not guaranteed.${res.data.requestId ? ` Ref: ${res.data.requestId}` : ''}`,
      });
      closeDialog();
      await loadAll();
    } catch (err) {
      if (err instanceof ApiClientError && (err.statusCode === 401 || err.statusCode === 403)) {
        setHealth(null);
        setEvents([]);
        setTotalCount(null);
        setUnauthorized(true);
      }
      setFeedback({
        kind: 'error',
        message:
          err instanceof Error
            ? err.message
            : `Failed to requeue dead-letter event #${target.sequenceId}.`,
      });
      closeDialog();
    } finally {
      setReplayingId(null);
    }
  };

  const resetFilters = () => {
    setEventTypeFilter('');
    setChannelFilter('');
    setCategoryFilter('');
    setOffset(0);
  };

  const outbox = health?.outbox;
  const sweep = health?.lifecycleSweep;
  const globalMetrics = health?.globalMetrics;
  const instances = health?.instances ?? [];
  const dataQuality = health?.dataQuality;
  const browserAcks = health?.browserAcks;
  const overallStatus = outbox?.overallStatus ?? null;
  const dataUnavailable = !outbox || outbox.dataSourceStatus === 'UNAVAILABLE';
  const hasFilters = Boolean(eventTypeFilter.trim() || channelFilter || categoryFilter);
  const rangeStart = events.length > 0 ? offset + 1 : 0;
  const rangeEnd = offset + events.length;

  return (
    <div className="min-w-0 max-w-full space-y-4 pb-24">
      {error ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#ff4d61]/55 bg-[#2a1219]/85 px-4 py-3 text-xs text-[#ffb4be]"
        >
          <span className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              {error}
              {!unauthorized && lastRefreshedAt
                ? ` Showing last known snapshot from ${formatIstDateTime(lastRefreshedAt)}.`
                : ''}
            </span>
          </span>
          {!unauthorized ? (
            <MetallicButton size="xs" tone="silver" onClick={() => void loadAll()}>
              <RefreshCw className="h-3 w-3" aria-hidden="true" />
              <span>Retry</span>
            </MetallicButton>
          ) : null}
        </div>
      ) : null}

      {feedback ? (
        <div
          role="status"
          aria-live="polite"
          className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-2.5 text-xs ${
            feedback.kind === 'success'
              ? 'border-[#00c99a]/45 bg-[#072b26]/85 text-[#7ef2d4]'
              : 'border-[#ff4d61]/55 bg-[#2a1219]/85 text-[#ffb4be]'
          }`}
        >
          <span className="flex items-center gap-2">
            {feedback.kind === 'success' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <span>{feedback.message}</span>
          </span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Dismiss status message"
            className="cursor-pointer rounded p-1 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-[#27e8f2]"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {/* Outbox Health Summary */}
      <section className="lg-admin-panel space-y-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#17445b]/80 pb-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <ShieldAlert className="h-4.5 w-4.5 text-[#27e8f2]" aria-hidden="true" />
              <h3 className="font-display text-sm font-bold text-[#eaf7fc]">
                Outbox Health &amp; Dead-Letter Queue
              </h3>
              {overallStatus ? (
                <span
                  className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold ${OVERALL_TONE[overallStatus]}`}
                >
                  {overallStatus.replaceAll('_', ' ')}
                </span>
              ) : (
                <span className="rounded-full border border-[#17445b] bg-[#061c2c] px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#9ebcd0]">
                  {loading ? 'LOADING' : 'UNAVAILABLE'}
                </span>
              )}
              {isStale && lastRefreshedAt ? (
                <span className="rounded-full border border-[#ffb547]/45 bg-[#2a2114]/75 px-2 py-0.5 font-mono text-[9.5px] font-bold text-[#ffd38f]">
                  STALE SNAPSHOT
                </span>
              ) : null}
            </div>
            <p className="mt-1 text-xs text-[#96b3c4]">
              On-demand snapshot (not live telemetry). Tenant backlog counts come from{' '}
              <code className="font-mono">/events/health</code>; relay, resync, and sweep totals are per API instance.
              {lastRefreshedAt ? (
                <span className="ml-1.5 font-mono text-[10.5px] text-[#b4cddb]">
                  Refreshed: {formatIstDateTime(lastRefreshedAt)}
                </span>
              ) : null}
            </p>
          </div>
          <MetallicButton size="xs" tone="silver" onClick={() => void loadAll()} disabled={loading}>
            <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>{loading ? 'Refreshing…' : 'Refresh Queue'}</span>
          </MetallicButton>
        </div>

        <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4 xl:grid-cols-8">
          {[
            {
              label: 'Pending',
              value: formatNullableCount(outbox?.pendingCount, loading),
              tone: 'text-[#eaf7fc]',
            },
            {
              label: 'Published',
              value: formatNullableCount(outbox?.publishedCount, loading),
              tone: 'text-[#7ef2d4]',
            },
            {
              label: 'In-Flight Claimed',
              value: formatNullableCount(outbox?.inFlightClaimedCount, loading),
              tone: 'text-[#9cf4fa]',
            },
            {
              label: 'Expired Claims',
              value: formatNullableCount(outbox?.expiredClaimCount, loading),
              tone:
                typeof outbox?.expiredClaimCount === 'number' && outbox.expiredClaimCount > 0
                  ? 'text-[#ffd38f]'
                  : 'text-[#eaf7fc]',
            },
            {
              label: 'Failed Attempts',
              value: formatNullableCount(outbox?.failedAttemptsCount, loading),
              tone:
                typeof outbox?.failedAttemptsCount === 'number' && outbox.failedAttemptsCount > 0
                  ? 'text-[#ffd38f]'
                  : 'text-[#eaf7fc]',
            },
            {
              label: 'Dead-Letter (5+)',
              value: formatNullableCount(outbox?.deadLetterCount, loading),
              tone:
                typeof outbox?.deadLetterCount === 'number' && outbox.deadLetterCount > 0
                  ? 'text-[#ff9aa6]'
                  : outbox?.deadLetterCount === 0
                    ? 'text-[#7ef2d4]'
                    : 'text-[#9ebcd0]',
            },
            {
              label: 'Oldest Pending Age',
              value: dataUnavailable
                ? loading
                  ? '…'
                  : '—'
                : outbox.oldestUnpublishedAgeSeconds !== null
                  ? `${outbox.oldestUnpublishedAgeSeconds}s`
                  : '0s',
              tone: 'text-[#27e8f2]',
            },
            {
              label: 'Last Published',
              value: dataUnavailable
                ? loading
                  ? '…'
                  : '—'
                : outbox.lastSuccessfulPublishAt
                  ? formatIstDateTime(outbox.lastSuccessfulPublishAt)
                  : 'None',
              tone: 'text-[#c6dce8]',
              small: true,
            },
          ].map((stat) => (
            <div
              key={stat.label}
              className="rounded-xl border border-[#17445b] bg-[#051828] px-3 py-2.5"
            >
              <p className="font-mono text-[9.5px] font-bold uppercase tracking-wide text-[#8eb0c3]">
                {stat.label}
              </p>
              <p
                className={`mt-1 font-display font-extrabold tabular-nums ${
                  stat.small ? 'text-[11px] leading-snug' : 'text-lg'
                } ${stat.tone}`}
              >
                {stat.value}
              </p>
            </div>
          ))}
        </div>

        {/* Retry Distribution, Lifecycle Sweep & Capability Disclosures */}
        <div className="grid gap-2.5 lg:grid-cols-3">
          <div className="rounded-xl border border-[#17445b] bg-[#061c2c] px-3.5 py-2.5 text-xs">
            <p className="font-mono text-[9.5px] font-bold uppercase text-[#8eb0c3]">
              Retry Distribution (Unpublished)
            </p>
            <div className="mt-2 flex flex-wrap gap-2 font-mono text-[11px]">
              <span className="rounded-md border border-[#17445b] bg-[#051828] px-2 py-0.5 text-[#eaf7fc]">
                0 tries: {formatNullableCount(outbox?.retryDistribution.attempts0, loading)}
              </span>
              <span className="rounded-md border border-[#ffb547]/40 bg-[#2a2114]/60 px-2 py-0.5 text-[#ffd38f]">
                1–4 tries: {formatNullableCount(outbox?.retryDistribution.attempts1to4, loading)}
              </span>
              <span className="rounded-md border border-[#ff4d61]/45 bg-[#2a1219]/60 px-2 py-0.5 text-[#ff9aa6]">
                5+ DLQ: {formatNullableCount(outbox?.retryDistribution.deadLetter5Plus, loading)}
              </span>
            </div>
            <p className="mt-1.5 text-[10.5px] text-[#8eb0c3]">
              Last failed publish:{' '}
              {dataUnavailable
                ? 'Unavailable'
                : outbox.lastFailedPublishAt
                  ? formatIstDateTime(outbox.lastFailedPublishAt)
                  : 'None recorded'}
            </p>
          </div>

          <div className="rounded-xl border border-[#17445b] bg-[#061c2c] px-3.5 py-2.5 text-xs">
            <div className="flex items-center gap-1.5 font-mono text-[9.5px] font-bold uppercase text-[#8eb0c3]">
              <Timer className="h-3 w-3 text-[#27e8f2]" aria-hidden="true" />
              <span>Lifecycle Sweep Scheduler (This Instance)</span>
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-[#c6dce8]">
              <span>Runs: {sweep ? sweep.totalRuns ?? 0 : '—'}</span>
              <span>Timeouts: {sweep ? sweep.totalAssignmentsTimedOut ?? 0 : '—'}</span>
              <span>Expired Ref: {sweep ? sweep.totalReferralsExpired ?? 0 : '—'}</span>
              <span>Lock Skips: {sweep ? sweep.totalLockSkips ?? 0 : '—'}</span>
              <span>
                Adminless Skips:{' '}
                <strong
                  className={
                    (sweep?.totalTenantsSkippedNoAdmin ?? 0) > 0
                      ? 'text-[#ffd38f]'
                      : 'text-[#c6dce8]'
                  }
                >
                  {sweep ? sweep.totalTenantsSkippedNoAdmin ?? 0 : '—'}
                </strong>
              </span>
            </div>
            {(sweep?.totalTenantsSkippedNoAdmin ?? 0) > 0 ? (
              <p className="mt-1.5 text-[10.5px] text-[#ffd38f]">
                Skipped tenants did not receive automated assignment timeouts because no active ADMIN attribution actor existed.
              </p>
            ) : null}
          </div>

          <div className="rounded-xl border border-[#17445b] bg-[#061c2c] px-3.5 py-2.5 text-xs">
            <div className="flex items-center gap-1.5 font-mono text-[9.5px] font-bold uppercase text-[#8eb0c3]">
              <BellOff className="h-3 w-3 text-[#ffd38f]" aria-hidden="true" />
              <span>Capability Disclosures</span>
            </div>
            <ul className="mt-1.5 grid grid-cols-1 gap-0.5 text-[10.5px] text-[#b4cddb] sm:grid-cols-2">
              <li>
                Client ACKs:{' '}
                <strong className="font-mono text-[#ffd38f]">
                  {outbox?.clientProcessingAckSupported ? 'Supported' : 'Unsupported'}
                </strong>
              </li>
              <li>
                External alerting:{' '}
                <strong className="font-mono text-[#ffd38f]">
                  {outbox?.externalAlertingSupported ? 'Configured' : 'Unavailable'}
                </strong>
              </li>
              <li>
                Real SMS: <strong className="font-mono text-[#9fd8ef]">Not configured</strong>
              </li>
              <li>
                Real email: <strong className="font-mono text-[#9fd8ef]">Not configured</strong>
              </li>
              <li>
                Live push: <strong className="font-mono text-[#9fd8ef]">Not configured</strong>
              </li>
              <li>
                Hospital HMIS: <strong className="font-mono text-[#9fd8ef]">Synthetic only</strong>
              </li>
            </ul>
          </div>
        </div>
      </section>

      {/* Cluster Instances & Distributed Health (H5) */}
      <section className="lg-admin-panel min-w-0 max-w-full overflow-hidden p-0">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#17445b]/80 px-4 py-3 sm:px-5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="font-display text-xs font-bold uppercase tracking-wide text-[#eaf7fc]">
                Cluster Instances &amp; Distributed Health
              </h4>
              {dataQuality?.partialReporting ? (
                <span className="rounded-full border border-[#ffb547]/45 bg-[#2a2114]/75 px-2 py-0.5 font-mono text-[9.5px] font-bold text-[#ffd38f]">
                  PARTIAL REPORTING
                </span>
              ) : null}
              {(dataQuality?.staleInstancesCount ?? 0) > 0 ? (
                <span className="rounded-full border border-[#ff4d61]/45 bg-[#2a1219]/75 px-2 py-0.5 font-mono text-[9.5px] font-bold text-[#ff9aa6]">
                  {dataQuality?.staleInstancesCount} STALE
                </span>
              ) : null}
            </div>
            <p className="mt-0.5 text-[11px] text-[#8eb0c3]">
              Global durable totals (outbox &amp; DLQ replay audits) are separated from per-instance heartbeats and summed reported diagnostics.
              {health?.staleThresholdSeconds
                ? ` Stale threshold: ${health.staleThresholdSeconds}s.`
                : ''}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 font-mono text-[10.5px]">
            <span className="rounded-md border border-[#00c99a]/40 bg-[#072b26]/70 px-2 py-0.5 text-[#7ef2d4]">
              Active: {formatNullableCount(globalMetrics?.instancesActiveCount, loading)}
            </span>
            <span className="rounded-md border border-[#ffb547]/40 bg-[#2a2114]/60 px-2 py-0.5 text-[#ffd38f]">
              Stale: {formatNullableCount(globalMetrics?.instancesStaleCount, loading)}
            </span>
            <span className="rounded-md border border-[#17445b] bg-[#061c2c] px-2 py-0.5 text-[#b4cddb]">
              DLQ Replays (Audit):{' '}
              {formatNullableCount(globalMetrics?.dlqReplaysRequestedTotal, loading)}
            </span>
          </div>
        </div>

        {dataQuality && dataQuality.unavailableSources.length > 0 ? (
          <div className="border-b border-[#ffb547]/35 bg-[#2a2114]/50 px-4 py-2 text-[11px] text-[#ffd38f] sm:px-5">
            Unavailable sources: <span className="font-mono">{dataQuality.unavailableSources.join(', ')}</span>
          </div>
        ) : null}

        {instances.length === 0 ? (
          <div className="px-4 py-6 text-center text-[11px] text-[#8eb0c3]">
            {dataQuality?.instanceRegistryAvailable === false
              ? 'Instance heartbeat registry is unavailable (database offline or pre-migration 0032).'
              : loading
                ? 'Loading instance heartbeats…'
                : 'No API instance heartbeats recorded yet.'}
          </div>
        ) : (
          <>
            {/* Mobile stacked cards (< 768px) */}
            <ul className="divide-y divide-[#17445b]/60 md:hidden" aria-label="API runtime instances">
              {instances.map((inst) => (
                <li key={`im-${inst.instanceId}`} className="space-y-1.5 px-4 py-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="break-all font-mono text-[10.5px] font-bold text-[#9cf4fa]">
                      {inst.instanceId.slice(0, 18)}
                      {inst.isCurrentInstance ? ' (this)' : ''}
                    </span>
                    <span
                      className={`rounded-full border px-2 py-0.5 font-mono text-[9.5px] font-bold ${
                        inst.freshness === 'ACTIVE'
                          ? 'border-[#00c99a]/45 bg-[#00c99a]/15 text-[#7ef2d4]'
                          : inst.freshness === 'STALE'
                            ? 'border-[#ff4d61]/45 bg-[#ff4d61]/15 text-[#ff9aa6]'
                            : 'border-[#17445b] bg-[#061c2c] text-[#b4cddb]'
                      }`}
                    >
                      {inst.freshness}
                    </span>
                  </div>
                  <p className="font-mono text-[9.5px] text-[#8eb0c3]">
                    {inst.freshness === 'ACTIVE'
                      ? inst.status
                      : `Last reported: ${inst.status}`}
                  </p>
                  <div className="flex flex-wrap gap-x-3 gap-y-0.5 font-mono text-[10px] text-[#c6dce8]">
                    <span>Streams: {inst.activeSseStreams}</span>
                    <span>Relayed: {inst.relayTotalRelayed}</span>
                    <span>Replays: {inst.replayRequestsTotal}</span>
                    <span>Resyncs: {inst.resyncRequiredTotal}</span>
                    <span>Age: {inst.heartbeatAgeSeconds}s</span>
                  </div>
                </li>
              ))}
            </ul>

            {/* Desktop table (>= 768px) */}
            <div className="hidden w-full max-w-full overflow-x-auto md:block">
              <table className="w-full min-w-[780px] border-collapse text-left text-xs">
                <caption className="sr-only">
                  Distributed API runtime instance heartbeats and per-instance event diagnostics
                </caption>
                <thead>
                  <tr className="border-b border-[#17445b]/80 bg-[#041422] font-mono text-[10px] uppercase tracking-wide text-[#8eb0c3]">
                    <th scope="col" className="px-4 py-2">Instance</th>
                    <th scope="col" className="px-3 py-2">Status / Freshness</th>
                    <th scope="col" className="px-3 py-2">SSE</th>
                    <th scope="col" className="px-3 py-2">Relayed / Err</th>
                    <th scope="col" className="px-3 py-2">Replay / Resync</th>
                    <th scope="col" className="px-3 py-2">Sweep Runs</th>
                    <th scope="col" className="px-4 py-2 text-right">Last Heartbeat</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#17445b]/50">
                  {instances.map((inst) => (
                    <tr key={inst.instanceId} className="hover:bg-[#092337]/50">
                      <th scope="row" className="px-4 py-2.5 font-mono text-[10.5px] font-semibold text-[#eaf7fc]">
                        <span title={inst.instanceId}>{inst.instanceId.slice(0, 18)}</span>
                        {inst.isCurrentInstance ? (
                          <span className="ml-1.5 rounded border border-[#27e8f2]/40 bg-[#062a3d] px-1 py-0.5 text-[9px] text-[#9cf4fa]">
                            THIS
                          </span>
                        ) : null}
                        <p className="font-normal text-[9.5px] text-[#8eb0c3]">
                          {inst.instanceRole} · v{inst.appVersion}
                        </p>
                      </th>
                      <td className="px-3 py-2.5 font-mono text-[10px]">
                        <span
                          className={`rounded-full border px-2 py-0.5 font-bold ${
                            inst.freshness === 'ACTIVE'
                              ? 'border-[#00c99a]/45 bg-[#00c99a]/15 text-[#7ef2d4]'
                              : inst.freshness === 'STALE'
                                ? 'border-[#ff4d61]/45 bg-[#ff4d61]/15 text-[#ff9aa6]'
                                : 'border-[#17445b] bg-[#061c2c] text-[#b4cddb]'
                          }`}
                        >
                          {inst.freshness}
                        </span>
                        <span
                          className={`ml-1.5 ${
                            inst.freshness === 'ACTIVE' ? 'text-[#9ebcd0]' : 'text-[#7f9fb1]'
                          }`}
                        >
                          {inst.freshness === 'ACTIVE'
                            ? inst.status
                            : `last reported: ${inst.status}`}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[11px] tabular-nums text-[#eaf7fc]">
                        {inst.activeSseStreams}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[11px] tabular-nums text-[#c6dce8]">
                        {inst.relayTotalRelayed} /{' '}
                        <span className={inst.relayTotalErrors > 0 ? 'text-[#ff9aa6]' : 'text-[#9ebcd0]'}>
                          {inst.relayTotalErrors}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[11px] tabular-nums text-[#c6dce8]">
                        {inst.replayRequestsTotal} / {inst.resyncRequiredTotal}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[11px] tabular-nums text-[#c6dce8]">
                        {inst.sweepTotalRuns}
                        {inst.sweepTotalTenantsFailed > 0 ? (
                          <span className="ml-1 text-[#ff9aa6]">({inst.sweepTotalTenantsFailed} fail)</span>
                        ) : null}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-[10px] text-[#9ebcd0]">
                        <p>{formatIstDateTime(inst.lastHeartbeatAt)}</p>
                        <p className="text-[#7f9fb1]">{inst.heartbeatAgeSeconds}s ago</p>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {globalMetrics?.summedInstanceDiagnostics ? (
          <div className="border-t border-[#17445b]/60 bg-[#041422]/60 px-4 py-2 text-[10.5px] text-[#8eb0c3] sm:px-5">
            <span className="font-mono text-[#c6dce8]">
              Reported Totals (Active SSE: {formatNullableCount(globalMetrics.summedInstanceDiagnostics.activeSseStreamsActiveInstances, loading)}
              {' · '}Relayed: {formatNullableCount(globalMetrics.summedInstanceDiagnostics.relayTotalRelayed, loading)}
              {' · '}Replay reqs: {formatNullableCount(globalMetrics.summedInstanceDiagnostics.replayRequestsTotal, loading)}
              {' · '}Resyncs: {formatNullableCount(globalMetrics.summedInstanceDiagnostics.resyncRequiredTotal, loading)})
            </span>
            <span className="ml-2">— {globalMetrics.summedInstanceDiagnostics.note}</span>
          </div>
        ) : null}
      </section>

      {/* Browser Processing Acknowledgements (C3) */}
      <section className="lg-admin-panel space-y-3 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#17445b]/80 pb-2.5">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="font-display text-xs font-bold uppercase tracking-wide text-[#eaf7fc]">
                Browser Processing Acknowledgements (C3)
              </h4>
              <span
                className={`rounded-full border px-2 py-0.5 font-mono text-[9.5px] font-bold ${
                  browserAcks?.dataSourceStatus === 'AVAILABLE'
                    ? 'border-[#00c99a]/45 bg-[#00c99a]/15 text-[#7ef2d4]'
                    : 'border-[#17445b] bg-[#061c2c] text-[#9ebcd0]'
                }`}
              >
                {browserAcks?.dataSourceStatus === 'AVAILABLE' ? 'AVAILABLE' : loading ? 'LOADING' : 'UNAVAILABLE'}
              </span>
            </div>
            <p className="mt-0.5 text-[11px] text-[#8eb0c3]">
              At-least-once delivery with idempotent browser processing.{' '}
              <strong className="text-[#ffd38f]">
                Browser ACKs do NOT mean dispatch, referral, or clinical handover completion.
              </strong>
            </p>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
          {[
            { label: 'Processed', value: formatNullableCount(browserAcks?.processedCount, loading), tone: 'text-[#7ef2d4]' },
            { label: 'Failed', value: formatNullableCount(browserAcks?.failedCount, loading), tone: (browserAcks?.failedCount ?? 0) > 0 ? 'text-[#ff9aa6]' : 'text-[#eaf7fc]' },
            { label: 'Retry Required', value: formatNullableCount(browserAcks?.retryRequiredCount, loading), tone: (browserAcks?.retryRequiredCount ?? 0) > 0 ? 'text-[#ffd38f]' : 'text-[#eaf7fc]' },
            { label: 'Duplicates Ignored', value: formatNullableCount(browserAcks?.totalDuplicateDeliveries, loading), tone: 'text-[#9cf4fa]' },
            { label: 'Stale Unresolved', value: formatNullableCount(browserAcks?.staleUnresolvedCount, loading), tone: (browserAcks?.staleUnresolvedCount ?? 0) > 0 ? 'text-[#ff9aa6]' : 'text-[#eaf7fc]' },
            {
              label: 'Oldest Unresolved',
              value:
                browserAcks?.dataSourceStatus === 'AVAILABLE'
                  ? browserAcks.oldestUnresolvedAgeSeconds !== null
                    ? `${browserAcks.oldestUnresolvedAgeSeconds}s`
                    : '0s'
                  : loading
                    ? '…'
                    : '—',
              tone: 'text-[#27e8f2]',
            },
          ].map((m) => (
            <div key={m.label} className="rounded-xl border border-[#17445b] bg-[#051828] px-3 py-2">
              <p className="font-mono text-[9.5px] font-bold uppercase text-[#8eb0c3]">{m.label}</p>
              <p className={`mt-0.5 font-display text-base font-extrabold tabular-nums ${m.tone}`}>{m.value}</p>
            </div>
          ))}
        </div>
        {browserAcks && browserAcks.recentFailureCategories.length > 0 ? (
          <p className="text-[10.5px] text-[#ffb4be]">
            Failure categories:{' '}
            <span className="font-mono">
              {browserAcks.recentFailureCategories.map((c) => `${c.category} (${c.count})`).join(', ')}
            </span>
          </p>
        ) : null}
      </section>

      {/* L5 Lifecycle Escalations & Overdue Operations */}
      <AdminLifecycleEscalationsCard refreshSignal={refreshSignal} />

      {/* Dead-Letter Event Table with Filters & Server-Side Pagination */}
      <section className="lg-admin-panel min-w-0 max-w-full overflow-hidden p-0">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#17445b]/80 px-4 py-3 sm:px-5">
          <div>
            <h4 className="font-display text-xs font-bold uppercase tracking-wide text-[#eaf7fc]">
              Terminal Failed Events ({totalCount !== null ? totalCount : '—'})
            </h4>
            <p className="mt-0.5 text-[11px] text-[#8eb0c3]">
              Clinical payloads are excluded. Replaying logs an immutable{' '}
              <code className="font-mono">OUTBOX_DLQ_REPLAY_REQUESTED</code> audit event and preserves failure timestamps.
            </p>
          </div>
          <span className="inline-flex items-center gap-1 font-mono text-[10px] text-[#8eb0c3]">
            <Clock className="h-3 w-3" aria-hidden="true" />
            Server-bounded (max 200)
          </span>
        </div>

        {/* Filter Toolbar */}
        <div className="flex flex-wrap items-end gap-2.5 border-b border-[#17445b]/60 bg-[#041422]/60 px-4 py-2.5 sm:px-5">
          <label className="flex min-w-[160px] flex-1 flex-col gap-1 text-[10px] font-mono uppercase text-[#8eb0c3]">
            <span>Event Type</span>
            <input
              type="text"
              value={eventTypeFilter}
              onChange={(e) => {
                setEventTypeFilter(e.target.value);
                setOffset(0);
              }}
              placeholder="e.g. mission.status.changed"
              className="rounded-lg border border-[#17445b] bg-[#061c2c] px-2.5 py-1.5 font-mono text-[11px] normal-case text-[#eaf7fc] placeholder-[#6c8fa3] focus-visible:outline-2 focus-visible:outline-[#27e8f2]"
            />
          </label>
          <label className="flex flex-col gap-1 text-[10px] font-mono uppercase text-[#8eb0c3]">
            <span>Scope</span>
            <select
              value={channelFilter}
              onChange={(e) => {
                setChannelFilter(e.target.value as DeadLetterChannelScope | '');
                setOffset(0);
              }}
              className="rounded-lg border border-[#17445b] bg-[#061c2c] px-2.5 py-1.5 font-mono text-[11px] normal-case text-[#eaf7fc] focus-visible:outline-2 focus-visible:outline-[#27e8f2]"
            >
              <option value="">All scopes</option>
              {CHANNEL_SCOPES.map((sc) => (
                <option key={sc} value={sc}>
                  {sc}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-[10px] font-mono uppercase text-[#8eb0c3]">
            <span>Error Category</span>
            <select
              value={categoryFilter}
              onChange={(e) => {
                setCategoryFilter(e.target.value as DeadLetterErrorCategory | '');
                setOffset(0);
              }}
              className="rounded-lg border border-[#17445b] bg-[#061c2c] px-2.5 py-1.5 font-mono text-[11px] normal-case text-[#eaf7fc] focus-visible:outline-2 focus-visible:outline-[#27e8f2]"
            >
              <option value="">All categories</option>
              {ERROR_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat.replaceAll('_', ' ')}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-[10px] font-mono uppercase text-[#8eb0c3]">
            <span>Page Size</span>
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setOffset(0);
              }}
              className="rounded-lg border border-[#17445b] bg-[#061c2c] px-2.5 py-1.5 font-mono text-[11px] normal-case text-[#eaf7fc] focus-visible:outline-2 focus-visible:outline-[#27e8f2]"
            >
              <option value={25}>25</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
            </select>
          </label>
          {hasFilters ? (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#17445b] bg-[#061c2c] px-2.5 py-1.5 text-[11px] font-semibold text-[#b4cddb] hover:border-[#27e8f2]/50 hover:text-white focus-visible:outline-2 focus-visible:outline-[#27e8f2]"
            >
              <FilterX className="h-3 w-3" aria-hidden="true" />
              <span>Clear Filters</span>
            </button>
          ) : null}
        </div>

        {unauthorized ? (
          <div className="px-4 py-10 text-center text-xs text-[#ff9aa6]">
            Access denied or session expired. Sensitive event data has been cleared.
          </div>
        ) : error && events.length === 0 ? (
          <div className="px-4 py-10 text-center text-xs text-[#ffb4be]">
            Dead-letter records could not be retrieved. This is an error state, not an empty queue.
          </div>
        ) : loading && events.length === 0 ? (
          <div className="px-4 py-8 text-center text-xs text-[#96b3c4]">
            Loading dead-letter queue…
          </div>
        ) : events.length === 0 ? (
          <div className="flex flex-col items-center gap-1.5 px-4 py-10 text-center">
            <CheckCircle2 className="h-6 w-6 text-[#00c99a]" aria-hidden="true" />
            <p className="text-xs font-semibold text-[#eaf7fc]">
              {hasFilters ? 'No dead-letter events match your filters' : 'Dead-letter queue is empty'}
            </p>
            <p className="text-[11px] text-[#8eb0c3]">
              {hasFilters
                ? 'Clear or adjust filters to inspect other failed events.'
                : 'No unpublished domain events have exhausted their relay retry budget.'}
            </p>
          </div>
        ) : (
          <>
            {/* Mobile stacked cards (< 768px) — zero horizontal overflow at 320px/375px */}
            <ul className="divide-y divide-[#17445b]/60 md:hidden" aria-label="Dead-letter events">
              {events.map((ev) => (
                <li key={`m-${ev.sequenceId}`} className="space-y-2 px-4 py-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-bold text-[#9cf4fa]">
                      #{ev.sequenceId} · {ev.channelScope}
                    </span>
                    <span className="font-mono text-[10.5px] font-bold text-[#ff9aa6]">
                      {ev.attempts} tries
                    </span>
                  </div>
                  <p className="break-all font-mono text-[11px] font-semibold text-[#eaf7fc]">
                    {ev.eventType}
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {ev.isSimulated ? (
                      <span className="rounded border border-[#ffb547]/40 bg-[#2a2114]/60 px-1.5 py-0.5 font-mono text-[9px] font-bold text-[#ffd38f]">
                        SIMULATED
                      </span>
                    ) : null}
                    {ev.errorCategory ? (
                      <span className="rounded border border-[#1f5672] bg-[#061c2c] px-1.5 py-0.5 font-mono text-[9px] font-bold text-[#9cf4fa]">
                        {ev.errorCategory.replaceAll('_', ' ')}
                      </span>
                    ) : null}
                  </div>
                  <p className="break-words text-[11px] text-[#cbdce6]">
                    {ev.lastError ?? 'No error summary'}
                  </p>
                  <p className="font-mono text-[10px] text-[#9ebcd0]">
                    Failed: {ev.lastFailedAt ? formatIstDateTime(ev.lastFailedAt) : '—'}
                  </p>
                  <button
                    type="button"
                    disabled={!ev.replayEligible || replayingId === ev.sequenceId}
                    onClick={(e) => {
                      lastTriggerRef.current = e.currentTarget;
                      setPendingReplay(ev);
                    }}
                    className="inline-flex min-h-[36px] w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[#326b85] bg-[#0b2a40] px-3 py-1.5 text-[11px] font-semibold text-[#eaf7fc] hover:border-[#27e8f2] focus-visible:outline-2 focus-visible:outline-[#27e8f2] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <RotateCcw className="h-3 w-3" aria-hidden="true" />
                    <span>{ev.isClaimed ? 'Claimed' : 'Replay'}</span>
                    <span className="sr-only"> event #{ev.sequenceId}</span>
                  </button>
                </li>
              ))}
            </ul>

            {/* Desktop & tablet table (>= 768px) */}
            <div className="hidden w-full max-w-full overflow-x-auto md:block">
              <table className="w-full min-w-[820px] border-collapse text-left text-xs">
                <caption className="sr-only">
                  Tenant-scoped terminally failed outbox events eligible for administrative replay
                </caption>
                <thead>
                  <tr className="border-b border-[#17445b]/80 bg-[#041422] font-mono text-[10px] uppercase tracking-wide text-[#8eb0c3]">
                    <th scope="col" className="px-4 py-2.5">Seq</th>
                    <th scope="col" className="px-3 py-2.5">Event Type</th>
                    <th scope="col" className="px-3 py-2.5">Scope / Mission</th>
                    <th scope="col" className="px-3 py-2.5">Tries</th>
                    <th scope="col" className="px-3 py-2.5">Category &amp; Error</th>
                    <th scope="col" className="px-3 py-2.5">Failed / Attempted</th>
                    <th scope="col" className="px-4 py-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#17445b]/50">
                  {events.map((ev) => (
                    <tr key={ev.sequenceId} className="hover:bg-[#092337]/50">
                      <th scope="row" className="px-4 py-3 font-mono text-[11px] font-bold text-[#9cf4fa]">
                        #{ev.sequenceId}
                      </th>
                      <td className="px-3 py-3">
                        <p className="font-mono text-[11px] font-semibold text-[#eaf7fc]">
                          {ev.eventType}
                        </p>
                        <p className="font-mono text-[9.5px] text-[#8eb0c3]" title={ev.eventId}>
                          ID: {ev.eventId.slice(0, 8)}…
                        </p>
                        {ev.isSimulated ? (
                          <span className="mt-0.5 inline-block rounded border border-[#ffb547]/40 bg-[#2a2114]/60 px-1.5 py-0.5 font-mono text-[9px] font-bold text-[#ffd38f]">
                            SIMULATED
                          </span>
                        ) : null}
                      </td>
                      <td className="px-3 py-3 text-[11px] text-[#b4cddb]">
                        <p className="font-mono">{ev.channelScope}</p>
                        {ev.careMissionId ? (
                          <p className="truncate font-mono text-[10px] text-[#8eb0c3]">
                            Mission: {ev.careMissionId.slice(0, 8)}…
                          </p>
                        ) : null}
                      </td>
                      <td className="px-3 py-3 font-mono text-[11px] font-bold text-[#ff9aa6]">
                        {ev.attempts}
                      </td>
                      <td className="max-w-[260px] px-3 py-3 text-[11px] text-[#cbdce6]">
                        {ev.errorCategory ? (
                          <span className="mb-0.5 inline-block rounded border border-[#1f5672] bg-[#061c2c] px-1.5 py-0.5 font-mono text-[9px] font-bold text-[#9cf4fa]">
                            {ev.errorCategory.replaceAll('_', ' ')}
                          </span>
                        ) : null}
                        <span className="line-clamp-2 block">{ev.lastError ?? 'No error summary'}</span>
                      </td>
                      <td className="px-3 py-3 font-mono text-[10px] text-[#9ebcd0]">
                        <p>Failed: {ev.lastFailedAt ? formatIstDateTime(ev.lastFailedAt) : '—'}</p>
                        <p className="text-[#7f9fb1]">
                          Tried: {ev.lastAttemptAt ? formatIstDateTime(ev.lastAttemptAt) : '—'}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          disabled={!ev.replayEligible || replayingId === ev.sequenceId}
                          onClick={(e) => {
                            lastTriggerRef.current = e.currentTarget;
                            setPendingReplay(ev);
                          }}
                          className="inline-flex min-h-[32px] cursor-pointer items-center gap-1.5 rounded-lg border border-[#326b85] bg-[#0b2a40] px-3 py-1 text-[11px] font-semibold text-[#eaf7fc] transition-colors hover:border-[#27e8f2] hover:bg-[#103b58] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#27e8f2] disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <RotateCcw className="h-3 w-3" aria-hidden="true" />
                          <span>{ev.isClaimed ? 'Claimed' : 'Replay'}</span>
                          <span className="sr-only"> event #{ev.sequenceId}</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {/* Pagination Footer */}
        {!unauthorized && events.length > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#17445b]/60 bg-[#041422]/60 px-4 py-2.5 text-[11px] text-[#9ebcd0] sm:px-5">
            <span className="font-mono tabular-nums">
              Showing {rangeStart}–{rangeEnd}
              {totalCount !== null ? ` of ${totalCount}` : ''}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={offset === 0 || loading}
                onClick={() => setOffset((prev) => Math.max(0, prev - pageSize))}
                className="inline-flex min-h-[32px] cursor-pointer items-center gap-1 rounded-lg border border-[#17445b] bg-[#061c2c] px-2.5 py-1 text-[11px] font-semibold text-[#cde2ed] hover:border-[#27e8f2]/60 disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-[#27e8f2]"
              >
                <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Previous</span>
              </button>
              <button
                type="button"
                disabled={!hasMore || loading}
                onClick={() => setOffset((prev) => prev + pageSize)}
                className="inline-flex min-h-[32px] cursor-pointer items-center gap-1 rounded-lg border border-[#17445b] bg-[#061c2c] px-2.5 py-1 text-[11px] font-semibold text-[#cde2ed] hover:border-[#27e8f2]/60 disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-[#27e8f2]"
              >
                <span>Next</span>
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        ) : null}
      </section>

      {/* Accessible Confirmation Dialog (focus entry, Tab trap, Escape close, focus restore) */}
      {pendingReplay ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="dlq-replay-title"
          aria-describedby="dlq-replay-desc"
        >
          <div
            ref={dialogRef}
            className="w-full max-w-md rounded-2xl border border-[#1f5672] bg-[#061a2b] p-5 text-[#eaf7fc] shadow-2xl"
          >
            <h4 id="dlq-replay-title" className="font-display text-base font-bold">
              Confirm Dead-Letter Event Replay
            </h4>
            <div id="dlq-replay-desc" className="mt-2 space-y-2 text-xs leading-relaxed text-[#b4cddb]">
              <p>
                Request another relay publication attempt for event{' '}
                <strong className="font-mono text-[#9cf4fa]">#{pendingReplay.sequenceId}</strong> (
                <span className="font-mono">{pendingReplay.eventType}</span>)?
              </p>
              <ul className="list-disc space-y-1 pl-4 text-[11px] text-[#9ebcd0]">
                <li>Replay requests another asynchronous attempt — it does not guarantee delivery.</li>
                <li>
                  The original event identifier (<span className="font-mono">{pendingReplay.eventId.slice(0, 8)}…</span>), failure timestamps, and audit history remain preserved.
                </li>
                <li>
                  An immutable <code className="font-mono">OUTBOX_DLQ_REPLAY_REQUESTED</code> record will be logged under your administrator account.
                </li>
              </ul>
            </div>
            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <button
                ref={cancelBtnRef}
                type="button"
                disabled={Boolean(replayingId)}
                onClick={closeDialog}
                className="min-h-[34px] cursor-pointer rounded-lg border border-[#1f5672] bg-[#092337] px-3.5 py-1.5 text-xs font-semibold text-[#cde2ed] hover:bg-[#0d2f49] focus-visible:outline-2 focus-visible:outline-[#27e8f2] disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={Boolean(replayingId)}
                onClick={() => void confirmReplay()}
                className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-lg border border-[#27e8f2]/70 bg-[#0e3f54] px-3.5 py-1.5 text-xs font-semibold text-[#eaf7fc] hover:bg-[#145570] focus-visible:outline-2 focus-visible:outline-[#27e8f2] disabled:opacity-50"
              >
                <RotateCcw
                  className={`h-3 w-3 ${replayingId ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>{replayingId ? 'Requesting…' : 'Confirm Replay'}</span>
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
