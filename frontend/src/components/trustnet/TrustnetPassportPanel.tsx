import { Fragment, useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Search, ShieldCheck } from 'lucide-react';
import {
  fetchTrustnetResourcesApi,
  type TrustnetPassportStatus,
  type TrustnetResourceItem,
} from '../../services/trustnet.service';
import { formatIstDateTime } from '../../utils/datetime';
import { LoadingState } from '../ui/LoadingState';
import { ShowMoreToggle } from '../ui/ShowMoreToggle';

export type TrustnetEntityFilter = 'AMBULANCE' | 'HOSPITAL' | 'ALL';

interface TrustnetPassportPanelProps {
  entityFilter?: TrustnetEntityFilter;
  title?: string;
  subtitle?: string;
}

const INITIAL_ROWS = 6;

const STATUS_META: Record<
  TrustnetPassportStatus,
  { label: string; dot: string; text: string; pill: string }
> = {
  VERIFIED_CURRENT: {
    label: 'Verified',
    dot: 'bg-[#00c99a]',
    text: 'text-[#7ef2d4]',
    pill: 'border-[#00c99a]/40 bg-[#00c99a]/12 text-[#7ef2d4]',
  },
  STALE: {
    label: 'Stale',
    dot: 'bg-[#f59e0b]',
    text: 'text-[#fde68a]',
    pill: 'border-[#f59e0b]/40 bg-[#f59e0b]/12 text-[#fde68a]',
  },
  REPORTED: {
    label: 'Reported',
    dot: 'bg-[#f59e0b]',
    text: 'text-[#fcd34d]',
    pill: 'border-[#f59e0b]/35 bg-[#f59e0b]/10 text-[#fcd34d]',
  },
  UNKNOWN: {
    label: 'Unknown',
    dot: 'bg-[#94a3b8]',
    text: 'text-[#cbd5e1]',
    pill: 'border-[#64748b]/45 bg-[#64748b]/18 text-[#cbd5e1]',
  },
  SUSPENDED: {
    label: 'Suspended',
    dot: 'bg-[#ff4d61]',
    text: 'text-[#ff9aa6]',
    pill: 'border-[#ff4d61]/45 bg-[#ff4d61]/14 text-[#ff9aa6]',
  },
};

const CATEGORY_LABELS: Record<string, string> = {
  CREW_DUTY: 'Crew duty check',
  EQUIPMENT_CHECKLIST: 'Equipment checklist',
  VEHICLE_READINESS: 'Vehicle readiness',
  VEHICLE_DOCUMENT: 'Compliance document',
  HOSPITAL_CAPABILITY: 'Hospital capability',
  FACILITY_AVAILABILITY: 'Facility availability',
};

function shortSummary(item: TrustnetResourceItem): string {
  if (item.suspension_reason) {
    const clean = item.suspension_reason.trim();
    return clean.length > 52 ? `${clean.slice(0, 49)}…` : clean;
  }
  const cat = CATEGORY_LABELS[item.verification_category];
  if (item.verification_status === 'VERIFIED_CURRENT') {
    return cat ? `${cat} current` : 'Evidence current';
  }
  if (item.verification_status === 'STALE') {
    return cat ? `${cat} expired` : 'Verification expired';
  }
  if (item.verification_status === 'REPORTED') {
    return 'Awaiting verification';
  }
  if (item.verification_status === 'SUSPENDED') {
    return 'Compliance suspension';
  }
  return cat ? `${cat} unrecorded` : 'Evidence unavailable';
}

