import { ChevronRight, FileText, MapPin, ShieldCheck, UserRound } from 'lucide-react';
import type { ClinicianPacketSummary } from '../../services/clinician.service';

interface ClinicianPatientOverviewCardProps {
  packets: ClinicianPacketSummary[];
  selectedPacket: ClinicianPacketSummary | null;
  onSelectPacket: (packetId: string) => void;
  onOpenPatientDetails: () => void;
}

function truthTone(status: string | null): string {
  switch (status) {
    case 'VERIFIED_CURRENT':
    case 'APPROVED':
    case 'HANDOVER_ACKNOWLEDGED':
    case 'ACCEPTED':
      return 'border-[#00c99a]/45 bg-[#00c99a]/15 text-[#7ef2d4]';
    case 'NEEDS_CLARIFICATION':
    case 'NEEDS_REVISION':
    case 'REPORTED':
    case 'PENDING':
    case 'AWAITING_REVIEW':
      return 'border-[#ffb547]/45 bg-[#ffb547]/15 text-[#ffd38f]';
    case 'DECLINED':
    case 'SUSPENDED_OUT_OF_SERVICE':
      return 'border-[#ff4d61]/45 bg-[#ff4d61]/15 text-[#ff9aa6]';
    default:
      return 'border-[#41657a] bg-[#0d2b40] text-[#a9c2d0]';
  }
}

function formatPacketStatus(raw: string | null | undefined): string {
  switch (raw) {
    case 'VERIFIED_CURRENT':
      return 'Verified';
    case 'APPROVED':
      return 'Approved';
    case 'HANDOVER_ACKNOWLEDGED':
      return 'Handover Confirmed';
    case 'ACCEPTED':
      return 'Accepted';
    case 'PENDING':
      return 'Pending';
    case 'SUBMITTED':
      return 'Submitted';
    case 'NEEDS_CLARIFICATION':
    case 'NEEDS_REVISION':
      return 'Needs Review';
    case 'CAPACITY_UNCONFIRMED':
      return 'Capacity Unconfirmed';
    case 'DECLINED':
      return 'Declined';
    case 'CANCELLED':
      return 'Cancelled';
    case 'EXPIRED':
      return 'Expired';
    case 'SUPERSEDED':
      return 'Replaced';
    case 'REPORTED':
      return 'Reported';
    case 'STALE':
      return 'Outdated';
    case 'AWAITING_REVIEW':
      return 'Awaiting Review';
    case 'CLINICIAN_ENTERED':
      return 'Clinician Note';
    case 'SUSPENDED_OUT_OF_SERVICE':
      return 'Facility Unavailable';
    default:
      return raw ? raw.replaceAll('_', ' ') : 'Unknown';
  }
}

export function ClinicianPatientOverviewCard({
  packets,
  selectedPacket,
  onSelectPacket,
  onOpenPatientDetails,
}: ClinicianPatientOverviewCardProps) {
  if (!selectedPacket) {
    return (
      <div className="flex flex-col gap-3">
        <section className="lg-clin-panel p-4">
          <div className="flex items-center gap-3">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[#17445b] bg-[#0d2b40] text-[#96b3c4]">
              <UserRound className="h-6 w-6" aria-hidden="true" />
            </span>
            <div>
              <h2 className="font-display text-sm font-bold text-[#eaf7fc]">No Patient Assigned</h2>
              <p className="text-[11px] text-[#96b3c4]">No referral packets yet.</p>
            </div>
          </div>
        </section>
      </div>
    );
  }

  const cleanPatientName = selectedPacket.patient_display_name
    ? selectedPacket.patient_display_name.replace(/\s*\[DEMO\]/gi, '')
    : 'Unlinked Patient';

  const severityLabel = selectedPacket.reported_severity ?? 'Not specified';

  return (
    <div className="flex min-w-0 flex-col gap-3">
      {/* Compact Patient Identity Card */}
      <section className="lg-clin-panel-glow p-4">
        {packets.length > 1 ? (
          <div className="mb-3">
            <label htmlFor="clinician-patient-switcher" className="sr-only">
              Select authorized referral packet
            </label>
            <select
              id="clinician-patient-switcher"
              value={selectedPacket.id}
              onChange={(e) => onSelectPacket(e.target.value)}
              className="w-full cursor-pointer rounded-lg border border-[#17445b] bg-[#061a2b] px-2.5 py-1.5 text-[11px] font-medium text-[#eaf7fc] outline-none focus:border-[#27e8f2]"
            >
              {packets.map((p) => (
                <option key={p.id} value={p.id} className="bg-[#061a2b] text-[#eaf7fc]">
                  {p.mission_code} (v{p.current_packet_version}) — {formatPacketStatus(p.status)}
                </option>
              ))}
            </select>
          </div>
        ) : null}

        <div className="flex items-start gap-3">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-[#27e8f2]/45 bg-[#0d2b40] text-[#7ef2d4]">
            <UserRound className="h-6 w-6" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="truncate font-display text-base font-extrabold text-[#eaf7fc]">
              {cleanPatientName}
            </h2>
            <p className="font-mono text-[11px] text-[#96b3c4]">
              Patient ID: {selectedPacket.patient_ref_code ?? '—'}
            </p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              <span
                title={`Status code: ${selectedPacket.status}`}
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${truthTone(selectedPacket.status)}`}
              >
                <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                {formatPacketStatus(selectedPacket.status)}
              </span>
            </div>
          </div>
        </div>

        <div className="mt-3.5 space-y-1.5 border-t border-[#17445b]/70 pt-3 text-[11px]">
          <div className="flex justify-between gap-2">
            <span className="text-[#96b3c4]">Category</span>
            <span className="truncate text-right font-semibold text-[#eaf7fc]">
              {selectedPacket.incident_category_name ?? selectedPacket.required_capability_code}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-[#96b3c4]">Severity</span>
            <span className="font-semibold text-[#27e8f2]">{severityLabel}</span>
          </div>
        </div>

        {/* Single consolidated Patient Details trigger */}
        <button
          type="button"
          onClick={onOpenPatientDetails}
          className="mt-3.5 flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl border border-[#27e8f2]/45 bg-[#09273d] px-3 py-2 text-xs font-bold text-[#7ef2f7] transition-colors hover:border-[#27e8f2] hover:bg-[#0e3954]"
        >
          <span className="inline-flex items-center gap-1.5">
            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
            Patient Details
          </span>
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </section>

      {/* Patient Location Pill */}
      <div className="lg-clin-panel flex items-center gap-2.5 px-3.5 py-2.5">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#00d5e8]/15 text-[#27e8f2]">
          <MapPin className="h-4 w-4" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-[#96b3c4]">
            Destination
          </p>
          <p className="truncate text-xs font-bold text-[#eaf7fc]">
            {selectedPacket.receiving_hospital_name
              ? selectedPacket.receiving_hospital_name.replace(/\s*\[DEMO\]/gi, '')
              : selectedPacket.location_label ?? selectedPacket.zone_name ?? '—'}
          </p>
        </div>
      </div>
    </div>
  );
}
