import { Activity, Layers, LogIn, PhoneCall } from 'lucide-react';
import { NavLink } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';

export function AppHeader() {
  const { user } = useAuth();

  return (
    <header className="sticky top-0 z-30 border-b border-[var(--color-border-dark)] bg-[var(--color-navy)]/98 text-[var(--color-ink-inverse)] backdrop-blur-sm">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
        <NavLink
          to="/"
          className="flex shrink-0 items-center gap-2.5 text-[var(--color-ink-inverse)] no-underline"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] border border-[var(--color-coral)]/50 bg-[var(--color-coral)]/15 text-[var(--color-coral)]">
            <Activity className="h-4.5 w-4.5" aria-hidden="true" />
          </span>
          <span className="flex flex-col leading-none">
            <span className="text-sm font-bold tracking-wide">LIFELINE GRID</span>
            <span className="mt-1 hidden font-mono text-[10px] tracking-wider text-[var(--color-ink-inverse-muted)] uppercase sm:block">
              Emergency Coordination Platform
            </span>
          </span>
        </NavLink>

        <nav aria-label="Primary navigation" className="flex items-center gap-1.5 sm:gap-2">
          <NavLink
            to="/"
            end
            className={({ isActive }) =>
              `hidden items-center gap-1.5 rounded-[var(--radius-md)] px-3 py-2 text-sm font-medium transition-colors sm:inline-flex ${
                isActive
                  ? 'bg-[var(--color-slate)] text-white'
                  : 'text-[var(--color-ink-inverse-muted)] hover:bg-[var(--color-slate)]/70 hover:text-white'
              }`
            }
          >
            <Layers className="h-4 w-4" aria-hidden="true" />
            <span>Overview</span>
          </NavLink>

          <NavLink
            to="/intake"
            className={({ isActive }) =>
              `inline-flex items-center gap-1.5 rounded-[var(--radius-md)] border px-2.5 py-1.5 text-xs font-semibold transition-colors sm:px-3 sm:py-2 sm:text-sm ${
                isActive
                  ? 'border-[var(--color-coral)] bg-[var(--color-coral)]/20 text-white'
                  : 'border-[var(--color-border-dark)] bg-[var(--color-slate)]/60 text-[var(--color-ink-inverse)] hover:border-[var(--color-coral)]/60 hover:text-white'
              }`
            }
          >
            <PhoneCall className="h-3.5 w-3.5 text-[var(--color-coral)]" aria-hidden="true" />
            <span>Intake</span>
          </NavLink>

          {user ? (
            <NavLink
              to={user.memberships.length > 1 ? '/select-workspace' : `/${user.activeWorkspace.toLowerCase()}`}
              className="inline-flex items-center gap-1.5 rounded-[var(--radius-md)] bg-[var(--brand-deep-teal)] px-3 py-1.5 text-xs font-bold text-white no-underline transition-opacity hover:opacity-90 sm:py-2 sm:text-sm"
            >
              <span>Workspace</span>
            </NavLink>
          ) : (
            <NavLink
              to="/login"
              className="inline-flex items-center gap-1.5 rounded-[var(--radius-md)] bg-[var(--color-coral)] px-3 py-1.5 text-xs font-bold text-white no-underline transition-colors hover:bg-[var(--color-coral-hover)] sm:py-2 sm:text-sm"
            >
              <LogIn className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
              <span>Sign In</span>
            </NavLink>
          )}
        </nav>
      </div>
    </header>
  );
}
