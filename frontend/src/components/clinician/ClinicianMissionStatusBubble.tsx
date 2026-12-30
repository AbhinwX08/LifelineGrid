import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ChevronUp,
  Clock,
  History,
  MapPin,
  ShieldCheck,
  X,
} from 'lucide-react';
import type {
  ClinicianPacketSummary,
  ClinicianTimelineEvent,
} from '../../services/clinician.service';
import { formatIstDateTimeSeconds } from '../../utils/datetime';

interface ClinicianMissionStatusBubbleProps {
  packet: ClinicianPacketSummary | null;
  timeline: ClinicianTimelineEvent[];
  onOpenPacketReview: () => void;
}

function formatSimpleStatus(raw: string | null | undefined): string {
  if (!raw) return 'Standby';
  const known: Record<string, string> = {
    HANDOVER_ACKNOWLEDGED: 'Handover Confirmed',
    CAPACITY_UNCONFIRMED: 'Capacity Unconfirmed',
    NEEDS_CLARIFICATION: 'Needs Review',
    PENDING: 'Pending',
    SUBMITTED: 'Submitted',
    ACCEPTED: 'Accepted',
    DECLINED: 'Declined',
    CANCELLED: 'Cancelled',
    EXPIRED: 'Expired',
    SUPERSEDED: 'Replaced',
    CLOSED: 'Closed',
    ACTIVE: 'Active',
  };
  return known[raw.toUpperCase()] ?? raw.replaceAll('_', ' ');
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

export function ClinicianMissionStatusBubble({
  packet,
  timeline,
  onOpenPacketReview,
}: ClinicianMissionStatusBubbleProps) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  const missionEvents = useMemo(() => {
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

  const stateLabel = packet ? formatSimpleStatus(packet.mission_state) : 'Standby';
  const refStatus = packet ? formatSimpleStatus(packet.status) : 'No active case';
  const isClosed = packet?.mission_state.toUpperCase() === 'CLOSED';
  const isExpiredOrDeclined =
    packet?.status === 'EXPIRED' || packet?.status === 'DECLINED' || packet?.status === 'CANCELLED';

  const toneClass = isExpiredOrDeclined
    ? 'border-[#ffb547]/55 text-[#ffd38f]'
    : isClosed || packet?.status === 'HANDOVER_ACKNOWLEDGED'
      ? 'border-[#00c99a]/55 text-[#7ef2d4]'
      : 'border-[#27e8f2]/50 text-[#7ef2f7]';

  return (
    <>
      {/* Compact fixed bottom-center/left Mission Status control — avoids overlapping VITALIS CHECK on the right column */}
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Open Mission Status (${stateLabel}${packet ? `, ${packet.mission_code}` : ''})`}
        className={`fixed bottom-4 left-1/2 z-30 inline-flex -translate-x-1/2 cursor-pointer items-center gap-2 rounded-full border bg-[#061a2b]/95 px-3.5 py-2 text-left shadow-[0_10px_28px_-6px_rgba(0,0,0,0.85)] backdrop-blur-md transition-all hover:border-[#27e8f2] hover:bg-[#09273d] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27e8f2] ${toneClass}`}
      >
        <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="flex items-center gap-2">
          <span className="font-display text-[11px] font-bold text-[#eaf7fc]">
            Mission Status
          </span>
          <span className="rounded-full border border-current/35 bg-current/10 px-2 py-0.5 text-[9.5px] font-bold">
            {stateLabel}
          </span>
          {packet ? (
            <span className="hidden font-mono text-[10px] text-[#96b3c4] sm:inline">
              {packet.mission_code}
            </span>
          ) : null}
        </span>
        <ChevronUp className="h-3.5 w-3.5 shrink-0 text-[#96b3c4]" aria-hidden="true" />
      </button>

      {/* Full Mission Status popup */}
      {open ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#020c14]/75 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Mission Status Details"
          onClick={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
        >
          <div className="flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-[#1d546e] bg-[#051828] text-[#eaf7fc] shadow-2xl">
            {/* Header */}
            <div className="flex items-start justify-between gap-3 border-b border-[#17445b] bg-[#061e30] px-5 py-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4.5 w-4.5 shrink-0 text-[#7ef2d4]" aria-hidden="true" />
                  <h2 className="truncate font-display text-base font-extrabold text-[#eaf7fc]">
                    Mission Status
                  </h2>
                </div>
                <p className="mt-0.5 font-mono text-[11px] text-[#96b3c4]">
                  {packet ? `${packet.mission_code} · v${packet.current_packet_version}` : 'No mission selected'}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close Mission Status"
                onClick={() => setOpen(false)}
                className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-[#17445b] bg-[#0a2437] text-[#a9c2d0] hover:border-[#27e8f2]/60 hover:text-white"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 space-y-4 overflow-y-auto p-5">
              {!packet ? (
                <p className="rounded-xl border border-dashed border-[#17445b] p-6 text-center text-xs text-[#96b3c4]">
                  No mission currently selected.
                </p>
              ) : (
                <>
                  {/* Overview */}
                  <section aria-label="Mission Overview" className="rounded-xl border border-[#17445b] bg-[#061c2c] p-4">
                    <dl className="grid gap-2.5 text-xs sm:grid-cols-2">
                      <div>
                        <dt className="text-[10.5px] text-[#96b3c4]">Mission State</dt>
                        <dd className="mt-0.5 font-bold text-[#7ef2d4]">{stateLabel}</dd>
                      </div>
                      <div>
                        <dt className="text-[10.5px] text-[#96b3c4]">Referral Status</dt>
                        <dd className="mt-0.5 font-semibold text-[#eaf7fc]">{refStatus}</dd>
                      </div>
                      <div>
                        <dt className="text-[10.5px] text-[#96b3c4]">Category</dt>
                        <dd className="mt-0.5 text-[#eaf7fc]">
                          {packet.incident_category_name ?? packet.required_capability_code}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[10.5px] text-[#96b3c4]">Severity</dt>
                        <dd className="mt-0.5 font-semibold text-[#27e8f2]">
                          {packet.reported_severity ?? 'Not specified'}
                        </dd>
                      </div>
                    </dl>
                    <div className="mt-3 flex items-center gap-2 border-t border-[#17445b]/60 pt-2.5 text-xs text-[#c6dce8]">
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-[#27e8f2]" aria-hidden="true" />
                      <span className="truncate">
                        {packet.receiving_hospital_name
                          ? packet.receiving_hospital_name.replace(/\s*\[DEMO\]/gi, '')
                          : packet.location_label ?? packet.zone_name ?? 'Destination pending'}
                      </span>
                    </div>
                  </section>

                  {/* Activity History */}
                  <section aria-label="Mission Activity History" className="rounded-xl border border-[#17445b] bg-[#061c2c] p-4">
                    <h3 className="flex items-center gap-1.5 font-display text-xs font-bold text-[#eaf7fc]">
                      <History className="h-4 w-4 text-[#27e8f2]" aria-hidden="true" />
                      Activity History ({missionEvents.length})
                    </h3>
                    {missionEvents.length === 0 ? (
                      <p className="mt-2.5 text-xs text-[#96b3c4]">
                        No recorded events for this mission yet.
                      </p>
                    ) : (
                      <ol className="mt-3 space-y-2.5 border-l border-[#1e5c78] pl-3">
                        {missionEvents.map((ev) => (
                          <li key={ev.id} className="relative text-xs">
                            <span
                              aria-hidden="true"
                              className="absolute top-1.5 -left-[16.5px] h-2 w-2 rounded-full bg-[#27e8f2]"
                            />
                            <div className="flex flex-wrap items-baseline justify-between gap-2">
                              <span className="font-semibold text-[#eaf7fc]">
                                {formatEventTitle(ev.event_type)}
                              </span>
                              <span className="inline-flex items-center gap-1 font-mono text-[10px] text-[#96b3c4]">
                                <Clock className="h-3 w-3" aria-hidden="true" />
                                {formatIstDateTimeSeconds(ev.event_occurred_at)}
                              </span>
                            </div>
                            {ev.reason ? (
                              <p className="mt-0.5 text-[11px] text-[#c6dce8]">{ev.reason}</p>
                            ) : null}
                            <p className="mt-0.5 font-mono text-[9.5px] text-[#7fa0b3]">
                              Role: {ev.actor_role ?? 'SYSTEM'}
                            </p>
                          </li>
                        ))}
                      </ol>
                    )}
                  </section>
                </>
              )}
            </div>

            {/* Footer */}
            {packet ? (
              <div className="border-t border-[#17445b] bg-[#061e30] px-5 py-3">
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onOpenPacketReview();
                  }}
                  className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#077d73] py-2 text-xs font-bold text-white hover:brightness-110"
                >
                  <span>Open Full Packet Review</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </>
  );
}
