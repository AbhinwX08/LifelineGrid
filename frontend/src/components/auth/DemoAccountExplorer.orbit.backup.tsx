import {
  Ambulance,
  ChevronDown,
  ChevronUp,
  HeartPulse,
  Hospital,
  Layers,
  RadioTower,
  ShieldCheck,
  Stethoscope,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  DEMO_ACCOUNTS_CATALOG,
  matchesWorkspaceAccount,
  type DemoAccountEntry,
} from '../../config/demo-accounts';
import { cn } from '../../lib/utils';
import type { WorkspaceType } from '../../types/auth';
import { WORKSPACE_CONTEXT_MAP, type WorkspaceContextMeta } from '../../utils/workspace-context';
import {
  OrbitCarousel,
  type OrbitCarouselItem,
} from '../ui/orbiting-carousel-with-animated-icons';

export interface DemoAccountExplorerProps {
  selectedWorkspace: WorkspaceContextMeta | null;
  activeEmail: string;
  onUseAccount: (account: DemoAccountEntry) => void;
}

const WORKSPACE_ICONS: Record<WorkspaceType, LucideIcon> = {
  PATIENT: HeartPulse,
  DISPATCHER: RadioTower,
  AMBULANCE: Ambulance,
  HOSPITAL: Hospital,
  CLINICIAN: Stethoscope,
  ADMIN: ShieldCheck,
};

function getWorkspaceLabel(account: DemoAccountEntry): string {
  if (account.route === '/select-workspace') {
    return 'Multi-Role';
  }
  const full = WORKSPACE_CONTEXT_MAP[account.workspace]?.label ?? account.workspace;
  return full.replace(/\s+Workspace$/i, '');
}

function wrapIndex(index: number, length: number): number {
  if (length <= 0) return 0;
  return ((index % length) + length) % length;
}

