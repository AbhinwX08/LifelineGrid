import { ArrowRight, ChevronDown, Menu, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { BrandLogo } from './BrandLogo';

interface NavMenuItem {
  label: string;
  description: string;
  to: string;
}

interface NavGroup {
  key: 'solutions' | 'workspaces' | 'insights' | 'about';
  label: string;
  items: NavMenuItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    key: 'solutions',
    label: 'Solutions',
    items: [
      { label: 'Emergency Intake', description: 'Short intake with 112/108 notices & landmark capture', to: '/intake' },
      { label: 'Ambulance Coordination', description: 'Eligibility-first ranking & District Coverage Guard', to: '/#ambulance-coordination' },
      { label: 'Hospital Coordination', description: 'Closed-loop referrals & explicit acceptance states', to: '/#hospital-coordination' },
      { label: 'Mission Management', description: 'Append-only timeline & auditable handover', to: '/#mission-visibility' },
      { label: 'TRUSTNET', description: 'Evidence-backed truth states & provenance', to: '/#trustnet' },
    ],
  },
  {
    key: 'workspaces',
    label: 'Workspaces',
    items: [
      { label: 'Patients', description: 'Request visibility & family updates', to: '/patient' },
      { label: 'Dispatchers', description: 'Tricity Command Centre & live ops map', to: '/dispatcher' },
      { label: 'Ambulance Crews', description: '1-tap shift check-in, escalation & journey ops', to: '/ambulance' },
      { label: 'Hospitals', description: 'Incoming referrals & handover acknowledgement', to: '/hospital' },
      { label: 'Clinicians', description: 'Authorized review & credential boundaries', to: '/clinician' },
      { label: 'Administrators', description: 'Org verification, audit search & governance', to: '/admin' },
    ],
  },
  {
    key: 'insights',
    label: 'Insights',
    items: [
      { label: 'How It Works', description: '5-step journey from first alert to handover', to: '/#how-it-works' },
      { label: 'Design System', description: 'Palette, typography & WCAG contrast guide', to: '/style-guide' },
      { label: 'Family Mission Status', description: 'Token-verified status & second-referral tracking', to: '/family-status' },
      { label: 'Platform Health', description: 'Live API & database readiness readout', to: '/#system-status' },
    ],
  },
  {
    key: 'about',
    label: 'About',
    items: [
      { label: 'The Challenge', description: 'Why separate emergency systems fall short', to: '/#challenge' },
      { label: 'Connected Network', description: 'Six participant groups on one platform', to: '/#connected-network' },
      { label: 'Emergency Notice', description: 'Official 112 / 108 guidance & prototype scope', to: '/#emergency-notice' },
    ],
  },
];

