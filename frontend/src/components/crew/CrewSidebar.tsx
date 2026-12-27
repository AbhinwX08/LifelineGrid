import { LifelineLogo } from '../brand/LifelineLogo';
import { DashboardNavPillItem } from '../ui/dashboard-nav-pill';
import { SidebarCollapseButton, useSidebarCollapsed } from '../ui/sidebar-collapse';
import {
  BriefcaseMedical,
  ClipboardList,
  Home,
  Menu,
  MessageSquare,
  Navigation,
  Settings,
  Stethoscope,
  UserRound,
  X,
} from 'lucide-react';

export type CrewSectionId =
  | 'home'
  | 'mission'
  | 'navigation'
  | 'patient'
  | 'clinical-coordination'
  | 'communication'
  | 'health-kit'
  | 'settings';

interface CrewSidebarProps {
  activeSection: CrewSectionId;
  onSelectSection: (section: CrewSectionId) => void;
  unreadNotifications: number;
  mobileOpen: boolean;
  onToggleMobile: () => void;
}

const NAV_ITEMS: ReadonlyArray<{
  id: CrewSectionId;
  label: string;
  icon: typeof Home;
}> = [
  { id: 'home', label: 'Field Home', icon: Home },
  { id: 'mission', label: 'Active Mission', icon: ClipboardList },
  { id: 'navigation', label: 'Navigation', icon: Navigation },
  { id: 'patient', label: 'Patient Info', icon: UserRound },
  { id: 'clinical-coordination', label: 'Clinical Coordination', icon: Stethoscope },
  { id: 'communication', label: 'Communication', icon: MessageSquare },
  { id: 'health-kit', label: 'Health Kit', icon: BriefcaseMedical },
  { id: 'settings', label: 'Settings', icon: Settings },
];

function CrewPlusLogo() {
  return <LifelineLogo size={38} />;
}

export function CrewSidebar({
  activeSection,
  onSelectSection,
  unreadNotifications,
  mobileOpen,
  onToggleMobile,
}: CrewSidebarProps) {
  const [collapsed, toggleCollapsed] = useSidebarCollapsed('lg_sidebar_collapsed_crew');
  const select = (id: CrewSectionId) => {
    onSelectSection(id);
    if (mobileOpen) onToggleMobile();
  };

  return (
    <>
      <div className="lg-crew-sidebar flex items-center justify-between px-4 py-3 lg:hidden">
        <div className="flex items-center gap-2.5">
          <CrewPlusLogo />
          <div className="leading-tight">
            <p className="font-display text-sm font-extrabold tracking-[0.12em] text-[#eaf7fc]">
              LIFELINE GRID
            </p>
            <p className="font-mono text-[10px] font-semibold text-[#27e8f2]">
              Ambulance Crew
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onToggleMobile}
          aria-label="Toggle ambulance crew navigation"
          aria-expanded={mobileOpen}
          className="cursor-pointer rounded-lg border border-[#17445b] bg-[#092337] p-2 text-[#eaf7fc]"
        >
          {mobileOpen ? <X className="h-5 w-5" aria-hidden="true" /> : <Menu className="h-5 w-5" aria-hidden="true" />}
        </button>
      </div>

      <aside
        aria-label="Ambulance Crew navigation"
        className={`lg-crew-sidebar flex-col justify-between transition-[width] duration-200 motion-reduce:transition-none lg:flex lg:shrink-0 ${
          collapsed ? 'lg:w-[76px]' : 'lg:w-[196px]'
        } ${mobileOpen ? 'flex w-full' : 'hidden'}`}
      >
        <div className="p-3">
          <div className={`mb-4 hidden items-center pt-1 lg:flex ${collapsed ? 'flex-col gap-2' : 'justify-between gap-2'}`}>
            <div className={`flex items-center gap-2 ${collapsed ? 'flex-col gap-0' : ''}`}>
              <CrewPlusLogo />
              {!collapsed && (
                <div className="leading-tight">
                  <p className="font-display text-sm font-extrabold tracking-[0.12em] text-[#eaf7fc]">
                    LIFELINE
                  </p>
                  <p className="font-mono text-[10px] font-semibold text-[#27e8f2]">
                    Ambulance
                  </p>
                </div>
              )}
            </div>
            <SidebarCollapseButton collapsed={collapsed} onToggle={toggleCollapsed} />
          </div>

          <nav className={`flex flex-col gap-1.5 ${collapsed ? 'lg:items-center' : 'items-start'}`} aria-label="Crew workspace sections">
            {NAV_ITEMS.map(({ id, label, icon }) => (
              <DashboardNavPillItem
                key={id}
                id={id}
                label={label}
                icon={icon}
                isActive={activeSection === id}
                onSelect={() => select(id)}
                layoutId="lg-crew-active-pill"
                badge={id === 'communication' && unreadNotifications > 0 ? unreadNotifications : null}
                activePillClassName="lg-crew-nav-active"
                activeIconClassName="text-[#27e8f2]"
                inactiveIconClassName="text-[#96b3c4]"
                activeLabelClassName="text-[#eaf7fc]"
                inactiveButtonClassName="text-[#a9c2d0] hover:bg-[#0d2b40]/60 hover:text-[#eaf7fc]"
                forceExpanded={mobileOpen}
                forceCollapsed={collapsed && !mobileOpen}
              />
            ))}
          </nav>
        </div>

        {!collapsed && (
          <div className="hidden border-t border-[#17445b]/60 p-4 text-center lg:block">
            <svg viewBox="0 0 140 32" className="mx-auto h-8 w-28" aria-hidden="true">
              <path
                d="M0 16h34l8-11 9 22 9-18 7 7h73"
                fill="none"
                stroke="#27e8f2"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <p className="mt-1 font-display text-xs font-bold leading-snug text-[#eaf7fc]">
              Every Second
              <span className="block text-[#27e8f2]">Matters</span>
            </p>
          </div>
        )}
      </aside>
    </>
  );
}
