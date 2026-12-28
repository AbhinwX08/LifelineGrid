import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BedDouble,
  CheckCircle2,
  Clock,
  Layers,
  Search,
  ShieldAlert,
  Stethoscope,
  X,
} from 'lucide-react';
import type {
  HospitalCapabilityRow,
  HospitalDepartmentCapacity,
  HospitalServiceRow,
} from '../../services/hospital-ops.service';
import { formatIstDateTime } from '../../utils/datetime';
import { formatDepartmentDisplayName, isCapacitySnapshotStale } from './hospitalFormatters';

type ResourceCategory = 'ALL' | 'CAPABILITY' | 'SERVICE' | 'CAPACITY';
type FreshnessFilter = 'ALL' | 'STALE' | 'CURRENT' | 'UNKNOWN';
type VerificationFilter = 'ALL' | 'VERIFIED_CURRENT' | 'STALE' | 'REPORTED' | 'UNKNOWN';

interface NormalizedResourceItem {
  id: string;
  name: string;
  code: string;
  category: Exclude<ResourceCategory, 'ALL'>;
  categoryLabel: string;
  scope: 'Hospital-wide' | 'Department';
  departmentId: string | null;
  departmentCode: string | null;
  availabilityLabel: string;
  verificationLabel: string | null;
  freshness: Exclude<FreshnessFilter, 'ALL'>;
  timestamp: string | null;
  expiresAt: string | null;
  detailText: string;
}

function normalizeResources(
  capabilities: HospitalCapabilityRow[],
  services: HospitalServiceRow[],
  departments: HospitalDepartmentCapacity[]
): NormalizedResourceItem[] {
  const capItems: NormalizedResourceItem[] = capabilities.map((c) => {
    const vState = c.verification_state || 'UNKNOWN';
    const freshness: Exclude<FreshnessFilter, 'ALL'> =
      vState === 'STALE' ? 'STALE' : vState === 'VERIFIED_CURRENT' ? 'CURRENT' : 'UNKNOWN';
    return {
      id: `cap-${c.id}`,
      name: c.capability_name,
      code: c.capability_code,
      category: 'CAPABILITY',
      categoryLabel: 'Capability',
      scope: 'Hospital-wide',
      departmentId: null,
      departmentCode: null,
      availabilityLabel: 'Listed',
      verificationLabel: vState,
      freshness,
      timestamp: c.last_verified_at,
      expiresAt: null,
      detailText: `Category: ${c.capability_category.replaceAll('_', ' ')} · Hospital-wide capability record`,
    };
  });

  const svcItems: NormalizedResourceItem[] = services.map((s) => ({
    id: `svc-${s.id}`,
    name: s.service_name,
    code: s.service_code,
    category: 'SERVICE',
    categoryLabel: 'Service',
    scope: 'Hospital-wide',
    departmentId: null,
    departmentCode: null,
    availabilityLabel: s.service_status || 'UNKNOWN',
    verificationLabel: null,
    freshness: 'UNKNOWN',
    timestamp: null,
    expiresAt: null,
    detailText: 'Hospital-wide service record (no independent expiry or live telemetry feed)',
  }));

  const deptItems: NormalizedResourceItem[] = departments.map((d) => {
    const stale = isCapacitySnapshotStale(d.expires_at);
    const hasBeds = d.total_beds !== null && d.total_beds > 0 && d.available_beds !== null;
    const occ = hasBeds ? Math.max(0, d.total_beds! - d.available_beds!) : null;
    const pct = hasBeds && occ !== null ? Math.round((occ / d.total_beds!) * 100) : null;
    const freshness: Exclude<FreshnessFilter, 'ALL'> = !d.observed_at
      ? 'UNKNOWN'
      : stale
        ? 'STALE'
        : 'CURRENT';

    return {
      id: `dept-${d.department_id}`,
      name: formatDepartmentDisplayName(d.department_code, d.display_name),
      code: d.department_code,
      category: 'CAPACITY',
      categoryLabel: 'Dept Capacity',
      scope: 'Department',
      departmentId: d.department_id,
      departmentCode: d.department_code,
      availabilityLabel: d.capacity_status ?? 'UNKNOWN',
      verificationLabel: d.verification_state ?? 'UNKNOWN',
      freshness,
      timestamp: d.observed_at,
      expiresAt: d.expires_at,
      detailText: hasBeds
        ? `Avail ${d.available_beds} / Total ${d.total_beds} (Occ ${occ}, ${pct}%) · Crit avail ${d.critical_care_beds_available ?? '—'}`
        : 'No bed snapshot recorded',
    };
  });

  return [...deptItems, ...capItems, ...svcItems];
}

