import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Bell,
  ChevronDown,
  LogOut,
  RefreshCw,
  Settings,
  X,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  fetchAdminSearchApi,
  type AdminSearchResults,
  type AdminServiceHealthRow,
} from '../../services/admin.service';
import { APP_TIMEZONE, formatIstClockParts } from '../../utils/datetime';
import { CrewSunArcWidget } from '../crew/CrewSunArcWidget';
import { EmbossedSearch } from '../ui/embossed-search';

export interface AdminAlertPreview {
  id: string;
  title?: string;
  summary?: string;
  severity?: string;
  domain?: string;
  status?: string;
}

interface AdminTopBarProps {
  pageTitle: string;
  pageSubtitle: string;
  platformStatus: 'Operational' | 'Degraded' | 'Unavailable';
  services?: AdminServiceHealthRow[];
  alerts?: AdminAlertPreview[];
  alertCount: number;
  adminName: string;
  hasMultipleWorkspaces: boolean;
  onRefresh: () => void;
  onOpenAlerts: () => void;
  onOpenSettings: () => void;
  onOpenSystemHealth?: () => void;
  onSelectSearchTarget: (kind: 'hospitals' | 'ambulances' | 'trustnet' | 'overview') => void;
  onSignOut: () => void;
}

export function AdminTopBar({
  pageTitle,
  pageSubtitle,
  platformStatus,
  services = [],
  alerts = [],
  alertCount,
  adminName,
  hasMultipleWorkspaces,
  onRefresh,
  onOpenAlerts,
  onOpenSettings,
  onOpenSystemHealth,
  onSelectSearchTarget,
  onSignOut,
}: AdminTopBarProps) {
  const [now, setNow] = useState(() => new Date());
  const [menuOpen, setMenuOpen] = useState(false);
  const [statusOpen, setStatusOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [searchResults, setSearchResults] = useState<AdminSearchResults | null>(null);

  const statusRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const settingsRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    if (!statusOpen && !notifOpen && !settingsOpen && !menuOpen && !searchOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (statusRef.current && !statusRef.current.contains(target)) setStatusOpen(false);
      if (notifRef.current && !notifRef.current.contains(target)) setNotifOpen(false);
      if (settingsRef.current && !settingsRef.current.contains(target)) setSettingsOpen(false);
      if (profileRef.current && !profileRef.current.contains(target)) setMenuOpen(false);
      if (searchRef.current && !searchRef.current.contains(target)) setSearchResults(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setStatusOpen(false);
        setNotifOpen(false);
        setSettingsOpen(false);
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [statusOpen, notifOpen, settingsOpen, menuOpen, searchOpen]);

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

  const runImmediateSearch = (term: string) => {
    if (term.trim().length < 2) return;
    void fetchAdminSearchApi(term.trim())
      .then((res) => setSearchResults(res.data))
      .catch(() => setSearchResults(null));
  };

  const { time: istTime, zone: istZone, date: istDate } = formatIstClockParts(now);

  const healthyCount = services.filter((s) => s.status === 'HEALTHY').length;
  const notConfiguredCount = services.filter((s) => s.status === 'NOT_CONFIGURED').length;
  const unknownCount = services.filter((s) => s.status === 'UNKNOWN').length;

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
    <header className="relative z-30 flex flex-wrap items-center justify-between gap-2.5 border-b border-[#17445b]/80 bg-[#051828]/95 px-4 py-2.5 backdrop-blur-md lg:px-5 xl:flex-nowrap">
      {/* Left: Page title + interactive truthful health pill */}
      <div className="flex min-w-0 flex-wrap items-center gap-3">
        <div className="min-w-0">
          <h1 className="truncate font-display text-base font-extrabold tracking-tight text-[#eaf7fc] sm:text-lg">
            {pageTitle}
          </h1>
          <p className="truncate text-[11px] text-[#96b3c4]">{pageSubtitle}</p>
        </div>

        <div ref={statusRef} className="relative shrink-0">
          <button
            type="button"
            onClick={() => {
              setStatusOpen((p) => !p);
              setNotifOpen(false);
              setSettingsOpen(false);
              setMenuOpen(false);
            }}
            aria-expanded={statusOpen}
            aria-label={`Platform status: ${platformStatus}. Click for details.`}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold transition-colors hover:brightness-110 ${statusTone}`}
          >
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
          </button>

          {statusOpen ? (
            <div className="absolute left-0 z-50 mt-2 w-72 rounded-2xl border border-[#17445b] bg-[#061a2b] p-3 text-xs shadow-2xl">
              <div className="flex items-center justify-between border-b border-[#17445b]/70 pb-2">
                <span className="flex items-center gap-1.5 font-display font-bold text-[#eaf7fc]">
                  <Activity className="h-3.5 w-3.5 text-[#27e8f2]" aria-hidden="true" />
                  <span>Service Health</span>
                </span>
                <span className="font-mono text-[10px] text-[#96b3c4]">
                  {healthyCount}/{services.length} Healthy
                </span>
              </div>
              <p className="mt-2 text-[11px] text-[#9db9c9]">
                {notConfiguredCount > 0 || unknownCount > 0
                  ? `${notConfiguredCount} optional adapter(s) not configured · ${unknownCount} unknown.`
                  : 'All reported services are healthy.'}
              </p>
              <ul className="mt-2 max-h-48 space-y-1 overflow-y-auto">
                {services.map((svc) => (
                  <li
                    key={svc.key}
                    className="flex items-center justify-between gap-2 rounded-lg bg-[#092337]/70 px-2 py-1.5 text-[11px]"
                  >
                    <span className="truncate text-[#cde2ed]">{svc.label}</span>
                    <span
                      className={`shrink-0 font-mono text-[9px] font-bold ${
                        svc.status === 'HEALTHY'
                          ? 'text-[#7ef2d4]'
                          : svc.status === 'DEGRADED' || svc.status === 'DOWN'
                            ? 'text-[#ff9aa6]'
                            : 'text-[#ffd38f]'
                      }`}
                    >
                      {svc.status}
                    </span>
                  </li>
                ))}
              </ul>
              {onOpenSystemHealth ? (
                <button
                  type="button"
                  onClick={() => {
                    setStatusOpen(false);
                    onOpenSystemHealth();
                  }}
                  className="mt-2.5 flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[#27e8f2]/35 bg-[#092337] px-2.5 py-1.5 text-[11px] font-semibold text-[#9cf4fa] hover:bg-[#0d334c]"
                >
                  <span>Open System Health</span>
                  <ArrowRight className="h-3 w-3" aria-hidden="true" />
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>

      {/* Center: Live SunArc clock (reusing existing CrewSunArcWidget) */}
      <div className="hidden items-center xl:flex">
        <CrewSunArcWidget
          place="Chandigarh"
          latitude={30.7333}
          longitude={76.7794}
          timeZone={APP_TIMEZONE}
          now={now}
          istTime={istTime}
          istZone={istZone}
          istDate={istDate}
        />
      </div>

      {/* Right: Embossed Search + Refresh + Notifications Popup + Settings Popup + Profile */}
      <div className="flex shrink-0 items-center gap-2">
        <div ref={searchRef} className="relative">
          <EmbossedSearch
            value={query}
            onQueryChange={setQuery}
            onSearch={runImmediateSearch}
            onOpenChange={(open) => {
              setSearchOpen(open);
              if (open) {
                setNotifOpen(false);
                setSettingsOpen(false);
                setStatusOpen(false);
                setMenuOpen(false);
              } else {
                setSearchResults(null);
              }
            }}
            placeholder="Search hospitals, units, missions…"
            label="Search authorized platform records"
          />

          {searchOpen && searchResults && query.trim().length >= 2 ? (
            <div className="absolute right-0 z-50 mt-2 max-h-72 w-72 overflow-y-auto rounded-2xl border border-[#17445b] bg-[#061a2b] p-2.5 text-xs shadow-2xl sm:w-80">
              {totalHits === 0 ? (
                <p className="px-2 py-2 text-[#96b3c4]">No matching records.</p>
              ) : (
                <div className="space-y-2">
                  {searchResults.hospitals.length > 0 ? (
                    <div>
                      <p className="px-2 font-mono text-[9px] font-bold tracking-wider text-[#27e8f2]">
                        HOSPITALS
                      </p>
                      {searchResults.hospitals.map((h) => (
                        <button
                          key={h.id}
                          type="button"
                          onClick={() => {
                            setQuery('');
                            setSearchResults(null);
                            onSelectSearchTarget('hospitals');
                          }}
                          className="block w-full cursor-pointer rounded-lg px-2 py-1.5 text-left text-[#eaf7fc] hover:bg-[#0d2b40]"
                        >
                          {h.name.replace(/\s*\[DEMO\]/gi, '')}
                        </button>
                      ))}
                    </div>
                  ) : null}
                  {searchResults.ambulances.length > 0 ? (
                    <div>
                      <p className="px-2 font-mono text-[9px] font-bold tracking-wider text-[#7ef2d4]">
                        AMBULANCES
                      </p>
                      {searchResults.ambulances.map((a) => (
                        <button
                          key={a.id}
                          type="button"
                          onClick={() => {
                            setQuery('');
                            setSearchResults(null);
                            onSelectSearchTarget('ambulances');
                          }}
                          className="block w-full cursor-pointer rounded-lg px-2 py-1.5 text-left font-mono text-[#eaf7fc] hover:bg-[#0d2b40]"
                        >
                          {a.code} · {a.status}
                        </button>
                      ))}
                    </div>
                  ) : null}
                  {searchResults.organizations.length > 0 ? (
                    <div>
                      <p className="px-2 font-mono text-[9px] font-bold tracking-wider text-[#ffd38f]">
                        ORGANIZATIONS
                      </p>
                      {searchResults.organizations.map((o) => (
                        <button
                          key={o.id}
                          type="button"
                          onClick={() => {
                            setQuery('');
                            setSearchResults(null);
                            onSelectSearchTarget('trustnet');
                          }}
                          className="block w-full cursor-pointer rounded-lg px-2 py-1.5 text-left text-[#eaf7fc] hover:bg-[#0d2b40]"
                        >
                          {o.name.replace(/\s*\[DEMO\]/gi, '')}
                        </button>
                      ))}
                    </div>
                  ) : null}
                  {searchResults.missions.length > 0 ? (
                    <div>
                      <p className="px-2 font-mono text-[9px] font-bold tracking-wider text-[#c4b5fd]">
                        MISSIONS
                      </p>
                      {searchResults.missions.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => {
                            setQuery('');
                            setSearchResults(null);
                            onSelectSearchTarget('overview');
                          }}
                          className="block w-full cursor-pointer rounded-lg px-2 py-1.5 text-left font-mono text-[#eaf7fc] hover:bg-[#0d2b40]"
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

        <button
          type="button"
          onClick={onRefresh}
          aria-label="Refresh admin command centre"
          className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-[#17445b] bg-[#092337] text-[#a9c2d0] transition-colors hover:border-[#27e8f2]/55 hover:text-[#27e8f2]"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
        </button>

        {/* Notifications Bell — In-Place Popup */}
        <div ref={notifRef} className="relative">
          <button
            type="button"
            onClick={() => {
              setNotifOpen((p) => !p);
              setSettingsOpen(false);
              setStatusOpen(false);
              setMenuOpen(false);
            }}
            aria-label={`Notifications${alertCount > 0 ? `, ${alertCount} active` : ''}`}
            aria-expanded={notifOpen}
            className="relative flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-[#17445b] bg-[#092337] text-[#eaf7fc] transition-colors hover:border-[#27e8f2]/55 hover:text-[#27e8f2]"
          >
            <Bell className="h-4 w-4" aria-hidden="true" />
            {alertCount > 0 ? (
              <span className="absolute -top-1 -right-1 flex h-4.5 min-w-[18px] items-center justify-center rounded-full bg-[#c81e36] px-1 text-[10px] font-bold text-white tabular-nums">
                {alertCount}
              </span>
            ) : null}
          </button>

          {notifOpen ? (
            <div
              role="dialog"
              aria-label="Notifications"
              className="absolute right-0 z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-2xl border border-[#17445b] bg-[#061a2b] p-3 text-xs shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-[#17445b]/70 pb-2">
                <span className="flex items-center gap-1.5 font-display font-bold text-[#eaf7fc]">
                  <Bell className="h-3.5 w-3.5 text-[#27e8f2]" aria-hidden="true" />
                  <span>Notifications</span>
                  <span className="rounded-full bg-[#0d2b40] px-1.5 py-0.5 font-mono text-[10px] text-[#7ef2d4]">
                    {alertCount}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => setNotifOpen(false)}
                  aria-label="Close notifications"
                  className="cursor-pointer rounded p-0.5 text-[#96b3c4] hover:text-[#eaf7fc]"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>

              {alerts.length === 0 ? (
                <p className="py-6 text-center text-[#96b3c4]">No active alerts.</p>
              ) : (
                <ul className="mt-2 max-h-64 space-y-1.5 overflow-y-auto">
                  {alerts.slice(0, 6).map((alert) => (
                    <li
                      key={alert.id}
                      className="rounded-lg border border-[#17445b]/70 bg-[#092337]/70 p-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="flex items-start gap-1.5 font-medium text-[#eaf7fc]">
                          <AlertTriangle
                            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#ffd38f]"
                            aria-hidden="true"
                          />
                          <span>{alert.title ?? alert.summary ?? 'Operational Alert'}</span>
                        </span>
                        {alert.severity ? (
                          <span className="shrink-0 font-mono text-[9px] font-bold text-[#ffd38f]">
                            {alert.severity}
                          </span>
                        ) : null}
                      </div>
                      {alert.domain ? (
                        <p className="mt-1 pl-5 font-mono text-[10px] text-[#8eb0c3]">
                          {alert.domain}
                        </p>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}

              <button
                type="button"
                onClick={() => {
                  setNotifOpen(false);
                  onOpenAlerts();
                }}
                className="mt-2.5 flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[#27e8f2]/35 bg-[#092337] px-2.5 py-1.5 text-[11px] font-semibold text-[#9cf4fa] hover:bg-[#0d334c]"
              >
                <span>View All Security Events</span>
                <ArrowRight className="h-3 w-3" aria-hidden="true" />
              </button>
            </div>
          ) : null}
        </div>

        {/* Settings & Preferences Icon — Beside Notifications (moved out of sidebar) */}
        <div ref={settingsRef} className="relative">
          <button
            type="button"
            onClick={() => {
              setSettingsOpen((p) => !p);
              setNotifOpen(false);
              setStatusOpen(false);
              setMenuOpen(false);
            }}
            aria-label="Settings and preferences"
            aria-expanded={settingsOpen}
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-[#17445b] bg-[#092337] text-[#a9c2d0] transition-colors hover:border-[#27e8f2]/55 hover:text-[#27e8f2]"
          >
            <Settings className="h-4 w-4" aria-hidden="true" />
          </button>

          {settingsOpen ? (
            <div
              role="menu"
              aria-label="Settings quick menu"
              className="absolute right-0 z-50 mt-2 w-56 rounded-2xl border border-[#17445b] bg-[#061a2b] p-2 text-xs shadow-2xl"
            >
              <p className="px-2.5 py-1 font-mono text-[9px] font-bold tracking-wider text-[#8eb0c3]">
                SETTINGS &amp; PREFERENCES
              </p>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setSettingsOpen(false);
                  onOpenSettings();
                }}
                className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left font-semibold text-[#eaf7fc] hover:bg-[#0d2b40]"
              >
                <span>Environment &amp; Settings</span>
                <ArrowRight className="h-3.5 w-3.5 text-[#27e8f2]" aria-hidden="true" />
              </button>
              {hasMultipleWorkspaces ? (
                <Link
                  to="/select-workspace"
                  role="menuitem"
                  onClick={() => setSettingsOpen(false)}
                  className="mt-0.5 flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 font-semibold text-[#7ef2d4] no-underline hover:bg-[#00c99a]/15"
                >
                  <span>Switch Workspace</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              ) : null}
            </div>
          ) : null}
        </div>

        {/* Profile Menu */}
        <div ref={profileRef} className="relative">
          <button
            type="button"
            onClick={() => {
              setMenuOpen((p) => !p);
              setNotifOpen(false);
              setSettingsOpen(false);
              setStatusOpen(false);
            }}
            aria-expanded={menuOpen}
            className="flex cursor-pointer items-center gap-2 rounded-full border border-[#17445b] bg-[#092337] py-1 pr-2.5 pl-1 transition-colors hover:border-[#27e8f2]/50"
          >
            <span className="sr-only">Admin profile menu: </span>
            <span className="flex h-7 w-7 items-center justify-center rounded-full border border-[#27e8f2]/50 bg-[#0d2b40] font-display text-[11px] font-bold text-[#eaf7fc]">
              SA
            </span>
            <span className="hidden text-left leading-tight sm:block">
              <span className="block max-w-[110px] truncate text-xs font-bold text-[#eaf7fc]">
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
