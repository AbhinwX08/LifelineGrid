import { Activity, AlertTriangle, Clock, ShieldCheck, Truck, Building2 } from 'lucide-react';
import type { DispatcherSectionId } from './DispatcherSidebar';

interface DispatcherKpiRowProps {
  activeIncidents: number;
  escalatedCount: number;
  availableAmbulances: number;
  totalAmbulances: number;
  verifiedReadyAmbulances: number;
  hospitalsVerified: number;
  hospitalsTotal: number;
  networkHealthLabel: string;
  networkHealthDetail: string;
  networkHealthTone: 'ok' | 'warn' | 'bad';
  onNavigate: (section: DispatcherSectionId) => void;
}

export function DispatcherKpiRow({
  activeIncidents,
  escalatedCount,
  availableAmbulances,
  totalAmbulances,
  verifiedReadyAmbulances,
  hospitalsVerified,
  hospitalsTotal,
  networkHealthLabel,
  networkHealthDetail,
  networkHealthTone,
  onNavigate,
}: DispatcherKpiRowProps) {
  const healthColor =
    networkHealthTone === 'ok'
      ? 'text-[#00c99a]'
      : networkHealthTone === 'warn'
        ? 'text-[#ffb547]'
        : 'text-[#ff4d61]';

  return (
    <section
      aria-label="Key operational metrics"
      className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5"
    >
      {/* 1. Active Incidents */}
      <button
        type="button"
        onClick={() => onNavigate('incidents')}
        className="lg-dispatch-kpi flex cursor-pointer items-center gap-3 p-3.5 text-left"
      >
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#ff4d61]/18 text-[#ff4d61]">
          <AlertTriangle className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="text-[11px] font-medium text-[#a9c2d0]">Active Incidents</p>
          <p className="font-display text-2xl leading-tight font-extrabold text-[#eaf7fc] tabular-nums">
            {activeIncidents}
          </p>
          <p className="truncate font-mono text-[10px] text-[#ff8f9c]">
            {escalatedCount} escalated
          </p>
        </div>
      </button>

      {/* 2. Available Ambulances */}
      <button
        type="button"
        onClick={() => onNavigate('fleet')}
        className="lg-dispatch-kpi flex cursor-pointer items-center gap-3 p-3.5 text-left"
      >
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#00d5e8]/18 text-[#27e8f2]">
          <Truck className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="text-[11px] font-medium text-[#a9c2d0]">Available Ambulances</p>
          <p className="font-display text-2xl leading-tight font-extrabold text-[#eaf7fc] tabular-nums">
            {availableAmbulances} <span className="text-sm font-semibold text-[#96b3c4]">/ {totalAmbulances}</span>
          </p>
          <p className="truncate font-mono text-[10px] text-[#7ef2d4]">
            {verifiedReadyAmbulances} verified ready
          </p>
        </div>
      </button>

      {/* 3. Avg Response Time (truthful — never fabricated!) */}
      <button
        type="button"
        onClick={() => onNavigate('analytics')}
        className="lg-dispatch-kpi flex cursor-pointer items-center gap-3 p-3.5 text-left"
      >
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#35bceb]/18 text-[#35bceb]">
          <Clock className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="text-[11px] font-medium text-[#a9c2d0]">Avg Response Time</p>
          <p className="font-display text-xl leading-tight font-extrabold text-[#eaf7fc]">
            —
          </p>
          <p className="truncate font-mono text-[10px] text-[#96b3c4]">
            Unavailable (sim mode)
          </p>
        </div>
      </button>

      {/* 4. Hospitals Online */}
      <button
        type="button"
        onClick={() => onNavigate('hospitals')}
        className="lg-dispatch-kpi flex cursor-pointer items-center gap-3 p-3.5 text-left"
      >
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#00bfa6]/18 text-[#00c99a]">
          <Building2 className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="text-[11px] font-medium text-[#a9c2d0]">Hospitals Verified</p>
          <p className="font-display text-2xl leading-tight font-extrabold text-[#eaf7fc] tabular-nums">
            {hospitalsVerified} <span className="text-sm font-semibold text-[#96b3c4]">/ {hospitalsTotal}</span>
          </p>
          <p className="truncate font-mono text-[10px] text-[#a9c2d0]">
            Capacity tracked separately
          </p>
        </div>
      </button>

      {/* 5. Network Health */}
      <button
        type="button"
        onClick={() => onNavigate('reports')}
        className="lg-dispatch-kpi flex cursor-pointer items-center gap-3 p-3.5 text-left"
      >
        <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0d2b40] ${healthColor}`}>
          {networkHealthTone === 'ok' ? (
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          ) : (
            <Activity className="h-5 w-5" aria-hidden="true" />
          )}
        </span>
        <div className="min-w-0">
          <p className="text-[11px] font-medium text-[#a9c2d0]">Network Health</p>
          <p className={`font-display text-xl leading-tight font-extrabold ${healthColor}`}>
            {networkHealthLabel}
          </p>
          <p className="truncate font-mono text-[10px] text-[#96b3c4]">
            {networkHealthDetail}
          </p>
        </div>
      </button>
    </section>
  );
}