function availabilityPillClass(label: string): string {
  const up = label.toUpperCase();
  if (up === 'OPEN' || up === 'AVAILABLE') return 'border-[#00c99a]/45 bg-[#00c99a]/15 text-[#7ef2d4]';
  if (up === 'CONSTRAINED' || up === 'LIMITED') return 'border-[#ffb547]/45 bg-[#ffb547]/15 text-[#ffd38f]';
  if (up === 'DIVERTING' || up === 'UNAVAILABLE') return 'border-[#ff4d61]/45 bg-[#ff4d61]/15 text-[#ff9aa6]';
  return 'border-[#475569]/70 bg-[#112434] text-[#b4c6d2]';
}

function verificationPillClass(label: string): string {
  const up = label.toUpperCase();
  if (up === 'VERIFIED_CURRENT') return 'border-[#27e8f2]/45 bg-[#27e8f2]/12 text-[#8df4f9]';
  if (up === 'STALE') return 'border-[#ffb547]/45 bg-[#ffb547]/15 text-[#ffd38f]';
  return 'border-[#64748b]/60 bg-[#0d2131] text-[#b4c6d2]';
}

interface HospitalResourceAvailabilityCardProps {
  departments: HospitalDepartmentCapacity[];
  capabilities: HospitalCapabilityRow[];
  services: HospitalServiceRow[];
  loadError?: string | null;
  onSelectDepartment?: (departmentId: string) => void;
  onOpenFullResources: () => void;
}

