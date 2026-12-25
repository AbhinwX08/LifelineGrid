import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  MapPin,
  RefreshCw,
  ShieldAlert,
  ShieldBan,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  acceptRecommendationApi,
  evaluateMissionRecommendationsApi,
  fetchDistrictCoverageApi,
  fetchMissionsForAllocationApi,
  overrideCoverageRecommendationApi,
  type DistrictCoverageItem,
  type MissionListItem,
  type RecommendationCandidateItem,
  type RecommendationSnapshot,
} from '../../services/allocation.service';
import { TrustnetStatusBadge } from '../trustnet/TrustnetStatusBadge';
import { LoadingState } from '../ui/LoadingState';

function formatEtaRange(c: RecommendationCandidateItem): string {
  if (c.etaMinSeconds === null || c.etaMaxSeconds === null) {
    return 'ETA unavailable (GPS missing)';
  }
  const minMin = Math.round(c.etaMinSeconds / 60);
  const maxMin = Math.max(minMin + 1, Math.round(c.etaMaxSeconds / 60));
  return `${minMin}–${maxMin} min (simulated)`;
}

function CoverageStatusPill({ status }: { status: DistrictCoverageItem['coverageStatus'] }) {
  if (status === 'ADEQUATE') {
    return (
      <span className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--color-teal)]/40 bg-[var(--color-teal-soft)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--color-teal-ink)]">
        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
        ADEQUATE
      </span>
    );
  }
  if (status === 'AT_MINIMUM') {
    return (
      <span className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--color-amber)]/50 bg-[var(--color-amber-soft)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--color-amber-ink)]">
        <AlertTriangle className="h-3 w-3" aria-hidden="true" />
        AT MINIMUM
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--color-coral)]/50 bg-[var(--color-coral-soft)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--color-coral-ink)]">
      <ShieldAlert className="h-3 w-3" aria-hidden="true" />
      {status === 'NO_ELIGIBLE_UNITS' ? 'NO ELIGIBLE' : 'BELOW RESERVE'}
    </span>
  );
}

