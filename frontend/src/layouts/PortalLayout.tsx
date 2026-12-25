import { ArrowLeft } from 'lucide-react';
import { Link, Outlet } from 'react-router-dom';
import { AppFooter } from '../components/layout/AppFooter';
import { AppHeader } from '../components/layout/AppHeader';

export function PortalLayout() {
  return (
    <div className="flex min-h-screen flex-col bg-[var(--color-offwhite)] text-[var(--color-ink)]">
      <AppHeader />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
        <Link
          to="/"
          className="mb-6 inline-flex items-center gap-1.5 text-sm font-medium text-[var(--color-ink-muted)] hover:text-[var(--color-ink)]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to System Overview</span>
        </Link>
        <Outlet />
      </main>
      <AppFooter />
    </div>
  );
}
