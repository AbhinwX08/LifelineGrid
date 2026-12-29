import { useEffect, useState } from 'react';
import { formatIstDateTime } from '../../utils/datetime';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  FileText,
  MessageSquarePlus,
  Send,
  ShieldAlert,
} from 'lucide-react';
import {
  addClinicianNoteApi,
  fetchClinicianPacketDetailApi,
  requestClinicianClarificationApi,
  submitClinicianReviewApi,
  type ClinicianPacketDetailPayload,
  type ClinicianPacketSummary,
} from '../../services/clinician.service';
import { ClinicalPacketBadge } from '../shared/ClinicalPacketBadge';

const QUEUE_PREVIEW_LIMIT = 5;

interface ClinicianReviewPanelProps {
  packets: ClinicianPacketSummary[];
  selectedReferralId: string | null;
  onSelectReferralId: (id: string) => void;
  canReview: boolean;
  onUpdated: () => void;
  filterMode?: 'all' | 'pending' | 'handovers' | 'emergency';
  queueExpanded?: boolean;
  onToggleQueueExpanded?: () => void;
}

function statusPill(status: string): string {
  switch (status) {
    case 'APPROVED':
    case 'HANDOVER_ACKNOWLEDGED':
    case 'ACCEPTED':
      return 'border-[#00c99a]/45 bg-[#00c99a]/15 text-[#7ef2d4]';
    case 'NEEDS_CLARIFICATION':
    case 'NEEDS_REVISION':
    case 'PENDING':
    case 'AWAITING_REVIEW':
    case 'OPEN':
      return 'border-[#ffb547]/45 bg-[#ffb547]/15 text-[#ffd38f]';
    case 'DECLINED':
      return 'border-[#ff4d61]/45 bg-[#ff4d61]/15 text-[#ff9aa6]';
    default:
      return 'border-[#41657a] bg-[#0d2b40] text-[#a9c2d0]';
  }
}

