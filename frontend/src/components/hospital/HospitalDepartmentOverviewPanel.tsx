import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpDown,
  BarChart3,
  Clock,
  Info,
  PieChart,
  TrendingUp,
} from 'lucide-react';
import type { HospitalDepartmentCapacity } from '../../services/hospital-ops.service';
import { formatIstDateTime } from '../../utils/datetime';
import {
  buildCapacityInsights,
  CAPACITY_STATUS_META,
  summarizeHospitalCapacity,
  type CapacityDisplayStatus,
  type DepartmentCapacityMetric,
} from './departmentCapacityAnalytics';

type StatusFilter = 'ALL' | 'HIGH' | 'MODERATE' | 'AVAILABLE' | 'UNAVAILABLE';
type SortMode = 'utilization' | 'available' | 'total' | 'name';
type ViewMode = 'ring' | 'bars';

const SEGMENT_HEX: Record<CapacityDisplayStatus, string> = {
  AVAILABLE: '#00c99a',
  MODERATE: '#ffb547',
  HIGH: '#ff4d61',
  AT_CAPACITY: '#ff2f49',
  UNAVAILABLE: '#64748b',
};

interface HospitalDepartmentOverviewPanelProps {
  departments: HospitalDepartmentCapacity[];
  isSimulatedData?: boolean;
  onSelectDepartment?: (departmentId: string) => void;
  onViewAnalytics: () => void;
}

