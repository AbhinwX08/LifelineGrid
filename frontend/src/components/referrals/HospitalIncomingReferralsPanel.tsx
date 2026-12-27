import { AlertTriangle, Check, FolderOpen, HelpCircle, RefreshCw, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  acceptReferralApi,
  acknowledgeReferralReceiptApi,
  declineReferralApi,
  fetchHospitalIncomingReferralsApi,
  fetchMyHospitalApi,
  requestClarificationApi,
  startReferralReviewApi,
  submitCareOfferApi,
  updateArrivalStatusApi,
  type CapacityConfirmationState,
  type CareOfferRecord,
  type ReferralRecord,
} from '../../services/referrals.service';
import { HospitalReferralFolder } from '../hospital/HospitalReferralFolder';
import { LoadingState } from '../ui/LoadingState';
import { ReferralStatusBadge } from './ReferralStatusBadge';

const DECLINE_REASONS = [
  'SERVICE_NOT_AVAILABLE',
  'CAPABILITY_NOT_VERIFIED',
  'CAPACITY_NOT_CONFIRMED',
  'REFERRAL_INFORMATION_INCOMPLETE',
  'OPERATIONAL_CONSTRAINT',
  'WRONG_DESTINATION',
  'NO_CRITICAL_CARE_BED',
  'OTHER',
] as const;

function formatEta(minSec: number | null, maxSec: number | null, isSim: boolean): string {
  if (minSec === null || maxSec === null) return 'ETA unavailable';
  const minM = Math.round(minSec / 60);
  const maxM = Math.max(minM + 1, Math.round(maxSec / 60));
  return `${minM}–${maxM} min${isSim ? ' (simulated)' : ''}`;
}