export function TrustnetPassportPanel({
  entityFilter = 'ALL',
  title = 'TRUSTNET Evidence Passports',
  subtitle = 'Entity-specific operational truth records backed by source provenance and expiry policy — not an AI score.',
}: TrustnetPassportPanelProps) {
  const [resources, setResources] = useState<TrustnetResourceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'ALL' | TrustnetPassportStatus>('ALL');
  const [search, setSearch] = useState('');
  const [expandedList, setExpandedList] = useState(false);
  const [openRowId, setOpenRowId] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    const serverType = entityFilter === 'ALL' ? undefined : entityFilter;
    fetchTrustnetResourcesApi(controller.signal, serverType)
      .then((rows) => {
        const scoped =
          entityFilter === 'ALL'
            ? rows
            : rows.filter((r) => r.resource_type === entityFilter);
        setResources(scoped);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : 'Unable to load TRUSTNET passports.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [entityFilter]);

  useEffect(() => {
    setExpandedList(false);
    setOpenRowId(null);
  }, [statusFilter, search, entityFilter]);

  const counts = useMemo(() => {
    let verified = 0;
    let stale = 0;
    let reported = 0;
    let unknown = 0;
    let suspended = 0;
    for (const r of resources) {
      if (r.verification_status === 'VERIFIED_CURRENT') verified += 1;
      else if (r.verification_status === 'STALE') stale += 1;
      else if (r.verification_status === 'REPORTED') reported += 1;
      else if (r.verification_status === 'UNKNOWN') unknown += 1;
      else if (r.verification_status === 'SUSPENDED') suspended += 1;
    }
    return {
      total: resources.length,
      verified,
      stale,
      reported,
      unknown,
      suspended,
      needsVerification: reported + unknown,
    };
  }, [resources]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return resources.filter((r) => {
      if (statusFilter !== 'ALL' && r.verification_status !== statusFilter) return false;
      if (!q) return true;
      return (
        r.resource_code.toLowerCase().includes(q) ||
        r.organization_name.toLowerCase().includes(q) ||
        r.verification_category.toLowerCase().includes(q)
      );
    });
  }, [resources, statusFilter, search]);

  const visibleRows = expandedList ? filtered : filtered.slice(0, INITIAL_ROWS);
  const tableId = `trustnet-passports-${entityFilter.toLowerCase()}`;

  const filterButtons: Array<{ key: 'ALL' | TrustnetPassportStatus; label: string; count: number }> = [
    { key: 'ALL', label: 'All', count: counts.total },
    { key: 'VERIFIED_CURRENT', label: 'Verified', count: counts.verified },
    { key: 'STALE', label: 'Stale', count: counts.stale },
    { key: 'REPORTED', label: 'Reported', count: counts.reported },
    { key: 'UNKNOWN', label: 'Unknown', count: counts.unknown },
    { key: 'SUSPENDED', label: 'Suspended', count: counts.suspended },
  ];

  return (
    <section
      data-testid={tableId}
      className="min-w-0 overflow-hidden rounded-xl border border-[#17445b] bg-[#061a2b] p-4 text-[#eaf7fc]"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#17445b]/80 pb-3">
        <div>
          <h2 className="flex items-center gap-2 font-display text-sm font-extrabold text-[#eaf7fc]">
            <ShieldCheck className="h-4 w-4 text-[#27e8f2]" aria-hidden="true" />
            <span>{title}</span>
          </h2>
          <p className="mt-0.5 text-[11px] text-[#89a8ba]">{subtitle}</p>
        </div>
        <span className="rounded-full border border-[#27e8f2]/35 bg-[#0e3f55]/60 px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#7ef2f7]">
          {entityFilter === 'ALL' ? 'ALL ENTITIES' : entityFilter} · {counts.total}
        </span>
      </div>

      {/* Compact Summary KPIs */}
      {!loading && !error ? (
        <dl className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div className="rounded-lg border border-[#17445b]/80 bg-[#041421] px-3 py-2">
            <dt className="text-[10px] text-[#89a8ba]">Total Records</dt>
            <dd className="font-mono text-base font-extrabold text-[#eaf7fc] tabular-nums">{counts.total}</dd>
          </div>
          <div className="rounded-lg border border-[#00c99a]/30 bg-[#062420]/70 px-3 py-2">
            <dt className="text-[10px] text-[#7ef2d4]">Verified Current</dt>
            <dd className="font-mono text-base font-extrabold text-[#7ef2d4] tabular-nums">{counts.verified}</dd>
          </div>
          <div className="rounded-lg border border-[#f59e0b]/30 bg-[#1c160c]/80 px-3 py-2">
            <dt className="text-[10px] text-[#fde68a]">Stale</dt>
            <dd className="font-mono text-base font-extrabold text-[#fcd34d] tabular-nums">{counts.stale}</dd>
          </div>
          <div className="rounded-lg border border-[#ff4d61]/30 bg-[#1a0d15]/80 px-3 py-2">
            <dt className="text-[10px] text-[#fca5a5]">Suspended</dt>
            <dd className="font-mono text-base font-extrabold text-[#ff9aa6] tabular-nums">{counts.suspended}</dd>
          </div>
        </dl>
      ) : null}

      {/* Search + Status Filters */}
      {!loading && !error ? (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label={`Filter ${entityFilter.toLowerCase()} passports`}>
            {filterButtons.map((btn) => {
              const active = statusFilter === btn.key;
              return (
                <button
                  key={btn.key}
                  type="button"
                  onClick={() => setStatusFilter(btn.key)}
                  aria-pressed={active}
                  className={`cursor-pointer rounded-full border px-2.5 py-1 text-[10.5px] font-semibold transition-colors ${
                    active
                      ? 'border-[#27e8f2]/70 bg-[#0e3f55] text-[#eaf7fc]'
                      : 'border-[#17445b] bg-[#041421] text-[#89a8ba] hover:border-[#27e8f2]/40 hover:text-[#eaf7fc]'
                  }`}
                >
                  {btn.label} <span className="font-mono opacity-80">({btn.count})</span>
                </button>
              );
            })}
          </div>
          <label className="relative flex min-w-[190px] items-center">
            <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[#7fa0b3]" aria-hidden="true" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Search ${entityFilter === 'HOSPITAL' ? 'hospital' : 'unit'} or org…`}
              aria-label={`Search ${entityFilter.toLowerCase()} passports`}
              className="w-full rounded-full border border-[#17445b] bg-[#041421] py-1 pr-3 pl-8 text-[11px] text-[#eaf7fc] placeholder-[#7fa0b3] focus:border-[#27e8f2] focus:outline-none"
            />
          </label>
        </div>
      ) : null}

      <div className="mt-3">
        {loading ? <LoadingState label="Loading TRUSTNET Evidence Passports..." /> : null}
        {error ? (
          <p role="alert" className="rounded-lg border border-[#ff4d61]/40 bg-[#ff4d61]/15 p-3 text-xs text-[#ff9aa6]">
            {error}
          </p>
        ) : null}

        {!loading && !error ? (
          <>
            <div
              id={tableId}
              className="overflow-x-auto rounded-lg border border-[#17445b]/80 bg-[#041421]"
            >
              <table className="w-full min-w-[540px] text-left text-xs">
                <thead>
                  <tr className="border-b border-[#17445b]/80 bg-[#082034] text-[10px] uppercase tracking-wide text-[#89a8ba]">
                    <th className="px-3.5 py-2.5 font-mono font-bold">
                      {entityFilter === 'HOSPITAL' ? 'Hospital' : 'Resource'}
                    </th>
                    <th className="px-3.5 py-2.5 font-mono font-bold">Verification</th>
                    <th className="px-3.5 py-2.5 font-mono font-bold">Summary</th>
                    <th className="px-3.5 py-2.5 text-right font-mono font-bold">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#17445b]/50">
                  {visibleRows.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-4 py-6 text-center text-xs text-[#89a8ba]">
                        No passports match the current filter.
                      </td>
                    </tr>
                  ) : (
                    visibleRows.map((item) => {
                      const meta = STATUS_META[item.verification_status] ?? STATUS_META.UNKNOWN;
                      const isOpen = openRowId === item.passport_id;
                      return (
                        <Fragment key={item.passport_id}>
                          <tr className="transition-colors hover:bg-[#082236]">
                            <td className="px-3.5 py-2.5 whitespace-nowrap">
                              <div className="font-mono text-xs font-bold text-[#eaf7fc]">
                                {item.resource_code}
                              </div>
                              <div className="max-w-[200px] truncate text-[10px] text-[#7fa0b3]">
                                {item.organization_name}
                              </div>
                            </td>
                            <td className="px-3.5 py-2.5 whitespace-nowrap">
                              <span className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${meta.pill}`}>
                                <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} aria-hidden="true" />
                                {meta.label}
                              </span>
                            </td>
                            <td className="px-3.5 py-2.5 text-[11.5px] text-[#cfe4ee]">
                              {shortSummary(item)}
                            </td>
                            <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() =>
                                  setOpenRowId((prev) => (prev === item.passport_id ? null : item.passport_id))
                                }
                                aria-expanded={isOpen}
                                aria-controls={`passport-detail-${item.passport_id}`}
                                className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[#1e5c78] bg-[#0a2a3b] px-2.5 py-1 text-[10.5px] font-semibold text-[#7ef2f7] hover:border-[#27e8f2]/70 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#27e8f2]"
                              >
                                <span>{isOpen ? 'View Less' : 'View More'}</span>
                                {isOpen ? (
                                  <ChevronUp className="h-3 w-3" aria-hidden="true" />
                                ) : (
                                  <ChevronDown className="h-3 w-3" aria-hidden="true" />
                                )}
                              </button>
                            </td>
                          </tr>
                          {isOpen ? (
                            <tr id={`passport-detail-${item.passport_id}`} className="bg-[#051827]">
                              <td colSpan={4} className="p-3.5">
                                <div className="grid gap-3 md:grid-cols-3">
                                  <div className="rounded-lg border border-[#17445b]/70 bg-[#04121e] p-3">
                                    <h3 className="font-mono text-[10px] font-bold uppercase text-[#7ef2f7]">
                                      Identity &amp; Ownership
                                    </h3>
                                    <dl className="mt-2 space-y-1 text-[11px]">
                                      <div className="flex justify-between gap-2">
                                        <dt className="text-[#7fa0b3]">Code</dt>
                                        <dd className="font-mono font-semibold text-[#eaf7fc]">{item.resource_code}</dd>
                                      </div>
                                      <div className="flex justify-between gap-2">
                                        <dt className="text-[#7fa0b3]">Entity Type</dt>
                                        <dd className="font-mono text-[#eaf7fc]">{item.resource_type}</dd>
                                      </div>
                                      <div className="flex justify-between gap-2">
                                        <dt className="text-[#7fa0b3]">Organisation</dt>
                                        <dd className="truncate text-right text-[#eaf7fc]">{item.organization_name}</dd>
                                      </div>
                                    </dl>
                                  </div>
                                  <div className="rounded-lg border border-[#17445b]/70 bg-[#04121e] p-3">
                                    <h3 className="font-mono text-[10px] font-bold uppercase text-[#7ef2d4]">
                                      Evidence &amp; Policy
                                    </h3>
                                    <dl className="mt-2 space-y-1 text-[11px]">
                                      <div className="flex justify-between gap-2">
                                        <dt className="text-[#7fa0b3]">Category</dt>
                                        <dd className="font-mono text-[#eaf7fc]">{item.verification_category}</dd>
                                      </div>
                                      <div className="flex justify-between gap-2">
                                        <dt className="text-[#7fa0b3]">Evidence Type</dt>
                                        <dd className="font-mono text-[#eaf7fc]">{item.evidence_type ?? '—'}</dd>
                                      </div>
                                      <div className="flex justify-between gap-2">
                                        <dt className="text-[#7fa0b3]">Reference</dt>
                                        <dd className="truncate font-mono text-[#eaf7fc]">{item.evidence_reference ?? '—'}</dd>
                                      </div>
                                      <div className="flex justify-between gap-2">
                                        <dt className="text-[#7fa0b3]">Method</dt>
                                        <dd className="font-mono text-[#eaf7fc]">{item.verification_method ?? '—'}</dd>
                                      </div>
                                    </dl>
                                  </div>
                                  <div className="rounded-lg border border-[#17445b]/70 bg-[#04121e] p-3">
                                    <h3 className="font-mono text-[10px] font-bold uppercase text-[#fde68a]">
                                      Timestamps &amp; Reason
                                    </h3>
                                    <dl className="mt-2 space-y-1 text-[11px]">
                                      <div className="flex justify-between gap-2">
                                        <dt className="text-[#7fa0b3]">Verified</dt>
                                        <dd className="font-mono text-[#eaf7fc]">
                                          {item.verification_timestamp ? formatIstDateTime(item.verification_timestamp) : '—'}
                                        </dd>
                                      </div>
                                      <div className="flex justify-between gap-2">
                                        <dt className="text-[#7fa0b3]">Expires</dt>
                                        <dd className="font-mono text-[#eaf7fc]">
                                          {item.expiry_timestamp ? formatIstDateTime(item.expiry_timestamp) : '—'}
                                        </dd>
                                      </div>
                                      <div className="flex justify-between gap-2">
                                        <dt className="text-[#7fa0b3]">Next Check</dt>
                                        <dd className="font-mono text-[#eaf7fc]">
                                          {item.next_check_timestamp ? formatIstDateTime(item.next_check_timestamp) : '—'}
                                        </dd>
                                      </div>
                                    </dl>
                                    <p className="mt-2 border-t border-[#17445b]/60 pt-2 text-[10.5px] leading-relaxed text-[#9eb8c7]">
                                      {item.suspension_reason || item.status_reason}
                                    </p>
                                  </div>
                                </div>
                              </td>
                            </tr>
                          ) : null}
                        </Fragment>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <ShowMoreToggle
              expanded={expandedList}
              onToggle={() => setExpandedList((prev) => !prev)}
              totalCount={filtered.length}
              initialCount={INITIAL_ROWS}
              tone="dark"
              controlsId={tableId}
              sectionLabel={`${entityFilter.toLowerCase()} trustnet passports`}
            />
          </>
        ) : null}
      </div>
    </section>
  );
}
