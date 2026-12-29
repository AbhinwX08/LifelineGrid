import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  FileText,
  History,
  MapPin,
  ShieldCheck,
  UserRound,
  X,
} from 'lucide-react';
import type {
  ClinicianPacketSummary,
  ClinicianTimelineEvent,
} from '../../services/clinician.service';
import { formatIstDateTimeSeconds } from '../../utils/datetime';

interface ClinicianPatientDetailsDrawerProps {
  open: boolean;
  packet: ClinicianPacketSummary | null;
  timeline: ClinicianTimelineEvent[];
  onClose: () => void;
  onOpenPacketReview: () => void;
}

type HistoryCategoryKey = 'status' | 'referral' | 'clinical';

const HISTORY_CATEGORIES: ReadonlyArray<{ key: HistoryCategoryKey; label: string }> = [
  { key: 'status', label: 'Status & Dispatch' },
  { key: 'referral', label: 'Referrals & Handover' },
  { key: 'clinical', label: 'Clinical & Other' },
];

function classifyTimelineEvent(eventType: string): HistoryCategoryKey {
  const t = eventType.toLowerCase();
  if (
    t.includes('referral') ||
    t.includes('handover') ||
    t.includes('offer') ||
    t.includes('clarification')
  ) {
    return 'referral';
  }
  if (
    t.includes('state') ||
    t.includes('crew') ||
    t.includes('dispatch') ||
    t.includes('arrival') ||
    t.includes('mission') ||
    t.includes('assign')
  ) {
    return 'status';
  }
  return 'clinical';
}

function formatEventTitle(raw: string): string {
  const key = raw.trim().toLowerCase();
  const known: Record<string, string> = {
    state_transition: 'Status Updated',
    crew_assigned: 'Ambulance Assigned',
    referral_sent: 'Referral Sent',
    referral_accepted: 'Referral Accepted',
    referral_declined: 'Referral Declined',
    referral_cancelled: 'Referral Cancelled',
    handover_completed: 'Handover Confirmed',
    handover_initiated: 'Handover Started',
    packet_reviewed: 'Packet Reviewed',
    clarification_requested: 'Question Sent',
    clarification_answered: 'Question Answered',
  };
  if (known[key]) return known[key]!;
  return raw
    .trim()
    .split(/[_\s]+/)
    .filter(Boolean)
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1).toLowerCase())
    .join(' ');
}

function formatStatusLabel(raw: string | null | undefined): string {
  if (!raw) return 'Unknown';
  const known: Record<string, string> = {
    VERIFIED_CURRENT: 'Verified',
    APPROVED: 'Approved',
    HANDOVER_ACKNOWLEDGED: 'Handover Confirmed',
    ACCEPTED: 'Accepted',
    PENDING: 'Pending',
    SUBMITTED: 'Submitted',
    NEEDS_CLARIFICATION: 'Needs Review',
    NEEDS_REVISION: 'Needs Review',
    CAPACITY_UNCONFIRMED: 'Capacity Unconfirmed',
    DECLINED: 'Declined',
    CANCELLED: 'Cancelled',
    EXPIRED: 'Expired',
    SUPERSEDED: 'Replaced',
    AWAITING_REVIEW: 'Awaiting Review',
    CLINICIAN_ENTERED: 'Clinician Note',
  };
  return known[raw.toUpperCase()] ?? raw.replaceAll('_', ' ');
}

