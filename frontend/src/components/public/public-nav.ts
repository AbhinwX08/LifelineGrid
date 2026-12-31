import {
  Activity,
  Cpu,
  Home,
  Info,
  LayoutGrid,
  Mail,
} from 'lucide-react';
import type { BottomNavItem } from '../ui/bottom-nav-bar';

/**
 * Canonical section identifiers on the public landing page (`LandingPage.tsx`).
 * Single source of truth shared by navigation, scroll-spy, and footer links.
 */
export const PUBLIC_SECTION_IDS = {
  home: 'home',
  ecosystem: 'ecosystem',
  workspaceShowcase: 'workspace-showcase',
  missionJourney: 'mission-journey',
  impact: 'impact',
  emergencyAccess: 'emergency-access',
  futureScope: 'future-scope',
  about: 'about',
  trustnet: 'trustnet',
  technology: 'technology',
  contact: 'contact',
} as const;

/**
 * Canonical public landing page primary navigation order — matches the exact
 * top-to-bottom vertical section order in `LandingPage.tsx`.
 */
export const PUBLIC_NAV_LINKS = [
  { id: PUBLIC_SECTION_IDS.home, label: 'Home', href: '/#home', icon: Home },
  { id: PUBLIC_SECTION_IDS.ecosystem, label: 'Ecosystem', href: '/#ecosystem', icon: LayoutGrid },
  { id: PUBLIC_SECTION_IDS.impact, label: 'Impact', href: '/#impact', icon: Activity },
  { id: PUBLIC_SECTION_IDS.about, label: 'About', href: '/#about', icon: Info },
  { id: PUBLIC_SECTION_IDS.technology, label: 'Technology', href: '/#technology', icon: Cpu },
  { id: PUBLIC_SECTION_IDS.contact, label: 'Contact', href: '/#contact', icon: Mail },
] as const;

export type PublicNavSectionId = (typeof PUBLIC_NAV_LINKS)[number]['id'];

export interface PublicNavDestination {
  label: string;
  to: string;
}

export interface PublicFooterColumn {
  heading: string;
  links: ReadonlyArray<PublicNavDestination>;
}

/**
 * Secondary public destinations shown inside the mobile navigation drawer
 * so mobile users can reach every key landing section and public tool.
 */
export const PUBLIC_MOBILE_SECONDARY_LINKS: ReadonlyArray<PublicNavDestination> = [
  { label: 'Future Scope', to: `/#${PUBLIC_SECTION_IDS.futureScope}` },
  { label: 'TrustNet States', to: `/#${PUBLIC_SECTION_IDS.trustnet}` },
  { label: 'Public Stats', to: '/public-stats' },
  { label: 'Trust & FAQ', to: '/trust' },
];

/**
 * Centralised, non-duplicated footer information architecture.
 * Grounded strictly in real existing routes and landing page section IDs.
 */
export const PUBLIC_FOOTER_COLUMNS: ReadonlyArray<PublicFooterColumn> = [
  {
    heading: 'Platform',
    links: [
      { label: 'Home', to: `/#${PUBLIC_SECTION_IDS.home}` },
      { label: 'Ecosystem', to: `/#${PUBLIC_SECTION_IDS.ecosystem}` },
      { label: 'Impact & Scale', to: `/#${PUBLIC_SECTION_IDS.impact}` },
      { label: 'Future Scope', to: `/#${PUBLIC_SECTION_IDS.futureScope}` },
      { label: 'About Us', to: `/#${PUBLIC_SECTION_IDS.about}` },
      { label: 'Technology', to: `/#${PUBLIC_SECTION_IDS.technology}` },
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
    heading: 'Public & Resources',
    links: [
      { label: 'Family Status', to: '/family-status' },
      { label: 'Public Stats', to: '/public-stats' },
      { label: 'Trust & FAQ', to: '/trust' },
      { label: 'TrustNet States', to: `/#${PUBLIC_SECTION_IDS.trustnet}` },
      { label: 'Contact', to: `/#${PUBLIC_SECTION_IDS.contact}` },
      { label: 'Design System', to: '/style-guide' },
    ],
  },
];

export const PUBLIC_BOTTOM_NAV_ITEMS: readonly BottomNavItem[] = PUBLIC_NAV_LINKS.map((l) => ({
  id: l.id,
  label: l.label,
  icon: l.icon,
  href: l.href,
}));

const NON_HOME_IDS: ReadonlyArray<PublicNavSectionId> = PUBLIC_NAV_LINKS.filter(
  (l) => l.id !== 'home'
).map((l) => l.id);

export const HEADER_SCROLL_OFFSET_PX = 148;

export function isValidPublicSectionId(raw: string): raw is PublicNavSectionId {
  return PUBLIC_NAV_LINKS.some((link) => link.id === raw);
}

export function resolveScrollActiveSection(): PublicNavSectionId {
  if (typeof window === 'undefined') return 'home';

  const scrollY = window.scrollY;
  const docHeight = document.documentElement.scrollHeight;
  const viewportBottom = scrollY + window.innerHeight;

  if (scrollY < 40) {
    return 'home';
  }

  // Sort non-home sections by actual document Y position.
  const positioned = NON_HOME_IDS.map((id) => {
    const el = document.getElementById(id);
    if (!el) return null;
    return { id, top: el.getBoundingClientRect().top + scrollY };
  })
    .filter((item): item is { id: PublicNavSectionId; top: number } => item !== null)
    .sort((a, b) => a.top - b.top);

  if (positioned.length === 0) {
    return 'home';
  }

  // At bottom of page, activate the final section (Contact).
  if (docHeight > window.innerHeight && viewportBottom >= docHeight - 24) {
    return positioned[positioned.length - 1]!.id;
  }

  const probeY = scrollY + HEADER_SCROLL_OFFSET_PX;
  let current: PublicNavSectionId = 'home';

  for (const section of positioned) {
    if (section.top <= probeY) {
      current = section.id;
    } else {
      break;
    }
  }

  return current;
}

export function scrollToPublicSection(id: PublicNavSectionId, behavior?: ScrollBehavior): void {
  if (typeof window === 'undefined') return;
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const scrollBehavior: ScrollBehavior = reduced ? 'auto' : (behavior ?? 'smooth');

  if (id === 'home') {
    window.scrollTo({ top: 0, behavior: scrollBehavior });
    return;
  }

  const target = document.getElementById(id);
  if (target) {
    target.scrollIntoView({ behavior: scrollBehavior, block: 'start' });
  }
}
