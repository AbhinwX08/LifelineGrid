import { useState } from 'react';
import { formatIstDate, formatIstTime } from '../../utils/datetime';
import { ShowMoreToggle } from '../ui/ShowMoreToggle';
import {
  CheckCircle2,
  ClipboardPlus,
  FileText,
  History,
  MessageSquarePlus,
  PhoneCall,
  RefreshCw,
  Zap,
} from 'lucide-react';
import type {
  ClinicianDepartment,
  ClinicianDocumentRow,
  ClinicianPacketSummary,
  ClinicianTimelineEvent,
} from '../../services/clinician.service';
import type { ClinicianSectionId } from './ClinicianSidebar';

interface ClinicianMiddleRowProps {
  timeline: ClinicianTimelineEvent[];
  onNavigate: (section: ClinicianSectionId) => void;
  onOpenNoteModal: () => void;
  onOpenClarificationModal: () => void;
  onOpenReview: () => void;
}

export function ClinicianMiddleRow({
  timeline,
  onNavigate,
  onOpenNoteModal,
  onOpenClarificationModal,
  onOpenReview,
}: ClinicianMiddleRowProps) {
  const [showAllTimeline, setShowAllTimeline] = useState(false);
  return (
    <div className="grid min-w-0 gap-3 sm:grid-cols-2">
      {/* Patient / Mission History Timeline */}
      <section className="lg-clin-panel flex min-w-0 flex-col p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <History className="h-4 w-4 text-[#27e8f2]" aria-hidden="true" />
            <h2 className="font-display text-xs font-bold text-[#eaf7fc]">
              Patient History Timeline
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('history')}
            className="cursor-pointer text-[11px] font-semibold text-[#27e8f2] hover:underline"
          >
            View All →
          </button>
        </div>

        {timeline.length === 0 ? (
          <p className="mt-4 text-xs text-[#96b3c4]">
            No authorized mission events recorded yet.
          </p>
        ) : (
          <>
            <ol tabIndex={0} aria-label="Recent mission timeline events" className="mt-3 max-h-[190px] space-y-2.5 overflow-y-auto border-l border-[#1e5c78] pl-3 pr-1">
              {(showAllTimeline ? timeline.slice(0, 20) : timeline.slice(0, 5)).map((ev) => {
                return (
                  <li key={ev.id} className="relative">
                    <span
                      aria-hidden="true"
                      className="absolute top-1 -left-[16.5px] h-2 w-2 rounded-full bg-[#27e8f2] shadow-[0_0_8px_#27e8f2]"
                    />
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="truncate text-[12px] font-bold text-[#eaf7fc]">
                        {ev.event_type.replaceAll('_', ' ')}
                      </p>
                      <span className="shrink-0 font-mono text-[11px] text-[#96b3c4]">
                        {formatIstTime(ev.event_occurred_at)}
                      </span>
                    </div>
                    <p className="line-clamp-1 text-[10px] text-[#a9c2d0]">
                      {ev.mission_code}
                      {ev.reason ? ` · ${ev.reason}` : ''}
                    </p>
                  </li>
                );
              })}
            </ol>
            <ShowMoreToggle
              expanded={showAllTimeline}
              onToggle={() => setShowAllTimeline((prev) => !prev)}
              totalCount={Math.min(timeline.length, 20)}
              initialCount={5}
            />
          </>
        )}
      </section>

      {/* Quick Actions — every button genuinely wired */}
      <section className="lg-clin-panel flex min-w-0 flex-col p-4">
        <div className="flex items-center gap-1.5">
          <Zap className="h-4 w-4 text-[#27e8f2]" aria-hidden="true" />
          <h2 className="font-display text-xs font-bold text-[#eaf7fc]">Quick Actions</h2>
        </div>
        <div className="mt-3 flex flex-col gap-2">
          <button
            type="button"
            onClick={() => onNavigate('reports')}
            className="lg-clin-action-btn flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold"
          >
            <FileText className="h-3.5 w-3.5 shrink-0 text-[#27e8f2]" aria-hidden="true" />
            <span>View Reports</span>
          </button>
          <button
            type="button"
            onClick={onOpenNoteModal}
            className="lg-clin-action-btn flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold"
          >
            <ClipboardPlus className="h-3.5 w-3.5 shrink-0 text-[#7ef2d4]" aria-hidden="true" />
            <span>Add Clinical Note</span>
          </button>
          <button
            type="button"
            onClick={onOpenReview}
            className="lg-clin-action-btn flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold"
          >
            <RefreshCw className="h-3.5 w-3.5 shrink-0 text-[#27e8f2]" aria-hidden="true" />
            <span>Review Referral Packet</span>
          </button>
          <button
            type="button"
            onClick={onOpenClarificationModal}
            className="lg-clin-action-btn flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold"
          >
            <MessageSquarePlus className="h-3.5 w-3.5 shrink-0 text-[#ffd38f]" aria-hidden="true" />
            <span>Request Clarification</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('tasks')}
            className="lg-clin-action-btn flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold"
          >
            <PhoneCall className="h-3.5 w-3.5 shrink-0 text-[#c4b5fd]" aria-hidden="true" />
            <span>View Care-Team Queue</span>
          </button>
        </div>
      </section>
    </div>
  );
}

