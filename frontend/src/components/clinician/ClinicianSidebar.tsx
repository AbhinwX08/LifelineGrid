import { LifelineLogo } from '../brand/LifelineLogo';
import { DashboardNavPillItem } from '../ui/dashboard-nav-pill';
import { SidebarCollapseButton, useSidebarCollapsed } from '../ui/sidebar-collapse';
import {
  Activity,
  ClipboardCheck,
  FileHeart,
  FileText,
  FolderHeart,
  History,
  Home,
  Menu,
  Pill,
  Settings,
  Siren,
  Stethoscope,
  Users,
  X,
} from 'lucide-react';

export type ClinicianSectionId =
  | 'overview'
  | 'patients'
  | 'emergency'
  | 'records'
  | 'history'
  | 'vitals'
  | 'reports'
  | 'medications'
  | 'handovers'
  | 'tasks'
  | 'settings';

interface ClinicianSidebarProps {
  activeSection: ClinicianSectionId;
  onSelectSection: (section: ClinicianSectionId) => void;
  patientCount: number;
  taskCount: number;
  mobileOpen: boolean;
  onToggleMobile: () => void;
}

const NAV_ITEMS: ReadonlyArray<{
  id: ClinicianSectionId;
  label: string;
  icon: typeof Home;
}> = [
  { id: 'overview', label: 'Clinical Overview', icon: Home },
  { id: 'patients', label: 'My Patients', icon: Users },
  { id: 'emergency', label: 'Emergency Cases', icon: Siren },
  { id: 'records', label: 'Patient Records', icon: FolderHeart },
  { id: 'history', label: 'Medical History', icon: History },
  { id: 'vitals', label: 'Vital Monitoring', icon: Activity },
  { id: 'reports', label: 'Diagnostic Reports', icon: FileText },
  { id: 'medications', label: 'Medication Records', icon: Pill },
  { id: 'handovers', label: 'Handover Records', icon: FileHeart },
  { id: 'tasks', label: 'Clinical Tasks', icon: ClipboardCheck },
  { id: 'settings', label: 'Settings', icon: Settings },
];

function ClinicianHexLogo() {
  return <LifelineLogo size={38} />;
}

export function ClinicianSidebar({
  activeSection,
  onSelectSection,
  patientCount,
  taskCount,
  mobileOpen,
  onToggleMobile,
}: ClinicianSidebarProps) {
  const [collapsed, toggleCollapsed] = useSidebarCollapsed('lg_sidebar_collapsed_clinician');
  const select = (id: ClinicianSectionId) => {
    onSelectSection(id);
    if (mobileOpen) onToggleMobile();
  };

  return (
    <>
      <div className="lg-clin-sidebar flex items-center justify-between px-4 py-3 lg:hidden">
        <div className="flex items-center gap-2.5">
          <ClinicianHexLogo />
          <div className="leading-tight">
            <p className="font-display text-sm font-extrabold tracking-[0.14em] text-[#eaf7fc]">LIFELINE</p>
            <p className="font-display text-[10px] font-bold tracking-[0.3em] text-[#27e8f2]">GRID</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onToggleMobile}
          aria-label="Toggle clinician navigation"
          aria-expanded={mobileOpen}
          className="cursor-pointer rounded-lg border border-[#17445b] bg-[#092337] p-2 text-[#eaf7fc]"
        >
          {mobileOpen ? <X className="h-5 w-5" aria-hidden="true" /> : <Menu className="h-5 w-5" aria-hidden="true" />}
        </button>
      </div>

      <aside
        aria-label="Clinical Intelligence navigation"
        className={`lg-clin-sidebar flex-col justify-between transition-[width] duration-200 motion-reduce:transition-none lg:flex lg:shrink-0 ${
          collapsed ? 'lg:w-[76px]' : 'lg:w-[196px]'
        } ${mobileOpen ? 'flex w-full' : 'hidden'}`}
      >
        <div className="p-2.5">
          <div className={`mb-3.5 hidden items-center pt-1 lg:flex ${collapsed ? 'flex-col gap-2' : 'justify-between gap-2 px-1'}`}>
            <div className={`flex items-center gap-2 ${collapsed ? 'flex-col gap-0' : ''}`}>
              <ClinicianHexLogo />
              {!collapsed && (
                <div className="leading-tight">
                  <p className="font-display text-sm font-extrabold tracking-[0.14em] text-[#eaf7fc]">LIFELINE</p>
                  <p className="-mt-0.5 font-display text-[10px] font-bold tracking-[0.3em] text-[#27e8f2]">GRID</p>
                </div>
              )}
            </div>
            <SidebarCollapseButton collapsed={collapsed} onToggle={toggleCollapsed} />
          </div>

          <nav className={`flex flex-col gap-1.5 ${collapsed ? 'lg:items-center' : 'items-start'}`} aria-label="Clinician workspace sections">
            {NAV_ITEMS.map(({ id, label, icon }) => {
              const badge =
                id === 'patients' && patientCount > 0
                  ? patientCount
                  : id === 'tasks' && taskCount > 0
                    ? taskCount
                    : null;

              return (
                <DashboardNavPillItem
                  key={id}
                  id={id}
                  label={label}
                  icon={icon}
                  isActive={activeSection === id}
                  onSelect={() => select(id)}
                  layoutId="lg-clin-active-pill"
                  badge={badge}
                  activePillClassName="lg-clin-nav-active"
                  activeIconClassName="text-[#27e8f2]"
                  inactiveIconClassName={id === 'emergency' ? 'text-[#ff9aa6]' : 'text-[#96b3c4]'}
                  activeLabelClassName="text-[#eaf7fc]"
                  inactiveButtonClassName="text-[#a9c2d0] hover:bg-[#0d2b40]/60 hover:text-[#eaf7fc]"
                  compact
                  forceExpanded={mobileOpen}
                  forceCollapsed={collapsed && !mobileOpen}
                />
              );
            })}
          </nav>
        </div>

        <div className={`hidden border-t border-[#17445b]/60 lg:block ${collapsed ? 'p-2.5' : 'p-4'}`}>
          <div className={`rounded-xl border border-[#4a3f8f]/50 bg-[#0d1c34]/90 text-center ${collapsed ? 'p-2' : 'p-3'}`} title="Lifeline Grid — Clinical Intelligence">
            <span className="mx-auto flex h-9 w-9 items-center justify-center rounded-xl border border-[#7c5cfc]/45 bg-[#7c5cfc]/15 text-[#c4b5fd]">
              <Stethoscope className="h-4.5 w-4.5" aria-hidden="true" />
            </span>
            {!collapsed && (
              <>
                <p className="mt-2 font-display text-xs font-bold text-[#eaf7fc]">Lifeline Grid</p>
                <p className="mt-0.5 text-[10px] leading-snug text-[#96b3c4]">
                  Advanced Healthcare Intelligence
                </p>
              </>
            )}
          </div>
        </div>
      </aside>
    </>
  );
}
