import { useEffect, useState } from 'react';
import { ChevronDown, CloudOff, LogOut, RefreshCw } from 'lucide-react';
import { Link } from 'react-router-dom';

export type CrewConnectionLabel = 'Connected' | 'Reconnecting' | 'Offline' | 'Data unavailable';

interface CrewTopBarProps {
  connectionState: CrewConnectionLabel;
  crewName: string;
  teamCode: string | null;
  vehicleCode: string | null;
  hasMultipleWorkspaces: boolean;
  onRefresh: () => void;
  onSignOut: () => void;
}

function getInitials(name: string): string {
  const parts = name
    .replace(/\[DEMO\]/gi, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'AC';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ''}${parts[1]![0] ?? ''}`.toUpperCase();
}

export function CrewTopBar({
  connectionState,
  crewName,
  teamCode,
  vehicleCode,
  hasMultipleWorkspaces,
  onRefresh,
  onSignOut,
}: CrewTopBarProps) {
  const [now, setNow] = useState(() => new Date());
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(t);
  }, []);

  const localTz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Local';
  const localTime = now.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  const localDate = now.toLocaleDateString([], {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  const connClasses =
    connectionState === 'Connected'
      ? 'border-[#00c99a]/45 bg-[#00c99a]/15 text-[#7ef2d4]'
      : connectionState === 'Reconnecting'
        ? 'border-[#ffb547]/45 bg-[#ffb547]/15 text-[#ffd38f]'
        : 'border-[#ff4d61]/45 bg-[#ff4d61]/15 text-[#ff9aa6]';

  const cleanName = crewName.replace(/\s*\[DEMO\]/gi, '');

  return (
    <header className="relative z-30 flex flex-wrap items-center justify-between gap-3 border-b border-[#17445b]/80 bg-[#051828]/95 px-4 py-3 backdrop-blur-md lg:px-5">
      {/* Left title + connection pill */}
      <div className="flex min-w-0 flex-wrap items-center gap-3">
        <div className="min-w-0">
          <h1 className="truncate font-display text-base font-extrabold tracking-tight text-[#eaf7fc] sm:text-lg">
            Ambulance Crew Dashboard
          </h1>
          <p className="truncate text-[11px] text-[#96b3c4]">
            Real-Time Guidance. Safer Care.
          </p>
        </div>

        <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${connClasses}`}>
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              connectionState === 'Connected'
                ? 'bg-[#00c99a]'
                : connectionState === 'Reconnecting'
                  ? 'bg-[#ffb547]'
                  : 'bg-[#ff4d61]'
            }`}
            aria-hidden="true"
          />
          <span>{connectionState}</span>
        </span>
      </div>

      {/* Center: Local timezone clock + honest Weather unavailable pill */}
      <div className="hidden items-center gap-4 xl:flex">
        <div className="text-center">
          <p className="font-mono text-base leading-none font-bold text-[#eaf7fc] tabular-nums">
            {localTime}{' '}
            <span className="text-[10px] font-normal text-[#27e8f2]">{localTz}</span>
          </p>
          <p className="mt-1 text-[10px] text-[#96b3c4]">{localDate}</p>
        </div>

        <div className="inline-flex items-center gap-1.5 rounded-xl border border-[#17445b] bg-[#092337] px-3 py-1.5 text-[11px] text-[#96b3c4]">
          <CloudOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Weather unavailable</span>
        </div>
      </div>

      {/* Right: refresh + crew profile dropdown */}
      <div className="flex shrink-0 items-center gap-2.5">
        <button
          type="button"
          onClick={onRefresh}
          aria-label="Refresh crew workspace"
          className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-[#17445b] bg-[#092337] text-[#a9c2d0] hover:border-[#27e8f2]/55 hover:text-[#27e8f2]"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
        </button>

        <div className="relative">
          <button
            type="button"
            onClick={() => setMenuOpen((p) => !p)}
            aria-label="Crew profile menu"
            aria-expanded={menuOpen}
            className="flex cursor-pointer items-center gap-2.5 rounded-full border border-[#17445b] bg-[#092337] py-1 pr-2.5 pl-1 hover:border-[#27e8f2]/50"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-full border border-[#27e8f2]/50 bg-[#0d2b40] font-display text-[11px] font-bold text-[#eaf7fc]">
              {getInitials(cleanName)}
            </span>
            <span className="hidden text-left leading-tight sm:block">
              <span className="block max-w-[130px] truncate text-xs font-bold text-[#eaf7fc]">
                {teamCode ?? cleanName}
              </span>
              <span className="block font-mono text-[10px] text-[#27e8f2]">
                {vehicleCode ?? 'Unassigned'}
              </span>
            </span>
            <ChevronDown className="h-3.5 w-3.5 text-[#96b3c4]" aria-hidden="true" />
          </button>

          {menuOpen ? (
            <div className="absolute right-0 z-40 mt-2 w-52 rounded-xl border border-[#17445b] bg-[#061a2b] p-2 shadow-2xl">
              <p className="truncate px-2 py-1 text-xs font-bold text-[#eaf7fc]">{cleanName}</p>
              <p className="px-2 pb-2 font-mono text-[10px] text-[#96b3c4]">
                AMBULANCE_CREW · {vehicleCode ?? 'No unit'}
              </p>
              {hasMultipleWorkspaces ? (
                <Link
                  to="/select-workspace"
                  onClick={() => setMenuOpen(false)}
                  className="mb-1 flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-semibold text-[#7ef2d4] no-underline hover:bg-[#00c99a]/15"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Switch Workspace</span>
                </Link>
              ) : null}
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
