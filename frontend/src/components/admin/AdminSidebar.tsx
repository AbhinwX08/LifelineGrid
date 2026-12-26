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
  return (
    <svg width="36" height="36" viewBox="0 0 42 42" fill="none" aria-hidden="true">
      <polygon points="21,3 36,12 36,30 21,39 6,30 6,12" stroke="#27E8F2" strokeWidth="1.8" fill="rgba(0,213,232,0.12)" />
      <polygon points="21,10 30,15.5 30,26.5 21,32 12,26.5 12,15.5" stroke="#00BFA6" strokeWidth="1.3" fill="rgba(0,191,166,0.14)" />
      <path d="M14 21h3.2l1.8-4.2 3 8.4 1.8-4.2H28" stroke="#EAF7FC" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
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
        className={`lg-admin-sidebar flex-col justify-between lg:flex lg:w-[232px] lg:shrink-0 ${
          mobileOpen ? 'flex w-full' : 'hidden'
        }`}
      >
        <div className="p-3">
          <div className="mb-3 hidden items-center gap-2.5 px-2 pt-1 lg:flex">
            <AdminHexLogo />
            <div className="leading-tight">
              <p className="font-display text-sm font-extrabold tracking-[0.14em] text-[#eaf7fc]">LIFELINE</p>
              <p className="font-display text-[10px] font-bold tracking-[0.3em] text-[#27e8f2]">GRID</p>
            </div>
          </div>

          <nav className="space-y-3" aria-label="Admin workspace sections">
            {NAV_GROUPS.map((group) => (
              <div key={group.label}>
                <p className="px-2.5 pb-1 font-mono text-[9px] font-bold tracking-[0.12em] text-[#96b3c4]">
                  {group.label}
                </p>
                <div className="space-y-0.5">
                  {group.items.map(({ id, label, icon: Icon }) => {
                    const active = activeSection === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => select(id)}
                        aria-current={active ? 'page' : undefined}
                        className={`flex w-full cursor-pointer items-center gap-2.5 rounded-xl border border-transparent px-2.5 py-1.5 text-left text-[12px] font-semibold transition-all ${
                          active
                            ? 'lg-admin-nav-active'
                            : 'text-[#a9c2d0] hover:bg-[#0d2b40]/60 hover:text-[#eaf7fc]'
                        }`}
                      >
                        <Icon
                          className={`h-3.5 w-3.5 shrink-0 ${active ? 'text-[#27e8f2]' : 'text-[#96b3c4]'}`}
                          aria-hidden="true"
                        />
                        <span className="truncate">{label}</span>
                      </button>
                    );
                  })}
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
