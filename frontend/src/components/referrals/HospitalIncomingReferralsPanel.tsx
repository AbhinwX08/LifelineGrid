import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  FolderOpen,
  HelpCircle,
  RefreshCw,
  X,
} from 'lucide-react';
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
import { formatIstDateTime } from '../../utils/datetime';
import { HospitalReferralFolder } from '../hospital/HospitalReferralFolder';
import { formatCategoryLabel } from '../trustnet/trustnetPresentation';
import { InfiniteHighlightSweep, SweepText } from '../ui/infinite-highlight-sweep';
import { LoadingState } from '../ui/LoadingState';
import { ReferralStatusBadge } from './ReferralStatusBadge';
import { HospitalReferralWithdrawalControl } from '../lifecycle/HospitalReferralWithdrawalControl';

const DECLINE_REASONS = [
  { code: 'SERVICE_NOT_AVAILABLE', label: 'Service unavailable' },
  { code: 'CAPABILITY_NOT_VERIFIED', label: 'Capability not verified' },
  { code: 'CAPACITY_NOT_CONFIRMED', label: 'Capacity not confirmed' },
  { code: 'REFERRAL_INFORMATION_INCOMPLETE', label: 'More info needed' },
  { code: 'OPERATIONAL_CONSTRAINT', label: 'Operational limit' },
  { code: 'WRONG_DESTINATION', label: 'Wrong hospital' },
  { code: 'NO_CRITICAL_CARE_BED', label: 'No ICU bed available' },
  { code: 'OTHER', label: 'Other reason' },
] as const;

const ARRIVAL_STEPS = [
  { code: 'ARRIVED', label: 'Mark Arrived' },
  { code: 'HANDOVER_INITIATED', label: 'Start Handover' },
  { code: 'HANDOVER_COMPLETED', label: 'Complete Handover' },
] as const;

function formatEta(minSec: number | null, maxSec: number | null, isSim: boolean): string {
  if (minSec === null || maxSec === null) return 'ETA unavailable';
  const minM = Math.round(minSec / 60);
  const maxM = Math.max(minM + 1, Math.round(maxSec / 60));
  return `${minM}–${maxM} min${isSim ? ' (est.)' : ''}`;
}

function formatCapacityLabel(state: string): string {
  if (state === 'CONFIRMED_AVAILABLE') return 'Capacity Confirmed';
  if (state === 'CONSTRAINED') return 'Capacity Limited';
  return 'Capacity Unconfirmed';
}

function formatArrivalLabel(state: string): string {
  if (state === 'NOT_ARRIVED' || state === 'PENDING') return 'En Route';
  if (state === 'ARRIVED') return 'Arrived';
  if (state === 'HANDOVER_INITIATED') return 'Handover Started';
  if (state === 'HANDOVER_COMPLETED') return 'Handover Complete';
  return state.replaceAll('_', ' ');
}

