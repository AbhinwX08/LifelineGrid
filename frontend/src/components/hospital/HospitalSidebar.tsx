import {
  Activity,
  BarChart3,
  BedDouble,
  Box,
  Grid2x2,
  HeartPulse,
  Home,
  Menu,
  Scissors,
  Settings,
  Siren,
  Truck,
  UserCheck,
  X,
} from 'lucide-react';

export type HospitalSectionId =
  | 'overview'
  | 'ed'
  | 'incoming'
  | 'admissions'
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

const NAV_ITEMS: ReadonlyArray<{
  id: HospitalSectionId;
  label: string;
  icon: typeof Home;
}> = [
  { id: 'overview', label: 'Overview', icon: Home },
  { id: 'ed', label: 'Emergency Department', icon: Siren },
  { id: 'incoming', label: 'Incoming Ambulances', icon: Truck },
  { id: 'admissions', label: 'Patient Admissions', icon: UserCheck },
  { id: 'beds', label: 'Bed Management', icon: BedDouble },
  { id: 'icu', label: 'ICU Management', icon: HeartPulse },
  { id: 'or', label: 'Operating Rooms', icon: Scissors },
  { id: 'departments', label: 'Departments', icon: Grid2x2 },
  { id: 'resources', label: 'Resources', icon: Box },
  { id: 'reports', label: 'Reports & Analytics', icon: BarChart3 },
  { id: 'settings', label: 'Settings', icon: Settings },
];

function HospitalHexLogo() {
  return (
    <svg width="38" height="38" viewBox="0 0 42 42" fill="none" aria-hidden="true">
      <polygon points="21,3 36,12 36,30 21,39 6,30 6,12" stroke="#27E8F2" strokeWidth="1.8" fill="rgba(0,213,232,0.12)" />
      <polygon points="21,10 30,15.5 30,26.5 21,32 12,26.5 12,15.5" stroke="#00BFA6" strokeWidth="1.3" fill="rgba(0,191,166,0.14)" />
      <path d="M14 21h3.2l1.8-4.2 3 8.4 1.8-4.2H28" stroke="#EAF7FC" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function HospitalSidebar({
  activeSection,
  onSelectSection,
  mobileOpen,
  onToggleMobile,
}: HospitalSidebarProps) {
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
        className={`lg-hosp-sidebar flex-col justify-between lg:flex lg:w-[222px] lg:shrink-0 ${
          mobileOpen ? 'flex w-full' : 'hidden'
        }`}
      >
        <div className="p-3">
          <div className="mb-4 hidden flex-col items-center gap-1 pt-2 text-center lg:flex">
            <HospitalHexLogo />
            <p className="mt-1 font-display text-sm font-extrabold tracking-[0.16em] text-[#eaf7fc]">LIFELINE</p>
            <p className="-mt-0.5 font-display text-[10px] font-bold tracking-[0.34em] text-[#27e8f2]">GRID</p>
          </div>

          <nav className="space-y-1" aria-label="Hospital sections">
            {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
              const active = activeSection === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => select(id)}
                  aria-current={active ? 'page' : undefined}
                  className={`flex w-full cursor-pointer items-center gap-2.5 rounded-xl border border-transparent px-3 py-2 text-left text-[12px] font-semibold transition-all ${
                    active
                      ? 'lg-hosp-nav-active'
                      : 'text-[#a9c2d0] hover:bg-[#0d2b40]/60 hover:text-[#eaf7fc]'
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      active ? 'text-[#27e8f2]' : id === 'ed' ? 'text-[#ff7888]' : 'text-[#96b3c4]'
                    }`}
                    aria-hidden="true"
                  />
                  <span className="truncate">{label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="hidden border-t border-[#17445b]/60 p-4 lg:block">
          <div className="rounded-xl border border-[#17445b] bg-[#061c2a]/90 p-3 text-center">
            <Activity className="mx-auto h-5 w-5 text-[#27e8f2]" aria-hidden="true" />
            <p className="mt-1.5 font-display text-xs font-bold text-[#eaf7fc]">
              Better Care.
              <span className="block text-[#27e8f2]">Together.</span>
            </p>
          </div>
        </div>
      </aside>
    </>
  );
}
