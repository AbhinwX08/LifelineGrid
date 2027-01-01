import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import {
  acceptRecommendationApi,
  evaluateMissionRecommendationsApi,
  type RecommendationCandidateItem,
  type RecommendationSnapshot,
} from '../../services/allocation.service';
import type { MapMission } from '../../services/command-centre.service';
import { formatIstTime } from '../../utils/datetime';
import { AmbulanceEligibilityTable } from '../allocation/AmbulanceEligibilityTable';
import {
  buildAmbulanceSignals,
  buildCoverageImpactLabel,
  formatReadableEta,
  signalToneClasses,
  summarizeGateCounts,
} from '../allocation/ambulancePresenter';
import { Ambulance3DViewer, type AmbulanceVisualStatus } from './Ambulance3DViewer';

interface DispatcherRecommendationCardProps {
  selectedMission: MapMission | null;
  onDispatched: () => void;
}

function candidateVisualStatus(
  candidate: RecommendationCandidateItem | null,
  mission: MapMission | null,
  hasZeroEligibleEvaluation: boolean
): AmbulanceVisualStatus {
  if (candidate) {
    if (!candidate.isEligible) {
      if (candidate.readinessFreshnessState === 'SUSPENDED') return 'UNAVAILABLE';
      return 'VERIFICATION_REQUIRED';
    }
    return 'AVAILABLE';
  }
  if (mission?.assignedAmbulanceCode) {
    if (
      mission.canonicalStage === 'EN_ROUTE_TO_PATIENT' ||
      mission.canonicalStage === 'EN_ROUTE_TO_HOSPITAL'
    ) {
      return 'EN_ROUTE';
    }
    return 'ASSIGNED';
  }
  if (hasZeroEligibleEvaluation) {
    return 'UNAVAILABLE';
  }
  return 'PREVIEW';
}

