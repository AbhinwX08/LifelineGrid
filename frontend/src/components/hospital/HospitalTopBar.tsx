import { useEffect, useRef, useState } from 'react';
import { Bell, Building2, ChevronDown, Info, LogOut, MapPin, RefreshCw, Settings } from 'lucide-react';
import type { HospitalDepartmentCapacity } from '../../services/hospital-ops.service';
import { formatIstClockParts, formatIstDateTime } from '../../utils/datetime';
import { getDiversionStatusMeta, summarizeEdCapacityStatus } from './hospitalFormatters';

interface HospitalTopBarProps {
  hospitalName: string;
  facilityCode?: string | null;
  hospitalLocation: string;
  operatingStatus: string;
  lastUpdatedAt?: string | null;
  departments: HospitalDepartmentCapacity[];
  departmentCount: number;
  connectionStatus: 'online' | 'degraded' | 'offline';
  pendingCount: number;
  unreadNotifications: number;
  userName: string;
  onRefresh: () => void;
  onOpenNotifications: () => void;
  onOpenSettings: () => void;
  onOpenDirectory: () => void;
  onSignOut: () => void;
}

function getInitials(name: string): string {
  const parts = name
    .replace(/\[DEMO\]/gi, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'HS';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ''}${parts[1]![0] ?? ''}`.toUpperCase();
}

export function HospitalTopBar({
  hospitalName,
  facilityCode,
  hospitalLocation,
  operatingStatus,
  lastUpdatedAt,
  departments,
  departmentCount,
  connectionStatus,
  pendingCount: _pendingCount,
  unreadNotifications,
  userName,
  onRefresh,
  onOpenNotifications,
  onOpenSettings,
  onOpenDirectory,
  onSignOut,
}: HospitalTopBarProps) {
  const [now, setNow] = useState(() => new Date());
  const [menuOpen, setMenuOpen] = useState(false);
  const [statusOpen, setStatusOpen] = useState(false);
  const statusRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    if (!statusOpen) return;
    const onDown = (e: MouseEvent) => {
      if (statusRef.current && !statusRef.current.contains(e.target as Node)) {
        setStatusOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setStatusOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [statusOpen]);

  const { time: istTime, zone: istZone, date: istDate } = formatIstClockParts(now);

  const diversionMeta = getDiversionStatusMeta(operatingStatus);
  const edSummary = summarizeEdCapacityStatus(departments);

  return (
    <header className="relative z-30 flex flex-wrap items-center justify-between gap-3 border-b border-[#17445b]/80 bg-[#051828]/90 px-4 py-3 backdrop-blur-md lg:px-5">
      {/* Left: Hospital Identity + Single Authoritative Hospital-Wide Status Popover */}
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="truncate font-display text-base font-extrabold tracking-tight text-[#eaf7fc] sm:text-lg">
            {hospitalName.replace(/\s*\[DEMO\]/i, '')}
          </h1>
          {facilityCode ? (
            <span className="rounded-md border border-[#27e8f2]/35 bg-[#07263a] px-2 py-0.5 font-mono text-[10px] font-bold tracking-wider text-[#7ef2f7]">
              {facilityCode}
            </span>
          ) : null}
          <a
            href="/hospital/directory"
            className="inline-flex items-center gap-1 rounded-md border border-[#1d546e] bg-[#082236] px-2 py-0.5 text-[10px] font-semibold text-[#cde3f0] transition hover:border-[#27e8f2] hover:text-white"
          >
            <Building2 className="h-2.5 w-2.5 text-[#27e8f2]" aria-hidden="true" />
            All Hospitals
          </a>
          <div ref={statusRef} className="relative">
            <button
              type="button"
              onClick={() => setStatusOpen((p) => !p)}
              aria-expanded={statusOpen}
              aria-haspopup="dialog"
              aria-label={`Hospital-wide operating status: ${diversionMeta.label}. Click for details.`}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-bold transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27e8f2] ${diversionMeta.pillClass}`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${diversionMeta.dotClass}`} aria-hidden="true" />
              <span>{diversionMeta.label}</span>
              <Info className="h-3 w-3 opacity-80" aria-hidden="true" />
            </button>

            {statusOpen ? (
              <div
                role="dialog"
                aria-label="Hospital operating status details"
                className="absolute top-full left-0 z-50 mt-2 w-72 rounded-xl border border-[#1d546e] bg-[#061c2c] p-3.5 text-xs shadow-2xl"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display font-bold text-[#eaf7fc]">{diversionMeta.label}</span>
                  <span className="rounded-full border border-[#17445b] bg-[#051828] px-2 py-0.5 font-mono text-[9px] text-[#7ef2f7]">
                    {diversionMeta.scope}
                  </span>
                </div>
                <p className="mt-1.5 text-[11px] leading-relaxed text-[#a9c2d0]">
                  {diversionMeta.description}
                </p>
                <dl className="mt-2.5 space-y-1 border-t border-[#17445b]/70 pt-2 text-[10.5px]">
                  <div className="flex justify-between gap-2">
                    <dt className="text-[#7c99aa]">Facility Updated</dt>
                    <dd className="font-mono text-[#eaf7fc]">
                      {lastUpdatedAt ? formatIstDateTime(lastUpdatedAt) : 'Not recorded'}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-[#7c99aa]">ED Snapshot ({edSummary.departmentCode ?? '—'})</dt>
                    <dd className="font-mono font-bold text-[#7ef2d4]">
                      {edSummary.statusLabel}
                      {edSummary.isStale ? ' · STALE' : ''}
                    </dd>
                  </div>
                </dl>
              </div>
            ) : null}
          </div>
        </div>
        <p className="mt-0.5 flex items-center gap-1 truncate text-[11px] text-[#96b3c4]">
          <MapPin className="h-3 w-3 shrink-0 text-[#27e8f2]" aria-hidden="true" />
          <span className="truncate">{hospitalLocation}</span>
        </p>
      </div>

      {/* Center: IST Clock + Connection */}
      <div className="hidden items-center gap-4 border-l border-[#17445b] pl-4 xl:flex">
        <div>
          <p className="font-mono text-base leading-none font-bold text-[#eaf7fc] tabular-nums">
            {istTime} <span className="text-[11px] text-[#27e8f2]">{istZone}</span>
          </p>
          <p className="mt-1 flex items-center gap-1.5 text-[11px] text-[#96b3c4]">
            <span>{istDate}</span>
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                connectionStatus === 'online'
                  ? 'bg-[#00c99a]'
                  : connectionStatus === 'degraded'
                    ? 'bg-[#ffb547]'
                    : 'bg-[#ff4d61]'
              }`}
              aria-hidden="true"
            />
            <span>{connectionStatus === 'offline' ? 'Offline' : 'Polling'}</span>
          </p>
        </div>
      </div>

      {/* Right: Interactive Department Directory trigger + Actions (duplicate ED diversion pill removed) */}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={onOpenDirectory}
          aria-label={`Open department directory (${departmentCount} departments)`}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#17445b] bg-[#092337] px-2.5 py-1.5 text-xs transition-colors hover:border-[#27e8f2]/70 hover:bg-[#0d2f47] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27e8f2]"
        >
          <Building2 className="h-4 w-4 text-[#27e8f2]" aria-hidden="true" />
          <span className="font-mono font-bold text-[#eaf7fc]">{departmentCount}</span>
          <span className="hidden text-[#b8dbe9] sm:inline">Depts</span>
          <ChevronDown className="h-3 w-3 text-[#7c99aa]" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={onRefresh}
          aria-label="Refresh hospital overview"
          className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-[#17445b] bg-[#092337] text-[#a9c2d0] hover:border-[#27e8f2]/55 hover:text-[#27e8f2]"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={onOpenSettings}
          aria-label="Open hospital settings"
          title="Settings"
          className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-[#17445b] bg-[#092337] text-[#a9c2d0] transition-colors hover:border-[#27e8f2]/55 hover:text-[#27e8f2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27e8f2]"
        >
          <Settings className="h-3.5 w-3.5" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={onOpenNotifications}
          aria-label={`Open notifications (${unreadNotifications} unread)`}
          className="relative flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-[#17445b] bg-[#092337] text-[#eaf7fc] hover:border-[#27e8f2]/55"
        >
          <Bell className="h-3.5 w-3.5" aria-hidden="true" />
          {unreadNotifications > 0 ? (
            <span className="absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#c81e36] px-1 text-[9px] font-bold text-white">
              {unreadNotifications > 99 ? '99+' : unreadNotifications}
            </span>
          ) : null}
        </button>

        <div className="relative">
          <button
            type="button"
            onClick={() => setMenuOpen((p) => !p)}
            aria-label="Hospital profile menu"
            aria-expanded={menuOpen}
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-[#27e8f2]/50 bg-[#0d2b40] font-display text-[11px] font-bold text-[#eaf7fc]"
          >
            {getInitials(userName)}
          </button>

          {menuOpen ? (
            <div className="absolute right-0 z-40 mt-2 w-48 rounded-xl border border-[#17445b] bg-[#061a2b] p-2 shadow-2xl">
              <p className="truncate px-2 py-1 text-xs font-bold text-[#eaf7fc]">
                {userName.replace(/\s*\[DEMO\]/i, '')}
              </p>
              <p className="px-2 pb-2 font-mono text-[10px] text-[#96b3c4]">HOSPITAL</p>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onSignOut();
                }}
                className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-[#ff9aa6] hover:bg-[#ff4d61]/15"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Sign Out</span>
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </header>
  );
}
