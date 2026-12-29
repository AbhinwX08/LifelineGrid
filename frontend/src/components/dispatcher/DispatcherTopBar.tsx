import { useEffect, useState } from 'react';
import { Bell, LogOut, RefreshCw, Search, Settings, X } from 'lucide-react';
import { formatIstClockParts, formatIstTime } from '../../utils/datetime';

export type DispatchSystemStatus = 'online' | 'degraded' | 'offline';

interface DispatcherTopBarProps {
  dispatcherName: string;
  systemStatus: DispatchSystemStatus;
  systemDetail: string;
  connectionModeLabel?: string;
  searchQuery: string;
  onSearchChange: (val: string) => void;
  unreadCount: number;
  lastUpdatedAt: Date | null;
  onRefresh: () => void;
  onOpenNotifications: () => void;
  onOpenSettings: () => void;
  onSignOut: () => void;
}

function getInitials(name: string): string {
  const parts = name
    .replace(/\[DEMO\]/gi, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'DP';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ''}${parts[1]![0] ?? ''}`.toUpperCase();
}

export function DispatcherTopBar({
  dispatcherName,
  systemStatus,
  systemDetail,
  connectionModeLabel = 'Polling',
  searchQuery,
  onSearchChange,
  unreadCount,
  lastUpdatedAt,
  onRefresh,
  onOpenNotifications,
  onOpenSettings,
  onSignOut,
}: DispatcherTopBarProps) {
  const [now, setNow] = useState(() => new Date());
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const { time: istTime, zone: istZone, date: istDate } = formatIstClockParts(now);

  const statusTone =
    systemStatus === 'online'
      ? 'border-[#00c99a]/45 bg-[#00c99a]/12 text-[#7ef2d4]'
      : systemStatus === 'degraded'
        ? 'border-[#ffb547]/45 bg-[#ffb547]/12 text-[#ffd38f]'
        : 'border-[#ff4d61]/45 bg-[#ff4d61]/12 text-[#ff9aa6]';

  const statusLabel =
    systemStatus === 'online'
      ? 'System Online'
      : systemStatus === 'degraded'
        ? 'System Degraded'
        : 'System Offline';

  const dotColor =
    systemStatus === 'online'
      ? 'bg-[#00c99a]'
      : systemStatus === 'degraded'
        ? 'bg-[#ffb547]'
        : 'bg-[#ff4d61]';

  return (
    <header className="relative z-30 flex flex-wrap items-center justify-between gap-3 border-b border-[#17445b]/80 bg-[#051828]/95 px-4 py-3 backdrop-blur-md lg:px-5">
      {/* Left: Title */}
      <div className="min-w-0">
        <h1 className="font-display text-lg font-extrabold tracking-tight text-[#eaf7fc] sm:text-[21px]">
          Emergency Operations Center
        </h1>
        <p className="text-[11px] text-[#a9c2d0]">
          Real-Time Response • Smart Dispatch • Safer Communities
        </p>
      </div>

      {/* Center: Live IST Clock */}
      <div className="hidden items-center gap-4 border-l border-[#17445b] pl-4 xl:flex">
        <div>
          <p className="font-mono text-lg leading-none font-bold tracking-wider text-[#eaf7fc] tabular-nums">
            {istTime} <span className="text-xs font-semibold text-[#27e8f2]">{istZone}</span>
          </p>
          <p className="mt-1 flex items-center gap-1.5 text-[11px] text-[#a9c2d0]">
            <span>{istDate}</span>
            <span className={`h-1.5 w-1.5 rounded-full ${dotColor}`} aria-hidden="true" />
            <span className="font-semibold text-[#eaf7fc]">
              {systemStatus === 'offline' ? 'Disconnected' : connectionModeLabel}
            </span>
          </p>
        </div>
      </div>

      {/* Right: System Status + Search + Actions + Profile */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div
          className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-[11px] font-bold ${statusTone}`}
          title={systemDetail}
        >
          <span className={`h-2 w-2 rounded-full ${dotColor}`} aria-hidden="true" />
          <div className="leading-tight">
            <p>{statusLabel}</p>
            <p className="text-[11px] font-medium opacity-85">
              {lastUpdatedAt
                ? `Updated ${formatIstTime(lastUpdatedAt)}`
                : systemDetail}
            </p>
          </div>
        </div>

        <label className="relative hidden md:block">
          <span className="sr-only">Search by mission ID or location</span>
          <Search
            className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#96b3c4]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search by ID, location…"
            className="w-[190px] rounded-full border border-[#17445b] bg-[#061a2b] py-1.5 pr-8 pl-8 text-xs text-[#eaf7fc] placeholder-[#96b3c4] focus:border-[#00d5e8] focus:outline-none lg:w-[220px]"
          />
          {searchQuery ? (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => onSearchChange('')}
              className="absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer text-[#96b3c4] hover:text-white"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          ) : null}
        </label>

        <button
          type="button"
          onClick={onRefresh}
          aria-label="Refresh operational data"
          className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-[#17445b] bg-[#092337] text-[#a9c2d0] hover:border-[#27e8f2]/50 hover:text-[#27e8f2]"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={() => {
            setMenuOpen(false);
            onOpenSettings();
          }}
          aria-label="Open dispatcher settings"
          title="Settings"
          className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-[#17445b] bg-[#092337] text-[#a9c2d0] transition-colors hover:border-[#27e8f2]/60 hover:text-[#27e8f2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27e8f2]"
        >
          <Settings className="h-3.5 w-3.5" aria-hidden="true" />
        </button>

        {/* Single Top-Bar Notification Bell → Opens Right-Side Drawer */}
        <button
          type="button"
          onClick={() => {
            setMenuOpen(false);
            onOpenNotifications();
          }}
          aria-label={`Open notifications drawer${unreadCount > 0 ? `, ${unreadCount} unread` : ''}`}
          className="relative flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-[#17445b] bg-[#092337] text-[#eaf7fc] transition-colors hover:border-[#27e8f2]/60"
        >
          <Bell className="h-3.5 w-3.5" aria-hidden="true" />
          {unreadCount > 0 ? (
            <span className="absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#c81e36] px-1 text-[9px] font-bold text-white transition-transform">
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          ) : null}
        </button>

        {/* Dispatcher Profile Menu */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setMenuOpen((p) => !p)}
            aria-label="Dispatcher profile menu"
            aria-expanded={menuOpen}
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-[#27e8f2]/50 bg-[#0d2b40] font-display text-[11px] font-bold text-[#eaf7fc]"
          >
            {getInitials(dispatcherName)}
          </button>

          {menuOpen ? (
            <div className="absolute right-0 z-40 mt-2 w-48 rounded-xl border border-[#17445b] bg-[#061a2b] p-2 shadow-2xl">
              <p className="truncate px-2 py-1 text-xs font-bold text-[#eaf7fc]">
                {dispatcherName.replace(/\s*\[DEMO\]/i, '')}
              </p>
              <p className="px-2 pb-2 font-mono text-[10px] text-[#96b3c4]">DISPATCHER</p>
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
