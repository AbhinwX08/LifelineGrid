import { useMemo, useState } from 'react';
import {
  Ambulance,
  Building2,
  Headset,
  KeyRound,
  LayoutGrid,
  ShieldCheck,
  Stethoscope,
  Table2,
  Users,
} from 'lucide-react';
import { formatIstDateTime } from '../../utils/datetime';
import {
  AnimatedManagementCard,
  AnimatedManagementCardSkeleton,
  type ManagementCardVariant,
} from '../ui/animated-management-card';
import { EmbossedSearch } from '../ui/embossed-search';

export type ManagementCategoryId =
  | 'users'
  | 'hospitals'
  | 'ambulances'
  | 'dispatchers'
  | 'clinicians'
  | 'access'
  | 'evidence';

interface AdminManagementRecordsViewProps {
  category: ManagementCategoryId;
  rows: Array<Record<string, unknown>>;
  loading: boolean;
  /** Optional server-backed search (used by users & access) */
  searchValue?: string;
  onSearchValueChange?: (val: string) => void;
  onServerSearch?: (term: string) => void;
  subtitle?: string;
  /** Fallback table renderer passed from AdminEcosystemViews so zero table workflow is lost */
  renderTable: (filteredRows: Array<Record<string, unknown>>) => React.ReactNode;
}

function cleanText(value: unknown, fallback = '—'): string {
  if (value === null || value === undefined || value === '') return fallback;
  if (Array.isArray(value)) {
    return value.length > 0 ? value.map((v) => String(v).replace(/\s*\[DEMO\]/gi, '')).join(', ') : fallback;
  }
  return String(value).replace(/\s*\[DEMO\]/gi, '');
}

function toStringArray(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map((v) => String(v).replace(/\s*\[DEMO\]/gi, '').trim()).filter(Boolean);
  }
  if (typeof value === 'string' && value.trim()) {
    return value
      .split(',')
      .map((v) => v.replace(/\s*\[DEMO\]/gi, '').trim())
      .filter(Boolean);
  }
  return [];
}

