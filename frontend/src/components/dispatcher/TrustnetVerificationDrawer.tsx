import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Lock,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  fetchResourceEvidenceApi,
  type EvidenceRecordItem,
  type TrustnetPassportStatus,
  type TrustnetResourceItem,
} from '../../services/trustnet.service';
import { formatIstDateTimeSeconds } from '../../utils/datetime';

interface TrustnetVerificationDrawerProps {
  open: boolean;
  onClose: () => void;
  resources: TrustnetResourceItem[];
  focusedResourceCode?: string | null;
  onOpenFullRegistry?: () => void;
}

type StatusFilter = 'ALL' | 'SUSPENDED' | 'PENDING_STALE' | 'VERIFIED';

function statusMeta(status: TrustnetPassportStatus) {
  switch (status) {
    case 'VERIFIED_CURRENT':
      return {
        label: 'Verified',
        tone: 'border-[#00c99a]/50 bg-[#00c99a]/15 text-[#7ef2d4]',
        dot: 'bg-[#00c99a]',
      };
    case 'SUSPENDED':
      return {
        label: 'Suspended',
        tone: 'border-[#ff4d61]/55 bg-[#ff4d61]/18 text-[#ff9aa6]',
        dot: 'bg-[#ff4d61]',
      };
    case 'STALE':
      return {
        label: 'Stale',
        tone: 'border-[#ffb547]/50 bg-[#ffb547]/15 text-[#ffd38f]',
        dot: 'bg-[#ffb547]',
      };
    case 'REPORTED':
      return {
        label: 'Reported',
        tone: 'border-[#35bceb]/50 bg-[#35bceb]/15 text-[#8ce0ff]',
        dot: 'bg-[#35bceb]',
      };
    default:
      return {
        label: 'Unknown',
        tone: 'border-[#8495a3]/45 bg-[#8495a3]/15 text-[#d4dfe6]',
        dot: 'bg-[#8495a3]',
      };
  }
}

function shortVerificationReason(item: TrustnetResourceItem): string {
  const raw = `${item.suspension_reason ?? ''} ${item.status_reason ?? ''}`.toLowerCase();
  if (item.verification_status === 'VERIFIED_CURRENT') {
    return 'Verified current.';
  }
  if (item.verification_status === 'SUSPENDED') {
    if (/defib|equip|oxygen|stretcher|battery|device/.test(raw)) {
      return 'Equipment verification failed.';
    }
    if (/permit|compliance|license|doc|insurance/.test(raw)) {
      return 'Compliance review pending.';
    }
    if (/crew|shift|check-?in|expired|stale/.test(raw)) {
      return 'Crew verification expired.';
    }
    return 'Dispatch eligibility restricted.';
  }
  if (item.verification_status === 'STALE') {
    if (/crew|shift|check-?in|expired/.test(raw)) {
      return 'Crew verification expired.';
    }
    return 'Verification evidence expired.';
  }
  if (item.verification_status === 'REPORTED') {
    return 'Awaiting verification review.';
  }
  return 'Verification status unknown.';
}

function compactIstTimestamp(iso: string | null): string {
  if (!iso) return 'Never checked';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Time unavailable';
  const datePart = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
  }).format(d);
  const timePart = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(d);
  return `${datePart} · ${timePart}`;
}

