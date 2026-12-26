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
  return (
    <svg width="38" height="38" viewBox="0 0 42 42" fill="none" aria-hidden="true">
      <polygon points="21,3 36,12 36,30 21,39 6,30 6,12" stroke="#27E8F2" strokeWidth="1.8" fill="rgba(0,213,232,0.12)" />
      <polygon points="21,10 30,15.5 30,26.5 21,32 12,26.5 12,15.5" stroke="#00BFA6" strokeWidth="1.3" fill="rgba(0,191,166,0.14)" />
      <path d="M14 21h3.2l1.8-4.2 3 8.4 1.8-4.2H28" stroke="#EAF7FC" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function ClinicianSidebar({
  activeSection,
  onSelectSection,
  patientCount,
  taskCount,
  mobileOpen,
  onToggleMobile,
}: ClinicianSidebarProps) {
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
        className={`lg-clin-sidebar flex-col justify-between lg:flex lg:w-[224px] lg:shrink-0 ${
          mobileOpen ? 'flex w-full' : 'hidden'
        }`}
      >
        <div className="p-3">
          <div className="mb-4 hidden flex-col items-center gap-1 pt-2 text-center lg:flex">
            <ClinicianHexLogo />
            <p className="mt-1 font-display text-sm font-extrabold tracking-[0.16em] text-[#eaf7fc]">LIFELINE</p>
            <p className="-mt-0.5 font-display text-[10px] font-bold tracking-[0.34em] text-[#27e8f2]">GRID</p>
          </div>

          <nav className="space-y-1" aria-label="Clinician workspace sections">
            {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
              const active = activeSection === id;
              const badge =
                id === 'patients' && patientCount > 0
                  ? patientCount
                  : id === 'tasks' && taskCount > 0
                    ? taskCount
                    : null;

              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => select(id)}
                  aria-current={active ? 'page' : undefined}
                  className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl border border-transparent px-3 py-2 text-left text-[12px] font-semibold transition-all ${
                    active
                      ? 'lg-clin-nav-active'
                      : 'text-[#a9c2d0] hover:bg-[#0d2b40]/60 hover:text-[#eaf7fc]'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        active ? 'text-[#27e8f2]' : id === 'emergency' ? 'text-[#ff9aa6]' : 'text-[#96b3c4]'
                      }`}
                      aria-hidden="true"
                    />
                    <span className="truncate">{label}</span>
                  </span>
                  {badge !== null ? (
                    <span className="flex h-5 min-w-[20px] shrink-0 items-center justify-center rounded-full bg-[#c81e36] px-1.5 text-[10px] font-bold text-white tabular-nums">
                      {badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="hidden border-t border-[#17445b]/60 p-4 lg:block">
          <div className="rounded-xl border border-[#4a3f8f]/50 bg-[#0d1c34]/90 p-3 text-center">
            <span className="mx-auto flex h-9 w-9 items-center justify-center rounded-xl border border-[#7c5cfc]/45 bg-[#7c5cfc]/15 text-[#c4b5fd]">
              <Stethoscope className="h-4.5 w-4.5" aria-hidden="true" />
            </span>
            <p className="mt-2 font-display text-xs font-bold text-[#eaf7fc]">Lifeline Grid</p>
            <p className="mt-0.5 text-[10px] leading-snug text-[#96b3c4]">
              Advanced Healthcare Intelligence
            </p>
          </div>
        </div>
      </aside>
    </>
  );
}