export function PublicHeader() {
  const { user } = useAuth();
  const location = useLocation();
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const navRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setOpenMenu(null);
    setMobileOpen(false);
  }, [location.pathname, location.hash]);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (navRef.current && !navRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    }
    function handleEsc(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setOpenMenu(null);
        setMobileOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, []);

  const authDestination = user
    ? user.memberships.length > 1
      ? '/select-workspace'
      : `/${user.activeWorkspace.toLowerCase()}`
    : '/login';

  return (
    <header
      ref={navRef}
      className="sticky top-0 z-40 border-b border-[#DCE3E8]/75 bg-white/92 backdrop-blur-md"
    >
      <div className="mx-auto flex h-[74px] max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-10">
        <Link to="/" className="no-underline">
          <BrandLogo variant="light" />
        </Link>

        {/* Desktop Centered Dropdown Navigation */}
        <nav aria-label="Primary navigation" className="hidden items-center gap-1 lg:flex">
          {NAV_GROUPS.map((group) => {
            const isOpen = openMenu === group.key;
            return (
              <div key={group.key} className="relative">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-haspopup="menu"
                  onClick={() => setOpenMenu(isOpen ? null : group.key)}
                  className={`inline-flex cursor-pointer items-center gap-1 rounded-[8px] px-3.5 py-2 text-[14.5px] font-medium transition-colors ${
                    isOpen
                      ? 'bg-[#DDF5F1] text-[#077D73]'
                      : 'text-[var(--brand-navy)] hover:bg-[#EAF8F7] hover:text-[#077D73]'
                  }`}
                >
                  <span>{group.label}</span>
                  <ChevronDown
                    className={`h-4 w-4 transition-transform duration-150 ${isOpen ? 'rotate-180' : ''}`}
                    aria-hidden="true"
                  />
                </button>

                {isOpen ? (
                  <div
                    role="menu"
                    className="absolute left-0 top-full mt-2 w-72 rounded-[12px] border border-[var(--border-default)] bg-white p-2 shadow-[0_14px_34px_rgba(16,28,44,0.10)]"
                  >
                    {group.items.map((item) =>
                      item.to.startsWith('/#') ? (
                        <a
                          key={item.label}
                          role="menuitem"
                          href={item.to}
                          onClick={() => setOpenMenu(null)}
                          className="block rounded-[8px] px-3 py-2.5 no-underline transition-colors hover:bg-[#EAF8F7]"
                        >
                          <p className="text-[14px] font-semibold text-[var(--brand-navy)]">
                            {item.label}
                          </p>
                          <p className="mt-0.5 text-[12px] text-[var(--text-secondary)]">
                            {item.description}
                          </p>
                        </a>
                      ) : (
                        <Link
                          key={item.label}
                          role="menuitem"
                          to={item.to}
                          onClick={() => setOpenMenu(null)}
                          className="block rounded-[8px] px-3 py-2.5 no-underline transition-colors hover:bg-[#EAF8F7]"
                        >
                          <p className="text-[14px] font-semibold text-[var(--brand-navy)]">
                            {item.label}
                          </p>
                          <p className="mt-0.5 text-[12px] text-[var(--text-secondary)]">
                            {item.description}
                          </p>
                        </Link>
                      )
                    )}
                  </div>
                ) : null}
              </div>
            );
          })}
        </nav>

        {/* Right Actions */}
        <div className="flex items-center gap-2.5">
          <Link
            to={authDestination}
            className="inline-flex items-center gap-1.5 rounded-[10px] bg-[#077D73] px-4 py-2.5 text-[14.5px] font-semibold text-white no-underline shadow-[0_4px_14px_rgba(7,125,115,0.22)] transition-colors hover:bg-[#06645c]"
          >
            <span>{user ? 'Open Workspace' : 'Sign In'}</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>

          <button
            type="button"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((p) => !p)}
            className="inline-flex cursor-pointer items-center justify-center rounded-[8px] border border-[var(--border-default)] bg-white p-2 text-[var(--brand-navy)] lg:hidden"
          >
            {mobileOpen ? <X className="h-5 w-5" aria-hidden="true" /> : <Menu className="h-5 w-5" aria-hidden="true" />}
          </button>
        </div>
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileOpen ? (
        <div className="border-t border-[var(--border-default)] bg-white px-4 pb-6 pt-3 shadow-[var(--shadow-md)] lg:hidden">
          <div className="space-y-4">
            {NAV_GROUPS.map((group) => (
              <div key={group.key}>
                <p className="font-mono text-[11px] font-semibold tracking-wider text-[var(--text-muted)] uppercase">
                  {group.label}
                </p>
                <div className="mt-1.5 grid grid-cols-1 gap-1 sm:grid-cols-2">
                  {group.items.map((item) =>
                    item.to.startsWith('/#') ? (
                      <a
                        key={item.label}
                        href={item.to}
                        onClick={() => setMobileOpen(false)}
                        className="rounded-[8px] px-2.5 py-2 text-sm font-medium text-[var(--brand-navy)] no-underline hover:bg-[#EAF8F7]"
                      >
                        {item.label}
                      </a>
                    ) : (
                      <Link
                        key={item.label}
                        to={item.to}
                        onClick={() => setMobileOpen(false)}
                        className="rounded-[8px] px-2.5 py-2 text-sm font-medium text-[var(--brand-navy)] no-underline hover:bg-[#EAF8F7]"
                      >
                        {item.label}
                      </Link>
                    )
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </header>
  );
}
