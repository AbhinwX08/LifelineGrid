import { AlertTriangle, ChevronRight, MapPin, ShieldCheck, UserRound } from 'lucide-react';
import type { ClinicianPacketSummary } from '../../services/clinician.service';

interface ClinicianPatientOverviewCardProps {
  packets: ClinicianPacketSummary[];
  selectedPacket: ClinicianPacketSummary | null;
  onSelectPacket: (packetId: string) => void;
  onOpenPacketReview: () => void;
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

export function ClinicianPatientOverviewCard({
  packets,
  selectedPacket,
  onSelectPacket,
  onOpenPacketReview,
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
              <h2 className="font-display text-sm font-bold text-[#eaf7fc]">No Authorized Patient</h2>
              <p className="text-[11px] text-[#96b3c4]">No referral packets in scope yet.</p>
            </div>
          </div>
        </section>
      </div>
    );
  }

  const cleanPatientName = selectedPacket.patient_display_name
    ? selectedPacket.patient_display_name.replace(/\s*\[DEMO\]/gi, '')
    : 'Unlinked Patient Profile';

  const summaryText =
    (typeof selectedPacket.latest_summary_payload?.['summary'] === 'string'
      ? selectedPacket.latest_summary_payload['summary']
      : null) ??
    selectedPacket.clinical_priority_basis;

  const provenanceLabel = selectedPacket.latest_provenance ?? 'AWAITING_REVIEW';
  const severityLabel = selectedPacket.reported_severity ?? 'UNSPECIFIED';

  return (
    <div className="flex min-w-0 flex-col gap-3">
      {/* Patient identity & minimal coordination record */}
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
              className="w-full cursor-pointer rounded-lg border border-[#17445b] bg-[#061a2b] px-2.5 py-1.5 font-mono text-[11px] text-[#eaf7fc] outline-none focus:border-[#27e8f2]"
            >
              {packets.map((p) => (
                <option key={p.id} value={p.id} className="bg-[#061a2b] text-[#eaf7fc]">
                  {p.mission_code} · v{p.current_packet_version} · {p.status}
                </option>
              ))}
            </select>
          </div>
        ) : null}

        <div className="flex items-start gap-3">
          <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-[#27e8f2]/45 bg-[#0d2b40] text-[#7ef2d4]">
            <UserRound className="h-7 w-7" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="truncate font-display text-base font-extrabold text-[#eaf7fc]">
              {cleanPatientName}
            </h2>
            <p className="font-mono text-[11px] text-[#96b3c4]">
              ID: {selectedPacket.patient_ref_code ?? '—'}
            </p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${truthTone(selectedPacket.status)}`}
              >
                <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                {selectedPacket.status.replaceAll('_', ' ')}
              </span>
            </div>
          </div>
        </div>

        {/* Truthful minimal coordination fields — never fabricate Age, Blood Group, Allergies, or Meds */}
        <div className="mt-3.5 space-y-2 border-t border-[#17445b]/70 pt-3 text-[11px]">
          <div className="flex justify-between gap-2">
            <span className="text-[#96b3c4]">Age / Blood Group</span>
            <span className="font-mono text-[#eaf7fc]">Not recorded</span>
          </div>
          <div className="flex items-start justify-between gap-2">
            <span className="flex items-center gap-1 text-[#ffd38f]">
              <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
              Allergies / Meds
            </span>
            <span className="font-mono text-[#96b3c4]">Not recorded</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-[#96b3c4]">Category</span>
            <span className="truncate text-right font-semibold text-[#eaf7fc]">
              {selectedPacket.incident_category_name ?? selectedPacket.required_capability_code}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-[#96b3c4]">Reported Severity</span>
            <span className="font-mono font-semibold text-[#27e8f2]">{severityLabel}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-[#96b3c4]">Language</span>
            <span className="font-mono uppercase text-[#eaf7fc]">
              {selectedPacket.preferred_language ?? '—'}
            </span>
          </div>
        </div>
      </section>

      {/* Expandable Patient Summary linking to full ClinicianReviewPanel */}
      <button
        type="button"
        onClick={onOpenPacketReview}
        className="lg-clin-panel group w-full cursor-pointer p-4 text-left transition-colors hover:border-[#27e8f2]/55"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="font-display text-xs font-bold text-[#eaf7fc]">Patient Summary</span>
          <ChevronRight
            className="h-4 w-4 text-[#27e8f2] transition-transform group-hover:translate-x-0.5"
            aria-hidden="true"
          />
        </div>
        <p className="mt-2 line-clamp-3 text-[11px] leading-relaxed text-[#c6dce8]">
          {summaryText}
        </p>
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          <span className={`rounded-full border px-2 py-0.5 font-mono text-[9px] font-bold ${truthTone(provenanceLabel)}`}>
            {provenanceLabel.replaceAll('_', ' ')}
          </span>
          <span className="rounded-full border border-[#17445b] bg-[#061a2b] px-2 py-0.5 font-mono text-[9px] text-[#96b3c4]">
            v{selectedPacket.current_packet_version}
          </span>
        </div>
      </button>

      {/* Patient Location Pill */}
      <div className="lg-clin-panel flex items-center gap-2.5 px-3.5 py-2.5">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#00d5e8]/15 text-[#27e8f2]">
          <MapPin className="h-4 w-4" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-[#96b3c4]">
            Location / Destination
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
