import { useEffect, useState } from 'react';
import { Bell, Building2, HeartPulse, LogOut, MapPin, RefreshCw } from 'lucide-react';

interface HospitalTopBarProps {
  hospitalName: string;
  hospitalLocation: string;
  operatingStatus: string;
  departmentCount: number;
  connectionStatus: 'online' | 'degraded' | 'offline';
  pendingCount: number;
  userName: string;
  onRefresh: () => void;
  onOpenIncoming: () => void;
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
  hospitalLocation,
  operatingStatus,
  departmentCount,
  connectionStatus,
  pendingCount,
  userName,
  onRefresh,
  onOpenIncoming,
  onSignOut,
}: HospitalTopBarProps) {
  const [now, setNow] = useState(() => new Date());
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(t);
  }, []);

  const utcTime = now.toISOString().slice(11, 19);
  const utcDate = now.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });

  const isOp = operatingStatus === 'OPERATIONAL';
  const pillStyle =
    isOp
      ? 'border-[#00c99a]/45 bg-[#00c99a]/15 text-[#7ef2d4]'
      : operatingStatus === 'LIMITED_DIVERSION'
        ? 'border-[#ffb547]/45 bg-[#ffb547]/15 text-[#ffd38f]'
        : 'border-[#ff4d61]/45 bg-[#ff4d61]/15 text-[#ff9aa6]';

  return (
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#17445b]/80 bg-[#051828]/90 px-4 py-3 backdrop-blur-md lg:px-5">
      {/* Left: Hospital Identity */}
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="truncate font-display text-base font-extrabold tracking-tight text-[#eaf7fc] sm:text-lg">
            {hospitalName.replace(/\s*\[DEMO\]/i, '')}
          </h1>
          <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${pillStyle}`}>
            <span className={`h-1.5 w-1.5 rounded-full ${isOp ? 'bg-[#00c99a]' : 'bg-[#ffb547]'}`} aria-hidden="true" />
            <span>{operatingStatus.replaceAll('_', ' ')}</span>
          </span>
        </div>
        <p className="mt-0.5 flex items-center gap-1 truncate text-[11px] text-[#96b3c4]">
          <MapPin className="h-3 w-3 shrink-0 text-[#27e8f2]" aria-hidden="true" />
          <span className="truncate">{hospitalLocation}</span>
        </p>
      </div>

      {/* Center: UTC Clock + Connection */}
      <div className="hidden items-center gap-4 border-l border-[#17445b] pl-4 xl:flex">
        <div>
          <p className="font-mono text-base leading-none font-bold text-[#eaf7fc] tabular-nums">
            {utcTime} <span className="text-[11px] text-[#27e8f2]">UTC</span>
          </p>
          <p className="mt-1 flex items-center gap-1.5 text-[10px] text-[#96b3c4]">
            <span>{utcDate}</span>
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

      {/* Right: Depts + Emergency Status + Actions */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="hidden items-center gap-1.5 text-xs sm:flex">
          <Building2 className="h-4 w-4 text-[#27e8f2]" aria-hidden="true" />
          <span className="font-mono font-bold text-[#eaf7fc]">{departmentCount}</span>
          <span className="text-[#96b3c4]">Depts</span>
        </div>

        <div className="hidden items-center gap-1.5 text-xs md:flex">
          <HeartPulse className={`h-4 w-4 ${isOp ? 'text-[#00c99a]' : 'text-[#ffb547]'}`} aria-hidden="true" />
          <span className={`font-semibold ${isOp ? 'text-[#7ef2d4]' : 'text-[#ffd38f]'}`}>
            ED {isOp ? 'Open' : operatingStatus.replaceAll('_', ' ')}
          </span>
        </div>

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
          onClick={onOpenIncoming}
          aria-label={`Incoming referrals${pendingCount > 0 ? `, ${pendingCount} pending` : ''}`}
          className="relative flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-[#17445b] bg-[#092337] text-[#eaf7fc] hover:border-[#27e8f2]/55"
        >
          <Bell className="h-3.5 w-3.5" aria-hidden="true" />
          {pendingCount > 0 ? (
            <span className="absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#c81e36] px-1 text-[9px] font-bold text-white">
              {pendingCount}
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
