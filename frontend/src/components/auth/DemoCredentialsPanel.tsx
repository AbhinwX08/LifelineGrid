import {
  Building2,
  Check,
  Copy,
  ExternalLink,
  Filter,
  LogIn,
  Search,
  ShieldAlert,
  Truck,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { DEMO_ACCOUNTS_CATALOG } from '../../config/demo-accounts';
import { apiGet } from '../../services/http-client';
import type { AuthUser, WorkspaceType } from '../../types/auth';

export interface DemoDirectoryAccount {
  email: string;
  displayName: string;
  primaryRole: string;
  workspaceType: WorkspaceType;
  allWorkspaces: WorkspaceType[];
  subRole: string | null;
  organizationName: string | null;
  organizationCode: string | null;
  hospitalFacilityCode: string | null;
  hospitalName: string | null;
  ambulanceId: string | null;
  ambulanceCode: string | null;
  ambulanceType: string | null;
  ambulanceStatus: string | null;
  route: string;
  isPrimary: boolean;
  demoPassword: string | null;
}

interface DemoDirectoryResponse {
  totalAccounts: number;
  totalHospitals: number;
  totalAmbulances: number;
  totalWorkspaces: number;
  demoPasswordConfigured: boolean;
  accounts: DemoDirectoryAccount[];
}

const WORKSPACE_GROUP_META: Readonly<
  Record<WorkspaceType | 'MULTI', { title: string; assistant: string; order: number; badgeClass: string }>
> = {
  PATIENT: {
    title: 'Patient Workspaces',
    assistant: 'MIRA',
    order: 1,
    badgeClass: 'bg-[#f1ecfc] text-[#4c2e9c] border-[#d8ccf6]',
  },
  DISPATCHER: {
    title: 'Dispatcher Workspaces',
    assistant: 'VECTOR',
    order: 2,
    badgeClass: 'bg-[#e7f6f1] text-[#0b6851] border-[#bde4d7]',
  },
  AMBULANCE: {
    title: 'Ambulance Crew & Fleet Units',
    assistant: 'RELAY',
    order: 3,
    badgeClass: 'bg-[#fdf1e6] text-[#9b4a0d] border-[#f2d0b0]',
  },
  HOSPITAL: {
    title: 'Hospital Emergency Desks',
    assistant: 'HAVEN',
    order: 4,
    badgeClass: 'bg-[#e8f0fc] text-[#1f4d91] border-[#c3d7f6]',
  },
  CLINICIAN: {
    title: 'Clinician Workspaces',
    assistant: 'CLARITY',
    order: 5,
    badgeClass: 'bg-[#e8f7f5] text-[#0b6a65] border-[#bae3de]',
  },
  ADMIN: {
    title: 'Platform Governance & Admin',
    assistant: 'SENTINEL',
    order: 6,
    badgeClass: 'bg-[#f1eefb] text-[#443188] border-[#d7cef3]',
  },
  MULTI: {
    title: 'Multi-Role Workspaces',
    assistant: 'MULTI',
    order: 7,
    badgeClass: 'bg-[#eef2f6] text-[#2c3f57] border-[#cfd9e5]',
  },
};

const ROLE_SUMMARY: Readonly<Record<string, string>> = {
  PATIENT: 'Emergency intake, live mission tracking, family status tokens & nearby hospitals.',
  DISPATCHER: 'Incident queue, 8-gate ambulance allocation, Coverage Guard & live map.',
  AMBULANCE: 'Vehicle-bound RELAY cockpit, shift check-in, mission transitions & handover.',
  HOSPITAL: 'Incoming referrals, bed ledger, accept/decline/clarify & handover acknowledgement.',
  CLINICIAN: 'Affiliated referral packets, clinical review, notes & encounter workflows.',
  ADMIN: 'Command Centre KPIs, governance, audit export, case timeline & event health.',
};

function buildFallbackCatalog(envDisplayPassword: string): DemoDirectoryResponse {
  const accounts: DemoDirectoryAccount[] = DEMO_ACCOUNTS_CATALOG.map((item) => ({
    email: item.email,
    displayName: item.roleLabel,
    primaryRole: item.workspace === 'AMBULANCE' ? 'AMBULANCE_CREW' : item.workspace,
    workspaceType: item.workspace,
    allWorkspaces: item.additionalWorkspaces
      ? [item.workspace, ...item.additionalWorkspaces]
      : [item.workspace],
    subRole: item.roleLabel,
    organizationName: item.organizationHint,
    organizationCode: null,
    hospitalFacilityCode: item.workspace === 'HOSPITAL' ? item.route.split('/').pop() ?? null : null,
    hospitalName: item.workspace === 'HOSPITAL' ? item.organizationHint : null,
    ambulanceId: null,
    ambulanceCode: null,
    ambulanceType: null,
    ambulanceStatus: null,
    route: item.route,
    isPrimary: Boolean(item.isPrimary),
    demoPassword: envDisplayPassword || null,
  }));

  const hospSet = new Set(accounts.map((a) => a.hospitalFacilityCode).filter(Boolean));
  const wsSet = new Set(accounts.flatMap((a) => a.allWorkspaces));
  return {
    totalAccounts: accounts.length,
    totalHospitals: hospSet.size,
    totalAmbulances: 0,
    totalWorkspaces: wsSet.size,
    demoPasswordConfigured: Boolean(envDisplayPassword),
    accounts,
  };
}

interface DemoCredentialsPanelProps {
  visible: boolean;
  oneClickDemoSupported: boolean;
  openingEmail: string | null;
  currentUser: AuthUser | null;
  onFillCredentials: (email: string, password: string, route?: string) => void;
  onDirectDemoLogin: (account: DemoDirectoryAccount) => void;
  onOpenAuthorizedDashboard: (account: DemoDirectoryAccount) => void;
}

/**
 * Complete, database-synced DEMO ACCESS CENTER for synthetic demonstration environments.
 *
 * Security boundaries:
 * - Hydrates live from `GET /api/v1/auth/demo-accounts`, which strictly fails closed (403)
 *   outside explicitly configured synthetic demo environments (`ALLOW_DEMO_LOGIN=true` or non-prod).
 * - Displays ONLY synthetic `@demo.lifeline.test` accounts inside `is_demo = TRUE` tenants.
 * - Never exposes DB credentials, JWT secrets, API keys, SMTP, or real user passwords.
 */
export function DemoCredentialsPanel({
  visible,
  oneClickDemoSupported,
  openingEmail,
  currentUser,
  onFillCredentials,
  onDirectDemoLogin,
  onOpenAuthorizedDashboard,
}: DemoCredentialsPanelProps) {
  const envDisplayPassword = (import.meta.env.VITE_DEMO_DISPLAY_PASSWORD || '').trim();
  const [directory, setDirectory] = useState<DemoDirectoryResponse | null>(null);
  const [loadSource, setLoadSource] = useState<'loading' | 'live' | 'fallback'>('loading');
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'ALL' | WorkspaceType | 'MULTI'>('ALL');
  const [orgFilter, setOrgFilter] = useState<string>('ALL');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    const controller = new AbortController();
    setLoadSource('loading');
    apiGet<DemoDirectoryResponse>('/auth/demo-accounts', controller.signal)
      .then((res) => {
        if (res.data && Array.isArray(res.data.accounts) && res.data.accounts.length > 0) {
          setDirectory(res.data);
          setLoadSource('live');
        } else {
          setDirectory(buildFallbackCatalog(envDisplayPassword));
          setLoadSource('fallback');
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setDirectory(buildFallbackCatalog(envDisplayPassword));
          setLoadSource('fallback');
        }
      });
    return () => controller.abort();
  }, [visible, envDisplayPassword]);

  const accounts = directory?.accounts ?? [];

  const organizations = useMemo(() => {
    const set = new Set<string>();
    for (const acct of accounts) {
      const org = acct.hospitalName || acct.organizationName;
      if (org) set.add(org);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [accounts]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return accounts.filter((acct) => {
      const isMulti = acct.allWorkspaces.length > 1;
      if (roleFilter === 'MULTI' && !isMulti) return false;
      if (roleFilter !== 'ALL' && roleFilter !== 'MULTI' && !acct.allWorkspaces.includes(roleFilter)) {
        return false;
      }
      const orgLabel = acct.hospitalName || acct.organizationName || '';
      if (orgFilter !== 'ALL' && orgLabel !== orgFilter) return false;
      if (!q) return true;
      return (
        acct.email.toLowerCase().includes(q) ||
        acct.displayName.toLowerCase().includes(q) ||
        (acct.subRole ?? '').toLowerCase().includes(q) ||
        (acct.hospitalName ?? '').toLowerCase().includes(q) ||
        (acct.hospitalFacilityCode ?? '').toLowerCase().includes(q) ||
        (acct.organizationName ?? '').toLowerCase().includes(q) ||
        (acct.ambulanceCode ?? '').toLowerCase().includes(q) ||
        (acct.ambulanceType ?? '').toLowerCase().includes(q) ||
        acct.route.toLowerCase().includes(q)
      );
    });
  }, [accounts, search, roleFilter, orgFilter]);

  const grouped = useMemo(() => {
    const map = new Map<WorkspaceType | 'MULTI', DemoDirectoryAccount[]>();
    for (const acct of filtered) {
      const groupKey: WorkspaceType | 'MULTI' =
        acct.allWorkspaces.length > 1 ? 'MULTI' : acct.workspaceType;
      const list = map.get(groupKey) ?? [];
      list.push(acct);
      map.set(groupKey, list);
    }
    return Array.from(map.entries()).sort(
      (a, b) => WORKSPACE_GROUP_META[a[0]].order - WORKSPACE_GROUP_META[b[0]].order
    );
  }, [filtered]);

  if (!visible) return null;

  async function handleCopy(key: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1500);
    } catch {
      // Clipboard API unavailable — text stays selectable
    }
  }

  const hasActiveFilters = search.trim().length > 0 || roleFilter !== 'ALL' || orgFilter !== 'ALL';

  return (
    <section
      id="demo-access-center"
      aria-label="Demo Access Center"
      data-testid="demo-credentials-panel"
      className="w-full border-t border-[#e0d8f2] bg-[#f7f4fc] px-5 py-10 sm:px-8 lg:px-12"
    >
      <div className="mx-auto max-w-[1440px]">
        {/* Header & Live Counts */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-3xl">
            <p className="font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-[#5b3dad]">
              DEMO ACCESS CENTER · {loadSource === 'live' ? 'SYNCED WITH LIVE DATABASE' : loadSource === 'loading' ? 'LOADING INVENTORY…' : 'STATIC FALLBACK'}
            </p>
            <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-[#161c2d] sm:text-3xl">
              Complete Synthetic Demo Accounts & Credentials
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-[#4f586e]">
              Every active synthetic account seeded in this environment — including every hospital facility desk, every ambulance unit, and every role workspace. No emails or passwords are truncated.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              { label: 'Demo Accounts', value: directory?.totalAccounts ?? accounts.length },
              { label: 'Workspaces', value: directory?.totalWorkspaces ?? 6 },
              { label: 'Hospitals', value: directory?.totalHospitals ?? 0 },
              { label: 'Ambulance Units', value: directory?.totalAmbulances ?? 0 },
            ].map((stat) => (
              <div
                key={stat.label}
                className="rounded-xl border border-[#dcd3f1] bg-white px-3.5 py-2 text-center shadow-2xs"
              >
                <p className="font-mono text-lg font-extrabold leading-none text-[#3d2580]">
                  {stat.value}
                </p>
                <p className="mt-1 text-[10px] font-semibold uppercase tracking-wider text-[#626b82]">
                  {stat.label}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* Synthetic Warning */}
        <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-[#e3b56c]/60 bg-[#fff8ea] px-4 py-3 text-xs leading-relaxed text-[#7c4a03]">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            <strong>Synthetic demonstration environment only.</strong> All accounts below belong strictly to isolated demo tenants (`@demo.lifeline.test`). Never enter real patient information or rely on this system for live emergency dispatch. Database credentials, JWT secrets, and API keys are never exposed.
          </span>
        </div>

        {/* Search & Filters */}
        <div className="mt-5 grid gap-3 rounded-2xl border border-[#dfd8f0] bg-white p-4 shadow-2xs md:grid-cols-[1fr_210px_240px_auto]">
          <label className="relative flex items-center">
            <span className="sr-only">Search demo accounts</span>
            <Search className="pointer-events-none absolute left-3 h-4 w-4 text-[#6d7488]" aria-hidden="true" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search email, hospital name, facility code, or ambulance unit…"
              data-testid="demo-access-search"
              className="min-h-[42px] w-full rounded-xl border border-[#d6d0e6] bg-[#faf9fd] pl-9 pr-3 text-sm text-[#1a2033] outline-none focus:border-[#5b3dad] focus:bg-white focus:ring-2 focus:ring-[#5b3dad]/20"
            />
          </label>

          <label className="flex items-center gap-2">
            <Filter className="h-4 w-4 shrink-0 text-[#6d7488]" aria-hidden="true" />
            <span className="sr-only">Filter by role</span>
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value as 'ALL' | WorkspaceType | 'MULTI')}
              data-testid="demo-access-role-filter"
              className="min-h-[42px] w-full rounded-xl border border-[#d6d0e6] bg-[#faf9fd] px-3 text-sm font-medium text-[#1a2033] outline-none focus:border-[#5b3dad] focus:bg-white"
            >
              <option value="ALL">All Roles / Workspaces</option>
              <option value="PATIENT">Patient (MIRA)</option>
              <option value="DISPATCHER">Dispatcher (VECTOR)</option>
              <option value="AMBULANCE">Ambulance Crew (RELAY)</option>
              <option value="HOSPITAL">Hospital (HAVEN)</option>
              <option value="CLINICIAN">Clinician (CLARITY)</option>
              <option value="ADMIN">Admin (SENTINEL)</option>
              <option value="MULTI">Multi-Role</option>
            </select>
          </label>

          <label className="flex items-center">
            <span className="sr-only">Filter by organization</span>
            <select
              value={orgFilter}
              onChange={(e) => setOrgFilter(e.target.value)}
              data-testid="demo-access-org-filter"
              className="min-h-[42px] w-full rounded-xl border border-[#d6d0e6] bg-[#faf9fd] px-3 text-sm font-medium text-[#1a2033] outline-none focus:border-[#5b3dad] focus:bg-white"
            >
              <option value="ALL">All Organizations ({organizations.length})</option>
              {organizations.map((org) => (
                <option key={org} value={org}>
                  {org}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            disabled={!hasActiveFilters}
            onClick={() => {
              setSearch('');
              setRoleFilter('ALL');
              setOrgFilter('ALL');
            }}
            className="inline-flex min-h-[42px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[#d6d0e6] bg-white px-3.5 text-xs font-bold text-[#3f2b7a] hover:bg-[#f2eefb] disabled:cursor-not-allowed disabled:opacity-45"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Reset</span>
          </button>
        </div>

        <p className="mt-3 text-xs font-medium text-[#5a6378]">
          Showing <strong className="text-[#1f263b]">{filtered.length}</strong> of{' '}
          <strong className="text-[#1f263b]">{accounts.length}</strong> active synthetic demo accounts
        </p>

        {/* Grouped Account Cards */}
        {grouped.length === 0 ? (
          <div className="mt-6 rounded-2xl border border-dashed border-[#cfc6e8] bg-white p-8 text-center text-sm text-[#586075]">
            No synthetic demo accounts match your current search or filters.
          </div>
        ) : (
          <div className="mt-6 space-y-8">
            {grouped.map(([groupKey, groupAccounts]) => {
              const meta = WORKSPACE_GROUP_META[groupKey];
              return (
                <div key={groupKey} data-testid={`demo-group-${groupKey}`}>
                  <div className="mb-3 flex flex-wrap items-center gap-2.5">
                    <span
                      className={`rounded-full border px-2.5 py-0.5 font-mono text-[10.5px] font-bold uppercase tracking-wider ${meta.badgeClass}`}
                    >
                      {meta.assistant}
                    </span>
                    <h3 className="text-lg font-extrabold tracking-tight text-[#161c2d]">
                      {meta.title}
                    </h3>
                    <span className="text-xs font-semibold text-[#667085]">
                      ({groupAccounts.length})
                    </span>
                  </div>

                  <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                    {groupAccounts.map((acct) => {
                      const effectivePassword = acct.demoPassword || envDisplayPassword || '';
                      const emailKey = `email:${acct.email}`;
                      const pwdKey = `pwd:${acct.email}`;
                      const isOpening = openingEmail === acct.email;
                      const isAuthorizedCurrentUser = Boolean(
                        currentUser &&
                          currentUser.email.toLowerCase() === acct.email.toLowerCase() &&
                          currentUser.memberships.some((m) =>
                            acct.allWorkspaces.includes(m.workspaceType)
                          )
                      );

                      return (
                        <article
                          key={acct.email}
                          data-testid={`demo-account-card-${acct.email}`}
                          className="flex h-full flex-col rounded-2xl border border-[#dfd8f0] bg-white p-4 shadow-2xs transition hover:border-[#8f74d8]"
                        >
                          {/* Top Row: Workspace / Primary badges + Destination route */}
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${WORKSPACE_GROUP_META[acct.workspaceType].badgeClass}`}
                              >
                                {WORKSPACE_GROUP_META[acct.workspaceType].assistant} · {acct.workspaceType}
                              </span>
                              {acct.isPrimary ? (
                                <span className="rounded-full bg-[#4d3596] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                                  Primary
                                </span>
                              ) : null}
                            </div>
                            <span className="break-all rounded bg-[#f3effb] px-2 py-0.5 font-mono text-[10.5px] font-semibold text-[#442c8f]">
                              {acct.route}
                            </span>
                          </div>

                          {/* Identity & Role */}
                          <div className="mt-2.5">
                            <h4 className="text-sm font-extrabold text-[#161c2d]">
                              {acct.displayName}
                            </h4>
                            <p className="mt-0.5 text-xs font-medium text-[#4f586e]">
                              {acct.primaryRole}
                              {acct.subRole ? ` · ${acct.subRole}` : ''}
                            </p>
                          </div>

                          {/* Organization / Hospital / Ambulance details */}
                          <div className="mt-2.5 space-y-1 text-xs text-[#3b455b]">
                            {acct.hospitalName || acct.organizationName ? (
                              <div className="flex items-start gap-1.5">
                                <Building2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#5b3dad]" aria-hidden="true" />
                                <span className="min-w-0">
                                  <strong>{acct.hospitalName || acct.organizationName}</strong>
                                  {acct.hospitalFacilityCode ? (
                                    <span className="ml-1 font-mono text-[11px] text-[#5c657a]">
                                      ({acct.hospitalFacilityCode})
                                    </span>
                                  ) : null}
                                </span>
                              </div>
                            ) : null}
                            {acct.ambulanceCode ? (
                              <div className="flex items-center gap-1.5">
                                <Truck className="h-3.5 w-3.5 shrink-0 text-[#9b4a0d]" aria-hidden="true" />
                                <span className="font-mono text-[11.5px] font-bold text-[#7c3b0a]">
                                  {acct.ambulanceCode}
                                </span>
                                {acct.ambulanceType ? (
                                  <span className="rounded bg-[#fdf1e6] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#9b4a0d]">
                                    {acct.ambulanceType}
                                  </span>
                                ) : null}
                                {acct.ambulanceStatus ? (
                                  <span className="rounded bg-[#eef2f6] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#3f4b5e]">
                                    {acct.ambulanceStatus}
                                  </span>
                                ) : null}
                              </div>
                            ) : null}
                            <p className="text-[11px] leading-snug text-[#646d82]">
                              {ROLE_SUMMARY[acct.workspaceType]}
                            </p>
                          </div>

                          {/* Complete Non-Truncated Credentials */}
                          <div className="mt-3 space-y-2">
                            <div className="flex items-start justify-between gap-2 rounded-xl border border-[#ece8f5] bg-[#faf9fd] px-3 py-2">
                              <div className="min-w-0">
                                <p className="text-[10px] font-bold uppercase tracking-wider text-[#6f7488]">
                                  Username / Email
                                </p>
                                <p className="mt-0.5 select-all break-all font-mono text-[11.5px] font-semibold text-[#1b2236]">
                                  {acct.email}
                                </p>
                              </div>
                              <button
                                type="button"
                                aria-label={`Copy email for ${acct.email}`}
                                onClick={() => void handleCopy(emailKey, acct.email)}
                                className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-[#d6cee9] bg-white px-2 py-1 text-[10.5px] font-bold text-[#3f2b7a] hover:bg-[#f2eefb]"
                              >
                                {copiedKey === emailKey ? (
                                  <Check className="h-3 w-3 text-[#066c5f]" aria-hidden="true" />
                                ) : (
                                  <Copy className="h-3 w-3" aria-hidden="true" />
                                )}
                                <span>{copiedKey === emailKey ? 'Copied' : 'Copy'}</span>
                              </button>
                            </div>

                            <div className="flex items-start justify-between gap-2 rounded-xl border border-[#ece8f5] bg-[#faf9fd] px-3 py-2">
                              <div className="min-w-0">
                                <p className="text-[10px] font-bold uppercase tracking-wider text-[#6f7488]">
                                  Demo Password
                                </p>
                                <p className="mt-0.5 select-all break-all font-mono text-[11.5px] font-semibold text-[#1b2236]">
                                  {effectivePassword || 'Configured via DEMO_SEED_PASSWORD'}
                                </p>
                              </div>
                              {effectivePassword ? (
                                <button
                                  type="button"
                                  aria-label={`Copy password for ${acct.email}`}
                                  onClick={() => void handleCopy(pwdKey, effectivePassword)}
                                  className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-[#d6cee9] bg-white px-2 py-1 text-[10.5px] font-bold text-[#3f2b7a] hover:bg-[#f2eefb]"
                                >
                                  {copiedKey === pwdKey ? (
                                    <Check className="h-3 w-3 text-[#066c5f]" aria-hidden="true" />
                                  ) : (
                                    <Copy className="h-3 w-3" aria-hidden="true" />
                                  )}
                                  <span>{copiedKey === pwdKey ? 'Copied' : 'Copy'}</span>
                                </button>
                              ) : null}
                            </div>
                          </div>

                          {/* Actions */}
                          <div className="mt-auto flex flex-wrap items-center gap-2 pt-3.5">
                            <button
                              type="button"
                              disabled={Boolean(openingEmail)}
                              onClick={() => {
                                if (oneClickDemoSupported) {
                                  onDirectDemoLogin(acct);
                                } else {
                                  onFillCredentials(acct.email, effectivePassword, acct.route);
                                }
                              }}
                              className="inline-flex min-h-[38px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#4d3596] px-3 py-2 text-xs font-bold text-white transition hover:bg-[#3d287b] disabled:cursor-not-allowed disabled:opacity-60"
                            >
                              <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>
                                {isOpening
                                  ? 'Signing in…'
                                  : oneClickDemoSupported
                                    ? 'Demo Login'
                                    : 'Fill Login'}
                              </span>
                            </button>

                            {isAuthorizedCurrentUser ? (
                              <button
                                type="button"
                                onClick={() => onOpenAuthorizedDashboard(acct)}
                                className="inline-flex min-h-[38px] cursor-pointer items-center justify-center gap-1 rounded-xl border border-[#0d735b] bg-[#e9f7f2] px-3 py-2 text-xs font-bold text-[#0b5b48] transition hover:bg-[#d6f0e6]"
                              >
                                <span>Open Dashboard</span>
                                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            ) : null}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
