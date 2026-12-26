import { useEffect, useState } from 'react';
import { Bell, ChevronDown, LogOut, RefreshCw, Stethoscope } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { ClinicianDepartment } from '../../services/clinician.service';

interface ClinicianTopBarProps {
  connectionStatus: 'online' | 'degraded' | 'offline';
  departments: ClinicianDepartment[];
  selectedDepartmentId: string;
  onSelectDepartment: (deptId: string) => void;
  clinicianName: string;
  specialty: string;
  pendingTasksCount: number;
  hasMultipleWorkspaces: boolean;
  onOpenTasks: () => void;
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
  hasMultipleWorkspaces,
  onOpenTasks,
  onRefresh,
  onSignOut,
}: ClinicianTopBarProps) {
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

  const connClasses =
    connectionStatus === 'online'
      ? 'border-[#00c99a]/45 bg-[#00c99a]/15 text-[#7ef2d4]'
      : connectionStatus === 'degraded'
        ? 'border-[#ffb547]/45 bg-[#ffb547]/15 text-[#ffd38f]'
        : 'border-[#ff4d61]/45 bg-[#ff4d61]/15 text-[#ff9aa6]';

  const cleanName = clinicianName.replace(/\s*\[DEMO\]/gi, '');

  return (
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#17445b]/80 bg-[#051828]/90 px-4 py-3 backdrop-blur-md lg:px-5">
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

      {/* Center: UTC clock + Department selector */}
      <div className="hidden items-center gap-4 xl:flex">
        <div className="text-center">
          <p className="font-mono text-base leading-none font-bold text-[#eaf7fc] tabular-nums">
            {utcTime} <span className="text-[11px] text-[#27e8f2]">UTC</span>
          </p>
          <p className="mt-1 text-[10px] text-[#96b3c4]">{utcDate}</p>
        </div>

        <label className="flex items-center gap-2 rounded-xl border border-[#17445b] bg-[#092337] px-3 py-1.5 text-xs text-[#eaf7fc]">
          <Stethoscope className="h-3.5 w-3.5 shrink-0 text-[#27e8f2]" aria-hidden="true" />
          <span className="sr-only">Clinical department</span>
          <select
            value={selectedDepartmentId}
            onChange={(e) => onSelectDepartment(e.target.value)}
            className="cursor-pointer bg-transparent pr-2 text-xs font-semibold text-[#eaf7fc] outline-none"
          >
            <option value="all" className="bg-[#061a2b] text-[#eaf7fc]">
              {specialty || 'All Departments'}
            </option>
            {departments.map((d) => (
              <option key={d.department_id} value={d.department_id} className="bg-[#061a2b] text-[#eaf7fc]">
                {d.display_name}
              </option>
            ))}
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

        <button
          type="button"
          onClick={onOpenTasks}
          aria-label={`Clinical tasks${pendingTasksCount > 0 ? `, ${pendingTasksCount} pending` : ''}`}
          className="relative flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-[#17445b] bg-[#092337] text-[#eaf7fc] hover:border-[#27e8f2]/55"
        >
          <Bell className="h-4 w-4" aria-hidden="true" />
          {pendingTasksCount > 0 ? (
            <span className="absolute -top-1 -right-1 flex h-4.5 min-w-[18px] items-center justify-center rounded-full bg-[#c81e36] px-1 text-[10px] font-bold text-white tabular-nums">
              {pendingTasksCount}
            </span>
          ) : null}
        </button>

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
