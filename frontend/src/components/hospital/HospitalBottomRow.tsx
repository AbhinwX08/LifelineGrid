import { ArrowRight, CheckCircle2, Clock, ShieldAlert, ShieldCheck } from 'lucide-react';
import { formatIstDateTime } from '../../utils/datetime';
import type {
  HospitalActivityRow,
  HospitalCapabilityRow,
  HospitalDepartmentCapacity,
  HospitalServiceRow,
} from '../../services/hospital-ops.service';
import type { HospitalSectionId } from './HospitalSidebar';
import { HospitalRecentActivityCard } from './HospitalRecentActivityCard';
import { HospitalResourceAvailabilityCard } from './HospitalResourceAvailabilityCard';
import {
  formatDepartmentDisplayName,
  formatDepartmentShortLabel,
  isCapacitySnapshotStale,
} from './hospitalFormatters';

interface HospitalBottomRowProps {
  departments: HospitalDepartmentCapacity[];
  capabilities: HospitalCapabilityRow[];
  services?: HospitalServiceRow[];
  recentActivity: HospitalActivityRow[];
  loadError?: string | null;
  trustnet: {
    verification_status: string;
    evidence_reference: string | null;
    verification_timestamp: string | null;
    expiry_timestamp?: string | null;
    verification_method?: string | null;
  };
  onNavigate: (section: HospitalSectionId) => void;
  onSelectDepartment?: (departmentId: string) => void;
  onOpenTrustnet?: () => void;
}

export function HospitalBottomRow({
  departments,
  capabilities,
  services = [],
  recentActivity,
  loadError = null,
  trustnet,
  onNavigate,
  onSelectDepartment,
  onOpenTrustnet,
}: HospitalBottomRowProps) {
  const deptBars = departments;
  const isTnVerified = trustnet.verification_status === 'VERIFIED_CURRENT';
  const isTnStale = trustnet.verification_status === 'STALE';

  return (
    <section
      aria-label="Hospital department, resource, activity, and verification summary"
      className="grid min-w-0 gap-3.5 md:grid-cols-2 xl:grid-cols-[1.15fr_1.15fr_1.15fr_0.85fr]"
    >
      {/* 1. Department Overview (min-w-0 prevents 360px grid track overflow) */}
      <div className="lg-hosp-panel flex min-w-0 flex-col justify-between p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-sm font-bold text-[#eaf7fc]">Department Overview</h2>
          <button
            type="button"
            onClick={() => onNavigate('reports')}
            className="inline-flex shrink-0 cursor-pointer items-center gap-1 text-[10px] font-semibold text-[#27e8f2] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27e8f2]"
          >
            <span>View Analytics</span>
            <ArrowRight className="h-3 w-3" aria-hidden="true" />
          </button>
        </div>

        {deptBars.length === 0 ? (
          <p className="mt-6 text-center text-[11px] text-[#96b3c4]">No departments configured.</p>
        ) : (
          <div className="mt-4 grid min-w-0 grid-cols-3 gap-2 sm:grid-cols-5 md:grid-cols-3 lg:grid-cols-5">
            {deptBars.map((d) => {
              const hasBeds = d.total_beds !== null && d.total_beds > 0 && d.available_beds !== null;
              const occPct = hasBeds
                ? Math.round(((d.total_beds! - d.available_beds!) / d.total_beds!) * 100)
                : 0;
              return (
                <button
                  key={d.department_id}
                  type="button"
                  onClick={() => onSelectDepartment?.(d.department_id)}
                  title={`${formatDepartmentDisplayName(d.department_code, d.display_name)} (${d.department_code}) — click to inspect`}
                  className="group flex min-w-0 cursor-pointer flex-col items-center gap-1.5 rounded-lg p-1 text-center transition-colors hover:bg-[#08263b] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27e8f2]"
                >
                  <span className="font-mono text-[10px] font-bold text-[#eaf7fc]">
                    {hasBeds ? `${occPct}%` : '—'}
                  </span>
                  <div className="flex h-[72px] w-6 items-end overflow-hidden rounded-lg bg-[#061a2b] p-0.5 sm:w-7">
                    <div
                      className="w-full rounded-md bg-gradient-to-t from-[#00a99d] to-[#27e8f2] transition-all group-hover:brightness-115"
                      style={{ height: hasBeds ? `${Math.max(8, occPct)}%` : '6%' }}
                    />
                  </div>
                  <span className="w-full truncate text-[9px] font-semibold text-[#a9c2d0] group-hover:text-[#7ef2f7]">
                    {formatDepartmentShortLabel(d.department_code)}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* 2. Phase 05 Redesigned Resource Availability */}
      <HospitalResourceAvailabilityCard
        departments={departments}
        capabilities={capabilities}
        services={services}
        loadError={loadError}
        onSelectDepartment={onSelectDepartment}
        onOpenFullResources={() => onNavigate('resources')}
      />

      {/* 3. Phase 05 Restructured Recent Activity */}
      <HospitalRecentActivityCard
        recentActivity={recentActivity}
        loadError={loadError}
        onOpenIncoming={() => onNavigate('incoming')}
      />

      {/* 4. Interactive TRUSTNET Verification & Provenance Trigger */}
      {(() => {
        const tnExpired = isCapacitySnapshotStale(trustnet.expiry_timestamp);
        return (
          <button
            type="button"
            onClick={onOpenTrustnet}
            aria-label="Open TRUSTNET verification and provenance details"
            className="lg-hosp-panel group flex min-w-0 cursor-pointer flex-col items-center justify-between p-4 text-center transition-colors hover:border-[#27e8f2]/70 hover:bg-[#08263b] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27e8f2]"
          >
            <div className="flex items-center gap-1.5">
              {tnExpired ? (
                <ShieldAlert className="h-4 w-4 shrink-0 text-[#ffb547]" aria-hidden="true" />
              ) : isTnVerified ? (
                <ShieldCheck className="h-4 w-4 shrink-0 text-[#00c99a]" aria-hidden="true" />
              ) : isTnStale ? (
                <Clock className="h-4 w-4 shrink-0 text-[#ffb547]" aria-hidden="true" />
              ) : (
                <ShieldAlert className="h-4 w-4 shrink-0 text-[#a9c2d0]" aria-hidden="true" />
              )}
              <h2 className="font-display text-xs font-bold text-[#eaf7fc]">TRUSTNET Verification</h2>
            </div>

            <div className="my-2 flex flex-wrap items-center justify-center gap-1.5">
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
              {tnExpired ? (
                <span className="rounded-full border border-[#ffb547]/50 bg-[#ffb547]/15 px-2 py-0.5 font-mono text-[9px] font-bold text-[#ffd38f]">
                  EXPIRED
                </span>
              ) : null}
            </div>

            <p className="w-full truncate font-mono text-[9px] text-[#96b3c4]">
              {trustnet.evidence_reference ?? trustnet.verification_method ?? 'No evidence ref recorded'}
            </p>
            <p className="font-mono text-[10px] text-[#7ef2f7] group-hover:underline">
              {trustnet.verification_timestamp
                ? formatIstDateTime(trustnet.verification_timestamp)
                : 'Never verified'}{' '}
              →
            </p>
          </button>
        );
      })()}
    </section>
  );
}
