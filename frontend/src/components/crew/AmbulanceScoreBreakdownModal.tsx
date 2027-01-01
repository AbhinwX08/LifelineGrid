import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Clock, HelpCircle, History, ShieldCheck, X } from 'lucide-react';
import {
  fetchVehicleScoreDetailApi,
  type AmbulanceScoreDto,
  type AmbulanceScoreHistoryEntry,
  type CriterionStatus,
} from '../../services/ambulance-scoring.service';
import { formatIstDateTime } from '../../utils/datetime';
import { AmbulanceScoreGauge, getScoreCategoryBadgeClass } from './AmbulanceScoreGauge';

interface AmbulanceScoreBreakdownModalProps {
  vehicleCode: string;
  initialScore?: AmbulanceScoreDto | null;
  onClose: () => void;
}

function statusMeta(status: CriterionStatus) {
  switch (status) {
    case 'VERIFIED':
      return { label: 'Verified', icon: CheckCircle2, cls: 'text-teal-300 border-teal-400/35 bg-teal-500/12' };
    case 'PARTIAL':
      return { label: 'Partial', icon: AlertTriangle, cls: 'text-amber-300 border-amber-400/35 bg-amber-500/12' };
    case 'FAILED':
      return { label: 'Failed / Gap', icon: AlertTriangle, cls: 'text-rose-300 border-rose-400/35 bg-rose-500/12' };
    case 'NEW_UNIT_NEUTRAL':
      return { label: 'New Unit (Neutral)', icon: HelpCircle, cls: 'text-sky-200 border-sky-400/35 bg-sky-500/12' };
    default:
      return { label: 'Unknown / Not Verified', icon: HelpCircle, cls: 'text-slate-300 border-slate-500/40 bg-slate-600/20' };
  }
}