export function DispatcherRecommendationCard({
  selectedMission,
  onDispatched,
}: DispatcherRecommendationCardProps) {
  const [snapshot, setSnapshot] = useState<RecommendationSnapshot | null>(null);
  const [selectedCandId, setSelectedCandId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [confirmStep, setConfirmStep] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);

  // Guard against stale async responses when rapidly switching incidents
  const evalSeqRef = useRef(0);

  // Clear stale transient state whenever the selected incident changes
  useEffect(() => {
    evalSeqRef.current += 1;
    setLoading(false);
    setSelectedCandId(null);
    setConfirmStep(false);
    setDetailsOpen(false);
    setError(null);
    setSuccessMsg(null);
  }, [selectedMission?.id]);

  const activeSnapshot =
    snapshot && selectedMission && snapshot.missionId === selectedMission.id
      ? snapshot
      : null;

  const eligibleCandidates = useMemo(
    () =>
      activeSnapshot
        ? activeSnapshot.candidates
            .filter((c) => c.isEligible)
            .sort((a, b) => (a.rankPosition ?? 999) - (b.rankPosition ?? 999))
        : [],
    [activeSnapshot]
  );

  const focusedCandidate =
    eligibleCandidates.find((c) => c.candidateId === selectedCandId) ??
    eligibleCandidates[0] ??
    null;

  // Summarize actual backend failed gates when 0 units are eligible
  const gateBreakdown = useMemo(() => {
    if (!activeSnapshot || activeSnapshot.eligibleCount > 0) return [];
    const counts = new Map<string, number>();
    for (const c of activeSnapshot.candidates) {
      for (const code of c.failedGateCodes ?? []) {
        counts.set(code, (counts.get(code) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);
  }, [activeSnapshot]);

  async function handleEvaluate() {
    if (!selectedMission) return;
    const reqId = ++evalSeqRef.current;
    const missionId = selectedMission.id;
    setLoading(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await evaluateMissionRecommendationsApi(missionId);
      if (evalSeqRef.current !== reqId) return; // stale response discarded
      setSnapshot(res);
      setSelectedCandId(null);
    } catch (err) {
      if (evalSeqRef.current !== reqId) return;
      setError(err instanceof Error ? err.message : 'Unable to evaluate recommendations.');
    } finally {
      if (evalSeqRef.current === reqId) setLoading(false);
    }
  }

  async function handleConfirmDispatch() {
    if (!selectedMission || !activeSnapshot || !focusedCandidate) return;
    setConfirming(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await acceptRecommendationApi(
        selectedMission.id,
        activeSnapshot.recommendationId,
        focusedCandidate.ambulanceId
      );
      setSuccessMsg(
        `Assigned ${res.vehicleCode ?? focusedCandidate.vehicleCode} to ${selectedMission.missionCode}.`
      );
      setConfirmStep(false);
      onDispatched();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Dispatch confirmation failed.');
    } finally {
      setConfirming(false);
    }
  }

  const hasZeroEligibleEvaluation = Boolean(
    activeSnapshot && activeSnapshot.eligibleCount === 0
  );
  const viewerStatus = candidateVisualStatus(
    focusedCandidate,
    selectedMission,
    hasZeroEligibleEvaluation
  );
  const viewerCode =
    focusedCandidate?.vehicleCode ?? selectedMission?.assignedAmbulanceCode ?? null;
  const viewerMetadata = focusedCandidate
    ? {
        typeCode: focusedCandidate.ambulanceTypeCode,
        readiness: focusedCandidate.readinessFreshnessState,
        zone: selectedMission?.zoneName ?? null,
      }
    : selectedMission?.assignedAmbulanceCode
      ? {
          typeCode: null,
          readiness: 'ASSIGNED',
          zone: selectedMission.zoneName,
        }
      : null;

  return (
    <section className="lg-dispatch-panel-elevated flex flex-col p-3.5">
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="flex items-center gap-1.5 font-display text-[13px] font-bold text-[#eaf7fc]">
            <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#27e8f2]" aria-hidden="true" />
            <span className="truncate">Dispatch Advisor</span>
          </h2>
          {activeSnapshot?.evaluatedAt ? (
            <p className="font-mono text-[9px] text-[#7fa0b3]">
              Evaluated {formatIstTime(activeSnapshot.evaluatedAt)} · Sim/DB
            </p>
          ) : null}
        </div>
        {selectedMission ? (
          <button
            type="button"
            disabled={loading}
            onClick={() => void handleEvaluate()}
            className="inline-flex shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-full border border-[#27e8f2]/45 bg-[#00d5e8]/12 px-2.5 py-1 text-[10px] font-bold text-[#27e8f2] hover:bg-[#00d5e8]/22 disabled:opacity-50"
          >
            <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>{activeSnapshot ? 'Re-run' : 'Evaluate'}</span>
          </button>
        ) : null}
      </div>

      {/* Compact Selected-Incident Context Summary */}
      {selectedMission ? (
        <div className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-[#17445b]/80 bg-[#041421]/80 px-2.5 py-1.5 font-mono text-[9.5px]">
          <div className="min-w-0">
            <p className="truncate font-bold text-[#27e8f2]">{selectedMission.missionCode}</p>
            <p className="truncate text-[#9eb8c7]">
              {selectedMission.canonicalStage.replaceAll('_', ' ')} · {selectedMission.zoneName}
            </p>
          </div>
          {selectedMission.hasActiveEscalation ? (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#ff4d61]/45 bg-[#ff4d61]/15 px-1.5 py-0.5 text-[8.5px] font-bold text-[#ff9aa6]">
              <AlertTriangle className="h-2.5 w-2.5" aria-hidden="true" />
              Escalated
            </span>
          ) : null}
        </div>
      ) : null}

      {/* Genuine Interactive Three.js 3D Ambulance Viewer */}
      <div className="mt-2.5">
        <Ambulance3DViewer
          vehicleCode={viewerCode}
          status={viewerStatus}
          label={selectedMission ? selectedMission.missionCode : 'SELECT INCIDENT'}
          metadata={viewerMetadata}
        />
      </div>

      {error ? (
        <div
          role="alert"
          className="mt-2.5 space-y-1.5 rounded-lg border border-[#ff4d61]/45 bg-[#ff4d61]/15 px-2.5 py-2 text-[11px] text-[#ff9aa6]"
        >
          <p className="font-semibold">Evaluation failed</p>
          <p className="text-[10.5px] opacity-90">{error}</p>
          {selectedMission ? (
            <button
              type="button"
              onClick={() => void handleEvaluate()}
              className="cursor-pointer rounded border border-[#ff4d61]/50 px-2 py-0.5 text-[10px] font-semibold text-white"
            >
              Retry Evaluation
            </button>
          ) : null}
        </div>
      ) : null}

      {successMsg ? (
        <p
          role="status"
          className="mt-2.5 flex items-center gap-1.5 rounded-lg border border-[#00c99a]/40 bg-[#00c99a]/15 px-2.5 py-1.5 text-[11px] font-semibold text-[#7ef2d4]"
        >
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{successMsg}</span>
        </p>
      ) : null}

      {!selectedMission ? (
        <p className="mt-3 text-center text-[11px] text-[#96b3c4]">
          Select an incident to evaluate.
        </p>
      ) : focusedCandidate ? (
        <div className="mt-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-xs font-bold text-[#eaf7fc]">
              {focusedCandidate.vehicleCode} ({focusedCandidate.ambulanceTypeCode})
            </span>
            <span className="rounded-full border border-[#00c99a]/50 bg-[#00c99a]/18 px-2 py-0.5 text-[9.5px] font-bold text-[#7ef2d4]">
              Eligible #{focusedCandidate.rankPosition ?? 1}
            </span>
          </div>

          {/* Multiple eligible candidate switcher */}
          {eligibleCandidates.length > 1 ? (
            <div className="flex flex-wrap gap-1">
              {eligibleCandidates.slice(0, 3).map((c) => (
                <button
                  key={c.candidateId}
                  type="button"
                  onClick={() => setSelectedCandId(c.candidateId)}
                  className={`cursor-pointer rounded border px-1.5 py-0.5 font-mono text-[9px] font-bold ${
                    c.candidateId === focusedCandidate.candidateId
                      ? 'border-[#27e8f2] bg-[#0e4255] text-white'
                      : 'border-[#17445b] text-[#96b3c4]'
                  }`}
                >
                  {c.vehicleCode}
                </button>
              ))}
            </div>
          ) : null}

          <dl className="grid grid-cols-2 gap-1.5 text-[10px]">
            <div className="rounded-lg border border-[#17445b] bg-[#061a2b] px-2 py-1">
              <dt className="text-[#7fa0b3]">ETA</dt>
              <dd className="font-mono font-semibold text-[#eaf7fc]">
                {formatReadableEta(focusedCandidate).label}
              </dd>
            </div>
            <div className="rounded-lg border border-[#17445b] bg-[#061a2b] px-2 py-1">
              <dt className="text-[#7fa0b3]">Checks</dt>
              <dd className="truncate font-mono font-semibold text-[#7ef2d4]">
                {summarizeGateCounts(focusedCandidate).label}
              </dd>
            </div>
          </dl>

          {/* Compact plain-language status strip */}
          <div className="flex flex-wrap gap-1">
            {buildAmbulanceSignals(focusedCandidate, {
              snapshotStale: Boolean(activeSnapshot?.isExpired || activeSnapshot?.isSnapshotStale),
            })
              .filter((s) => ['crew', 'evidence', 'equipment', 'coverage'].includes(s.key))
              .map((sig) => (
                <span
                  key={sig.key}
                  title={sig.detail}
                  className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[9.5px] font-semibold ${signalToneClasses(sig.tone, 'dark')}`}
                >
                  {sig.label}
                </span>
              ))}
          </div>

          <button
            type="button"
            onClick={() => setDetailsOpen((p) => !p)}
            aria-expanded={detailsOpen}
            className="flex w-full cursor-pointer items-center justify-between text-[10px] font-semibold text-[#7cd4e0] hover:text-white"
          >
            <span>{detailsOpen ? 'Hide eligibility checks' : 'View eligibility checks'}</span>
            {detailsOpen ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
          </button>

          {detailsOpen ? (
            <AmbulanceEligibilityTable
              candidate={focusedCandidate}
              evaluatedAt={activeSnapshot?.evaluatedAt}
              algorithmVersion={activeSnapshot?.algorithmVersion}
              policyVersion={activeSnapshot?.policyVersion}
              theme="dark"
              compact
            />
          ) : null}

          {activeSnapshot && (activeSnapshot.isExpired || activeSnapshot.isSnapshotStale) ? (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#ffb547]/45 bg-[#ffb547]/15 px-2.5 py-1.5 text-[10px] text-[#ffd38f]"
            >
              <span>{activeSnapshot.staleReason ?? 'Snapshot expired — re-evaluate before dispatch.'}</span>
              <button
                type="button"
                disabled={loading}
                onClick={() => void handleEvaluate()}
                className="cursor-pointer rounded bg-[#0e4255] px-2 py-0.5 font-bold text-white hover:brightness-110 disabled:opacity-50"
              >
                Re-Evaluate
              </button>
            </div>
          ) : null}

          {confirmStep ? (
            <div className="space-y-2 rounded-lg border border-[#27e8f2]/45 bg-[#062436] p-2.5 text-[10px]">
              <p className="font-bold text-[#eaf7fc]">
                Assignment Review — Normal Dispatch
              </p>
              <dl className="grid grid-cols-2 gap-1.5 text-[9.5px]">
                <div>
                  <dt className="text-[#7fa0b3]">Ambulance</dt>
                  <dd className="font-mono font-bold text-[#27e8f2]">
                    {focusedCandidate.vehicleCode} ({focusedCandidate.ambulanceTypeCode})
                  </dd>
                </div>
                <div>
                  <dt className="text-[#7fa0b3]">Mission</dt>
                  <dd className="font-mono font-bold text-[#eaf7fc]">{selectedMission.missionCode}</dd>
                </div>
                <div>
                  <dt className="text-[#7fa0b3]">Eligibility</dt>
                  <dd className="font-semibold text-[#7ef2d4]">{summarizeGateCounts(focusedCandidate).label}</dd>
                </div>
                <div>
                  <dt className="text-[#7fa0b3]">ETA</dt>
                  <dd className="font-mono text-[#eaf7fc]">{formatReadableEta(focusedCandidate).label}</dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-[#7fa0b3]">District Reserve Impact</dt>
                  <dd className="text-[#eaf7fc]">{buildCoverageImpactLabel(focusedCandidate)}</dd>
                </div>
              </dl>
              <p className="text-[9.5px] text-[#9eb8c7]">
                Creates an authorized assignment offer. Crew must acknowledge in RELAY.
              </p>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  disabled={
                    confirming ||
                    focusedCandidate.reserveBreached ||
                    focusedCandidate.liveRevalidationPassed === false ||
                    activeSnapshot?.isExpired ||
                    Boolean(activeSnapshot?.isSnapshotStale)
                  }
                  onClick={() => void handleConfirmDispatch()}
                  className="lg-dispatch-btn-cyan inline-flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-full py-1.5 text-[11px] font-extrabold disabled:opacity-50"
                >
                  <span>{confirming ? 'Dispatching…' : 'Confirm Assignment'}</span>
                </button>
                <button
                  type="button"
                  disabled={confirming}
                  onClick={() => setConfirmStep(false)}
                  className="cursor-pointer rounded-full border border-[#17445b] px-2.5 py-1.5 text-[11px] font-semibold text-[#9eb8c7] hover:text-white"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              disabled={
                confirming ||
                focusedCandidate.reserveBreached ||
                focusedCandidate.liveRevalidationPassed === false ||
                activeSnapshot?.isExpired ||
                Boolean(activeSnapshot?.isSnapshotStale)
              }
              onClick={() => setConfirmStep(true)}
              className="lg-dispatch-btn-cyan inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-full py-2 text-xs font-extrabold disabled:cursor-not-allowed disabled:opacity-50"
            >
              <span>
                {focusedCandidate.liveRevalidationPassed === false || activeSnapshot?.isExpired
                  ? 'Re-Evaluate Required'
                  : focusedCandidate.reserveBreached
                    ? 'Reserve Warning — Open Incidents'
                    : 'Review & Confirm Dispatch'}
              </span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      ) : activeSnapshot ? (
        <div className="mt-2.5 space-y-2 rounded-xl border border-[#ffb547]/40 bg-[#ffb547]/10 p-2.5 text-[10.5px] text-[#ffd38f]">
          <p className="flex items-center gap-1.5 font-bold">
            <ShieldAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>No Eligible Ambulance</span>
          </p>
          <p className="text-[10px] opacity-90">
            {activeSnapshot.excludedCount} units failed readiness gates.
          </p>
          <button
            type="button"
            onClick={() => setDetailsOpen((p) => !p)}
            aria-expanded={detailsOpen}
            className="inline-flex cursor-pointer items-center gap-1 font-mono text-[9.5px] font-bold text-[#fde68a] underline underline-offset-2"
          >
            <span>{detailsOpen ? 'Hide Details' : 'View Details →'}</span>
          </button>
          {detailsOpen && gateBreakdown.length > 0 ? (
            <ul className="space-y-1 border-t border-[#ffb547]/30 pt-2 font-mono text-[9.5px]">
              {gateBreakdown.map(([code, count]) => (
                <li key={code} className="flex justify-between gap-2">
                  <span className="truncate text-[#fde68a]">{code.replaceAll('_', ' ')}</span>
                  <span className="shrink-0 font-bold text-white">{count}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : (
        <div className="mt-2.5 space-y-2 text-center">
          <p className="font-mono text-[10.5px] text-[#a9c2d0]">
            Selected: <strong className="text-[#27e8f2]">{selectedMission.missionCode}</strong>
          </p>
          <button
            type="button"
            disabled={loading}
            onClick={() => void handleEvaluate()}
            className="lg-dispatch-btn-cyan inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-full py-2 text-xs font-extrabold disabled:opacity-60"
          >
            <span>{loading ? 'Evaluating…' : 'Evaluate Resources'}</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}
    </section>
  );
}
