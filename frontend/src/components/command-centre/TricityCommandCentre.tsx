import { formatIstDateTime, formatIstTime } from '../../utils/datetime';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  HeartHandshake,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  Truck,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  fetchCommandCentreMapApi,
  fetchCommandCentreOverviewApi,
  type CommandCentreMapData,
  type CommandCentreOverview,
  type GuardSeverity,
} from '../../services/command-centre.service';
import { TricityOperationsMap } from '../map/TricityOperationsMap';
import { DataBarChart } from '../ui/DataBarChart';
import { Mark, MarkerText } from '../ui/kokonut-marker-text';
import { ErrorBanner } from '../ui/ErrorBanner';
import { KpiCard } from '../ui/KpiCard';
import { LoadingState } from '../ui/LoadingState';
import { StatusBadge } from '../ui/StatusBadge';

function severityBadge(severity: GuardSeverity) {
  if (severity === 'CRITICAL_GAP') {
    return (
      <span className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--color-coral)]/50 bg-[var(--color-coral-soft)] px-2 py-0.5 font-mono text-[11px] font-bold text-[var(--color-coral-ink)]">
        <ShieldAlert className="h-3 w-3" aria-hidden="true" />
        CRITICAL_GAP
      </span>
    );
  }
  if (severity === 'WARNING') {
    return (
      <span className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--color-coral)]/40 bg-[var(--color-coral-soft)] px-2 py-0.5 font-mono text-[11px] font-bold text-[var(--color-coral-ink)]">
        <AlertTriangle className="h-3 w-3" aria-hidden="true" />
        WARNING
      </span>
    );
  }
  if (severity === 'ADVISORY') {
    return (
      <span className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--color-amber)]/50 bg-[var(--color-amber-soft)] px-2 py-0.5 font-mono text-[11px] font-bold text-[var(--color-amber-ink)]">
        <AlertTriangle className="h-3 w-3" aria-hidden="true" />
        ADVISORY
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--color-teal)]/40 bg-[var(--color-teal-soft)] px-2 py-0.5 font-mono text-[11px] font-bold text-[var(--color-teal-ink)]">
      <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
      NONE
    </span>
  );
}

interface TricityCommandCentreProps {
  onNavigateSection?: (sectionId: string) => void;
}

