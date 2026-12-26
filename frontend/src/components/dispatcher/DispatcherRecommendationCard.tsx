import { useState } from 'react';
import { ArrowRight, CheckCircle2, RefreshCw, ShieldAlert, Sparkles } from 'lucide-react';
import {
  acceptRecommendationApi,
  evaluateMissionRecommendationsApi,
  type RecommendationSnapshot,
} from '../../services/allocation.service';
import type { MapMission } from '../../services/command-centre.service';

interface DispatcherRecommendationCardProps {
  selectedMission: MapMission | null;
  onDispatched: () => void;
}

export function DispatcherRecommendationCard({
  selectedMission,
  onDispatched,
}: DispatcherRecommendationCardProps) {
  const [snapshot, setSnapshot] = useState<RecommendationSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const topCandidate =
    snapshot?.missionId === selectedMission?.id
      ? snapshot?.candidates.find((c) => c.isEligible && c.rankPosition === 1) ??
        snapshot?.candidates.find((c) => c.isEligible) ??
        null
      : null;

  async function handleEvaluate() {
    if (!selectedMission) return;
    setLoading(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await evaluateMissionRecommendationsApi(selectedMission.id);
      setSnapshot(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to evaluate recommendations.');
    } finally {
      setLoading(false);
    }
  }

  async function handleConfirmDispatch() {
    if (!selectedMission || !snapshot || !topCandidate) return;
    setConfirming(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await acceptRecommendationApi(
        selectedMission.id,
        snapshot.recommendationId,
        topCandidate.ambulanceId
      );
      setSuccessMsg(
        `Assigned ${res.vehicleCode ?? topCandidate.vehicleCode} to ${selectedMission.missionCode}.`
      );
      onDispatched();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Dispatch confirmation failed.');
    } finally {
      setConfirming(false);
    }
  }

  return (
    <section className="lg-dispatch-panel-elevated flex flex-col p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-1.5 font-display text-sm font-bold text-[#eaf7fc]">
          <Sparkles className="h-4 w-4 text-[#27e8f2]" aria-hidden="true" />
          <span>Dispatch Recommendation</span>
        </h2>
        {selectedMission ? (
          <button
            type="button"
            disabled={loading}
            onClick={() => void handleEvaluate()}
            className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[#27e8f2]/45 bg-[#00d5e8]/12 px-2 py-0.5 text-[10px] font-bold text-[#27e8f2] hover:bg-[#00d5e8]/22 disabled:opacity-50"
          >
            <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>{snapshot?.missionId === selectedMission.id ? 'Re-run' : 'Evaluate'}</span>
          </button>
        ) : null}
      </div>

      {/* Sleek Dark 3D Ambulance Product Render */}
      <div className="mt-3 overflow-hidden rounded-xl border border-[#17445b] bg-[#092337]">
        <img
          src="/assets/dispatcher/ambulance-3d.jpg"
          alt="3D ambulance unit visual"
          className="h-[124px] w-full scale-x-[-1] object-contain object-center"
        />
      </div>

      {error ? (
        <p role="alert" className="mt-2.5 rounded-lg border border-[#ff4d61]/40 bg-[#ff4d61]/15 px-2.5 py-1.5 text-[11px] text-[#ff9aa6]">
          {error}
        </p>
      ) : null}
      {successMsg ? (
        <p role="status" className="mt-2.5 flex items-center gap-1.5 rounded-lg border border-[#00c99a]/40 bg-[#00c99a]/15 px-2.5 py-1.5 text-[11px] font-semibold text-[#7ef2d4]">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{successMsg}</span>
        </p>
      ) : null}

      {!selectedMission ? (
        <p className="mt-3 text-center text-[11px] text-[#96b3c4]">
          Select an active incident on the left or map to run eligibility-first recommendations.
        </p>
      ) : topCandidate ? (
        <div className="mt-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-xs font-bold text-[#eaf7fc]">
              {topCandidate.vehicleCode} ({topCandidate.ambulanceTypeCode})
            </span>
            <span className="rounded-full border border-[#00c99a]/50 bg-[#00c99a]/18 px-2 py-0.5 text-[10px] font-bold text-[#7ef2d4]">
              Eligible #1
            </span>
          </div>

          <dl className="space-y-1.5 border-y border-[#17445b] py-2 text-[11px]">
            <div className="flex justify-between gap-2">
              <dt className="text-[#96b3c4]">ETA Estimate</dt>
              <dd className="font-mono font-semibold text-[#eaf7fc]">
                {topCandidate.etaMaxSeconds != null
                  ? `~${Math.max(1, Math.round(topCandidate.etaMaxSeconds / 60))} min (${topCandidate.isSimulatedEta ? 'SIM' : 'EST'})`
                  : 'Unavailable'}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-[#96b3c4]">TRUSTNET</dt>
              <dd className="font-mono font-semibold text-[#7ef2d4]">
                {topCandidate.readinessFreshnessState}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-[#96b3c4]">Coverage Guard</dt>
              <dd className="font-semibold text-[#eaf7fc]">
                {topCandidate.reserveBreached ? 'Reserve Warning' : 'Within Reserve'}
              </dd>
            </div>
          </dl>

          <button
            type="button"
            disabled={confirming || topCandidate.reserveBreached}
            onClick={() => void handleConfirmDispatch()}
            className="lg-dispatch-btn-cyan inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-full py-2.5 text-xs font-extrabold transition-transform hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <span>{confirming ? 'Dispatching…' : 'Confirm Dispatch'}</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <p className="text-center text-[9px] text-[#96b3c4]">
            Human-authorized • Revalidates eligibility transactionally
          </p>
        </div>
      ) : snapshot?.missionId === selectedMission.id ? (
        <div className="mt-3 rounded-xl border border-[#ffb547]/40 bg-[#ffb547]/10 p-3 text-[11px] text-[#ffd38f]">
          <p className="flex items-center gap-1.5 font-bold">
            <ShieldAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>No Eligible Ambulance</span>
          </p>
          <p className="mt-1 opacity-90">
            {snapshot.excludedCount} unit(s) excluded by mandatory TRUSTNET / readiness gates.
          </p>
        </div>
      ) : (
        <div className="mt-3 space-y-2 text-center">
          <p className="font-mono text-[11px] text-[#a9c2d0]">
            Selected: <strong className="text-[#27e8f2]">{selectedMission.missionCode}</strong>
          </p>
          <button
            type="button"
            disabled={loading}
            onClick={() => void handleEvaluate()}
            className="lg-dispatch-btn-cyan inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-full py-2 text-xs font-extrabold disabled:opacity-60"
          >
            <span>{loading ? 'Evaluating…' : 'Run Eligibility Engine'}</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}
    </section>
  );
}