export function ClinicianReviewPanel({
  packets,
  selectedReferralId,
  onSelectReferralId,
  canReview,
  onUpdated,
  filterMode = 'all',
  queueExpanded,
  onToggleQueueExpanded,
}: ClinicianReviewPanelProps) {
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

  const [detail, setDetail] = useState<ClinicianPacketDetailPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [noteBody, setNoteBody] = useState('');
  const [clarQuestion, setClarQuestion] = useState('');
  const [reviewOutcome, setReviewOutcome] = useState<'APPROVED' | 'NEEDS_REVISION' | 'AWAITING_REVIEW'>('APPROVED');
  const [reviewNote, setReviewNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const reloadDetail = (id: string) => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    fetchClinicianPacketDetailApi(id, controller.signal)
      .then((d) => setDetail(d))
      .catch((err) => {
        if (!controller.signal.aborted) {
          setError(err instanceof Error ? err.message : 'Unable to load referral packet.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  };

  useEffect(() => {
    if (!activeId) {
      setDetail(null);
      return;
    }
    return reloadDetail(activeId);
  }, [activeId]);

  async function handleAddNote(e: React.FormEvent) {
    e.preventDefault();
    if (!activeId || noteBody.trim().length < 3) return;
    setSubmitting(true);
    setFeedback(null);
    setError(null);
    try {
      await addClinicianNoteApi(activeId, noteBody.trim());
      setNoteBody('');
      setFeedback('Care-team note appended to mission record.');
      reloadDetail(activeId);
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
      setFeedback('Clarification request recorded.');
      reloadDetail(activeId);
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
      const res = await submitClinicianReviewApi(activeId, {
        outcome: reviewOutcome,
        reviewNote: reviewNote.trim(),
        packetVersionNumber: detail.packet.current_packet_version,
        expectedReferralVersion: detail.packet.version_number,
      });
      setReviewNote('');
      setFeedback(res.notice);
      reloadDetail(activeId);
      onUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to record review.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="grid min-w-0 gap-4 lg:grid-cols-12">
      {/* Left Queue */}
      <section className="lg-clin-panel min-w-0 p-4 lg:col-span-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#17445b]/80 pb-3">
          <div className="flex items-center gap-2">
            <FileText className="h-4 w-4 text-[#27e8f2]" aria-hidden="true" />
            <h2 className="font-display text-sm font-bold text-[#eaf7fc]">
              Referral Packet Queue ({filtered.length})
            </h2>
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
          <p className="mt-4 text-xs text-[#96b3c4]">
            No referral packets match this clinical view.
          </p>
        ) : (
          <>
            <ul className="mt-3 space-y-2">
              {visiblePackets.map((p) => {
                const selected = p.id === activeId;
                return (
                  <li key={p.id}>
                    <button
                      type="button"
                      onClick={() => onSelectReferralId(p.id)}
                      className={`w-full cursor-pointer rounded-xl border p-3 text-left transition-all ${
                        selected
                          ? 'border-[#27e8f2]/70 bg-[#0d2b40]/95 shadow-[0_0_16px_-8px_rgba(0,213,232,0.65)]'
                          : 'border-[#17445b]/80 bg-[#061c2c]/85 hover:border-[#27e8f2]/40'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <span className="font-mono text-xs font-bold text-[#eaf7fc]">
                          {p.mission_code}
                        </span>
                        <span className={`rounded-full border px-2 py-0.5 font-mono text-[9px] font-bold ${statusPill(p.status)}`}>
                          {p.status}
                        </span>
                      </div>
                      <p className="mt-1 truncate text-xs text-[#c6dce8]">
                        {p.receiving_hospital_name
                          ? p.receiving_hospital_name.replace(/\s*\[DEMO\]/gi, '')
                          : 'Destination pending'}
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-2 font-mono text-[10px] text-[#96b3c4]">
                        <span>v{p.current_packet_version}</span>
                        <span>Review: {p.latest_review_outcome ?? 'NONE'}</span>
                        {p.open_clarifications > 0 ? (
                          <span className="text-[#ffd38f]">
                            {p.open_clarifications} open Q
                          </span>
                        ) : null}
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
            {hasMorePackets && !isQueueExpanded ? (
              <p className="mt-2.5 text-center font-mono text-[10px] text-[#96b3c4]">
                Showing {visiblePackets.length} of {filtered.length} packets
              </p>
            ) : null}
          </>
        )}
      </section>

      {/* Right Interactive Review Detail */}
      <section className="lg-clin-panel min-w-0 space-y-4 p-4 lg:col-span-8">
        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#17445b]/80 pb-3">
          <div>
            <h2 className="font-display text-base font-bold text-[#eaf7fc]">
              Clinician Packet Review &amp; Authoring Workspace
            </h2>
            <p className="mt-0.5 text-[11px] text-[#96b3c4]">
              Recording a clinician packet review does not auto-accept or decline the receiving hospital referral.
            </p>
          </div>
          <span
            className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold ${
              canReview ? statusPill('APPROVED') : statusPill('PENDING')
            }`}
          >
            {canReview ? 'REVIEW AUTHORIZED' : 'READ ONLY'}
          </span>
        </div>

        {feedback ? (
          <div className="flex items-start gap-2 rounded-xl border border-[#00c99a]/45 bg-[#00c99a]/15 p-3 text-xs text-[#99f6e4]">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{feedback}</span>
          </div>
        ) : null}
        {error ? (
          <div className="flex items-start gap-2 rounded-xl border border-[#ff4d61]/45 bg-[#ff4d61]/15 p-3 text-xs text-[#fecdd3]">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        ) : null}

        {loading ? (
          <p className="py-8 text-center text-xs text-[#96b3c4]">Loading packet details…</p>
        ) : !detail ? (
          <p className="py-8 text-center text-xs text-[#96b3c4]">
            Select a referral packet from the queue to inspect versions, notes, clarifications, and reviews.
          </p>
        ) : (
          <div className="space-y-4">
            {/* Key packet metadata */}
            <div className="grid gap-2.5 sm:grid-cols-3">
              <div className="rounded-xl border border-[#17445b] bg-[#061c2c] p-3">
                <p className="font-mono text-[10px] uppercase text-[#96b3c4]">Packet / Mission</p>
                <p className="mt-1 font-mono text-xs font-bold text-[#eaf7fc]">
                  {detail.packet.mission_code} · v{detail.packet.current_packet_version}
                </p>
                <p className="mt-0.5 text-[10px] text-[#a9c2d0]">
                  State: {detail.packet.mission_state}
                </p>
              </div>
              <div className="rounded-xl border border-[#17445b] bg-[#061c2c] p-3">
                <p className="font-mono text-[10px] uppercase text-[#96b3c4]">Capability / Capacity</p>
                <p className="mt-1 text-xs font-bold text-[#27e8f2]">
                  {detail.packet.required_capability_code}
                </p>
                <p className="mt-0.5 text-[10px] text-[#a9c2d0]">
                  {detail.packet.capacity_confirmation_state ?? 'UNCONFIRMED'}
                </p>
              </div>
              <div className="rounded-xl border border-[#17445b] bg-[#061c2c] p-3">
                <p className="font-mono text-[10px] uppercase text-[#96b3c4]">Referral Token</p>
                <p className="mt-1 truncate font-mono text-xs font-bold text-[#eaf7fc]">
                  {detail.tokens[0]?.public_reference ?? 'Not issued'}
                </p>
                <p className="mt-0.5 text-[10px] text-[#a9c2d0]">
                  {detail.tokens[0]?.token_state ?? '—'}
                </p>
              </div>
            </div>

            {/* Version history */}
            <div className="rounded-xl border border-[#17445b] bg-[#061c2c]/90 p-3">
              <h3 className="font-display text-xs font-bold text-[#eaf7fc]">
                Packet Version History ({detail.versions.length})
              </h3>
              <ul className="mt-2 space-y-2">
                {detail.versions.map((v) => (
                  <li key={v.id} className="rounded-lg border border-[#17445b]/70 bg-[#082034] p-2.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono font-bold text-[#27e8f2]">
                        Version v{v.version_number} · {v.information_provenance}
                      </span>
                      <span className="font-mono text-[11px] text-[#96b3c4]">
                        {formatIstDateTime(v.created_at)}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-[#d6eaf5]">
                      {typeof v.summary_payload?.['observations'] === 'string'
                        ? v.summary_payload['observations']
                        : typeof v.summary_payload?.['summary'] === 'string'
                          ? v.summary_payload['summary']
                          : v.change_reason}
                    </p>
                    {v.summary_payload?.['entrySource'] === 'AMBULANCE_CREW' ? (
                      <div className="mt-1.5 flex flex-wrap gap-1.5 font-mono text-[9px]">
                        <ClinicalPacketBadge stage="UPDATED_BY_CREW" />
                        {v.summary_payload?.['manualVitals'] && typeof v.summary_payload['manualVitals'] === 'object' ? (
                          <span className="rounded-full border border-[#ffb547]/45 bg-[#ffb547]/15 px-2 py-0.5 text-[#ffd38f]">
                            MANUAL VITALS · UNVERIFIED
                          </span>
                        ) : null}
                        {typeof v.summary_payload?.['allergiesReported'] === 'string' ? (
                          <span className="rounded-full border border-[#41657a] bg-[#0d2b40] px-2 py-0.5 text-[#c6dce8]">
                            Allergies: {v.summary_payload['allergiesReported']}
                          </span>
                        ) : null}
                      </div>
                    ) : null}
                    <p className="mt-1 text-[10px] text-[#96b3c4]">
                      Change reason: {v.change_reason}
                    </p>
                  </li>
                ))}
              </ul>
            </div>

            {/* Deterministic non-AI completeness check */}
            <div className="rounded-xl border border-[#7c5cfc]/45 bg-[#161a38]/80 p-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-display font-bold text-[#ede9fe]">
                  Deterministic Completeness Check
                </p>
                <span className="font-mono text-[9px] text-[#d8b4fe]">
                  AI PROVIDER NOT CONFIGURED
                </span>
              </div>
              <p className="mt-1 text-[10px] text-[#c4b5fd]">
                {detail.deterministicSummary.disclaimer}
              </p>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                <div>
                  <p className="font-mono text-[10px] font-bold text-[#7ef2d4]">Verified</p>
                  <ul className="mt-1 space-y-1 text-[11px] text-[#c6f6ee]">
                    {detail.deterministicSummary.verifiedItems.map((t) => (
                      <li key={t}>• {t}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <p className="font-mono text-[10px] font-bold text-[#ffd38f]">Missing / Alerts</p>
                  <ul className="mt-1 space-y-1 text-[11px] text-[#fde68a]">
                    {[...detail.deterministicSummary.alerts, ...detail.deterministicSummary.missingItems].map((t) => (
                      <li key={t}>• {t}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>

            {/* Forms: Review / Clarification / Note */}
            <div className="grid gap-3 xl:grid-cols-2">
              {/* Submit Review */}
              <form
                onSubmit={(e) => void handleSubmitReview(e)}
                className="rounded-xl border border-[#17445b] bg-[#061c2c] p-3"
              >
                <div className="flex items-center gap-1.5">
                  <ClipboardCheck className="h-4 w-4 text-[#27e8f2]" aria-hidden="true" />
                  <h3 className="font-display text-xs font-bold text-[#eaf7fc]">
                    Record Packet Review
                  </h3>
                </div>
                <label className="mt-2 block text-[10px] text-[#96b3c4]">
                  Outcome
                  <select
                    value={reviewOutcome}
                    onChange={(e) =>
                      setReviewOutcome(
                        e.target.value as 'APPROVED' | 'NEEDS_REVISION' | 'AWAITING_REVIEW'
                      )
                    }
                    disabled={!canReview || submitting}
                    className="mt-1 w-full rounded-lg border border-[#17445b] bg-[#092337] px-2.5 py-1.5 text-xs text-[#eaf7fc] outline-none"
                  >
                    <option value="APPROVED">APPROVED (Packet Verified)</option>
                    <option value="NEEDS_REVISION">NEEDS_REVISION</option>
                    <option value="AWAITING_REVIEW">AWAITING_REVIEW</option>
                  </select>
                </label>
                <label className="mt-2 block text-[10px] text-[#96b3c4]">
                  Review Note
                  <textarea
                    value={reviewNote}
                    onChange={(e) => setReviewNote(e.target.value)}
                    rows={2}
                    required
                    minLength={3}
                    disabled={!canReview || submitting}
                    placeholder="Document what you checked and any missing details…"
                    className="mt-1 w-full rounded-lg border border-[#17445b] bg-[#092337] px-2.5 py-1.5 text-xs text-[#eaf7fc] placeholder-[#7f9fb1] outline-none"
                  />
                </label>
                <button
                  type="submit"
                  disabled={!canReview || submitting || reviewNote.trim().length < 3}
                  className="mt-2 inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-[#077d73] px-3 py-2 text-xs font-bold text-white hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Submit Packet Review</span>
                </button>
              </form>

              {/* Add Note & Clarification */}
              <div className="space-y-3">
                <form
                  onSubmit={(e) => void handleAddNote(e)}
                  className="rounded-xl border border-[#17445b] bg-[#061c2c] p-3"
                >
                  <label className="block font-display text-xs font-bold text-[#eaf7fc]">
                    Append Care-Team Note
                    <textarea
                      value={noteBody}
                      onChange={(e) => setNoteBody(e.target.value)}
                      rows={2}
                      required
                      minLength={3}
                      disabled={submitting}
                      placeholder="Add clinical coordination note (visible to care team)…"
                      className="mt-1.5 w-full rounded-lg border border-[#17445b] bg-[#092337] px-2.5 py-1.5 font-sans text-xs font-normal text-[#eaf7fc] placeholder-[#7f9fb1] outline-none"
                    />
                  </label>
                  <button
                    type="submit"
                    disabled={submitting || noteBody.trim().length < 3}
                    className="mt-2 inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-[#077d73] px-3 py-1.5 text-xs font-bold text-white hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Send className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Save Care-Team Note</span>
                  </button>
                </form>

                <form
                  onSubmit={(e) => void handleClarification(e)}
                  className="rounded-xl border border-[#17445b] bg-[#061c2c] p-3"
                >
                  <label className="flex items-center gap-1.5 font-display text-xs font-bold text-[#eaf7fc]">
                    <MessageSquarePlus className="h-3.5 w-3.5 text-[#ffd38f]" aria-hidden="true" />
                    Request Clarification
                  </label>
                  <input
                    type="text"
                    value={clarQuestion}
                    onChange={(e) => setClarQuestion(e.target.value)}
                    minLength={5}
                    required
                    disabled={submitting}
                    placeholder="Ask for missing handover or readiness detail…"
                    className="mt-1.5 w-full rounded-lg border border-[#17445b] bg-[#092337] px-2.5 py-1.5 text-xs text-[#eaf7fc] placeholder-[#7f9fb1] outline-none"
                  />
                  <button
                    type="submit"
                    disabled={submitting || clarQuestion.trim().length < 5}
                    className="mt-2 w-full cursor-pointer rounded-lg border border-[#ffb547]/50 bg-[#ffb547]/15 px-3 py-1.5 text-xs font-bold text-[#ffd38f] hover:bg-[#ffb547]/25 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Send Clarification Request
                  </button>
                </form>
              </div>
            </div>

            {/* Review History & Clarifications & Notes */}
            <div className="grid gap-3 md:grid-cols-2">
              <div className="rounded-xl border border-[#17445b] bg-[#061c2c]/90 p-3">
                <h3 className="font-display text-xs font-bold text-[#eaf7fc]">
                  Review History ({detail.reviews.length})
                </h3>
                {detail.reviews.length === 0 ? (
                  <p className="mt-2 text-[11px] text-[#96b3c4]">No reviews recorded yet.</p>
                ) : (
                  <ul className="mt-2 space-y-2">
                    {detail.reviews.map((r) => (
                      <li key={r.id} className="rounded-lg border border-[#17445b]/60 bg-[#082034] p-2 text-[11px]">
                        <div className="flex items-center justify-between gap-2">
                          <span className={`rounded-full border px-2 py-0.5 font-mono text-[9px] font-bold ${statusPill(r.review_outcome)}`}>
                            {r.review_outcome}
                          </span>
                          <span className="font-mono text-[9px] text-[#96b3c4]">v{r.version_number}</span>
                        </div>
                        <p className="mt-1 text-[#d6eaf5]">{r.review_note ?? '—'}</p>
                        <p className="mt-0.5 text-[10px] text-[#96b3c4]">
                          {r.reviewer_name.replace(/\s*\[DEMO\]/gi, '')}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="rounded-xl border border-[#17445b] bg-[#061c2c]/90 p-3">
                <h3 className="font-display text-xs font-bold text-[#eaf7fc]">
                  Clarifications ({detail.clarifications.length}) &amp; Notes ({detail.notes.length})
                </h3>
                {detail.clarifications.length === 0 && detail.notes.length === 0 ? (
                  <p className="mt-2 text-[11px] text-[#96b3c4]">No clarifications or notes yet.</p>
                ) : (
                  <ul className="mt-2 space-y-2">
                    {detail.clarifications.map((c) => (
                      <li key={c.id} className="rounded-lg border border-[#ffb547]/35 bg-[#2a2114]/60 p-2 text-[11px]">
                        <span className={`rounded-full border px-1.5 py-0.5 font-mono text-[9px] font-bold ${statusPill(c.status)}`}>
                          CLARIFICATION · {c.status}
                        </span>
                        <p className="mt-1 text-[#fef3c7]">{c.question}</p>
                        {c.response_text ? (
                          <p className="mt-1 text-[#7ef2d4]">Response: {c.response_text}</p>
                        ) : null}
                      </li>
                    ))}
                    {detail.notes.map((n) => (
                      <li key={n.id} className="rounded-lg border border-[#17445b]/60 bg-[#082034] p-2 text-[11px]">
                        <p className="text-[#d6eaf5]">{n.body}</p>
                        <p className="mt-0.5 text-[10px] text-[#96b3c4]">
                          {n.author_name.replace(/\s*\[DEMO\]/gi, '')} · {n.visibility_scope}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