function DepartmentDonutStage({
  items,
  totalCapacity,
  occupiedCapacity,
  overallUtilPct,
  overallLabel,
  activeId,
  onHover,
  onSelect,
}: {
  items: DepartmentCapacityMetric[];
  totalCapacity: number | null;
  occupiedCapacity: number | null;
  overallUtilPct: number | null;
  overallLabel: string;
  activeId: string | null;
  onHover: (id: string | null) => void;
  onSelect?: (id: string) => void;
}) {
  const valid = items.filter((d) => d.isValidForAggregation && d.totalCapacity !== null && d.totalCapacity > 0);
  const sumTotal = valid.reduce((s, d) => s + (d.totalCapacity ?? 0), 0);

  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  const gapPx = valid.length > 1 ? 3 : 0;

  let cumulative = 0;
  const segments = valid.map((d) => {
    const share = sumTotal > 0 ? (d.totalCapacity ?? 0) / sumTotal : 0;
    const rawLen = share * circumference;
    const dashLen = Math.max(4, rawLen - gapPx);
    const offset = -cumulative;
    cumulative += rawLen;
    return {
      dept: d,
      dashLen,
      offset,
      color: SEGMENT_HEX[d.displayStatus],
    };
  });

  const activeDept = activeId ? items.find((d) => d.departmentId === activeId) ?? null : null;

  const leftPills = items.filter((_, i) => i % 2 === 0);
  const rightPills = items.filter((_, i) => i % 2 === 1);

  const renderPill = (d: DepartmentCapacityMetric) => {
    const meta = CAPACITY_STATUS_META[d.displayStatus];
    const isActive = activeId === d.departmentId;
    return (
      <button
        key={d.departmentId}
        type="button"
        onMouseEnter={() => onHover(d.departmentId)}
        onMouseLeave={() => onHover(null)}
        onFocus={() => onHover(d.departmentId)}
        onBlur={() => onHover(null)}
        onClick={() => onSelect?.(d.departmentId)}
        aria-label={`${d.displayName} (${d.departmentCode}): ${
          d.isValidForAggregation
            ? `${d.occupiedCapacity}/${d.totalCapacity} occupied (${d.utilizationPercentage}%), ${meta.label}`
            : meta.label
        }. Click to open department details.`}
        className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-full border px-3 py-1.5 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27e8f2] ${
          isActive
            ? 'border-[#27e8f2]/75 bg-[#0a2d44] shadow-[0_0_16px_-6px_rgba(39,232,242,0.6)]'
            : 'border-[#17445b] bg-[#061a2b]/90 hover:border-[#27e8f2]/55'
        }`}
      >
        <span className="flex min-w-0 items-center gap-2">
          <span
            className="h-2.5 w-2.5 shrink-0 rounded-full"
            style={{ backgroundColor: SEGMENT_HEX[d.displayStatus] }}
            aria-hidden="true"
          />
          <span className="truncate text-[11px] font-semibold text-[#eaf7fc]">
            {d.shortLabel}
          </span>
        </span>
        <span className="shrink-0 font-mono text-[10px] font-bold text-[#a9c2d0] tabular-nums">
          {d.utilizationPercentage !== null ? `${d.utilizationPercentage}%` : '—'}
        </span>
      </button>
    );
  };

  return (
    <div
      className="relative overflow-hidden rounded-xl border border-[#17445b]/80 bg-[#041422] p-4"
      style={{
        backgroundImage:
          'linear-gradient(to right, rgba(39,232,242,0.04) 1px, transparent 1px), linear-gradient(to bottom, rgba(39,232,242,0.04) 1px, transparent 1px)',
        backgroundSize: '22px 22px',
      }}
    >
      {/* Subtle radial backlight matching LifelineGrid cyan/teal palette */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_50%,rgba(0,213,232,0.12)_0%,transparent_62%)]"
      />

      <div className="relative z-10 grid items-center gap-4 sm:grid-cols-[minmax(0,1fr)_168px_minmax(0,1fr)]">
        {/* Left department pills */}
        <div className="hidden space-y-2.5 sm:block">{leftPills.map(renderPill)}</div>

        {/* Central Interactive Segmented Donut Ring */}
        <div className="relative mx-auto flex h-[168px] w-[168px] items-center justify-center">
          <svg
            viewBox="0 0 148 148"
            className="h-full w-full -rotate-90"
            role="img"
            aria-label="Hospital department capacity distribution ring"
          >
            <circle
              cx="74"
              cy="74"
              r={radius}
              fill="none"
              stroke="#0f2c40"
              strokeWidth="18"
            />
            {segments.map(({ dept, dashLen, offset, color }) => {
              const isSelected = activeId === dept.departmentId;
              const isDimmed = activeId !== null && !isSelected;
              return (
                <circle
                  key={dept.departmentId}
                  cx="74"
                  cy="74"
                  r={radius}
                  fill="none"
                  stroke={color}
                  strokeWidth={isSelected ? 22 : 18}
                  strokeDasharray={`${dashLen} ${circumference}`}
                  strokeDashoffset={offset}
                  className="cursor-pointer transition-all duration-200"
                  style={{ opacity: isDimmed ? 0.25 : 1 }}
                  onMouseEnter={() => onHover(dept.departmentId)}
                  onMouseLeave={() => onHover(null)}
                  onClick={() => onSelect?.(dept.departmentId)}
                />
              );
            })}
          </svg>

          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-3 text-center">
            <p className="font-display text-2xl leading-none font-extrabold text-[#eaf7fc] tabular-nums">
              {activeDept
                ? activeDept.utilizationPercentage !== null
                  ? `${activeDept.utilizationPercentage}%`
                  : '—'
                : overallUtilPct !== null
                  ? `${overallUtilPct}%`
                  : '—'}
            </p>
            <p className="mt-1 max-w-[94px] truncate text-[9.5px] font-bold text-[#7ef2f7]">
              {activeDept ? activeDept.shortLabel : overallLabel}
            </p>
            <p className="mt-0.5 font-mono text-[8.5px] text-[#96b3c4] tabular-nums">
              {activeDept
                ? activeDept.isValidForAggregation
                  ? `${activeDept.occupiedCapacity}/${activeDept.totalCapacity} beds`
                  : 'No data'
                : totalCapacity !== null && occupiedCapacity !== null
                  ? `${occupiedCapacity}/${totalCapacity} beds`
                  : 'No data'}
            </p>
          </div>
        </div>

        {/* Right department pills */}
        <div className="hidden space-y-2.5 sm:block">{rightPills.map(renderPill)}</div>

        {/* Mobile compact pill grid */}
        <div className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2 sm:hidden">
          {items.map(renderPill)}
        </div>
      </div>
    </div>
  );
}

export function HospitalDepartmentOverviewPanel({
  departments,
  isSimulatedData,
  onSelectDepartment,
  onViewAnalytics,
}: HospitalDepartmentOverviewPanelProps) {
  const showSimulatedBadge =
    Boolean(isSimulatedData) ||
    departments.some((d) =>
      /SIMULAT|DEMO/i.test((d as { capacity_source?: string | null }).capacity_source ?? '')
    );
  const [viewMode, setViewMode] = useState<ViewMode>('ring');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [sortMode, setSortMode] = useState<SortMode>('utilization');
  const [hoveredDeptId, setHoveredDeptId] = useState<string | null>(null);

  const summary = useMemo(() => summarizeHospitalCapacity(departments), [departments]);
  const insights = useMemo(() => buildCapacityInsights(summary), [summary]);

  const countsByStatus = useMemo(() => {
    const counts: Record<CapacityDisplayStatus, number> = {
      AVAILABLE: 0,
      MODERATE: 0,
      HIGH: 0,
      AT_CAPACITY: 0,
      UNAVAILABLE: 0,
    };
    for (const d of summary.departments) {
      counts[d.displayStatus] += 1;
    }
    return counts;
  }, [summary.departments]);

  const filteredAndSorted = useMemo(() => {
    const list = summary.departments.filter((d) => {
      if (statusFilter === 'ALL') return true;
      if (statusFilter === 'HIGH') {
        return d.displayStatus === 'HIGH' || d.displayStatus === 'AT_CAPACITY';
      }
      return d.displayStatus === statusFilter;
    });

    return [...list].sort((a, b) => {
      if (sortMode === 'utilization') {
        return (b.utilizationPercentage ?? -1) - (a.utilizationPercentage ?? -1);
      }
      if (sortMode === 'available') {
        return (b.availableCapacity ?? -1) - (a.availableCapacity ?? -1);
      }
      if (sortMode === 'total') {
        return (b.totalCapacity ?? -1) - (a.totalCapacity ?? -1);
      }
      return a.displayName.localeCompare(b.displayName);
    });
  }, [summary.departments, statusFilter, sortMode]);

  const maxCap = Math.max(1, summary.reporting.maxDepartmentCapacity);
  const { totals, reporting } = summary;
  const overallStatusMeta =
    CAPACITY_STATUS_META[
      totals.utilizationPercentage === null
        ? 'UNAVAILABLE'
        : totals.utilizationPercentage >= 100
          ? 'AT_CAPACITY'
          : totals.utilizationPercentage >= 80
            ? 'HIGH'
            : totals.utilizationPercentage >= 60
              ? 'MODERATE'
              : 'AVAILABLE'
    ];

  return (
    <div className="lg-hosp-panel flex min-w-0 flex-col gap-3.5 p-4">
      {/* Header + Ring/Bars toggle */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-display text-sm font-bold text-[#eaf7fc]">
              Department Overview
            </h2>
            <span className="rounded-full border border-[#17445b] bg-[#061a2b] px-2 py-0.5 font-mono text-[9px] font-semibold text-[#8df4f9]">
              {reporting.reportingDepartments}/{reporting.totalConfigured} reporting
            </span>
            {showSimulatedBadge ? (
              <span
                title="Synthetic demonstration bed counts — not live hospital-confirmed availability."
                className="rounded-full border border-[#ffb547]/45 bg-[#2a2114]/75 px-2 py-0.5 font-mono text-[9px] font-bold uppercase text-[#ffd38f]"
              >
                SIMULATED · DEMO DATA
              </span>
            ) : null}
            {reporting.staleDepartments > 0 ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-[#ffb547]/45 bg-[#ffb547]/15 px-2 py-0.5 font-mono text-[9px] font-bold text-[#ffd38f]">
                <AlertTriangle className="h-2.5 w-2.5" aria-hidden="true" />
                {reporting.staleDepartments} STALE
              </span>
            ) : null}
          </div>
          <p className="mt-0.5 text-[10.5px] text-[#96b3c4]">
            {viewMode === 'ring'
              ? 'Hover or select a department pill to inspect share & utilization (not live telemetry)'
              : 'Proportional horizontal capacity comparison scaled to largest department'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div
            role="group"
            aria-label="Department chart view mode"
            className="inline-flex rounded-lg border border-[#17445b] bg-[#061a2b] p-0.5 text-[10px]"
          >
            <button
              type="button"
              onClick={() => setViewMode('ring')}
              aria-pressed={viewMode === 'ring'}
              className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-0.5 font-semibold transition-colors ${
                viewMode === 'ring' ? 'bg-[#0d3549] text-[#7ef2f7]' : 'text-[#91a7b6] hover:text-white'
              }`}
            >
              <PieChart className="h-3 w-3" aria-hidden="true" />
              <span>Ring</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('bars')}
              aria-pressed={viewMode === 'bars'}
              className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-0.5 font-semibold transition-colors ${
                viewMode === 'bars' ? 'bg-[#0d3549] text-[#7ef2f7]' : 'text-[#91a7b6] hover:text-white'
              }`}
            >
              <BarChart3 className="h-3 w-3" aria-hidden="true" />
              <span>Bars</span>
            </button>
          </div>
          <button
            type="button"
            onClick={onViewAnalytics}
            className="inline-flex shrink-0 cursor-pointer items-center gap-1 text-[10px] font-semibold text-[#27e8f2] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27e8f2]"
          >
            <span>Analytics</span>
            <ArrowRight className="h-3 w-3" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Layer A: Compact Hospital-Wide Capacity Summary Strip */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div className="rounded-xl border border-[#17445b]/80 bg-[#061a2b]/90 px-3 py-2">
          <p className="font-mono text-[9px] text-[#96b3c4] uppercase">Total</p>
          <p className="font-display text-base leading-tight font-extrabold text-[#eaf7fc] tabular-nums">
            {totals.totalCapacity ?? '—'}
          </p>
          <p className="text-[9.5px] text-[#7c99aa]">beds reported</p>
        </div>
        <div className="rounded-xl border border-[#17445b]/80 bg-[#061a2b]/90 px-3 py-2">
          <p className="font-mono text-[9px] text-[#96b3c4] uppercase">Occupied</p>
          <p className="font-display text-base leading-tight font-extrabold text-[#eaf7fc] tabular-nums">
            {totals.occupiedCapacity ?? '—'}
          </p>
          <p className="text-[9.5px] text-[#7c99aa]">derived snapshot</p>
        </div>
        <div className="rounded-xl border border-[#17445b]/80 bg-[#061a2b]/90 px-3 py-2">
          <p className="font-mono text-[9px] text-[#96b3c4] uppercase">Available</p>
          <p className="font-display text-base leading-tight font-extrabold text-[#7ef2d4] tabular-nums">
            {totals.availableCapacity ?? '—'}
          </p>
          <p className="text-[9.5px] text-[#7c99aa]">remaining beds</p>
        </div>
        <div className="rounded-xl border border-[#17445b]/80 bg-[#061a2b]/90 px-3 py-2">
          <p className="font-mono text-[9px] text-[#96b3c4] uppercase">Utilization</p>
          <div className="flex items-baseline gap-1.5">
            <p className="font-display text-base leading-tight font-extrabold text-[#eaf7fc] tabular-nums">
              {totals.utilizationPercentage !== null ? `${totals.utilizationPercentage}%` : '—'}
            </p>
            <span className={`inline-block h-2 w-2 rounded-full ${overallStatusMeta.dotClass}`} aria-hidden="true" />
          </div>
          <p className="truncate text-[9.5px] text-[#7c99aa]">{overallStatusMeta.shortLabel}</p>
        </div>
      </div>

      {/* Filters & Sort Controls */}
      {summary.departments.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1" role="tablist" aria-label="Filter departments by utilization status">
            {(
              [
                { id: 'ALL', label: `All (${summary.departments.length})` },
                { id: 'HIGH', label: `High (${countsByStatus.HIGH + countsByStatus.AT_CAPACITY})` },
                { id: 'MODERATE', label: `Moderate (${countsByStatus.MODERATE})` },
                { id: 'AVAILABLE', label: `Available (${countsByStatus.AVAILABLE})` },
                { id: 'UNAVAILABLE', label: `Unavailable (${countsByStatus.UNAVAILABLE})` },
              ] as const
            )
              .filter((t) => t.id === 'ALL' || !t.label.endsWith('(0)'))
              .map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={statusFilter === tab.id}
                  onClick={() => setStatusFilter(tab.id)}
                  className={`cursor-pointer rounded-full px-2.5 py-0.5 text-[9.5px] font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27e8f2] ${
                    statusFilter === tab.id
                      ? 'bg-[#077d73] text-white'
                      : 'border border-[#17445b] bg-[#061a2b] text-[#a9c2d0] hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
          </div>

          <label className="inline-flex items-center gap-1 text-[9.5px] text-[#96b3c4]">
            <ArrowUpDown className="h-3 w-3 text-[#27e8f2]" aria-hidden="true" />
            <span className="sr-only">Sort departments by</span>
            <select
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as SortMode)}
              className="rounded-lg border border-[#17445b] bg-[#061a2b] px-2 py-0.5 text-[9.5px] text-[#eaf7fc]"
            >
              <option value="utilization">Sort: Utilization</option>
              <option value="available">Sort: Available beds</option>
              <option value="total">Sort: Total capacity</option>
              <option value="name">Sort: Name</option>
            </select>
          </label>
        </div>
      ) : null}

      {/* Layer B: Interactive Segmented Ring (default) OR Proportional Horizontal Stacked Bars */}
      {summary.departments.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#17445b] p-6 text-center text-[11px] text-[#96b3c4]">
          No departments configured for this hospital.
        </div>
      ) : filteredAndSorted.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#17445b] p-4 text-center">
          <p className="text-[11px] text-[#96b3c4]">No departments match the selected utilization filter.</p>
          <button
            type="button"
            onClick={() => setStatusFilter('ALL')}
            className="mt-1 cursor-pointer text-[10px] font-semibold text-[#27e8f2] hover:underline"
          >
            Reset filter
          </button>
        </div>
      ) : viewMode === 'ring' ? (
        <DepartmentDonutStage
          items={filteredAndSorted}
          totalCapacity={totals.totalCapacity}
          occupiedCapacity={totals.occupiedCapacity}
          overallUtilPct={totals.utilizationPercentage}
          overallLabel={overallStatusMeta.shortLabel}
          activeId={hoveredDeptId}
          onHover={setHoveredDeptId}
          onSelect={onSelectDepartment}
        />
      ) : (
        <div
          className="space-y-2"
          role="list"
          aria-label="Department capacity comparison bars scaled to largest department"
        >
          {filteredAndSorted.map((d) => {
            const meta = CAPACITY_STATUS_META[d.displayStatus];
            const barWidthPct =
              d.isValidForAggregation && d.totalCapacity !== null
                ? Math.max(12, Math.round((d.totalCapacity / maxCap) * 100))
                : 0;
            const occSharePct =
              d.isValidForAggregation && d.totalCapacity && d.occupiedCapacity !== null
                ? Math.max(0, Math.min(100, (d.occupiedCapacity / d.totalCapacity) * 100))
                : 0;
            const isHovered = hoveredDeptId === d.departmentId;

            return (
              <div key={d.departmentId} role="listitem">
                <button
                  type="button"
                  onClick={() => onSelectDepartment?.(d.departmentId)}
                  onMouseEnter={() => setHoveredDeptId(d.departmentId)}
                  onMouseLeave={() => setHoveredDeptId(null)}
                  onFocus={() => setHoveredDeptId(d.departmentId)}
                  onBlur={() => setHoveredDeptId(null)}
                  aria-label={`${d.displayName} (${d.departmentCode}): ${
                    d.isValidForAggregation
                      ? `${d.occupiedCapacity} occupied, ${d.availableCapacity} available of ${d.totalCapacity} total (${d.utilizationPercentage}%), ${meta.label}`
                      : meta.label
                  }${d.isStale ? ', stale snapshot' : ''}. Click to open department details.`}
                  className={`w-full cursor-pointer rounded-xl border p-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27e8f2] ${
                    isHovered
                      ? 'border-[#27e8f2]/65 bg-[#0a2a40]'
                      : 'border-[#17445b]/70 bg-[#061a2b]/80 hover:border-[#27e8f2]/45'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span className="truncate text-[11.5px] font-bold text-[#eaf7fc]">
                        {d.displayName}
                      </span>
                      <span className="hidden font-mono text-[8.5px] text-[#7c99aa] sm:inline">
                        {d.departmentCode}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 font-mono text-[8.5px] font-bold ${meta.badgeClass}`}
                      >
                        <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} aria-hidden="true" />
                        {meta.shortLabel}
                      </span>
                      <span className="font-mono text-[10.5px] font-bold text-[#eaf7fc] tabular-nums">
                        {d.utilizationPercentage !== null ? `${d.utilizationPercentage}%` : '—'}
                      </span>
                    </div>
                  </div>

                  {d.isValidForAggregation && d.totalCapacity !== null ? (
                    <div className="mt-1.5 flex items-center gap-2">
                      <div className="h-3.5 min-w-0 flex-1 overflow-hidden rounded-md bg-[#041422]">
                        <div
                          className="flex h-full overflow-hidden rounded-md border border-[#1d546e]/70 bg-[#0d3549]"
                          style={{ width: `${barWidthPct}%` }}
                        >
                          <div
                            className={`h-full transition-all ${meta.barOccupiedClass}`}
                            style={{ width: `${occSharePct}%` }}
                            title={`Occupied: ${d.occupiedCapacity}`}
                          />
                        </div>
                      </div>
                      <span className="shrink-0 font-mono text-[9.5px] text-[#c6dce8] tabular-nums">
                        {d.occupiedCapacity} occ ·{' '}
                        <span className="text-[#7ef2d4]">{d.availableCapacity} avail</span> /{' '}
                        {d.totalCapacity}
                      </span>
                    </div>
                  ) : (
                    <p className="mt-1.5 flex items-center gap-1 text-[10px] text-[#ffd38f]">
                      <Info className="h-3 w-3 shrink-0" aria-hidden="true" />
                      <span>{d.dataQualityWarning ?? 'Capacity data unavailable'}</span>
                    </p>
                  )}
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Legend */}
      {summary.departments.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-2 text-[9px] text-[#96b3c4]">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-xs bg-[#00c99a]" aria-hidden="true" />
              &lt;60% Available
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-xs bg-[#ffb547]" aria-hidden="true" />
              60–79% Moderate
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-xs bg-[#ff4d61]" aria-hidden="true" />
              ≥80% High / Full
            </span>
          </div>
          <span className="font-mono text-[8.5px]">Scale max: {maxCap} beds</span>
        </div>
      ) : null}

      {/* Layer C: Concise Data-Backed Operational Insights + Freshness Footer */}
      {summary.departments.length > 0 ? (
        <div className="grid gap-1.5 border-t border-[#17445b]/70 pt-2.5 text-[10px] sm:grid-cols-2">
          {insights.highestUtilization ? (
            <p className="flex items-center gap-1.5 text-[#c6dce8]">
              <TrendingUp className="h-3 w-3 shrink-0 text-[#ff7888]" aria-hidden="true" />
              <span className="truncate">
                Highest util:{' '}
                <strong className="text-[#eaf7fc]">{insights.highestUtilization.displayName}</strong>{' '}
                ({insights.highestUtilization.utilizationPercentage}%)
              </span>
            </p>
          ) : null}
          {insights.greatestAvailable ? (
            <p className="flex items-center gap-1.5 text-[#c6dce8]">
              <span className="h-2 w-2 shrink-0 rounded-full bg-[#00c99a]" aria-hidden="true" />
              <span className="truncate">
                Most open:{' '}
                <strong className="text-[#eaf7fc]">{insights.greatestAvailable.displayName}</strong>{' '}
                ({insights.greatestAvailable.availableCapacity} beds)
              </span>
            </p>
          ) : null}
          <p className="flex items-center gap-1.5 font-mono text-[9px] text-[#96b3c4] sm:col-span-2">
            <Clock className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
            <span>
              {reporting.latestObservedAt
                ? `Latest snapshot: ${formatIstDateTime(reporting.latestObservedAt)}`
                : 'No observation timestamp recorded'}
              {reporting.hasMixedTimestamps ? ' (mixed dept timestamps)' : ''}
              {reporting.duplicateCount > 0 ? ` · ${reporting.duplicateCount} duplicate excluded` : ''}
            </span>
          </p>
        </div>
      ) : null}
    </div>
  );
}
