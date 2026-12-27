import { LifelineLogo } from '../brand/LifelineLogo';
import { DashboardNavPillItem } from '../ui/dashboard-nav-pill';
import { SidebarCollapseButton, useSidebarCollapsed } from '../ui/sidebar-collapse';
import {
  Bell,
  FileText,
  Home,
  LogOut,
  MapPin,
  Menu,
  Settings,
  Siren,
  Users,
  X,
} from 'lucide-react';

export type PatientSectionId =
  | 'overview'
  | 'emergency'
  | 'records'
  | 'hospitals'
  | 'contacts'
  | 'notifications'
  | 'settings';

interface PatientSidebarProps {
  activeSection: PatientSectionId;
  onSelectSection: (section: PatientSectionId) => void;
  unreadCount: number;
  patientName: string;
  patientRefCode: string | null;
  mobileOpen: boolean;
  onToggleMobile: () => void;
  onLogout: () => void;
}

const NAV_ITEMS: ReadonlyArray<{
  id: PatientSectionId;
  label: string;
  icon: typeof Home;
}> = [
  { id: 'overview', label: 'Overview', icon: Home },
  { id: 'emergency', label: 'Emergency Assistance', icon: Siren },
  { id: 'records', label: 'My Health Records', icon: FileText },
  { id: 'hospitals', label: 'Nearby Hospitals', icon: MapPin },
  { id: 'contacts', label: 'Emergency Contacts', icon: Users },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'settings', label: 'Settings', icon: Settings },
];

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

function LifelineHexLogo() {
  return <LifelineLogo size={42} />;
}

export function PatientSidebar({
  activeSection,
  onSelectSection,
  unreadCount,
  patientName,
  patientRefCode,
  mobileOpen,
  onToggleMobile,
  onLogout,
}: PatientSidebarProps) {
  const [collapsed, toggleCollapsed] = useSidebarCollapsed('lg_sidebar_collapsed_patient');
  const initials = getInitials(patientName);
  const cleanName = patientName.replace(/\s*\[DEMO\]/i, '');

  const handleSelect = (id: PatientSectionId) => {
    onSelectSection(id);
    if (mobileOpen) onToggleMobile();
  };

  return (
    <>
      {/* Mobile top bar toggle (hidden on lg+) */}
      <div className="lg-patient-sidebar flex items-center justify-between px-4 py-3 text-white lg:hidden">
        <div className="flex items-center gap-2.5">
          <LifelineHexLogo />
          <div className="leading-tight">
            <p className="font-display text-sm font-extrabold tracking-wide text-white">LIFELINE</p>
            <p className="font-display text-[11px] font-semibold tracking-[0.22em] text-[#7EF0E5]">
              GRID
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onToggleMobile}
          aria-label="Toggle patient menu"
          aria-expanded={mobileOpen}
          className="cursor-pointer rounded-xl border border-white/25 bg-white/10 p-2 text-white hover:bg-white/20"
        >
          {mobileOpen ? <X className="h-5 w-5" aria-hidden="true" /> : <Menu className="h-5 w-5" aria-hidden="true" />}
        </button>
      </div>

      {/* Sidebar rail (always visible lg+, collapsible drawer on mobile) */}
      <aside
        aria-label="Patient Dashboard navigation"
        className={`lg-patient-sidebar flex-col justify-between text-white transition-[width] duration-200 motion-reduce:transition-none lg:flex lg:shrink-0 ${
          collapsed ? 'lg:w-[76px]' : 'lg:w-[196px]'
        } ${mobileOpen ? 'flex w-full' : 'hidden'}`}
      >
        <div className="flex flex-col p-3">
          {/* Desktop Brand Header */}
          <div className={`mb-4 hidden items-center pt-1 lg:flex ${collapsed ? 'flex-col gap-2' : 'justify-between gap-2'}`}>
            <div className={`flex items-center gap-2 ${collapsed ? 'flex-col gap-0' : ''}`}>
              <LifelineHexLogo />
              {!collapsed && (
                <div className="leading-tight">
                  <p className="font-display text-sm font-extrabold tracking-[0.14em] text-white">
                    LIFELINE
                  </p>
                  <p className="-mt-0.5 font-display text-[10px] font-bold tracking-[0.3em] text-[#7EF0E5]">
                    GRID
                  </p>
                </div>
              )}
            </div>
            <SidebarCollapseButton
              collapsed={collapsed}
              onToggle={toggleCollapsed}
              className="border-white/25 bg-white/10 text-[#d3ebea] hover:border-[#7EF0E5]/60 hover:bg-white/20 hover:text-white"
            />
          </div>

          <nav className={`flex flex-col gap-1.5 ${collapsed ? 'lg:items-center' : 'items-start'}`} aria-label="Patient sections">
            {NAV_ITEMS.map(({ id, label, icon }) => (
              <DashboardNavPillItem
                key={id}
                id={id}
                label={label}
                icon={icon}
                isActive={activeSection === id}
                onSelect={() => handleSelect(id)}
                layoutId="lg-patient-active-pill"
                badge={id === 'notifications' && unreadCount > 0 ? unreadCount : null}
                activePillClassName="lg-patient-nav-active"
                activeIconClassName="text-white"
                inactiveIconClassName={id === 'emergency' ? 'text-[#ff8392]' : 'text-[#89d6d0]'}
                activeLabelClassName="text-white"
                inactiveButtonClassName="text-[#d3ebea] hover:bg-white/10 hover:text-white"
                forceExpanded={mobileOpen}
                forceCollapsed={collapsed && !mobileOpen}
              />
            ))}
          </nav>
        </div>

        {/* Bottom Patient Identity & Logout */}
        <div className="border-t border-white/12 p-3">
          <div className={`flex items-center rounded-2xl bg-white/8 ${collapsed ? 'justify-center p-1.5' : 'gap-2.5 p-2.5'}`} title={cleanName}>
            <span
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#7EF0E5]/55 bg-[#0a4a57] font-display text-xs font-bold text-white"
              aria-hidden="true"
            >
              {initials}
            </span>
            {!collapsed && (
              <div className="min-w-0">
                <p className="truncate text-xs font-bold text-white">{cleanName}</p>
                <p className="truncate font-mono text-[10px] text-[#9ad5d2]">
                  {patientRefCode ? `ID: ${patientRefCode}` : 'Patient Account'}
                </p>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onLogout}
            aria-label="Logout"
            title="Logout"
            className={`mt-3 flex w-full cursor-pointer items-center justify-center rounded-full border border-white/25 bg-white/5 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/15 ${collapsed ? 'px-0' : 'gap-2 px-4'}`}
          >
            <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {!collapsed && <span>Logout</span>}
          </button>
        </div>
      </aside>
    </>
  );
}