export function ClinicianPatientDetailsDrawer({
  open,
  packet,
  timeline,
  onClose,
  onOpenPacketReview,
}: ClinicianPatientDetailsDrawerProps) {
  const [expandedEventIds, setExpandedEventIds] = useState<Set<string>>(() => new Set());

  // Reset expanded items whenever patient/packet changes so nothing leaks across patients
  useEffect(() => {
    setExpandedEventIds(new Set());
  }, [packet?.id]);

  // Escape to close
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const patientTimeline = useMemo(() => {
    if (!packet) return [];
    return timeline
      .filter((ev) => ev.mission_code === packet.mission_code)
      .slice()
      .sort((a, b) => {
        const ta = new Date(a.event_occurred_at).getTime();
        const tb = new Date(b.event_occurred_at).getTime();
        if (!Number.isFinite(ta) && !Number.isFinite(tb)) return 0;
        if (!Number.isFinite(ta)) return 1;
        if (!Number.isFinite(tb)) return -1;
        return tb - ta;
      });
  }, [packet, timeline]);

  const groupedTimeline = useMemo(() => {
    const groups: Record<HistoryCategoryKey, ClinicianTimelineEvent[]> = {
      status: [],
      referral: [],
      clinical: [],
    };
    for (const ev of patientTimeline) {
      groups[classifyTimelineEvent(ev.event_type)].push(ev);
    }
    return groups;
  }, [patientTimeline]);

  if (!open || !packet) return null;

  const cleanPatientName = packet.patient_display_name
    ? packet.patient_display_name.replace(/\s*\[DEMO\]/gi, '')
    : 'Unlinked Patient';

  const summaryText =
    (typeof packet.latest_summary_payload?.['summary'] === 'string'
      ? packet.latest_summary_payload['summary']
      : null) ?? packet.clinical_priority_basis;

  const provenanceLabel = packet.latest_provenance ?? 'AWAITING_REVIEW';
  const destinationLabel = packet.receiving_hospital_name
    ? packet.receiving_hospital_name.replace(/\s*\[DEMO\]/gi, '')
    : packet.location_label ?? packet.zone_name ?? 'Not provided';

  const toggleEvent = (id: string) => {
    setExpandedEventIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#020c14]/75 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Patient Details"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex h-full w-full max-w-xl flex-col border-l border-[#1d546e] bg-[#051828] text-[#eaf7fc] shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#17445b] bg-[#061e30] px-5 py-4">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#27e8f2]/45 bg-[#0d2b40] text-[#7ef2d4]">
              <UserRound className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 className="truncate font-display text-base font-extrabold text-[#eaf7fc]">
                {cleanPatientName}
              </h2>
              <p className="font-mono text-[11px] text-[#96b3c4]">
                Patient ID: {packet.patient_ref_code ?? 'Not recorded'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Patient Details"
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-[#17445b] bg-[#0a2437] text-[#a9c2d0] hover:border-[#27e8f2]/60 hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {/* A. Patient Identity */}
          <section aria-label="Patient Identity" className="rounded-xl border border-[#17445b] bg-[#061c2c] p-4">
            <h3 className="flex items-center gap-1.5 font-display text-xs font-bold text-[#eaf7fc]">
              <ShieldCheck className="h-4 w-4 text-[#27e8f2]" aria-hidden="true" />
              Patient Identity
            </h3>
            <dl className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
              <div>
                <dt className="text-[10.5px] text-[#96b3c4]">Full Patient ID</dt>
                <dd className="mt-0.5 font-mono text-[#eaf7fc]">{packet.patient_ref_code ?? 'Not recorded'}</dd>
              </div>
              <div>
                <dt className="text-[10.5px] text-[#96b3c4]">Mission</dt>
                <dd className="mt-0.5 font-mono text-[#27e8f2]">{packet.mission_code}</dd>
              </div>
              <div>
                <dt className="text-[10.5px] text-[#96b3c4]">Status</dt>
                <dd className="mt-0.5 font-semibold text-[#7ef2d4]" title={`Code: ${packet.status}`}>
                  {formatStatusLabel(packet.status)}
                </dd>
              </div>
              <div>
                <dt className="text-[10.5px] text-[#96b3c4]">Severity</dt>
                <dd className="mt-0.5 font-semibold text-[#eaf7fc]">
                  {packet.reported_severity ?? 'Not specified'}
                </dd>
              </div>
              <div>
                <dt className="text-[10.5px] text-[#96b3c4]">Category</dt>
                <dd className="mt-0.5 text-[#eaf7fc]">
                  {packet.incident_category_name ?? packet.required_capability_code}
                </dd>
              </div>
              <div>
                <dt className="text-[10.5px] text-[#96b3c4]">Language</dt>
                <dd className="mt-0.5 font-mono uppercase text-[#eaf7fc]">
                  {packet.preferred_language ?? 'Not provided'}
                </dd>
              </div>
            </dl>
            <div className="mt-3 flex items-center gap-2 border-t border-[#17445b]/60 pt-2.5 text-xs text-[#c6dce8]">
              <MapPin className="h-3.5 w-3.5 shrink-0 text-[#27e8f2]" aria-hidden="true" />
              <span className="truncate">{destinationLabel}</span>
            </div>
          </section>

          {/* B. Patient Summary */}
          <section aria-label="Patient Summary" className="rounded-xl border border-[#17445b] bg-[#061c2c] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 font-display text-xs font-bold text-[#eaf7fc]">
                <FileText className="h-4 w-4 text-[#27e8f2]" aria-hidden="true" />
                Patient Summary
              </h3>
              <div className="flex items-center gap-1.5">
                <span className="rounded-full border border-[#17445b] bg-[#041421] px-2 py-0.5 text-[10px] font-semibold text-[#c6dce8]">
                  {formatStatusLabel(provenanceLabel)}
                </span>
                <span className="rounded-full border border-[#17445b] bg-[#041421] px-2 py-0.5 font-mono text-[10px] text-[#96b3c4]">
                  v{packet.current_packet_version}
                </span>
              </div>
            </div>
            <p className="mt-2.5 text-xs leading-relaxed text-[#d7e8f2]">
              {summaryText || 'No summary recorded yet.'}
            </p>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenPacketReview();
              }}
              className="mt-3 inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#27e8f2]/45 bg-[#09273d] px-3 py-1.5 text-xs font-semibold text-[#7ef2f7] hover:bg-[#0e3954]"
            >
              <span>Open Full Packet Review</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </section>

          {/* C. Medical Information */}
          <section aria-label="Medical Information" className="rounded-xl border border-[#17445b] bg-[#061c2c] p-4">
            <h3 className="flex items-center gap-1.5 font-display text-xs font-bold text-[#ffd38f]">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              Medical Information
            </h3>
            <dl className="mt-2.5 space-y-1.5 text-xs">
              <div className="flex justify-between gap-2">
                <dt className="text-[#96b3c4]">Age / Blood Group</dt>
                <dd className="font-mono text-[#c6dce8]">Not recorded</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[#96b3c4]">Allergies / Medications</dt>
                <dd className="font-mono text-[#c6dce8]">Not recorded</dd>
              </div>
            </dl>
            <p className="mt-2 text-[11px] text-[#96b3c4]">
              Empty records do not confirm absence of allergies. Confirm directly with the care team.
            </p>
          </section>

          {/* D. Patient History Timeline (3 categories, independent expansion) */}
          <section aria-label="Patient History" className="rounded-xl border border-[#17445b] bg-[#061c2c] p-4">
            <div className="flex items-center justify-between gap-2 border-b border-[#17445b]/70 pb-2.5">
              <h3 className="flex items-center gap-1.5 font-display text-xs font-bold text-[#eaf7fc]">
                <History className="h-4 w-4 text-[#27e8f2]" aria-hidden="true" />
                Patient History ({patientTimeline.length})
              </h3>
              <span className="font-mono text-[10px] text-[#96b3c4]">
                {packet.mission_code}
              </span>
            </div>

            {patientTimeline.length === 0 ? (
              <p className="mt-3 text-xs text-[#96b3c4]">
                No history events recorded for this mission yet.
              </p>
            ) : (
              <div className="mt-3 space-y-4">
                {HISTORY_CATEGORIES.map((cat) => {
                  const items = groupedTimeline[cat.key];
                  if (items.length === 0) return null;
                  return (
                    <div key={cat.key}>
                      <h4 className="mb-2 text-[10.5px] font-bold uppercase tracking-wide text-[#7ef2f7]">
                        {cat.label} ({items.length})
                      </h4>
                      <ol className="space-y-2 border-l border-[#1e5c78] pl-3">
                        {items.map((ev) => {
                          const isOpen = expandedEventIds.has(ev.id);
                          return (
                            <li
                              key={ev.id}
                              className="relative rounded-lg border border-[#17445b]/75 bg-[#041421] p-2.5 text-xs"
                            >
                              <span
                                aria-hidden="true"
                                className="absolute top-3.5 -left-[16.5px] h-2 w-2 rounded-full bg-[#27e8f2]"
                              />
                              <div className="flex flex-wrap items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="font-semibold text-[#eaf7fc]">
                                    {formatEventTitle(ev.event_type)}
                                  </p>
                                  <p className="mt-0.5 font-mono text-[10.5px] text-[#96b3c4]">
                                    {ev.event_occurred_at
                                      ? formatIstDateTimeSeconds(ev.event_occurred_at)
                                      : 'Timestamp unavailable'}
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  aria-expanded={isOpen}
                                  aria-controls={`history-detail-${ev.id}`}
                                  onClick={() => toggleEvent(ev.id)}
                                  className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full border border-[#1e5c78] bg-[#0a2a3b] px-2 py-0.5 text-[10px] font-semibold text-[#7ef2f7] hover:border-[#27e8f2]/70"
                                >
                                  <span>{isOpen ? 'View Less' : 'View Details'}</span>
                                  {isOpen ? (
                                    <ChevronUp className="h-3 w-3" aria-hidden="true" />
                                  ) : (
                                    <ChevronDown className="h-3 w-3" aria-hidden="true" />
                                  )}
                                </button>
                              </div>
                              {ev.reason ? (
                                <p className={`mt-1 text-[11px] text-[#c6dce8] ${isOpen ? '' : 'line-clamp-1'}`}>
                                  {ev.reason}
                                </p>
                              ) : null}
                              {isOpen ? (
                                <dl
                                  id={`history-detail-${ev.id}`}
                                  className="mt-2 grid gap-1.5 border-t border-[#17445b]/60 pt-2 text-[10.5px] sm:grid-cols-2"
                                >
                                  <div>
                                    <dt className="text-[#7fa0b3]">Event Code</dt>
                                    <dd className="font-mono text-[#eaf7fc]">{ev.event_type}</dd>
                                  </div>
                                  <div>
                                    <dt className="text-[#7fa0b3]">Actor Role</dt>
                                    <dd className="font-mono text-[#eaf7fc]">{ev.actor_role ?? 'SYSTEM'}</dd>
                                  </div>
                                  <div>
                                    <dt className="text-[#7fa0b3]">Visibility</dt>
                                    <dd className="font-mono text-[#eaf7fc]">{ev.visibility_scope}</dd>
                                  </div>
                                  <div>
                                    <dt className="text-[#7fa0b3]">Mission</dt>
                                    <dd className="font-mono text-[#eaf7fc]">{ev.mission_code}</dd>
                                  </div>
                                </dl>
                              ) : null}
                            </li>
                          );
                        })}
                      </ol>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
