import { ArrowRight, FileCheck2, FileText } from 'lucide-react';
import type { OperationalMissionRow } from '../../services/mission-lifecycle.service';

interface PatientMedicalRecordsCardProps {
  missions: OperationalMissionRow[];
  onViewAll: () => void;
}

/**
 * Displays patient-authorized mission/referral record references only.
 * Never fabricates lab PDFs, blood tests, or prescriptions!
 */
export function PatientMedicalRecordsCard({
  missions,
  onViewAll,
}: PatientMedicalRecordsCardProps) {
  const recent = missions.slice(0, 20);

  return (
    <section className="lg-patient-card flex flex-col p-5">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-display text-sm font-bold text-[#102533]">Recent Medical Records</h3>
        <button
          type="button"
          onClick={onViewAll}
          className="inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-[#077d73] hover:underline"
        >
          <span>View All</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      {recent.length === 0 ? (
        <div className="mt-4 flex flex-1 flex-col items-center justify-center rounded-2xl border border-dashed border-[#077d73]/28 bg-white/60 px-4 py-6 text-center">
          <FileText className="h-7 w-7 text-[#077d73]/70" aria-hidden="true" />
          <p className="mt-2 text-xs font-semibold text-[#172a40]">No medical records available</p>
          <p className="mt-1 max-w-[260px] text-[11px] leading-relaxed text-[#526273]">
            External diagnostic reports and prescriptions are not connected yet. Completed Care Mission summaries will appear here.
          </p>
        </div>
      ) : (
        <ul tabIndex={0} aria-label="Recent medical and mission records" className="mt-4 max-h-[210px] divide-y divide-[#077d73]/12 overflow-y-auto pr-1">
          {recent.map((m) => (
            <li key={m.id} className="flex items-center justify-between gap-3 py-2.5">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#dff5f2] text-[#077d73]">
                  <FileCheck2 className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-[#102533]">
                    Care Mission {m.missionCode}
                  </p>
                  <p className="truncate text-[10px] text-[#526273]">
                    {m.canonicalStage.replaceAll('_', ' ')}
                  </p>
                </div>
              </div>
              <span className="shrink-0 font-mono text-[10px] font-medium text-[#526273]">
                {new Date(m.updatedAt).toLocaleDateString('en-US', {
                  month: 'short',
                  day: 'numeric',
                  year: 'numeric',
                })}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
