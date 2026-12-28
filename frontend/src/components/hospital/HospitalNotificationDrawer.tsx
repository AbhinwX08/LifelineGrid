import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  CheckCheck,
  Clock,
  RefreshCw,
  X,
} from 'lucide-react';
import {
  fetchHospitalNotificationsApi,
  markAllHospitalNotificationsReadApi,
  markHospitalNotificationReadApi,
  type HospitalNotificationRow,
} from '../../services/hospital-ops.service';
import { formatIstDateTime } from '../../utils/datetime';
import type { HospitalSectionId } from './HospitalSidebar';

interface HospitalNotificationDrawerProps {
  open: boolean;
  onClose: () => void;
  onUnreadChange: (count: number) => void;
  onNavigate: (section: HospitalSectionId) => void;
}

type NotifFilter = 'ALL' | 'UNREAD' | 'REFERRALS' | 'HANDOVERS';

function classifyEvent(eventType: string): 'REFERRALS' | 'HANDOVERS' | 'OPERATIONAL' {
  const t = eventType.toUpperCase();
  if (t.includes('REFERRAL')) return 'REFERRALS';
  if (t.includes('HANDOVER')) return 'HANDOVERS';
  return 'OPERATIONAL';
}

function categoryBadgeClass(cat: 'REFERRALS' | 'HANDOVERS' | 'OPERATIONAL'): string {
  if (cat === 'REFERRALS') return 'border-[#ff4d61]/45 bg-[#ff4d61]/15 text-[#ff9aa6]';
  if (cat === 'HANDOVERS') return 'border-[#27e8f2]/45 bg-[#27e8f2]/15 text-[#7ef2f7]';
  return 'border-[#ffb547]/45 bg-[#ffb547]/15 text-[#ffd38f]';
}

