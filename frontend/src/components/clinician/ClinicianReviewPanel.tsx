import { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { formatIstDateTime } from '../../utils/datetime';
import {
  Activity,
  AlertTriangle,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Clock,
  FileText,
  History,
  KeyRound,
  MessageSquarePlus,
  Send,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import {
  addClinicianNoteApi,
  fetchClinicianPacketDetailApi,
  requestClinicianClarificationApi,
  submitClinicianReviewApi,
  type ClinicianPacketDetailPayload,
  type ClinicianPacketSummary,
} from '../../services/clinician.service';
import {
  formatMissionStateLabel,
  formatReadableCode,
  getReferralClinicalVariant,
  stripDemoTag,
} from '../../utils/mission-display';
import { ClinicalPacketBadge } from '../shared/ClinicalPacketBadge';
import {
  AnimatedClinicalCard,
  type ClinicalCardVariant,
} from '../ui/animated-clinical-card';

const QUEUE_PREVIEW_LIMIT = 5;

interface ClinicianReviewPanelProps {
  packets: ClinicianPacketSummary[];
  selectedReferralId: string | null;
  onSelectReferralId: (id: string) => void;
  canReview: boolean;
  onUpdated: () => void;
  filterMode?: 'all' | 'pending' | 'handovers' | 'emergency';
  queueTitle?: string;
  queueExpanded?: boolean;
  onToggleQueueExpanded?: () => void;
}

const BADGE_TONE_CLASSES: Record<ClinicalCardVariant, string> = {
  green: 'border-[#00c99a]/40 bg-[#00c99a]/12 text-[#7ef2d4]',
  amber: 'border-[#ffb547]/45 bg-[#ffb547]/14 text-[#ffd38f]',
  red: 'border-[#ff4d61]/45 bg-[#ff4d61]/14 text-[#ff9aa6]',
  blue: 'border-[#27e8f2]/40 bg-[#27e8f2]/12 text-[#9cf4fa]',
  neutral: 'border-[#41657a]/75 bg-[#0d2b40]/85 text-[#c6dce8]',
};

function StatusChip({
  label,
  variant,
  title,
}: {
  label: string;
  variant: ClinicalCardVariant;
  title?: string;
}) {
  return (
    <span
      title={title}
      className={`inline-flex max-w-full items-center rounded-full border px-2.5 py-0.5 text-[10px] font-semibold leading-tight tracking-wide ${BADGE_TONE_CLASSES[variant]}`}
    >
      <span className="[overflow-wrap:anywhere]">{label}</span>
    </span>
  );
}

export function ClinicianReviewPanel({
  packets,
  selectedReferralId,
  onSelectReferralId,
  canReview,
  onUpdated,
  filterMode = 'all',
  queueTitle = 'Packet Queue',
  queueExpanded,
  onToggleQueueExpanded,
}: ClinicianReviewPanelProps) {
  const prefersReducedMotion = useReducedMotion();
  const [localExpanded, setLocalExpanded] = useState(false);
  const isQueueExpanded = queueExpanded ?? localExpanded;
  const toggleQueueExpanded = () => {
    if (onToggleQueueExpanded) {
      onToggleQueueExpanded();
    } else {
      setLocalExpanded((prev) => !prev);
    }
  };

  const filtered = packets.filter((p) => {
    if (filterMode === 'pending') {
      return (
        p.open_clarifications > 0 ||
        (p.latest_review_outcome !== 'APPROVED' &&
          !['DECLINED', 'CANCELLED', 'EXPIRED', 'WITHDRAWN', 'SUPERSEDED'].includes(p.status))
      );
    }
    if (filterMode === 'handovers') {
      return p.status === 'HANDOVER_ACKNOWLEDGED' || p.status === 'ACCEPTED';
    }
    if (filterMode === 'emergency') {
      return !['CLOSED', 'CANCELLED', 'HANDOVER_COMPLETE'].includes(p.mission_state);
    }
    return true;
  });

  const visiblePackets = isQueueExpanded ? filtered : filtered.slice(0, QUEUE_PREVIEW_LIMIT);
  const hasMorePackets = filtered.length > QUEUE_PREVIEW_LIMIT;

  const activeId =
    selectedReferralId && filtered.some((p) => p.id === selectedReferralId)
      ? selectedReferralId
      : filtered[0]?.id ?? null;

  // In-memory cache prevents hard skeleton flashes/blinking when switching packets.
  const detailCacheRef = useRef<Map<string, ClinicianPacketDetailPayload>>(new Map());
  const [detail, setDetail] = useState<ClinicianPacketDetailPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [noteBody, setNoteBody] = useState('');
  const [clarQuestion, setClarQuestion] = useState('');
  const [reviewOutcome, setReviewOutcome] = useState<
    'APPROVED' | 'NEEDS_REVISION' | 'AWAITING_REVIEW'
  >('APPROVED');
  const [reviewNote, setReviewNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const noteKeyRef = useRef<{ sig: string; key: string } | null>(null);
  const reviewKeyRef = useRef<{ sig: string; key: string } | null>(null);

  const getStableKey = (
    ref: React.MutableRefObject<{ sig: string; key: string } | null>,
    prefix: string,
    sig: string
  ) => {
    if (ref.current && ref.current.sig === sig) {
      return ref.current.key;
    }
    const key = `${prefix}-${crypto.randomUUID()}`;
    ref.current = { sig, key };
    return key;
  };

  const reloadDetail = (id: string, forceRefresh = false) => {
    const controller = new AbortController();
    const cached = detailCacheRef.current.get(id);

    if (cached && !forceRefresh) {
      setDetail(cached);
      setLoading(false);
      setRefreshing(true);
    } else if (detail !== null || cached) {
      // Keep the currently visible panel mounted to avoid flashing blank/skeleton.
      setRefreshing(true);
      setLoading(false);
    } else {
      setLoading(true);
      setRefreshing(false);
    }

    setError(null);
    fetchClinicianPacketDetailApi(id, controller.signal)
      .then((d) => {
        if (controller.signal.aborted) return;
        detailCacheRef.current.set(id, d);
        setDetail(d);
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setError(err instanceof Error ? err.message : 'Unable to load referral packet.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
          setRefreshing(false);
        }
      });

    return () => controller.abort();
  };

  useEffect(() => {
    if (!activeId) {
      setDetail(null);
      setLoading(false);
      setRefreshing(false);
      return;
    }
    return reloadDetail(activeId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId]);

  async function handleAddNote(e: React.FormEvent) {
    e.preventDefault();
    if (!activeId || noteBody.trim().length < 3) return;
    setSubmitting(true);
    setFeedback(null);
    setError(null);
    try {
      const trimmed = noteBody.trim();
      const idemKey = getStableKey(noteKeyRef, 'cln-note', `${activeId}:${trimmed}`);
      await addClinicianNoteApi(activeId, trimmed, idemKey);
      noteKeyRef.current = null;
      setNoteBody('');
      setFeedback('Team note saved.');
      reloadDetail(activeId, true);
      onUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add note.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleClarification(e: React.FormEvent) {
    e.preventDefault();
    if (!activeId || clarQuestion.trim().length < 5) return;
    setSubmitting(true);
    setFeedback(null);
    setError(null);
    try {
      await requestClinicianClarificationApi(activeId, clarQuestion.trim());
      setClarQuestion('');
      setFeedback('Clarification requested.');
      reloadDetail(activeId, true);
      onUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to request clarification.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmitReview(e: React.FormEvent) {
    e.preventDefault();
    if (!activeId || !detail || reviewNote.trim().length < 3) return;
    setSubmitting(true);
    setFeedback(null);
    setError(null);
    try {
      const trimmed = reviewNote.trim();
      const idemKey = getStableKey(
        reviewKeyRef,
        'cln-rev',
        `${activeId}:${detail.packet.current_packet_version}:${reviewOutcome}:${trimmed}`
      );
      const res = await submitClinicianReviewApi(activeId, {
        outcome: reviewOutcome,
        reviewNote: trimmed,
        packetVersionNumber: detail.packet.current_packet_version,
        expectedReferralVersion: detail.packet.version_number,
        idempotencyKey: idemKey,
      });
      reviewKeyRef.current = null;
      setReviewNote('');
      setFeedback(res.notice);
      reloadDetail(activeId, true);
      onUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to record review.');
    } finally {
      setSubmitting(false);
    }
  }

  const verifiedItems = detail?.deterministicSummary.verifiedItems ?? [];
  const outstandingItems = detail
    ? [...detail.deterministicSummary.alerts, ...detail.deterministicSummary.missingItems]
    : [];
  const hasOutstanding = outstandingItems.length > 0;
  const latestVersionNumber =
    detail?.versions.reduce((max, v) => (v.version_number > max ? v.version_number : max), 0) ??
    0;

  return (
    <div className="grid min-w-0 gap-4 lg:grid-cols-12">
      {/* Left Queue — reusable AnimatedClinicalCard */}
      <section className="lg-clin-panel min-w-0 p-4 lg:col-span-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#17445b]/80 pb-3">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[#27e8f2]/30 bg-[#092337] text-[#27e8f2]">
              <FileText className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <h2 className="font-display text-sm font-bold text-[#eaf7fc]">{queueTitle}</h2>
            <span className="inline-flex items-center rounded-full border border-[#27e8f2]/35 bg-[#092337] px-2 py-0.5 font-mono text-[10px] font-bold text-[#7ef2d4]">
              {filtered.length}
            </span>
          </div>
          {hasMorePackets ? (
            <button
              type="button"
              onClick={toggleQueueExpanded}
              aria-expanded={isQueueExpanded}
              className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[#27e8f2]/35 bg-[#092337] px-2.5 py-1 font-mono text-[10px] font-bold text-[#7ef2d4] transition-colors hover:border-[#27e8f2]/70 hover:bg-[#0d334c]"
            >
              <span>{isQueueExpanded ? 'View Less' : 'View More'}</span>
              {isQueueExpanded ? (
                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>
          ) : null}
        </div>

        {filtered.length === 0 ? (
          <div className="mt-4 rounded-xl border border-[#17445b]/60 bg-[#061a2b]/60 px-4 py-8 text-center">
            <FileText className="mx-auto mb-2 h-5 w-5 text-[#6f92a6]" aria-hidden="true" />
            <p className="text-xs text-[#a9c2d0]">No referral packets.</p>
          </div>
        ) : (
          <>
            <ul className="mt-3 space-y-2.5">
              {visiblePackets.map((p) => {
                const selected = p.id === activeId;
                const variant = getReferralClinicalVariant(p.status);
                const hospitalName =
                  stripDemoTag(p.receiving_hospital_name) ?? 'Destination pending';
                const reviewLabel = p.latest_review_outcome
                  ? formatReadableCode(p.latest_review_outcome)
                  : 'No review';
                const tags: string[] = [`v${p.current_packet_version}`];
                if (p.open_clarifications > 0) {
                  tags.push(`${p.open_clarifications} open`);
                }

                return (
                  <li key={p.id}>
                    <AnimatedClinicalCard
                      identifier={p.mission_code}
                      title={hospitalName}
                      subtitle={`Review: ${reviewLabel}`}
                      status={{
                        label: formatReadableCode(p.status),
                        tone: variant,
                      }}
                      tags={tags}
                      variant={variant}
                      selected={selected}
                      onClick={() => onSelectReferralId(p.id)}
                      className="p-3 sm:p-3.5"
                    />
                  </li>
                );
              })}
            </ul>
            <div className="mt-3 border-t border-[#17445b]/50 pt-2.5 text-center font-mono text-[10px] text-[#96b3c4]">
              Showing <span className="font-semibold text-[#eaf7fc]">{visiblePackets.length}</span> of{' '}
              <span className="font-semibold text-[#eaf7fc]">{filtered.length}</span>
            </div>
          </>
        )}
      </section>

      {/* Right Expanded Workspace — stable, smooth, zero flicker */}
      <section className="lg-clin-panel min-w-0 space-y-4 p-4 sm:p-5 lg:col-span-8">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#17445b]/80 pb-3">
          <div className="min-w-0">
            <h2 className="font-display text-base font-bold text-[#eaf7fc]">
              Packet Workspace
            </h2>
            <p className="mt-0.5 text-[11px] text-[#96b3c4]">
              Packet review does not auto-accept or decline the referral.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {refreshing ? (
              <span className="font-mono text-[10px] text-[#7ef2d4]" role="status">
                Updating…
              </span>
            ) : null}
            <StatusChip
              label={canReview ? 'Review Authorized' : 'Read Only'}
              variant={canReview ? 'green' : 'amber'}
            />
          </div>
        </div>

        {feedback ? (
          <div
            role="status"
            className="flex items-start gap-2 rounded-xl border border-[#00c99a]/45 bg-[#00c99a]/12 p-3 text-xs text-[#99f6e4]"
          >
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{feedback}</span>
          </div>
        ) : null}
        {error ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-[#ff4d61]/45 bg-[#ff4d61]/12 p-3 text-xs text-[#fecdd3]"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        ) : null}

        {loading && !detail ? (
          <div className="space-y-3 py-2" role="status" aria-label="Loading packet details">
            <div className="grid gap-3 sm:grid-cols-3">
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className="h-24 animate-pulse rounded-2xl border border-[#17445b]/50 bg-[#092337]/40"
                />
              ))}
            </div>
            <div className="h-24 animate-pulse rounded-xl border border-[#17445b]/50 bg-[#092337]/40" />
            <div className="h-28 animate-pulse rounded-xl border border-[#17445b]/50 bg-[#092337]/40" />
          </div>
        ) : !detail ? (
          <div className="rounded-xl border border-[#17445b]/60 bg-[#061a2b]/60 px-4 py-12 text-center">
            <FileText className="mx-auto mb-2.5 h-6 w-6 text-[#6f92a6]" aria-hidden="true" />
            <p className="text-xs text-[#a9c2d0]">Select a packet from the queue.</p>
          </div>
        ) : (
          <motion.div
            key={detail.packet.id}
            initial={prefersReducedMotion ? false : { opacity: 0.92 }}
            animate={{ opacity: 1 }}
            transition={{ duration: prefersReducedMotion ? 0 : 0.16, ease: 'easeOut' }}
            className={`space-y-4 transition-opacity duration-150 ${
              refreshing ? 'opacity-85' : 'opacity-100'
            }`}
          >
            {/* A, B, C, D — Packet Overview, Mission Status, Capacity, Referral Token */}
            <div className="grid gap-3 sm:grid-cols-3">
              <AnimatedClinicalCard
                disableTilt
                variant="blue"
                icon={<Building2 className="h-4 w-4" />}
                category="Mission Status"
                identifier={`${detail.packet.mission_code} · v${detail.packet.current_packet_version}`}
                title={
                  stripDemoTag(detail.packet.receiving_hospital_name) ?? 'Destination pending'
                }
                status={{
                  label: formatMissionStateLabel(detail.packet.mission_state),
                  tone: 'blue',
                }}
                className="p-3.5 sm:p-4"
              />

              <AnimatedClinicalCard
                disableTilt
                variant={getReferralClinicalVariant(
                  detail.packet.capacity_confirmation_state ?? 'UNCONFIRMED'
                )}
                icon={<Activity className="h-4 w-4" />}
                category="Capacity"
                title={formatReadableCode(detail.packet.required_capability_code)}
                status={{
                  label: formatReadableCode(
                    detail.packet.capacity_confirmation_state ?? 'UNCONFIRMED'
                  ),
                  tone: getReferralClinicalVariant(
                    detail.packet.capacity_confirmation_state ?? 'UNCONFIRMED'
                  ),
                }}
                className="p-3.5 sm:p-4"
              />

              <AnimatedClinicalCard
                disableTilt
                variant={getReferralClinicalVariant(detail.tokens[0]?.token_state)}
                icon={<KeyRound className="h-4 w-4" />}
                category="Referral Token"
                title={detail.tokens[0]?.public_reference ?? 'Not issued'}
                status={
                  detail.tokens[0]?.token_state
                    ? {
                        label: formatReadableCode(detail.tokens[0].token_state),
                        tone: getReferralClinicalVariant(detail.tokens[0].token_state),
                      }
                    : undefined
                }
                className="p-3.5 sm:p-4"
              />
            </div>

            {/* E. Version History */}
            <section className="rounded-xl border border-[#17445b]/80 bg-[#051827]/75 p-4">
              <div className="flex flex-wrap items-center gap-2 border-b border-[#17445b]/60 pb-2">
                <History className="h-4 w-4 text-[#27e8f2]" aria-hidden="true" />
                <h3 className="font-display text-sm font-bold text-[#eaf7fc]">
                  Version History
                </h3>
                <span className="rounded-full border border-[#27e8f2]/30 bg-[#092337] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#7ef2d4]">
                  {detail.versions.length}
                </span>
              </div>

              <ol className="mt-3 space-y-2">
                {detail.versions.map((v) => {
                  const isLatest = v.version_number === latestVersionNumber;
                  const summaryText =
                    typeof v.summary_payload?.['observations'] === 'string'
                      ? v.summary_payload['observations']
                      : typeof v.summary_payload?.['summary'] === 'string'
                        ? v.summary_payload['summary']
                        : v.change_reason;

                  return (
                    <li
                      key={v.id}
                      className={`rounded-lg border p-3 text-xs ${
                        isLatest
                          ? 'border-[#27e8f2]/40 bg-[#082237]/90'
                          : 'border-[#17445b]/65 bg-[#061c2c]/70'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-bold text-[#27e8f2]">
                            v{v.version_number}
                          </span>
                          {isLatest ? <StatusChip label="Latest" variant="blue" /> : null}
                          <span className="text-[11px] font-medium text-[#c6dce8]">
                            {formatReadableCode(v.information_provenance)}
                          </span>
                        </div>
                        <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[#96b3c4]">
                          <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                          {formatIstDateTime(v.created_at)}
                        </span>
                      </div>

                      <p className="mt-1.5 text-xs leading-relaxed text-[#e1f1f9]">
                        {summaryText}
                      </p>

                      {v.summary_payload?.['entrySource'] === 'AMBULANCE_CREW' ? (
                        <div className="mt-2 flex flex-wrap gap-1.5 font-mono text-[10px]">
                          <ClinicalPacketBadge stage="UPDATED_BY_CREW" />
                          {v.summary_payload?.['manualVitals'] &&
                          typeof v.summary_payload['manualVitals'] === 'object' ? (
                            <StatusChip label="Manual Vitals" variant="amber" />
                          ) : null}
                          {typeof v.summary_payload?.['allergiesReported'] === 'string' ? (
                            <StatusChip
                              label={`Allergies: ${v.summary_payload['allergiesReported']}`}
                              variant="neutral"
                            />
                          ) : null}
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ol>
            </section>

            {/* F. Packet Check (Deterministic, Non-AI) */}
            <section className="rounded-xl border border-[#7c5cfc]/45 bg-[#131836]/80 p-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#7c5cfc]/25 pb-2">
                <div className="flex flex-wrap items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-[#c4b5fd]" aria-hidden="true" />
                  <h3 className="font-display text-sm font-bold text-[#ede9fe]">Packet Check</h3>
                  <StatusChip
                    label={hasOutstanding ? 'Review Required' : 'Complete'}
                    variant={hasOutstanding ? 'amber' : 'green'}
                  />
                </div>
                <span
                  title={detail.deterministicSummary.disclaimer}
                  className="font-mono text-[10px] font-medium text-[#c4b5fd]"
                >
                  Non-AI Check
                </span>
              </div>

              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <div className="rounded-lg border border-[#00c99a]/25 bg-[#052322]/55 p-3">
                  <p className="flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[#7ef2d4]">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Completed ({verifiedItems.length})</span>
                  </p>
                  {verifiedItems.length === 0 ? (
                    <p className="mt-1.5 text-[11px] text-[#96b3c4]">None recorded.</p>
                  ) : (
                    <ul className="mt-2 space-y-1 text-[11px] leading-snug text-[#d6f5ee]">
                      {verifiedItems.map((item) => (
                        <li key={item} className="flex items-start gap-1.5">
                          <span
                            className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[#00c99a]"
                            aria-hidden="true"
                          />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="rounded-lg border border-[#ffb547]/30 bg-[#2a1f10]/55 p-3">
                  <p className="flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[#ffd38f]">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Needs Attention ({outstandingItems.length})</span>
                  </p>
                  {outstandingItems.length === 0 ? (
                    <p className="mt-1.5 text-[11px] text-[#96b3c4]">None pending.</p>
                  ) : (
                    <ul className="mt-2 space-y-1 text-[11px] leading-snug text-[#fde8b3]">
                      {outstandingItems.map((item) => (
                        <li key={item} className="flex items-start gap-1.5">
                          <span
                            className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[#ffb547]"
                            aria-hidden="true"
                          />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              <p className="mt-2.5 text-[10px] text-[#b9a8e8]">
                No automated diagnosis or referral approval.
              </p>
            </section>

            {/* Actions: Packet Review, Team Note, Clarification */}
            <div className="grid gap-3 xl:grid-cols-2">
              <form
                onSubmit={(e) => void handleSubmitReview(e)}
                className="flex flex-col justify-between rounded-xl border border-[#17445b]/80 bg-[#051827]/80 p-4"
              >
                <div className="space-y-3">
                  <div className="flex items-center gap-2 border-b border-[#17445b]/60 pb-2">
                    <ClipboardCheck className="h-4 w-4 text-[#27e8f2]" aria-hidden="true" />
                    <h3 className="font-display text-sm font-bold text-[#eaf7fc]">
                      Packet Review
                    </h3>
                  </div>

                  <label className="block text-[11px] font-medium text-[#9db9c9]">
                    Outcome
                    <select
                      value={reviewOutcome}
                      onChange={(e) =>
                        setReviewOutcome(
                          e.target.value as 'APPROVED' | 'NEEDS_REVISION' | 'AWAITING_REVIEW'
                        )
                      }
                      disabled={!canReview || submitting}
                      className="mt-1 w-full rounded-lg border border-[#17445b] bg-[#092337] px-2.5 py-2 text-xs text-[#eaf7fc] outline-none focus:border-[#27e8f2]/70"
                    >
                      <option value="APPROVED">Approved</option>
                      <option value="NEEDS_REVISION">Needs Revision</option>
                      <option value="AWAITING_REVIEW">Awaiting Review</option>
                    </select>
                  </label>

                  <label className="block text-[11px] font-medium text-[#9db9c9]">
                    Review Note
                    <textarea
                      value={reviewNote}
                      onChange={(e) => setReviewNote(e.target.value)}
                      rows={3}
                      required
                      minLength={3}
                      disabled={!canReview || submitting}
                      placeholder="Enter review note…"
                      className="mt-1 w-full rounded-lg border border-[#17445b] bg-[#092337] px-2.5 py-2 text-xs text-[#eaf7fc] placeholder-[#7f9fb1] outline-none focus:border-[#27e8f2]/70"
                    />
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={!canReview || submitting || reviewNote.trim().length < 3}
                  className="mt-3 inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-[#077d73] px-3 py-2 text-xs font-bold text-white transition-[filter,opacity] duration-150 hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Submit Review</span>
                </button>
              </form>

              <div className="space-y-3">
                <form
                  onSubmit={(e) => void handleAddNote(e)}
                  className="rounded-xl border border-[#17445b]/80 bg-[#051827]/80 p-4"
                >
                  <div className="flex items-center gap-2 border-b border-[#17445b]/60 pb-2">
                    <Send className="h-3.5 w-3.5 text-[#7ef2d4]" aria-hidden="true" />
                    <h3 className="font-display text-sm font-bold text-[#eaf7fc]">Team Note</h3>
                  </div>
                  <textarea
                    value={noteBody}
                    onChange={(e) => setNoteBody(e.target.value)}
                    rows={2}
                    required
                    minLength={3}
                    disabled={submitting}
                    aria-label="Team note"
                    placeholder="Add team note…"
                    className="mt-2.5 w-full rounded-lg border border-[#17445b] bg-[#092337] px-2.5 py-2 font-sans text-xs text-[#eaf7fc] placeholder-[#7f9fb1] outline-none focus:border-[#27e8f2]/70"
                  />
                  <button
                    type="submit"
                    disabled={submitting || noteBody.trim().length < 3}
                    className="mt-2 inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-[#077d73] px-3 py-2 text-xs font-bold text-white transition-[filter,opacity] duration-150 hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Send className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Save Note</span>
                  </button>
                </form>

                <form
                  onSubmit={(e) => void handleClarification(e)}
                  className="rounded-xl border border-[#17445b]/80 bg-[#051827]/80 p-4"
                >
                  <div className="flex items-center gap-2 border-b border-[#17445b]/60 pb-2">
                    <MessageSquarePlus className="h-4 w-4 text-[#ffd38f]" aria-hidden="true" />
                    <h3 className="font-display text-sm font-bold text-[#eaf7fc]">
                      Clarification
                    </h3>
                  </div>
                  <input
                    type="text"
                    value={clarQuestion}
                    onChange={(e) => setClarQuestion(e.target.value)}
                    minLength={5}
                    required
                    disabled={submitting}
                    aria-label="Clarification request"
                    placeholder="Ask for missing detail…"
                    className="mt-2.5 w-full rounded-lg border border-[#17445b] bg-[#092337] px-2.5 py-2 text-xs text-[#eaf7fc] placeholder-[#7f9fb1] outline-none focus:border-[#ffb547]/70"
                  />
                  <button
                    type="submit"
                    disabled={submitting || clarQuestion.trim().length < 5}
                    className="mt-2 w-full cursor-pointer rounded-lg border border-[#ffb547]/50 bg-[#ffb547]/15 px-3 py-2 text-xs font-bold text-[#ffd38f] transition-colors hover:bg-[#ffb547]/25 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Request Clarification
                  </button>
                </form>
              </div>
            </div>

            {/* History: Reviews & Notes */}
            <div className="grid gap-3 md:grid-cols-2">
              <section className="rounded-xl border border-[#17445b]/80 bg-[#051827]/75 p-4">
                <div className="flex items-center justify-between gap-2 border-b border-[#17445b]/60 pb-2">
                  <h3 className="font-display text-sm font-bold text-[#eaf7fc]">Reviews</h3>
                  <span className="rounded-full border border-[#27e8f2]/30 bg-[#092337] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#7ef2d4]">
                    {detail.reviews.length}
                  </span>
                </div>
                {detail.reviews.length === 0 ? (
                  <p className="mt-3 text-xs text-[#96b3c4]">No Reviews</p>
                ) : (
                  <ul className="mt-3 space-y-2">
                    {detail.reviews.map((r) => (
                      <li
                        key={r.id}
                        className="rounded-lg border border-[#17445b]/65 bg-[#082034]/90 p-3 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <StatusChip
                            label={formatReadableCode(r.review_outcome)}
                            variant={getReferralClinicalVariant(r.review_outcome)}
                          />
                          <span className="font-mono text-[10px] font-semibold text-[#96b3c4]">
                            v{r.version_number}
                          </span>
                        </div>
                        <p className="mt-1.5 leading-relaxed text-[#d9ebf5]">
                          {r.review_note ?? '—'}
                        </p>
                        <p className="mt-1 text-[11px] text-[#8eb0c3]">
                          {stripDemoTag(r.reviewer_name) ?? r.reviewer_name}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="rounded-xl border border-[#17445b]/80 bg-[#051827]/75 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#17445b]/60 pb-2">
                  <h3 className="font-display text-sm font-bold text-[#eaf7fc]">Notes</h3>
                  <div className="flex items-center gap-1.5 font-mono text-[10px]">
                    <span className="rounded-full border border-[#ffb547]/35 bg-[#2a2112]/70 px-2 py-0.5 text-[#ffd38f]">
                      {detail.clarifications.length} Clarif.
                    </span>
                    <span className="rounded-full border border-[#27e8f2]/30 bg-[#092337] px-2 py-0.5 text-[#7ef2d4]">
                      {detail.notes.length} Notes
                    </span>
                  </div>
                </div>

                {detail.clarifications.length === 0 && detail.notes.length === 0 ? (
                  <p className="mt-3 text-xs text-[#96b3c4]">No Notes</p>
                ) : (
                  <ul className="mt-3 space-y-2">
                    {detail.clarifications.map((c) => (
                      <li
                        key={c.id}
                        className="rounded-lg border border-[#ffb547]/35 bg-[#2a2114]/55 p-3 text-xs"
                      >
                        <StatusChip
                          label={formatReadableCode(c.status)}
                          variant={getReferralClinicalVariant(c.status)}
                        />
                        <p className="mt-1.5 leading-relaxed text-[#fef3c7]">{c.question}</p>
                        {c.response_text ? (
                          <p className="mt-1.5 rounded-md border border-[#00c99a]/30 bg-[#052322]/60 px-2.5 py-1.5 text-[11px] text-[#7ef2d4]">
                            {c.response_text}
                          </p>
                        ) : null}
                      </li>
                    ))}
                    {detail.notes.map((n) => (
                      <li
                        key={n.id}
                        className="rounded-lg border border-[#17445b]/65 bg-[#082034]/90 p-3 text-xs"
                      >
                        <p className="leading-relaxed text-[#d9ebf5] [overflow-wrap:anywhere]">
                          {n.body}
                        </p>
                        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#8eb0c3]">
                          <span>{stripDemoTag(n.author_name) ?? n.author_name}</span>
                          <span className="font-mono text-[10px]">
                            {formatReadableCode(n.visibility_scope)}
                          </span>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          </motion.div>
        )}
      </section>
    </div>
  );
}
