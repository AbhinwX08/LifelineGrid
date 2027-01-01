import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react';
import { ArrowRight, Menu, X } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useApiConnectivity } from '../../hooks/useApiConnectivity';
import { LifelineLogo } from '../brand/LifelineLogo';
import { BottomNavBar } from '../ui/bottom-nav-bar';
import {
  isValidPublicSectionId,
  PUBLIC_BOTTOM_NAV_ITEMS,
  PUBLIC_MOBILE_SECONDARY_LINKS,
  PUBLIC_NAV_LINKS,
  resolveScrollActiveSection,
  scrollToPublicSection,
  type PublicNavSectionId,
} from './public-nav';

function HeaderHexLogo() {
  return <LifelineLogo size={36} />;
}

export function PublicHeader() {
  const { pathname, hash } = useLocation();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [activeSection, setActiveSection] = useState<PublicNavSectionId>(() => {
    const initial = hash.replace(/^#/, '');
    return isValidPublicSectionId(initial) ? initial : 'home';
  });
  const apiConn = useApiConnectivity();
  const clickLockUntilRef = useRef<number>(0);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileOpen]);

  // Synchronize active section with URL hash when arriving on `/` from another route.
  useEffect(() => {
    if (pathname !== '/') return;
    const targetId = hash.replace(/^#/, '');
    if (isValidPublicSectionId(targetId)) {
      setActiveSection(targetId);
      clickLockUntilRef.current = Date.now() + 900;
      const timer = window.setTimeout(() => {
        scrollToPublicSection(targetId);
      }, 60);
      return () => window.clearTimeout(timer);
    }
    setActiveSection(resolveScrollActiveSection());
  }, [pathname, hash]);

  // Scroll-spy: keeps both top navbar and mobile BottomNavBar synced on scroll & resize.
  useEffect(() => {
    if (pathname !== '/') return;

    const updateActive = () => {
      rafRef.current = null;
      if (Date.now() < clickLockUntilRef.current) return;
      const next = resolveScrollActiveSection();
      setActiveSection((prev) => (prev === next ? prev : next));
    };

    const scheduleUpdate = () => {
      if (rafRef.current !== null) return;
      rafRef.current = window.requestAnimationFrame(updateActive);
    };

    const releaseLock = () => {
      clickLockUntilRef.current = 0;
      scheduleUpdate();
    };

    scheduleUpdate();
    window.addEventListener('scroll', scheduleUpdate, { passive: true });
    window.addEventListener('resize', scheduleUpdate, { passive: true });
    window.addEventListener('wheel', releaseLock, { passive: true });
    window.addEventListener('touchmove', releaseLock, { passive: true });

    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      window.removeEventListener('scroll', scheduleUpdate);
      window.removeEventListener('resize', scheduleUpdate);
      window.removeEventListener('wheel', releaseLock);
      window.removeEventListener('touchmove', releaseLock);
    };
  }, [pathname]);

  const navigateToSection = useCallback(
    (id: PublicNavSectionId) => {
      setMobileOpen(false);
      setActiveSection(id);

      if (pathname !== '/') {
        navigate(`/#${id}`);
        return;
      }

      clickLockUntilRef.current = Date.now() + 900;
      const nextHash = `#${id}`;
      if (window.location.hash !== nextHash) {
        window.history.pushState(null, '', `/${nextHash}`);
      }
      scrollToPublicSection(id);
    },
    [navigate, pathname]
  );

  // Sync active section & scroll position on browser back/forward hash navigation.
  useEffect(() => {
    if (pathname !== '/') return;
    const onHashOrPop = () => {
      const targetId = window.location.hash.replace(/^#/, '');
      if (isValidPublicSectionId(targetId)) {
        setActiveSection(targetId);
        clickLockUntilRef.current = Date.now() + 900;
        scrollToPublicSection(targetId);
      } else if (!targetId) {
        setActiveSection('home');
        clickLockUntilRef.current = Date.now() + 900;
        scrollToPublicSection('home');
      }
    };
    window.addEventListener('popstate', onHashOrPop);
    window.addEventListener('hashchange', onHashOrPop);
    return () => {
      window.removeEventListener('popstate', onHashOrPop);
      window.removeEventListener('hashchange', onHashOrPop);
    };
  }, [pathname]);

  const handleNavClick = useCallback(
    (e: MouseEvent<HTMLAnchorElement>, id: PublicNavSectionId) => {
      e.preventDefault();
      navigateToSection(id);
    },
    [navigateToSection]
  );

  const statusTone =
    apiConn.state === 'connected'
      ? 'border-[#236a57] bg-[#10352f] text-[#85e9c2]'
      : apiConn.state === 'degraded'
        ? 'border-[#9a5700]/60 bg-[#3a2408] text-[#ffd38f]'
        : apiConn.state === 'unavailable'
          ? 'border-[#ff4d61]/55 bg-[#2a1219] text-[#ff9aa6]'
          : 'border-[#263b52] bg-[#101e30] text-[#bdccda]';
  const dotTone =
    apiConn.state === 'connected'
      ? 'bg-[#48d6a0] shadow-[0_0_8px_rgba(72,214,160,0.8)]'
      : apiConn.state === 'degraded'
        ? 'bg-[#ffb547]'
        : apiConn.state === 'unavailable'
          ? 'bg-[#ff4d61]'
          : 'bg-[#91a5b8] animate-pulse';

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-[#263b52]/85 bg-[#080f1c]/90 backdrop-blur-md">
        <div className="mx-auto flex h-[68px] max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
          {/* Left: Logo */}
          <Link
            to="/"
            onClick={(e) => {
              if (pathname === '/') {
                e.preventDefault();
                setMobileOpen(false);
                setActiveSection('home');
                clickLockUntilRef.current = Date.now() + 900;
                window.history.replaceState(null, '', '/');
                scrollToPublicSection('home');
              }
            }}
            className="flex shrink-0 items-center gap-2.5 no-underline"
          >
            <HeaderHexLogo />
            <span className="leading-tight">
              <span className="block font-display text-sm font-extrabold tracking-[0.14em] text-[#eef7fc] xl:text-base">
                LIFELINE
              </span>
              <span className="block font-display text-[10px] font-bold tracking-[0.3em] text-[#27e8f2]">
                GRID
              </span>
            </span>
          </Link>

          {/* Center nav — interactive expanding-label pill synced with scroll-spy */}
          <div className="hidden lg:flex">
            <BottomNavBar
              compact
              items={PUBLIC_BOTTOM_NAV_ITEMS}
              activeId={pathname === '/' ? activeSection : ''}
              ariaLabel="Primary website navigation"
              onSelect={(id) => {
                if (isValidPublicSectionId(id)) {
                  navigateToSection(id);
                }
              }}
            />
          </div>

          {/* Right: live API connectivity indicator + Get Started CTA */}
          <div className="flex shrink-0 items-center gap-2 xl:gap-3">
            <button
              type="button"
              onClick={apiConn.recheck}
              title={`${apiConn.detail} Click to re-check.`}
              aria-label={`${apiConn.label}. ${apiConn.detail}`}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2 py-1 text-[10px] font-bold transition-colors sm:px-2.5 sm:text-[11px] xl:px-3 xl:text-xs ${statusTone}`}
            >
              <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${dotTone}`} aria-hidden="true" />
              <span className="max-sm:sr-only">{apiConn.label}</span>
              <span className="sm:hidden" aria-hidden="true">
                {apiConn.state === 'connected'
                  ? 'API'
                  : apiConn.state === 'degraded'
                    ? 'Deg'
                    : apiConn.state === 'unavailable'
                      ? 'Off'
                      : '…'}
              </span>
            </button>
            <span className="sr-only" role="status" aria-live="polite">
              {apiConn.announcement}
            </span>

            <Link
              to="/login"
              className="lg-pub-cta-violet inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold no-underline"
            >
              <span>Get Started</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>

            <button
              type="button"
              onClick={() => setMobileOpen((p) => !p)}
              aria-label="Toggle site menu"
              aria-expanded={mobileOpen}
              aria-controls="mobile-site-menu"
              className="cursor-pointer rounded-lg border border-[#17445b] bg-[#092337] p-2 text-[#eef7fc] lg:hidden"
            >
              {mobileOpen ? <X className="h-5 w-5" aria-hidden="true" /> : <Menu className="h-5 w-5" aria-hidden="true" />}
            </button>
          </div>
        </div>

        {/* Mobile menu */}
        {mobileOpen ? (
          <nav
            id="mobile-site-menu"
            aria-label="Mobile website navigation"
            className="border-t border-[#17445b] bg-[#041220] px-4 py-3 lg:hidden"
          >
            <div className="flex flex-col gap-1">
              {PUBLIC_NAV_LINKS.map((link) => {
                const active = pathname === '/' && activeSection === link.id;
                return (
                  <a
                    key={link.id}
                    href={link.href}
                    aria-current={active ? 'true' : undefined}
                    onClick={(e) => handleNavClick(e, link.id)}
                    className={`rounded-lg px-3 py-2 text-sm font-semibold no-underline transition-colors ${
                      active
                        ? 'border border-[#27e8f2]/45 bg-[#00d5e8]/15 text-[#eef7fc]'
                        : 'text-[#d6eaf5] hover:bg-[#0d2b40]'
                    }`}
                  >
                    {link.label}
                  </a>
                );
              })}

              <div className="mt-2 grid grid-cols-2 gap-1 border-t border-[#17445b]/80 pt-2.5">
                {PUBLIC_MOBILE_SECONDARY_LINKS.map((item) =>
                  item.to.startsWith('/#') ? (
                    <a
                      key={item.to}
                      href={item.to}
                      onClick={() => setMobileOpen(false)}
                      className="rounded-lg px-3 py-1.5 text-xs font-medium text-[#a9c2d0] no-underline hover:bg-[#0d2b40] hover:text-[#eef7fc]"
                    >
                      {item.label}
                    </a>
                  ) : (
                    <Link
                      key={item.to}
                      to={item.to}
                      state={
                        item.to === '/trust' && pathname !== '/trust'
                          ? { from: `${pathname}${hash}` }
                          : undefined
                      }
                      onClick={() => setMobileOpen(false)}
                      className="rounded-lg px-3 py-1.5 text-xs font-medium text-[#a9c2d0] no-underline hover:bg-[#0d2b40] hover:text-[#eef7fc]"
                    >
                      {item.label}
                    </Link>
                  )
                )}
              </div>

              <div className="mt-2 flex flex-wrap gap-2 border-t border-[#17445b] pt-3">
                <Link
                  to="/intake"
                  onClick={() => setMobileOpen(false)}
                  className="rounded-lg bg-[#c81e36] px-3 py-2 text-xs font-bold text-white no-underline"
                >
                  Emergency Intake
                </Link>
                <Link
                  to="/family-status"
                  onClick={() => setMobileOpen(false)}
                  className="rounded-lg border border-[#27e8f2]/45 px-3 py-2 text-xs font-bold text-[#7ef2d4] no-underline"
                >
                  Family Status
                </Link>
              </div>
            </div>
          </nav>
        ) : null}
      </header>

      {/* Mobile/Tablet Floating Bottom Nav Bar synced with the same scroll-spy & section targets */}
      {pathname === '/' && !mobileOpen ? (
        <div className="lg:hidden">
          <BottomNavBar
            stickyBottom
            items={PUBLIC_BOTTOM_NAV_ITEMS}
            activeId={activeSection}
            ariaLabel="Mobile bottom section navigation"
            onSelect={(id) => {
              if (isValidPublicSectionId(id)) {
                navigateToSection(id);
              }
            }}
          />
        </div>
      ) : null}
    </>
  );
}