interface ClinicianBottomRowProps {
  departments: ClinicianDepartment[];
  documents: ClinicianDocumentRow[];
  packets: ClinicianPacketSummary[];
  selectedPacket: ClinicianPacketSummary | null;
  onNavigate: (section: ClinicianSectionId) => void;
  onOpenPacketById: (referralId: string) => void;
}

function DeptRing({ label, pct }: { label: string; pct: number | null }) {
  const r = 21;
  const c = 2 * Math.PI * r;
  const safePct = pct === null ? 0 : Math.min(100, Math.max(0, pct));
  const offset = c - (safePct / 100) * c;
  const stroke = pct === null ? '#2a556e' : safePct >= 85 ? '#ff7888' : '#27e8f2';

  return (
    <div className="flex flex-col items-center">
      <div className="relative flex h-14 w-14 items-center justify-center">
        <svg viewBox="0 0 54 54" className="h-14 w-14 -rotate-90" aria-hidden="true">
          <circle cx="27" cy="27" r={r} fill="none" stroke="#17445b" strokeWidth="4.5" />
          <circle
            cx="27"
            cy="27"
            r={r}
            fill="none"
            stroke={stroke}
            strokeWidth="4.5"
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={offset}
          />
        </svg>
        <span className="absolute font-mono text-[11px] font-bold text-[#eaf7fc] tabular-nums">
          {pct === null ? 'N/A' : `${safePct}%`}
        </span>
      </div>
      <span className="mt-1 max-w-[88px] truncate text-center text-[10px] font-medium text-[#a9c2d0]">
        {label}
      </span>
    </div>
  );
}

