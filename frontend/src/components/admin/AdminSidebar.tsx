import { LifelineLogo } from '../brand/LifelineLogo';
import { DashboardNavPillItem } from '../ui/dashboard-nav-pill';
import { SidebarCollapseButton, useSidebarCollapsed } from '../ui/sidebar-collapse';
import {
  Activity,
  FileText,
  Home,
  KeyRound,
  Menu,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';

export type AdminSectionId =
  | 'overview'
  | 'users'
  | 'roles'
  | 'hospitals'
  | 'ambulances'
  | 'dispatchers'
  | 'clinicians'
  | 'patient-services'
  | 'system-health'
  | 'api-monitoring'
  | 'integrations'
  | 'database'
  | 'trustnet'
  | 'security-events'
  | 'audit-logs'
  | 'access'
  | 'analytics'
  | 'reports'
  | 'settings';

interface AdminSidebarProps {
  activeSection: AdminSectionId;
  onSelectSection: (section: AdminSectionId) => void;
  mobileOpen: boolean;
  onToggleMobile: () => void;
}

/**
 * Sidebar destinations retained directly in the left rail.
 * The six moved destinations (Active Alerts, Management, Ambulance Network,
 * TrustNet Verification, Security Events, and Analytics) remain mounted and
 * reachable via the Front Dashboard Connections Hub.
 */
const NAV_GROUPS_AFTER: ReadonlyArray<{
  label: string;
  items: ReadonlyArray<{ id: AdminSectionId; label: string; icon: typeof Home }>;
}> = [
  {
    label: 'ECOSYSTEM',
    items: [
      { id: 'roles', label: 'Roles & Permissions', icon: KeyRound },
      { id: 'patient-services', label: 'Patient Services', icon: UserCheck },
    ],
  },
  {
    label: 'INFRASTRUCTURE',
    items: [
      { id: 'system-health', label: 'System Monitoring', icon: Activity },
    ],
  },
  {
    label: 'SECURITY & TRUST',
    items: [
      { id: 'audit-logs', label: 'Audit Logs', icon: FileText },
    ],
  },
];

function AdminHexLogo() {
  return <LifelineLogo size={36} />;
}

export function AdminSidebar({
  activeSection,
  onSelectSection,
  mobileOpen,
  onToggleMobile,
}: AdminSidebarProps) {
  const [collapsed, toggleCollapsed] = useSidebarCollapsed('lg_sidebar_collapsed_admin');

  const select = (id: AdminSectionId) => {
    onSelectSection(id);
    if (mobileOpen) onToggleMobile();
  };

  const railCollapsed = collapsed && !mobileOpen;

  return (
    <>
      <div className="lg-admin-sidebar flex items-center justify-between px-4 py-3 lg:hidden">
        <div className="flex items-center gap-2.5">
          <AdminHexLogo />
          <div className="leading-tight">
            <p className="font-display text-sm font-extrabold tracking-[0.14em] text-[#eaf7fc]">LIFELINE</p>
            <p className="font-display text-[10px] font-bold tracking-[0.3em] text-[#27e8f2]">GRID</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onToggleMobile}
          aria-label="Toggle admin navigation"
          aria-expanded={mobileOpen}
          className="cursor-pointer rounded-lg border border-[#17445b] bg-[#092337] p-2 text-[#eaf7fc]"
        >
          {mobileOpen ? <X className="h-5 w-5" aria-hidden="true" /> : <Menu className="h-5 w-5" aria-hidden="true" />}
        </button>
      </div>

      <aside
        aria-label="Admin Command Centre navigation"
        className={`lg-admin-sidebar relative z-40 flex-col justify-between transition-[width] duration-200 motion-reduce:transition-none lg:flex lg:shrink-0 ${
          collapsed ? 'lg:w-[76px]' : 'lg:w-[218px]'
        } ${mobileOpen ? 'flex w-full' : 'hidden'}`}
      >
        <div className="p-2.5">
          <div className={`mb-2.5 hidden items-center pt-1 lg:flex ${collapsed ? 'flex-col gap-2' : 'justify-between gap-2 px-1.5'}`}>
            <div className={`flex items-center gap-2 ${collapsed ? 'flex-col gap-0' : ''}`}>
              <AdminHexLogo />
              {!collapsed && (
                <div className="leading-tight">
                  <p className="font-display text-sm font-extrabold tracking-[0.14em] text-[#eaf7fc]">LIFELINE</p>
                  <p className="font-display text-[10px] font-bold tracking-[0.3em] text-[#27e8f2]">GRID</p>
                </div>
              )}
            </div>
            <SidebarCollapseButton collapsed={collapsed} onToggle={toggleCollapsed} />
          </div>

          <nav className="space-y-2.5" aria-label="Admin workspace sections">
            {/* OVERVIEW */}
            <div>
              {!railCollapsed && (
                <p className="px-2 pb-0.5 font-mono text-[8.5px] font-bold tracking-[0.1em] text-[#91a5b8]">
                  OVERVIEW
                </p>
              )}
              <div className={`flex flex-col gap-1 ${railCollapsed ? 'lg:items-center' : 'items-start'}`}>
                <DashboardNavPillItem
                  id="overview"
                  label="Command Centre"
                  icon={Home}
                  isActive={activeSection === 'overview'}
                  onSelect={() => select('overview')}
                  layoutId="lg-admin-active-pill"
                  activePillClassName="lg-admin-nav-active"
                  activeIconClassName="text-[#27e8f2]"
                  inactiveIconClassName="text-[#96b3c4]"
                  activeLabelClassName="text-[#eaf7fc]"
                  inactiveButtonClassName="text-[#a9c2d0] hover:bg-[#0d2b40]/60 hover:text-[#eaf7fc]"
                  compact
                  forceExpanded={mobileOpen}
                  forceCollapsed={railCollapsed}
                />
              </div>
            </div>

            {/* REMAINING EXISTING GROUPS (unchanged order, labels, icons & routes) */}
            {NAV_GROUPS_AFTER.map((group) => (
              <div key={group.label}>
                {!railCollapsed && (
                  <p className="px-2 pb-0.5 font-mono text-[8.5px] font-bold tracking-[0.1em] text-[#91a5b8]">
                    {group.label}
                  </p>
                )}
                <div className={`flex flex-col gap-1 ${railCollapsed ? 'lg:items-center' : 'items-start'}`}>
                  {group.items.map(({ id, label, icon }) => (
                    <DashboardNavPillItem
                      key={id}
                      id={id}
                      label={label}
                      icon={icon}
                      isActive={
                        activeSection === id ||
                        (id === 'system-health' &&
                          (activeSection === 'api-monitoring' ||
                            activeSection === 'integrations' ||
                            activeSection === 'database'))
                      }
                      onSelect={() => select(id)}
                      layoutId="lg-admin-active-pill"
                      activePillClassName="lg-admin-nav-active"
                      activeIconClassName="text-[#27e8f2]"
                      inactiveIconClassName="text-[#96b3c4]"
                      activeLabelClassName="text-[#eaf7fc]"
                      inactiveButtonClassName="text-[#a9c2d0] hover:bg-[#0d2b40]/60 hover:text-[#eaf7fc]"
                      compact
                      forceExpanded={mobileOpen}
                      forceCollapsed={railCollapsed}
                    />
                  ))}
                </div>
              </div>
            ))}
          </nav>
        </div>

        <div className={`hidden border-t border-[#17445b]/60 lg:block ${collapsed ? 'p-2.5' : 'p-3'}`}>
          <div className={`flex items-center rounded-xl border border-[#00c99a]/35 bg-[#072622]/75 ${collapsed ? 'justify-center p-2' : 'gap-2.5 px-3 py-2'}`} title="Lifeline Grid — Powered by TRUSTNET">
            <ShieldCheck className="h-5 w-5 shrink-0 text-[#7ef2d4]" aria-hidden="true" />
            {!collapsed && (
              <div className="leading-tight">
                <p className="font-display text-[11px] font-bold text-[#eaf7fc]">Lifeline Grid</p>
                <p className="text-[10px] text-[#7ef2d4]">Powered by TRUSTNET</p>
              </div>
            )}
          </div>
        </div>
      </aside>
    </>
  );
}
