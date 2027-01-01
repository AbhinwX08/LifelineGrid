import {
  Building2,
  Radio,
  ShieldCheck,
  Stethoscope,
  Truck,
  UserRound,
} from 'lucide-react';
import { Link } from 'react-router-dom';

const NODES = [
  { label: 'Patients', short: 'Patients', to: '/patient', icon: UserRound, x: 210, y: 20, w: 140, lineX: 280, lineY: 72 },
  { label: 'Dispatchers', short: 'Dispatchers', to: '/dispatcher', icon: Radio, x: 390, y: 112, w: 154, lineX: 390, lineY: 138 },
  { label: 'Ambulance Crews', short: 'Crews', to: '/ambulance', icon: Truck, x: 374, y: 282, w: 176, lineX: 374, lineY: 308 },
  { label: 'Hospitals', short: 'Hospitals', to: '/hospital/directory', icon: Building2, x: 208, y: 368, w: 144, lineX: 280, lineY: 368 },
  { label: 'Clinicians', short: 'Clinicians', to: '/clinician', icon: Stethoscope, x: 26, y: 282, w: 152, lineX: 178, lineY: 308 },
  { label: 'Administrators', short: 'Admins', to: '/admin', icon: ShieldCheck, x: 10, y: 112, w: 164, lineX: 174, lineY: 138 },
] as const;

/**
 * Core visual identity illustration for Lifeline Grid.
 * - Desktop/Tablet: crisp vector radial network linking 6 role groups to central pulse hub.
 * - Mobile (<640px): recomposed compact teal pulse hub + readable 2x3 card grid.
 */
export function HeroNetworkIllustration() {
  return (
    <div className="w-full">
      {/* Desktop / Tablet Radial SVG Network */}
      <div className="hidden sm:block">
        <svg
          viewBox="0 0 560 440"
          className="mx-auto w-full max-w-[560px] overflow-visible"
          role="img"
          aria-label="Connected emergency-response network showing Patients, Dispatchers, Ambulance Crews, Hospitals, Clinicians, and Administrators linked to Lifeline Grid"
        >
          <defs>
            <radialGradient id="lg-hub-glow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#23C7B7" stopOpacity="0.24" />
              <stop offset="100%" stopColor="#00A99D" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="lg-hub-fill" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#00A99D" />
              <stop offset="100%" stopColor="#077D73" />
            </linearGradient>
            <filter id="lg-node-shadow" x="-15%" y="-20%" width="130%" height="150%">
              <feDropShadow dx="0" dy="6" stdDeviation="8" floodColor="#101C2C" floodOpacity="0.08" />
            </filter>
          </defs>

          {/* Soft concentric atmosphere */}
          <circle cx="280" cy="220" r="196" fill="url(#lg-hub-glow)" />
          <circle
            cx="280"
            cy="220"
            r="168"
            fill="none"
            stroke="#00A99D"
            strokeOpacity="0.25"
            strokeWidth="1.5"
            strokeDasharray="6 6"
          />
          <circle cx="280" cy="220" r="96" fill="rgba(0, 169, 157, 0.08)" />
          <circle cx="280" cy="220" r="74" fill="rgba(0, 169, 157, 0.13)" />

          {/* Radial Connecting Spokes + Anchor Dots */}
          <g stroke="#00A99D" strokeOpacity="0.48" strokeWidth="2">
            {NODES.map((n) => (
              <g key={`spoke-${n.label}`}>
                <line x1="280" y1="220" x2={n.lineX} y2={n.lineY} />
                <circle
                  cx={(280 + n.lineX) / 2}
                  cy={(220 + n.lineY) / 2}
                  r="3.5"
                  fill="#23C7B7"
                  stroke="#FFFFFF"
                  strokeWidth="1.5"
                />
              </g>
            ))}
          </g>

          {/* Central Lifeline Grid Hub */}
          <g>
            <circle cx="280" cy="220" r="56" fill="url(#lg-hub-fill)" />
            <circle cx="280" cy="220" r="50" fill="none" stroke="rgba(255,255,255,0.28)" strokeWidth="1.5" />
            <path
              d="M247 220h15l7-18 13 36 8-18h23"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="4.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>

          {/* Six Connected White Participant Nodes */}
          {NODES.map(({ label, x, y, w, icon: Icon }) => (
            <g
              key={label}
              transform={`translate(${x}, ${y})`}
              filter="url(#lg-node-shadow)"
              className="transition-transform duration-200 hover:-translate-y-0.5"
            >
              <rect
                width={w}
                height="52"
                rx="14"
                fill="#FFFFFF"
                stroke="#DCE3E8"
                strokeWidth="1"
              />
              <circle cx="26" cy="26" r="14" fill="#DDF5F1" />
              <g transform="translate(17, 17)" color="#077D73">
                <Icon size={18} strokeWidth={2.1} aria-hidden="true" />
              </g>
              <text
                x="48"
                y="31"
                fill="#172A40"
                fontFamily="DM Sans, system-ui, sans-serif"
                fontSize="13.5"
                fontWeight="600"
              >
                {label}
              </text>
            </g>
          ))}
        </svg>
      </div>

      {/* Mobile Recomposed Hub + 2x3 Connected Card Grid */}
      <div className="sm:hidden">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-[#077D73] shadow-[0_0_0_10px_rgba(0,169,157,0.14)]">
          <svg width="32" height="32" viewBox="0 0 32 32" fill="none" aria-hidden="true">
            <path
              d="M4 16h6l3-8 6 16 3-8h6"
              stroke="#FFFFFF"
              strokeWidth="2.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>
        <div className="mx-auto h-4 w-0.5 bg-[#00A99D]/45" aria-hidden="true" />
        <div className="mx-auto h-0.5 w-3/5 rounded-full bg-[#00A99D]/35" aria-hidden="true" />
        <div className="mt-2.5 grid grid-cols-2 gap-2.5">
          {NODES.map(({ short, to, icon: Icon }) => (
            <Link
              key={short}
              to={to}
              className="flex items-center gap-2.5 rounded-[12px] border border-[var(--border-default)] bg-white px-3 py-2.5 text-[13px] font-semibold text-[var(--brand-navy)] no-underline shadow-[var(--shadow-xs)]"
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#DDF5F1] text-[#077D73]">
                <Icon className="h-4 w-4" aria-hidden="true" />
              </span>
              <span>{short}</span>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
