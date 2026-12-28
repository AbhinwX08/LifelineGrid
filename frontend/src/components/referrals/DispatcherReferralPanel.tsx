import { Building2, ChevronDown, ChevronUp, MessageSquare, Search, Send, ShieldAlert } from 'lucide-react';
import { Fragment, useEffect, useMemo, useState } from 'react';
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
import { ShowMoreToggle } from '../ui/ShowMoreToggle';
import { ReferralStatusBadge } from './ReferralStatusBadge';

const INITIAL_HOSPITALS_COUNT = 6;

function humanizeHospitalStatus(raw: string): string {
  const map: Record<string, string> = {
    OPERATIONAL: 'Operational',
    EMERGENCY_ED: 'Emergency ED',
    LIMITED_DIVERSION: 'Limited diversion',
    DIVERTING: 'Diverting',
    CAPACITY_UNCONFIRMED: 'Capacity unconfirmed',
    UNCONFIRMED: 'Unconfirmed',
    CONFIRMED_AVAILABLE: 'Confirmed available',
    CONSTRAINED: 'Constrained',
    VERIFIED_CAPABILITY: 'Verified capability',
    VERIFIED_CURRENT: 'Verified',
    REPORTED_CAPABILITY: 'Self-reported',
    STALE_CAPABILITY: 'Verification expired',
    UNKNOWN_CAPABILITY: 'Unknown',
    REFERRAL_PENDING: 'Referral pending',
    FACILITY_ACCEPTED: 'Hospital accepted',
    CAPACITY_DECLINED: 'Capacity declined',
    HANDOVER_ACKNOWLEDGED: 'Handover acknowledged',
  };
  const found = map[raw];
  if (found) return found;
  return raw
    .toLowerCase()
    .split('_')
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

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
  const [hospitalSearch, setHospitalSearch] = useState('');
  const [hospitalsExpanded, setHospitalsExpanded] = useState(false);
  const [openHospitalId, setOpenHospitalId] = useState<string | null>(null);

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

  useEffect(() => {
    setHospitalsExpanded(false);
    setOpenHospitalId(null);
  }, [selectedMissionId, hospitalSearch]);

  const filteredShortlist = useMemo(() => {
    const q = hospitalSearch.trim().toLowerCase();
    if (!q) return shortlist;
    return shortlist.filter(
      (h) =>
        h.hospitalName.toLowerCase().includes(q) ||
        h.capabilityTruthState.toLowerCase().includes(q) ||
        h.operatingStatus.toLowerCase().includes(q)
    );
  }, [shortlist, hospitalSearch]);

  const visibleHospitals = hospitalsExpanded
    ? filteredShortlist
    : filteredShortlist.slice(0, INITIAL_HOSPITALS_COUNT);

  const unconfirmedCapCount = useMemo(
    () => shortlist.filter((h) => h.capacityConfirmationState === 'UNCONFIRMED').length,
    [shortlist]
  );
  const eligibleRefCount = useMemo(
    () => shortlist.filter((h) => h.eligibleForReferral).length,
    [shortlist]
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

              {/* Destination Shortlist (Dark-Navy Summary-First View) */}
              <div className="space-y-3 rounded-xl border border-[#17445b] bg-[#061a2b] p-4 text-[#eaf7fc]">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#17445b]/80 pb-2.5">
                  <div>
                    <h3 className="font-display text-sm font-extrabold text-[#eaf7fc]">
                      Hospital Capability Shortlist
                    </h3>
                    <p className="text-[11px] text-[#89a8ba]">
                      Capability verification ≠ confirmed bed capacity. Showing {filteredShortlist.length} facilities.
                    </p>
                  </div>
                  <label className="relative flex min-w-[200px] items-center">
                    <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[#7fa0b3]" aria-hidden="true" />
                    <input
                      type="search"
                      value={hospitalSearch}
                      onChange={(e) => setHospitalSearch(e.target.value)}
                      placeholder="Search hospital name…"
                      aria-label="Search hospital shortlist"
                      className="w-full rounded-full border border-[#17445b] bg-[#041421] py-1 pr-3 pl-8 text-[11px] text-[#eaf7fc] placeholder-[#7fa0b3] focus:border-[#27e8f2] focus:outline-none"
                    />
                  </label>
                </div>

                {/* Compact Calculated Summary */}
                <dl className="grid grid-cols-3 gap-2">
                  <div className="rounded-lg border border-[#17445b]/80 bg-[#041421] px-3 py-1.5">
                    <dt className="text-[10px] text-[#89a8ba]">Total Hospitals</dt>
                    <dd className="font-mono text-sm font-extrabold text-[#eaf7fc] tabular-nums">{shortlist.length}</dd>
                  </div>
                  <div className="rounded-lg border border-[#00c99a]/30 bg-[#062420]/70 px-3 py-1.5">
                    <dt className="text-[10px] text-[#7ef2d4]">Eligible for Referral</dt>
                    <dd className="font-mono text-sm font-extrabold text-[#7ef2d4] tabular-nums">{eligibleRefCount}</dd>
                  </div>
                  <div className="rounded-lg border border-[#f59e0b]/30 bg-[#1c160c]/80 px-3 py-1.5">
                    <dt className="text-[10px] text-[#fde68a]">Capacity Unconfirmed</dt>
                    <dd className="font-mono text-sm font-extrabold text-[#fcd34d] tabular-nums">{unconfirmedCapCount}</dd>
                  </div>
                </dl>

                <div
                  id="hospital-shortlist-table"
                  className="overflow-x-auto rounded-lg border border-[#17445b]/80 bg-[#041421]"
                >
                  <table className="w-full min-w-[580px] text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#17445b]/80 bg-[#082034] text-[10px] uppercase tracking-wide text-[#89a8ba]">
                        <th className="px-3.5 py-2.5 font-mono font-bold">Hospital</th>
                        <th className="px-3.5 py-2.5 font-mono font-bold">Status</th>
                        <th className="px-3.5 py-2.5 font-mono font-bold">ETA</th>
                        <th className="px-3.5 py-2.5 text-right font-mono font-bold">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#17445b]/50">
                      {visibleHospitals.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="px-4 py-6 text-center text-xs text-[#89a8ba]">
                            No hospitals match your search.
                          </td>
                        </tr>
                      ) : (
                        visibleHospitals.map((h) => {
                          const isOpen = openHospitalId === h.hospitalId;
                          const isPendingRef = h.existingReferralStatus === 'PENDING';
                          const isDiverting = h.operatingStatus.includes('DIVERSION');
                          return (
                            <Fragment key={h.hospitalId}>
                              <tr className="transition-colors hover:bg-[#082236]">
                                <td className="px-3.5 py-2.5">
                                  <div className="flex items-center gap-1.5 font-semibold text-[#eaf7fc]">
                                    <Building2 className="h-3.5 w-3.5 shrink-0 text-[#27e8f2]" aria-hidden="true" />
                                    <span>{h.hospitalName}</span>
                                  </div>
                                  <div className="mt-0.5 text-[10px] text-[#7fa0b3]">
                                    {humanizeHospitalStatus(h.operatingStatus)} · {humanizeHospitalStatus(h.requiredCapabilityCode)}
                                  </div>
                                </td>
                                <td className="px-3.5 py-2.5 whitespace-nowrap">
                                  <div
                                    className={`inline-flex items-center gap-1.5 text-[11px] font-semibold ${
                                      isDiverting
                                        ? 'text-[#ff9aa6]'
                                        : h.capabilityTruthState.includes('VERIFIED')
                                          ? 'text-[#7ef2d4]'
                                          : 'text-[#fde68a]'
                                    }`}
                                  >
                                    <span
                                      className={`h-1.5 w-1.5 rounded-full ${
                                        isDiverting
                                          ? 'bg-[#ff4d61]'
                                          : h.capabilityTruthState.includes('VERIFIED')
                                            ? 'bg-[#00c99a]'
                                            : 'bg-[#f59e0b]'
                                      }`}
                                      aria-hidden="true"
                                    />
                                    <span>{humanizeHospitalStatus(h.capabilityTruthState)}</span>
                                  </div>
                                  <div className="mt-0.5 text-[9.5px] text-[#7fa0b3]">
                                    {humanizeHospitalStatus(h.capacityConfirmationState)}
                                    {isPendingRef ? ' · Referral pending' : ''}
                                  </div>
                                </td>
                                <td className="px-3.5 py-2.5 font-mono text-[11px] text-[#cfe4ee] whitespace-nowrap">
                                  {h.etaRangeLabel}
                                </td>
                                <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                                  <div className="inline-flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setOpenHospitalId((prev) =>
                                          prev === h.hospitalId ? null : h.hospitalId
                                        )
                                      }
                                      aria-expanded={isOpen}
                                      aria-controls={`hospital-detail-${h.hospitalId}`}
                                      className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[#1e5c78] bg-[#0a2a3b] px-2.5 py-1 text-[10.5px] font-semibold text-[#7ef2f7] hover:border-[#27e8f2]/70 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#27e8f2]"
                                    >
                                      <span>{isOpen ? 'View Less' : 'View More'}</span>
                                      {isOpen ? (
                                        <ChevronUp className="h-3 w-3" aria-hidden="true" />
                                      ) : (
                                        <ChevronDown className="h-3 w-3" aria-hidden="true" />
                                      )}
                                    </button>
                                    <button
                                      type="button"
                                      disabled={
                                        !h.eligibleForReferral ||
                                        hasAcceptedReferral ||
                                        isPendingRef ||
                                        busyId === h.hospitalId
                                      }
                                      onClick={() => void handleSendReferral(h)}
                                      className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-[#00d5e8] px-2.5 py-1 text-[10.5px] font-extrabold text-[#041421] disabled:cursor-not-allowed disabled:opacity-40"
                                    >
                                      <Send className="h-3 w-3" aria-hidden="true" />
                                      {isPendingRef
                                        ? 'Pending'
                                        : busyId === h.hospitalId
                                          ? 'Sending...'
                                          : 'Send Referral'}
                                    </button>
                                  </div>
                                </td>
                              </tr>
                              {isOpen ? (
                                <tr id={`hospital-detail-${h.hospitalId}`} className="bg-[#051827]">
                                  <td colSpan={4} className="p-3.5">
                                    <div className="grid gap-3 md:grid-cols-3">
                                      <div className="rounded-lg border border-[#17445b]/70 bg-[#04121e] p-3">
                                        <h4 className="font-mono text-[10px] font-bold uppercase text-[#7ef2f7]">
                                          A. Facility Information
                                        </h4>
                                        <dl className="mt-2 space-y-1 text-[11px]">
                                          <div className="flex justify-between gap-2">
                                            <dt className="text-[#7fa0b3]">Facility</dt>
                                            <dd className="text-right font-semibold text-[#eaf7fc]">{h.hospitalName}</dd>
                                          </div>
                                          <div className="flex justify-between gap-2">
                                            <dt className="text-[#7fa0b3]">Operating State</dt>
                                            <dd className="font-mono text-[#eaf7fc]">{h.operatingStatus}</dd>
                                          </div>
                                          <div className="flex justify-between gap-2">
                                            <dt className="text-[#7fa0b3]">Required Capability</dt>
                                            <dd className="font-mono text-[#eaf7fc]">{h.requiredCapabilityCode}</dd>
                                          </div>
                                        </dl>
                                      </div>
                                      <div className="rounded-lg border border-[#17445b]/70 bg-[#04121e] p-3">
                                        <h4 className="font-mono text-[10px] font-bold uppercase text-[#fde68a]">
                                          B. Verification &amp; Capacity
                                        </h4>
                                        <dl className="mt-2 space-y-1 text-[11px]">
                                          <div className="flex justify-between gap-2">
                                            <dt className="text-[#7fa0b3]">Capability Truth</dt>
                                            <dd className="font-mono text-[#eaf7fc]">{h.capabilityTruthState}</dd>
                                          </div>
                                          <div className="flex justify-between gap-2">
                                            <dt className="text-[#7fa0b3]">Capacity Status</dt>
                                            <dd className="font-mono text-[#eaf7fc]">{h.capacityConfirmationState}</dd>
                                          </div>
                                          <div className="flex justify-between gap-2">
                                            <dt className="text-[#7fa0b3]">Simulated ETA</dt>
                                            <dd className="font-mono text-[#eaf7fc]">{h.etaRangeLabel}</dd>
                                          </div>
                                        </dl>
                                      </div>
                                      <div className="rounded-lg border border-[#17445b]/70 bg-[#04121e] p-3">
                                        <h4 className="font-mono text-[10px] font-bold uppercase text-[#7ef2d4]">
                                          C. Referral Coordination
                                        </h4>
                                        <dl className="mt-2 space-y-1 text-[11px]">
                                          <div className="flex justify-between gap-2">
                                            <dt className="text-[#7fa0b3]">Referral Eligible</dt>
                                            <dd className="font-mono text-[#eaf7fc]">
                                              {h.eligibleForReferral ? 'Yes' : 'No'}
                                            </dd>
                                          </div>
                                          <div className="flex justify-between gap-2">
                                            <dt className="text-[#7fa0b3]">Existing Referral</dt>
                                            <dd className="font-mono text-[#eaf7fc]">
                                              {h.existingReferralStatus ?? 'None'}
                                            </dd>
                                          </div>
                                        </dl>
                                      </div>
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
                  expanded={hospitalsExpanded}
                  onToggle={() => setHospitalsExpanded((prev) => !prev)}
                  totalCount={filteredShortlist.length}
                  initialCount={INITIAL_HOSPITALS_COUNT}
                  tone="dark"
                  controlsId="hospital-shortlist-table"
                  sectionLabel="hospitals in capability shortlist"
                />
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}
