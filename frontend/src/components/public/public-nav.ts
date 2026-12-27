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
 * Canonical public landing page navigation order — matches the exact
 * top-to-bottom vertical section order in `LandingPage.tsx`.
 */
export const PUBLIC_NAV_LINKS = [
  { id: 'home', label: 'Home', href: '/#home', icon: Home },
  { id: 'ecosystem', label: 'Ecosystem', href: '/#ecosystem', icon: LayoutGrid },
  { id: 'impact', label: 'Impact', href: '/#impact', icon: Activity },
  { id: 'about', label: 'About', href: '/#about', icon: Info },
  { id: 'technology', label: 'Technology', href: '/#technology', icon: Cpu },
  { id: 'contact', label: 'Contact', href: '/#contact', icon: Mail },
] as const;

export type PublicNavSectionId = (typeof PUBLIC_NAV_LINKS)[number]['id'];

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
