import { useEffect, useRef, useState } from 'react';
import { Bell, Clock, Settings, Siren } from 'lucide-react';
import { formatIstTime, formatIstWeekdayDate, getIstHour } from '../../utils/datetime';
import type { PatientNotificationRecord } from '../../services/patient.service';
import { PatientNotificationPopover } from './PatientNotificationPopover';

export type ConnectionState = 'connected' | 'degraded' | 'offline';

interface PatientTopBarProps {
  patientName: string;
  connectionState: ConnectionState;
  connectionLabel: string;
  unreadCount: number;
  notifications: PatientNotificationRecord[];
  readNotificationIds: ReadonlySet<string>;
  onMarkNotificationRead: (id: string) => void;
  onMarkAllNotificationsRead: () => void;
  onNotificationClick: (notification: PatientNotificationRecord) => void;
  onEmergencySupport: () => void;
  onOpenSettings: () => void;
}

function getGreeting(hour: number): string {
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function getInitials(name: string): string {
  const parts = name
    .replace(/\[DEMO\]/gi, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'PT';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ''}${parts[1]![0] ?? ''}`.toUpperCase();
}

export function PatientTopBar({
  patientName,
  connectionState,
  connectionLabel,
  unreadCount,
  notifications,
  readNotificationIds,
  onMarkNotificationRead,
  onMarkAllNotificationsRead,
  onNotificationClick,
  onEmergencySupport,
  onOpenSettings,
}: PatientTopBarProps) {
  const [now, setNow] = useState(() => new Date());
  const [popoverOpen, setPopoverOpen] = useState(false);
  const bellRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const firstName =
    patientName
      .replace(/\s*\[DEMO\]/i, '')
      .trim()
      .split(/\s+/)[0] || 'Patient';

  const dateText = formatIstWeekdayDate(now);
  const timeText = formatIstTime(now);

  const connStyles =
    connectionState === 'connected'
      ? 'border-[#087f70]/30 bg-[#dcf5ee] text-[#066c5f]'
      : connectionState === 'degraded'
        ? 'border-[#8a5104]/30 bg-[#fff1d6] text-[#8a5104]'
        : 'border-[#b42332]/30 bg-[#fce8e9] text-[#b42332]';

  const connDot =
    connectionState === 'connected'
      ? 'bg-[#087f70]'
      : connectionState === 'degraded'
        ? 'bg-[#b36c05]'
        : 'bg-[#b42332]';

  return (
    <header className="relative z-30 flex flex-wrap items-center justify-between gap-3 border-b border-white/65 bg-white/45 px-4 py-3.5 backdrop-blur-md sm:px-6">
      {/* Left: Avatar + Personalized Greeting */}
      <div className="flex min-w-0 items-center gap-3">
        <div className="relative shrink-0">
          <span
            className="flex h-11 w-11 items-center justify-center rounded-full border-2 border-white bg-gradient-to-br from-[#077d73] to-[#102b38] font-display text-sm font-bold text-white shadow-sm"
            aria-hidden="true"
          >
            {getInitials(patientName)}
          </span>
          <span
            className={`absolute right-0 bottom-0 h-3 w-3 rounded-full border-2 border-white ${connDot}`}
            aria-hidden="true"
          />
        </div>
        <div className="min-w-0">
          <h1 className="truncate font-display text-lg font-extrabold tracking-tight text-[#102533] sm:text-xl">
            {getGreeting(getIstHour(now))}, {firstName}!
          </h1>
          <p className="text-xs text-[#4b616e]">Your health. Your priority.</p>
        </div>
      </div>

      {/* Center / Right: Live Clock + Honest Connection Status + Actions */}
      <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
        <div className="hidden items-center gap-2 rounded-full border border-white/80 bg-white/65 px-3.5 py-1.5 sm:flex">
          <Clock className="h-4 w-4 text-[#077d73]" aria-hidden="true" />
          <div className="leading-tight">
            <p className="text-[11px] font-medium text-[#526273]">{dateText}</p>
            <p className="font-mono text-xs font-semibold text-[#102533] tabular-nums">{timeText}</p>
          </div>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold ${connStyles}`}
          title="Reflects real API health and browser connectivity"
        >
          <span className={`h-2 w-2 rounded-full ${connDot}`} aria-hidden="true" />
          <span>{connectionLabel}</span>
        </span>

        <button
          type="button"
          onClick={onEmergencySupport}
          className="inline-flex cursor-pointer items-center gap-2 rounded-full border-2 border-[#d7263d]/55 bg-white px-3.5 py-1.5 text-xs font-bold text-[#b42332] shadow-sm transition-colors hover:bg-[#fce8e9]"
        >
          <Siren className="h-4 w-4 text-[#d7263d]" aria-hidden="true" />
          <span className="hidden sm:inline">Emergency Support</span>
          <span className="sm:hidden">SOS</span>
        </button>

        <div className="relative">
          <button
            ref={bellRef}
            type="button"
            onClick={() => setPopoverOpen((prev) => !prev)}
            aria-label={`Notifications${unreadCount > 0 ? `, ${unreadCount} unread` : ''}`}
            aria-expanded={popoverOpen}
            aria-haspopup="dialog"
            className="relative flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-white/85 bg-white/75 text-[#172a40] shadow-xs transition-colors hover:bg-white"
          >
            <Bell className="h-4 w-4" aria-hidden="true" />
            {unreadCount > 0 ? (
              <span className="absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#d7263d] px-1 text-[9px] font-bold text-white">
                {unreadCount}
              </span>
            ) : null}
          </button>

          <PatientNotificationPopover
            open={popoverOpen}
            onClose={() => setPopoverOpen(false)}
            notifications={notifications}
            readIds={readNotificationIds}
            onMarkRead={onMarkNotificationRead}
            onMarkAllRead={onMarkAllNotificationsRead}
            onNotificationClick={(n) => {
              setPopoverOpen(false);
              onNotificationClick(n);
            }}
            anchorRef={bellRef}
          />
        </div>

        <button
          type="button"
          onClick={onOpenSettings}
          aria-label="Open patient settings"
          className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-white/85 bg-white/75 text-[#172a40] shadow-xs transition-colors hover:bg-white"
        >
          <Settings className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </header>
  );
}
