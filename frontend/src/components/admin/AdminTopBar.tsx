import { useEffect, useState } from 'react';
import { Bell, ChevronDown, LogOut, RefreshCw, Search } from 'lucide-react';
import { Link } from 'react-router-dom';
import { fetchAdminSearchApi, type AdminSearchResults } from '../../services/admin.service';

interface AdminTopBarProps {
  pageTitle: string;
  pageSubtitle: string;
  platformStatus: 'Operational' | 'Degraded' | 'Unavailable';
  alertCount: number;
  adminName: string;
  hasMultipleWorkspaces: boolean;
  onRefresh: () => void;
  onOpenAlerts: () => void;
  onOpenSettings: () => void;
  onSelectSearchTarget: (kind: 'hospitals' | 'ambulances' | 'trustnet' | 'overview') => void;
  onSignOut: () => void;
}

export function AdminTopBar({
  pageTitle,
  pageSubtitle,
  platformStatus,
  alertCount,
  adminName,
  hasMultipleWorkspaces,
  onRefresh,
  onOpenAlerts,
  onOpenSettings,
  onSelectSearchTarget,
  onSignOut,
}: AdminTopBarProps) {
  const [now, setNow] = useState(() => new Date());
  const [menuOpen, setMenuOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [searchResults, setSearchResults] = useState<AdminSearchResults | null>(null);

  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    if (query.trim().length < 2) {
      setSearchResults(null);
      return;
    }
    const timer = window.setTimeout(() => {
      void fetchAdminSearchApi(query.trim())
        .then((res) => setSearchResults(res.data))
        .catch(() => setSearchResults(null));
    }, 220);
    return () => window.clearTimeout(timer);
  }, [query]);

  const utcTime = now.toISOString().slice(11, 19);
  const utcDate = now.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });

  const statusTone =
    platformStatus === 'Operational'
      ? 'border-[#00c99a]/45 bg-[#00c99a]/15 text-[#7ef2d4]'
      : platformStatus === 'Degraded'
        ? 'border-[#ffb547]/45 bg-[#ffb547]/15 text-[#ffd38f]'
        : 'border-[#ff4d61]/45 bg-[#ff4d61]/15 text-[#ff9aa6]';

  const totalHits = searchResults
    ? searchResults.hospitals.length +
      searchResults.ambulances.length +
      searchResults.organizations.length +
      searchResults.missions.length
    : 0;

  return (
    <header className="relative z-30 flex flex-wrap items-center justify-between gap-3 border-b border-[#17445b]/80 bg-[#051828]/95 px-4 py-3 backdrop-blur-md lg:px-5">
      {/* Left title + real health pill */}
      <div className="flex min-w-0 flex-wrap items-center gap-3">
        <div className="min-w-0">
          <h1 className="truncate font-display text-base font-extrabold tracking-tight text-[#eaf7fc] sm:text-lg">
            {pageTitle}
          </h1>
          <p className="truncate text-[11px] text-[#96b3c4]">{pageSubtitle}</p>
        </div>

        <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${statusTone}`}>
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              platformStatus === 'Operational'
                ? 'bg-[#00c99a]'
                : platformStatus === 'Degraded'
                  ? 'bg-[#ffb547]'
                  : 'bg-[#ff4d61]'
            }`}
            aria-hidden="true"
          />
          <span>{platformStatus}</span>
        </span>
      </div>

      {/* Center: UTC clock + Authorized Search */}
      <div className="hidden items-center gap-4 xl:flex">
        <div className="text-center">
          <p className="font-mono text-sm leading-none font-bold text-[#eaf7fc] tabular-nums">
            {utcTime} <span className="text-[10px] text-[#27e8f2]">UTC</span>
          </p>
          <p className="mt-1 text-[10px] text-[#96b3c4]">{utcDate}</p>
        </div>

        <div className="relative w-64">
          <label className="flex items-center gap-2 rounded-xl border border-[#17445b] bg-[#092337] px-3 py-1.5 text-xs">
            <Search className="h-3.5 w-3.5 shrink-0 text-[#96b3c4]" aria-hidden="true" />
            <span className="sr-only">Search authorized platform records</span>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search hospitals, units, missions…"
              className="w-full bg-transparent text-xs text-[#eaf7fc] placeholder-[#89a7b9] outline-none"
            />
          </label>
          {searchResults && query.trim().length >= 2 ? (
            <div className="absolute right-0 left-0 z-50 mt-1.5 max-h-64 overflow-y-auto rounded-xl border border-[#17445b] bg-[#061a2b] p-2 text-xs shadow-2xl">
              {totalHits === 0 ? (
                <p className="px-2 py-1 text-[#96b3c4]">No matching records.</p>
              ) : (
                <div className="space-y-2">
                  {searchResults.hospitals.length > 0 ? (
                    <div>
                      <p className="px-2 font-mono text-[9px] font-bold text-[#27e8f2]">HOSPITALS</p>
                      {searchResults.hospitals.map((h) => (
                        <button
                          key={h.id}
                          type="button"
                          onClick={() => {
                            setQuery('');
                            setSearchResults(null);
                            onSelectSearchTarget('hospitals');
                          }}
                          className="block w-full cursor-pointer rounded px-2 py-1 text-left text-[#eaf7fc] hover:bg-[#0d2b40]"
                        >
                          {h.name.replace(/\s*\[DEMO\]/gi, '')}
                        </button>
                      ))}
                    </div>
                  ) : null}
                  {searchResults.ambulances.length > 0 ? (
                    <div>
                      <p className="px-2 font-mono text-[9px] font-bold text-[#7ef2d4]">AMBULANCES</p>
                      {searchResults.ambulances.map((a) => (
                        <button
                          key={a.id}
                          type="button"
                          onClick={() => {
                            setQuery('');
                            setSearchResults(null);
                            onSelectSearchTarget('ambulances');
                          }}
                          className="block w-full cursor-pointer rounded px-2 py-1 text-left font-mono text-[#eaf7fc] hover:bg-[#0d2b40]"
                        >
                          {a.code} · {a.status}
                        </button>
                      ))}
                    </div>
                  ) : null}
                  {searchResults.missions.length > 0 ? (
                    <div>
                      <p className="px-2 font-mono text-[9px] font-bold text-[#c4b5fd]">MISSIONS</p>
                      {searchResults.missions.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => {
                            setQuery('');
                            setSearchResults(null);
                            onSelectSearchTarget('overview');
                          }}
                          className="block w-full cursor-pointer rounded px-2 py-1 text-left font-mono text-[#eaf7fc] hover:bg-[#0d2b40]"
                        >
                          {m.code} · {m.status}
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
              )}
            </div>
          ) : null}
        </div>
      </div>

      {/* Right actions */}
      <div className="flex shrink-0 items-center gap-2.5">
        <button
          type="button"
          onClick={onRefresh}
          aria-label="Refresh admin command centre"
          className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-[#17445b] bg-[#092337] text-[#a9c2d0] hover:border-[#27e8f2]/55 hover:text-[#27e8f2]"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={onOpenAlerts}
          aria-label={`Active alerts${alertCount > 0 ? `, ${alertCount}` : ''}`}
          className="relative flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-[#17445b] bg-[#092337] text-[#eaf7fc] hover:border-[#27e8f2]/55"
        >
          <Bell className="h-4 w-4" aria-hidden="true" />
          {alertCount > 0 ? (
            <span className="absolute -top-1 -right-1 flex h-4.5 min-w-[18px] items-center justify-center rounded-full bg-[#c81e36] px-1 text-[10px] font-bold text-white tabular-nums">
              {alertCount}
            </span>
          ) : null}
        </button>

        <div className="relative">
          <button
            type="button"
            onClick={() => setMenuOpen((p) => !p)}
            aria-label="Admin profile menu"
            aria-expanded={menuOpen}
            className="flex cursor-pointer items-center gap-2 rounded-full border border-[#17445b] bg-[#092337] py-1 pr-2.5 pl-1 hover:border-[#27e8f2]/50"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-full border border-[#27e8f2]/50 bg-[#0d2b40] font-display text-[11px] font-bold text-[#eaf7fc]">
              SA
            </span>
            <span className="hidden text-left leading-tight sm:block">
              <span className="block max-w-[120px] truncate text-xs font-bold text-[#eaf7fc]">
                {adminName.replace(/\s*\[DEMO\]/gi, '')}
              </span>
              <span className="block font-mono text-[10px] text-[#27e8f2]">Super Admin</span>
            </span>
            <ChevronDown className="h-3.5 w-3.5 text-[#96b3c4]" aria-hidden="true" />
          </button>

          {menuOpen ? (
            <div className="absolute right-0 z-50 mt-2 w-52 rounded-xl border border-[#17445b] bg-[#061a2b] p-2 shadow-2xl">
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenSettings();
                }}
                className="mb-1 flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-[#c6dce8] hover:bg-[#0d2b40]"
              >
                Account Settings
              </button>
              {hasMultipleWorkspaces ? (
                <Link
                  to="/select-workspace"
                  onClick={() => setMenuOpen(false)}
                  className="mb-1 flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-semibold text-[#7ef2d4] no-underline hover:bg-[#00c99a]/15"
                >
                  Switch Workspace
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
