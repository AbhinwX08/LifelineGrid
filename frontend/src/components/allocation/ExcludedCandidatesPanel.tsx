import { Fragment, useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, ShieldBan } from 'lucide-react';
import type { RecommendationCandidateItem } from '../../services/allocation.service';
import { ShowMoreToggle } from '../ui/ShowMoreToggle';
import { AmbulanceEligibilityTable } from './AmbulanceEligibilityTable';
import {
  getPrimaryExclusion,
  getRowPrimaryStatus,
  getVerificationMeta,
  summarizeExcludedCounts,
  type TruthStateFilter,
} from './excludedPresenter';

interface ExcludedCandidatesPanelProps {
  candidates: RecommendationCandidateItem[];
  evaluatedAt: string;
}

const INITIAL_ROWS = 6;

export function ExcludedCandidatesPanel({
  candidates,
  evaluatedAt,
}: ExcludedCandidatesPanelProps) {
  const [filter, setFilter] = useState<TruthStateFilter>('ALL');
  const [expandedList, setExpandedList] = useState(false);
  const [openRowId, setOpenRowId] = useState<string | null>(null);

  useEffect(() => {
    setExpandedList(false);
    setOpenRowId(null);
  }, [filter, evaluatedAt]);

  const counts = useMemo(() => summarizeExcludedCounts(candidates), [candidates]);

  const filtered = useMemo(() => {
    if (filter === 'ALL') return candidates;
    return candidates.filter((c) => c.readinessFreshnessState === filter);
  }, [candidates, filter]);

  const visibleRows = expandedList ? filtered : filtered.slice(0, INITIAL_ROWS);

  const filterOptions: Array<{ key: TruthStateFilter; label: string; count: number }> = [
    { key: 'ALL', label: 'All', count: counts.total },
    { key: 'SUSPENDED', label: 'Suspended', count: counts.suspended },
    { key: 'STALE', label: 'Stale', count: counts.stale },
    { key: 'REPORTED', label: 'Reported', count: counts.reported },
    { key: 'UNKNOWN', label: 'Unknown', count: counts.unknown },
    { key: 'VERIFIED_CURRENT', label: 'Verified Current', count: counts.verifiedCurrent },
  ];

  return (
    <section className="rounded-xl border border-[#17445b] bg-[#061a2b] p-4 text-[#eaf7fc]">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#17445b]/80 pb-3">
        <div>
          <h3 className="flex items-center gap-2 font-display text-sm font-extrabold text-[#eaf7fc]">
            <ShieldBan className="h-4 w-4 text-[#ff6b7d]" aria-hidden="true" />
            <span>Edge Case / Failure Testing — Excluded Resources</span>
          </h3>
          <p className="mt-0.5 text-[11px] text-[#89a8ba]">
            Blocked before ranking during safety checks. Preserved separately from happy-path demo units.
          </p>
        </div>
        <span className="rounded-full border border-[#ff4d61]/35 bg-[#ff4d61]/12 px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#ff9aa6]">
          {counts.total} Excluded
        </span>
      </div>

      {/* Compact Calculated Summary */}
      <dl className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div className="rounded-lg border border-[#17445b]/80 bg-[#041421] px-3 py-2">
          <dt className="text-[10px] text-[#89a8ba]">Total Excluded</dt>
          <dd className="font-mono text-base font-extrabold text-[#eaf7fc] tabular-nums">
            {counts.total}
          </dd>
        </div>
        <div className="rounded-lg border border-[#ff4d61]/30 bg-[#1a0d15]/80 px-3 py-2">
          <dt className="text-[10px] text-[#fca5a5]">Suspended</dt>
          <dd className="font-mono text-base font-extrabold text-[#ff9aa6] tabular-nums">
            {counts.suspended}
          </dd>
        </div>
        <div className="rounded-lg border border-[#f59e0b]/30 bg-[#1c160c]/80 px-3 py-2">
          <dt className="text-[10px] text-[#fde68a]">Stale</dt>
          <dd className="font-mono text-base font-extrabold text-[#fcd34d] tabular-nums">
            {counts.stale}
          </dd>
        </div>
        <div className="rounded-lg border border-[#64748b]/40 bg-[#091c2b] px-3 py-2">
          <dt className="text-[10px] text-[#cbd5e1]">Needs Verification</dt>
          <dd className="font-mono text-base font-extrabold text-[#e2e8f0] tabular-nums">
            {counts.needsVerification}
          </dd>
        </div>
      </dl>

      {/* Filter Pills */}
      <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Filter excluded candidates by verification state">
        {filterOptions.map((opt) => {
          const active = filter === opt.key;
          return (
            <button
              key={opt.key}
              type="button"
              onClick={() => setFilter(opt.key)}
              aria-pressed={active}
              className={`cursor-pointer rounded-full border px-2.5 py-1 text-[10.5px] font-semibold transition-colors ${
                active
                  ? 'border-[#27e8f2]/70 bg-[#0e3f55] text-[#eaf7fc]'
                  : 'border-[#17445b] bg-[#041421] text-[#89a8ba] hover:border-[#27e8f2]/40 hover:text-[#eaf7fc]'
              }`}
            >
              {opt.label} <span className="font-mono opacity-80">({opt.count})</span>
            </button>
          );
        })}
      </div>

      {/* Simplified 4-Column Table */}
      <div
        id="excluded-candidates-table"
        className="mt-3 overflow-x-auto rounded-lg border border-[#17445b]/80 bg-[#041421]"
      >
        <table className="w-full min-w-[580px] text-left text-xs">
          <thead>
            <tr className="border-b border-[#17445b]/80 bg-[#082034] text-[10px] uppercase tracking-wide text-[#89a8ba]">
              <th className="px-3.5 py-2.5 font-mono font-bold">Unit</th>
              <th className="px-3.5 py-2.5 font-mono font-bold">Status</th>
              <th className="px-3.5 py-2.5 font-mono font-bold">Primary Reason</th>
              <th className="px-3.5 py-2.5 text-right font-mono font-bold">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#17445b]/50">
            {visibleRows.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-4 py-6 text-center text-xs text-[#89a8ba]">
                  No excluded resources match this filter.
                </td>
              </tr>
            ) : (
              visibleRows.map((c) => {
                const isOpen = openRowId === c.candidateId;
                const rowStatus = getRowPrimaryStatus(c);
                const verifyMeta = getVerificationMeta(c.readinessFreshnessState);
                const { primaryLabel, remainingCount } = getPrimaryExclusion(c.exclusionCodes);

                return (
                  <Fragment key={c.candidateId}>
                    <tr className="transition-colors hover:bg-[#082236]">
                      {/* 1. Unit */}
                      <td className="px-3.5 py-2.5 whitespace-nowrap">
                        <div className="font-mono text-xs font-bold text-[#eaf7fc]">
                          {c.vehicleCode}
                        </div>
                        <div className="text-[10px] text-[#7fa0b3]">
                          {c.ambulanceTypeCode}
                        </div>
                      </td>

                      {/* 2. Status (separating eligibility from verification) */}
                      <td className="px-3.5 py-2.5 whitespace-nowrap">
                        <div className={`inline-flex items-center gap-1.5 text-[11px] font-semibold ${rowStatus.textClass}`}>
                          <span className={`h-1.5 w-1.5 rounded-full ${rowStatus.dotClass}`} aria-hidden="true" />
                          <span>{rowStatus.label}</span>
                        </div>
                        <div className="mt-0.5 text-[9.5px] text-[#7fa0b3]">
                          Not eligible · {verifyMeta.label}
                        </div>
                      </td>

                      {/* 3. Primary Reason (short 2-5 words + "+N more") */}
                      <td className="px-3.5 py-2.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11.5px] font-medium text-[#d7eaf3]">
                            {primaryLabel}
                          </span>
                          {remainingCount > 0 ? (
                            <span className="rounded bg-[#102d42] px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-[#8fb4c8]">
                              +{remainingCount} more
                            </span>
                          ) : null}
                        </div>
                      </td>

                      {/* 4. Action */}
                      <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() =>
                            setOpenRowId((prev) => (prev === c.candidateId ? null : c.candidateId))
                          }
                          aria-expanded={isOpen}
                          aria-controls={`excluded-detail-${c.candidateId}`}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[#1e5c78] bg-[#0a2a3b] px-2.5 py-1 text-[10.5px] font-semibold text-[#7ef2f7] hover:border-[#27e8f2]/70 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#27e8f2]"
                        >
                          <span>{isOpen ? 'Hide Details' : 'View Details'}</span>
                          {isOpen ? (
                            <ChevronUp className="h-3 w-3" aria-hidden="true" />
                          ) : (
                            <ChevronDown className="h-3 w-3" aria-hidden="true" />
                          )}
                        </button>
                      </td>
                    </tr>

                    {isOpen ? (
                      <tr id={`excluded-detail-${c.candidateId}`} className="bg-[#051827]">
                        <td colSpan={4} className="p-3.5">
                          <div className="space-y-3">
                            <div className="grid gap-2 rounded-lg border border-[#17445b]/70 bg-[#04121e] p-3 text-[11px] sm:grid-cols-2 lg:grid-cols-4">
                              <div>
                                <p className="text-[10px] text-[#7fa0b3]">Provider</p>
                                <p className="font-semibold text-[#eaf7fc]">
                                  {c.operatorName.replace(/\s*\[DEMO\]/gi, '')}
                                </p>
                              </div>
                              <div>
                                <p className="text-[10px] text-[#7fa0b3]">Vehicle Category</p>
                                <p className="font-mono font-semibold text-[#eaf7fc]">{c.ambulanceTypeCode}</p>
                              </div>
                              <div>
                                <p className="text-[10px] text-[#7fa0b3]">Home District</p>
                                <p className="font-mono text-[#eaf7fc]">{c.homeZoneCode ?? 'Unavailable'}</p>
                              </div>
                              <div>
                                <p className="text-[10px] text-[#7fa0b3]">Verification Status</p>
                                <p className="font-semibold text-[#eaf7fc]">{verifyMeta.label}</p>
                              </div>
                            </div>
                            <AmbulanceEligibilityTable
                              candidate={c}
                              evaluatedAt={evaluatedAt}
                              theme="dark"
                              compact
                            />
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
        controlsId="excluded-candidates-table"
        sectionLabel="excluded candidates"
      />
    </section>
  );
}
