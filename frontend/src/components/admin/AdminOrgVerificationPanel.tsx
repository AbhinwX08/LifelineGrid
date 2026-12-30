import { useMemo, useState } from 'react';
import {
  Ban,
  Building2,
  CheckCircle2,
  HelpCircle,
  LayoutGrid,
  RefreshCw,
  ShieldCheck,
  Table2,
} from 'lucide-react';
import type { AdminOrgRow } from '../../services/admin.service';
import { formatIstDateTime } from '../../utils/datetime';
import {
  AnimatedManagementCard,
  type ManagementCardVariant,
} from '../ui/animated-management-card';
import { MetallicButton } from '../ui/button-metallic';
import { EmbossedSearch } from '../ui/embossed-search';

interface AdminOrgVerificationPanelProps {
  organizations: AdminOrgRow[];
  onDecision: (
    orgId: string,
    decision: 'VERIFIED' | 'SUSPENDED' | 'NEEDS_INFORMATION'
  ) => Promise<void>;
  onRefresh: () => void;
}

function orgStatusVariant(statusRaw: string): ManagementCardVariant {
  const s = statusRaw.trim().toUpperCase();
  if (s === 'ACTIVE' || s === 'VERIFIED') return 'emerald';
  if (s === 'UNDER_REVIEW' || s === 'SUBMITTED' || s === 'NEEDS_INFORMATION' || s === 'PENDING') {
    return 'amber';
  }
  if (s === 'SUSPENDED' || s === 'REJECTED' || s === 'INACTIVE' || s === 'EXPIRED') return 'coral';
  return 'cyan';
}

