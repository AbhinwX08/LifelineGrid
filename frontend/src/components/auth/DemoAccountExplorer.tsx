import {
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  DEMO_ACCOUNTS_CATALOG,
  type DemoAccountEntry,
} from '../../config/demo-accounts';
import { cn } from '../../lib/utils';
import type { WorkspaceContextMeta } from '../../utils/workspace-context';
import { AccountDetailsPanel } from './AccountDetailsPanel';
import { getRoleVisual } from './role-mascot-config';

export interface DemoAccountExplorerProps {
  selectedWorkspace: WorkspaceContextMeta | null;
  activeEmail: string;
  openingEmail?: string | null;
  oneClickDemoSupported?: boolean;
  authorizedWorkspaces?: ReadonlyArray<string>;
  demoQuickFillEnabled?: boolean;
  onUseAccount: (account: DemoAccountEntry) => void;
}

export function DemoAccountExplorer({
  selectedWorkspace,
  activeEmail,
  openingEmail = null,
  oneClickDemoSupported = false,
  authorizedWorkspaces = [],
  demoQuickFillEnabled = true,
  onUseAccount,
}: DemoAccountExplorerProps) {
  const [showTestingAccounts, setShowTestingAccounts] = useState(false);
  const [testingFilter, setTestingFilter] = useState('');

  const primaryAccounts = useMemo<ReadonlyArray<DemoAccountEntry>>(
    () => DEMO_ACCOUNTS_CATALOG.filter((acct) => acct.isPrimary),
    []
  );

  const testingAccounts = useMemo<ReadonlyArray<DemoAccountEntry>>(
    () => {
      const rest = DEMO_ACCOUNTS_CATALOG.filter((acct) => !acct.isPrimary);
      // Surface multi-role and Metro/assigned ambulance crew accounts (incl. AMB-M4) first
      const multi = rest.filter((a) => a.route === '/select-workspace');
      const m4 = rest.filter((a) => a.email === 'crew.m4@demo.lifeline.test');
      const otherCrew = rest.filter(
        (a) => a.workspace === 'AMBULANCE' && a.email !== 'crew.m4@demo.lifeline.test'
      );
      const others = rest.filter(
        (a) => a.route !== '/select-workspace' && a.workspace !== 'AMBULANCE'
      );
      return [...multi, ...m4, ...otherCrew, ...others];
    },
    []
  );

  const filteredTestingAccounts = useMemo<ReadonlyArray<DemoAccountEntry>>(() => {
    const q = testingFilter.trim().toLowerCase();
    if (!q) return testingAccounts;
    return testingAccounts.filter(
      (acct) =>
        acct.roleLabel.toLowerCase().includes(q) ||
        acct.email.toLowerCase().includes(q) ||
        acct.organizationHint.toLowerCase().includes(q) ||
        acct.route.toLowerCase().includes(q)
    );
  }, [testingAccounts, testingFilter]);

  const [selectedEmail, setSelectedEmail] = useState<string>(
    primaryAccounts[0]?.email ?? 'patient.kiran@demo.lifeline.test'
  );

  useEffect(() => {
    if (!selectedWorkspace) return;
    const match = primaryAccounts.find(
      (acct) => acct.workspace === selectedWorkspace.type && acct.isPrimary
    );
    if (match) setSelectedEmail(match.email);
  }, [selectedWorkspace, primaryAccounts]);

  const selectedAccount =
    primaryAccounts.find((a) => a.email === selectedEmail) ?? primaryAccounts[0];
  const selectedVisual = selectedAccount ? getRoleVisual(selectedAccount) : null;
  const normalizedActive = activeEmail.trim().toLowerCase();

  return (
    <section
      aria-label="Choose Your Workspace"
      className="flex min-w-0 flex-col justify-center gap-3.5 bg-gradient-to-br from-[#f6f4fc] via-[#f2effb] to-[#ebe7f7] px-4 py-6 sm:px-6 lg:px-6 lg:py-6 xl:px-8"
    >
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold tracking-tight text-[#20243a] sm:text-xl">
            Choose Your Workspace
          </h2>
          <p className="mt-0.5 text-xs text-[#697083] sm:text-[13px]">
            Explore the LifelineGrid ecosystem through its operational workspaces.
          </p>
        </div>
        <span className="rounded-full border border-[#e2dcf0] bg-white/90 px-2.5 py-0.5 text-[11px] font-semibold text-[#50359a]">
          {primaryAccounts.length} Primary Demo Workspaces
        </span>
      </div>

      {/* Unified Right-Panel Bento Grid (6-col symmetrical 3×2 for all 6 primary dashboards) */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-6">
        {primaryAccounts.map((account) => {
          const visual = getRoleVisual(account);
          if (!visual) return null;
          const isSelected = selectedAccount?.email === account.email;
          const isReady = normalizedActive === account.email.toLowerCase();

          return (
            <div
              key={account.email}
              role="button"
              tabIndex={0}
              aria-pressed={isSelected}
              onClick={() => {
                setSelectedEmail(account.email);
                onUseAccount(account);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setSelectedEmail(account.email);
                  onUseAccount(account);
                }
              }}
              className={cn(
                'group relative flex cursor-pointer flex-col justify-between overflow-hidden rounded-2xl border p-3.5 text-left transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7652c8] focus-visible:ring-offset-2 motion-reduce:transition-none',
                visual.compact ? 'min-h-[196px]' : 'min-h-[172px]',
                visual.spanClass,
                isSelected
                  ? '-translate-y-0.5 shadow-[0_14px_28px_-16px_rgba(32,36,58,0.28)]'
                  : 'border-white/80 shadow-[0_6px_18px_-14px_rgba(32,36,58,0.18)] hover:-translate-y-0.5 hover:shadow-[0_12px_24px_-16px_rgba(32,36,58,0.24)]'
              )}
              style={{
                background: visual.cardBg,
                borderColor: isSelected ? visual.borderActive : undefined,
                boxShadow: isSelected
                  ? `0 0 0 2px ${visual.borderActive}33, 0 16px 30px -16px rgba(32,36,58,0.26)`
                  : undefined,
              }}
            >
              {/* Subtle Role Pill + Selected Indicator */}
              <div className="relative z-10 flex items-center justify-between gap-2">
                <span
                  className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold"
                  style={{ backgroundColor: visual.pillBg, color: visual.pillText }}
                >
                  {visual.badgeLabel}
                </span>
                {isSelected ? (
                  <span
                    className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-white"
                    style={{ backgroundColor: visual.borderActive }}
                    aria-label="Selected"
                  >
                    <Check className="h-3 w-3" aria-hidden="true" />
                  </span>
                ) : null}
              </div>

              {/* Content + 3D Mascot */}
              {visual.compact ? (
                <div className="relative z-10 mt-1.5 flex flex-1 flex-col justify-between gap-2">
                  <div>
                    <h3 className="text-[13px] font-extrabold leading-tight text-[#20243a]">
                      {visual.headline}
                    </h3>
                    <p className="mt-1 text-[10.5px] leading-snug text-[#535a6e]">
                      {visual.description}
                    </p>
                  </div>
                  <div className="flex justify-center">
                    <img
                      src={visual.mascotSrc}
                      alt={visual.mascotAlt}
                      loading="lazy"
                      className="h-[88px] w-[88px] rounded-2xl object-cover shadow-xs transition-transform duration-200 group-hover:scale-105 motion-reduce:transition-none xl:h-[96px] xl:w-[96px]"
                    />
                  </div>
                </div>
              ) : (
                <div className="relative z-10 mt-1.5 grid flex-1 grid-cols-[minmax(0,1.12fr)_minmax(0,0.88fr)] items-center gap-2">
                  <div className="min-w-0">
                    <h3 className="text-[15px] font-extrabold leading-tight text-[#20243a]">
                      {visual.headline}
                    </h3>
                    <p className="mt-1 text-[11px] leading-snug text-[#535a6e]">
                      {visual.description}
                    </p>
                    <ul className="mt-2 space-y-0.5">
                      {visual.capabilities.map((cap) => (
                        <li
                          key={cap}
                          className="flex items-center gap-1.5 text-[10.5px] font-semibold text-[#33394e]"
                        >
                          <span
                            className="flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full"
                            style={{ backgroundColor: visual.checkBg, color: visual.checkText }}
                          >
                            <Check className="h-2.5 w-2.5" aria-hidden="true" />
                          </span>
                          <span className="truncate">{cap}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="flex items-end justify-end">
                    <img
                      src={visual.mascot3dSrc ?? visual.mascotSrc}
                      alt={visual.mascotAlt}
                      loading="lazy"
                      onError={(e) => {
                        if (e.currentTarget.src.endsWith(visual.mascotSrc)) return;
                        e.currentTarget.src = visual.mascotSrc;
                      }}
                      className={cn(
                        'h-[104px] w-[104px] transition-transform duration-200 group-hover:scale-105 motion-reduce:transition-none xl:h-[116px] xl:w-[116px]',
                        visual.mascot3dSrc
                          ? 'object-contain drop-shadow-[0_10px_14px_rgba(28,77,156,0.18)]'
                          : 'rounded-2xl object-cover shadow-xs'
                      )}
                    />
                  </div>
                </div>
              )}

              {/* Card Action Button */}
              <div className="relative z-10 mt-2.5">
                <span
                  className="inline-flex min-h-[30px] items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1 text-[10.5px] font-bold text-white shadow-xs transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transition-none"
                  style={{ backgroundColor: visual.ctaBg }}
                >
                  <span>
                    {openingEmail === account.email
                      ? 'Opening…'
                      : authorizedWorkspaces.includes(account.workspace) || oneClickDemoSupported
                        ? 'Open Dashboard'
                        : isReady
                          ? 'Email Filled'
                          : demoQuickFillEnabled
                            ? visual.compact
                              ? 'Fill Email'
                              : 'Select Workspace'
                            : 'Sign In Required'}
                  </span>
                  <ArrowRight className="h-3 w-3 shrink-0" aria-hidden="true" />
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Expanded Selected Account Details Panel */}
      {selectedAccount && selectedVisual ? (
        <AccountDetailsPanel
          account={selectedAccount}
          visual={selectedVisual}
          isPopulatedInForm={normalizedActive === selectedAccount.email.toLowerCase()}
          isOpening={openingEmail === selectedAccount.email}
          oneClickDemoSupported={oneClickDemoSupported}
          isAuthorizedSession={authorizedWorkspaces.includes(selectedAccount.workspace)}
          demoQuickFillEnabled={demoQuickFillEnabled}
          onUseAccount={(acct) => {
            onUseAccount(acct);
          }}
        />
      ) : null}

      {/* Separate, Plain Testing Accounts Section (NO mascots, NO pastel cards, NO animation) */}
      <div className="mt-1 border-t border-[#ded9ec] pt-3">
        <button
          type="button"
          onClick={() => setShowTestingAccounts((prev) => !prev)}
          aria-expanded={showTestingAccounts}
          className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg border border-[#d6d2e2] bg-white px-3.5 py-2 text-left text-xs font-semibold text-[#20243a] hover:bg-[#faf9fd]"
        >
          <span className="flex flex-wrap items-center gap-2">
            <span>Testing Accounts ({testingAccounts.length})</span>
            <span className="text-[10.5px] font-normal text-[#697083]">
              Includes AMB-M4, secondary crews &amp; Multi-Role
            </span>
          </span>
          {showTestingAccounts ? (
            <ChevronUp className="h-4 w-4 text-[#697083]" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-4 w-4 text-[#697083]" aria-hidden="true" />
          )}
        </button>

        {showTestingAccounts ? (
          <div className="mt-2 space-y-2">
            <input
              type="search"
              aria-label="Filter testing accounts"
              value={testingFilter}
              onChange={(e) => setTestingFilter(e.target.value)}
              placeholder="Filter by vehicle (e.g. AMB-M4), role, hospital, or email..."
              className="w-full rounded-lg border border-[#d6d2e2] bg-white px-3 py-1.5 text-xs text-[#20243a] placeholder:text-[#7c8396] focus:border-[#7652c8] focus:outline-none"
            />
            <ul
              aria-label="Testing and secondary accounts"
              className="max-h-[300px] divide-y divide-[#e8e4f0] overflow-y-auto rounded-lg border border-[#d6d2e2] bg-white"
            >
              {filteredTestingAccounts.length === 0 ? (
                <li className="px-3.5 py-3 text-xs text-[#697083]">
                  No testing accounts match &ldquo;{testingFilter}&rdquo;.
                </li>
              ) : filteredTestingAccounts.map((acct) => {
              const isReady = normalizedActive === acct.email.toLowerCase();
              const isMultiRole = acct.route === '/select-workspace';
              return (
                <li key={acct.email}>
                  <button
                    type="button"
                    onClick={() => onUseAccount(acct)}
                    className={cn(
                      'flex w-full cursor-pointer flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-left text-xs transition-colors hover:bg-[#f6f4fc]',
                      isReady ? 'bg-[#f6f4fc] font-semibold' : '',
                      isMultiRole ? 'bg-[#f5f3fe]' : ''
                    )}
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="truncate font-medium text-[#20243a]">
                          {isMultiRole ? 'Switch Workspaces' : acct.roleLabel}
                        </p>
                        {isMultiRole ? (
                          <span className="rounded-full bg-[#dad9f9] px-2 py-0.5 text-[10px] font-bold text-[#3b327f]">
                            Multi-Role
                          </span>
                        ) : null}
                      </div>
                      <p className="truncate text-[11px] text-[#697083]">
                        {isMultiRole
                          ? 'Coordinate across Dispatcher & Clinician roles.'
                          : acct.organizationHint}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <code className="hidden font-mono text-[10px] text-[#697083] sm:inline">
                        {acct.email}
                      </code>
                      <span className="rounded border border-[#e8e4f0] bg-[#f6f4fc] px-1.5 py-0.5 font-mono text-[10px] text-[#20243a]">
                        {acct.route}
                      </span>
                    </div>
                  </button>
                </li>
              );
            })}
            </ul>
          </div>
        ) : null}
      </div>
    </section>
  );
}
