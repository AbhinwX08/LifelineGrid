import { Clock, Lock, ShieldBan, ShieldX } from 'lucide-react';
import { Link } from 'react-router-dom';

function StatusCard({
  icon: Icon,
  code,
  title,
  message,
  ctaTo = '/login',
  ctaLabel = 'Return to Sign In',
}: {
  icon: typeof Lock;
  code: string;
  title: string;
  message: string;
  ctaTo?: string;
  ctaLabel?: string;
}) {
  return (
    <section className="mx-auto max-w-lg rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-6 sm:p-8">
      <div className="inline-flex h-10 w-10 items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-navy)] text-white">
        <Icon className="h-5 w-5" aria-hidden="true" />
      </div>
      <p className="mt-4 font-mono text-xs text-[var(--color-coral-ink)]">{code}</p>
      <h1 className="mt-1 text-2xl font-bold text-[var(--color-navy)]">{title}</h1>
      <p className="mt-2 text-sm leading-relaxed text-[var(--color-ink-muted)]">{message}</p>
      <div className="mt-6 flex flex-wrap gap-3">
        <Link
          to={ctaTo}
          className="inline-flex items-center rounded-[var(--radius-md)] bg-[var(--color-navy)] px-4 py-2 text-sm font-bold text-white no-underline hover:bg-[var(--color-slate)]"
        >
          {ctaLabel}
        </Link>
        <Link
          to="/"
          className="inline-flex items-center rounded-[var(--radius-md)] border border-[var(--color-border)] px-4 py-2 text-sm font-bold text-[var(--color-navy)] no-underline hover:bg-[var(--color-offwhite)]"
        >
          System Overview
        </Link>
      </div>
    </section>
  );
}

export function AccessDeniedPage() {
  return (
    <StatusCard
      icon={ShieldX}
      code="HTTP 403 · FORBIDDEN"
      title="Access denied"
      message="Your authenticated account does not hold permission for the requested workspace or organization. Navigation and URL changes cannot bypass server-side authorization."
      ctaTo="/select-workspace"
      ctaLabel="Choose Authorized Workspace"
    />
  );
}

export function UnauthorizedPage() {
  return (
    <StatusCard
      icon={Lock}
      code="HTTP 401 · UNAUTHORIZED"
      title="Authentication required"
      message="Your session has expired or you are not signed in. Please sign in to access your authorized Lifeline Grid workspace."
    />
  );
}

export function PendingApprovalPage() {
  return (
    <StatusCard
      icon={Clock}
      code="ACCOUNT_PENDING_APPROVAL"
      title="Account pending approval"
      message="Your account exists but is awaiting approval by an authorized organization administrator before operational workspaces can be accessed."
    />
  );
}

export function SuspendedAccountPage() {
  return (
    <StatusCard
      icon={ShieldBan}
      code="ACCOUNT_SUSPENDED"
      title="Account suspended"
      message="This account is currently suspended or inactive. Contact your organization administrator if you believe this status is incorrect."
    />
  );
}
