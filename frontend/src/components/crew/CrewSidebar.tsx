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
  return (
    <svg width="38" height="38" viewBox="0 0 44 44" fill="none" aria-hidden="true">
      <rect x="16" y="4" width="12" height="36" rx="3.5" fill="rgba(0,213,232,0.18)" stroke="#27E8F2" strokeWidth="1.8" />
      <rect x="4" y="16" width="36" height="12" rx="3.5" fill="rgba(0,213,232,0.18)" stroke="#27E8F2" strokeWidth="1.8" />
      <path d="M10 22h7l2.2-5 3.6 10 2.2-5H34" stroke="#EAF7FC" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function CrewSidebar({
  activeSection,
  onSelectSection,
  unreadNotifications,
  mobileOpen,
  onToggleMobile,
}: CrewSidebarProps) {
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
        className={`lg-crew-sidebar flex-col justify-between lg:flex lg:w-[218px] lg:shrink-0 ${
          mobileOpen ? 'flex w-full' : 'hidden'
        }`}
      >
        <div className="p-3">
          <div className="mb-5 hidden flex-col items-center gap-1 pt-2 text-center lg:flex">
            <CrewPlusLogo />
            <p className="mt-1.5 font-display text-sm font-extrabold tracking-[0.14em] text-[#eaf7fc]">
              LIFELINE GRID
            </p>
            <p className="font-mono text-[10px] font-semibold text-[#27e8f2]">
              Ambulance Crew
            </p>
          </div>

          <nav className="space-y-1.5" aria-label="Crew workspace sections">
            {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
              const active = activeSection === id;
              const badge = id === 'communication' && unreadNotifications > 0 ? unreadNotifications : null;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => select(id)}
                  aria-current={active ? 'page' : undefined}
                  className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl border border-transparent px-3 py-2.5 text-left text-[12px] font-semibold transition-all ${
                    active
                      ? 'lg-crew-nav-active'
                      : 'text-[#a9c2d0] hover:bg-[#0d2b40]/60 hover:text-[#eaf7fc]'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <Icon
                      className={`h-4 w-4 shrink-0 ${active ? 'text-[#27e8f2]' : 'text-[#96b3c4]'}`}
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
      </aside>
    </>
  );
}
