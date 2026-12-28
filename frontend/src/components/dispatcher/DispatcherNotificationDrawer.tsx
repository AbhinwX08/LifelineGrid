import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  Building2,
  CheckCheck,
  ChevronDown,
  ChevronUp,
  Info,
  ShieldAlert,
  Siren,
  Truck,
  X,
} from 'lucide-react';
import { formatIstDateTime, formatIstTime } from '../../utils/datetime';
import {
  groupEntriesByIstDate,
  groupNotifications,
  presentNotification,
  type NotificationCategory,
  type NotificationPriority,
  type PresentedNotification,
  type RawDispatcherNotification,
} from './notificationPresenter';

export type DispatcherNotificationFilter = 'all' | NotificationPriority;

interface DispatcherNotificationDrawerProps {
  open: boolean;
  onClose: () => void;
  rawNotifications: RawDispatcherNotification[];
  loading: boolean;
  error: string | null;
  onRetry?: () => void;
  readIds: ReadonlySet<string>;
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
  onNavigateTarget: (dest: PresentedNotification['destination']) => void;
}

function catIcon(category: NotificationCategory) {
  if (category === 'emergency') return Siren;
  if (category === 'verification' || category === 'assignment') return Truck;
  if (category === 'hospital') return Building2;
  if (category === 'coverage') return AlertTriangle;
  return Info;
}

function priorityStyle(priority: NotificationPriority) {
  if (priority === 'critical') {
    return {
      label: 'CRITICAL',
      pill: 'bg-[#ff4d61]/18 text-[#ff9aa6] border-[#ff4d61]/40',
      icon: 'bg-[#ff4d61]/18 text-[#ff6b7d]',
      dot: 'bg-[#ff4d61]',
      border: 'border-[#ff4d61]/45',
    };
  }
  if (priority === 'attention') {
    return {
      label: 'ATTENTION',
      pill: 'bg-[#ffb547]/15 text-[#ffd38f] border-[#ffb547]/40',
      icon: 'bg-[#ffb547]/16 text-[#ffb547]',
      dot: 'bg-[#ffb547]',
      border: 'border-[#ffb547]/35',
    };
  }
  return {
    label: 'INFO',
    pill: 'bg-[#00d5e8]/12 text-[#8be6f0] border-[#00d5e8]/35',
    icon: 'bg-[#00c99a]/15 text-[#00c99a]',
    dot: 'bg-[#22d3ee]',
    border: 'border-[#17445b]',
  };
}