function getInitials(name: string): string {
  const parts = name
    .replace(/\s*\[DEMO\]/gi, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return '—';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ''}${parts[parts.length - 1]![0] ?? ''}`.toUpperCase();
}

function statusToVariant(statusRaw: string): ManagementCardVariant {
  const s = statusRaw.trim().toUpperCase();
  if (
    s === 'ACTIVE' ||
    s === 'OPERATIONAL' ||
    s === 'OPEN' ||
    s === 'VERIFIED' ||
    s === 'VERIFIED_CURRENT'
  ) {
    return 'emerald';
  }
  if (
    s === 'PENDING' ||
    s === 'PENDING_APPROVAL' ||
    s === 'UNDER_REVIEW' ||
    s === 'STALE' ||
    s === 'NEEDS_INFORMATION' ||
    s === 'EXPIRING'
  ) {
    return 'amber';
  }
  if (
    s === 'SUSPENDED' ||
    s === 'INACTIVE' ||
    s === 'REVOKED' ||
    s === 'EXPIRED' ||
    s === 'REJECTED' ||
    s === 'CLOSED'
  ) {
    return 'coral';
  }
  return 'cyan';
}

const CATEGORY_META: Record<
  ManagementCategoryId,
  {
    title: string;
    defaultSubtitle: string;
    searchPlaceholder: string;
    statusField: string;
    icon: typeof Users;
    defaultVariant: ManagementCardVariant;
  }
> = {
  users: {
    title: 'User Management',
    defaultSubtitle: 'Passwords, hashes, and credentials are never exposed in Admin responses.',
    searchPlaceholder: 'Search users by name or email…',
    statusField: 'status',
    icon: Users,
    defaultVariant: 'cyan',
  },
  hospitals: {
    title: 'Hospital Management',
    defaultSubtitle: 'Reported capacity is distinguished from verified confirmation status.',
    searchPlaceholder: 'Filter hospitals by name, code, or status…',
    statusField: 'trustnet_status',
    icon: Building2,
    defaultVariant: 'cyan',
  },
  ambulances: {
    title: 'Ambulance Network',
    defaultSubtitle: 'Location provenance is stored/simulated only — live GPS AVL hardware is not connected.',
    searchPlaceholder: 'Filter ambulances by unit, operator, or status…',
    statusField: 'operational_status',
    icon: Ambulance,
    defaultVariant: 'cyan',
  },
  dispatchers: {
    title: 'Dispatcher Management',
    defaultSubtitle: 'Authorized coordination centre accounts and active sessions.',
    searchPlaceholder: 'Filter dispatchers by name, email, or org…',
    statusField: 'status',
    icon: Headset,
    defaultVariant: 'violet',
  },
  clinicians: {
    title: 'Clinician Management',
    defaultSubtitle: 'No identifiable patient information is exposed in Admin clinician oversight.',
    searchPlaceholder: 'Filter clinicians by name, specialty, or license…',
    statusField: 'credential_state',
    icon: Stethoscope,
    defaultVariant: 'emerald',
  },
  access: {
    title: 'Access Management — Accounts & Roles',
    defaultSubtitle: 'Review authorized platform accounts, role assignments, and access statuses.',
    searchPlaceholder: 'Search accounts by name, email, or role…',
    statusField: 'status',
    icon: KeyRound,
    defaultVariant: 'violet',
  },
  evidence: {
    title: 'TRUSTNET Evidence Oversight',
    defaultSubtitle: 'Verified provenance records linked to registered organizations and resources.',
    searchPlaceholder: 'Filter evidence by org, resource, type, or state…',
    statusField: 'verification_state',
    icon: ShieldCheck,
    defaultVariant: 'emerald',
  },
};

export function AdminManagementRecordsView({
  category,
  rows,
  loading,
  searchValue,
  onSearchValueChange,
  onServerSearch,
  subtitle,
  renderTable,
}: AdminManagementRecordsViewProps) {
  const meta = CATEGORY_META[category];
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');
  const [localQuery, setLocalQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  const query = onSearchValueChange ? (searchValue ?? '') : localQuery;
  const setQuery = onSearchValueChange ?? setLocalQuery;

  // Derive distinct real status values present in the current dataset for honest filter chips
  const statusOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of rows) {
      const st = cleanText(r[meta.statusField], 'UNKNOWN').toUpperCase();
      counts.set(st, (counts.get(st) ?? 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [rows, meta.statusField]);

  // Apply status filter + client-side search when not using server-only search
  const filteredRows = useMemo(() => {
    const q = onServerSearch ? '' : query.trim().toLowerCase();
    return rows.filter((r) => {
      if (statusFilter !== 'ALL') {
        const st = cleanText(r[meta.statusField], 'UNKNOWN').toUpperCase();
        if (st !== statusFilter) return false;
      }
      if (q) {
        const hay = Object.values(r)
          .map((v) => cleanText(v, ''))
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [rows, statusFilter, meta.statusField, query, onServerSearch]);

  const HeaderIcon = meta.icon;

  return (
    <div className="space-y-4">
      {/* Header Toolbar: Search + View Mode Switcher + Status Filter Chips */}
      <section className="lg-admin-panel space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#27e8f2]/35 bg-[#082c3f] text-[#27e8f2]">
              <HeaderIcon className="h-4.5 w-4.5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 className="font-display text-base font-bold text-[#eaf7fc]">
                {meta.title}{' '}
                <span className="font-mono text-xs font-semibold text-[#8eb0c3]">
                  ({filteredRows.length}
                  {filteredRows.length !== rows.length ? ` / ${rows.length}` : ''})
                </span>
              </h2>
              <p className="text-xs text-[#96b3c4]">{subtitle ?? meta.defaultSubtitle}</p>
            </div>
          </div>

          <div
            role="tablist"
            aria-label="Management record view mode"
            className="inline-flex rounded-xl border border-[#17445b] bg-[#041422] p-0.5 text-[11px]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'cards'}
              onClick={() => setViewMode('cards')}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-semibold transition-colors ${
                viewMode === 'cards' ? 'bg-[#0e3f54] text-[#27e8f2]' : 'text-[#96b3c4] hover:text-white'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Cards</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'table'}
              onClick={() => setViewMode('table')}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-semibold transition-colors ${
                viewMode === 'table' ? 'bg-[#0e3f54] text-[#27e8f2]' : 'text-[#96b3c4] hover:text-white'
              }`}
            >
              <Table2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Table</span>
            </button>
          </div>
        </div>

        {/* Search + Dynamic Status Filter Chips */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-[#17445b]/60 pt-3">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <EmbossedSearch
              value={query}
              onQueryChange={setQuery}
              onSearch={(term) => {
                if (onServerSearch) onServerSearch(term);
              }}
              onOpenChange={(open) => {
                if (!open && query.trim().length > 0) {
                  setQuery('');
                  if (onServerSearch) onServerSearch('');
                }
              }}
              placeholder={meta.searchPlaceholder}
              label={meta.searchPlaceholder}
              className="[--diameter:40px] [--expanded-width:420px]"
            />
            {onServerSearch && query.trim().length > 0 ? (
              <button
                type="button"
                onClick={() => onServerSearch(query.trim())}
                className="cursor-pointer rounded-full bg-[#077d73] px-3.5 py-1.5 text-xs font-bold text-white hover:brightness-110"
              >
                Search
              </button>
            ) : null}
          </div>

          {statusOptions.length > 1 ? (
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by status">
              <button
                type="button"
                aria-pressed={statusFilter === 'ALL'}
                onClick={() => setStatusFilter('ALL')}
                className={`cursor-pointer rounded-full border px-2.5 py-1 font-mono text-[10px] font-bold transition-colors ${
                  statusFilter === 'ALL'
                    ? 'border-[#27e8f2]/60 bg-[#0e3f54] text-[#27e8f2]'
                    : 'border-[#17445b] bg-[#061c2c] text-[#96b3c4] hover:text-white'
                }`}
              >
                ALL ({rows.length})
              </button>
              {statusOptions.map(([st, count]) => (
                <button
                  key={st}
                  type="button"
                  aria-pressed={statusFilter === st}
                  onClick={() => setStatusFilter(st)}
                  className={`cursor-pointer rounded-full border px-2.5 py-1 font-mono text-[10px] font-bold transition-colors ${
                    statusFilter === st
                      ? 'border-[#27e8f2]/60 bg-[#0e3f54] text-[#27e8f2]'
                      : 'border-[#17445b] bg-[#061c2c] text-[#96b3c4] hover:text-white'
                  }`}
                >
                  {st} ({count})
                </button>
              ))}
            </div>
          ) : null}
        </div>
      </section>

      {/* Content */}
      {loading ? (
        <div
          className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3"
          aria-label="Loading management records"
        >
          {[0, 1, 2, 3, 4, 5].map((n) => (
            <AnimatedManagementCardSkeleton key={n} />
          ))}
        </div>
      ) : filteredRows.length === 0 ? (
        <section className="lg-admin-panel p-8 text-center">
          <p className="text-sm font-semibold text-[#eaf7fc]">
            {query.trim() || statusFilter !== 'ALL'
              ? 'No records match your current search or filter.'
              : 'No records available in this management category yet.'}
          </p>
          {(query.trim() || statusFilter !== 'ALL') ? (
            <button
              type="button"
              onClick={() => {
                setStatusFilter('ALL');
                setQuery('');
                if (onServerSearch) onServerSearch('');
              }}
              className="mt-3 cursor-pointer rounded-full border border-[#27e8f2]/45 bg-[#09283c] px-4 py-1.5 text-xs font-semibold text-[#9cf4fa] hover:bg-[#0e3954]"
            >
              Clear Filters
            </button>
          ) : null}
        </section>
      ) : viewMode === 'table' ? (
        renderTable(filteredRows)
      ) : (
        <div
          className="grid items-start gap-4 sm:grid-cols-2 xl:grid-cols-3"
          style={{ perspective: '1200px' }}
        >
          {filteredRows.map((r, i) => {
            const key = String(r['id'] ?? `${category}-${i}`);

            if (category === 'users' || category === 'access') {
              const name = cleanText(r['display_name'], 'Unnamed Account');
              const email = cleanText(r['email']);
              const status = cleanText(r['status'], 'UNKNOWN');
              const roles = toStringArray(r['roles']);
              const orgs = toStringArray(r['organizations']);
              const variant =
                category === 'access' && status.toUpperCase() === 'ACTIVE'
                  ? 'violet'
                  : statusToVariant(status);

              return (
                <AnimatedManagementCard
                  key={key}
                  category={category === 'access' ? 'Access Control' : 'Platform Account'}
                  title={name}
                  subtitle={email}
                  leading={getInitials(name)}
                  statusLabel={status}
                  variant={variant}
                  metadata={[
                    {
                      label: category === 'access' ? 'Assigned Roles' : 'Primary Role',
                      value: roles.length > 0 ? roles.join(', ') : 'None assigned',
                      mono: true,
                    },
                    {
                      label: 'Organization',
                      value: orgs.length > 0 ? orgs.join(', ') : '—',
                    },
                  ]}
                  tags={roles}
                  footerText={
                    category === 'access'
                      ? `${roles.length} role${roles.length === 1 ? '' : 's'} · ${status}`
                      : `Account ID: ${String(r['id'] ?? '—').slice(0, 8)}`
                  }
                  details={
                    <div className="space-y-1">
                      <p>
                        <span className="font-mono text-[#8eb0c3]">Email:</span> {email}
                      </p>
                      <p>
                        <span className="font-mono text-[#8eb0c3]">Organizations:</span>{' '}
                        {orgs.length > 0 ? orgs.join(', ') : 'None linked'}
                      </p>
                      <p>
                        <span className="font-mono text-[#8eb0c3]">Roles:</span>{' '}
                        {roles.length > 0 ? roles.join(', ') : 'None assigned'}
                      </p>
                    </div>
                  }
                />
              );
            }

            if (category === 'hospitals') {
              const name = cleanText(r['name'], 'Unnamed Hospital');
              const code = cleanText(r['facility_code']);
              const operating = cleanText(r['operating_status'], 'UNKNOWN');
              const trustnet = cleanText(r['trustnet_status'], 'UNKNOWN');
              const avail = r['reported_available_beds'] ?? '—';
              const totalBeds = r['reported_total_beds'] ?? '—';
              const variant = statusToVariant(trustnet);

              return (
                <AnimatedManagementCard
                  key={key}
                  category="Hospital Facility"
                  title={name}
                  subtitle={code}
                  leading={<Building2 className="h-4.5 w-4.5" />}
                  statusLabel={trustnet}
                  variant={variant}
                  metadata={[
                    { label: 'Operating', value: operating, mono: true },
                    {
                      label: 'Reported Beds',
                      value: `${String(avail)} / ${String(totalBeds)}`,
                      mono: true,
                    },
                  ]}
                  footerText={`Facility Code: ${code}`}
                  details={
                    <div className="space-y-1">
                      <p>
                        <span className="font-mono text-[#8eb0c3]">TRUSTNET:</span> {trustnet}
                      </p>
                      <p>
                        <span className="font-mono text-[#8eb0c3]">Operating Status:</span>{' '}
                        {operating}
                      </p>
                      <p className="text-[10.5px] text-[#ffd38f]">
                        Reported bed counts are separate from verified capacity confirmation.
                      </p>
                    </div>
                  }
                />
              );
            }

            if (category === 'ambulances') {
              const code = cleanText(r['vehicle_code'], 'UNIT');
              const typeCode = cleanText(r['type_code'], 'STANDARD');
              const operator = cleanText(r['operator_name']);
              const opStatus = cleanText(r['operational_status'], 'UNKNOWN');
              const trustnet = cleanText(r['trustnet_status'], 'UNKNOWN');
              const checkin = cleanText(r['last_checkin_status']);
              const variant =
                opStatus.toUpperCase() === 'AVAILABLE'
                  ? 'emerald'
                  : statusToVariant(opStatus);

              return (
                <AnimatedManagementCard
                  key={key}
                  category={`Ambulance · ${typeCode}`}
                  title={code}
                  subtitle={operator}
                  leading={<Ambulance className="h-4.5 w-4.5" />}
                  statusLabel={opStatus}
                  variant={variant}
                  metadata={[
                    { label: 'TRUSTNET', value: trustnet, mono: true },
                    { label: 'Last Check-in', value: checkin, mono: true },
                  ]}
                  footerText={`Unit Type: ${typeCode}`}
                  details={
                    <div className="space-y-1">
                      <p>
                        <span className="font-mono text-[#8eb0c3]">Operator:</span> {operator}
                      </p>
                      <p>
                        <span className="font-mono text-[#8eb0c3]">Operational:</span> {opStatus}
                      </p>
                      <p>
                        <span className="font-mono text-[#8eb0c3]">TRUSTNET:</span> {trustnet}
                      </p>
                      <p className="text-[10.5px] text-[#ffd38f]">
                        Stored/simulated coordinates only — live GPS AVL not connected.
                      </p>
                    </div>
                  }
                />
              );
            }

            if (category === 'evidence') {
              const resourceKind = cleanText(r['resource_kind'], 'RESOURCE');
              const orgName = cleanText(r['organization_name']);
              const evType = cleanText(r['evidence_type_code']);
              const sourceCode = cleanText(r['source_code']);
              const verState = cleanText(r['verification_state'], 'UNKNOWN');
              const verifiedAt = r['verified_at'] ? formatIstDateTime(String(r['verified_at'])) : '—';
              const expiresAt = r['expires_at'] ? formatIstDateTime(String(r['expires_at'])) : null;
              const summary = r['assertion_summary'] ? cleanText(r['assertion_summary']) : null;
              const auditRef = r['audit_reference'] ? cleanText(r['audit_reference']) : null;
              const verifiedBy = r['verified_by_name'] ? cleanText(r['verified_by_name']) : null;

              return (
                <AnimatedManagementCard
                  key={key}
                  category={resourceKind.replaceAll('_', ' ')}
                  title={evType}
                  subtitle={orgName}
                  leading={<ShieldCheck className="h-4.5 w-4.5" />}
                  statusLabel={verState}
                  variant={statusToVariant(verState)}
                  metadata={[
                    { label: 'Source', value: sourceCode, mono: true },
                    { label: 'Verified At', value: verifiedAt, mono: true },
                  ]}
                  footerText={auditRef ? `Ref: ${auditRef}` : `Org: ${orgName}`}
                  details={
                    <div className="space-y-1">
                      <p>
                        <span className="font-mono text-[#8eb0c3]">Organization:</span> {orgName}
                      </p>
                      <p>
                        <span className="font-mono text-[#8eb0c3]">Evidence Type:</span> {evType}
                      </p>
                      {summary ? (
                        <p>
                          <span className="font-mono text-[#8eb0c3]">Summary:</span> {summary}
                        </p>
                      ) : null}
                      {verifiedBy ? (
                        <p>
                          <span className="font-mono text-[#8eb0c3]">Verified By:</span> {verifiedBy}
                        </p>
                      ) : null}
                      {expiresAt ? (
                        <p>
                          <span className="font-mono text-[#8eb0c3]">Expires:</span> {expiresAt}
                        </p>
                      ) : null}
                    </div>
                  }
                />
              );
            }

            if (category === 'dispatchers') {
              const name = cleanText(r['display_name'], 'Unnamed Dispatcher');
              const email = cleanText(r['email']);
              const org = cleanText(r['organization_name']);
              const status = cleanText(r['status'], 'UNKNOWN');
              const sessions = r['active_sessions'] ?? 0;

              return (
                <AnimatedManagementCard
                  key={key}
                  category="Dispatch Account"
                  title={name}
                  subtitle={email}
                  leading={<Headset className="h-4.5 w-4.5" />}
                  statusLabel={status}
                  variant={status === 'ACTIVE' ? 'violet' : statusToVariant(status)}
                  metadata={[
                    { label: 'Organization', value: org },
                    { label: 'Active Sessions', value: String(sessions), mono: true },
                  ]}
                  footerText={`Status: ${status}`}
                  details={
                    <div className="space-y-1">
                      <p>
                        <span className="font-mono text-[#8eb0c3]">Account Email:</span> {email}
                      </p>
                      <p>
                        <span className="font-mono text-[#8eb0c3]">Organization:</span> {org}
                      </p>
                      <p>
                        <span className="font-mono text-[#8eb0c3]">Active Sessions:</span>{' '}
                        {String(sessions)}
                      </p>
                    </div>
                  }
                />
              );
            }

            // clinicians
            const name = cleanText(r['display_name'], 'Unnamed Clinician');
            const specialty = cleanText(r['specialty_area'], 'General');
            const license = cleanText(r['license_reference']);
            const credential = cleanText(r['credential_state'], 'UNKNOWN');
            const scopes = toStringArray(r['active_scopes']);

            return (
              <AnimatedManagementCard
                key={key}
                category="Clinician Profile"
                title={name}
                subtitle={specialty}
                leading={<Stethoscope className="h-4.5 w-4.5" />}
                statusLabel={credential}
                variant={statusToVariant(credential)}
                metadata={[
                  { label: 'License Ref', value: license, mono: true },
                  { label: 'Credential', value: credential, mono: true },
                ]}
                tags={scopes}
                footerText={`${scopes.length} authorized scope${scopes.length === 1 ? '' : 's'}`}
                details={
                  <div className="space-y-1">
                    <p>
                      <span className="font-mono text-[#8eb0c3]">Specialty:</span> {specialty}
                    </p>
                    <p>
                      <span className="font-mono text-[#8eb0c3]">License Ref:</span> {license}
                    </p>
                    <p>
                      <span className="font-mono text-[#8eb0c3]">Scopes:</span>{' '}
                      {scopes.length > 0 ? scopes.join(', ') : 'None active'}
                    </p>
                  </div>
                }
              />
            );
          })}
        </div>
      )}
    </div>
  );
}
