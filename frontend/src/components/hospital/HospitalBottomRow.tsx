import { ArrowRight, CheckCircle2, Clock, ShieldAlert, ShieldCheck } from 'lucide-react';
import { formatIstDateTime, formatIstTime } from '../../utils/datetime';
import type {
  HospitalActivityRow,
  HospitalCapabilityRow,
  HospitalDepartmentCapacity,
} from '../../services/hospital-ops.service';
import type { HospitalSectionId } from './HospitalSidebar';

interface HospitalBottomRowProps {
  departments: HospitalDepartmentCapacity[];
  capabilities: HospitalCapabilityRow[];
  recentActivity: HospitalActivityRow[];
  trustnet: {
    verification_status: string;
    evidence_reference: string | null;
    verification_timestamp: string | null;
  };
  onNavigate: (section: HospitalSectionId) => void;
}

export function HospitalBottomRow({
  departments,
  capabilities,
  recentActivity,
  trustnet,
  onNavigate,
}: HospitalBottomRowProps) {
  const deptBars = departments;
  const verifiedCaps = capabilities.filter((c) => c.verification_state === 'VERIFIED_CURRENT').length;
  const totalCaps = capabilities.length;
  const capPct = totalCaps > 0 ? Math.round((verifiedCaps / totalCaps) * 100) : 0;
  const capRadius = 24;
  const capCirc = 2 * Math.PI * capRadius;

  const isTnVerified = trustnet.verification_status === 'VERIFIED_CURRENT';
  const isTnStale = trustnet.verification_status === 'STALE';

  return (
    <section className="grid gap-3.5 md:grid-cols-2 xl:grid-cols-[1.25fr_1fr_1fr_0.9fr]">
      {/* 1. Department Overview */}
      <div className="lg-hosp-panel flex flex-col justify-between p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-sm font-bold text-[#eaf7fc]">Department Overview</h2>
          <button
            type="button"
            onClick={() => onNavigate('reports')}
            className="inline-flex cursor-pointer items-center gap-1 text-[10px] font-semibold text-[#27e8f2] hover:underline"
          >
            <span>View Analytics</span>
            <ArrowRight className="h-3 w-3" aria-hidden="true" />
          </button>
        </div>

        {deptBars.length === 0 ? (
          <p className="mt-6 text-center text-[11px] text-[#96b3c4]">No departments configured.</p>
        ) : (
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fit,minmax(64px,1fr))]">
            {deptBars.map((d) => {
              const hasBeds = d.total_beds !== null && d.total_beds > 0 && d.available_beds !== null;
              const occPct = hasBeds
                ? Math.round(((d.total_beds! - d.available_beds!) / d.total_beds!) * 100)
                : 0;
              return (
                <div key={d.department_id} className="flex flex-col items-center gap-1.5 text-center">
                  <span className="font-mono text-[10px] font-bold text-[#eaf7fc]">
                    {hasBeds ? `${occPct}%` : '—'}
                  </span>
                  <div className="flex h-[74px] w-7 items-end overflow-hidden rounded-lg bg-[#061a2b] p-0.5">
                    <div
                      className="w-full rounded-md bg-gradient-to-t from-[#00a99d] to-[#27e8f2] transition-all"
                      style={{ height: hasBeds ? `${Math.max(8, occPct)}%` : '6%' }}
                    />
                  </div>
                  <span className="w-full truncate text-[9px] text-[#a9c2d0]" title={d.display_name}>
                    {d.department_code}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 2. Resource & Capability Verification */}
      <div className="lg-hosp-panel flex flex-col justify-between p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-sm font-bold text-[#eaf7fc]">Resource Availability</h2>
          <button
            type="button"
            onClick={() => onNavigate('resources')}
            className="inline-flex cursor-pointer items-center gap-1 text-[10px] font-semibold text-[#27e8f2] hover:underline"
          >
            <span>View All</span>
            <ArrowRight className="h-3 w-3" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-3 flex items-center gap-3.5">
          <div className="relative flex h-[62px] w-[62px] shrink-0 items-center justify-center">
            <svg viewBox="0 0 60 60" className="h-full w-full -rotate-90" aria-hidden="true">
              <circle cx="30" cy="30" r={capRadius} fill="none" stroke="#17445b" strokeWidth="6" />
              <circle
                cx="30"
                cy="30"
                r={capRadius}
                fill="none"
                stroke="#00c99a"
                strokeWidth="6"
                strokeDasharray={`${totalCaps > 0 ? (capPct / 100) * capCirc : 0} ${capCirc}`}
                strokeLinecap="round"
              />
            </svg>
            <span className="absolute font-mono text-xs font-bold text-[#eaf7fc]">
              {totalCaps > 0 ? `${capPct}%` : '—'}
            </span>
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold text-[#eaf7fc]">
              {verifiedCaps} / {totalCaps} Verified Capabilities
            </p>
            <p className="mt-1 text-[10px] leading-relaxed text-[#96b3c4]">
              Live equipment unit counts (ventilators/monitors) require HMIS telemetry integration.
            </p>
          </div>
        </div>
      </div>

      {/* 3. Recent Activity */}
      <div className="lg-hosp-panel flex flex-col p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-sm font-bold text-[#eaf7fc]">Recent Activity</h2>
          <button
            type="button"
            onClick={() => onNavigate('incoming')}
            className="inline-flex cursor-pointer items-center gap-1 text-[10px] font-semibold text-[#27e8f2] hover:underline"
          >
            <span>View All</span>
            <ArrowRight className="h-3 w-3" aria-hidden="true" />
          </button>
        </div>

        {recentActivity.length === 0 ? (
          <p className="mt-4 text-[11px] text-[#96b3c4]">No recent mission events recorded.</p>
        ) : (
          <ul tabIndex={0} aria-label="Recent hospital mission events" className="mt-3 max-h-[190px] space-y-2 overflow-y-auto pr-1">
            {recentActivity.slice(0, 20).map((ev) => (
              <li key={ev.id} className="flex items-start gap-2 text-[11px]">
                <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[#27e8f2]" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="truncate font-semibold text-[#eaf7fc]">
                    {ev.event_type.replaceAll('_', ' ')} •{' '}
                    <span className="font-mono text-[#27e8f2]">{ev.mission_code}</span>
                  </p>
                  <p className="font-mono text-[11px] text-[#96b3c4]">
                    {formatIstTime(ev.event_occurred_at)}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* 4. TRUSTNET Verification */}
      <div className="lg-hosp-panel flex flex-col items-center justify-between p-4 text-center">
        <div className="flex items-center gap-1.5">
          {isTnVerified ? (
            <ShieldCheck className="h-4 w-4 text-[#00c99a]" aria-hidden="true" />
          ) : isTnStale ? (
            <Clock className="h-4 w-4 text-[#ffb547]" aria-hidden="true" />
          ) : (
            <ShieldAlert className="h-4 w-4 text-[#a9c2d0]" aria-hidden="true" />
          )}
          <h2 className="font-display text-xs font-bold text-[#eaf7fc]">TRUSTNET Verification</h2>
        </div>

        <div className="my-2">
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold ${
              isTnVerified
                ? 'border-[#00c99a]/50 bg-[#00c99a]/18 text-[#7ef2d4]'
                : isTnStale
                  ? 'border-[#ffb547]/50 bg-[#ffb547]/18 text-[#ffd38f]'
                  : 'border-[#8495a3]/45 bg-[#8495a3]/18 text-[#d4dfe6]'
            }`}
          >
            {isTnVerified ? <CheckCircle2 className="h-3 w-3" aria-hidden="true" /> : null}
            <span>{trustnet.verification_status}</span>
          </span>
        </div>

        <p className="w-full truncate font-mono text-[9px] text-[#96b3c4]">
          {trustnet.evidence_reference ?? 'No evidence ref recorded'}
        </p>
        <p className="font-mono text-[11px] text-[#96b3c4]">
          {trustnet.verification_timestamp
            ? formatIstDateTime(trustnet.verification_timestamp)
            : 'Never verified'}
        </p>
      </div>
    </section>
  );
}
