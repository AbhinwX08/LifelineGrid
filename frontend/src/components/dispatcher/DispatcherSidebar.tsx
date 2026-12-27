import { LifelineLogo } from '../brand/LifelineLogo';
import { DashboardNavPillItem } from '../ui/dashboard-nav-pill';
import { SidebarCollapseButton, useSidebarCollapsed } from '../ui/sidebar-collapse';
import {
  BarChart3,
  Building2,
  FileBarChart2,
  Menu,
  Radio,
  Settings,
  Siren,
  Truck,
  X,
} from 'lucide-react';

export type DispatcherSectionId =
  | 'command'
  | 'incidents'
  | 'fleet'
  | 'hospitals'
  | 'analytics'
  | 'reports'
  | 'settings';

interface DispatcherSidebarProps {
  activeSection: DispatcherSectionId;
  onSelectSection: (section: DispatcherSectionId) => void;
  mobileOpen: boolean;
  onToggleMobile: () => void;
}

const NAV_ITEMS: ReadonlyArray<{
  id: DispatcherSectionId;
  label: string;
  icon: typeof Radio;
}> = [
  { id: 'command', label: 'Command Center', icon: Radio },
  { id: 'incidents', label: 'Incidents', icon: Siren },
  { id: 'fleet', label: 'Fleet', icon: Truck },
  { id: 'hospitals', label: 'Hospitals', icon: Building2 },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'reports', label: 'Reports', icon: FileBarChart2 },
  { id: 'settings', label: 'Settings', icon: Settings },
];

function DispatchHexLogo() {
  return <LifelineLogo size={40} />;
}

export function DispatcherSidebar({
  activeSection,
  onSelectSection,
  mobileOpen,
  onToggleMobile,
}: DispatcherSidebarProps) {
  const [collapsed, toggleCollapsed] = useSidebarCollapsed('lg_sidebar_collapsed_dispatcher');
  const select = (id: DispatcherSectionId) => {
    onSelectSection(id);
    if (mobileOpen) onToggleMobile();
  };

  return (
    <>
      {/* Mobile Header Toggle */}
      <div className="lg-dispatch-sidebar flex items-center justify-between px-4 py-3 lg:hidden">
        <div className="flex items-center gap-2.5">
          <DispatchHexLogo />
          <div className="leading-tight">
            <p className="font-display text-sm font-extrabold tracking-[0.14em] text-[#eaf7fc]">
              LIFELINE
            </p>
            <p className="font-display text-[10px] font-bold tracking-[0.3em] text-[#27e8f2]">
              GRID
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onToggleMobile}
          aria-label="Toggle dispatcher navigation"
          aria-expanded={mobileOpen}
          className="cursor-pointer rounded-lg border border-[#17445b] bg-[#092337] p-2 text-[#eaf7fc]"
        >
          {mobileOpen ? <X className="h-5 w-5" aria-hidden="true" /> : <Menu className="h-5 w-5" aria-hidden="true" />}
        </button>
      </div>

      {/* Fixed Rail on Desktop, Drawer on Mobile */}
      <aside
        aria-label="Emergency Operations Center navigation"
        className={`lg-dispatch-sidebar flex-col justify-between transition-[width] duration-200 motion-reduce:transition-none lg:flex lg:shrink-0 ${
          collapsed ? 'lg:w-[76px]' : 'lg:w-[188px]'
        } ${mobileOpen ? 'flex w-full' : 'hidden'}`}
      >
        <div className="p-3">
          <div className={`mb-4 hidden items-center pt-1 lg:flex ${collapsed ? 'flex-col gap-2' : 'justify-between gap-2'}`}>
            <div className={`flex items-center gap-2 ${collapsed ? 'flex-col gap-0' : ''}`}>
              <DispatchHexLogo />
              {!collapsed && (
                <div className="leading-tight">
                  <p className="font-display text-sm font-extrabold tracking-[0.14em] text-[#eaf7fc]">
                    LIFELINE
                  </p>
                  <p className="-mt-0.5 font-display text-[10px] font-bold tracking-[0.3em] text-[#27e8f2]">
                    GRID
                  </p>
                </div>
              )}
            </div>
            <SidebarCollapseButton collapsed={collapsed} onToggle={toggleCollapsed} />
          </div>

          <nav className={`flex flex-col gap-1.5 ${collapsed ? 'lg:items-center' : 'items-start'}`} aria-label="Dispatcher sections">
            {NAV_ITEMS.map(({ id, label, icon }) => (
              <DashboardNavPillItem
                key={id}
                id={id}
                label={label}
                icon={icon}
                isActive={activeSection === id}
                onSelect={() => select(id)}
                layoutId="lg-dispatch-active-pill"
                activePillClassName="lg-dispatch-nav-active"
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

        {/* Bottom Tagline Matching Reference */}
        {!collapsed && (
          <div className="hidden border-t border-[#17445b]/60 px-4 py-6 text-center lg:block">
            <p className="font-display text-sm leading-snug font-bold text-[#eaf7fc]">
              Saving Lives.
              <span className="block text-[#27e8f2]">Together.</span>
            </p>
            <p className="mt-2 font-mono text-[9px] tracking-wider text-[#96b3c4] uppercase">
              Synthetic Demo Mode
            </p>
          </div>
        )}
      </aside>
    </>
  );
}
