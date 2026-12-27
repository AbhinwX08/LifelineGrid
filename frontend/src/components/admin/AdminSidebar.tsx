import { LifelineLogo } from '../brand/LifelineLogo';
import { DashboardNavPillItem } from '../ui/dashboard-nav-pill';
import {
  Activity,
  Ambulance,
  BarChart3,
  Building2,
  Database,
  FileBarChart,
  FileText,
  Headset,
  Home,
  KeyRound,
  Menu,
  Plug,
  Server,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Stethoscope,
  Users,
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

const NAV_GROUPS: ReadonlyArray<{
  label: string;
  items: ReadonlyArray<{ id: AdminSectionId; label: string; icon: typeof Home }>;
}> = [
  {
    label: 'OVERVIEW',
    items: [{ id: 'overview', label: 'Command Centre', icon: Home }],
  },
  {
    label: 'ECOSYSTEM MANAGEMENT',
    items: [
      { id: 'users', label: 'User Management', icon: Users },
      { id: 'roles', label: 'Roles & Permissions', icon: KeyRound },
      { id: 'hospitals', label: 'Hospital Management', icon: Building2 },
      { id: 'ambulances', label: 'Ambulance Network', icon: Ambulance },
      { id: 'dispatchers', label: 'Dispatcher Mgmt', icon: Headset },
      { id: 'clinicians', label: 'Clinician Mgmt', icon: Stethoscope },
      { id: 'patient-services', label: 'Patient Services', icon: UserCheck },
    ],
  },
  {
    label: 'INFRASTRUCTURE',
    items: [
      { id: 'system-health', label: 'System Health', icon: Activity },
      { id: 'api-monitoring', label: 'API Monitoring', icon: Server },
      { id: 'integrations', label: 'Integrations', icon: Plug },
      { id: 'database', label: 'Database Monitoring', icon: Database },
    ],
  },
  {
    label: 'SECURITY & TRUST',
    items: [
      { id: 'trustnet', label: 'TRUSTNET Verification', icon: ShieldCheck },
      { id: 'security-events', label: 'Security Events', icon: ShieldAlert },
      { id: 'audit-logs', label: 'Audit Logs', icon: FileText },
      { id: 'access', label: 'Access Management', icon: KeyRound },
    ],
  },
  {
    label: 'ANALYTICS',
    items: [
      { id: 'analytics', label: 'Platform Analytics', icon: BarChart3 },
      { id: 'reports', label: 'Reports & Insights', icon: FileBarChart },
    ],
  },
  {
    label: 'CONFIGURATION',
    items: [{ id: 'settings', label: 'Settings & Prefs', icon: Settings }],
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
  const select = (id: AdminSectionId) => {
    onSelectSection(id);
    if (mobileOpen) onToggleMobile();
  };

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
        className={`lg-admin-sidebar flex-col justify-between lg:flex lg:w-[196px] lg:shrink-0 ${
          mobileOpen ? 'flex w-full' : 'hidden'
        }`}
      >
        <div className="p-2.5">
          <div className="mb-2.5 hidden items-center gap-2 px-1.5 pt-1 lg:flex">
            <AdminHexLogo />
            <div className="leading-tight">
              <p className="font-display text-sm font-extrabold tracking-[0.14em] text-[#eaf7fc]">LIFELINE</p>
              <p className="font-display text-[10px] font-bold tracking-[0.3em] text-[#27e8f2]">GRID</p>
            </div>
          </div>

          <nav className="space-y-2" aria-label="Admin workspace sections">
            {NAV_GROUPS.map((group) => (
              <div key={group.label}>
                <p className="px-2 pb-0.5 font-mono text-[8.5px] font-bold tracking-[0.1em] text-[#91a5b8]">
                  {group.label}
                </p>
                <div className="flex flex-col items-start gap-0.5">
                  {group.items.map(({ id, label, icon }) => (
                    <DashboardNavPillItem
                      key={id}
                      id={id}
                      label={label}
                      icon={icon}
                      isActive={activeSection === id}
                      onSelect={() => select(id)}
                      layoutId="lg-admin-active-pill"
                      activePillClassName="lg-admin-nav-active"
                      activeIconClassName="text-[#27e8f2]"
                      inactiveIconClassName="text-[#96b3c4]"
                      activeLabelClassName="text-[#eaf7fc]"
                      inactiveButtonClassName="text-[#a9c2d0] hover:bg-[#0d2b40]/60 hover:text-[#eaf7fc]"
                      compact
                      forceExpanded={mobileOpen}
                    />
                  ))}
                </div>
              </div>
            ))}
          </nav>
        </div>

        <div className="hidden border-t border-[#17445b]/60 p-3 lg:block">
          <div className="flex items-center gap-2.5 rounded-xl border border-[#00c99a]/35 bg-[#072622]/75 px-3 py-2">
            <ShieldCheck className="h-5 w-5 shrink-0 text-[#7ef2d4]" aria-hidden="true" />
            <div className="leading-tight">
              <p className="font-display text-[11px] font-bold text-[#eaf7fc]">Lifeline Grid</p>
              <p className="text-[10px] text-[#7ef2d4]">Powered by TRUSTNET</p>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}