export function HospitalResourceAvailabilityCard({
  departments,
  capabilities,
  services,
  loadError = null,
  onSelectDepartment,
  onOpenFullResources,
}: HospitalResourceAvailabilityCardProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<ResourceCategory>('ALL');
  const [freshFilter, setFreshFilter] = useState<FreshnessFilter>('ALL');
  const [verFilter, setVerFilter] = useState<VerificationFilter>('ALL');

  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [drawerOpen]);

  const allItems = useMemo(
    () => normalizeResources(capabilities, services, departments),
    [capabilities, services, departments]
  );

  const verifiedCaps = capabilities.filter((c) => c.verification_state === 'VERIFIED_CURRENT').length;
  const staleCaps = capabilities.filter((c) => c.verification_state === 'STALE').length;
  const availServices = services.filter((s) => s.service_status?.toUpperCase() === 'AVAILABLE').length;
  const staleDeptSnapshots = departments.filter((d) => isCapacitySnapshotStale(d.expires_at)).length;

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allItems.filter((item) => {
      if (catFilter !== 'ALL' && item.category !== catFilter) return false;
      if (freshFilter !== 'ALL' && item.freshness !== freshFilter) return false;
      if (verFilter !== 'ALL') {
        if ((item.verificationLabel ?? 'UNKNOWN').toUpperCase() !== verFilter) return false;
      }
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.code.toLowerCase().includes(q) ||
        item.categoryLabel.toLowerCase().includes(q) ||
        item.detailText.toLowerCase().includes(q)
      );
    });
  }, [allItems, search, catFilter, freshFilter, verFilter]);

  const resetFilters = () => {
    setSearch('');
    setCatFilter('ALL');
    setFreshFilter('ALL');
    setVerFilter('ALL');
  };

  return (
    <>
      <div className="lg-hosp-panel flex min-w-0 flex-col justify-between p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-sm font-bold text-[#eaf7fc]">Resource Availability</h2>
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className="inline-flex shrink-0 cursor-pointer items-center gap-1 text-[10px] font-semibold text-[#27e8f2] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27e8f2]"
          >
            <span>Inspect All</span>
            <ArrowRight className="h-3 w-3" aria-hidden="true" />
          </button>
        </div>

        {loadError && allItems.length === 0 ? (
          <p className="mt-4 rounded-xl border border-[#ff4d61]/40 bg-[#ff4d61]/10 p-3 text-[11px] text-[#ff9aa6]">
            Unable to load hospital resource records right now.
          </p>
        ) : allItems.length === 0 ? (
          <p className="mt-4 text-[11px] text-[#96b3c4]">
            No capability, service, or department capacity records are configured.
          </p>
        ) : (
          <div className="mt-3 space-y-2">
            {/* Three honest resource families with independent semantics */}
            <button
              type="button"
              onClick={() => {
                setCatFilter('CAPABILITY');
                setDrawerOpen(true);
              }}
              className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl border border-[#17445b] bg-[#061a2b] px-3 py-2 text-left transition-colors hover:border-[#27e8f2]/55"
            >
              <span className="flex min-w-0 items-center gap-2">
                <Layers className="h-3.5 w-3.5 shrink-0 text-[#27e8f2]" aria-hidden="true" />
                <span className="min-w-0">
                  <span className="block truncate text-[11px] font-bold text-[#eaf7fc]">
                    Capabilities ({capabilities.length})
                  </span>
                  <span className="block font-mono text-[9.5px] text-[#96b3c4]">
                    {verifiedCaps} verified · {staleCaps} stale · Hospital-wide
                  </span>
                </span>
              </span>
              <span className="shrink-0 rounded-full border border-[#27e8f2]/35 bg-[#27e8f2]/12 px-2 py-0.5 font-mono text-[9px] font-bold text-[#8df4f9]">
                TRUSTNET
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setCatFilter('SERVICE');
                setDrawerOpen(true);
              }}
              className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl border border-[#17445b] bg-[#061a2b] px-3 py-2 text-left transition-colors hover:border-[#27e8f2]/55"
            >
              <span className="flex min-w-0 items-center gap-2">
                <Stethoscope className="h-3.5 w-3.5 shrink-0 text-[#00c99a]" aria-hidden="true" />
                <span className="min-w-0">
                  <span className="block truncate text-[11px] font-bold text-[#eaf7fc]">
                    Services ({services.length})
                  </span>
                  <span className="block font-mono text-[9.5px] text-[#96b3c4]">
                    {availServices} available · Hospital-wide
                  </span>
                </span>
              </span>
              <span className="shrink-0 rounded-full border border-[#00c99a]/35 bg-[#00c99a]/12 px-2 py-0.5 font-mono text-[9px] font-bold text-[#7ef2d4]">
                REPORTED
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setCatFilter('CAPACITY');
                setDrawerOpen(true);
              }}
              className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl border border-[#17445b] bg-[#061a2b] px-3 py-2 text-left transition-colors hover:border-[#27e8f2]/55"
            >
              <span className="flex min-w-0 items-center gap-2">
                <BedDouble className="h-3.5 w-3.5 shrink-0 text-[#ffb547]" aria-hidden="true" />
                <span className="min-w-0">
                  <span className="block truncate text-[11px] font-bold text-[#eaf7fc]">
                    Dept Snapshots ({departments.length})
                  </span>
                  <span className="block font-mono text-[9.5px] text-[#96b3c4]">
                    {staleDeptSnapshots > 0 ? `${staleDeptSnapshots} expired · not live` : 'Snapshot dates current'}
                  </span>
                </span>
              </span>
              {staleDeptSnapshots > 0 ? (
                <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-[#ffb547]/45 bg-[#ffb547]/15 px-2 py-0.5 font-mono text-[9px] font-bold text-[#ffd38f]">
                  <AlertTriangle className="h-2.5 w-2.5" aria-hidden="true" />
                  STALE
                </span>
              ) : (
                <span className="shrink-0 rounded-full border border-[#00c99a]/35 bg-[#00c99a]/12 px-2 py-0.5 font-mono text-[9px] font-bold text-[#7ef2d4]">
                  SNAPSHOT
                </span>
              )}
            </button>
          </div>
        )}

        <p className="mt-2.5 text-[9.5px] leading-relaxed text-[#96b3c4]">
          Equipment unit counts (ventilators/monitors) require HMIS telemetry integration.
        </p>
      </div>

      {/* Resource Availability Explorer Drawer */}
      {drawerOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Hospital Resource Availability Explorer"
          className="fixed inset-0 z-50 flex justify-end bg-[#020c14]/75 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDrawerOpen(false);
          }}
        >
          <div className="flex h-full w-full max-w-xl flex-col border-l border-[#17445b] bg-[#041422] shadow-2xl">
            <div className="flex items-center justify-between gap-3 border-b border-[#17445b] px-5 py-4">
              <div className="min-w-0">
                <h3 className="truncate font-display text-base font-extrabold text-[#eaf7fc]">
                  Resource Availability
                </h3>
                <p className="text-[11px] text-[#96b3c4]">
                  Availability, verification, and freshness shown independently ({filteredItems.length} of {allItems.length})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close Resource Availability explorer"
                className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-[#17445b] text-[#a9c2d0] hover:bg-[#0b273b] hover:text-white"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {/* Search & Filters */}
            <div className="space-y-2.5 border-b border-[#17445b] px-5 py-3">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#96b3c4]" aria-hidden="true" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search capability, service, or department…"
                  className="w-full rounded-xl border border-[#17445b] bg-[#061a2b] py-2 pr-3 pl-8 text-xs text-[#eaf7fc] placeholder-[#7c99aa] focus:border-[#27e8f2] focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {(['ALL', 'CAPACITY', 'CAPABILITY', 'SERVICE'] as const).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCatFilter(cat)}
                    className={`cursor-pointer rounded-full px-2.5 py-1 text-[10px] font-bold transition-colors ${
                      catFilter === cat
                        ? 'bg-[#077d73] text-white'
                        : 'border border-[#17445b] bg-[#061a2b] text-[#a9c2d0] hover:text-white'
                    }`}
                  >
                    {cat === 'ALL'
                      ? 'All'
                      : cat === 'CAPACITY'
                        ? `Dept Capacity (${departments.length})`
                        : cat === 'CAPABILITY'
                          ? `Capabilities (${capabilities.length})`
                          : `Services (${services.length})`}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2 text-[10px]">
                <label className="flex items-center gap-1 text-[#96b3c4]">
                  <span>Freshness</span>
                  <select
                    value={freshFilter}
                    onChange={(e) => setFreshFilter(e.target.value as FreshnessFilter)}
                    className="rounded-lg border border-[#17445b] bg-[#061a2b] px-2 py-1 text-[10px] text-[#eaf7fc]"
                  >
                    <option value="ALL">All</option>
                    <option value="STALE">Stale / Expired</option>
                    <option value="CURRENT">Current</option>
                    <option value="UNKNOWN">No timestamp</option>
                  </select>
                </label>
                <label className="flex items-center gap-1 text-[#96b3c4]">
                  <span>Verification</span>
                  <select
                    value={verFilter}
                    onChange={(e) => setVerFilter(e.target.value as VerificationFilter)}
                    className="rounded-lg border border-[#17445b] bg-[#061a2b] px-2 py-1 text-[10px] text-[#eaf7fc]"
                  >
                    <option value="ALL">All</option>
                    <option value="VERIFIED_CURRENT">VERIFIED_CURRENT</option>
                    <option value="STALE">STALE</option>
                    <option value="REPORTED">REPORTED</option>
                    <option value="UNKNOWN">Unverified / N/A</option>
                  </select>
                </label>
                {(search || catFilter !== 'ALL' || freshFilter !== 'ALL' || verFilter !== 'ALL') ? (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="ml-auto cursor-pointer font-semibold text-[#27e8f2] hover:underline"
                  >
                    Reset filters
                  </button>
                ) : null}
              </div>
            </div>

            {/* Records List */}
            <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto px-5 py-4">
              {filteredItems.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#17445b] p-6 text-center">
                  <p className="text-xs font-semibold text-[#eaf7fc]">No matching resource records</p>
                  <p className="mt-1 text-[11px] text-[#96b3c4]">
                    Adjust your search or reset filters to see all available hospital records.
                  </p>
                </div>
              ) : (
                filteredItems.map((item) => (
                  <article
                    key={item.id}
                    className="rounded-xl border border-[#17445b] bg-[#061a2b] p-3.5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-mono text-[9px] text-[#7c99aa] uppercase">
                          {item.categoryLabel} · {item.scope} · {item.code}
                        </p>
                        <h4 className="mt-0.5 text-xs font-bold text-[#eaf7fc]">{item.name}</h4>
                      </div>
                      <div className="flex flex-wrap items-center gap-1">
                        {/* A. Operational Availability */}
                        <span
                          className={`rounded-full border px-2 py-0.5 font-mono text-[8.5px] font-bold ${availabilityPillClass(item.availabilityLabel)}`}
                        >
                          {item.availabilityLabel}
                        </span>
                        {/* B. Verification Status (kept separate!) */}
                        {item.verificationLabel ? (
                          <span
                            className={`inline-flex items-center gap-0.5 rounded-full border px-2 py-0.5 font-mono text-[8.5px] font-bold ${verificationPillClass(item.verificationLabel)}`}
                          >
                            {item.verificationLabel === 'VERIFIED_CURRENT' ? (
                              <CheckCircle2 className="h-2.5 w-2.5" aria-hidden="true" />
                            ) : (
                              <ShieldAlert className="h-2.5 w-2.5" aria-hidden="true" />
                            )}
                            {item.verificationLabel}
                          </span>
                        ) : null}
                        {/* C. Freshness (kept separate!) */}
                        {item.freshness === 'STALE' ? (
                          <span className="inline-flex items-center gap-0.5 rounded-full border border-[#ffb547]/45 bg-[#ffb547]/15 px-2 py-0.5 font-mono text-[8.5px] font-bold text-[#ffd38f]">
                            <AlertTriangle className="h-2.5 w-2.5" aria-hidden="true" />
                            STALE
                          </span>
                        ) : item.freshness === 'UNKNOWN' ? (
                          <span className="inline-flex items-center gap-0.5 rounded-full border border-[#475569]/60 bg-[#0d2131] px-2 py-0.5 font-mono text-[8.5px] text-[#96b3c4]">
                            <Clock className="h-2.5 w-2.5" aria-hidden="true" />
                            NO LIVE FEED
                          </span>
                        ) : null}
                      </div>
                    </div>

                    <p className="mt-1.5 text-[11px] text-[#c6dce8]">{item.detailText}</p>
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 font-mono text-[9.5px] text-[#96b3c4]">
                      <span>
                        {item.timestamp ? `Observed/Verified: ${formatIstDateTime(item.timestamp)}` : 'Timestamp not recorded'}
                        {item.expiresAt ? ` · Expires ${formatIstDateTime(item.expiresAt)}` : ''}
                      </span>
                      {item.departmentId && onSelectDepartment ? (
                        <button
                          type="button"
                          onClick={() => {
                            setDrawerOpen(false);
                            onSelectDepartment(item.departmentId!);
                          }}
                          className="inline-flex cursor-pointer items-center gap-1 font-sans text-[10px] font-semibold text-[#27e8f2] hover:underline"
                        >
                          <span>Open Dept Directory</span>
                          <ArrowRight className="h-3 w-3" aria-hidden="true" />
                        </button>
                      ) : null}
                    </div>
                  </article>
                ))
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#17445b] px-5 py-3 text-[10px] text-[#96b3c4]">
              <span>Services &amp; capabilities remain hospital-wide (not department-assigned).</span>
              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  onOpenFullResources();
                }}
                className="cursor-pointer font-semibold text-[#27e8f2] hover:underline"
              >
                Open Resources Tab →
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