export function DemoAccountExplorer({
  selectedWorkspace,
  activeEmail,
  onUseAccount,
}: DemoAccountExplorerProps) {
  const [showTestingAccounts, setShowTestingAccounts] = useState(false);

  // Strictly the 7 primary dashboard/workspace accounts in the OrbitCarousel effect
  const primaryAccounts = useMemo<ReadonlyArray<DemoAccountEntry>>(() => {
    const seven = DEMO_ACCOUNTS_CATALOG.filter(
      (acct) => acct.isPrimary || acct.route === '/select-workspace'
    );
    if (!selectedWorkspace) return seven;
    const matching = seven.filter((acct) =>
      matchesWorkspaceAccount(acct, selectedWorkspace.type)
    );
    const others = seven.filter(
      (acct) => !matchesWorkspaceAccount(acct, selectedWorkspace.type)
    );
    return [...matching, ...others];
  }, [selectedWorkspace]);

  // All 12 remaining testing / QA accounts displayed plainly underneath (no orbit effect)
  const testingAccounts = useMemo<ReadonlyArray<DemoAccountEntry>>(
    () =>
      DEMO_ACCOUNTS_CATALOG.filter(
        (acct) => !acct.isPrimary && acct.route !== '/select-workspace'
      ),
    []
  );

  const [selectedIndex, setSelectedIndex] = useState(0);

  useEffect(() => {
    if (!selectedWorkspace) {
      setSelectedIndex(0);
      return;
    }
    const idx = primaryAccounts.findIndex(
      (acct) => acct.workspace === selectedWorkspace.type && acct.isPrimary
    );
    setSelectedIndex(idx >= 0 ? idx : 0);
  }, [selectedWorkspace, primaryAccounts]);

  const safeIndex = wrapIndex(selectedIndex, primaryAccounts.length);
  const normalizedActive = activeEmail.trim().toLowerCase();

  const orbitItems = useMemo<ReadonlyArray<OrbitCarouselItem>>(
    () =>
      primaryAccounts.map((account) => ({
        id: account.email,
        title: account.roleLabel,
        subtitle: account.organizationHint,
        badge: getWorkspaceLabel(account),
        meta: account.route,
        icon:
          account.route === '/select-workspace'
            ? Layers
            : (WORKSPACE_ICONS[account.workspace] ?? Users),
        isSelectedAction: normalizedActive === account.email.toLowerCase(),
      })),
    [primaryAccounts, normalizedActive]
  );

  return (
    <section
      aria-label="Demo Accounts"
      className="flex min-w-0 flex-col justify-between gap-5 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-6 shadow-sm sm:p-7 lg:col-span-7"
    >
      {/* Header */}
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-md)] border border-[var(--color-teal)]/25 bg-[var(--color-teal-soft)] text-[var(--color-teal-ink)]">
          <Users className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <h2 className="text-xl font-bold tracking-tight text-[var(--color-navy)] sm:text-[1.35rem]">
            Demo Accounts
          </h2>
          <p className="mt-0.5 text-sm text-[var(--color-ink-muted)]">
            Choose one of the 7 primary workspaces to populate verified demo credentials and sign in.
          </p>
        </div>
      </div>

      {/* Preserved OrbitCarousel Effect — strictly for the 7 Primary Dashboards / Workspaces */}
      <OrbitCarousel
        items={orbitItems}
        activeIndex={safeIndex}
        onChangeIndex={setSelectedIndex}
        onPrimaryAction={(_, idx) => {
          const target = primaryAccounts[idx];
          if (target) onUseAccount(target);
        }}
        primaryActionLabel="Use Account"
        primaryActionDoneLabel="Ready"
        autoRotateMs={2000}
        ariaLabel="Primary 7 demo workspaces orbiting carousel"
        className="my-2"
      />

      {/* Separate, Plain Testing Accounts Section (NO Orbit effect, NO special styling) */}
      <div className="border-t border-[var(--color-border)] pt-3.5">
        <button
          type="button"
          onClick={() => setShowTestingAccounts((prev) => !prev)}
          aria-expanded={showTestingAccounts}
          className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-md border border-[var(--color-border)] bg-white px-3 py-2 text-left text-xs font-semibold text-[var(--color-navy)] hover:bg-[var(--color-offwhite)]"
        >
          <span>Testing Accounts ({testingAccounts.length})</span>
          {showTestingAccounts ? (
            <ChevronUp className="h-4 w-4 text-[var(--color-ink-muted)]" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-4 w-4 text-[var(--color-ink-muted)]" aria-hidden="true" />
          )}
        </button>

        {showTestingAccounts ? (
          <ul
            aria-label="Testing and secondary accounts"
            className="mt-2 max-h-[260px] divide-y divide-[var(--color-border)] overflow-y-auto rounded-md border border-[var(--color-border)] bg-white"
          >
            {testingAccounts.map((acct) => {
              const isSelected = normalizedActive === acct.email.toLowerCase();
              return (
                <li key={acct.email}>
                  <button
                    type="button"
                    onClick={() => onUseAccount(acct)}
                    className={cn(
                      'flex w-full cursor-pointer flex-wrap items-center justify-between gap-2 px-3 py-2 text-left text-xs hover:bg-[var(--color-offwhite)]',
                      isSelected ? 'bg-[var(--color-offwhite)] font-semibold' : ''
                    )}
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-[var(--color-navy)]">
                        {acct.roleLabel}
                      </p>
                      <p className="truncate text-[11px] text-[var(--color-ink-muted)]">
                        {acct.organizationHint}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <code className="hidden font-mono text-[10px] text-[var(--color-ink-muted)] sm:inline">
                        {acct.email}
                      </code>
                      <span className="rounded border border-[var(--color-border)] bg-[var(--color-offwhite)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--color-navy)]">
                        {acct.route}
                      </span>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : null}
      </div>

      <p className="text-[11px] text-[var(--color-ink-muted)]">
        Selecting an account only populates the sign-in form — every login undergoes full server-side verification and RBAC enforcement.
      </p>
    </section>
  );
}