export function HospitalIncomingReferralsPanel() {
  const [hospital, setHospital] = useState<{ id: string; name: string; facility_code: string } | null>(null);
  const [referrals, setReferrals] = useState<ReferralRecord[]>([]);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [sortOrder, setSortOrder] = useState('NEWEST');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [expandedDocsId, setExpandedDocsId] = useState<string | null>(null);
  const [activeAction, setActiveAction] = useState<{ id: string; kind: 'ACCEPT' | 'DECLINE' | 'CLARIFY' | 'CARE_OFFER' } | null>(null);
  const [offerPathway, setOfferPathway] = useState('');
  const [offerPrep, setOfferPrep] = useState<CareOfferRecord['preparation_status']>('PREPARING');
  const [offerReadiness, setOfferReadiness] = useState<CareOfferRecord['readiness_state']>('ESTIMATED');
  const [offerTeam, setOfferTeam] = useState('');
  const [instructions, setInstructions] = useState('');
  const [capConfirm, setCapConfirm] = useState<CapacityConfirmationState>('UNCONFIRMED');
  const [declineReason, setDeclineReason] = useState<string>('SERVICE_NOT_AVAILABLE');
  const [declineNote, setDeclineNote] = useState('');
  const [clarQuestion, setClarQuestion] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  async function loadQueue(hospId: string, status = statusFilter, sort = sortOrder) {
    setLoading(true);
    setError(null);
    try {
      const rows = await fetchHospitalIncomingReferralsApi(hospId, { status, sort });
      setReferrals(rows);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load incoming referrals.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    fetchMyHospitalApi(controller.signal)
      .then((h) => {
        setHospital(h);
        return loadQueue(h.id, statusFilter, sortOrder);
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setError(err instanceof Error ? err.message : 'Unable to resolve hospital identity.');
          setLoading(false);
        }
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (hospital) {
      void loadQueue(hospital.id, statusFilter, sortOrder);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter, sortOrder]);

  async function submitAccept(r: ReferralRecord) {
    if (!hospital) return;
    setBusyId(r.id);
    setError(null);
    setFeedback(null);
    try {
      await acceptReferralApi(r.id, {
        expectedVersion: r.versionNumber,
        receivingInstructions: instructions.trim() || undefined,
        capacityConfirmationState: capConfirm,
      });
      setActiveAction(null);
      setInstructions('');
      setFeedback(`Referral ${r.publicReference ?? r.id} explicitly ACCEPTED.`);
      await loadQueue(hospital.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to accept referral.');
    } finally {
      setBusyId(null);
    }
  }

  async function submitDecline(r: ReferralRecord) {
    if (!hospital) return;
    if (declineReason === 'OTHER' && declineNote.trim().length < 5) {
      setError('Explanation required (min 5 characters) when selecting OTHER.');
      return;
    }
    setBusyId(r.id);
    setError(null);
    setFeedback(null);
    try {
      await declineReferralApi(r.id, {
        declineReasonCode: declineReason,
        explanation: declineNote.trim() || undefined,
        expectedVersion: r.versionNumber,
      });
      setActiveAction(null);
      setDeclineNote('');
      setFeedback(`Referral declined (${declineReason}) and dispatcher notified.`);
      await loadQueue(hospital.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to decline referral.');
    } finally {
      setBusyId(null);
    }
  }

  async function submitMilestone(r: ReferralRecord, kind: 'RECEIVED' | 'REVIEW') {
    if (!hospital) return;
    setBusyId(r.id);
    setError(null);
    setFeedback(null);
    try {
      if (kind === 'RECEIVED') {
        await acknowledgeReferralReceiptApi(r.id);
        setFeedback(`Receipt acknowledged for ${r.publicReference ?? r.id}.`);
      } else {
        await startReferralReviewApi(r.id);
        setFeedback(`Review started for ${r.publicReference ?? r.id}.`);
      }
      await loadQueue(hospital.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to record referral milestone.');
    } finally {
      setBusyId(null);
    }
  }

  async function submitCareOffer(r: ReferralRecord) {
    if (!hospital) return;
    if (offerPathway.trim().length < 5) {
      setError('Enter a brief proposed operational care pathway (min 5 characters).');
      return;
    }
    setBusyId(r.id);
    setError(null);
    setFeedback(null);
    try {
      const saved = await submitCareOfferApi(r.id, {
        status: 'SUBMITTED',
        proposedCarePathway: offerPathway.trim(),
        preparationStatus: offerPrep,
        readinessState: offerReadiness,
        responsibleTeam: offerTeam.trim() || undefined,
      });
      setActiveAction(null);
      setOfferPathway('');
      setOfferTeam('');
      setFeedback(`Preliminary care offer v${saved.offer.version_number} submitted (operational plan only).`);
      await loadQueue(hospital.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit care offer.');
    } finally {
      setBusyId(null);
    }
  }

  async function submitClarification(r: ReferralRecord) {
    if (!hospital) return;
    if (clarQuestion.trim().length < 5) {
      setError('Please enter a specific operational clarification question.');
      return;
    }
    setBusyId(r.id);
    setError(null);
    setFeedback(null);
    try {
      await requestClarificationApi(r.id, clarQuestion.trim());
      setActiveAction(null);
      setClarQuestion('');
      setFeedback('Clarification request sent to dispatcher.');
      await loadQueue(hospital.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to request clarification.');
    } finally {
      setBusyId(null);
    }
  }

  async function submitArrival(r: ReferralRecord, next: string) {
    if (!hospital) return;
    setBusyId(r.id);
    setError(null);
    try {
      await updateArrivalStatusApi(r.id, next);
      await loadQueue(hospital.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update arrival status.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--color-border)] pb-3">
        <div>
          <h2 className="text-sm font-bold text-[var(--color-navy)]">
            Incoming Referrals Queue {hospital ? `— ${hospital.name}` : ''}
          </h2>
          <p className="mt-0.5 text-xs text-[var(--color-ink-muted)]">
            Strictly isolated to your facility. Acceptance and capacity confirmation are separate facts.
          </p>
        </div>
        {hospital ? (
          <button
            type="button"
            onClick={() => void loadQueue(hospital.id)}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-offwhite)] px-2.5 py-1 text-xs font-semibold text-[var(--color-navy)]"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Refresh
          </button>
        ) : null}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <select
          aria-label="Filter referrals by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-surface)] px-2.5 py-1.5 text-xs"
        >
          <option value="ALL">All incoming</option>
          <option value="PENDING">Pending</option>
          <option value="NEEDS_CLARIFICATION">Needs clarification</option>
          <option value="ACCEPTED">Accepted</option>
          <option value="DECLINED">Declined</option>
          <option value="EXPIRED">Expired</option>
        </select>
        <select
          aria-label="Sort referrals"
          value={sortOrder}
          onChange={(e) => setSortOrder(e.target.value)}
          className="rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-surface)] px-2.5 py-1.5 text-xs"
        >
          <option value="NEWEST">Sort: Newest</option>
          <option value="OLDEST_PENDING">Sort: Oldest pending</option>
          <option value="ETA">Sort: Estimated arrival</option>
        </select>
      </div>

      {error ? (
        <div role="alert" className="mt-3 rounded-[var(--radius-md)] border border-[var(--color-coral)]/45 bg-[var(--color-coral-soft)] p-3 text-xs text-[var(--color-coral-ink)]">
          {error}
        </div>
      ) : null}
      {feedback ? (
        <div role="status" className="mt-3 rounded-[var(--radius-md)] border border-[var(--color-teal)]/45 bg-[var(--color-teal-soft)] p-3 text-xs text-[var(--color-teal-ink)]">
          {feedback}
        </div>
      ) : null}

      <div className="mt-4 space-y-3">
        {loading ? (
          <LoadingState label="Loading facility incoming referrals..." />
        ) : referrals.length === 0 ? (
          <p className="rounded-[var(--radius-md)] border border-dashed border-[var(--color-border)] bg-[var(--color-offwhite)] p-6 text-center text-xs text-[var(--color-ink-muted)]">
            No incoming referrals match the selected filter for your hospital.
          </p>
        ) : (
          referrals.map((r) => {
            const actionable = ['PENDING', 'NEEDS_CLARIFICATION', 'CAPACITY_UNCONFIRMED'].includes(r.status);
            const isAct = activeAction?.id === r.id;
            return (
              <div
                key={r.id}
                className="rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-offwhite)] p-3.5 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold text-[var(--color-navy)]">
                      {r.publicReference ?? r.missionCode}
                    </span>
                    <ReferralStatusBadge status={r.status} />
                    <span className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-surface)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--color-ink-muted)]">
                      <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                      Capacity: {r.capacityConfirmationState}
                    </span>
                  </div>
                  <span className="font-mono text-[11px] text-[var(--color-ink-muted)]">
                    {formatEta(r.etaMinSeconds, r.etaMaxSeconds, r.isSimulatedEta)}
                  </span>
                </div>

                <div className="mt-2 grid gap-2 text-[11px] text-[var(--color-ink-muted)] sm:grid-cols-3">
                  <div>Mission: <span className="font-mono text-[var(--color-navy)]">{r.missionCode}</span></div>
                  <div>Category: <span className="font-mono text-[var(--color-navy)]">{r.incidentCategoryCode ?? 'GENERAL'}</span></div>
                  <div>Ambulance: <span className="font-mono text-[var(--color-navy)]">{r.assignedAmbulanceCode ?? 'Unassigned'}</span></div>
                  <div>Capability Req: <span className="font-mono text-[var(--color-navy)]">{r.requiredCapabilityCode}</span></div>
                  <div>Arrival State: <span className="font-mono text-[var(--color-navy)]">{r.arrivalStatus}</span></div>
                  <div>Sent by: <span className="text-[var(--color-navy)]">{r.sendingOrganizationName ?? 'Dispatch'}</span></div>
                </div>

                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    aria-expanded={expandedDocsId === r.id}
                    onClick={() => setExpandedDocsId((prev) => (prev === r.id ? null : r.id))}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--brand-teal)]/55 bg-[var(--brand-pale-teal)] px-3 py-1.5 text-xs font-bold text-[var(--status-verified-fg)]"
                  >
                    <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                    {expandedDocsId === r.id ? 'Hide Incoming Documents' : 'Incoming Referral Documents'}
                  </button>
                </div>

                {expandedDocsId === r.id ? (
                  <div className="mt-3">
                    <HospitalReferralFolder
                      referral={r}
                      receivingHospitalName={hospital?.name ?? r.receivingHospitalName ?? 'Receiving Hospital'}
                      actionable={actionable}
                      busy={busyId === r.id}
                      onRequestClarification={() => setActiveAction({ id: r.id, kind: 'CLARIFY' })}
                      onAcceptReferral={() => setActiveAction({ id: r.id, kind: 'ACCEPT' })}
                      onDeclineReferral={() => setActiveAction({ id: r.id, kind: 'DECLINE' })}
                      onRefresh={() => {
                        if (hospital) void loadQueue(hospital.id);
                      }}
                    />
                  </div>
                ) : null}

                {actionable ? (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveAction({ id: r.id, kind: 'ACCEPT' })}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-[var(--radius-sm)] bg-[var(--brand-deep-teal)] px-3 py-1.5 text-xs font-bold text-white"
                    >
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      Accept Referral
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveAction({ id: r.id, kind: 'DECLINE' })}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--color-coral)]/50 bg-[var(--color-coral-soft)] px-3 py-1.5 text-xs font-bold text-[var(--color-coral-ink)]"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                      Decline
                    </button>
                    <button
                      type="button"
                      disabled={busyId === r.id}
                      onClick={() => void submitMilestone(r, 'RECEIVED')}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-surface)] px-2.5 py-1.5 text-xs font-semibold text-[var(--color-navy)] disabled:opacity-50"
                    >
                      Ack Receipt
                    </button>
                    <button
                      type="button"
                      disabled={busyId === r.id}
                      onClick={() => void submitMilestone(r, 'REVIEW')}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-surface)] px-2.5 py-1.5 text-xs font-semibold text-[var(--color-navy)] disabled:opacity-50"
                    >
                      Start Review
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveAction({ id: r.id, kind: 'CARE_OFFER' })}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--color-teal)]/50 bg-[var(--color-teal-soft)] px-2.5 py-1.5 text-xs font-semibold text-[var(--color-teal-ink)]"
                    >
                      Care Offer
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveAction({ id: r.id, kind: 'CLARIFY' })}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--color-amber)]/60 bg-[var(--color-amber-soft)] px-3 py-1.5 text-xs font-bold text-[var(--color-amber-ink)]"
                    >
                      <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      Request Clarification
                    </button>
                  </div>
                ) : null}

                {r.status === 'ACCEPTED' ? (
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[10px] font-bold uppercase text-[var(--color-ink-muted)]">
                      Arrival Coordination:
                    </span>
                    {(['ARRIVED', 'HANDOVER_INITIATED', 'HANDOVER_COMPLETED'] as const).map((step) => (
                      <button
                        key={step}
                        type="button"
                        disabled={busyId === r.id || r.arrivalStatus === step}
                        onClick={() => void submitArrival(r, step)}
                        className="cursor-pointer rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-surface)] px-2 py-1 font-mono text-[10px] font-semibold text-[var(--color-navy)] disabled:opacity-45"
                      >
                        Mark {step}
                      </button>
                    ))}
                  </div>
                ) : null}

                {isAct && activeAction.kind === 'ACCEPT' ? (
                  <div className="mt-3 space-y-2 rounded-[var(--radius-sm)] border border-[var(--color-teal)]/45 bg-[var(--color-surface)] p-3">
                    <div className="flex flex-wrap gap-2">
                      <label className="text-[11px] font-bold text-[var(--color-navy)]">
                        Capacity Confirmation (separate from acceptance):
                        <select
                          value={capConfirm}
                          onChange={(e) => setCapConfirm(e.target.value as CapacityConfirmationState)}
                          className="ml-2 rounded-[var(--radius-sm)] border border-[var(--color-border)] px-2 py-1 text-xs"
                        >
                          <option value="UNCONFIRMED">UNCONFIRMED</option>
                          <option value="CONFIRMED_AVAILABLE">CONFIRMED_AVAILABLE</option>
                          <option value="CONSTRAINED">CONSTRAINED</option>
                        </select>
                      </label>
                    </div>
                    <input
                      type="text"
                      value={instructions}
                      onChange={(e) => setInstructions(e.target.value)}
                      placeholder="Optional receiving instructions (e.g. ED Bay 3)..."
                      className="w-full rounded-[var(--radius-sm)] border border-[var(--color-border)] px-2.5 py-1.5 text-xs"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={busyId === r.id}
                        onClick={() => void submitAccept(r)}
                        className="cursor-pointer rounded-[var(--radius-sm)] bg-[var(--brand-deep-teal)] px-3 py-1 text-xs font-bold text-white"
                      >
                        Confirm Explicit Acceptance
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveAction(null)}
                        className="cursor-pointer rounded-[var(--radius-sm)] border border-[var(--color-border)] px-3 py-1 text-xs"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : null}

                {isAct && activeAction.kind === 'DECLINE' ? (
                  <div className="mt-3 space-y-2 rounded-[var(--radius-sm)] border border-[var(--color-coral)]/45 bg-[var(--color-surface)] p-3">
                    <select
                      value={declineReason}
                      onChange={(e) => setDeclineReason(e.target.value)}
                      className="w-full rounded-[var(--radius-sm)] border border-[var(--color-border)] px-2.5 py-1.5 text-xs"
                    >
                      {DECLINE_REASONS.map((code) => (
                        <option key={code} value={code}>{code}</option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={declineNote}
                      onChange={(e) => setDeclineNote(e.target.value)}
                      placeholder="Additional explanation (required for OTHER)..."
                      className="w-full rounded-[var(--radius-sm)] border border-[var(--color-border)] px-2.5 py-1.5 text-xs"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={busyId === r.id}
                        onClick={() => void submitDecline(r)}
                        className="cursor-pointer rounded-[var(--radius-sm)] bg-[var(--color-coral)] px-3 py-1 text-xs font-bold text-white"
                      >
                        Confirm Decline
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveAction(null)}
                        className="cursor-pointer rounded-[var(--radius-sm)] border border-[var(--color-border)] px-3 py-1 text-xs"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : null}

                {isAct && activeAction.kind === 'CLARIFY' ? (
                  <div className="mt-3 space-y-2 rounded-[var(--radius-sm)] border border-[var(--color-amber)]/50 bg-[var(--color-surface)] p-3">
                    <input
                      type="text"
                      value={clarQuestion}
                      onChange={(e) => setClarQuestion(e.target.value)}
                      placeholder="Ask dispatcher for operational clarification..."
                      className="w-full rounded-[var(--radius-sm)] border border-[var(--color-border)] px-2.5 py-1.5 text-xs"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={busyId === r.id}
                        onClick={() => void submitClarification(r)}
                        className="cursor-pointer rounded-[var(--radius-sm)] bg-[var(--color-navy)] px-3 py-1 text-xs font-bold text-white"
                      >
                        Send Clarification Request
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveAction(null)}
                        className="cursor-pointer rounded-[var(--radius-sm)] border border-[var(--color-border)] px-3 py-1 text-xs"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : null}

                {isAct && activeAction.kind === 'CARE_OFFER' ? (
                  <div className="mt-3 space-y-2 rounded-[var(--radius-sm)] border border-[var(--color-teal)]/45 bg-[var(--color-surface)] p-3">
                    <p className="text-[11px] font-medium text-[var(--color-ink-muted)]">
                      Preliminary operational care offer only — not a final diagnosis, prescription, or clinical order.
                    </p>
                    <input
                      type="text"
                      value={offerPathway}
                      onChange={(e) => setOfferPathway(e.target.value)}
                      placeholder="Proposed operational pathway (e.g. ED stabilization bay & cardiology consult prep)..."
                      className="w-full rounded-[var(--radius-sm)] border border-[var(--color-border)] px-2.5 py-1.5 text-xs"
                    />
                    <div className="flex flex-wrap gap-2">
                      <select
                        value={offerPrep}
                        onChange={(e) => setOfferPrep(e.target.value as CareOfferRecord['preparation_status'])}
                        className="rounded-[var(--radius-sm)] border border-[var(--color-border)] px-2 py-1 text-xs"
                      >
                        <option value="NOT_STARTED">NOT_STARTED</option>
                        <option value="PREPARING">PREPARING</option>
                        <option value="READY">READY</option>
                        <option value="CONSTRAINED">CONSTRAINED</option>
                        <option value="UNKNOWN">UNKNOWN</option>
                      </select>
                      <select
                        value={offerReadiness}
                        onChange={(e) => setOfferReadiness(e.target.value as CareOfferRecord['readiness_state'])}
                        className="rounded-[var(--radius-sm)] border border-[var(--color-border)] px-2 py-1 text-xs"
                      >
                        <option value="ESTIMATED">ESTIMATED</option>
                        <option value="CONFIRMED_OPERATIONAL">CONFIRMED_OPERATIONAL</option>
                        <option value="PENDING_CONFIRMATION">PENDING_CONFIRMATION</option>
                      </select>
                      <input
                        type="text"
                        value={offerTeam}
                        onChange={(e) => setOfferTeam(e.target.value)}
                        placeholder="Responsible team (optional)..."
                        className="min-w-[160px] flex-1 rounded-[var(--radius-sm)] border border-[var(--color-border)] px-2 py-1 text-xs"
                      />
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={busyId === r.id}
                        onClick={() => void submitCareOffer(r)}
                        className="cursor-pointer rounded-[var(--radius-sm)] bg-[var(--brand-deep-teal)] px-3 py-1 text-xs font-bold text-white"
                      >
                        Submit Care Offer
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveAction(null)}
                        className="cursor-pointer rounded-[var(--radius-sm)] border border-[var(--color-border)] px-3 py-1 text-xs"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
