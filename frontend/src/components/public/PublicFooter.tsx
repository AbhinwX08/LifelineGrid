import { ArrowRight, PhoneCall } from 'lucide-react';
import { Link } from 'react-router-dom';
import { FlipLink } from '../interactive/FlipLink';

function FooterHexLogo() {
  return (
    <svg width="28" height="28" viewBox="0 0 42 42" fill="none" aria-hidden="true">
      <polygon
        points="21,3 36,12 36,30 21,39 6,30 6,12"
        stroke="#27E8F2"
        strokeWidth="1.9"
        fill="rgba(0,213,232,0.14)"
      />
      <path
        d="M13 21h3.5l2-4.5 3.2 9 2-4.5H29"
        stroke="#EAF7FC"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

const FOOTER_COLUMNS = [
  {
    heading: 'Platform',
    links: [
      { label: 'Overview', to: '/' },
      { label: 'How It Works', to: '/#coordination-story' },
      { label: 'Workspaces', to: '/#workspace-showcase' },
      { label: 'TRUSTNET', to: '/#trustnet' },
    ],
  },
  {
    heading: 'Workspaces',
    links: [
      { label: 'Patient', to: '/login?workspace=PATIENT' },
      { label: 'Dispatcher', to: '/login?workspace=DISPATCHER' },
      { label: 'Ambulance Crew', to: '/login?workspace=AMBULANCE' },
      { label: 'Hospital', to: '/login?workspace=HOSPITAL' },
      { label: 'Clinician', to: '/login?workspace=CLINICIAN' },
      { label: 'Admin', to: '/login?workspace=ADMIN' },
    ],
  },
  {
    heading: 'Resources',
    links: [
      { label: 'Platform Features', to: '/#ecosystem' },
      { label: 'Style Guide', to: '/style-guide' },
      { label: 'Family Status', to: '/family-status' },
      { label: 'Trust & FAQ', to: '/trust' },
      { label: 'Public Stats', to: '/public-stats' },
      { label: 'Contact', to: '/#contact' },
    ],
  },
] as const;

export function PublicFooter() {
  return (
    <footer className="border-t border-[#17445b]/80 bg-[#030e19] text-[#a9c2d0]">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
        {/* Top brand bar */}
        <div className="flex flex-col items-start justify-between gap-5 border-b border-[#17445b]/60 pb-8 md:flex-row md:items-center">
          <div className="flex items-center gap-2.5">
            <FooterHexLogo />
            <div className="leading-tight">
              <p className="font-display text-sm font-extrabold tracking-[0.14em] text-[#eef7fc]">
                LIFELINE <span className="text-[#27e8f2]">GRID</span>
              </p>
              <p className="text-[11px] text-[#96b3c4]">
                Tricity Regional Demo · Emergency Coordination Prototype
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Critical emergency links are intentionally conventional (never animated FlipLinks) */}
            <a
              href="tel:112"
              className="inline-flex items-center gap-1.5 rounded-full border border-[#ff4d61]/55 bg-[#c81e36]/90 px-3.5 py-2 text-xs font-bold text-white no-underline hover:brightness-110"
            >
              <PhoneCall className="h-3.5 w-3.5" aria-hidden="true" />
              Emergency 112 / 108
            </a>
            <Link
              to="/intake"
              className="inline-flex items-center gap-1.5 rounded-full border border-[#23c7b7]/55 bg-[#077d73] px-4 py-2 text-xs font-bold text-white no-underline hover:bg-[#00a99d]"
            >
              <span>Emergency Intake</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>

        {/* 4-column structured navigation powered by FlipLink */}
        <div className="mt-8 grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          {FOOTER_COLUMNS.map((col) => (
            <nav key={col.heading} aria-label={`${col.heading} navigation`}>
              <h3 className="font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-[#23c7b7]">
                {col.heading}
              </h3>
              <ul className="mt-3 space-y-2.5">
                {col.links.map((item) => (
                  <li key={item.label}>
                    <FlipLink to={item.to}>{item.label}</FlipLink>
                  </li>
                ))}
              </ul>
            </nav>
          ))}

          <div>
            <h3 className="font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-[#23c7b7]">
              Legal &amp; Notice
            </h3>
            <p className="mt-3 text-xs leading-relaxed text-[#a9c2d0]">
              Lifeline Grid is a supervised-pilot emergency coordination prototype and does{' '}
              <strong className="text-white">not</strong> replace official emergency services (112 /
              108).
            </p>
            <p className="mt-3 rounded-lg border border-[#17445b] bg-[#061a2b] px-3 py-2 text-[11px] text-[#96b3c4]">
              Privacy Policy &amp; Terms of Service pending formal publication by the platform
              owner.
            </p>
          </div>
        </div>

        <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-[#17445b]/60 pt-5 text-[11px] text-[#96b3c4]">
          <p className="font-display font-bold tracking-[0.16em] text-[#ddf5f1]">
            CONNECTED CARE. COORDINATED RESPONSE.
          </p>
          <p className="font-mono text-[10px]">
            Synthetic demo environment · Tricity regional showcase
          </p>
        </div>
      </div>
    </footer>
  );
}