export function AmbulanceScoreBreakdownModal({
  vehicleCode,
  initialScore = null,
  onClose,
}: AmbulanceScoreBreakdownModalProps) {
  const [score, setScore] = useState<AmbulanceScoreDto | null>(initialScore);
  const [history, setHistory] = useState<AmbulanceScoreHistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetchVehicleScoreDetailApi(vehicleCode, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        setScore(res.score);
        setHistory(res.history);
        setError(null);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : 'Unable to load score breakdown.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      controller.abort();
      window.removeEventListener('keydown', onKey);
    };
  }, [vehicleCode, onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Performance score breakdown for ${vehicleCode}`}
      data-testid="score-breakdown-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-[#1d4c66] bg-[#061826] text-[#eaf7fc] shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#163a50] px-5 py-4">
          <div className="flex items-center gap-3.5">
            {score ? (
              <AmbulanceScoreGauge
                score={score.overallScore}
                category={score.performanceCategory}
                size={62}
                dark
              />
            ) : null}
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-lg font-extrabold text-white">
                  {vehicleCode} — Score Breakdown
                </h2>
                {score ? (
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[10.5px] font-bold ${getScoreCategoryBadgeClass(score.performanceCategory, true)}`}
                  >
                    {score.performanceLabel} · #{score.fleetRank} of {score.fleetTotal}
                  </span>
                ) : null}
              </div>
              <p className="mt-0.5 text-xs text-[#9bc0d3]">
                {score?.categoryDisplayName ?? 'Loading…'} ·{' '}
                {score?.operatorName.replace(/\s*\[DEMO\]/gi, '')} ·{' '}
                <span className="font-mono text-[10.5px]">
                  Model {score?.calculationVersion ?? 'v1.0.0'}
                </span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close score breakdown"
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-white/15 bg-white/10 text-white hover:bg-white/20"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div
          role="region"
          aria-label={`Detailed criteria and history for ${vehicleCode}`}
          tabIndex={0}
          className="flex-1 space-y-5 overflow-y-auto px-5 py-4 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#23c7b7]"
        >
          {error ? (
            <div role="alert" className="rounded-xl border border-rose-400/40 bg-rose-500/15 p-3 text-xs text-rose-200">
              {error}
            </div>
          ) : null}

          {score ? (
            <>
              {/* Honest Summary Strip: Overall | Vehicle Score | Crew Score | Data Completeness */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-2xl border border-[#19445b] bg-[#082235] p-3">
                  <p className="font-mono text-[9.5px] uppercase text-[#8db2c6]">Overall Score</p>
                  <p className="mt-1 font-mono text-xl font-extrabold text-white">
                    {score.overallScore.toFixed(1)}
                    <span className="text-xs font-normal text-[#8db2c6]"> / 100</span>
                  </p>
                </div>
                <div className="rounded-2xl border border-[#19445b] bg-[#082235] p-3">
                  <p className="font-mono text-[9.5px] uppercase text-[#8db2c6]">Vehicle Score</p>
                  <p className="mt-1 font-mono text-xl font-extrabold text-sky-300">
                    {score.vehicleScore.toFixed(0)}
                    <span className="text-xs font-normal text-[#8db2c6]"> / 100</span>
                  </p>
                </div>
                <div className="rounded-2xl border border-[#19445b] bg-[#082235] p-3">
                  <p className="font-mono text-[9.5px] uppercase text-[#8db2c6]">Crew Score</p>
                  <p className="mt-1 font-mono text-xl font-extrabold text-teal-300">
                    {score.crewScore.toFixed(0)}
                    <span className="text-xs font-normal text-[#8db2c6]"> / 100</span>
                  </p>
                </div>
                <div className="rounded-2xl border border-[#19445b] bg-[#082235] p-3">
                  <p className="font-mono text-[9.5px] uppercase text-[#8db2c6]">Data Completeness</p>
                  <p className="mt-1 font-mono text-xl font-extrabold text-amber-200">
                    {score.dataCompletenessPct.toFixed(0)}%
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-2 rounded-xl border border-amber-400/25 bg-amber-500/10 px-3.5 py-2.5 text-[11.5px] text-amber-100">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
                <span>
                  <strong>Safety Rule:</strong> Scores are strictly advisory and computed server-side from real PostgreSQL records ({score.isDemo ? 'SYNTHETIC DEMO DATA' : 'LIVE DATA'}). Mandatory eligibility gates always take priority — a high score never overrides an unavailable vehicle, expired verification, or missing check-in.
                </span>
              </div>

              {/* 8 Weighted Criteria Breakdown */}
              <div className="space-y-2.5">
                <h3 className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-cyan-300">
                  8-Criterion Weighted Model (Total 100 pts)
                </h3>
                <div className="space-y-2">
                  {score.criteria.map((c) => {
                    const sm = statusMeta(c.status);
                    const Icon = sm.icon;
                    const pct = Math.min(100, (c.earnedPoints / c.maxPoints) * 100);
                    return (
                      <div
                        key={c.key}
                        className="rounded-2xl border border-[#173f55] bg-[#082032] p-3.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-bold text-white">{c.label}</span>
                            <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-[#9fc2d4]">
                              {c.domain}
                            </span>
                            <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[9.5px] font-bold ${sm.cls}`}>
                              <Icon className="h-2.5 w-2.5" aria-hidden="true" />
                              {sm.label}
                            </span>
                          </div>
                          <span className="font-mono text-xs font-extrabold text-white">
                            {c.earnedPoints.toFixed(1)} / {c.maxPoints}
                          </span>
                        </div>

                        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-teal-300"
                            style={{ width: `${pct}%` }}
                          />
                        </div>

                        <p className="mt-2 text-[11.5px] text-[#c7deea]">{c.explanation}</p>
                        {c.missingInfoNote ? (
                          <p className="mt-1 text-[10.5px] font-semibold text-amber-300">
                            Missing / Unverified: {c.missingInfoNote}
                          </p>
                        ) : null}
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[9.5px] text-[#7ea4b8]">
                          <span>Source: {c.evidenceSource}</span>
                          {c.lastUpdatedAt ? (
                            <span className="inline-flex items-center gap-1">
                              <Clock className="h-2.5 w-2.5" aria-hidden="true" />
                              {formatIstDateTime(c.lastUpdatedAt)}
                            </span>
                          ) : (
                            <span>Updated: Not recorded</span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Persisted Score Audit History */}
              <div className="space-y-2">
                <h3 className="inline-flex items-center gap-1.5 font-mono text-[10.5px] font-bold uppercase tracking-wider text-cyan-300">
                  <History className="h-3.5 w-3.5" aria-hidden="true" />
                  Auditable Score Snapshot History ({loading ? '…' : history.length})
                </h3>
                {history.length === 0 ? (
                  <p className="rounded-xl border border-[#173f55] bg-[#082032] p-3 text-xs text-[#91b3c5]">
                    {loading ? 'Loading score history…' : 'Initial snapshot recorded on this request.'}
                  </p>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-[#173f55]">
                    <table className="w-full text-left text-[11px]">
                      <thead className="bg-[#0a293f] font-mono text-[9.5px] uppercase text-[#8db2c6]">
                        <tr>
                          <th className="px-3 py-2">Computed (IST)</th>
                          <th className="px-3 py-2">Score</th>
                          <th className="px-3 py-2">Rank</th>
                          <th className="px-3 py-2">Vehicle</th>
                          <th className="px-3 py-2">Crew</th>
                          <th className="px-3 py-2">Completeness</th>
                          <th className="px-3 py-2">Version</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#14374c]">
                        {history.map((h) => (
                          <tr key={h.id} className="bg-[#071d2d]">
                            <td className="px-3 py-2 font-mono text-[10px] text-[#c7deea]">
                              {formatIstDateTime(h.computedAt)}
                            </td>
                            <td className="px-3 py-2 font-mono font-bold text-white">
                              {h.overallScore.toFixed(1)}
                            </td>
                            <td className="px-3 py-2 font-mono text-[#9ec2d4]">
                              #{h.fleetRank}/{h.fleetTotal}
                            </td>
                            <td className="px-3 py-2 font-mono text-sky-300">{h.vehicleScore.toFixed(0)}</td>
                            <td className="px-3 py-2 font-mono text-teal-300">{h.crewScore.toFixed(0)}</td>
                            <td className="px-3 py-2 font-mono text-amber-200">
                              {h.dataCompletenessPct.toFixed(0)}%
                            </td>
                            <td className="px-3 py-2 font-mono text-[10px] text-[#8db2c6]">
                              {h.calculationVersion}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="py-10 text-center text-xs text-[#91b3c5]">
              Loading live score breakdown for {vehicleCode}…
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