export function TricityCommandCentre({ onNavigateSection }: TricityCommandCentreProps) {
  const [overview, setOverview] = useState<CommandCentreOverview | null>(null);
  const [mapData, setMapData] = useState<CommandCentreMapData | null>(null);
  const [selectedZoneCode, setSelectedZoneCode] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [ageSeconds, setAgeSeconds] = useState(0);

  async function loadAll(signal?: AbortSignal) {
    setLoading(true);
    setError(null);
    try {
      const [ov, mp] = await Promise.all([
        fetchCommandCentreOverviewApi(signal),
        fetchCommandCentreMapApi(undefined, signal),
      ]);
      setOverview(ov);
      setMapData(mp);
      setAgeSeconds(0);
    } catch (err) {
      if (signal?.aborted) return;
      setError(err instanceof Error ? err.message : 'Unable to load Command Centre.');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    void loadAll(controller.signal);
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!overview) return;
    const timer = setInterval(() => {
      const elapsed = Math.max(
        0,
        Math.round((Date.now() - new Date(overview.capturedAt).getTime()) / 1000)
      );
      setAgeSeconds(elapsed);
    }, 15_000);
    return () => clearInterval(timer);
  }, [overview]);

  const isStale = ageSeconds >= 60;

  if (loading && !overview) {
    return (
      <section className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5 shadow-[var(--shadow-xs)]">
        <LoadingState label="Loading Tricity Emergency Command Centre..." />
      </section>
    );
  }

  if (error) {
    return (
      <ErrorBanner
        title="Command Centre Unavailable"
        message={error}
        onRetry={() => void loadAll()}
      />
    );
  }

  if (!overview) return null;

  const k = overview.kpis;
  const availableNotVerified = Math.max(
    0,
    k.operationallyAvailableAmbulances - k.verifiedReadyAmbulances
  );

  return (
    <div className="lg-fade-in space-y-5">
      <section
        aria-labelledby="command-centre-heading"
        className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5 shadow-[var(--shadow-xs)]"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-border)] pb-3.5">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="command-centre-heading" className="text-lg font-bold text-[var(--color-navy)]">
                <MarkerText as="span" gap={140}>
                  Tricity Emergency{' '}
                  <Mark type="underline" color="#0d9488" strokeWidth={2.5}>
                    Command Centre
                  </Mark>
                </MarkerText>
              </h2>
              <StatusBadge tone="warning" label="SYNTHETIC DEMO DATA" />
              {isStale ? (
                <StatusBadge tone="alert" label={`STALE SNAPSHOT (${ageSeconds}s old)`} />
              ) : (
                <StatusBadge tone="healthy" label={`Updated ${ageSeconds}s ago`} />
              )}
            </div>
            <p className="mt-1 font-mono text-[11px] text-[var(--color-ink-muted)]">
              Last updated {ageSeconds}s ago ({formatIstTime(overview.capturedAt)}) ·
              Latest DB record:{' '}
              {k.latestDataUpdateAt ? formatIstDateTime(k.latestDataUpdateAt) : 'N/A'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadAll()}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-bg)] px-3 py-1.5 text-xs font-semibold text-[var(--color-navy)] transition-colors hover:border-[var(--color-border-strong)] hover:bg-white"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Refresh KPIs
          </button>
        </div>

        {/* Grouped KPI Hierarchy */}
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <KpiCard
            label="Registered Ambulances"
            value={k.totalRegisteredAmbulances}
            subtext={`${k.operationallyAvailableAmbulances} operationally available`}
            icon={Truck}
            tone="default"
            onClick={() => onNavigateSection?.('fleet')}
          />
          <KpiCard
            label="Verified Ready (TRUSTNET)"
            value={k.verifiedReadyAmbulances}
            subtext={`${k.staleEvidenceAmbulances} stale · ${k.suspendedOrOosAmbulances} susp/OOS`}
            icon={ShieldCheck}
            tone="success"
            onClick={() => onNavigateSection?.('coverage')}
          />
          <KpiCard
            label="Active Missions"
            value={k.activeMissions}
            subtext={`${k.escalatedMissions} escalated · ${k.familySecondReferralRequests} family req`}
            icon={Activity}
            tone={k.escalatedMissions > 0 ? 'critical' : 'info'}
            onClick={() => onNavigateSection?.('active')}
          />
          <KpiCard
            label="Coverage Warnings"
            value={k.districtCoverageWarnings}
            subtext={`${overview.districts.length} active service zones`}
            icon={ShieldAlert}
            tone={k.districtCoverageWarnings > 0 ? 'critical' : 'success'}
            onClick={() => onNavigateSection?.('coverage')}
          />
        </div>

        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <KpiCard
            label="Operationally Available"
            value={k.operationallyAvailableAmbulances}
            icon={Truck}
            tone="info"
            onClick={() => onNavigateSection?.('fleet')}
          />
          <KpiCard
            label="Stale Evidence Units"
            value={k.staleEvidenceAmbulances}
            icon={Clock}
            tone="warning"
            onClick={() => onNavigateSection?.('network')}
          />
          <KpiCard
            label="Suspended / OOS"
            value={k.suspendedOrOosAmbulances}
            icon={ShieldOff}
            tone="critical"
            onClick={() => onNavigateSection?.('network')}
          />
          <KpiCard
            label="Referrals (Pending / Acc)"
            value={`${k.pendingHospitalReferrals} / ${k.acceptedHospitalReferrals}`}
            subtext={`${k.familySecondReferralRequests} open family 2nd-referral`}
            icon={HeartHandshake}
            tone="default"
            onClick={() => onNavigateSection?.('referrals')}
          />
        </div>

        {/* Real DB-Backed Operational Charts */}
        <div className="mt-5 grid gap-4 lg:grid-cols-2">
          <DataBarChart
            title="Fleet Readiness Breakdown"
            subtitle="Live counts from ambulances + TRUSTNET passports"
            unit="units"
            items={[
              { label: 'Verified Ready (Current)', value: k.verifiedReadyAmbulances, tone: 'teal' },
              { label: 'Available (Evidence Pending/Stale)', value: availableNotVerified, tone: 'info' },
              { label: 'Stale Evidence', value: k.staleEvidenceAmbulances, tone: 'amber' },
              { label: 'Suspended / Out of Service', value: k.suspendedOrOosAmbulances, tone: 'coral' },
            ]}
          />
          <DataBarChart
            title="District Verified Eligible vs Reserve"
            subtitle="Verified units compared against minimum reserve requirement"
            items={overview.districts.map((d) => ({
              label: d.zoneName.replace(' [DEMO]', ''),
              value: d.verifiedEligibleCount,
              max: Math.max(d.minReserveUnits, d.registeredCount),
              tone:
                d.guardSeverity === 'CRITICAL_GAP'
                  ? 'coral'
                  : d.guardSeverity === 'WARNING'
                    ? 'amber'
                    : 'teal',
              detail: `min ${d.minReserveUnits} · ${d.guardSeverity}`,
            }))}
          />
        </div>

        {/* District Coverage Guard Table */}
        <div className="mt-5 min-w-0">
          <h3 className="text-sm font-bold text-[var(--color-navy)]">
            District Coverage Guard ({overview.districts.length} Service Zones)
          </h3>
          <MarkerText as="p" gap={140} className="mt-0.5 text-xs text-[var(--color-ink-muted)]">
            Select a zone row to filter the interactive operations map below. Advisory only —{' '}
            <Mark type="underline" color="#0284c7" strokeWidth={2}>
              human dispatchers authorize every assignment
            </Mark>
            .
          </MarkerText>
          <div className="mt-2 max-w-full overflow-x-auto rounded-[var(--radius-md)] border border-[var(--color-border)]">
            <table className="w-full text-left text-xs">
              <thead className="bg-[var(--color-bg)] text-[var(--color-ink-muted)]">
                <tr className="border-b border-[var(--color-border)] font-mono text-[10px] uppercase">
                  <th className="px-3 py-2.5">Zone</th>
                  <th className="px-3 py-2.5">Reg</th>
                  <th className="px-3 py-2.5">Avail</th>
                  <th className="px-3 py-2.5">Committed</th>
                  <th className="px-3 py-2.5">Susp/OOS</th>
                  <th className="px-3 py-2.5">Verified Elig</th>
                  <th className="px-3 py-2.5">Min Reserve</th>
                  <th className="px-3 py-2.5">Severity</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border)]">
                {overview.districts.map((d) => {
                  const isSelected = selectedZoneCode === d.zoneCode;
                  return (
                    <tr
                      key={d.zoneId}
                      onClick={() => setSelectedZoneCode(isSelected ? '' : d.zoneCode)}
                      className={`cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-[var(--color-teal-soft)]/60'
                          : 'hover:bg-[var(--color-bg)]'
                      }`}
                    >
                      <td className="px-3 py-2.5 font-semibold text-[var(--color-navy)]">
                        {d.zoneName}
                        <span className="ml-1.5 font-mono text-[10px] font-normal text-[var(--color-ink-subtle)]">
                          {d.zoneCode}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 font-mono tabular-nums">{d.registeredCount}</td>
                      <td className="px-3 py-2.5 font-mono tabular-nums">{d.operationallyAvailableCount}</td>
                      <td className="px-3 py-2.5 font-mono tabular-nums">{d.committedCount}</td>
                      <td className="px-3 py-2.5 font-mono tabular-nums">{d.suspendedOrOosCount}</td>
                      <td className="px-3 py-2.5 font-mono font-bold tabular-nums">{d.verifiedEligibleCount}</td>
                      <td className="px-3 py-2.5 font-mono tabular-nums">{d.minReserveUnits}</td>
                      <td className="px-3 py-2.5">{severityBadge(d.guardSeverity)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {mapData ? (
        <TricityOperationsMap
          data={mapData}
          selectedZoneCode={selectedZoneCode}
          onZoneChange={setSelectedZoneCode}
          onInspectMission={() => onNavigateSection?.('active')}
        />
      ) : null}
    </div>
  );
}