export function AdminOrgVerificationPanel({
  organizations,
  onDecision,
  onRefresh,
}: AdminOrgVerificationPanelProps) {
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmSuspendId, setConfirmSuspendId] = useState<string | null>(null);

  const statusCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const o of organizations) {
      const st = (o.status || 'UNKNOWN').toUpperCase();
      map.set(st, (map.get(st) ?? 0) + 1);
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [organizations]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return organizations.filter((o) => {
      if (statusFilter !== 'ALL' && (o.status || 'UNKNOWN').toUpperCase() !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return `${o.name} ${o.org_code} ${o.organization_type} ${o.status} ${o.jurisdiction_code ?? ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [organizations, statusFilter, query]);

  const runDecision = async (
    orgId: string,
    decision: 'VERIFIED' | 'SUSPENDED' | 'NEEDS_INFORMATION'
  ) => {
    if (busyId) return;
    setBusyId(orgId);
    try {
      await onDecision(orgId, decision);
      setConfirmSuspendId(null);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="lg-admin-panel space-y-4 p-4 sm:p-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#17445b]/80 pb-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#00c99a]/40 bg-[#062d28] text-[#7ef2d4]">
            <ShieldCheck className="h-4.5 w-4.5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 className="font-display text-base font-bold text-[#eaf7fc]">
              Organization Verification Lifecycle{' '}
              <span className="font-mono text-xs font-semibold text-[#8eb0c3]">
                ({filtered.length}
                {filtered.length !== organizations.length ? ` / ${organizations.length}` : ''})
              </span>
            </h2>
            <p className="text-xs text-[#96b3c4]">
              Every decision is recorded in append-only audit history. Active missions are never deleted.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="tablist"
            aria-label="Organization verification view mode"
            className="inline-flex rounded-xl border border-[#17445b] bg-[#041422] p-0.5 text-[11px]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'cards'}
              onClick={() => setViewMode('cards')}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1 font-semibold ${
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
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1 font-semibold ${
                viewMode === 'table' ? 'bg-[#0e3f54] text-[#27e8f2]' : 'text-[#96b3c4] hover:text-white'
              }`}
            >
              <Table2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Table</span>
            </button>
          </div>

          <MetallicButton size="xs" tone="silver" onClick={onRefresh} aria-label="Refresh organizations">
            <RefreshCw className="h-3 w-3" aria-hidden="true" />
            <span>Refresh</span>
          </MetallicButton>
        </div>
      </div>

      {/* Search & Status Filter Chips */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <EmbossedSearch
          value={query}
          onQueryChange={setQuery}
          onSearch={setQuery}
          onOpenChange={(open) => {
            if (!open && query.trim()) setQuery('');
          }}
          placeholder="Search organizations by name, code, or type…"
          label="Search organizations"
          className="[--diameter:40px] [--expanded-width:400px]"
        />

        {statusCounts.length > 1 ? (
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by status">
            <button
              type="button"
              aria-pressed={statusFilter === 'ALL'}
              onClick={() => setStatusFilter('ALL')}
              className={`cursor-pointer rounded-full border px-2.5 py-1 font-mono text-[10px] font-bold ${
                statusFilter === 'ALL'
                  ? 'border-[#27e8f2]/60 bg-[#0e3f54] text-[#27e8f2]'
                  : 'border-[#17445b] bg-[#061c2c] text-[#96b3c4] hover:text-white'
              }`}
            >
              ALL ({organizations.length})
            </button>
            {statusCounts.map(([st, count]) => (
              <button
                key={st}
                type="button"
                aria-pressed={statusFilter === st}
                onClick={() => setStatusFilter(st)}
                className={`cursor-pointer rounded-full border px-2.5 py-1 font-mono text-[10px] font-bold ${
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

      {/* Records */}
      {filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#17445b] p-8 text-center text-xs text-[#96b3c4]">
          No organizations match your current search or filter.
        </div>
      ) : viewMode === 'table' ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-xs">
            <thead>
              <tr className="border-b border-[#17445b] font-mono text-[10px] uppercase text-[#96b3c4]">
                <th className="py-2 pr-4">Organization</th>
                <th className="py-2 pr-4">Type</th>
                <th className="py-2 pr-4">Status</th>
                <th className="py-2 pr-4">Verification</th>
                <th className="py-2">Decision</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#17445b]/60">
              {filtered.map((o) => {
                const isBusy = busyId === o.id;
                return (
                  <tr key={o.id} className="hover:bg-[#0d2b40]/40">
                    <td className="py-2.5 pr-4 font-semibold text-[#eaf7fc]">
                      {o.name.replace(/\s*\[DEMO\]/gi, '')}
                      <span className="ml-2 font-mono text-[10px] text-[#8eb0c3]">{o.org_code}</span>
                    </td>
                    <td className="py-2.5 pr-4 font-mono text-[11px] text-[#a9c2d0]">
                      {o.organization_type}
                    </td>
                    <td className="py-2.5 pr-4 font-mono text-[11px] text-[#27e8f2]">{o.status}</td>
                    <td className="py-2.5 pr-4 font-mono text-[11px] text-[#c6dce8]">
                      {o.latest_verification_status ?? '—'}
                    </td>
                    <td className="py-2.5">
                      <div className="flex flex-wrap gap-1.5">
                        <MetallicButton
                          size="xs"
                          tone="teal"
                          disabled={isBusy}
                          onClick={() => void runDecision(o.id, 'VERIFIED')}
                        >
                          Verify
                        </MetallicButton>
                        <MetallicButton
                          size="xs"
                          tone="amber"
                          disabled={isBusy}
                          onClick={() => void runDecision(o.id, 'NEEDS_INFORMATION')}
                        >
                          Needs Info
                        </MetallicButton>
                        <MetallicButton
                          size="xs"
                          tone="rose"
                          disabled={isBusy}
                          onClick={() => void runDecision(o.id, 'SUSPENDED')}
                        >
                          Suspend
                        </MetallicButton>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div
          className="grid items-start gap-4 sm:grid-cols-2 xl:grid-cols-3"
          style={{ perspective: '1200px' }}
        >
          {filtered.map((o) => {
            const cleanName = o.name.replace(/\s*\[DEMO\]/gi, '');
            const variant = orgStatusVariant(o.status);
            const isBusy = busyId === o.id;
            const confirmingSuspend = confirmSuspendId === o.id;
            const latestVer = o.latest_verification_status ?? 'Not recorded';

            return (
              <AnimatedManagementCard
                key={o.id}
                category={o.organization_type.replaceAll('_', ' ')}
                title={cleanName}
                subtitle={o.org_code}
                leading={<Building2 className="h-4.5 w-4.5" />}
                statusLabel={o.status}
                variant={variant}
                metadata={[
                  { label: 'Verification', value: latestVer, mono: true },
                  {
                    label: 'Jurisdiction',
                    value: o.jurisdiction_code ?? '—',
                    mono: true,
                  },
                ]}
                footerText={
                  o.latest_reviewed_at
                    ? `Reviewed ${formatIstDateTime(o.latest_reviewed_at)}`
                    : o.updated_at
                      ? `Updated ${formatIstDateTime(o.updated_at)}`
                      : `Code: ${o.org_code}`
                }
                details={
                  <div className="space-y-1">
                    <p>
                      <span className="font-mono text-[#8eb0c3]">Organization Type:</span>{' '}
                      {o.organization_type}
                    </p>
                    <p>
                      <span className="font-mono text-[#8eb0c3]">Current Status:</span> {o.status}
                    </p>
                    <p>
                      <span className="font-mono text-[#8eb0c3]">Latest Verification:</span>{' '}
                      {latestVer}
                    </p>
                    {o.latest_decision_reason ? (
                      <p>
                        <span className="font-mono text-[#8eb0c3]">Decision Reason:</span>{' '}
                        {o.latest_decision_reason}
                      </p>
                    ) : null}
                  </div>
                }
                actions={
                  confirmingSuspend ? (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <MetallicButton
                        size="xs"
                        tone="rose"
                        disabled={isBusy}
                        onClick={() => void runDecision(o.id, 'SUSPENDED')}
                      >
                        <Ban className="h-3 w-3" aria-hidden="true" />
                        <span>{isBusy ? 'Saving…' : 'Confirm Suspend'}</span>
                      </MetallicButton>
                      <MetallicButton
                        size="xs"
                        tone="silver"
                        disabled={isBusy}
                        onClick={() => setConfirmSuspendId(null)}
                      >
                        Cancel
                      </MetallicButton>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <MetallicButton
                        size="xs"
                        tone="teal"
                        disabled={isBusy}
                        onClick={() => void runDecision(o.id, 'VERIFIED')}
                      >
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                        <span>Verify</span>
                      </MetallicButton>
                      <MetallicButton
                        size="xs"
                        tone="amber"
                        disabled={isBusy}
                        onClick={() => void runDecision(o.id, 'NEEDS_INFORMATION')}
                      >
                        <HelpCircle className="h-3 w-3" aria-hidden="true" />
                        <span>Needs Info</span>
                      </MetallicButton>
                      <MetallicButton
                        size="xs"
                        tone="rose"
                        disabled={isBusy}
                        onClick={() => setConfirmSuspendId(o.id)}
                      >
                        <Ban className="h-3 w-3" aria-hidden="true" />
                        <span>Suspend</span>
                      </MetallicButton>
                    </div>
                  )
                }
              />
            );
          })}
        </div>
      )}
    </section>
  );
}