function CompactNotificationCard({
  item,
  isRead,
  onMarkRead,
  onOpen,
  nested = false,
}: {
  item: PresentedNotification;
  isRead: boolean;
  onMarkRead: (id: string) => void;
  onOpen: (item: PresentedNotification) => void;
  nested?: boolean;
}) {
  const [detailsOpen, setDetailsOpen] = useState(false);
  const st = priorityStyle(item.priority);
  const Icon = catIcon(item.category);

  return (
    <article
      className={`rounded-xl border transition-colors ${
        nested ? 'bg-[#041421]/90 p-2.5' : 'p-3'
      } ${
        isRead
          ? 'border-[#17445b]/65 bg-[#061a2b]/65'
          : `${st.border} bg-[#082134]/95`
      }`}
    >
      <div className="flex items-start gap-2.5">
        <span
          className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${st.icon}`}
        >
          <Icon className="h-3.5 w-3.5" aria-hidden="true" />
        </span>

        <div className="min-w-0 flex-1">
          {/* Row 1: Priority + DEMO tag + time + unread dot */}
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <div className="flex items-center gap-1.5">
              <span
                className={`rounded border px-1.5 py-0.5 font-mono text-[8.5px] font-bold tracking-wider ${st.pill}`}
              >
                {st.label}
              </span>
              {item.isSynthetic ? (
                <span className="rounded bg-[#0e2d42] px-1.5 py-0.5 font-mono text-[8.5px] font-semibold text-[#84a6b8]">
                  DEMO
                </span>
              ) : null}
            </div>
            <div className="flex items-center gap-1.5 font-mono text-[9.5px] text-[#7fa0b3]">
              <span>
                {item.occurredAt ? formatIstTime(item.occurredAt) : 'Live'}
              </span>
              {!isRead ? (
                <span
                  className={`h-2 w-2 rounded-full ${st.dot}`}
                  aria-label="Unread"
                />
              ) : null}
            </div>
          </div>

          {/* Row 2: Title & location/resource */}
          <button
            type="button"
            onClick={() => {
              onMarkRead(item.id);
              onOpen(item);
            }}
            className="mt-1 block w-full cursor-pointer text-left focus:outline-none focus-visible:underline"
          >
            <p
              className={`text-xs leading-snug ${
                isRead ? 'font-semibold text-[#cde2ec]' : 'font-bold text-[#f1f9fc]'
              }`}
            >
              {item.title}
            </p>
            {item.locationOrResource ? (
              <p className="mt-0.5 truncate text-[11px] font-medium text-[#7cd4e0]">
                {item.locationOrResource}
              </p>
            ) : null}
            <p className="mt-0.5 line-clamp-2 text-[11px] text-[#9eb8c7]">
              {item.summary}
            </p>
          </button>

          {/* Row 3: Action + Additional Details toggle */}
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            {item.actionLabel ? (
              <button
                type="button"
                onClick={() => {
                  onMarkRead(item.id);
                  onOpen(item);
                }}
                className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-[#1d516b] bg-[#0a2a3f] px-2 py-0.5 text-[10px] font-semibold text-[#c9ecf7] hover:border-[#27e8f2] hover:text-white"
              >
                <span>{item.actionLabel}</span>
                <ArrowRight className="h-2.5 w-2.5" aria-hidden="true" />
              </button>
            ) : (
              <span />
            )}

            <button
              type="button"
              onClick={() => setDetailsOpen((p) => !p)}
              aria-expanded={detailsOpen}
              className="inline-flex cursor-pointer items-center gap-1 font-mono text-[9.5px] font-semibold text-[#7fa0b3] hover:text-[#eaf7fc]"
            >
              <span>Additional Details</span>
              {detailsOpen ? (
                <ChevronUp className="h-3 w-3" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-3 w-3" aria-hidden="true" />
              )}
            </button>
          </div>

          {/* Collapsible Technical Metadata */}
          {detailsOpen ? (
            <dl className="mt-2 space-y-1 rounded-lg border border-[#17445b]/70 bg-[#03111d] p-2 font-mono text-[9.5px] text-[#9eb8c7]">
              <div className="flex justify-between gap-2">
                <dt className="text-[#6f91a5]">ID</dt>
                <dd className="truncate text-right text-[#d4eaf3]">{item.id}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[#6f91a5]">Event Type</dt>
                <dd className="truncate text-right text-[#d4eaf3]">{item.details.eventType}</dd>
              </div>
              {item.details.missionCode ? (
                <div className="flex justify-between gap-2">
                  <dt className="text-[#6f91a5]">Mission</dt>
                  <dd className="text-right text-[#22d3ee]">{item.details.missionCode}</dd>
                </div>
              ) : null}
              {item.details.resourceCode ? (
                <div className="flex justify-between gap-2">
                  <dt className="text-[#6f91a5]">Resource</dt>
                  <dd className="text-right text-[#d4eaf3]">{item.details.resourceCode}</dd>
                </div>
              ) : null}
              {item.details.evidenceReference ? (
                <div className="flex justify-between gap-2">
                  <dt className="text-[#6f91a5]">Evidence</dt>
                  <dd className="truncate text-right text-[#7cd4e0]">{item.details.evidenceReference}</dd>
                </div>
              ) : null}
              <div className="flex justify-between gap-2">
                <dt className="text-[#6f91a5]">Source</dt>
                <dd className="text-right text-[#d4eaf3]">{item.details.source}</dd>
              </div>
              {item.occurredAt ? (
                <div className="flex justify-between gap-2">
                  <dt className="text-[#6f91a5]">Timestamp</dt>
                  <dd className="text-right text-[#d4eaf3]">{formatIstDateTime(item.occurredAt)}</dd>
                </div>
              ) : null}
              <div className="border-t border-[#17445b]/50 pt-1 text-[9px] text-[#7fa0b3]">
                <p className="font-semibold text-[#9eb8c7]">{item.details.rawTitle}</p>
                <p className="mt-0.5 break-words">{item.details.rawBody}</p>
              </div>
            </dl>
          ) : null}
        </div>
      </div>
    </article>
  );
}

export function DispatcherNotificationDrawer({
  open,
  onClose,
  rawNotifications,
  loading,
  error,
  onRetry,
  readIds,
  onMarkRead,
  onMarkAllRead,
  onNavigateTarget,
}: DispatcherNotificationDrawerProps) {
  const reducedMotion = useReducedMotion();
  const [filter, setFilter] = useState<DispatcherNotificationFilter>('all');
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(() => new Set());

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

  const presented = useMemo(
    () => rawNotifications.map(presentNotification),
    [rawNotifications]
  );

  const priorityCounts = useMemo(
    () => ({
      critical: presented.filter((p) => p.priority === 'critical').length,
      attention: presented.filter((p) => p.priority === 'attention').length,
      informational: presented.filter((p) => p.priority === 'informational').length,
    }),
    [presented]
  );

  const unreadCount = useMemo(
    () => presented.reduce((acc, p) => acc + (readIds.has(p.id) ? 0 : 1), 0),
    [presented, readIds]
  );

  const filtered = useMemo(
    () => (filter === 'all' ? presented : presented.filter((p) => p.priority === filter)),
    [presented, filter]
  );

  const displayEntries = useMemo(() => groupNotifications(filtered), [filtered]);
  const dateBuckets = useMemo(() => groupEntriesByIstDate(displayEntries), [displayEntries]);

  const toggleGroup = (key: string) => {
    setExpandedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleOpenItem = (item: PresentedNotification) => {
    onClose();
    onNavigateTarget(item.destination);
  };

  return (
    <AnimatePresence>
      {open ? (
        <div
          className="fixed inset-0 z-50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="Notifications"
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
            <div className="flex items-start justify-between gap-2 border-b border-[#17445b] px-4 py-3.5">
              <div>
                <h2 className="flex items-center gap-2 font-display text-base font-extrabold text-[#eaf7fc]">
                  <Bell className="h-4.5 w-4.5 text-[#27e8f2]" aria-hidden="true" />
                  <span>Notifications</span>
                  {unreadCount > 0 ? (
                    <span className="rounded-full bg-[#c81e36] px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                      {unreadCount}
                    </span>
                  ) : null}
                </h2>
                <p className="mt-0.5 text-[11px] text-[#96b3c4]">
                  Priority-ranked operational alerts (Demo mode)
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                {unreadCount > 0 ? (
                  <button
                    type="button"
                    onClick={onMarkAllRead}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#17445b] bg-[#092337] px-2 py-1 text-[10px] font-semibold text-[#7ef2d4] hover:border-[#00c99a]"
                  >
                    <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Mark all read</span>
                  </button>
                ) : null}
                <button
                  type="button"
                  aria-label="Close notifications drawer"
                  onClick={onClose}
                  className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-[#17445b] bg-[#092337] text-[#a9c2d0] hover:border-[#27e8f2] hover:text-white"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Compact Priority Summary */}
            <div className="space-y-2.5 border-b border-[#17445b]/80 bg-[#041421]/75 px-4 py-3">
              <div className="grid grid-cols-3 gap-2 text-center">
                <button
                  type="button"
                  onClick={() => setFilter('critical')}
                  className="cursor-pointer rounded-lg border border-[#ff4d61]/35 bg-[#ff4d61]/10 px-2 py-1.5 hover:border-[#ff4d61]"
                >
                  <p className="font-display text-base font-extrabold text-[#ff8f9c] tabular-nums">
                    {priorityCounts.critical}
                  </p>
                  <p className="text-[9.5px] font-semibold text-[#fecaca]">Critical</p>
                </button>
                <button
                  type="button"
                  onClick={() => setFilter('attention')}
                  className="cursor-pointer rounded-lg border border-[#ffb547]/35 bg-[#ffb547]/10 px-2 py-1.5 hover:border-[#ffb547]"
                >
                  <p className="font-display text-base font-extrabold text-[#ffd38f] tabular-nums">
                    {priorityCounts.attention}
                  </p>
                  <p className="text-[9.5px] font-semibold text-[#fde68a]">Attention</p>
                </button>
                <button
                  type="button"
                  onClick={() => setFilter('informational')}
                  className="cursor-pointer rounded-lg border border-[#00c99a]/35 bg-[#00c99a]/10 px-2 py-1.5 hover:border-[#00c99a]"
                >
                  <p className="font-display text-base font-extrabold text-[#7ef2d4] tabular-nums">
                    {priorityCounts.informational}
                  </p>
                  <p className="text-[9.5px] font-semibold text-[#a7f3d0]">Info</p>
                </button>
              </div>

              {/* 4 Filters */}
              <div
                className="flex flex-wrap gap-1.5"
                role="tablist"
                aria-label="Filter notifications by priority"
              >
                {(
                  [
                    ['all', `All (${presented.length})`],
                    ['critical', `Critical (${priorityCounts.critical})`],
                    ['attention', `Attention (${priorityCounts.attention})`],
                    ['informational', `Informational (${priorityCounts.informational})`],
                  ] as Array<[DispatcherNotificationFilter, string]>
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
                        : 'border-[#17445b] text-[#96b3c4] hover:text-[#eaf7fc]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Notification List (Date-grouped) */}
            <div className="flex-1 space-y-4 overflow-y-auto px-4 py-3">
              {loading ? (
                <div className="flex h-36 items-center justify-center text-xs text-[#96b3c4]">
                  Loading notifications…
                </div>
              ) : error ? (
                <div
                  role="alert"
                  className="space-y-2 rounded-xl border border-[#ff4d61]/45 bg-[#ff4d61]/12 p-3 text-xs text-[#fecaca]"
                >
                  <p className="flex items-center gap-1.5 font-semibold">
                    <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{error}</span>
                  </p>
                  {onRetry ? (
                    <button
                      type="button"
                      onClick={onRetry}
                      className="cursor-pointer rounded-md border border-[#ff4d61]/50 bg-[#0b1f30] px-2.5 py-1 text-[10.5px] font-semibold text-white"
                    >
                      Retry
                    </button>
                  ) : null}
                </div>
              ) : dateBuckets.length === 0 ? (
                <div className="flex h-40 flex-col items-center justify-center rounded-xl border border-dashed border-[#17445b] text-center text-xs text-[#96b3c4]">
                  <Bell className="h-5 w-5 text-[#7fa0b3]" aria-hidden="true" />
                  <p className="mt-2 font-semibold text-[#eaf7fc]">All clear</p>
                  <p className="mt-0.5 text-[11px]">No notifications match this filter.</p>
                </div>
              ) : (
                dateBuckets.map((bucket) => (
                  <div key={bucket.label} className="space-y-2">
                    <h3 className="font-mono text-[10px] font-bold tracking-widest text-[#7fa0b3] uppercase">
                      {bucket.label}
                    </h3>

                    {bucket.entries.map((entry) => {
                      if (entry.kind === 'single') {
                        return (
                          <CompactNotificationCard
                            key={entry.item.id}
                            item={entry.item}
                            isRead={readIds.has(entry.item.id)}
                            onMarkRead={onMarkRead}
                            onOpen={handleOpenItem}
                          />
                        );
                      }

                      const isExpanded = expandedGroups.has(entry.key);
                      const unreadInGroup = entry.children.filter((c) => !readIds.has(c.id)).length;
                      const st = priorityStyle(entry.priority);
                      const Icon = catIcon(entry.category);

                      return (
                        <div
                          key={entry.key}
                          className={`rounded-xl border ${st.border} bg-[#082134]/90 p-3`}
                        >
                          <div className="flex items-start gap-2.5">
                            <span
                              className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${st.icon}`}
                            >
                              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center justify-between gap-1.5">
                                <span
                                  className={`rounded border px-1.5 py-0.5 font-mono text-[8.5px] font-bold ${st.pill}`}
                                >
                                  GROUPED · {entry.children.length}
                                </span>
                                {unreadInGroup > 0 ? (
                                  <span className="font-mono text-[9.5px] font-semibold text-[#ffd38f]">
                                    {unreadInGroup} unread
                                  </span>
                                ) : null}
                              </div>

                              <p className="mt-1 text-xs font-bold text-[#f1f9fc]">
                                {entry.title}
                              </p>
                              <p className="mt-0.5 text-[11px] text-[#9eb8c7]">
                                {entry.summary}
                              </p>

                              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                                <button
                                  type="button"
                                  onClick={() => toggleGroup(entry.key)}
                                  aria-expanded={isExpanded}
                                  className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-[#1d516b] bg-[#0a2a3f] px-2 py-0.5 text-[10px] font-semibold text-[#c9ecf7] hover:border-[#27e8f2]"
                                >
                                  <span>{isExpanded ? 'Hide Items' : entry.actionLabel}</span>
                                  {isExpanded ? (
                                    <ChevronUp className="h-3 w-3" aria-hidden="true" />
                                  ) : (
                                    <ChevronDown className="h-3 w-3" aria-hidden="true" />
                                  )}
                                </button>
                                {unreadInGroup > 0 ? (
                                  <button
                                    type="button"
                                    onClick={() => entry.children.forEach((c) => onMarkRead(c.id))}
                                    className="cursor-pointer font-mono text-[9.5px] font-semibold text-[#7ef2d4] hover:underline"
                                  >
                                    Mark group read
                                  </button>
                                ) : null}
                              </div>
                            </div>
                          </div>

                          {isExpanded ? (
                            <div className="mt-2.5 space-y-2 border-t border-[#17445b]/70 pt-2.5">
                              {entry.children.map((child) => (
                                <CompactNotificationCard
                                  key={child.id}
                                  item={child}
                                  isRead={readIds.has(child.id)}
                                  onMarkRead={onMarkRead}
                                  onOpen={handleOpenItem}
                                  nested
                                />
                              ))}
                            </div>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                ))
              )}
            </div>
          </motion.aside>
        </div>
      ) : null}
    </AnimatePresence>
  );
}