export function HospitalIncomingReferralsPanel() {
  const [hospital, setHospital] = useState<{ id: string; name: string; facility_code: string } | null>(null);
  const [referrals, setReferrals] = useState<ReferralRecord[]>([]);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [sortOrder, setSortOrder] = useState('NEWEST');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const [expandedDocsIds, setExpandedDocsIds] = useState<Set<string>>(() => new Set());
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

  function toggleExpanded(id: string) {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleDocs(id: string) {
    setExpandedDocsIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function loadQueue(hospId: string, status = statusFilter, sort = sortOrder) {
    setLoading(true);
    setError(null);
    try {
      const rows = await fetchHospitalIncomingReferralsApi(hospId, { status, sort });
      setReferrals(rows);
      setExpandedIds((prev) => {
        const valid = new Set(rows.map((row) => row.id));
        const next = new Set<string>();
        prev.forEach((id) => {
          if (valid.has(id)) next.add(id);
        });
        return next;
      });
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
      setFeedback(`Referral ${r.publicReference ?? r.id} accepted.`);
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
      setError('Add a short reason (min 5 characters) when selecting Other.');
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
      setFeedback('Referral declined. Dispatcher notified.');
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
        setFeedback(`Receipt confirmed for ${r.publicReference ?? r.id}.`);
      } else {
        await startReferralReviewApi(r.id);
        setFeedback(`Review started for ${r.publicReference ?? r.id}.`);
      }
      await loadQueue(hospital.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update referral.');
    } finally {
      setBusyId(null);
    }
  }

  async function submitCareOffer(r: ReferralRecord) {
    if (!hospital) return;
    if (offerPathway.trim().length < 5) {
      setError('Enter a brief care plan (min 5 characters).');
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
      setFeedback(`Care plan v${saved.offer.version_number} sent.`);
      await loadQueue(hospital.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send care plan.');
    } finally {
      setBusyId(null);
    }
  }

  async function submitClarification(r: ReferralRecord) {
    if (!hospital) return;
    if (clarQuestion.trim().length < 5) {
      setError('Enter a short question for the dispatcher.');
      return;
    }
    setBusyId(r.id);
    setError(null);
    setFeedback(null);
    try {
      await requestClarificationApi(r.id, clarQuestion.trim());
      setActiveAction(null);
      setClarQuestion('');
      setFeedback('Question sent to dispatcher.');
      await loadQueue(hospital.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send question.');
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

  const actionableCount = referrals.filter((r) =>
    ['PENDING', 'NEEDS_CLARIFICATION', 'CAPACITY_UNCONFIRMED'].includes(r.status)
  ).length;

  return (
    <section className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--color-border)] pb-3">
        <div>
          <h2 className="text-sm font-bold text-[var(--color-navy)]">
            Incoming Referral Queue{hospital ? ` · ${hospital.name}` : ''}
          </h2>
          {actionableCount > 0 ? (
            <InfiniteHighlightSweep color="#00bfa6" stepDurationMs={3200} className="mt-0.5 text-xs text-[var(--color-ink-muted)]">
              <SweepText
                text={`${actionableCount} referral${actionableCount === 1 ? '' : 's'} — [[Awaiting Hospital Response]]`}
              />
            </InfiniteHighlightSweep>
          ) : (
            <p className="mt-0.5 text-xs text-[var(--color-ink-muted)]">
              No pending responses right now.
            </p>
          )}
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

      <div className="mt-3 flex flex-wrap items-center gap-2.5">
        <select
          aria-label="Filter referrals by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-surface)] px-2.5 py-1.5 text-xs"
        >
          <option value="ALL">All</option>
          <option value="PENDING">Pending</option>
          <option value="NEEDS_CLARIFICATION">Needs Review</option>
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
          <option value="NEWEST">Newest</option>
          <option value="OLDEST_PENDING">Oldest Pending</option>
          <option value="ETA">Arrival Time</option>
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

      <div className="mt-4 space-y-2.5">
        {loading ? (
          <LoadingState label="Loading incoming referrals..." />
        ) : referrals.length === 0 ? (
          <p className="rounded-[var(--radius-md)] border border-dashed border-[var(--color-border)] bg-[var(--color-offwhite)] p-6 text-center text-xs text-[var(--color-ink-muted)]">
            No Incoming Referrals
          </p>
        ) : (
          referrals.map((r) => {
            const actionable = ['PENDING', 'NEEDS_CLARIFICATION', 'CAPACITY_UNCONFIRMED'].includes(r.status);
            const isExpanded = expandedIds.has(r.id);
            const isDocsOpen = expandedDocsIds.has(r.id);
            const isAct = activeAction?.id === r.id;
            const capacityNeedsCheck = r.capacityConfirmationState !== 'CONFIRMED_AVAILABLE';

            return (
              <article
                key={r.id}
                data-testid={`referral-card-${r.id}`}
                className="rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-offwhite)] p-3 text-xs"
              >
                {/* Compact summary-first header row */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-[var(--color-navy)]">
                      {r.publicReference ?? r.missionCode}
                    </span>
                    <span className="rounded-[var(--radius-sm)] bg-[var(--color-surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--color-navy)]">
                      {formatCategoryLabel(r.incidentCategoryCode)}
                    </span>
                    <ReferralStatusBadge status={r.status} />
                    {capacityNeedsCheck ? (
                      <span
                        title={`Capacity state: ${r.capacityConfirmationState}`}
                        className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--color-amber)]/45 bg-[var(--color-amber-soft)] px-1.5 py-0.5 text-[10.5px] font-semibold text-[var(--color-amber-ink)]"
                      >
                        <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                        {formatCapacityLabel(r.capacityConfirmationState)}
                      </span>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-[11px] text-[var(--color-ink-muted)]">
                    <span>From: <strong className="font-semibold text-[var(--color-navy)]">{r.sendingOrganizationName ?? 'Dispatch'}</strong></span>
                    <span className="font-mono">{formatIstDateTime(r.createdAt)}</span>
                    <span className="font-mono">{formatEta(r.etaMinSeconds, r.etaMaxSeconds, r.isSimulatedEta)}</span>
                  </div>
                </div>

                {/* Primary actions + independent View More / View Less */}
                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {actionable ? (
                      <>
                        <button
                          type="button"
                          onClick={() => setActiveAction({ id: r.id, kind: 'ACCEPT' })}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-[var(--radius-sm)] bg-[var(--brand-deep-teal)] px-2.5 py-1 text-xs font-bold text-white"
                        >
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          Accept
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveAction({ id: r.id, kind: 'DECLINE' })}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--color-coral)]/50 bg-[var(--color-coral-soft)] px-2.5 py-1 text-xs font-bold text-[var(--color-coral-ink)]"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                          Decline
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveAction({ id: r.id, kind: 'CLARIFY' })}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--color-amber)]/60 bg-[var(--color-amber-soft)] px-2.5 py-1 text-xs font-bold text-[var(--color-amber-ink)]"
                        >
                          <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
                          Clarify
                        </button>
                      </>
                    ) : null}

                    {r.status === 'ACCEPTED' ? (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {ARRIVAL_STEPS.map((step) => (
                          <button
                            key={step.code}
                            type="button"
                            disabled={busyId === r.id || r.arrivalStatus === step.code}
                            onClick={() => void submitArrival(r, step.code)}
                            className="cursor-pointer rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-surface)] px-2 py-1 text-[11px] font-semibold text-[var(--color-navy)] disabled:opacity-45"
                          >
                            {step.label}
                          </button>
                        ))}
                        <HospitalReferralWithdrawalControl
                          referralId={r.id}
                          versionNumber={r.versionNumber}
                          onWithdrawn={() => {
                            if (hospital) void loadQueue(hospital.id);
                          }}
                        />
                      </div>
                    ) : null}
                  </div>

                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    aria-controls={`referral-details-${r.id}`}
                    onClick={() => toggleExpanded(r.id)}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--color-navy)] hover:border-[var(--brand-teal)]"
                  >
                    <span>{isExpanded ? 'View Less' : 'View More'}</span>
                    {isExpanded ? (
                      <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                  </button>
                </div>

                {/* Independent expanded details */}
                {isExpanded ? (
                  <div
                    id={`referral-details-${r.id}`}
                    className="mt-3 space-y-3 border-t border-[var(--color-border)] pt-3"
                  >
                    <div className="grid gap-2.5 sm:grid-cols-3">
                      <div className="rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-surface)] p-2.5">
                        <h3 className="text-[10.5px] font-bold uppercase tracking-wide text-[var(--color-ink-muted)]">
                          Referral Details
                        </h3>
                        <dl className="mt-1.5 space-y-1 text-[11px]">
                          <div className="flex justify-between gap-2">
                            <dt className="text-[var(--color-ink-muted)]">Mission</dt>
                            <dd className="font-mono font-semibold text-[var(--color-navy)]">{r.missionCode}</dd>
                          </div>
                          <div className="flex justify-between gap-2">
                            <dt className="text-[var(--color-ink-muted)]">Capability</dt>
                            <dd className="font-medium text-[var(--color-navy)]">{formatCategoryLabel(r.requiredCapabilityCode)}</dd>
                          </div>
                          <div className="flex justify-between gap-2">
                            <dt className="text-[var(--color-ink-muted)]">Attempt</dt>
                            <dd className="font-mono text-[var(--color-navy)]">#{r.attemptSequence}</dd>
                          </div>
                        </dl>
                      </div>

                      <div className="rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-surface)] p-2.5">
                        <h3 className="text-[10.5px] font-bold uppercase tracking-wide text-[var(--color-ink-muted)]">
                          Transfer Details
                        </h3>
                        <dl className="mt-1.5 space-y-1 text-[11px]">
                          <div className="flex justify-between gap-2">
                            <dt className="text-[var(--color-ink-muted)]">Ambulance</dt>
                            <dd className="font-mono text-[var(--color-navy)]">{r.assignedAmbulanceCode ?? 'Unassigned'}</dd>
                          </div>
                          <div className="flex justify-between gap-2">
                            <dt className="text-[var(--color-ink-muted)]">Arrival</dt>
                            <dd className="font-medium text-[var(--color-navy)]">{formatArrivalLabel(r.arrivalStatus)}</dd>
                          </div>
                          <div className="flex justify-between gap-2">
                            <dt className="text-[var(--color-ink-muted)]">ETA</dt>
                            <dd className="font-mono text-[var(--color-navy)]">{formatEta(r.etaMinSeconds, r.etaMaxSeconds, r.isSimulatedEta)}</dd>
                          </div>
                        </dl>
                      </div>

                      <div className="rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-surface)] p-2.5">
                        <h3 className="text-[10.5px] font-bold uppercase tracking-wide text-[var(--color-ink-muted)]">
                          Capacity &amp; Notes
                        </h3>
                        <dl className="mt-1.5 space-y-1 text-[11px]">
                          <div className="flex justify-between gap-2">
                            <dt className="text-[var(--color-ink-muted)]">Capacity</dt>
                            <dd className="font-medium text-[var(--color-navy)]">{formatCapacityLabel(r.capacityConfirmationState)}</dd>
                          </div>
                          <div className="flex justify-between gap-2">
                            <dt className="text-[var(--color-ink-muted)]">Instructions</dt>
                            <dd className="text-right text-[var(--color-navy)]">{r.receivingInstructions ?? 'Not provided'}</dd>
                          </div>
                          {r.declineReasonCode ? (
                            <div className="flex justify-between gap-2">
                              <dt className="text-[var(--color-ink-muted)]">Decline Reason</dt>
                              <dd className="text-right font-medium text-[var(--color-coral-ink)]">
                                {DECLINE_REASONS.find((d) => d.code === r.declineReasonCode)?.label ?? r.declineReasonCode}
                              </dd>
                            </div>
                          ) : null}
                        </dl>
                      </div>
                    </div>

                    {/* Secondary actions inside View More */}
                    <div className="flex flex-wrap gap-2">
                      {actionable ? (
                        <>
                          <button
                            type="button"
                            disabled={busyId === r.id}
                            onClick={() => void submitMilestone(r, 'RECEIVED')}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--color-navy)] disabled:opacity-50"
                          >
                            Confirm Receipt
                          </button>
                          <button
                            type="button"
                            disabled={busyId === r.id}
                            onClick={() => void submitMilestone(r, 'REVIEW')}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--color-navy)] disabled:opacity-50"
                          >
                            Start Review
                          </button>
                          <button
                            type="button"
                            onClick={() => setActiveAction({ id: r.id, kind: 'CARE_OFFER' })}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--color-teal)]/50 bg-[var(--color-teal-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--color-teal-ink)]"
                          >
                            Care Plan
                          </button>
                        </>
                      ) : null}
                      <button
                        type="button"
                        aria-expanded={isDocsOpen}
                        onClick={() => toggleDocs(r.id)}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--brand-teal)]/55 bg-[var(--brand-pale-teal)] px-2.5 py-1 text-[11px] font-bold text-[var(--status-verified-fg)]"
                      >
                        <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                        {isDocsOpen ? 'Hide Documents' : 'View Documents'}
                      </button>
                    </div>

                    {isDocsOpen ? (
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
                    ) : null}
                  </div>
                ) : null}

                {/* Inline Action Forms */}
                {isAct && activeAction.kind === 'ACCEPT' ? (
                  <div className="mt-3 space-y-2 rounded-[var(--radius-sm)] border border-[var(--color-teal)]/45 bg-[var(--color-surface)] p-3">
                    <label className="block text-[11px] font-bold text-[var(--color-navy)]">
                      Bed Capacity
                      <select
                        value={capConfirm}
                        onChange={(e) => setCapConfirm(e.target.value as CapacityConfirmationState)}
                        className="ml-2 rounded-[var(--radius-sm)] border border-[var(--color-border)] px-2 py-1 text-xs font-normal"
                      >
                        <option value="UNCONFIRMED">Unconfirmed</option>
                        <option value="CONFIRMED_AVAILABLE">Confirmed Available</option>
                        <option value="CONSTRAINED">Limited</option>
                      </select>
                    </label>
                    <input
                      type="text"
                      value={instructions}
                      onChange={(e) => setInstructions(e.target.value)}
                      placeholder="Arrival instructions (e.g. ED Bay 3)..."
                      className="w-full rounded-[var(--radius-sm)] border border-[var(--color-border)] px-2.5 py-1.5 text-xs"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={busyId === r.id}
                        onClick={() => void submitAccept(r)}
                        className="cursor-pointer rounded-[var(--radius-sm)] bg-[var(--brand-deep-teal)] px-3 py-1 text-xs font-bold text-white"
                      >
                        Confirm Accept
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
                      {DECLINE_REASONS.map((item) => (
                        <option key={item.code} value={item.code}>{item.label}</option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={declineNote}
                      onChange={(e) => setDeclineNote(e.target.value)}
                      placeholder="Short note (required for Other)..."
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
                      placeholder="Question for dispatcher..."
                      className="w-full rounded-[var(--radius-sm)] border border-[var(--color-border)] px-2.5 py-1.5 text-xs"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={busyId === r.id}
                        onClick={() => void submitClarification(r)}
                        className="cursor-pointer rounded-[var(--radius-sm)] bg-[var(--color-navy)] px-3 py-1 text-xs font-bold text-white"
                      >
                        Send Question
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
                      Operational prep plan only — not a final clinical order.
                    </p>
                    <input
                      type="text"
                      value={offerPathway}
                      onChange={(e) => setOfferPathway(e.target.value)}
                      placeholder="Prep plan (e.g. ED stabilization bay & cardiology alert)..."
                      className="w-full rounded-[var(--radius-sm)] border border-[var(--color-border)] px-2.5 py-1.5 text-xs"
                    />
                    <div className="flex flex-wrap gap-2">
                      <select
                        value={offerPrep}
                        onChange={(e) => setOfferPrep(e.target.value as CareOfferRecord['preparation_status'])}
                        className="rounded-[var(--radius-sm)] border border-[var(--color-border)] px-2 py-1 text-xs"
                      >
                        <option value="NOT_STARTED">Not Started</option>
                        <option value="PREPARING">Preparing</option>
                        <option value="READY">Ready</option>
                        <option value="CONSTRAINED">Limited</option>
                        <option value="UNKNOWN">Unknown</option>
                      </select>
                      <select
                        value={offerReadiness}
                        onChange={(e) => setOfferReadiness(e.target.value as CareOfferRecord['readiness_state'])}
                        className="rounded-[var(--radius-sm)] border border-[var(--color-border)] px-2 py-1 text-xs"
                      >
                        <option value="ESTIMATED">Estimated</option>
                        <option value="CONFIRMED_OPERATIONAL">Confirmed Ready</option>
                        <option value="PENDING_CONFIRMATION">Awaiting Confirmation</option>
                      </select>
                      <input
                        type="text"
                        value={offerTeam}
                        onChange={(e) => setOfferTeam(e.target.value)}
                        placeholder="Team (optional)..."
                        className="min-w-[140px] flex-1 rounded-[var(--radius-sm)] border border-[var(--color-border)] px-2 py-1 text-xs"
                      />
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={busyId === r.id}
                        onClick={() => void submitCareOffer(r)}
                        className="cursor-pointer rounded-[var(--radius-sm)] bg-[var(--brand-deep-teal)] px-3 py-1 text-xs font-bold text-white"
                      >
                        Send Plan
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
              </article>
            );
          })
        )}
      </div>
    </section>
  );
}
