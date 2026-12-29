import { LifelineLogo } from '../brand/LifelineLogo';
import { DashboardNavPillItem } from '../ui/dashboard-nav-pill';
import { SidebarCollapseButton, useSidebarCollapsed } from '../ui/sidebar-collapse';
import {
  Activity,
  BarChart3,
  BedDouble,
  Box,
  Home,
  Menu,
  Siren,
  UserCheck,
  X,
} from 'lucide-react';

export type HospitalSectionId =
  | 'overview'
  | 'incoming'
  | 'admissions'
  | 'management'
  | 'beds'
  | 'icu'
  | 'or'
  | 'departments'
  | 'resources'
  | 'reports'
  | 'settings';

interface HospitalSidebarProps {
  activeSection: HospitalSectionId;
  onSelectSection: (section: HospitalSectionId) => void;
  mobileOpen: boolean;
  onToggleMobile: () => void;
}

/**
 * Duplicate `Departments` entry removed (accessed via top bar `Depts` button).
 * `Bed Management`, `ICU Management`, and `Operating Rooms` consolidated into `Management`.
 */
const NAV_ITEMS: ReadonlyArray<{
  id: HospitalSectionId;
  label: string;
  icon: typeof Home;
}> = [
  { id: 'overview', label: 'Overview', icon: Home },
  { id: 'incoming', label: 'ED & Incoming', icon: Siren },
  { id: 'admissions', label: 'Patient Admissions', icon: UserCheck },
  { id: 'management', label: 'Management', icon: BedDouble },
  { id: 'resources', label: 'Resources', icon: Box },
  { id: 'reports', label: 'Reports & Analytics', icon: BarChart3 },
];

function isNavItemActive(itemId: HospitalSectionId, activeSection: HospitalSectionId): boolean {
  if (itemId === 'management') {
    return (
      activeSection === 'management' ||
      activeSection === 'beds' ||
      activeSection === 'icu' ||
      activeSection === 'or'
    );
  }
  return activeSection === itemId;
}

function HospitalHexLogo() {
  return <LifelineLogo size={38} />;
}

export function HospitalSidebar({
  activeSection,
  onSelectSection,
  mobileOpen,
  onToggleMobile,
}: HospitalSidebarProps) {
  const [collapsed, toggleCollapsed] = useSidebarCollapsed('lg_sidebar_collapsed_hospital');
  const select = (id: HospitalSectionId) => {
    onSelectSection(id);
    if (mobileOpen) onToggleMobile();
  };

  return (
    <>
      <div className="lg-hosp-sidebar flex items-center justify-between px-4 py-3 lg:hidden">
        <div className="flex items-center gap-2.5">
          <HospitalHexLogo />
          <div className="leading-tight">
            <p className="font-display text-sm font-extrabold tracking-[0.14em] text-[#eaf7fc]">LIFELINE</p>
            <p className="font-display text-[10px] font-bold tracking-[0.3em] text-[#27e8f2]">GRID</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onToggleMobile}
          aria-label="Toggle hospital navigation"
          aria-expanded={mobileOpen}
          className="cursor-pointer rounded-lg border border-[#17445b] bg-[#092337] p-2 text-[#eaf7fc]"
        >
          {mobileOpen ? <X className="h-5 w-5" aria-hidden="true" /> : <Menu className="h-5 w-5" aria-hidden="true" />}
        </button>
      </div>

      <aside
        aria-label="Hospital Operations navigation"
        className={`lg-hosp-sidebar flex-col justify-between transition-[width] duration-200 motion-reduce:transition-none lg:flex lg:shrink-0 ${
          collapsed ? 'lg:w-[76px]' : 'lg:w-[204px]'
        } ${mobileOpen ? 'flex w-full' : 'hidden'}`}
      >
        <div className="p-2.5">
          <div className={`mb-3.5 hidden items-center pt-1 lg:flex ${collapsed ? 'flex-col gap-2' : 'justify-between gap-2 px-1'}`}>
            <div className={`flex items-center gap-2 ${collapsed ? 'flex-col gap-0' : ''}`}>
              <HospitalHexLogo />
              {!collapsed && (
                <div className="leading-tight">
                  <p className="font-display text-sm font-extrabold tracking-[0.14em] text-[#eaf7fc]">LIFELINE</p>
                  <p className="-mt-0.5 font-display text-[10px] font-bold tracking-[0.3em] text-[#27e8f2]">GRID</p>
                </div>
              )}
            </div>
            <SidebarCollapseButton collapsed={collapsed} onToggle={toggleCollapsed} />
          </div>

          <nav className={`flex flex-col gap-1.5 ${collapsed ? 'lg:items-center' : 'items-start'}`} aria-label="Hospital sections">
            {NAV_ITEMS.map(({ id, label, icon }) => (
              <DashboardNavPillItem
                key={id}
                id={id}
                label={label}
                icon={icon}
                isActive={isNavItemActive(id, activeSection)}
                onSelect={() => select(id)}
                layoutId="lg-hosp-active-pill"
                activePillClassName="lg-hosp-nav-active"
                activeIconClassName="text-[#27e8f2]"
                inactiveIconClassName={id === 'incoming' ? 'text-[#ff7888]' : 'text-[#96b3c4]'}
                activeLabelClassName="text-[#eaf7fc]"
                inactiveButtonClassName="text-[#a9c2d0] hover:bg-[#0d2b40]/60 hover:text-[#eaf7fc]"
                compact
                forceExpanded={mobileOpen}
                forceCollapsed={collapsed && !mobileOpen}
              />
            ))}
          </nav>
        </div>

        <div className={`hidden border-t border-[#17445b]/60 lg:block ${collapsed ? 'p-2.5' : 'p-4'}`}>
          <div className={`rounded-xl border border-[#17445b] bg-[#061c2a]/90 text-center ${collapsed ? 'p-2' : 'p-3'}`} title="Better Care. Together.">
            <Activity className="mx-auto h-5 w-5 text-[#27e8f2]" aria-hidden="true" />
            {!collapsed && (
              <p className="mt-1.5 font-display text-xs font-bold text-[#eaf7fc]">
                Better Care.
                <span className="block text-[#27e8f2]">Together.</span>
              </p>
            )}
          </div>
        </div>
      </aside>
    </>
  );
}