export function ClinicianBottomRow({
  departments,
  documents,
  packets,
  selectedPacket,
  onNavigate,
  onOpenPacketById,
}: ClinicianBottomRowProps) {
  return (
    <div className="grid min-w-0 gap-3 lg:grid-cols-12">
      {/* Department Overview */}
      <section className="lg-clin-panel min-w-0 p-4 lg:col-span-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-xs font-bold text-[#eaf7fc]">Department Overview</h2>
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="cursor-pointer text-[11px] font-semibold text-[#27e8f2] hover:underline"
          >
            View Details →
          </button>
        </div>

        {departments.length === 0 ? (
          <p className="mt-4 text-xs text-[#96b3c4]">
            No hospital department capacity snapshots linked to your organization yet.
          </p>
        ) : (
          <div className="mt-3 grid grid-cols-[repeat(auto-fit,minmax(64px,1fr))] gap-2">
            {departments.map((d) => {
              const pct =
                d.total_beds && d.total_beds > 0 && d.available_beds !== null
                  ? Math.round(((d.total_beds - d.available_beds) / d.total_beds) * 100)
                  : null;
              const shortLabel = d.department_code
                .replace(/_DEPT$|_DEPARTMENT$/i, '')
                .replaceAll('_', ' ');
              return <DeptRing key={d.department_id} label={shortLabel} pct={pct} />;
            })}
          </div>
        )}
      </section>

      {/* Medical Reports / Referral Packet Versions */}
      <section className="lg-clin-panel min-w-0 p-4 lg:col-span-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-xs font-bold text-[#eaf7fc]">Medical Reports</h2>
          <button
            type="button"
            onClick={() => onNavigate('reports')}
            className="cursor-pointer text-[11px] font-semibold text-[#27e8f2] hover:underline"
          >
            View All →
          </button>
        </div>

        {documents.length > 0 ? (
          <ul tabIndex={0} aria-label="Medical report documents" className="mt-3 max-h-[190px] space-y-2 overflow-y-auto pr-1">
            {documents.slice(0, 20).map((doc) => (
              <li
                key={doc.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-[#17445b]/80 bg-[#061c2c]/85 px-3 py-2"
              >
                <div className="min-w-0">
                  <p className="truncate text-[11px] font-semibold text-[#eaf7fc]">
                    {doc.document_kind.replaceAll('_', ' ')}
                  </p>
                  <p className="truncate font-mono text-[11px] text-[#96b3c4]">
                    {doc.mission_code} · {formatIstDate(doc.created_at)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('reports')}
                  className="shrink-0 cursor-pointer rounded-lg bg-[#077d73] px-2.5 py-1 text-[10px] font-bold text-white hover:brightness-110"
                >
                  View
                </button>
              </li>
            ))}
          </ul>
        ) : packets.length > 0 ? (
          <ul tabIndex={0} aria-label="Referral packets" className="mt-3 max-h-[190px] space-y-2 overflow-y-auto pr-1">
            {packets.slice(0, 20).map((p) => (
              <li
                key={p.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-[#17445b]/80 bg-[#061c2c]/85 px-3 py-2"
              >
                <div className="min-w-0">
                  <p className="truncate text-[11px] font-semibold text-[#eaf7fc]">
                    Referral Packet v{p.current_packet_version}
                  </p>
                  <p className="truncate font-mono text-[9px] text-[#96b3c4]">
                    {p.mission_code} · {p.status}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenPacketById(p.id)}
                  className="shrink-0 cursor-pointer rounded-lg bg-[#077d73] px-2.5 py-1 text-[10px] font-bold text-white hover:brightness-110"
                >
                  View
                </button>
              </li>
            ))}
            <li className="text-[10px] text-[#96b3c4]">
              No lab PDFs or imaging reports uploaded; showing real referral packets.
            </li>
          </ul>
        ) : (
          <p className="mt-4 text-xs text-[#96b3c4]">No reports or referral packets available.</p>
        )}
      </section>

      {/* Mission Status + Together for Better Care */}
      <section className="lg-clin-panel relative flex min-w-0 items-center justify-between gap-3 overflow-hidden p-4 lg:col-span-4">
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-xs font-bold text-[#eaf7fc]">Mission Status</h2>
          <div className="mt-3 flex items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#00c99a]/55 bg-[#00c99a]/20 text-[#7ef2d4]">
              <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="truncate font-display text-sm font-extrabold text-[#7ef2d4]">
                {selectedPacket
                  ? selectedPacket.mission_state.replaceAll('_', ' ')
                  : 'Standby'}
              </p>
              <p className="truncate text-[11px] text-[#a9c2d0]">
                {selectedPacket
                  ? `${selectedPacket.mission_code} · ${selectedPacket.status.replaceAll('_', ' ')}`
                  : 'Awaiting authorized referral assignment'}
              </p>
            </div>
          </div>
        </div>

        <div className="hidden shrink-0 border-l border-[#17445b]/80 pl-3 text-right sm:block">
          <p className="font-display text-xs font-bold leading-snug text-[#eaf7fc]">
            Together for
            <span className="block text-[#27e8f2]">Better Care</span>
          </p>
        </div>
      </section>
    </div>
  );
}
