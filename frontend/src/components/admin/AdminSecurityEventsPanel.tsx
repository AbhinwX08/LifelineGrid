import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Info,
  ShieldAlert,
} from 'lucide-react';
import type {
  AdminAlertRow,
  AdminOperationalIncidentRow,
} from '../../services/admin.service';
import { formatIstDateTime } from '../../utils/datetime';
import {
  AnimatedManagementCard,
  type ManagementCardVariant,
} from '../ui/animated-management-card';
import { MetallicButton } from '../ui/button-metallic';
import { EmbossedSearch } from '../ui/embossed-search';
import {
  isIncidentActiveCritical,
  isIncidentResolved,
  normalizeSeverity,
  sortAlertsByPriority,
  sortIncidentsByPriority,
  type CanonicalSeverity,
} from './status-centre/statusTypes';

interface AdminSecurityEventsPanelProps {
  alerts: AdminAlertRow[];
  incidents: AdminOperationalIncidentRow[];
  onUpdateIncident: (
    id: string,
    status: 'ACKNOWLEDGED' | 'IN_PROGRESS' | 'RESOLVED',
    note?: string
  ) => Promise<void>;
}

function severityToCardVariant(sev: CanonicalSeverity): ManagementCardVariant {
  if (sev === 'CRITICAL') return 'coral';
  if (sev === 'HIGH') return 'amber';
  if (sev === 'MEDIUM') return 'amber';
  return 'slate';
}

function SeverityIcon({ severity }: { severity: CanonicalSeverity }) {
  if (severity === 'CRITICAL') return <ShieldAlert className="h-4.5 w-4.5" />;
  if (severity === 'HIGH' || severity === 'MEDIUM') return <AlertTriangle className="h-4.5 w-4.5" />;
  return <Info className="h-4.5 w-4.5" />;
}

