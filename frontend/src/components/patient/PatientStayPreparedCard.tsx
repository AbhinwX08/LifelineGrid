import { ArrowRight, ShieldCheck } from 'lucide-react';

interface PatientStayPreparedCardProps {
  onUpdateInfo: () => void;
}

export function PatientStayPreparedCard({ onUpdateInfo }: PatientStayPreparedCardProps) {
  return (
    <section className="lg-patient-prepared-card relative flex h-full items-center gap-4 overflow-hidden p-6">
      {/* Subtle watermark shield echo */}
      <ShieldCheck
        aria-hidden="true"
        className="pointer-events-none absolute -right-4 -bottom-4 h-28 w-28 text-[#077d73]/12"
      />

      <span
        aria-hidden="true"
        className="relative z-10 flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-white/80 bg-gradient-to-br from-[#23c7b7] to-[#077d73] text-white shadow-[0_10px_22px_-8px_rgba(7,125,115,0.55)]"
      >
        <ShieldCheck className="h-7 w-7" />
      </span>

      <div className="relative z-10 min-w-0">
        <h3 className="font-display text-base font-extrabold text-[#102533]">Stay Prepared</h3>
        <p className="mt-1 text-xs leading-relaxed text-[#2c4e59]">
          Keep your medical information up to date for faster assistance.
        </p>
        <button
          type="button"
          onClick={onUpdateInfo}
          className="lg-patient-cta-teal mt-3 inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold transition-transform hover:-translate-y-0.5"
        >
          <span>Update Info</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </section>
  );
}
