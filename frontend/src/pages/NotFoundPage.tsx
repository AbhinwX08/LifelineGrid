import { Link } from 'react-router-dom';

export function NotFoundPage() {
  return (
    <section className="mx-auto max-w-lg rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-6 text-left">
      <p className="font-mono text-xs font-medium text-[var(--color-coral-ink)]">HTTP 404</p>
      <h1 className="mt-2 text-2xl font-bold text-[var(--color-navy)]">Page not found</h1>
      <p className="mt-2 text-sm text-[var(--color-ink-muted)]">
        The requested route does not exist in the Lifeline Grid Phase 1 foundation.
      </p>
      <Link
        to="/"
        className="mt-5 inline-flex items-center rounded-[var(--radius-md)] bg-[var(--color-navy)] px-4 py-2 text-sm font-bold text-white no-underline hover:bg-[var(--color-slate)]"
      >
        Return to Overview
      </Link>
    </section>
  );
}
