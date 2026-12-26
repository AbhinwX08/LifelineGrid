import { ArrowRight, Building2 } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { StatusBadge } from '../components/ui/StatusBadge';
import { WORKSPACE_CONTEXT_MAP } from '../utils/workspace-context';
import type { WorkspaceMembership } from '../types/auth';

export function WorkspaceSelectorPage() {
  const { user, switchWorkspace } = useAuth();
  const navigate = useNavigate();
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!user) return null;

  async function handleSelect(membership: WorkspaceMembership) {
    const key = `${membership.workspaceType}:${membership.organizationId ?? 'none'}`;
    setBusyKey(key);
    setError(null);
    try {
      const route = await switchWorkspace(membership.workspaceType, membership.organizationId);
      navigate(route, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to switch workspace.');
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <section className="mx-auto max-w-3xl rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-6 sm:p-8">
      <StatusBadge tone="healthy" label="Verified Multi-Workspace Account" />
      <h1 className="mt-4 text-2xl font-bold text-[var(--color-navy)]">Select your workspace</h1>
      <p className="mt-2 text-sm text-[var(--color-ink-muted)]">
        Signed in as <span className="font-bold text-[var(--color-ink)]">{user.displayName}</span> (
        <span className="font-mono text-xs">{user.email}</span>). Choose which authorized
        organization context to open.
      </p>

      {error ? (
        <p role="alert" className="mt-4 rounded-[var(--radius-md)] bg-[var(--color-coral-soft)] p-3 text-sm text-[var(--color-coral-ink)]">
          {error}
        </p>
      ) : null}

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        {user.memberships.map((membership) => {
          const key = `${membership.workspaceType}:${membership.organizationId ?? 'none'}`;
          const wsMeta = WORKSPACE_CONTEXT_MAP[membership.workspaceType];
          return (
            <button
              key={key}
              type="button"
              disabled={busyKey !== null}
              onClick={() => void handleSelect(membership)}
              className="flex min-h-[132px] cursor-pointer flex-col items-start justify-between rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-offwhite)] p-5 text-left transition-colors hover:border-[var(--color-navy)] disabled:opacity-60"
            >
              <div>
                <div className="flex items-center gap-2">
                  <Building2 className="h-4 w-4 text-[var(--color-teal)]" aria-hidden="true" />
                  <span className="text-base font-bold text-[var(--color-navy)]">
                    {wsMeta?.label ?? membership.workspaceType}
                  </span>
                </div>
                <p className="mt-2 text-sm font-medium text-[var(--color-ink)]">
                  {membership.organizationName || 'Personal / Platform Scope'}
                </p>
                <p className="mt-1 font-mono text-xs text-[var(--color-ink-muted)]">
                  role:{membership.roleCode}
                  {membership.subRole ? ` · ${membership.subRole}` : ''}
                </p>
              </div>
              <span className="mt-4 inline-flex items-center gap-1.5 text-sm font-bold text-[var(--color-navy)]">
                <span>{busyKey === key ? 'Opening...' : `Open ${wsMeta?.label ?? membership.route}`}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
