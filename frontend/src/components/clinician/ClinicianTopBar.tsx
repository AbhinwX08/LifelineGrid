import { useEffect, useRef, useState } from 'react';
import { Bell, ChevronDown, LogOut, RefreshCw, Settings, ShieldCheck, Stethoscope, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import type {
  ClinicianDepartment,
  ClinicianPacketSummary,
} from '../../services/clinician.service';
import { APP_TIMEZONE, formatIstClockParts } from '../../utils/datetime';
import { CrewSunArcWidget } from '../crew/CrewSunArcWidget';

interface ClinicianTopBarProps {
  connectionStatus: 'online' | 'degraded' | 'offline';
  departments: ClinicianDepartment[];
  selectedDepartmentId: string;
  onSelectDepartment: (deptId: string) => void;
  clinicianName: string;
  specialty: string;
  pendingTasksCount: number;
  notificationPackets?: ClinicianPacketSummary[];
  onOpenPacket?: (referralId: string) => void;
  hasMultipleWorkspaces: boolean;
  onOpenTasks: () => void;
  onOpenSettings?: () => void;
  onRefresh: () => void;
  onSignOut: () => void;
}

function getInitials(name: string): string {
  const parts = name
    .replace(/\[DEMO\]/gi, '')
    .replace(/^Dr\.\s*/i, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'CL';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ''}${parts[1]![0] ?? ''}`.toUpperCase();
}

export function ClinicianTopBar({
  connectionStatus,
  departments,
  selectedDepartmentId,
  onSelectDepartment,
  clinicianName,
  specialty,
  pendingTasksCount,
  notificationPackets = [],
  onOpenPacket,
  hasMultipleWorkspaces,
  onOpenTasks,
  onOpenSettings,
  onRefresh,
  onSignOut,
}: ClinicianTopBarProps) {
  const [now, setNow] = useState(() => new Date());
  const [menuOpen, setMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);
  const settingsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    if (!notifOpen && !settingsOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
      if (settingsRef.current && !settingsRef.current.contains(e.target as Node)) {
        setSettingsOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setNotifOpen(false);
        setSettingsOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [notifOpen, settingsOpen]);

  const alertItems = notificationPackets.filter(
    (p) => p.open_clarifications > 0 || p.latest_review_outcome !== 'APPROVED'
  );

  const { time: istTime, zone: istZone, date: istDate } = formatIstClockParts(now);

  const connClasses =
    connectionStatus === 'online'
      ? 'border-[#00c99a]/45 bg-[#00c99a]/15 text-[#7ef2d4]'
      : connectionStatus === 'degraded'
        ? 'border-[#ffb547]/45 bg-[#ffb547]/15 text-[#ffd38f]'
        : 'border-[#ff4d61]/45 bg-[#ff4d61]/15 text-[#ff9aa6]';

  const cleanName = clinicianName.replace(/\s*\[DEMO\]/gi, '');

  return (
    <header className="relative z-30 flex flex-wrap items-center justify-between gap-2.5 border-b border-[#17445b]/80 bg-[#051828]/90 px-4 py-2.5 backdrop-blur-md xl:flex-nowrap lg:px-5">
      {/* Left: Title + Connection pill */}
      <div className="flex min-w-0 flex-wrap items-center gap-3">
        <div className="min-w-0">
          <h1 className="truncate font-display text-base font-extrabold tracking-tight text-[#eaf7fc] sm:text-lg">
            Clinical Intelligence Workspace
          </h1>
          <p className="truncate text-[11px] text-[#96b3c4]">
            Smarter Care. Better Outcomes.
          </p>
        </div>

        <span
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${connClasses}`}
        >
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
          <span>
            {connectionStatus === 'online'
              ? 'Connected'
              : connectionStatus === 'degraded'
                ? 'Degraded'
                : 'Offline'}
          </span>
        </span>
      </div>

      {/* Center: Live SunArc IST clock + Department selector */}
      <div className="hidden items-center gap-3 xl:flex">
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

        <label className="flex max-w-[260px] items-center gap-2 rounded-xl border border-[#17445b] bg-[#092337] px-2.5 py-1.5 text-xs text-[#eaf7fc]">
          <Stethoscope className="h-3.5 w-3.5 shrink-0 text-[#27e8f2]" aria-hidden="true" />
          <span className="sr-only">Clinical department</span>
          <select
            value={selectedDepartmentId}
            onChange={(e) => onSelectDepartment(e.target.value)}
            className="w-full cursor-pointer truncate bg-transparent pr-1 text-xs font-semibold text-[#eaf7fc] outline-none"
          >
            <option value="all" className="bg-[#061a2b] text-[#eaf7fc]">
              {specialty || 'All Departments'}
            </option>
            {(() => {
              const nameCounts = new Map<string, number>();
              for (const d of departments) {
                const key = d.display_name.trim().toLowerCase();
                nameCounts.set(key, (nameCounts.get(key) ?? 0) + 1);
              }
              return departments.map((d) => {
                const isDup = (nameCounts.get(d.display_name.trim().toLowerCase()) ?? 0) > 1;
                const label = isDup
                  ? `${d.display_name} (${d.department_code.replaceAll('_', ' ')})`
                  : d.display_name;
                return (
                  <option key={d.department_id} value={d.department_id} className="bg-[#061a2b] text-[#eaf7fc]">
                    {label}
                  </option>
                );
              });
            })()}
          </select>
        </label>
      </div>

      {/* Right: Refresh + Notifications + Clinician menu */}
      <div className="flex shrink-0 items-center gap-2.5">
        <button
          type="button"
          onClick={onRefresh}
          aria-label="Refresh clinical workspace"
          className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-[#17445b] bg-[#092337] text-[#a9c2d0] hover:border-[#27e8f2]/55 hover:text-[#27e8f2]"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
        </button>

        <div ref={settingsRef} className="relative">
          <button
            type="button"
            onClick={() => {
              setNotifOpen(false);
              setSettingsOpen((p) => !p);
            }}
            aria-expanded={settingsOpen}
            aria-label="Workspace settings"
            title="Settings"
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-[#17445b] bg-[#092337] text-[#a9c2d0] hover:border-[#27e8f2]/55 hover:text-[#27e8f2]"
          >
            <Settings className="h-4 w-4" aria-hidden="true" />
          </button>

          {settingsOpen ? (
            <div
              role="menu"
              aria-label="Settings menu"
              className="absolute left-0 z-50 mt-2 w-56 rounded-2xl border border-[#1d546e] bg-[#061a2b]/95 p-2 shadow-2xl backdrop-blur-md xl:right-0 xl:left-auto"
            >
              <p className="px-2.5 py-1.5 font-display text-xs font-bold text-[#eaf7fc]">
                Settings
              </p>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setSettingsOpen(false);
                  onOpenSettings?.();
                }}
                className="flex w-full cursor-pointer items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-semibold text-[#c6dce8] hover:bg-[#0d2b40] hover:text-white"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-[#7ef2d4]" aria-hidden="true" />
                <span>Credentials &amp; Integrations</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setSettingsOpen(false);
                  onOpenSettings?.();
                }}
                className="flex w-full cursor-pointer items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-semibold text-[#7ef2f7] hover:bg-[#0d2b40]"
              >
                <Settings className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Open Full Settings →</span>
              </button>
            </div>
          ) : null}
        </div>

        <div ref={notifRef} className="relative">
          <button
            type="button"
            onClick={() => setNotifOpen((p) => !p)}
            aria-expanded={notifOpen}
            aria-label={`Notifications${pendingTasksCount > 0 ? `, ${pendingTasksCount} pending` : ''}`}
            className="relative flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-[#17445b] bg-[#092337] text-[#eaf7fc] hover:border-[#27e8f2]/55"
          >
            <Bell className="h-4 w-4" aria-hidden="true" />
            {pendingTasksCount > 0 ? (
              <span className="absolute -top-1 -right-1 flex h-4.5 min-w-[18px] items-center justify-center rounded-full bg-[#c81e36] px-1 text-[10px] font-bold text-white tabular-nums">
                {pendingTasksCount}
              </span>
            ) : null}
          </button>

          {notifOpen ? (
            <div
              role="dialog"
              aria-label="Clinical Notifications"
              className="absolute right-0 z-50 mt-2 w-[320px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-[#1d546e] bg-[#061a2b]/95 shadow-2xl backdrop-blur-md"
            >
              <div className="flex items-center justify-between border-b border-[#17445b] px-4 py-3">
                <div>
                  <h2 className="font-display text-xs font-bold text-[#eaf7fc]">
                    Notifications
                  </h2>
                  <p className="text-[10.5px] text-[#96b3c4]">
                    {pendingTasksCount > 0
                      ? `${pendingTasksCount} pending item${pendingTasksCount === 1 ? '' : 's'}`
                      : 'No pending alerts'}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Close notifications"
                  onClick={() => setNotifOpen(false)}
                  className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-[#96b3c4] hover:bg-white/10 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>

              <div className="max-h-[300px] overflow-y-auto p-2.5">
                {alertItems.length === 0 ? (
                  <p className="py-6 text-center text-xs text-[#96b3c4]">
                    No pending reviews or open questions.
                  </p>
                ) : (
                  <ul className="space-y-1.5">
                    {alertItems.slice(0, 8).map((item) => (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => {
                            setNotifOpen(false);
                            if (onOpenPacket) onOpenPacket(item.id);
                            else onOpenTasks();
                          }}
                          className="w-full cursor-pointer rounded-xl border border-[#17445b]/80 bg-[#041421] px-3 py-2 text-left transition-colors hover:border-[#27e8f2]/60 hover:bg-[#082236]"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-[11px] font-bold text-[#eaf7fc]">
                              {item.mission_code}
                            </span>
                            <span className="rounded-full border border-[#ffb547]/45 bg-[#ffb547]/15 px-1.5 py-0.5 text-[9.5px] font-semibold text-[#ffd38f]">
                              {item.open_clarifications > 0
                                ? `${item.open_clarifications} open question${item.open_clarifications === 1 ? '' : 's'}`
                                : 'Review pending'}
                            </span>
                          </div>
                          <p className="mt-0.5 truncate text-[10.5px] text-[#96b3c4]">
                            {item.patient_display_name
                              ? item.patient_display_name.replace(/\s*\[DEMO\]/gi, '')
                              : 'Unlinked Patient'}
                          </p>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="border-t border-[#17445b] px-3 py-2">
                <button
                  type="button"
                  onClick={() => {
                    setNotifOpen(false);
                    onOpenTasks();
                  }}
                  className="w-full cursor-pointer rounded-lg bg-[#09273d] py-1.5 text-center text-[11px] font-semibold text-[#7ef2f7] hover:bg-[#0d3552]"
                >
                  Open Task Queue →
                </button>
              </div>
            </div>
          ) : null}
        </div>

        <div className="relative">
          <button
            type="button"
            onClick={() => setMenuOpen((p) => !p)}
            aria-label="Clinician profile menu"
            aria-expanded={menuOpen}
            className="flex cursor-pointer items-center gap-2.5 rounded-full border border-[#17445b] bg-[#092337] py-1 pr-2.5 pl-1 hover:border-[#27e8f2]/50"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-full border border-[#27e8f2]/50 bg-[#0d2b40] font-display text-[11px] font-bold text-[#eaf7fc]">
              {getInitials(cleanName)}
            </span>
            <span className="hidden text-left leading-tight sm:block">
              <span className="block max-w-[140px] truncate text-xs font-bold text-[#eaf7fc]">
                {cleanName}
              </span>
              <span className="block max-w-[140px] truncate text-[10px] text-[#96b3c4]">
                {specialty}
              </span>
            </span>
            <ChevronDown className="h-3.5 w-3.5 text-[#96b3c4]" aria-hidden="true" />
          </button>

          {menuOpen ? (
            <div className="absolute right-0 z-40 mt-2 w-52 rounded-xl border border-[#17445b] bg-[#061a2b] p-2 shadow-2xl">
              <p className="truncate px-2 py-1 text-xs font-bold text-[#eaf7fc]">{cleanName}</p>
              <p className="px-2 pb-2 font-mono text-[10px] text-[#96b3c4]">CLINICIAN</p>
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