export function HospitalNotificationDrawer({
  open,
  onClose,
  onUnreadChange,
  onNavigate,
}: HospitalNotificationDrawerProps) {
  const [items, setItems] = useState<HospitalNotificationRow[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<NotifFilter>('ALL');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const loadNotifications = (signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    fetchHospitalNotificationsApi(signal)
      .then((res) => {
        if (signal?.aborted) return;
        setItems(res.items);
        setUnreadCount(res.unreadCount);
        onUnreadChange(res.unreadCount);
      })
      .catch((err) => {
        if (signal?.aborted) return;
        setError(err instanceof Error ? err.message : 'Unable to load notifications.');
      })
      .finally(() => {
        if (!signal?.aborted) setLoading(false);
      });
  };

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    loadNotifications(controller.signal);
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (selectedId) setSelectedId(null);
        else onClose();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, selectedId, onClose]);

  const filtered = useMemo(() => {
    return items.filter((n) => {
      if (filter === 'UNREAD') return !n.is_read;
      if (filter === 'REFERRALS') return classifyEvent(n.event_type) === 'REFERRALS';
      if (filter === 'HANDOVERS') return classifyEvent(n.event_type) === 'HANDOVERS';
      return true;
    });
  }, [items, filter]);

  const selected = useMemo(
    () => (selectedId ? items.find((i) => i.id === selectedId) ?? null : null),
    [items, selectedId]
  );

  const handleMarkRead = async (id: string) => {
    setBusy(true);
    try {
      await markHospitalNotificationReadApi(id);
      setItems((prev) =>
        prev.map((n) => (n.id === id ? { ...n, is_read: true, read_at: new Date().toISOString() } : n))
      );
      setUnreadCount((prev) => {
        const next = Math.max(0, prev - 1);
        onUnreadChange(next);
        return next;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to mark notification as read.');
    } finally {
      setBusy(false);
    }
  };

  const handleMarkAllRead = async () => {
    setBusy(true);
    try {
      await markAllHospitalNotificationsReadApi();
      const nowIso = new Date().toISOString();
      setItems((prev) => prev.map((n) => ({ ...n, is_read: true, read_at: n.read_at ?? nowIso })));
      setUnreadCount(0);
      onUnreadChange(0);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to mark all read.');
    } finally {
      setBusy(false);
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#020c14]/75 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Hospital Notification Centre"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex h-full w-full max-w-lg flex-col border-l border-[#1d546e] bg-[#051828] shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#17445b] bg-[#061e30] px-5 py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Bell className="h-4.5 w-4.5 shrink-0 text-[#27e8f2]" aria-hidden="true" />
              <h2 className="truncate font-display text-base font-extrabold text-[#eaf7fc]">
                Notification Centre
              </h2>
              <span className="rounded-full border border-[#27e8f2]/45 bg-[#27e8f2]/15 px-2 py-0.5 font-mono text-[10px] font-bold text-[#7ef2f7]">
                {unreadCount} unread
              </span>
            </div>
            <p className="mt-0.5 text-[11px] text-[#96b3c4]">
              Authoritative facility inbox · Polling / manual refresh
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => loadNotifications()}
              aria-label="Refresh notifications"
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-[#17445b] bg-[#0a2437] text-[#a9c2d0] hover:border-[#27e8f2]/60 hover:text-white"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close notifications"
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-[#17445b] bg-[#0a2437] text-[#a9c2d0] hover:border-[#27e8f2]/60 hover:text-white"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Selected Detail View */}
        {selected ? (
          <div className="flex-1 space-y-4 overflow-y-auto p-5">
            <button
              type="button"
              onClick={() => setSelectedId(null)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#17445b] bg-[#082235] px-2.5 py-1.5 text-[11px] font-semibold text-[#7ef2f7] hover:border-[#27e8f2]/60"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Back to Notifications</span>
            </button>

            <div className="rounded-xl border border-[#17445b] bg-[#061c2c] p-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`rounded-full border px-2 py-0.5 font-mono text-[9.5px] font-bold ${categoryBadgeClass(classifyEvent(selected.event_type))}`}>
                  {classifyEvent(selected.event_type)}
                </span>
                <span className="font-mono text-[10px] text-[#91a7b6]">
                  {selected.is_read ? 'READ' : 'UNREAD'}
                </span>
                {selected.mission_code ? (
                  <span className="rounded-full border border-[#17445b] bg-[#051828] px-2 py-0.5 font-mono text-[9.5px] text-[#7ef2f7]">
                    {selected.mission_code}
                  </span>
                ) : null}
              </div>

              <h3 className="mt-2.5 font-display text-sm font-bold text-[#eaf7fc]">
                {selected.title.replace(/\s*\[DEMO\]/gi, '')}
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-[#c6dce8]">{selected.body}</p>

              <dl className="mt-4 space-y-1.5 border-t border-[#14394d] pt-3 text-[11px]">
                <div className="flex justify-between gap-2">
                  <dt className="text-[#7c99aa]">Event Type</dt>
                  <dd className="font-mono text-[#eaf7fc]">{selected.event_type}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#7c99aa]">Channel</dt>
                  <dd className="font-mono text-[#eaf7fc]">{selected.channel}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#7c99aa]">Received</dt>
                  <dd className="font-mono text-[#eaf7fc]">{formatIstDateTime(selected.created_at)}</dd>
                </div>
                {selected.read_at ? (
                  <div className="flex justify-between gap-2">
                    <dt className="text-[#7c99aa]">Read At</dt>
                    <dd className="font-mono text-[#96b3c4]">{formatIstDateTime(selected.read_at)}</dd>
                  </div>
                ) : null}
              </dl>

              <div className="mt-4 flex flex-wrap gap-2">
                {!selected.is_read ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleMarkRead(selected.id)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#077d73] px-3 py-1.5 text-xs font-bold text-white hover:brightness-110 disabled:opacity-50"
                  >
                    <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Mark as Read</span>
                  </button>
                ) : null}
                {classifyEvent(selected.event_type) === 'REFERRALS' ? (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onNavigate('incoming');
                    }}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#27e8f2]/45 bg-[#0a3145] px-3 py-1.5 text-xs font-bold text-[#7ef2f7] hover:bg-[#0e425c]"
                  >
                    <span>Open Incoming Referrals</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                ) : null}
              </div>
            </div>
          </div>
        ) : (
          <div className="flex flex-1 flex-col overflow-hidden">
            {/* Filters + Mark all read */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#17445b]/70 bg-[#061a2b]/60 px-5 py-3">
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter notifications">
                {(['ALL', 'UNREAD', 'REFERRALS', 'HANDOVERS'] as NotifFilter[]).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setFilter(f)}
                    aria-pressed={filter === f}
                    className={`cursor-pointer rounded-full border px-2.5 py-0.5 font-mono text-[9.5px] font-bold transition-colors ${
                      filter === f
                        ? 'border-[#27e8f2] bg-[#0c394d] text-[#7ef2f7]'
                        : 'border-[#17445b] bg-[#051828] text-[#91a7b6] hover:text-[#eaf7fc]'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
              {unreadCount > 0 ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleMarkAllRead()}
                  className="inline-flex cursor-pointer items-center gap-1 text-[10.5px] font-semibold text-[#7ef2f7] hover:underline disabled:opacity-50"
                >
                  <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Mark all read</span>
                </button>
              ) : null}
            </div>

            {/* Notification List */}
            <div className="flex-1 space-y-2.5 overflow-y-auto p-5">
              {error ? (
                <div role="alert" className="rounded-xl border border-[#ff4d61]/45 bg-[#ff4d61]/15 p-3 text-xs text-[#ff9aa6]">
                  {error}
                </div>
              ) : loading && items.length === 0 ? (
                <div className="rounded-xl border border-[#17445b] bg-[#061c2c] p-6 text-center text-xs text-[#96b3c4]">
                  Loading notifications…
                </div>
              ) : filtered.length === 0 ? (
                <div className="rounded-xl border border-[#17445b] bg-[#061c2c] p-6 text-center text-xs text-[#96b3c4]">
                  No notifications match the selected filter.
                </div>
              ) : (
                filtered.map((n) => {
                  const cat = classifyEvent(n.event_type);
                  return (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => setSelectedId(n.id)}
                      className={`flex w-full cursor-pointer flex-col gap-1.5 rounded-xl border p-3.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27e8f2] ${
                        n.is_read
                          ? 'border-[#17445b] bg-[#061c2c]/70 hover:border-[#27e8f2]/50'
                          : 'border-[#27e8f2]/55 bg-[#08263b] hover:border-[#27e8f2]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className={`rounded-full border px-2 py-0.5 font-mono text-[8.5px] font-bold ${categoryBadgeClass(cat)}`}>
                          {cat}
                        </span>
                        <span className="inline-flex items-center gap-1 font-mono text-[9.5px] text-[#8ba7b8]">
                          {!n.is_read ? <span className="h-1.5 w-1.5 rounded-full bg-[#27e8f2]" aria-hidden="true" /> : null}
                          <Clock className="h-2.5 w-2.5" aria-hidden="true" />
                          {formatIstDateTime(n.created_at)}
                        </span>
                      </div>
                      <p className="text-xs font-bold text-[#eaf7fc]">
                        {n.title.replace(/\s*\[DEMO\]/gi, '')}
                      </p>
                      <p className="line-clamp-2 text-[11px] leading-snug text-[#a9c2d0]">{n.body}</p>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
