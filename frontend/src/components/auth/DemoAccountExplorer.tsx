import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  Ambulance,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  HeartPulse,
  Hospital,
  Layers,
  Mail,
  RadioTower,
  ShieldCheck,
  Stethoscope,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ComponentType, type TouchEvent } from 'react';
import {
  DEMO_ACCOUNTS_CATALOG,
  matchesWorkspaceAccount,
  type DemoAccountEntry,
} from '../../config/demo-accounts';
import { cn } from '../../lib/utils';
import type { WorkspaceType } from '../../types/auth';
import { WORKSPACE_CONTEXT_MAP, type WorkspaceContextMeta } from '../../utils/workspace-context';

export interface DemoAccountExplorerProps {
  selectedWorkspace: WorkspaceContextMeta | null;
  activeEmail: string;
  onUseAccount: (account: DemoAccountEntry) => void;
}

const WORKSPACE_ICONS: Record<WorkspaceType, ComponentType<{ className?: string }>> = {
  PATIENT: HeartPulse,
  DISPATCHER: RadioTower,
  AMBULANCE: Ambulance,
  HOSPITAL: Hospital,
  CLINICIAN: Stethoscope,
  ADMIN: ShieldCheck,
};

const WORKSPACE_CAPABILITIES: Record<WorkspaceType, ReadonlyArray<string>> = {
  PATIENT: ['Emergency Intake', 'Referral Tracking', 'Family Status', '112 / 108 Access'],
  DISPATCHER: ['Operations Board', 'Eligibility Check', 'Unit Assignment', 'Incident Escalation'],
  AMBULANCE: ['Shift Check-In', 'Mission Timeline', 'Crew Updates', 'Patient Handover'],
  HOSPITAL: ['Incoming Referrals', 'Capacity Verification', 'Bed Ledger', 'Arrival Coordination'],
  CLINICIAN: ['Clinical Review', 'Assessment Packets', 'Team Coordination', 'Handover Sign-Off'],
  ADMIN: ['User & RBAC Control', 'Audit Log Export', 'Governance Rules', 'Verification Oversight'],
};

function getWorkspaceLabel(account: DemoAccountEntry): string {
  if (account.route === '/select-workspace') {
    return 'Multi-Role';
  }
  const full = WORKSPACE_CONTEXT_MAP[account.workspace]?.label ?? account.workspace;
  return full.replace(/\s+Workspace$/i, '');
}

