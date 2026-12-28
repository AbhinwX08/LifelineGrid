import { useEffect, useRef } from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import type { PatientNotificationRecord } from '../../services/patient.service';
import { formatIstDateTime } from '../../utils/datetime';

interface PatientNotificationPopoverProps {
  open: boolean;
  onClose: () => void;
  notifications: PatientNotificationRecord[];
  readIds: ReadonlySet<string>;
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
  onNotificationClick: (notification: PatientNotificationRecord) => void;
  anchorRef: React.RefObject<HTMLButtonElement | null>;
}

export function PatientNotificationPopover({
  open,
  onClose,
  notifications,
  readIds,
  onMarkRead,
  onMarkAllRead,
  onNotificationClick,
  anchorRef,
}: PatientNotificationPopoverProps) {
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (panelRef.current?.contains(target)) return;
      if (anchorRef.current?.contains(target)) return;
      onClose();
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        anchorRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose, anchorRef]);

  if (!open) return null;

  const unreadCount = notifications.reduce((acc, n) => acc + (readIds.has(n.id) ? 0 : 1), 0);

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-label="Notifications"
      className="fixed top-[68px] right-4 z-50 w-[min(320px,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-[#077d73]/20 bg-white/97 shadow-[0_18px_42px_rgba(16,37,51,0.18)] backdrop-blur-md sm:absolute sm:top-[calc(100%+10px)] sm:right-0 sm:w-[328px]"
    >
      <div className="flex items-center justify-between gap-2 border-b border-[#077d73]/12 px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <Bell className="h-3.5 w-3.5 text-[#077d73]" aria-hidden="true" />
          <h2 className="font-display text-xs font-bold text-[#102533]">Notifications</h2>
          {unreadCount > 0 ? (
            <span className="rounded-full bg-[#fce8e9] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#b42332]">
              {unreadCount} new
            </span>
          ) : null}
        </div>
        {unreadCount > 0 ? (
          <button
            type="button"
            onClick={onMarkAllRead}
            className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold text-[#077d73] hover:bg-[#e6f6f5]"
          >
            <CheckCheck className="h-3 w-3" aria-hidden="true" />
            <span>Mark all read</span>
          </button>
        ) : null}
      </div>

      {notifications.length === 0 ? (
        <div className="px-4 py-6 text-center">
          <p className="text-xs font-semibold text-[#172a40]">No notifications yet</p>
          <p className="mt-1 text-[11px] text-[#526273]">Updates will appear here automatically.</p>
        </div>
      ) : (
        <ul className="max-h-[300px] divide-y divide-[#077d73]/10 overflow-y-auto">
          {notifications.map((n) => {
            const isUnread = !readIds.has(n.id);
            return (
              <li key={n.id}>
                <button
                  type="button"
                  onClick={() => {
                    onMarkRead(n.id);
                    onNotificationClick(n);
                  }}
                  className={`flex w-full cursor-pointer items-start gap-2.5 px-3.5 py-2.5 text-left transition-colors hover:bg-[#f2faf9] ${
                    isUnread ? 'bg-[#f6fcfb]' : 'bg-white'
                  }`}
                >
                  <span
                    className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                      isUnread ? 'bg-[#077d73]' : 'bg-transparent'
                    }`}
                    aria-hidden="true"
                  />
                  <div className="min-w-0 flex-1">
                    <p
                      className={`truncate text-xs ${
                        isUnread ? 'font-bold text-[#102533]' : 'font-semibold text-[#3c5261]'
                      }`}
                    >
                      {n.title}
                    </p>
                    <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-[#4c6270]">
                      {n.message}
                    </p>
                    <p className="mt-1 font-mono text-[10px] text-[#6d8591]">
                      {formatIstDateTime(n.created_at)}
                    </p>
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
