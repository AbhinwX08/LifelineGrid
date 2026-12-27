import { LifelineLogo } from '../brand/LifelineLogo';
import { DashboardNavPillItem } from '../ui/dashboard-nav-pill';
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
  return <LifelineLogo size={38} />;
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
        className={`lg-hosp-sidebar flex-col justify-between lg:flex lg:w-[196px] lg:shrink-0 ${
          mobileOpen ? 'flex w-full' : 'hidden'
        }`}
      >
        <div className="p-2.5">
          <div className="mb-3.5 hidden flex-col items-center gap-1 pt-1 text-center lg:flex">
            <HospitalHexLogo />
            <p className="mt-1 font-display text-sm font-extrabold tracking-[0.16em] text-[#eaf7fc]">LIFELINE</p>
            <p className="-mt-0.5 font-display text-[10px] font-bold tracking-[0.34em] text-[#27e8f2]">GRID</p>
          </div>

          <nav className="flex flex-col items-start gap-1" aria-label="Hospital sections">
            {NAV_ITEMS.map(({ id, label, icon }) => (
              <DashboardNavPillItem
                key={id}
                id={id}
                label={label}
                icon={icon}
                isActive={activeSection === id}
                onSelect={() => select(id)}
                layoutId="lg-hosp-active-pill"
                activePillClassName="lg-hosp-nav-active"
                activeIconClassName="text-[#27e8f2]"
                inactiveIconClassName={id === 'ed' ? 'text-[#ff7888]' : 'text-[#96b3c4]'}
                activeLabelClassName="text-[#eaf7fc]"
                inactiveButtonClassName="text-[#a9c2d0] hover:bg-[#0d2b40]/60 hover:text-[#eaf7fc]"
                compact
                forceExpanded={mobileOpen}
              />
            ))}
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
