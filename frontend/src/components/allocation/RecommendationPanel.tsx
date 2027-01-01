import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  MapPin,
  RefreshCw,
  ShieldAlert,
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
import { ShowMoreToggle } from '../ui/ShowMoreToggle';
import { AmbulanceEligibilityTable } from './AmbulanceEligibilityTable';
import {
  buildAmbulanceSignals,
  buildCoverageImpactLabel,
  formatReadableEta,
  signalToneClasses,
  summarizeGateCounts,
} from './ambulancePresenter';
import { ExcludedCandidatesPanel } from './ExcludedCandidatesPanel';

const INITIAL_ELIGIBLE_COUNT = 5;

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
  const [reviewAcceptId, setReviewAcceptId] = useState<string | null>(null);
  const [overrideTargetId, setOverrideTargetId] = useState<string | null>(null);
  const [overrideReason, setOverrideReason] = useState('');
  const [loadingInit, setLoadingInit] = useState(true);
  const [evaluating, setEvaluating] = useState(false);
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [eligibleExpanded, setEligibleExpanded] = useState(false);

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
      const sig = `acc:${snapshot.missionId}:${snapshot.recommendationId}:${candidate.ambulanceId}`;
      const res = await acceptRecommendationApi(
        snapshot.missionId,
        snapshot.recommendationId,
        candidate.ambulanceId,
        sig
      );
      setFeedback(
        res.deduplicated
          ? `Assignment offer already recorded for ${candidate.vehicleCode}. Crew acknowledgement is required in RELAY (select the matching ${candidate.vehicleCode} crew account on /relay/fleet).`
          : `Authorized assignment offer created for ${candidate.vehicleCode}. Crew acknowledgement is required in RELAY (select the matching ${candidate.vehicleCode} crew account on /relay/fleet).`
      );
      setReviewAcceptId(null);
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
      const sig = `ovr:${snapshot.missionId}:${snapshot.recommendationId}:${candidate.ambulanceId}`;
      const res = await overrideCoverageRecommendationApi(
        snapshot.missionId,
        snapshot.recommendationId,
        candidate.ambulanceId,
        overrideReason.trim(),
        sig
      );
      setFeedback(
        res.deduplicated
          ? `Coverage reserve override already logged for ${candidate.vehicleCode}. Open RELAY using the matching ${candidate.vehicleCode} crew account on /login.`
          : `Coverage reserve override logged and assignment offer created for ${candidate.vehicleCode}. Open RELAY using the matching ${candidate.vehicleCode} crew account on /login.`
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
                  setEligibleExpanded(false);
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
                  snapshot.hasNoEligibleResource || snapshot.isExpired || snapshot.isSnapshotStale
                    ? 'border-[var(--color-coral)]/50 bg-[var(--color-coral-soft)] text-[var(--color-coral-ink)]'
                    : 'border-[var(--color-border)] bg-[var(--color-offwhite)] text-[var(--color-ink)]'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-bold">
                    {snapshot.hasNoEligibleResource
                      ? 'NO VERIFIED ELIGIBLE RESOURCE FOUND — ESCALATION REQUIRED'
                      : snapshot.isExpired || snapshot.isSnapshotStale
                        ? 'SNAPSHOT STALE / EXPIRED — RE-EVALUATE BEFORE ASSIGNING'
                        : `${snapshot.eligibleCount} Eligible · ${snapshot.excludedCount} Excluded`}
                  </p>
                  {snapshot.isExpired || snapshot.isSnapshotStale ? (
                    <button
                      type="button"
                      disabled={evaluating}
                      onClick={() => void handleEvaluate()}
                      className="cursor-pointer rounded-[var(--radius-sm)] bg-[var(--color-navy)] px-2.5 py-1 text-[11px] font-bold text-white disabled:opacity-60"
                    >
                      {evaluating ? 'Re-Evaluating…' : 'Re-Evaluate Now'}
                    </button>
                  ) : null}
                </div>
                <p className="mt-1">
                  {snapshot.staleReason ?? snapshot.explanationSummary}
                </p>
                <p className="mt-1 font-mono text-[10px] opacity-75">
                  {snapshot.algorithmVersion} · {snapshot.policyVersion} · Snapshot status:{' '}
                  {snapshot.decisionStatus}
                  {snapshot.expiresAt
                    ? ` · Valid until ${new Date(snapshot.expiresAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                    : ''}
                </p>
              </div>

              {/* Eligible Ranked Candidates */}
              {eligibleCandidates.length > 0 ? (
                <div className="space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wide text-[var(--color-teal-ink)]">
                    Eligible Ranked Candidates ({eligibleCandidates.length})
                  </h3>
                  <div id="eligible-candidates-list" className="space-y-2">
                  {(eligibleExpanded
                    ? eligibleCandidates
                    : eligibleCandidates.slice(0, INITIAL_ELIGIBLE_COUNT)
                  ).map((c) => {
                    const isExpanded = expandedCandidateId === c.candidateId;
                    const isReviewingAccept = reviewAcceptId === c.ambulanceId;
                    const isOverriding = overrideTargetId === c.ambulanceId;
                    const liveBlocked =
                      c.liveRevalidationPassed === false ||
                      snapshot.isExpired ||
                      Boolean(snapshot.isSnapshotStale);
                    const effectiveReserveBreach = Boolean(
                      c.liveReserveBreached ?? c.reserveBreached
                    );
                    const eta = formatReadableEta(c);
                    const gateSummary = summarizeGateCounts(c);
                    const signals = buildAmbulanceSignals(c, {
                      snapshotStale: snapshot.isExpired || Boolean(snapshot.isSnapshotStale),
                    });
                    return (
                      <article
                        key={c.candidateId}
                        className="rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4 shadow-2xs"
                      >
                        {/* Tier 1: Summary — Essential Info First */}
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0 space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="rounded-[var(--radius-sm)] bg-[var(--color-navy)] px-2 py-0.5 font-mono text-[11px] font-bold text-white tabular-nums">
                                #{c.rankPosition}
                              </span>
                              <span className="font-mono text-base font-extrabold tracking-tight text-[var(--color-navy)]">
                                {c.vehicleCode}
                              </span>
                              <span className="rounded border border-[var(--color-border)] bg-[var(--color-offwhite)] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[var(--color-navy)]">
                                {c.ambulanceTypeCode}
                              </span>
                              <span className="text-xs font-medium text-[var(--color-ink-muted)]">
                                {c.operatorName.replace(/\s*\[DEMO\]/gi, '')}
                              </span>
                              {c.isCrossDistrict ? (
                                <span className="rounded border border-[var(--color-amber)]/45 bg-[var(--color-amber-soft)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--color-amber-ink)]">
                                  Cross-district ({c.homeZoneCode})
                                </span>
                              ) : null}
                            </div>

                            {/* Concise At-a-Glance Signals (no dense paragraphs) */}
                            <div className="flex flex-wrap items-center gap-1.5">
                              {signals
                                .filter((s) => s.key !== 'eta')
                                .map((sig) => (
                                  <span
                                    key={sig.key}
                                    title={sig.detail}
                                    className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10.5px] font-semibold ${signalToneClasses(sig.tone, 'light')}`}
                                  >
                                    {sig.label}
                                  </span>
                                ))}
                              <span className="rounded-full border border-[var(--color-border)] bg-[var(--color-offwhite)] px-2 py-0.5 font-mono text-[10px] font-bold text-[var(--color-navy)]">
                                {gateSummary.label}
                              </span>
                            </div>
                          </div>

                          <div className="flex shrink-0 flex-wrap items-center gap-2">
                            <div className="text-right">
                              <p
                                className={`font-mono text-xs font-bold tabular-nums ${
                                  eta.tone === 'warn'
                                    ? 'text-[var(--color-amber-ink)]'
                                    : 'text-[var(--color-navy)]'
                                }`}
                              >
                                {eta.label}
                              </p>
                              <p className="text-[10px] text-[var(--color-ink-muted)]">
                                {eta.tone === 'warn' ? 'GPS unavailable' : 'Not live traffic'}
                              </p>
                            </div>

                            {liveBlocked ? (
                              <button
                                type="button"
                                disabled
                                title="Mandatory live revalidation failed or snapshot expired. Re-evaluate recommendations."
                                className="cursor-not-allowed rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-offwhite)] px-3 py-1.5 text-xs font-bold text-[var(--color-ink-muted)] opacity-70"
                              >
                                Re-Evaluate Required
                              </button>
                            ) : effectiveReserveBreach ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setReviewAcceptId(null);
                                  setOverrideTargetId(isOverriding ? null : c.ambulanceId);
                                }}
                                className="cursor-pointer rounded-[var(--radius-sm)] border border-[var(--color-amber)] bg-[var(--color-amber-soft)] px-3 py-1.5 text-xs font-bold text-[var(--color-amber-ink)]"
                              >
                                Review Override
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={submittingId === c.ambulanceId}
                                onClick={() => {
                                  setOverrideTargetId(null);
                                  setReviewAcceptId(isReviewingAccept ? null : c.ambulanceId);
                                }}
                                className="cursor-pointer rounded-[var(--radius-sm)] bg-[var(--brand-deep-teal)] px-3 py-1.5 text-xs font-bold text-white hover:brightness-110 disabled:opacity-60"
                              >
                                Review &amp; Assign
                              </button>
                            )}

                            <button
                              type="button"
                              aria-label={`Toggle gate details for ${c.vehicleCode}`}
                              aria-expanded={isExpanded}
                              onClick={() =>
                                setExpandedCandidateId(isExpanded ? null : c.candidateId)
                              }
                              className="inline-flex cursor-pointer items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--color-border)] px-2 py-1.5 text-[11px] font-semibold text-[var(--color-navy)] hover:bg-[var(--color-offwhite)]"
                            >
                              <span>{isExpanded ? 'Hide' : 'Details'}</span>
                              {isExpanded ? (
                                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                              ) : (
                                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                              )}
                            </button>
                          </div>
                        </div>

                        {/* Highlighted Warnings Only (never buried in paragraphs) */}
                        {effectiveReserveBreach || eta.tone === 'warn' ? (
                          <div className="mt-2.5 flex flex-wrap gap-2 text-[11px]">
                            {effectiveReserveBreach ? (
                              <p className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--color-amber)]/50 bg-[var(--color-amber-soft)] px-2.5 py-1 font-medium text-[var(--color-amber-ink)]">
                                <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                <span>
                                  <strong>Coverage warning:</strong> {buildCoverageImpactLabel(c)}
                                </span>
                              </p>
                            ) : null}
                            {eta.tone === 'warn' ? (
                              <p className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--color-amber)]/45 bg-[var(--color-amber-soft)] px-2.5 py-1 font-medium text-[var(--color-amber-ink)]">
                                <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                <span>
                                  <strong>GPS unavailable:</strong> ETA cannot be verified for this mission.
                                </span>
                              </p>
                            ) : null}
                          </div>
                        ) : null}

                        {c.liveRevalidationPassed === false &&
                        c.liveExclusionReasons &&
                        c.liveExclusionReasons.length > 0 ? (
                          <p
                            role="alert"
                            className="mt-2.5 rounded-[var(--radius-sm)] border border-[var(--color-coral)]/40 bg-[var(--color-coral-soft)] px-2.5 py-1.5 text-[11px] text-[var(--color-coral-ink)]"
                          >
                            <strong>Blocked (live revalidation failed):</strong>{' '}
                            {c.liveExclusionReasons.join(' | ')}
                          </p>
                        ) : null}

                        {/* Normal Assignment Review Panel (Human Authorization Required) */}
                        {isReviewingAccept && !effectiveReserveBreach && !liveBlocked ? (
                          <div className="mt-3 space-y-2.5 rounded-[var(--radius-md)] border border-[var(--color-teal)]/45 bg-[var(--color-teal-soft)] p-3.5 text-xs text-[var(--color-teal-ink)]">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="font-bold">
                                Assignment Review — Normal Dispatch (No Override Required)
                              </p>
                              <TrustnetStatusBadge
                                status={c.readinessFreshnessState}
                                sourceChannel={c.isSimulatedEta ? 'SIMULATION' : undefined}
                                isSimulated={Boolean(c.isSimulatedEta)}
                              />
                            </div>
                            <dl className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 text-[11px]">
                              <div>
                                <dt className="font-semibold opacity-75">Selected Ambulance</dt>
                                <dd className="font-mono font-bold text-[var(--color-navy)]">
                                  {c.vehicleCode} ({c.ambulanceTypeCode}) · {c.operatorName.replace(/\s*\[DEMO\]/gi, '')}
                                </dd>
                              </div>
                              <div>
                                <dt className="font-semibold opacity-75">Mission ID</dt>
                                <dd className="font-mono font-bold text-[var(--color-navy)]">{snapshot.missionCode}</dd>
                              </div>
                              <div>
                                <dt className="font-semibold opacity-75">Eligibility Result</dt>
                                <dd className="font-bold">{gateSummary.label}</dd>
                              </div>
                              <div>
                                <dt className="font-semibold opacity-75">ETA &amp; Source</dt>
                                <dd className="font-mono">{eta.label}</dd>
                              </div>
                              <div>
                                <dt className="font-semibold opacity-75">District Reserve Impact</dt>
                                <dd>{buildCoverageImpactLabel(c)}</dd>
                              </div>
                              <div>
                                <dt className="font-semibold opacity-75">Authorization</dt>
                                <dd>Offers mission to crew (crew must acknowledge in RELAY).</dd>
                              </div>
                            </dl>
                            <div className="flex flex-wrap gap-2 pt-1">
                              <button
                                type="button"
                                disabled={submittingId === c.ambulanceId}
                                onClick={() => void handleAccept(c)}
                                className="cursor-pointer rounded-[var(--radius-sm)] bg-[var(--brand-deep-teal)] px-3.5 py-1.5 text-xs font-bold text-white hover:brightness-110 disabled:opacity-60"
                              >
                                {submittingId === c.ambulanceId ? 'Authorizing...' : 'Confirm Assignment'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setReviewAcceptId(null)}
                                className="cursor-pointer rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-white px-3 py-1.5 text-xs font-semibold text-[var(--color-navy)]"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        ) : null}

                        {/* Coverage Override Review Panel (Clearly Distinct from Normal Dispatch) */}
                        {isOverriding ? (
                          <div className="mt-3 space-y-2.5 rounded-[var(--radius-md)] border border-[var(--color-amber)]/60 bg-[var(--color-amber-soft)] p-3.5 text-xs text-[var(--color-amber-ink)]">
                            <p className="flex items-center gap-1.5 font-bold">
                              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                              Coverage Reserve Override — Human Authorization Required
                            </p>
                            <dl className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 text-[11px]">
                              <div>
                                <dt className="font-semibold opacity-80">Selected Ambulance</dt>
                                <dd className="font-mono font-bold text-[var(--color-navy)]">
                                  {c.vehicleCode} ({c.ambulanceTypeCode})
                                </dd>
                              </div>
                              <div>
                                <dt className="font-semibold opacity-80">Mission ID</dt>
                                <dd className="font-mono font-bold text-[var(--color-navy)]">{snapshot.missionCode}</dd>
                              </div>
                              <div>
                                <dt className="font-semibold opacity-80">Eligibility Result</dt>
                                <dd className="font-bold">{gateSummary.label}</dd>
                              </div>
                              <div>
                                <dt className="font-semibold opacity-80">ETA &amp; Source</dt>
                                <dd className="font-mono">{eta.label}</dd>
                              </div>
                              <div className="sm:col-span-2">
                                <dt className="font-semibold opacity-80">Reserve Impact &amp; Warning</dt>
                                <dd className="font-bold">{buildCoverageImpactLabel(c)}</dd>
                              </div>
                            </dl>
                            <p className="text-[11px]">
                              You are authorizing dispatching this unit <strong>below the district&apos;s recommended minimum reserve</strong>. This override is permanently logged in the audit trail.
                            </p>
                            <div className="flex flex-wrap items-center gap-2">
                              <input
                                type="text"
                                aria-label="Coverage override reason"
                                value={overrideReason}
                                onChange={(e) => setOverrideReason(e.target.value)}
                                placeholder="Documented reason for breaching district reserve (min 5 chars)..."
                                className="min-w-[240px] flex-1 rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-surface)] px-2.5 py-1.5 text-xs text-[var(--color-ink)]"
                              />
                              <button
                                type="button"
                                disabled={submittingId === c.ambulanceId}
                                onClick={() => void handleOverrideSubmit(c)}
                                className="cursor-pointer rounded-[var(--radius-sm)] bg-[var(--color-navy)] px-3.5 py-1.5 text-xs font-bold text-white disabled:opacity-60"
                              >
                                {submittingId === c.ambulanceId ? 'Logging...' : 'Authorize Override'}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setOverrideTargetId(null);
                                  setOverrideReason('');
                                }}
                                className="cursor-pointer rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-white px-3 py-1.5 text-xs font-semibold text-[var(--color-navy)]"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        ) : null}

                        {/* Tier 2 & 3: Compact 8-Gate Table + Collapsible Audit Details */}
                        {isExpanded ? (
                          <div className="mt-3 border-t border-[var(--color-border)] pt-3">
                            <AmbulanceEligibilityTable
                              candidate={c}
                              evaluatedAt={snapshot.evaluatedAt}
                              algorithmVersion={snapshot.algorithmVersion}
                              policyVersion={snapshot.policyVersion}
                              theme="light"
                            />
                          </div>
                        ) : null}
                      </article>
                    );
                  })}
                  </div>
                  <ShowMoreToggle
                    expanded={eligibleExpanded}
                    onToggle={() => setEligibleExpanded((prev) => !prev)}
                    totalCount={eligibleCandidates.length}
                    initialCount={INITIAL_ELIGIBLE_COUNT}
                    tone="light"
                    controlsId="eligible-candidates-list"
                    sectionLabel="eligible ranked candidates"
                  />
                </div>
              ) : null}

              {/* Excluded Candidates (Never Ranked) */}
              {excludedCandidates.length > 0 ? (
                <ExcludedCandidatesPanel
                  candidates={excludedCandidates}
                  evaluatedAt={snapshot.evaluatedAt}
                />
              ) : null}
            </div>
          ) : null}
        </div>
      )}
    </section>
  );
}
