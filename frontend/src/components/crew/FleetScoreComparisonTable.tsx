import { useMemo, useState } from 'react';
import { ArrowUpDown, BarChart3, Award, ShieldAlert } from 'lucide-react';
import type {
  AmbulanceScoreDto,
  MissionSuitabilityCandidateDto,
} from '../../services/ambulance-scoring.service';
import { getScoreCategoryBadgeClass } from './AmbulanceScoreGauge';

type SortKey = 'SCORE' | 'AVAILABILITY' | 'CAPABILITY' | 'SUITABILITY';
type TableFilter = 'ALL' | 'AVAILABLE' | 'UNAVAILABLE' | 'MISSION_ELIGIBLE';

interface FleetScoreComparisonTableProps {
  scores: AmbulanceScoreDto[];
  missionSuitability?: MissionSuitabilityCandidateDto[] | null;
  missionLabel?: string | null;
  onInspectBreakdown: (score: AmbulanceScoreDto) => void;
}

export function FleetScoreComparisonTable({
  scores,
  missionSuitability = null,
  missionLabel = null,
  onInspectBreakdown,
}: FleetScoreComparisonTableProps) {
  const [sortBy, setSortBy] = useState<SortKey>(missionSuitability ? 'SUITABILITY' : 'SCORE');
  const [filter, setFilter] = useState<TableFilter>('ALL');

  const suitMap = useMemo(() => {
    const m = new Map<string, MissionSuitabilityCandidateDto>();
    for (const c of missionSuitability ?? []) {
      m.set(c.ambulanceId, c);
    }
    return m;
  }, [missionSuitability]);

  const rows = useMemo(() => {
    const filtered = scores.filter((s) => {
      if (filter === 'AVAILABLE') return s.operationalStatus === 'AVAILABLE';
      if (filter === 'UNAVAILABLE') return s.operationalStatus !== 'AVAILABLE';
      if (filter === 'MISSION_ELIGIBLE') {
        const ms = suitMap.get(s.ambulanceId);
        return Boolean(ms?.isEligible);
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === 'AVAILABILITY') {
        const avA = a.operationalStatus === 'AVAILABLE' ? 0 : 1;
        const avB = b.operationalStatus === 'AVAILABLE' ? 0 : 1;
        if (avA !== avB) return avA - avB;
        return b.overallScore - a.overallScore;
      }
      if (sortBy === 'CAPABILITY') {
        const c = a.category.localeCompare(b.category);
        return c !== 0 ? c : b.overallScore - a.overallScore;
      }
      if (sortBy === 'SUITABILITY' && missionSuitability) {
        const mA = suitMap.get(a.ambulanceId);
        const mB = suitMap.get(b.ambulanceId);
        const eA = mA?.isEligible ? 0 : 1;
        const eB = mB?.isEligible ? 0 : 1;
        if (eA !== eB) return eA - eB;
        return (mB?.missionSuitabilityScore ?? -1) - (mA?.missionSuitabilityScore ?? -1);
      }
      return b.overallScore - a.overallScore;
    });
  }, [scores, filter, sortBy, missionSuitability, suitMap]);

  return (
    <section
      aria-label="Ambulance fleet score comparison and ranking"
      data-testid="fleet-score-comparison"
      className="rounded-3xl border border-[#e6dcd2] bg-white/95 p-5 shadow-[0_14px_30px_-22px_rgba(30,41,59,0.22)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <BarChart3 className="h-4.5 w-4.5 text-[#1e3a5f]" aria-hidden="true" />
            <h2 className="font-display text-lg font-extrabold text-[#162033]">
              Fleet Comparison &amp; Ranking
            </h2>
            <span className="rounded-full bg-[#e8f1fd] px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#173f8f]">
              v1.0.0 · 0–100
            </span>
          </div>
          <p className="mt-0.5 text-xs text-[#5b6476]">
            {missionLabel
              ? `Showing Overall Performance Score alongside Mission Suitability for ${missionLabel}. Mandatory safety gates always take priority.`
              : 'Live server-computed rankings from PostgreSQL records. Missing data is flagged honestly as Unknown / Not Verified.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['ALL', 'All'],
                ['AVAILABLE', 'Available'],
                ['UNAVAILABLE', 'Unavailable'],
                ...(missionSuitability ? [['MISSION_ELIGIBLE', 'Mission Eligible'] as const] : []),
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setFilter(k)}
                className={`cursor-pointer rounded-full border px-3 py-1 text-[11px] font-bold transition ${
                  filter === k
                    ? 'border-[#1e3a5f] bg-[#1e3a5f] text-white'
                    : 'border-[#d9d0c7] bg-white text-[#334155] hover:border-[#1e3a5f]/50'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          <label className="inline-flex items-center gap-1.5 rounded-full border border-[#d9d0c7] bg-white px-3 py-1 text-[11px] font-semibold text-[#334155]">
            <ArrowUpDown className="h-3 w-3 text-[#64748b]" aria-hidden="true" />
            <span className="sr-only">Sort fleet comparison</span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortKey)}
              className="bg-transparent text-[11px] font-bold focus:outline-none"
            >
              <option value="SCORE">Sort: Overall Score</option>
              {missionSuitability ? (
                <option value="SUITABILITY">Sort: Mission Suitability</option>
              ) : null}
              <option value="AVAILABILITY">Sort: Availability</option>
              <option value="CAPABILITY">Sort: Vehicle Type</option>
            </select>
          </label>
        </div>
      </div>

      <div className="mt-4 overflow-x-auto rounded-2xl border border-[#ece4dc]">
        <table className="w-full min-w-[820px] text-left text-xs">
          <thead className="bg-[#f7f2ec] font-mono text-[10px] font-bold uppercase tracking-wider text-[#475569]">
            <tr>
              <th className="px-3.5 py-2.5">Rank</th>
              <th className="px-3.5 py-2.5">Ambulance</th>
              <th className="px-3.5 py-2.5">Overall Score</th>
              {missionSuitability ? (
                <th className="px-3.5 py-2.5">Mission Suitability</th>
              ) : null}
              <th className="px-3.5 py-2.5">Type</th>
              <th className="px-3.5 py-2.5">Crew Readiness</th>
              <th className="px-3.5 py-2.5">Availability</th>
              <th className="px-3.5 py-2.5">Completeness</th>
              <th className="px-3.5 py-2.5">Strengths / Weaknesses</th>
              <th className="px-3.5 py-2.5 text-right">Details</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#eee7df]">
            {rows.map((s) => {
              const isTop = s.fleetRank === 1;
              const ms = suitMap.get(s.ambulanceId);
              return (
                <tr
                  key={s.ambulanceId}
                  className={isTop ? 'bg-[#f0fdf9]' : 'bg-white hover:bg-[#faf7f4]'}
                >
                  <td className="px-3.5 py-3 font-mono font-extrabold text-[#162033]">
                    <span className="inline-flex items-center gap-1">
                      {isTop ? (
                        <Award className="h-3.5 w-3.5 text-[#0f766e]" aria-hidden="true" />
                      ) : null}
                      #{s.fleetRank}
                    </span>
                  </td>
                  <td className="px-3.5 py-3">
                    <p className="font-mono text-xs font-extrabold text-[#162033]">
                      {s.vehicleCode}
                    </p>
                    <p className="text-[10.5px] text-[#64748b]">
                      {s.operatorName.replace(/\s*\[DEMO\]/gi, '')}
                    </p>
                  </td>
                  <td className="px-3.5 py-3">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm font-extrabold text-[#162033]">
                        {s.overallScore.toFixed(1)}
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[9.5px] font-bold ${getScoreCategoryBadgeClass(s.performanceCategory)}`}
                      >
                        {s.performanceLabel}
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 w-24 overflow-hidden rounded-full bg-slate-200">
                      <div
                        className="h-full rounded-full bg-[#0f766e]"
                        style={{ width: `${Math.min(100, s.overallScore)}%` }}
                      />
                    </div>
                  </td>
                  {missionSuitability ? (
                    <td className="px-3.5 py-3">
                      {ms?.isEligible ? (
                        <div>
                          <span className="font-mono text-sm font-extrabold text-[#0b534d]">
                            {ms.missionSuitabilityScore?.toFixed(1) ?? '—'}
                          </span>
                          <span className="ml-1.5 rounded bg-[#e6f6f3] px-1.5 py-0.5 font-mono text-[9.5px] font-bold text-[#0b534d]">
                            Eligible #{ms.missionRank}
                          </span>
                          <p className="text-[10px] text-[#64748b]">{ms.etaLabel}</p>
                        </div>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full border border-[#be123c]/30 bg-[#fdebed] px-2 py-0.5 text-[9.5px] font-bold text-[#9f1239]">
                          <ShieldAlert className="h-2.5 w-2.5" aria-hidden="true" />
                          Ineligible
                        </span>
                      )}
                    </td>
                  ) : null}
                  <td className="px-3.5 py-3 font-mono text-[11px] font-semibold text-[#334155]">
                    {s.category}
                  </td>
                  <td className="px-3.5 py-3">
                    <span className="font-semibold text-[#1e293b]">
                      {s.isCheckinExpired ? 'EXPIRED' : s.checkinStatus}
                    </span>
                    <p className="font-mono text-[10px] text-[#64748b]">
                      Crew: {s.crewScore.toFixed(0)} · Veh: {s.vehicleScore.toFixed(0)}
                    </p>
                  </td>
                  <td className="px-3.5 py-3 font-mono text-[10.5px] font-bold text-[#334155]">
                    {s.operationalStatus.replaceAll('_', ' ')}
                  </td>
                  <td className="px-3.5 py-3 font-mono text-[11px] font-bold text-[#475569]">
                    {s.dataCompletenessPct.toFixed(0)}%
                  </td>
                  <td className="max-w-[230px] px-3.5 py-3 text-[11px] text-[#475569]">
                    {s.strengths[0] ? (
                      <p className="truncate text-[#0b534d]">+ {s.strengths[0]}</p>
                    ) : null}
                    {s.weaknesses[0] ? (
                      <p className="truncate text-[#9f1239]">− {s.weaknesses[0]}</p>
                    ) : null}
                  </td>
                  <td className="px-3.5 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => onInspectBreakdown(s)}
                      className="cursor-pointer rounded-full border border-[#1e3a5f]/25 bg-white px-3 py-1 text-[10.5px] font-bold text-[#1e3a5f] hover:bg-[#1e3a5f] hover:text-white"
                    >
                      Breakdown
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