export function AdminSecurityEventsPanel({
  alerts,
  incidents,
  onUpdateIncident,
}: AdminSecurityEventsPanelProps) {
  const [query, setQuery] = useState('');
  const [severityFilter, setSeverityFilter] = useState<'ALL' | CanonicalSeverity>('ALL');
  const [lifecycleFilter, setLifecycleFilter] = useState<'ALL' | 'OPEN' | 'RESOLVED'>('ALL');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmResolveId, setConfirmResolveId] = useState<string | null>(null);
  const [resolveNote, setResolveNote] = useState('');

  const filteredIncidents = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sortIncidentsByPriority(incidents).filter((inc) => {
      const sev = normalizeSeverity(inc.severity);
      if (severityFilter !== 'ALL' && sev !== severityFilter) return false;
      const resolved = isIncidentResolved(inc.incident_status);
      if (lifecycleFilter === 'OPEN' && resolved) return false;
      if (lifecycleFilter === 'RESOLVED' && !resolved) return false;
      if (!q) return true;
      return `${inc.summary} ${inc.incident_reference ?? ''} ${inc.source_component} ${inc.incident_status} ${inc.severity}`
        .toLowerCase()
        .includes(q);
    });
  }, [incidents, query, severityFilter, lifecycleFilter]);

  const filteredAlerts = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sortAlertsByPriority(alerts).filter((al) => {
      const sev = normalizeSeverity(al.severity);
      if (severityFilter !== 'ALL' && sev !== severityFilter) return false;
      if (lifecycleFilter === 'RESOLVED') return false;
      if (!q) return true;
      return `${al.title} ${al.source} ${al.severity} ${al.recommendedAction} ${al.entityRef ?? ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [alerts, query, severityFilter, lifecycleFilter]);

  const handleAction = async (
    id: string,
    status: 'ACKNOWLEDGED' | 'IN_PROGRESS' | 'RESOLVED',
    note?: string
  ) => {
    if (busyId) return;
    setBusyId(id);
    try {
      await onUpdateIncident(id, status, note);
      setConfirmResolveId(null);
      setResolveNote('');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Unified Filter Bar */}
      <section className="lg-admin-panel space-y-3 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#17445b]/80 pb-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#ff4d61]/45 bg-[#2c121b] text-[#ff9aa6]">
              <ShieldAlert className="h-4.5 w-4.5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="font-display text-base font-bold text-[#eaf7fc]">
                Active Alerts ({alerts.length}) &amp; Operational Incidents ({incidents.length})
              </h2>
              <p className="text-xs text-[#96b3c4]">
                Operational incident tickets and live derived alerts remain separate. Acknowledgement never marks an incident resolved.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by lifecycle">
            {(
              [
                ['ALL', 'All Lifecycle'],
                ['OPEN', 'Active / Open'],
                ['RESOLVED', 'Resolved History'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                aria-pressed={lifecycleFilter === val}
                onClick={() => setLifecycleFilter(val)}
                className={`cursor-pointer rounded-full border px-2.5 py-1 font-mono text-[10px] font-bold ${
                  lifecycleFilter === val
                    ? 'border-[#27e8f2]/60 bg-[#0e3f54] text-[#27e8f2]'
                    : 'border-[#17445b] bg-[#061c2c] text-[#96b3c4] hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <EmbossedSearch
            value={query}
            onQueryChange={setQuery}
            onSearch={setQuery}
            onOpenChange={(open) => {
              if (!open && query.trim()) setQuery('');
            }}
            placeholder="Search alerts or incidents…"
            label="Search alerts or incidents"
            className="[--diameter:40px] [--expanded-width:400px]"
          />

          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by severity">
            {(['ALL', 'CRITICAL', 'HIGH', 'MEDIUM', 'LOW'] as const).map((sev) => (
              <button
                key={sev}
                type="button"
                aria-pressed={severityFilter === sev}
                onClick={() => setSeverityFilter(sev)}
                className={`cursor-pointer rounded-full border px-2.5 py-1 font-mono text-[10px] font-bold ${
                  severityFilter === sev
                    ? 'border-[#27e8f2]/60 bg-[#0e3f54] text-[#27e8f2]'
                    : 'border-[#17445b] bg-[#061c2c] text-[#96b3c4] hover:text-white'
                }`}
              >
                {sev}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Section 1: Operational Incidents (Actionable Backend Tickets) */}
      <section className="space-y-3">
        <h3 className="px-1 font-mono text-[10.5px] font-bold uppercase tracking-wider text-[#9ebcd0]">
          Operational Incidents ({filteredIncidents.length})
        </h3>
        {filteredIncidents.length === 0 ? (
          <div className="lg-admin-panel p-6 text-center text-xs text-[#96b3c4]">
            {incidents.length === 0
              ? 'No formal incident tickets recorded yet.'
              : 'No operational incidents match the current filters.'}
          </div>
        ) : (
          <div
            className="grid items-start gap-4 sm:grid-cols-2 xl:grid-cols-3"
            style={{ perspective: '1200px' }}
          >
            {filteredIncidents.map((inc) => {
              const sev = normalizeSeverity(inc.severity);
              const isCritActive = isIncidentActiveCritical(inc);
              const statusUpper = (inc.incident_status ?? 'OPEN').toUpperCase();
              const resolved = isIncidentResolved(statusUpper);
              const isBusy = busyId === inc.id;
              const showingResolve = confirmResolveId === inc.id;

              return (
                <AnimatedManagementCard
                  key={inc.id}
                  category={`Incident · ${sev}`}
                  title={inc.summary}
                  subtitle={inc.incident_reference ?? inc.source_component}
                  leading={<SeverityIcon severity={sev} />}
                  statusLabel={statusUpper}
                  variant={resolved ? 'emerald' : severityToCardVariant(sev)}
                  className={isCritActive ? 'lg-admin-critical-pulse' : undefined}
                  metadata={[
                    { label: 'Source', value: inc.source_component, mono: true },
                    { label: 'Severity', value: sev, mono: true },
                  ]}
                  footerText={
                    inc.resolved_at
                      ? `Resolved ${formatIstDateTime(inc.resolved_at)}`
                      : inc.created_at
                        ? `Logged ${formatIstDateTime(inc.created_at)}`
                        : `Status: ${statusUpper}`
                  }
                  details={
                    <div className="space-y-1.5">
                      {inc.related_entity_id ? (
                        <p>
                          <span className="font-mono text-[#8eb0c3]">Entity:</span>{' '}
                          {inc.related_entity_type ?? 'record'} ({inc.related_entity_id})
                        </p>
                      ) : null}
                      {inc.internal_note ? (
                        <p>
                          <span className="font-mono text-[#8eb0c3]">Note:</span>{' '}
                          {inc.internal_note}
                        </p>
                      ) : null}
                      {inc.resolution_summary ? (
                        <p className="text-[#7ef2d4]">
                          <span className="font-mono text-[#8eb0c3]">Resolution:</span>{' '}
                          {inc.resolution_summary}
                        </p>
                      ) : null}
                    </div>
                  }
                  actions={
                    resolved ? (
                      <span className="inline-flex items-center gap-1 font-mono text-[10px] font-bold text-[#7ef2d4]">
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                        Audit preserved
                      </span>
                    ) : showingResolve ? (
                      <div className="w-full space-y-1.5 rounded-lg border border-[#00c99a]/35 bg-[#041422] p-2">
                        <label className="block text-[10px] font-semibold text-[#cde2ed]">
                          Resolution summary (optional)
                          <input
                            type="text"
                            value={resolveNote}
                            onChange={(e) => setResolveNote(e.target.value)}
                            placeholder="Describe verification or fix…"
                            className="mt-1 w-full rounded-md border border-[#17445b] bg-[#061c2c] px-2 py-1 text-[11px] text-[#eaf7fc]"
                          />
                        </label>
                        <div className="flex gap-1.5">
                          <MetallicButton
                            size="xs"
                            tone="teal"
                            disabled={isBusy}
                            onClick={() =>
                              void handleAction(inc.id, 'RESOLVED', resolveNote.trim() || undefined)
                            }
                          >
                            {isBusy ? 'Saving…' : 'Confirm Resolve'}
                          </MetallicButton>
                          <MetallicButton
                            size="xs"
                            tone="silver"
                            disabled={isBusy}
                            onClick={() => {
                              setConfirmResolveId(null);
                              setResolveNote('');
                            }}
                          >
                            Cancel
                          </MetallicButton>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {statusUpper !== 'ACKNOWLEDGED' && statusUpper !== 'IN_PROGRESS' ? (
                          <MetallicButton
                            size="xs"
                            tone="silver"
                            disabled={isBusy}
                            onClick={() => void handleAction(inc.id, 'ACKNOWLEDGED')}
                          >
                            Acknowledge
                          </MetallicButton>
                        ) : null}
                        {statusUpper !== 'IN_PROGRESS' ? (
                          <MetallicButton
                            size="xs"
                            tone="amber"
                            disabled={isBusy}
                            onClick={() => void handleAction(inc.id, 'IN_PROGRESS')}
                          >
                            <Clock className="h-3 w-3" aria-hidden="true" />
                            <span>In Progress</span>
                          </MetallicButton>
                        ) : null}
                        <MetallicButton
                          size="xs"
                          tone="teal"
                          disabled={isBusy}
                          onClick={() => setConfirmResolveId(inc.id)}
                        >
                          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                          <span>Resolve</span>
                        </MetallicButton>
                      </div>
                    )
                  }
                />
              );
            })}
          </div>
        )}
      </section>

      {/* Section 2: Live Derived System & Trust Alerts (Read-Only Conditions) */}
      <section className="space-y-3">
        <h3 className="px-1 font-mono text-[10.5px] font-bold uppercase tracking-wider text-[#9ebcd0]">
          Live Derived Alerts ({filteredAlerts.length})
        </h3>
        {filteredAlerts.length === 0 ? (
          <div className="lg-admin-panel p-6 text-center text-xs text-[#96b3c4]">
            {lifecycleFilter === 'RESOLVED'
              ? 'Derived alerts represent live open conditions only.'
              : 'No active alerts match the current filters.'}
          </div>
        ) : (
          <div
            className="grid items-start gap-4 sm:grid-cols-2 xl:grid-cols-3"
            style={{ perspective: '1200px' }}
          >
            {filteredAlerts.map((al) => {
              const sev = normalizeSeverity(al.severity);
              const ts = al.createdAt ?? al.detectedAt;

              return (
                <AnimatedManagementCard
                  key={al.id}
                  category={`Alert · ${al.source}`}
                  title={al.title}
                  subtitle={al.entityRef ?? al.source}
                  leading={<SeverityIcon severity={sev} />}
                  statusLabel={sev}
                  variant={severityToCardVariant(sev)}
                  className={sev === 'CRITICAL' ? 'lg-admin-critical-pulse' : undefined}
                  metadata={[
                    { label: 'Source', value: al.source, mono: true },
                    { label: 'Lifecycle', value: al.status ?? 'OPEN', mono: true },
                  ]}
                  footerText={ts ? `Detected ${formatIstDateTime(ts)}` : 'Live derived condition'}
                  details={
                    <div className="space-y-1">
                      <p>
                        <span className="font-mono text-[#8eb0c3]">Recommended Action:</span>{' '}
                        {al.recommendedAction}
                      </p>
                      <p className="text-[10px] text-[#8eb0c3]">
                        Derived directly from live database state; clears automatically once the underlying record is resolved.
                      </p>
                    </div>
                  }
                />
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
