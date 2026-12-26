import { useEffect, useState } from 'react';
import { ArrowRight, Menu, X } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { fetchReadiness } from '../../services/health.service';

const NAV_LINKS = [
  { label: 'Home', href: '/#home' },
  { label: 'About', href: '/#about' },
  { label: 'Ecosystem', href: '/#ecosystem' },
  { label: 'Technology', href: '/#technology' },
  { label: 'Impact', href: '/#impact' },
  { label: 'Contact', href: '/#contact' },
] as const;

function HeaderHexLogo() {
  return (
    <svg width="34" height="34" viewBox="0 0 42 42" fill="none" aria-hidden="true">
      <polygon points="21,3 36,12 36,30 21,39 6,30 6,12" stroke="#27E8F2" strokeWidth="1.9" fill="rgba(0,213,232,0.14)" />
      <polygon points="21,10 30,15.5 30,26.5 21,32 12,26.5 12,15.5" stroke="#00BFA6" strokeWidth="1.3" fill="rgba(0,191,166,0.14)" />
      <path d="M13 21h3.5l2-4.5 3.2 9 2-4.5H29" stroke="#EAF7FC" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function PublicHeader() {
  const { pathname } = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [statusLabel, setStatusLabel] = useState<'Platform Info' | 'API Connected' | 'Degraded'>('Platform Info');

  useEffect(() => {
    const controller = new AbortController();
    fetchReadiness(controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        setStatusLabel(res.database.status === 'connected' ? 'API Connected' : 'Degraded');
      })
      .catch(() => {
        if (!controller.signal.aborted) setStatusLabel('Platform Info');
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileOpen]);

  const statusTone =
    statusLabel === 'API Connected'
      ? 'border-[#00c99a]/45 bg-[#00c99a]/15 text-[#7ef2d4]'
      : statusLabel === 'Degraded'
        ? 'border-[#ffb547]/45 bg-[#ffb547]/15 text-[#ffd38f]'
        : 'border-[#41657a] bg-[#0d2b40] text-[#c6dce8]';

  return (
    <header className="sticky top-0 z-40 border-b border-[#17445b]/80 bg-[#041220]/90 backdrop-blur-md">
      <div className="mx-auto flex h-[68px] max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
        {/* Left: Logo */}
        <Link to="/" className="flex shrink-0 items-center gap-2.5 no-underline">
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

        {/* Center nav */}
        <nav aria-label="Primary website navigation" className="hidden items-center gap-1 lg:flex xl:gap-1.5">
          {NAV_LINKS.map((link) => {
            const active = pathname === '/' && link.label === 'Home';
            return (
              <a
                key={link.label}
                href={link.href}
                className={`rounded-full px-2.5 py-1.5 text-xs font-semibold no-underline transition-colors xl:px-3.5 xl:py-2 xl:text-sm ${
                  active
                    ? 'border border-[#27e8f2]/45 bg-[#00d5e8]/15 text-[#eef7fc]'
                    : 'text-[#b7d0de] hover:bg-[#0d2b40] hover:text-[#eef7fc]'
                }`}
              >
                {link.label}
              </a>
            );
          })}
        </nav>

        {/* Right: real status + Get Started CTA */}
        <div className="flex shrink-0 items-center gap-2.5 xl:gap-3">
          <span className={`hidden items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold xl:px-3 xl:text-xs sm:inline-flex ${statusTone}`}>
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                statusLabel === 'API Connected'
                  ? 'bg-[#00c99a]'
                  : statusLabel === 'Degraded'
                    ? 'bg-[#ffb547]'
                    : 'bg-[#a9c2d0]'
              }`}
              aria-hidden="true"
            />
            <span>{statusLabel}</span>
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
            className="cursor-pointer rounded-lg border border-[#17445b] bg-[#092337] p-2 text-[#eef7fc] lg:hidden"
          >
            {mobileOpen ? <X className="h-5 w-5" aria-hidden="true" /> : <Menu className="h-5 w-5" aria-hidden="true" />}
          </button>
        </div>
      </div>

      {/* Mobile menu */}
      {mobileOpen ? (
        <nav aria-label="Mobile website navigation" className="border-t border-[#17445b] bg-[#041220] px-4 py-3 lg:hidden">
          <div className="flex flex-col gap-1">
            {NAV_LINKS.map((link) => (
              <a
                key={link.label}
                href={link.href}
                onClick={() => setMobileOpen(false)}
                className="rounded-lg px-3 py-2 text-sm font-semibold text-[#d6eaf5] no-underline hover:bg-[#0d2b40]"
              >
                {link.label}
              </a>
            ))}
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
  );
}