export function RecommendationPanel() {
  const [missions, setMissions] = useState<MissionListItem[]>([]);
  const [selectedMissionId, setSelectedMissionId] = useState<string>('');
  const [districts, setDistricts] = useState<DistrictCoverageItem[]>([]);
  const [snapshot, setSnapshot] = useState<RecommendationSnapshot | null>(null);
  const [expandedCandidateId, setExpandedCandidateId] = useState<string | null>(null);
  const [overrideTargetId, setOverrideTargetId] = useState<string | null>(null);
  const [overrideReason, setOverrideReason] = useState('');
  const [loadingInit, setLoadingInit] = useState(true);
  const [evaluating, setEvaluating] = useState(false);
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      fetchMissionsForAllocationApi(controller.signal),
      fetchDistrictCoverageApi(controller.signal),
    ])
      .then(([mRows, dRows]) => {
        setMissions(mRows);
        setDistricts(dRows);
        if (mRows[0]) {
          setSelectedMissionId(mRows[0].id);
        }
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : 'Unable to load missions or coverage data.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingInit(false);
      });

    return () => controller.abort();
  }, []);

  async function refreshCoverage() {
    try {
      const dRows = await fetchDistrictCoverageApi();
      setDistricts(dRows);
    } catch {
      // Keep prior coverage snapshot visible if refresh fails
    }
  }

  async function handleEvaluate() {
    if (!selectedMissionId) return;
    setEvaluating(true);
    setError(null);
    setFeedback(null);
    setOverrideTargetId(null);
    setOverrideReason('');
    try {
      const rec = await evaluateMissionRecommendationsApi(selectedMissionId);
      setSnapshot(rec);
      setDistricts(rec.coverageSummary);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Recommendation evaluation failed.');
    } finally {
      setEvaluating(false);
    }
  }

  async function handleAccept(candidate: RecommendationCandidateItem) {
    if (!snapshot) return;
    setSubmittingId(candidate.ambulanceId);
    setError(null);
    setFeedback(null);
    try {
      await acceptRecommendationApi(
        snapshot.missionId,
        snapshot.recommendationId,
        candidate.ambulanceId
      );
      setFeedback(
        `Authorized assignment offer created for ${candidate.vehicleCode}. Crew acknowledgement is still required.`
      );
      await refreshCoverage();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Assignment authorization failed.');
    } finally {
      setSubmittingId(null);
    }
  }

  async function handleOverrideSubmit(candidate: RecommendationCandidateItem) {
    if (!snapshot) return;
    if (overrideReason.trim().length < 5) {
      setError('Please enter a documented coverage override reason (at least 5 characters).');
      return;
    }
    setSubmittingId(candidate.ambulanceId);
    setError(null);
    setFeedback(null);
    try {
      await overrideCoverageRecommendationApi(
        snapshot.missionId,
        snapshot.recommendationId,
        candidate.ambulanceId,
        overrideReason.trim()
      );
      setFeedback(
        `Coverage reserve override logged and assignment offer created for ${candidate.vehicleCode}.`
      );
      setOverrideTargetId(null);
      setOverrideReason('');
      await refreshCoverage();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Coverage override failed.');
    } finally {
      setSubmittingId(null);
    }
  }

  const eligibleCandidates = snapshot?.candidates.filter((c) => c.isEligible) ?? [];
  const excludedCandidates = snapshot?.candidates.filter((c) => !c.isEligible) ?? [];

  return (
    <section className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--color-border)] pb-3">
        <div>
          <h2 className="text-sm font-bold text-[var(--color-navy)]">
            Eligibility-First Ambulance Recommendation &amp; Coverage Guard
          </h2>
          <p className="mt-0.5 text-xs text-[var(--color-ink-muted)]">
            8 mandatory gates run before ranking. ETA ranges are simulated straight-line estimates
            (not live traffic). No automatic dispatch — human dispatcher authorization required.
          </p>
        </div>
        <span className="rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-offwhite)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--color-ink-muted)]">
          SIMULATED ETA
        </span>
      </div>

      {loadingInit ? (
        <div className="mt-4">
          <LoadingState label="Loading missions and district coverage..." />
        </div>
      ) : (
        <div className="mt-4 space-y-5">
          {/* District Coverage Summary */}
          <div>
            <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-[var(--color-ink-muted)]">
              Live District Coverage Summary (Verified Eligible vs Registered)
            </h3>
            <div className="grid gap-3 md:grid-cols-3">
              {districts.map((d) => (
                <div
                  key={d.zoneId}
                  className="rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-offwhite)] p-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-[var(--color-navy)]" aria-hidden="true" />
                      <span className="text-xs font-bold text-[var(--color-navy)]">{d.zoneName}</span>
                    </div>
                    <CoverageStatusPill status={d.coverageStatus} />
                  </div>
                  <div className="mt-2 grid grid-cols-3 gap-2 font-mono text-[11px] tabular-nums">
                    <div>
                      <span className="block text-[10px] text-[var(--color-ink-muted)]">REGISTERED</span>
                      <span className="font-bold text-[var(--color-navy)]">{d.registeredCount}</span>
                    </div>
                    <div>
                      <span className="block text-[10px] text-[var(--color-ink-muted)]">ELIGIBLE</span>
                      <span className="font-bold text-[var(--color-teal-ink)]">
                        {d.verifiedEligibleCount}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[10px] text-[var(--color-ink-muted)]">MIN RESERVE</span>
                      <span className="font-bold text-[var(--color-navy)]">{d.minReserveUnits}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Mission Selector & Evaluate CTA */}
          <div className="flex flex-wrap items-end gap-3 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-offwhite)] p-3">
            <div className="min-w-[240px] flex-1">
              <label
                htmlFor="allocation-mission-select"
                className="block font-mono text-[11px] font-bold uppercase text-[var(--color-ink-muted)]"
              >
                Target Care Mission
              </label>
              <select
                id="allocation-mission-select"
                value={selectedMissionId}
                onChange={(e) => {
                  setSelectedMissionId(e.target.value);
                  setSnapshot(null);
                  setFeedback(null);
                  setError(null);
                }}
                className="mt-1 w-full rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2 text-xs text-[var(--color-ink)]"
              >
                {missions.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.mission_code} — {m.location_label} [{m.current_state}]
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={() => void handleEvaluate()}
              disabled={evaluating || !selectedMissionId}
              className="inline-flex cursor-pointer items-center gap-2 rounded-[var(--radius-md)] bg-[var(--color-navy)] px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-[var(--color-slate)] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${evaluating ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              {evaluating ? 'Evaluating 8 Gates...' : 'Evaluate Recommendations'}
            </button>
          </div>

          {error ? (
            <div
              role="alert"
              className="rounded-[var(--radius-md)] border border-[var(--color-coral)]/45 bg-[var(--color-coral-soft)] p-3 text-xs text-[var(--color-coral-ink)]"
            >
              {error}
            </div>
          ) : null}

          {feedback ? (
            <div
              role="status"
              className="rounded-[var(--radius-md)] border border-[var(--color-teal)]/45 bg-[var(--color-teal-soft)] p-3 text-xs text-[var(--color-teal-ink)]"
            >
              {feedback}
            </div>
          ) : null}

          {snapshot ? (
            <div className="space-y-4">
              {/* Summary Banner */}
              <div
                className={`rounded-[var(--radius-md)] border p-3 text-xs ${
                  snapshot.hasNoEligibleResource
                    ? 'border-[var(--color-coral)]/50 bg-[var(--color-coral-soft)] text-[var(--color-coral-ink)]'
                    : 'border-[var(--color-border)] bg-[var(--color-offwhite)] text-[var(--color-ink)]'
                }`}
              >
                <p className="font-bold">
                  {snapshot.hasNoEligibleResource
                    ? 'NO VERIFIED ELIGIBLE RESOURCE FOUND — ESCALATION REQUIRED'
                    : `${snapshot.eligibleCount} Eligible · ${snapshot.excludedCount} Excluded`}
                </p>
                <p className="mt-1">{snapshot.explanationSummary}</p>
                <p className="mt-1 font-mono text-[10px] opacity-75">
                  {snapshot.algorithmVersion} · {snapshot.policyVersion} · Snapshot status:{' '}
                  {snapshot.decisionStatus}
                </p>
              </div>

              {/* Eligible Ranked Candidates */}
              {eligibleCandidates.length > 0 ? (
                <div className="space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wide text-[var(--color-teal-ink)]">
                    Eligible Ranked Candidates ({eligibleCandidates.length})
                  </h3>
                  {eligibleCandidates.map((c) => {
                    const isExpanded = expandedCandidateId === c.candidateId;
                    const isOverriding = overrideTargetId === c.ambulanceId;
                    return (
                      <div
                        key={c.candidateId}
                        className="rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] p-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-[var(--radius-sm)] bg-[var(--color-navy)] px-2 py-0.5 font-mono text-[11px] font-bold text-white tabular-nums">
                              #{c.rankPosition}
                            </span>
                            <span className="font-mono text-sm font-bold text-[var(--color-navy)]">
                              {c.vehicleCode}
                            </span>
                            <span className="text-xs text-[var(--color-ink-muted)]">
                              {c.operatorName} · {c.ambulanceTypeCode}
                            </span>
                            <TrustnetStatusBadge status={c.readinessFreshnessState} />
                            {c.isCrossDistrict ? (
                              <span className="rounded-[var(--radius-sm)] border border-[var(--color-amber)]/40 bg-[var(--color-amber-soft)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--color-amber-ink)]">
                                CROSS-DISTRICT ({c.homeZoneCode})
                              </span>
                            ) : null}
                            {c.reserveBreached ? (
                              <span className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--color-coral)]/45 bg-[var(--color-coral-soft)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--color-coral-ink)]">
                                <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                                RESERVE BREACH
                              </span>
                            ) : null}
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-[11px] text-[var(--color-ink)] tabular-nums">
                              {formatEtaRange(c)}
                            </span>
                            <span className="font-mono text-[11px] text-[var(--color-ink-muted)] tabular-nums">
                              Score {c.compositeScore?.toFixed(1)}
                            </span>
                            {c.reserveBreached ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setOverrideTargetId(isOverriding ? null : c.ambulanceId)
                                }
                                className="cursor-pointer rounded-[var(--radius-sm)] border border-[var(--color-amber)] bg-[var(--color-amber-soft)] px-3 py-1 text-xs font-bold text-[var(--color-amber-ink)]"
                              >
                                Override Coverage
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={submittingId === c.ambulanceId}
                                onClick={() => void handleAccept(c)}
                                className="cursor-pointer rounded-[var(--radius-sm)] bg-[var(--brand-deep-teal)] px-3 py-1 text-xs font-bold text-white disabled:opacity-60"
                              >
                                {submittingId === c.ambulanceId ? 'Authorizing...' : 'Accept'}
                              </button>
                            )}
                            <button
                              type="button"
                              aria-label={`Toggle gate details for ${c.vehicleCode}`}
                              onClick={() =>
                                setExpandedCandidateId(isExpanded ? null : c.candidateId)
                              }
                              className="cursor-pointer rounded-[var(--radius-sm)] border border-[var(--color-border)] p-1 text-[var(--color-ink-muted)]"
                            >
                              {isExpanded ? (
                                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                              ) : (
                                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                              )}
                            </button>
                          </div>
                        </div>

                        {c.recommendationExplanation ? (
                          <p className="mt-2 text-xs text-[var(--color-ink-muted)]">
                            {c.recommendationExplanation}
                          </p>
                        ) : null}

                        {isOverriding ? (
                          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-[var(--radius-sm)] border border-[var(--color-amber)]/50 bg-[var(--color-amber-soft)] p-2.5">
                            <input
                              type="text"
                              value={overrideReason}
                              onChange={(e) => setOverrideReason(e.target.value)}
                              placeholder="Documented reason for breaching home district reserve..."
                              className="min-w-[240px] flex-1 rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-surface)] px-2.5 py-1.5 text-xs text-[var(--color-ink)]"
                            />
                            <button
                              type="button"
                              disabled={submittingId === c.ambulanceId}
                              onClick={() => void handleOverrideSubmit(c)}
                              className="cursor-pointer rounded-[var(--radius-sm)] bg-[var(--color-navy)] px-3 py-1.5 text-xs font-bold text-white disabled:opacity-60"
                            >
                              Authorize Override
                            </button>
                          </div>
                        ) : null}

                        {isExpanded ? (
                          <div className="mt-3 grid gap-1.5 border-t border-[var(--color-border)] pt-2.5 sm:grid-cols-2">
                            {c.gates.map((g) => (
                              <div
                                key={g.gateCode}
                                className="rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-offwhite)] p-2 text-[11px]"
                              >
                                <span className="font-mono font-bold text-[var(--color-navy)]">
                                  {g.passed ? 'PASS' : 'FAIL'} · {g.gateCode}
                                </span>
                                <p className="mt-0.5 text-[var(--color-ink-muted)]">{g.detail}</p>
                              </div>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              ) : null}

              {/* Excluded Candidates (Never Ranked) */}
              {excludedCandidates.length > 0 ? (
                <div className="space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wide text-[var(--color-coral-ink)]">
                    Excluded Candidates — Blocked Before Ranking ({excludedCandidates.length})
                  </h3>
                  <div className="overflow-x-auto rounded-[var(--radius-md)] border border-[var(--color-border)]">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-[var(--color-border)] bg-[var(--color-offwhite)] text-[var(--color-ink-muted)]">
                          <th className="px-3 py-2 font-mono font-bold uppercase">Unit</th>
                          <th className="px-3 py-2 font-mono font-bold uppercase">Truth State</th>
                          <th className="px-3 py-2 font-mono font-bold uppercase">Exclusion Codes</th>
                          <th className="px-3 py-2 font-mono font-bold uppercase">Reasons</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--color-border)]">
                        {excludedCandidates.map((c) => (
                          <tr key={c.candidateId} className="hover:bg-[var(--color-offwhite)]">
                            <td className="px-3 py-2.5 font-mono font-bold text-[var(--color-navy)] whitespace-nowrap">
                              <span className="inline-flex items-center gap-1">
                                <ShieldBan className="h-3.5 w-3.5 text-[var(--color-coral)]" aria-hidden="true" />
                                {c.vehicleCode}
                              </span>
                            </td>
                            <td className="px-3 py-2.5">
                              <TrustnetStatusBadge status={c.readinessFreshnessState} />
                            </td>
                            <td className="px-3 py-2.5">
                              <div className="flex flex-wrap gap-1">
                                {c.exclusionCodes.map((code) => (
                                  <span
                                    key={code}
                                    className="rounded-[var(--radius-sm)] border border-[var(--color-coral)]/35 bg-[var(--color-coral-soft)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--color-coral-ink)]"
                                  >
                                    {code}
                                  </span>
                                ))}
                              </div>
                            </td>
                            <td className="px-3 py-2.5 text-[11px] text-[var(--color-ink-muted)]">
                              {c.exclusionReason}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      )}
    </section>
  );
}
