import { Building2, MessageSquare, Send, ShieldAlert } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  fetchMissionsForAllocationApi,
  type MissionListItem,
} from '../../services/allocation.service';
import {
  cancelReferralApi,
  createReferralApi,
  fetchHospitalRecommendationsApi,
  fetchMissionReferralsApi,
  respondClarificationApi,
  type HospitalRecommendationItem,
  type ReferralRecord,
} from '../../services/referrals.service';
import { LoadingState } from '../ui/LoadingState';
import { ReferralStatusBadge } from './ReferralStatusBadge';

function formatEta(minSec: number | null, maxSec: number | null, isSim: boolean): string {
  if (minSec === null || maxSec === null) return 'ETA unavailable (GPS missing)';
  const minM = Math.round(minSec / 60);
  const maxM = Math.max(minM + 1, Math.round(maxSec / 60));
  return `${minM}–${maxM} min${isSim ? ' (simulated)' : ''}`;
}

export function DispatcherReferralPanel() {
  const [missions, setMissions] = useState<MissionListItem[]>([]);
  const [selectedMissionId, setSelectedMissionId] = useState('');
  const [shortlist, setShortlist] = useState<HospitalRecommendationItem[]>([]);
  const [referrals, setReferrals] = useState<ReferralRecord[]>([]);
  const [loadingInit, setLoadingInit] = useState(true);
  const [loadingData, setLoadingData] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const [replyTargetId, setReplyTargetId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetchMissionsForAllocationApi(controller.signal)
      .then((rows) => {
        setMissions(rows);
        if (rows[0]) setSelectedMissionId(rows[0].id);
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setError(err instanceof Error ? err.message : 'Unable to load missions.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingInit(false);
      });
    return () => controller.abort();
  }, []);

  async function loadMissionReferralData(missionId: string) {
    if (!missionId) return;
    setLoadingData(true);
    setError(null);
    try {
      const [recData, refRows] = await Promise.all([
        fetchHospitalRecommendationsApi(missionId),
        fetchMissionReferralsApi(missionId),
      ]);
      setShortlist(recData.hospitals);
      setReferrals(refRows);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load hospital shortlist.');
    } finally {
      setLoadingData(false);
    }
  }

  useEffect(() => {
    if (selectedMissionId) {
      void loadMissionReferralData(selectedMissionId);
    }
  }, [selectedMissionId]);

  async function handleSendReferral(h: HospitalRecommendationItem) {
    if (!selectedMissionId) return;
    setBusyId(h.hospitalId);
    setError(null);
    setFeedback(null);
    try {
      await createReferralApi(selectedMissionId, {
        receivingHospitalId: h.hospitalId,
        requiredCapabilityCode: h.requiredCapabilityCode,
        requiredSetupTags: [h.requiredCapabilityCode],
      });
      setFeedback(
        `Referral sent to ${h.hospitalName}. Status is PENDING — awaiting explicit hospital response.`
      );
      await loadMissionReferralData(selectedMissionId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create referral.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleCancel(referralId: string) {
    setBusyId(referralId);
    setError(null);
    setFeedback(null);
    try {
      await cancelReferralApi(referralId, 'Cancelled by dispatcher for destination reassessment.');
      setFeedback('Referral cancelled and preserved in mission history.');
      await loadMissionReferralData(selectedMissionId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to cancel referral.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleReplySubmit(referralId: string, clarificationId?: string) {
    if (replyText.trim().length < 3) {
      setError('Enter a concise operational clarification response (min 3 characters).');
      return;
    }
    setBusyId(referralId);
    setError(null);
    setFeedback(null);
    try {
      await respondClarificationApi(referralId, replyText.trim(), clarificationId);
      setReplyTargetId(null);
      setReplyText('');
      setFeedback('Clarification response sent. Referral remains PENDING until hospital explicitly decides.');
      await loadMissionReferralData(selectedMissionId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send clarification response.');
    } finally {
      setBusyId(null);
    }
  }

  const hasAcceptedReferral = referrals.some(
    (r) => r.status === 'ACCEPTED' || r.status === 'HANDOVER_ACKNOWLEDGED'
  );

  return (
    <section className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[var(--color-border)] pb-3">
        <div>
          <h2 className="text-sm font-bold text-[var(--color-navy)]">
            Closed-Loop Hospital Referral Orchestration
          </h2>
          <p className="mt-0.5 text-xs text-[var(--color-ink-muted)]">
            Sending a referral creates a PENDING request — it never means a hospital accepted or confirmed bed capacity.
          </p>
        </div>
        <span className="rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-offwhite)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--color-ink-muted)]">
          SIMULATED ETA
        </span>
      </div>

      <div className="mt-3 flex items-start gap-2 rounded-[var(--radius-md)] border border-[var(--color-amber)]/45 bg-[var(--color-amber-soft)] p-2.5 text-[11px] text-[var(--color-amber-ink)]">
        <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>
          Hospital acceptance workflow must never delay emergency stabilization or appropriate emergency care.
        </span>
      </div>

      {loadingInit ? (
        <div className="mt-4">
          <LoadingState label="Loading missions..." />
        </div>
      ) : (
        <div className="mt-4 space-y-5">
          <div>
            <label
              htmlFor="referral-mission-select"
              className="block font-mono text-[11px] font-bold uppercase text-[var(--color-ink-muted)]"
            >
              Mission for Referral Coordination
            </label>
            <select
              id="referral-mission-select"
              value={selectedMissionId}
              onChange={(e) => {
                setSelectedMissionId(e.target.value);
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

          {error ? (
            <div role="alert" className="rounded-[var(--radius-md)] border border-[var(--color-coral)]/45 bg-[var(--color-coral-soft)] p-3 text-xs text-[var(--color-coral-ink)]">
              {error}
            </div>
          ) : null}
          {feedback ? (
            <div role="status" className="rounded-[var(--radius-md)] border border-[var(--color-teal)]/45 bg-[var(--color-teal-soft)] p-3 text-xs text-[var(--color-teal-ink)]">
              {feedback}
            </div>
          ) : null}

          {loadingData ? (
            <LoadingState label="Loading hospital capability shortlist & referral history..." />
          ) : (
            <>
              {/* Referral History */}
              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wide text-[var(--color-ink-muted)]">
                  Mission Referral History ({referrals.length})
                </h3>
                {referrals.length === 0 ? (
                  <p className="rounded-[var(--radius-md)] border border-dashed border-[var(--color-border)] bg-[var(--color-offwhite)] p-4 text-center text-xs text-[var(--color-ink-muted)]">
                    No referrals sent yet for this mission. Select an eligible hospital below.
                  </p>
                ) : (
                  referrals.map((r) => {
                    const openClar = r.clarifications.find((c) => c.status === 'OPEN');
                    return (
                      <div
                        key={r.id}
                        className="rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-offwhite)] p-3 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono font-bold text-[var(--color-navy)]">
                              #{r.attemptSequence} · {r.receivingHospitalName ?? 'Hospital'}
                            </span>
                            <ReferralStatusBadge status={r.status} />
                            <span className="rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-surface)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--color-ink-muted)]">
                              Capacity: {r.capacityConfirmationState}
                            </span>
                          </div>
                          <span className="font-mono text-[11px] text-[var(--color-ink-muted)]">
                            {formatEta(r.etaMinSeconds, r.etaMaxSeconds, r.isSimulatedEta)}
                          </span>
                        </div>

                        {r.acceptedByName ? (
                          <p className="mt-1.5 text-[11px] text-[var(--color-teal-ink)]">
                            Explicitly accepted by {r.acceptedByName}
                            {r.receivingInstructions ? ` · Instructions: ${r.receivingInstructions}` : ''}
                          </p>
                        ) : null}
                        {r.declineReasonCode ? (
                          <p className="mt-1.5 text-[11px] text-[var(--color-coral-ink)]">
                            Decline reason: {r.declineReasonCode}
                            {r.declineExplanation ? ` — ${r.declineExplanation}` : ''}
                          </p>
                        ) : null}

                        {openClar ? (
                          <div className="mt-2 rounded-[var(--radius-sm)] border border-[var(--color-amber)]/50 bg-[var(--color-amber-soft)] p-2">
                            <p className="font-bold text-[var(--color-amber-ink)]">
                              <MessageSquare className="mr-1 inline h-3 w-3" aria-hidden="true" />
                              Hospital Clarification Request: {openClar.question}
                            </p>
                            {replyTargetId === r.id ? (
                              <div className="mt-2 flex flex-wrap gap-2">
                                <input
                                  type="text"
                                  value={replyText}
                                  onChange={(e) => setReplyText(e.target.value)}
                                  placeholder="Enter operational response..."
                                  className="min-w-[200px] flex-1 rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-surface)] px-2 py-1 text-xs"
                                />
                                <button
                                  type="button"
                                  disabled={busyId === r.id}
                                  onClick={() => void handleReplySubmit(r.id, openClar.id)}
                                  className="cursor-pointer rounded-[var(--radius-sm)] bg-[var(--color-navy)] px-3 py-1 text-xs font-bold text-white"
                                >
                                  Send Response
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setReplyTargetId(r.id)}
                                className="mt-1.5 cursor-pointer rounded-[var(--radius-sm)] border border-[var(--color-amber)] bg-[var(--color-surface)] px-2.5 py-1 text-[11px] font-bold text-[var(--color-amber-ink)]"
                              >
                                Respond to Clarification
                              </button>
                            )}
                          </div>
                        ) : null}

                        {['PENDING', 'NEEDS_CLARIFICATION', 'CAPACITY_UNCONFIRMED'].includes(r.status) ? (
                          <div className="mt-2 flex justify-end">
                            <button
                              type="button"
                              disabled={busyId === r.id}
                              onClick={() => void handleCancel(r.id)}
                              className="cursor-pointer rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--color-coral-ink)]"
                            >
                              Cancel Referral
                            </button>
                          </div>
                        ) : null}
                      </div>
                    );
                  })
                )}
              </div>

              {/* Destination Shortlist */}
              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wide text-[var(--color-ink-muted)]">
                  Hospital Capability Shortlist (Capability ≠ Capacity)
                </h3>
                <div className="overflow-x-auto rounded-[var(--radius-md)] border border-[var(--color-border)]">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[var(--color-border)] bg-[var(--color-offwhite)] text-[var(--color-ink-muted)]">
                        <th className="px-3 py-2 font-mono font-bold uppercase">Hospital</th>
                        <th className="px-3 py-2 font-mono font-bold uppercase">Capability Truth</th>
                        <th className="px-3 py-2 font-mono font-bold uppercase">Capacity</th>
                        <th className="px-3 py-2 font-mono font-bold uppercase">ETA</th>
                        <th className="px-3 py-2 font-mono font-bold uppercase">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--color-border)]">
                      {shortlist.map((h) => (
                        <tr key={h.hospitalId} className="hover:bg-[var(--color-offwhite)]">
                          <td className="px-3 py-2.5">
                            <div className="flex items-center gap-1.5 font-bold text-[var(--color-navy)]">
                              <Building2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                              {h.hospitalName}
                            </div>
                            <p className="text-[11px] text-[var(--color-ink-muted)]">
                              {h.operatingStatus} · {h.requiredCapabilityCode}
                            </p>
                          </td>
                          <td className="px-3 py-2.5 font-mono text-[11px]">
                            {h.capabilityTruthState}
                          </td>
                          <td className="px-3 py-2.5 font-mono text-[11px]">
                            {h.capacityConfirmationState}
                          </td>
                          <td className="px-3 py-2.5 font-mono text-[11px] whitespace-nowrap">
                            {h.etaRangeLabel}
                          </td>
                          <td className="px-3 py-2.5">
                            <button
                              type="button"
                              disabled={
                                !h.eligibleForReferral ||
                                hasAcceptedReferral ||
                                h.existingReferralStatus === 'PENDING' ||
                                busyId === h.hospitalId
                              }
                              onClick={() => void handleSendReferral(h)}
                              className="inline-flex cursor-pointer items-center gap-1 rounded-[var(--radius-sm)] bg-[var(--color-navy)] px-2.5 py-1 text-[11px] font-bold text-white disabled:cursor-not-allowed disabled:opacity-45"
                            >
                              <Send className="h-3 w-3" aria-hidden="true" />
                              {h.existingReferralStatus === 'PENDING'
                                ? 'Pending'
                                : busyId === h.hospitalId
                                  ? 'Sending...'
                                  : 'Send Referral'}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}
