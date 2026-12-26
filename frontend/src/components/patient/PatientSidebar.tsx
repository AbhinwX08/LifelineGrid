import {
  Bell,
  FileText,
  Home,
  LogOut,
  MapPin,
  Menu,
  Settings,
  Siren,
  Users,
  X,
} from 'lucide-react';

export type PatientSectionId =
  | 'overview'
  | 'emergency'
  | 'records'
  | 'hospitals'
  | 'contacts'
  | 'notifications'
  | 'settings';

interface PatientSidebarProps {
  activeSection: PatientSectionId;
  onSelectSection: (section: PatientSectionId) => void;
  unreadCount: number;
  patientName: string;
  patientRefCode: string | null;
  mobileOpen: boolean;
  onToggleMobile: () => void;
  onLogout: () => void;
}

const NAV_ITEMS: ReadonlyArray<{
  id: PatientSectionId;
  label: string;
  icon: typeof Home;
}> = [
  { id: 'overview', label: 'Overview', icon: Home },
  { id: 'emergency', label: 'Emergency Assistance', icon: Siren },
  { id: 'records', label: 'My Health Records', icon: FileText },
  { id: 'hospitals', label: 'Nearby Hospitals', icon: MapPin },
  { id: 'contacts', label: 'Emergency Contacts', icon: Users },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'settings', label: 'Settings', icon: Settings },
];

function getInitials(name: string): string {
  const parts = name
    .replace(/\[DEMO\]/gi, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'PT';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ''}${parts[1]![0] ?? ''}`.toUpperCase();
}

function LifelineHexLogo() {
  return (
    <svg width="42" height="42" viewBox="0 0 42 42" fill="none" aria-hidden="true">
      <polygon
        points="21,3 36,12 36,30 21,39 6,30 6,12"
        stroke="#23C7B7"
        strokeWidth="1.8"
        fill="rgba(35,199,183,0.12)"
      />
      <polygon
        points="21,10 30,15.5 30,26.5 21,32 12,26.5 12,15.5"
        stroke="#7EF0E5"
        strokeWidth="1.3"
        fill="rgba(0,169,157,0.16)"
      />
      <circle cx="21" cy="3" r="2.2" fill="#7EF0E5" />
      <circle cx="36" cy="12" r="2.2" fill="#7EF0E5" />
      <circle cx="36" cy="30" r="2.2" fill="#7EF0E5" />
      <circle cx="21" cy="39" r="2.2" fill="#7EF0E5" />
      <circle cx="6" cy="30" r="2.2" fill="#7EF0E5" />
      <circle cx="6" cy="12" r="2.2" fill="#7EF0E5" />
      <path
        d="M14 21h3.2l1.8-4.2 3 8.4 1.8-4.2H28"
        stroke="#FFFFFF"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function PatientSidebar({
  activeSection,
  onSelectSection,
  unreadCount,
  patientName,
  patientRefCode,
  mobileOpen,
  onToggleMobile,
  onLogout,
}: PatientSidebarProps) {
  const initials = getInitials(patientName);
  const cleanName = patientName.replace(/\s*\[DEMO\]/i, '');

  const handleSelect = (id: PatientSectionId) => {
    onSelectSection(id);
    if (mobileOpen) onToggleMobile();
  };

  return (
    <>
      {/* Mobile top bar toggle (hidden on lg+) */}
      <div className="lg-patient-sidebar flex items-center justify-between px-4 py-3 text-white lg:hidden">
        <div className="flex items-center gap-2.5">
          <LifelineHexLogo />
          <div className="leading-tight">
            <p className="font-display text-sm font-extrabold tracking-wide text-white">LIFELINE</p>
            <p className="font-display text-[11px] font-semibold tracking-[0.22em] text-[#7EF0E5]">
              GRID
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onToggleMobile}
          aria-label="Toggle patient menu"
          aria-expanded={mobileOpen}
          className="cursor-pointer rounded-xl border border-white/25 bg-white/10 p-2 text-white hover:bg-white/20"
        >
          {mobileOpen ? <X className="h-5 w-5" aria-hidden="true" /> : <Menu className="h-5 w-5" aria-hidden="true" />}
        </button>
      </div>

      {/* Sidebar rail (always visible lg+, collapsible drawer on mobile) */}
      <aside
        aria-label="Patient Dashboard navigation"
        className={`lg-patient-sidebar flex-col justify-between text-white lg:flex lg:w-[238px] lg:shrink-0 ${
          mobileOpen ? 'flex w-full' : 'hidden'
        }`}
      >
        <div className="flex flex-col p-4">
          {/* Desktop Brand Header */}
          <div className="mb-6 hidden flex-col items-center gap-1.5 pt-2 text-center lg:flex">
            <LifelineHexLogo />
            <p className="mt-1 font-display text-base font-extrabold tracking-[0.14em] text-white">
              LIFELINE
            </p>
            <p className="-mt-1 font-display text-[11px] font-bold tracking-[0.34em] text-[#7EF0E5]">
              GRID
            </p>
          </div>

          <nav className="space-y-1.5" aria-label="Patient sections">
            {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
              const isActive = activeSection === id;
              const isEmergency = id === 'emergency';
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => handleSelect(id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`flex w-full cursor-pointer items-center justify-between gap-2.5 rounded-2xl px-3.5 py-2.5 text-left text-[13px] font-semibold transition-all ${
                    isActive
                      ? 'lg-patient-nav-active'
                      : 'text-[#d3ebea] hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        isActive
                          ? 'text-white'
                          : isEmergency
                            ? 'text-[#ff8392]'
                            : 'text-[#89d6d0]'
                      }`}
                      aria-hidden="true"
                    />
                    <span className="truncate">{label}</span>
                  </span>
                  {id === 'notifications' && unreadCount > 0 ? (
                    <span className="flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[#e02d43] px-1.5 text-[10px] font-bold text-white">
                      {unreadCount}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Patient Identity & Logout */}
        <div className="border-t border-white/12 p-4">
          <div className="flex items-center gap-2.5 rounded-2xl bg-white/8 p-2.5">
            <span
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#7EF0E5]/55 bg-[#0a4a57] font-display text-xs font-bold text-white"
              aria-hidden="true"
            >
              {initials}
            </span>
            <div className="min-w-0">
              <p className="truncate text-xs font-bold text-white">{cleanName}</p>
              <p className="truncate font-mono text-[10px] text-[#9ad5d2]">
                {patientRefCode ? `ID: ${patientRefCode}` : 'Patient Account'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onLogout}
            className="mt-3 flex w-full cursor-pointer items-center justify-center gap-2 rounded-full border border-white/25 bg-white/5 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/15"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Logout</span>
          </button>
        </div>
      </aside>
    </>
  );
}
