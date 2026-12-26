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
  return (
    <svg width="40" height="40" viewBox="0 0 42 42" fill="none" aria-hidden="true">
      <polygon
        points="21,3 36,12 36,30 21,39 6,30 6,12"
        stroke="#27E8F2"
        strokeWidth="1.8"
        fill="rgba(0,213,232,0.12)"
      />
      <polygon
        points="21,10 30,15.5 30,26.5 21,32 12,26.5 12,15.5"
        stroke="#00BFA6"
        strokeWidth="1.3"
        fill="rgba(0,191,166,0.14)"
      />
      <circle cx="21" cy="3" r="2.1" fill="#27E8F2" />
      <circle cx="36" cy="12" r="2.1" fill="#27E8F2" />
      <circle cx="36" cy="30" r="2.1" fill="#27E8F2" />
      <circle cx="21" cy="39" r="2.1" fill="#27E8F2" />
      <circle cx="6" cy="30" r="2.1" fill="#27E8F2" />
      <circle cx="6" cy="12" r="2.1" fill="#27E8F2" />
      <path
        d="M14 21h3.2l1.8-4.2 3 8.4 1.8-4.2H28"
        stroke="#EAF7FC"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function DispatcherSidebar({
  activeSection,
  onSelectSection,
  mobileOpen,
  onToggleMobile,
}: DispatcherSidebarProps) {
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
        className={`lg-dispatch-sidebar flex-col justify-between lg:flex lg:w-[216px] lg:shrink-0 ${
          mobileOpen ? 'flex w-full' : 'hidden'
        }`}
      >
        <div className="p-3.5">
          <div className="mb-6 hidden flex-col items-center gap-1 pt-2 text-center lg:flex">
            <DispatchHexLogo />
            <p className="mt-1 font-display text-sm font-extrabold tracking-[0.16em] text-[#eaf7fc]">
              LIFELINE
            </p>
            <p className="-mt-0.5 font-display text-[10px] font-bold tracking-[0.34em] text-[#27e8f2]">
              GRID
            </p>
          </div>

          <nav className="space-y-1.5" aria-label="Dispatcher sections">
            {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
              const active = activeSection === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => select(id)}
                  aria-current={active ? 'page' : undefined}
                  className={`flex w-full cursor-pointer items-center gap-2.5 rounded-xl border border-transparent px-3 py-2.5 text-left text-[13px] font-semibold transition-all ${
                    active
                      ? 'lg-dispatch-nav-active'
                      : 'text-[#a9c2d0] hover:bg-[#0d2b40]/60 hover:text-[#eaf7fc]'
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 ${active ? 'text-[#27e8f2]' : 'text-[#96b3c4]'}`}
                    aria-hidden="true"
                  />
                  <span className="truncate">{label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Tagline Matching Reference */}
        <div className="hidden border-t border-[#17445b]/60 px-4 py-6 text-center lg:block">
          <p className="font-display text-sm leading-snug font-bold text-[#eaf7fc]">
            Saving Lives.
            <span className="block text-[#27e8f2]">Together.</span>
          </p>
          <p className="mt-2 font-mono text-[9px] tracking-wider text-[#96b3c4] uppercase">
            Synthetic Demo Mode
          </p>
        </div>
      </aside>
    </>
  );
}