function getAccountCapabilities(account: DemoAccountEntry): ReadonlyArray<string> {
  if (account.additionalWorkspaces?.length) {
    return ['Workspace Switcher', 'Operations Board', 'Clinical Review', 'Handover Coordination'];
  }
  return WORKSPACE_CAPABILITIES[account.workspace] ?? [];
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
  const prefersReducedMotion = useReducedMotion();
  const touchStartXRef = useRef<number | null>(null);
  const [directoryOpen, setDirectoryOpen] = useState(false);

  const orderedAccounts = useMemo<ReadonlyArray<DemoAccountEntry>>(() => {
    if (!selectedWorkspace) return DEMO_ACCOUNTS_CATALOG;
    const matching = DEMO_ACCOUNTS_CATALOG.filter((acct) =>
      matchesWorkspaceAccount(acct, selectedWorkspace.type)
    );
    const others = DEMO_ACCOUNTS_CATALOG.filter(
      (acct) => !matchesWorkspaceAccount(acct, selectedWorkspace.type)
    );
    return [...matching, ...others];
  }, [selectedWorkspace]);

  const [selectedIndex, setSelectedIndex] = useState(0);

  // Keep selected index valid and focused on the workspace primary match when ?workspace changes
  useEffect(() => {
    if (!selectedWorkspace) {
      setSelectedIndex(0);
      return;
    }
    const idx = orderedAccounts.findIndex(
      (acct) => acct.workspace === selectedWorkspace.type && acct.isPrimary
    );
    setSelectedIndex(idx >= 0 ? idx : 0);
  }, [selectedWorkspace, orderedAccounts]);

  // Close directory modal on Escape
  useEffect(() => {
    if (!directoryOpen) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setDirectoryOpen(false);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [directoryOpen]);

  const total = orderedAccounts.length;
  const safeIndex = wrapIndex(selectedIndex, total);
  const selectedAccount = orderedAccounts[safeIndex] ?? orderedAccounts[0];
  if (!selectedAccount) return null;

  const isPopulatedInForm =
    activeEmail.trim().toLowerCase() === selectedAccount.email.toLowerCase();

  // Compute symmetrical slot offsets around the active centered card
  const carouselSlots = [-2, -1, 0, 1, 2].map((offset) => {
    const index = wrapIndex(safeIndex + offset, total);
    return { offset, index, account: orderedAccounts[index]! };
  });

  function stepBy(delta: number) {
    setSelectedIndex((prev) => wrapIndex(prev + delta, total));
  }

  function handleTouchStart(event: TouchEvent<HTMLDivElement>) {
    touchStartXRef.current = event.touches[0]?.clientX ?? null;
  }

  function handleTouchEnd(event: TouchEvent<HTMLDivElement>) {
    const startX = touchStartXRef.current;
    const endX = event.changedTouches[0]?.clientX ?? null;
    touchStartXRef.current = null;
    if (startX === null || endX === null) return;
    const delta = startX - endX;
    if (Math.abs(delta) > 36) {
      stepBy(delta > 0 ? 1 : -1);
    }
  }

  const SelectedIcon =
    selectedAccount.route === '/select-workspace'
      ? Layers
      : (WORKSPACE_ICONS[selectedAccount.workspace] ?? Users);
  const selectedCapabilities = getAccountCapabilities(selectedAccount);
  const selectedWorkspaceLabel = getWorkspaceLabel(selectedAccount);

  return (
    <section
      aria-label="Demo Accounts"
      className="flex min-w-0 flex-col justify-between rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-6 shadow-sm sm:p-7 lg:col-span-7"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-md)] border border-[var(--color-teal)]/25 bg-[var(--color-teal-soft)] text-[var(--color-teal-ink)]">
            <Users className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 className="text-xl font-bold tracking-tight text-[var(--color-navy)] sm:text-[1.35rem]">
              Demo Accounts
            </h2>
            <p className="mt-0.5 text-sm text-[var(--color-ink-muted)]">
              Explore available demo workspaces and select an account to continue.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setDirectoryOpen(true)}
          className="inline-flex min-h-[38px] shrink-0 cursor-pointer items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-offwhite)] px-3.5 py-2 text-xs font-bold text-[var(--color-navy)] transition-colors hover:border-[var(--color-navy)] hover:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-teal)]"
        >
          <span>View All Accounts</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      {/* Horizontal Account Carousel */}
      <div
        role="region"
        aria-roledescription="carousel"
        aria-label="Demo workspace accounts carousel"
        tabIndex={0}
        onKeyDown={(event) => {
          if (event.key === 'ArrowRight') {
            event.preventDefault();
            stepBy(1);
          } else if (event.key === 'ArrowLeft') {
            event.preventDefault();
            stepBy(-1);
          }
        }}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className="relative my-6 overflow-hidden rounded-[var(--radius-md)] border border-[var(--color-border)]/70 bg-[var(--color-offwhite)]/65 px-2 py-6 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-teal)] sm:px-3"
      >
        {/* Previous Arrow */}
        <button
          type="button"
          aria-label="Previous demo account"
          onClick={() => stepBy(-1)}
          className="absolute left-2 top-1/2 z-20 flex h-9 w-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-[var(--color-border)] bg-white text-[var(--color-navy)] shadow-sm transition-colors hover:border-[var(--color-navy)] hover:bg-[var(--color-offwhite)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-teal)] sm:left-3"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        </button>

        {/* Next Arrow */}
        <button
          type="button"
          aria-label="Next demo account"
          onClick={() => stepBy(1)}
          className="absolute right-2 top-1/2 z-20 flex h-9 w-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-[var(--color-border)] bg-white text-[var(--color-navy)] shadow-sm transition-colors hover:border-[var(--color-navy)] hover:bg-[var(--color-offwhite)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-teal)] sm:right-3"
        >
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </button>

        {/* Cards Track */}
        <div className="flex items-center justify-center gap-2.5 sm:gap-3.5">
          {carouselSlots.map(({ offset, index, account }) => {
            const isCenter = offset === 0;
            const isOuter = Math.abs(offset) === 2;
            const Icon =
              account.route === '/select-workspace'
                ? Layers
                : (WORKSPACE_ICONS[account.workspace] ?? Users);
            const wsLabel = getWorkspaceLabel(account);
            const isAccountReady =
              activeEmail.trim().toLowerCase() === account.email.toLowerCase();

            return (
              <motion.button
                key={`${account.email}-${offset}`}
                type="button"
                layout={!prefersReducedMotion}
                transition={{
                  duration: prefersReducedMotion ? 0.01 : 0.28,
                  ease: [0.22, 1, 0.36, 1],
                }}
                aria-label={`${account.roleLabel}, ${account.organizationHint}, ${wsLabel} workspace`}
                aria-pressed={isCenter}
                onClick={() => {
                  if (isCenter) {
                    onUseAccount(account);
                  } else {
                    setSelectedIndex(index);
                  }
                }}
                className={cn(
                  'relative flex shrink-0 cursor-pointer flex-col items-center rounded-[var(--radius-md)] border text-center transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-teal)]',
                  isCenter
                    ? 'z-10 min-h-[212px] w-[210px] justify-between border-[var(--color-teal)] bg-white p-5 shadow-md sm:w-[228px]'
                    : isOuter
                      ? 'hidden min-h-[160px] w-[112px] justify-center border-[var(--color-border)]/80 bg-white/65 p-3 opacity-60 hover:opacity-90 xl:flex'
                      : 'hidden min-h-[178px] w-[138px] justify-center border-[var(--color-border)] bg-white/85 p-3.5 opacity-80 hover:border-[var(--color-navy)]/35 hover:opacity-100 sm:flex md:w-[152px]'
                )}
              >
                {isCenter ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[var(--color-teal-soft)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--color-teal-ink)]">
                    <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                    {wsLabel}
                  </span>
                ) : null}

                <div
                  className={cn(
                    'flex items-center justify-center rounded-full border',
                    isCenter
                      ? 'mt-2 h-11 w-11 border-[var(--color-teal)]/35 bg-[var(--color-teal-soft)] text-[var(--color-teal-ink)]'
                      : 'h-9 w-9 border-[var(--color-border)] bg-[var(--color-offwhite)] text-[var(--color-navy)]'
                  )}
                >
                  <Icon className={isCenter ? 'h-5 w-5' : 'h-4 w-4'} aria-hidden="true" />
                </div>

                <div className="mt-2.5 min-w-0 w-full">
                  <p
                    className={cn(
                      'font-bold text-[var(--color-navy)]',
                      isCenter ? 'text-sm leading-snug' : 'truncate text-xs'
                    )}
                  >
                    {account.roleLabel}
                  </p>
                  <p className="mt-0.5 truncate text-[11px] text-[var(--color-ink-muted)]">
                    {account.organizationHint}
                  </p>
                </div>

                {isCenter ? (
                  <span
                    className={cn(
                      'mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-[var(--radius-sm)] px-3 py-1.5 text-xs font-bold transition-colors',
                      isAccountReady
                        ? 'bg-[var(--color-teal)] text-[#041422]'
                        : 'bg-[var(--color-navy)] text-white'
                    )}
                  >
                    {isAccountReady ? (
                      <>
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Selected</span>
                      </>
                    ) : (
                      <>
                        <span>Use This Account</span>
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </>
                    )}
                  </span>
                ) : (
                  <span className="mt-2 rounded bg-[var(--color-offwhite)] px-2 py-0.5 font-mono text-[10px] font-medium text-[var(--color-ink-muted)]">
                    {wsLabel}
                  </span>
                )}
              </motion.button>
            );
          })}
        </div>

        {/* Position indicator */}
        <p className="mt-4 text-center text-xs font-medium text-[var(--color-ink-muted)]">
          Account <strong className="text-[var(--color-navy)]">{safeIndex + 1}</strong> of{' '}
          <strong className="text-[var(--color-navy)]">{total}</strong> · Swipe, use arrows, or
          click any card
        </p>
      </div>

      {/* Dynamic Account Details Panel */}
      <div
        aria-live="polite"
        className="rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-offwhite)]/60 p-4 sm:p-5"
      >
        <div className="grid gap-4 md:grid-cols-[minmax(0,0.95fr)_minmax(0,1.25fr)_minmax(0,1fr)] md:items-start">
          {/* Section A — Account Identity */}
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[var(--color-teal)]/30 bg-[var(--color-teal-soft)] text-[var(--color-teal-ink)]">
              <SelectedIcon className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold leading-snug text-[var(--color-navy)]">
                {selectedAccount.roleLabel}
              </p>
              <p className="mt-0.5 text-xs text-[var(--color-ink-muted)]">
                {selectedAccount.organizationHint}
              </p>
            </div>
          </div>

          {/* Section B — Account Information */}
          <dl className="space-y-2 border-t border-[var(--color-border)] pt-3 text-xs md:border-l md:border-t-0 md:pl-4 md:pt-0">
            <div className="flex items-start gap-2">
              <Mail className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--color-ink-muted)]" aria-hidden="true" />
              <div className="min-w-0">
                <dt className="text-[10px] font-bold uppercase tracking-wider text-[var(--color-ink-muted)]">
                  Email
                </dt>
                <dd className="break-all font-mono font-semibold text-[var(--color-teal-ink)]">
                  {selectedAccount.email}
                </dd>
              </div>
            </div>
            <div className="flex items-start gap-2">
              <Building2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--color-ink-muted)]" aria-hidden="true" />
              <div className="min-w-0">
                <dt className="text-[10px] font-bold uppercase tracking-wider text-[var(--color-ink-muted)]">
                  Workspace &amp; Route
                </dt>
                <dd className="mt-0.5 flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex rounded-full bg-[var(--color-teal-soft)] px-2 py-0.5 text-[11px] font-bold text-[var(--color-teal-ink)]">
                    {selectedWorkspaceLabel}
                  </span>
                  <code className="rounded border border-[var(--color-border)] bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--color-navy)]">
                    {selectedAccount.route}
                  </code>
                </dd>
              </div>
            </div>
          </dl>

          {/* Section C — Capabilities */}
          <div className="border-t border-[var(--color-border)] pt-3 md:border-l md:border-t-0 md:pl-4 md:pt-0">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--color-ink-muted)]">
              Workspace Access
            </p>
            <ul className="mt-1.5 space-y-1">
              {selectedCapabilities.map((cap) => (
                <li
                  key={cap}
                  className="flex items-center gap-1.5 text-xs font-medium text-[var(--color-ink)]"
                >
                  <Check className="h-3.5 w-3.5 shrink-0 text-[var(--color-teal-ink)]" aria-hidden="true" />
                  <span>{cap}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Footer Action Bar */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--color-border)] pt-3.5">
          <p className="text-xs text-[var(--color-ink-muted)]">
            Populates the sign-in form for review — never bypasses server-side authentication.
          </p>
          <button
            type="button"
            onClick={() => onUseAccount(selectedAccount)}
            className={cn(
              'inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-[var(--radius-md)] px-4 py-2 text-xs font-bold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-teal)]',
              isPopulatedInForm
                ? 'bg-[var(--color-teal)] text-[#041422]'
                : 'bg-[var(--color-navy)] text-white hover:bg-[var(--color-slate)]'
            )}
          >
            {isPopulatedInForm ? (
              <>
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                <span>Credentials Ready</span>
              </>
            ) : (
              <>
                <span>Use This Account</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </>
            )}
          </button>
        </div>
      </div>

      {/* View All Accounts Modal Directory */}
      <AnimatePresence>
        {directoryOpen ? (
          <motion.div
            key="demo-accounts-directory-backdrop"
            initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0 }}
            transition={{ duration: prefersReducedMotion ? 0.01 : 0.18 }}
            role="dialog"
            aria-modal="true"
            aria-label="All 19 Demo Accounts"
            onClick={() => setDirectoryOpen(false)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--color-navy)]/50 p-4 backdrop-blur-[2px]"
          >
            <motion.div
              initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, scale: 0.97, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.98, y: 6 }}
              transition={{ duration: prefersReducedMotion ? 0.01 : 0.2 }}
              onClick={(event) => event.stopPropagation()}
              className="flex max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-white shadow-xl"
            >
              <div className="flex items-center justify-between border-b border-[var(--color-border)] px-5 py-4">
                <div>
                  <h3 className="text-lg font-bold text-[var(--color-navy)]">
                    All {total} Demo Accounts
                  </h3>
                  <p className="text-xs text-[var(--color-ink-muted)]">
                    Select any account to focus it in the carousel and update the details panel.
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Close account directory"
                  onClick={() => setDirectoryOpen(false)}
                  className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-[var(--color-border)] text-[var(--color-navy)] hover:bg-[var(--color-offwhite)]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <div className="overflow-y-auto p-4">
                <ul className="divide-y divide-[var(--color-border)] rounded-[var(--radius-md)] border border-[var(--color-border)]">
                  {orderedAccounts.map((acct, idx) => {
                    const Icon =
                      acct.route === '/select-workspace'
                        ? Layers
                        : (WORKSPACE_ICONS[acct.workspace] ?? Users);
                    const isSelected = idx === safeIndex;
                    return (
                      <li key={acct.email}>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedIndex(idx);
                            setDirectoryOpen(false);
                          }}
                          className={cn(
                            'flex w-full cursor-pointer flex-wrap items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-[var(--color-offwhite)] sm:flex-nowrap',
                            isSelected ? 'bg-[var(--color-teal-soft)]/50' : 'bg-white'
                          )}
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--color-border)] bg-[var(--color-offwhite)] text-[var(--color-navy)]">
                              <Icon className="h-4 w-4" aria-hidden="true" />
                            </span>
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold text-[var(--color-navy)]">
                                {acct.roleLabel}
                              </p>
                              <p className="truncate text-xs text-[var(--color-ink-muted)]">
                                {acct.organizationHint}
                              </p>
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-2.5 pl-11 sm:pl-0">
                            <code className="hidden font-mono text-xs text-[var(--color-teal-ink)] md:inline">
                              {acct.email}
                            </code>
                            <span className="rounded bg-[var(--color-offwhite)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--color-navy)]">
                              {acct.route}
                            </span>
                            {isSelected ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--color-teal)] px-2 py-0.5 text-[10px] font-bold text-[#041422]">
                                <Check className="h-3 w-3" aria-hidden="true" />
                                Active
                              </span>
                            ) : null}
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </motion.div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </section>
  );
}