export function TrustnetVerificationFloatingButton({
  resources,
  onClick,
}: {
  resources: TrustnetResourceItem[];
  onClick: () => void;
}) {
  const suspendedCount = resources.filter((r) => r.verification_status === 'SUSPENDED').length;
  const staleOrUnknownCount = resources.filter(
    (r) =>
      r.verification_status === 'STALE' ||
      r.verification_status === 'UNKNOWN' ||
      r.verification_status === 'REPORTED'
  ).length;
  const issueCount = suspendedCount + staleOrUnknownCount;
  const hasSuspended = suspendedCount > 0;

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Open TRUSTNET Verification drawer${issueCount > 0 ? `, ${issueCount} items need review` : ''}`}
      className={`fixed left-4 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-30 inline-flex cursor-pointer items-center gap-2 rounded-full border px-3.5 py-2 text-xs font-bold shadow-[0_12px_28px_-10px_rgba(0,0,0,0.75)] backdrop-blur-md transition-colors sm:left-auto sm:right-[252px] lg:bottom-[26px] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#27e8f2] focus-visible:ring-offset-2 focus-visible:ring-offset-[#041421] ${
        hasSuspended
          ? 'border-[#ff4d61]/60 bg-[#0b1f30]/95 text-[#eaf7fc] hover:border-[#ff4d61]'
          : issueCount > 0
            ? 'border-[#ffb547]/55 bg-[#0b1f30]/95 text-[#eaf7fc] hover:border-[#ffb547]'
            : 'border-[#17445b] bg-[#092337]/95 text-[#eaf7fc] hover:border-[#27e8f2]'
      }`}
    >
      <span className="relative flex items-center justify-center">
        {hasSuspended ? (
          <ShieldAlert className="h-4 w-4 text-[#ff6b7d]" aria-hidden="true" />
        ) : (
          <ShieldCheck className="h-4 w-4 text-[#00c99a]" aria-hidden="true" />
        )}
        {hasSuspended ? (
          <span
            className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-[#ff4d61]"
            aria-hidden="true"
          />
        ) : null}
      </span>
      <span>Verification</span>
      {issueCount > 0 ? (
        <span
          className={`inline-flex h-5 min-w-[20px] items-center justify-center rounded-full px-1.5 font-mono text-[10px] font-bold ${
            hasSuspended
              ? 'bg-[#c81e36] text-white'
              : 'bg-[#ffb547] text-[#1c1303]'
          }`}
        >
          {issueCount}
        </span>
      ) : null}
    </button>
  );
}

export function TrustnetVerificationDrawer({
  open,
  onClose,
  resources,
  focusedResourceCode,
  onOpenFullRegistry,
}: TrustnetVerificationDrawerProps) {
  const reducedMotion = useReducedMotion();
  const [filter, setFilter] = useState<StatusFilter>('ALL');
  const [expandedTechIds, setExpandedTechIds] = useState<Set<string>>(() => new Set());
  const [evidenceCache, setEvidenceCache] = useState<Record<string, EvidenceRecordItem[]>>({});
  const [evidenceLoading, setEvidenceLoading] = useState<Record<string, boolean>>({});
  const [evidenceError, setEvidenceError] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const counts = useMemo(() => {
    const verified = resources.filter((r) => r.verification_status === 'VERIFIED_CURRENT').length;
    const suspended = resources.filter((r) => r.verification_status === 'SUSPENDED').length;
    const pending = resources.filter(
      (r) =>
        r.verification_status === 'STALE' ||
        r.verification_status === 'REPORTED' ||
        r.verification_status === 'UNKNOWN'
    ).length;
    return { verified, suspended, pending, total: resources.length };
  }, [resources]);

  const overallStatus =
    counts.suspended > 0
      ? { label: 'Attention Required', tone: 'text-[#ff8f9c]', border: 'border-[#ff4d61]/45 bg-[#ff4d61]/12' }
      : counts.pending > 0
        ? { label: 'Reviews Pending', tone: 'text-[#ffd38f]', border: 'border-[#ffb547]/45 bg-[#ffb547]/12' }
        : { label: 'All Verified', tone: 'text-[#7ef2d4]', border: 'border-[#00c99a]/45 bg-[#00c99a]/12' };

  const visibleResources = useMemo(() => {
    const filtered = resources.filter((r) => {
      if (filter === 'SUSPENDED') return r.verification_status === 'SUSPENDED';
      if (filter === 'PENDING_STALE') {
        return (
          r.verification_status === 'STALE' ||
          r.verification_status === 'REPORTED' ||
          r.verification_status === 'UNKNOWN'
        );
      }
      if (filter === 'VERIFIED') return r.verification_status === 'VERIFIED_CURRENT';
      return true;
    });
    // Sort suspended first, focused resource pinned to top
    return [...filtered].sort((a, b) => {
      if (focusedResourceCode) {
        if (a.resource_code === focusedResourceCode) return -1;
        if (b.resource_code === focusedResourceCode) return 1;
      }
      const rank = (s: TrustnetPassportStatus) =>
        s === 'SUSPENDED' ? 0 : s === 'STALE' ? 1 : s === 'UNKNOWN' ? 2 : s === 'REPORTED' ? 3 : 4;
      return rank(a.verification_status) - rank(b.verification_status);
    });
  }, [resources, filter, focusedResourceCode]);

  const toggleTechnical = async (item: TrustnetResourceItem) => {
    const id = item.resource_id;
    const isOpening = !expandedTechIds.has(id);
    setExpandedTechIds((prev) => {
      const next = new Set(prev);
      if (isOpening) next.add(id);
      else next.delete(id);
      return next;
    });

    if (isOpening && !evidenceCache[id] && !evidenceLoading[id]) {
      setEvidenceLoading((p) => ({ ...p, [id]: true }));
      setEvidenceError((p) => ({ ...p, [id]: '' }));
      try {
        const list = await fetchResourceEvidenceApi(id);
        setEvidenceCache((p) => ({ ...p, [id]: list }));
      } catch (err) {
        setEvidenceError((p) => ({
          ...p,
          [id]: err instanceof Error ? err.message : 'Unable to load evidence records.',
        }));
      } finally {
        setEvidenceLoading((p) => ({ ...p, [id]: false }));
      }
    }
  };

  return (
    <AnimatePresence>
      {open ? (
        <div
          className="fixed inset-0 z-50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="TRUSTNET Verification"
        >
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reducedMotion ? 0 : 0.18 }}
            onClick={onClose}
            className="absolute inset-0 bg-[#020a12]/65 backdrop-blur-[2px]"
          />

          {/* Slide-Over Panel */}
          <motion.aside
            initial={reducedMotion ? { opacity: 0 } : { x: '100%' }}
            animate={reducedMotion ? { opacity: 1 } : { x: 0 }}
            exit={reducedMotion ? { opacity: 0 } : { x: '100%' }}
            transition={
              reducedMotion
                ? { duration: 0.12 }
                : { type: 'spring', stiffness: 360, damping: 36 }
            }
            className="relative flex h-full w-full flex-col border-l border-[#17445b] bg-[#051828] text-[#eaf7fc] shadow-2xl sm:max-w-[440px]"
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-3 border-b border-[#17445b] px-4 py-3.5">
              <div>
                <h2 className="flex items-center gap-2 font-display text-base font-extrabold text-[#eaf7fc]">
                  <ShieldCheck className="h-4.5 w-4.5 text-[#00c99a]" aria-hidden="true" />
                  <span>TRUSTNET Verification</span>
                </h2>
                <p className="mt-0.5 text-[11px] text-[#96b3c4]">
                  {counts.total} tracked resources · Server-verified provenance
                </p>
              </div>
              <button
                type="button"
                aria-label="Close verification drawer"
                onClick={onClose}
                className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-[#17445b] bg-[#092337] text-[#a9c2d0] hover:border-[#27e8f2] hover:text-white"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {/* Summary Metrics */}
            <div className="space-y-3 border-b border-[#17445b]/80 bg-[#041421]/70 px-4 py-3">
              <div className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs ${overallStatus.border}`}>
                <span className="text-[#cde3ee]">Overall Status</span>
                <span className={`font-mono font-bold ${overallStatus.tone}`}>
                  {overallStatus.label}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-lg border border-[#17445b] bg-[#061a2b] px-2 py-2">
                  <p className="font-display text-lg font-extrabold text-[#00c99a] tabular-nums">
                    {counts.verified}
                  </p>
                  <p className="text-[10px] text-[#96b3c4]">Verified</p>
                </div>
                <div className="rounded-lg border border-[#17445b] bg-[#061a2b] px-2 py-2">
                  <p className="font-display text-lg font-extrabold text-[#ff6b7d] tabular-nums">
                    {counts.suspended}
                  </p>
                  <p className="text-[10px] text-[#96b3c4]">Suspended</p>
                </div>
                <div className="rounded-lg border border-[#17445b] bg-[#061a2b] px-2 py-2">
                  <p className="font-display text-lg font-extrabold text-[#ffd38f] tabular-nums">
                    {counts.pending}
                  </p>
                  <p className="text-[10px] text-[#96b3c4]">Pending</p>
                </div>
              </div>

              {/* Filter Tabs */}
              <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter verification resources">
                {(
                  [
                    ['ALL', `All (${counts.total})`],
                    ['SUSPENDED', `Suspended (${counts.suspended})`],
                    ['PENDING_STALE', `Pending (${counts.pending})`],
                    ['VERIFIED', `Verified (${counts.verified})`],
                  ] as Array<[StatusFilter, string]>
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={filter === key}
                    onClick={() => setFilter(key)}
                    className={`cursor-pointer rounded-full border px-2.5 py-0.5 text-[10px] font-semibold transition-colors ${
                      filter === key
                        ? 'border-[#27e8f2] bg-[#0d354d] text-white'
                        : 'border-[#17445b] bg-transparent text-[#96b3c4] hover:text-[#eaf7fc]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Resource List */}
            <div className="flex-1 space-y-2.5 overflow-y-auto px-4 py-3">
              {visibleResources.length === 0 ? (
                <div className="flex h-36 flex-col items-center justify-center rounded-xl border border-dashed border-[#17445b] text-center text-xs text-[#96b3c4]">
                  <ShieldCheck className="h-5 w-5 text-[#00c99a]" aria-hidden="true" />
                  <p className="mt-2 font-semibold text-[#eaf7fc]">No resources in this view</p>
                </div>
              ) : (
                visibleResources.map((item) => {
                  const meta = statusMeta(item.verification_status);
                  const isSuspended = item.verification_status === 'SUSPENDED';
                  const isExpanded = expandedTechIds.has(item.resource_id);
                  const evList = evidenceCache[item.resource_id];
                  const evLoading = Boolean(evidenceLoading[item.resource_id]);
                  const evErr = evidenceError[item.resource_id];

                  return (
                    <article
                      key={item.passport_id}
                      className={`rounded-xl border p-3 text-xs ${
                        isSuspended
                          ? 'border-[#ff4d61]/50 bg-[#1a131c]/70'
                          : focusedResourceCode === item.resource_code
                            ? 'border-[#27e8f2]/70 bg-[#092337]'
                            : 'border-[#17445b] bg-[#061a2b]/90'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-xs font-bold text-[#eaf7fc]">
                              {item.resource_code}
                            </span>
                            <span className="rounded bg-[#0d2b40] px-1.5 py-0.5 font-mono text-[9px] text-[#96b3c4]">
                              {item.resource_type}
                            </span>
                          </div>
                          <p className="mt-0.5 truncate text-[10.5px] text-[#96b3c4]">
                            {item.organization_name.replace(/\s*\[DEMO\]/i, '')}
                          </p>
                        </div>
                        <span
                          className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[9.5px] font-bold ${meta.tone}`}
                        >
                          <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} aria-hidden="true" />
                          {meta.label}
                        </span>
                      </div>

                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <p className={isSuspended ? 'font-semibold text-[#fecaca]' : 'text-[#b5cdd9]'}>
                          {isSuspended ? (
                            <span className="inline-flex items-center gap-1">
                              <Lock className="h-3 w-3 shrink-0 text-[#ff6b7d]" aria-hidden="true" />
                              <span>{shortVerificationReason(item)}</span>
                            </span>
                          ) : (
                            shortVerificationReason(item)
                          )}
                        </p>
                        <span className="font-mono text-[9.5px] text-[#7fa0b3]">
                          {compactIstTimestamp(item.verification_timestamp)}
                        </span>
                      </div>

                      {/* Expandable View Details (Complete Original + Technical Info) */}
                      <div className="mt-2 border-t border-[#17445b]/70 pt-2">
                        <button
                          type="button"
                          onClick={() => void toggleTechnical(item)}
                          aria-expanded={isExpanded}
                          className="flex w-full cursor-pointer items-center justify-between gap-2 text-left text-[10.5px] font-semibold text-[#7cd4e0] hover:text-[#eaf7fc]"
                        >
                          <span>{isExpanded ? 'Hide Details' : 'View Details →'}</span>
                          {isExpanded ? (
                            <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                        </button>

                        {isExpanded ? (
                          <div className="mt-2 space-y-2 rounded-lg border border-[#17445b]/70 bg-[#041421] p-2.5 text-[10px] text-[#a9c2d0]">
                            {isSuspended ? (
                              <div className="flex items-start gap-2 rounded-md border border-[#ff4d61]/40 bg-[#ff4d61]/12 p-2 text-[#fecaca]">
                                <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#ff6b7d]" aria-hidden="true" />
                                <div>
                                  <p className="font-bold">Dispatch restricted — Not eligible</p>
                                  <p className="mt-0.5 opacity-95">
                                    {item.suspension_reason ||
                                      item.status_reason ||
                                      'Requires authorized backend review and reinstatement.'}
                                  </p>
                                </div>
                              </div>
                            ) : item.status_reason ? (
                              <p className="text-[#cde3ee]">{item.status_reason}</p>
                            ) : null}

                            <dl className="space-y-1 font-mono">
                              <div className="flex justify-between gap-2">
                                <dt className="text-[#7fa0b3]">Last Checked</dt>
                                <dd className="text-right text-[#eaf7fc]">
                                  {item.verification_timestamp
                                    ? formatIstDateTimeSeconds(item.verification_timestamp)
                                    : 'Never'}
                                </dd>
                              </div>
                              <div className="flex justify-between gap-2">
                                <dt className="text-[#7fa0b3]">Evidence Ref</dt>
                                <dd className="truncate text-right text-[#eaf7fc]">
                                  {item.evidence_reference ?? 'None recorded'}
                                </dd>
                              </div>
                              <div className="flex justify-between gap-2">
                                <dt className="text-[#7fa0b3]">Category</dt>
                                <dd className="text-right text-[#eaf7fc]">
                                  {item.verification_category}
                                </dd>
                              </div>
                              <div className="flex justify-between gap-2">
                                <dt className="text-[#7fa0b3]">Method</dt>
                                <dd className="text-right text-[#eaf7fc]">
                                  {item.verification_method ?? '—'}
                                </dd>
                              </div>
                              <div className="flex justify-between gap-2">
                                <dt className="text-[#7fa0b3]">Expiry</dt>
                                <dd className="text-right text-[#eaf7fc]">
                                  {item.expiry_timestamp
                                    ? formatIstDateTimeSeconds(item.expiry_timestamp)
                                    : '—'}
                                </dd>
                              </div>
                            </dl>

                            <div className="border-t border-[#17445b]/60 pt-2">
                              <p className="mb-1 text-[9px] font-bold tracking-wider text-[#7fa0b3] uppercase">
                                Audit / Equipment Records
                              </p>
                              {evLoading ? (
                                <p className="text-[10px] text-[#96b3c4]">Loading evidence…</p>
                              ) : evErr ? (
                                <p className="flex items-center gap-1 text-[#ff9aa6]">
                                  <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                                  <span>{evErr}</span>
                                </p>
                              ) : evList && evList.length > 0 ? (
                                <ul className="space-y-1.5">
                                  {evList.slice(0, 4).map((ev) => (
                                    <li
                                      key={ev.id}
                                      className="rounded border border-[#17445b]/60 bg-[#061a2b] p-1.5"
                                    >
                                      <p className="font-bold text-[#eaf7fc]">
                                        {ev.evidence_type_code} · {ev.verification_state}
                                      </p>
                                      <p className="mt-0.5 text-[9.5px] text-[#a9c2d0]">
                                        {ev.assertion_summary}
                                      </p>
                                      {ev.audit_reference ? (
                                        <p className="mt-0.5 truncate text-[9px] text-[#7cd4e0]">
                                          Audit: {ev.audit_reference}
                                        </p>
                                      ) : null}
                                    </li>
                                  ))}
                                </ul>
                              ) : (
                                <p className="text-[10px] text-[#7fa0b3]">
                                  No additional evidence records returned.
                                </p>
                              )}
                            </div>
                          </div>
                        ) : null}
                      </div>
                    </article>
                  );
                })
              )}
            </div>

            {/* Footer */}
            {onOpenFullRegistry ? (
              <div className="border-t border-[#17445b] bg-[#041421] px-4 py-3">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenFullRegistry();
                  }}
                  className="w-full cursor-pointer rounded-lg border border-[#27e8f2]/45 bg-[#0d2b40] py-2 text-xs font-bold text-[#eaf7fc] hover:border-[#27e8f2]"
                >
                  Open Full Verification Registry
                </button>
              </div>
            ) : null}
          </motion.aside>
        </div>
      ) : null}
    </AnimatePresence>
  );
}
