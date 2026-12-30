import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Info,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  updateIncidentStatusApi,
  type AdminAlertRow,
  type AdminEcosystemSummary,
  type AdminOperationalIncidentRow,
} from '../../../services/admin.service';
import { formatIstDateTime } from '../../../utils/datetime';
import {
  isIncidentActiveCritical,
  isIncidentResolved,
  normalizeSeverity,
  severityBadgeClasses,
  sortAlertsByPriority,
  sortIncidentsByPriority,
  type CanonicalSeverity,
} from './statusTypes';

interface SecurityTrustPopoverProps {
  id: string;
  trustnet: AdminEcosystemSummary['counts']['trustnet'];
  alerts: ReadonlyArray<AdminAlertRow>;
  incidents: ReadonlyArray<AdminOperationalIncidentRow>;
  incidentsAllowed: boolean;
  onRefreshCore: () => Promise<void> | void;
  onOpenTrustnet: () => void;
  onOpenSecurityEvents: () => void;
  onClose: () => void;
}

function SeverityIcon({ severity }: { severity: CanonicalSeverity }) {
  if (severity === 'CRITICAL') {
    return <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-[#ff9aa6]" aria-hidden="true" />;
  }
  if (severity === 'HIGH') {
    return <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#fed7aa]" aria-hidden="true" />;
  }
  if (severity === 'MEDIUM') {
    return <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#fde68a]" aria-hidden="true" />;
  }
  return <Info className="h-3.5 w-3.5 shrink-0 text-[#9fd8ef]" aria-hidden="true" />;
}

export function SecurityTrustPopover({
  id,
  trustnet,
  alerts,
  incidents,
  incidentsAllowed,
  onRefreshCore,
  onOpenTrustnet,
  onOpenSecurityEvents,
  onClose,
}: SecurityTrustPopoverProps) {
  const [tab, setTab] = useState<'active' | 'history'>('active');
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmResolveId, setConfirmResolveId] = useState<string | null>(null);
  const [resolveNote, setResolveNote] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const sortedAlerts = useMemo(() => sortAlertsByPriority(alerts), [alerts]);
  const { activeIncidents, resolvedIncidents } = useMemo(() => {
    const sorted = sortIncidentsByPriority(incidents);
    return {
      activeIncidents: sorted.filter((i) => !isIncidentResolved(i.incident_status)),
      resolvedIncidents: sorted.filter((i) => isIncidentResolved(i.incident_status)),
    };
  }, [incidents]);

  const handleIncidentAction = async (
    incidentId: string,
    status: 'ACKNOWLEDGED' | 'IN_PROGRESS' | 'RESOLVED',
    note?: string
  ) => {
    if (busyId) return;
    setBusyId(incidentId);
    setActionError(null);
    setActionNotice(null);
    try {
      await updateIncidentStatusApi(incidentId, status, note?.trim() || undefined);
      setConfirmResolveId(null);
      setResolveNote('');
      await onRefreshCore();
      setActionNotice(`Incident updated to ${status}.`);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to update incident status. Previous state kept.'
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div
      id={id}
      role="dialog"
      aria-label="Security and Trust Intelligence panel"
      className="lg-admin-popover-in fixed inset-x-3 bottom-3 z-50 flex max-h-[78vh] flex-col overflow-hidden rounded-2xl border border-[#27e8f2]/35 bg-[#061a2b]/98 shadow-2xl backdrop-blur-xl sm:absolute sm:inset-x-auto sm:top-full sm:bottom-auto sm:left-0 sm:mt-2 sm:w-[440px] sm:max-h-[540px]"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2 border-b border-[#17445b]/80 bg-[#051624]/90 px-4 py-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[#7ef2d4]" aria-hidden="true" />
            <h3 className="font-display text-sm font-bold text-[#eaf7fc]">
              Security &amp; Trust
            </h3>
          </div>
          <p className="mt-0.5 text-[10.5px] text-[#96b3c4]">
            {activeIncidents.length} open incident(s) · {sortedAlerts.length} active alert(s)
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close Security and Trust panel"
          className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-[#17445b] bg-[#092337] text-[#a9c2d0] hover:border-[#27e8f2]/55 hover:text-[#eaf7fc]"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      {/* Compact TRUSTNET Passports summary */}
      <div className="grid grid-cols-4 gap-1.5 border-b border-[#17445b]/70 bg-[#051828]/80 px-3 py-2 text-center font-mono text-[10px]">
        <div className="rounded-lg border border-[#00c99a]/35 bg-[#062d28]/70 px-1.5 py-1">
          <p className="font-bold text-[#7ef2d4]">{trustnet.verified}</p>
          <p className="text-[9px] text-[#9ed9cb]">Verified</p>
        </div>
        <div className="rounded-lg border border-[#ffb547]/35 bg-[#2a2114]/70 px-1.5 py-1">
          <p className="font-bold text-[#ffd38f]">{trustnet.pendingOrUnknown}</p>
          <p className="text-[9px] text-[#e5cfa1]">Pending</p>
        </div>
        <div className="rounded-lg border border-[#41657a] bg-[#0d2b40]/80 px-1.5 py-1">
          <p className="font-bold text-[#c6dce8]">{trustnet.stale}</p>
          <p className="text-[9px] text-[#96b3c4]">Stale</p>
        </div>
        <div className="rounded-lg border border-[#ff4d61]/40 bg-[#2a161c]/75 px-1.5 py-1">
          <p className="font-bold text-[#ff9aa6]">{trustnet.suspended}</p>
          <p className="text-[9px] text-[#f3c3c9]">Susp.</p>
        </div>
      </div>

      {/* Tabs: Active vs History (preserves audit history cleanly) */}
      <div className="flex items-center justify-between gap-2 border-b border-[#17445b]/70 px-3 py-2">
        <div className="inline-flex rounded-lg border border-[#17445b] bg-[#051422] p-0.5 text-[10.5px]" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'active'}
            onClick={() => setTab('active')}
            className={`cursor-pointer rounded-md px-2.5 py-1 font-bold ${
              tab === 'active' ? 'bg-[#0e3f54] text-[#27e8f2]' : 'text-[#96b3c4] hover:text-white'
            }`}
          >
            Active ({activeIncidents.length + sortedAlerts.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'history'}
            onClick={() => setTab('history')}
            className={`cursor-pointer rounded-md px-2.5 py-1 font-bold ${
              tab === 'history' ? 'bg-[#0e3f54] text-[#27e8f2]' : 'text-[#96b3c4] hover:text-white'
            }`}
          >
            Resolved ({resolvedIncidents.length})
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            onClose();
            onOpenTrustnet();
          }}
          className="cursor-pointer text-[10.5px] font-semibold text-[#7ef2d4] hover:underline"
        >
          TRUSTNET →
        </button>
      </div>

      {/* Action feedback banners */}
      {actionError ? (
        <div
          role="alert"
          className="mx-3 mt-2 rounded-lg border border-[#ff4d61]/50 bg-[#2a161c] px-2.5 py-1.5 text-[11px] text-[#fecdd3]"
        >
          {actionError}
        </div>
      ) : null}
      {actionNotice ? (
        <div
          role="status"
          className="mx-3 mt-2 flex items-center gap-1.5 rounded-lg border border-[#00c99a]/40 bg-[#092826] px-2.5 py-1.5 text-[11px] text-[#8ef5d9]"
        >
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{actionNotice}</span>
        </div>
      ) : null}

      {/* Scrollable body */}
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-3 py-2.5">
        {tab === 'history' ? (
          resolvedIncidents.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[#17445b] p-4 text-center text-xs text-[#96b3c4]">
              {incidentsAllowed
                ? 'No resolved incidents recorded in history yet.'
                : 'Incident history requires incident management permission.'}
            </p>
          ) : (
            <ul className="space-y-1.5" aria-label="Resolved incident history">
              {resolvedIncidents.map((inc) => (
                <li
                  key={inc.id}
                  className="rounded-xl border border-[#17445b]/70 bg-[#051422]/90 px-3 py-2 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-[#cde2ed]">{inc.summary}</p>
                      <p className="mt-0.5 font-mono text-[9.5px] text-[#8eb0c3]">
                        {inc.incident_reference ?? inc.source_component} · RESOLVED
                        {inc.resolved_at ? ` · ${formatIstDateTime(inc.resolved_at)}` : ''}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-full border border-[#00c99a]/35 bg-[#00c99a]/15 px-2 py-0.5 font-mono text-[9px] font-bold text-[#7ef2d4]">
                      RESOLVED
                    </span>
                  </div>
                  {inc.resolution_summary ? (
                    <p className="mt-1 text-[10.5px] text-[#9ebcd0]">{inc.resolution_summary}</p>
                  ) : null}
                </li>
              ))}
            </ul>
          )
        ) : (
          <>
            {/* Actionable Operational Incidents */}
            {activeIncidents.length > 0 ? (
              <div className="space-y-1.5">
                <p className="px-0.5 font-mono text-[9.5px] font-bold uppercase tracking-wider text-[#8eb0c3]">
                  Operational Incidents ({activeIncidents.length})
                </p>
                {activeIncidents.map((inc) => {
                  const sev = normalizeSeverity(inc.severity);
                  const isCritActive = isIncidentActiveCritical(inc);
                  const itemKey = `inc-${inc.id}`;
                  const expanded = expandedKey === itemKey;
                  const statusUpper = (inc.incident_status ?? 'OPEN').toUpperCase();
                  const isAck = statusUpper === 'ACKNOWLEDGED';
                  const isBusy = busyId === inc.id;
                  const showingResolve = confirmResolveId === inc.id;

                  return (
                    <div
                      key={inc.id}
                      className={`rounded-xl border px-3 py-2 text-xs ${
                        isCritActive
                          ? 'lg-admin-critical-pulse border-[#ff4d61]/60 bg-[#2a161c]/80'
                          : sev === 'HIGH'
                            ? 'border-[#fb923c]/45 bg-[#261a14]/70'
                            : 'border-[#17445b] bg-[#071f31]/90'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setExpandedKey(expanded ? null : itemKey)}
                        aria-expanded={expanded}
                        className="flex w-full cursor-pointer items-start justify-between gap-2 text-left"
                      >
                        <div className="flex min-w-0 items-start gap-2">
                          <SeverityIcon severity={sev} />
                          <div className="min-w-0">
                            <p className="font-semibold text-[#eaf7fc]">{inc.summary}</p>
                            <p className="mt-0.5 font-mono text-[9.5px] text-[#96b3c4]">
                              {inc.incident_reference ?? inc.source_component} · {statusUpper}
                              {inc.created_at ? ` · ${formatIstDateTime(inc.created_at)}` : ''}
                            </p>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <span
                            className={`rounded-full border px-1.5 py-0.5 font-mono text-[8.5px] font-bold ${severityBadgeClasses(sev)}`}
                          >
                            {sev}
                          </span>
                          {expanded ? (
                            <ChevronUp className="h-3.5 w-3.5 text-[#8eb0c3]" aria-hidden="true" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5 text-[#8eb0c3]" aria-hidden="true" />
                          )}
                        </div>
                      </button>

                      {expanded ? (
                        <div className="mt-2 space-y-2 border-t border-[#17445b]/60 pt-2">
                          <p className="text-[10.5px] text-[#a9c2d0]">
                            Source: <span className="font-mono">{inc.source_component}</span>
                            {inc.related_entity_id
                              ? ` · Entity: ${inc.related_entity_type ?? 'record'} (${inc.related_entity_id})`
                              : ''}
                          </p>
                          {inc.internal_note ? (
                            <p className="text-[10.5px] text-[#cde2ed]">
                              Note: {inc.internal_note}
                            </p>
                          ) : null}

                          {incidentsAllowed ? (
                            showingResolve ? (
                              <div className="space-y-1.5 rounded-lg border border-[#00c99a]/35 bg-[#051422] p-2">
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
                                <div className="flex flex-wrap gap-1.5">
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() =>
                                      void handleIncidentAction(inc.id, 'RESOLVED', resolveNote)
                                    }
                                    className="cursor-pointer rounded-md bg-[#077d73] px-2.5 py-1 text-[10px] font-bold text-white disabled:opacity-60"
                                  >
                                    {isBusy ? 'Saving…' : 'Confirm Resolve'}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => {
                                      setConfirmResolveId(null);
                                      setResolveNote('');
                                    }}
                                    className="cursor-pointer rounded-md border border-[#17445b] px-2.5 py-1 text-[10px] font-semibold text-[#a9c2d0]"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <div className="flex flex-wrap gap-1.5">
                                {!isAck && statusUpper !== 'IN_PROGRESS' ? (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => void handleIncidentAction(inc.id, 'ACKNOWLEDGED')}
                                    className="cursor-pointer rounded-md border border-[#27e8f2]/45 bg-[#09283c] px-2.5 py-1 text-[10px] font-bold text-[#9cf4fa] hover:bg-[#0e3954] disabled:opacity-60"
                                  >
                                    Acknowledge
                                  </button>
                                ) : null}
                                {statusUpper !== 'IN_PROGRESS' ? (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => void handleIncidentAction(inc.id, 'IN_PROGRESS')}
                                    className="cursor-pointer rounded-md border border-[#ffb547]/45 bg-[#2a2114] px-2.5 py-1 text-[10px] font-bold text-[#ffd38f] disabled:opacity-60"
                                  >
                                    Mark In Progress
                                  </button>
                                ) : null}
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => setConfirmResolveId(inc.id)}
                                  className="cursor-pointer rounded-md bg-[#077d73] px-2.5 py-1 text-[10px] font-bold text-white hover:brightness-110 disabled:opacity-60"
                                >
                                  Resolve
                                </button>
                              </div>
                            )
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            ) : null}

            {/* Live Derived System & Trust Alerts */}
            <div className="space-y-1.5">
              <p className="px-0.5 font-mono text-[9.5px] font-bold uppercase tracking-wider text-[#8eb0c3]">
                Live Derived Alerts ({sortedAlerts.length})
              </p>
              {sortedAlerts.length === 0 ? (
                <p className="rounded-xl border border-dashed border-[#17445b] p-3 text-center text-xs text-[#7ef2d4]">
                  No active alerts detected.
                </p>
              ) : (
                sortedAlerts.slice(0, 20).map((al) => {
                  const sev = normalizeSeverity(al.severity);
                  const isCrit = sev === 'CRITICAL';
                  const itemKey = `al-${al.id}`;
                  const expanded = expandedKey === itemKey;
                  const ts = al.createdAt ?? al.detectedAt;

                  return (
                    <div
                      key={al.id}
                      className={`rounded-xl border px-3 py-2 text-xs ${
                        isCrit
                          ? 'lg-admin-critical-pulse border-[#ff4d61]/60 bg-[#2a161c]/80'
                          : sev === 'HIGH'
                            ? 'border-[#fb923c]/40 bg-[#261a14]/65'
                            : sev === 'MEDIUM'
                              ? 'border-[#ffb547]/35 bg-[#2a2114]/45'
                              : 'border-[#17445b]/70 bg-[#071f31]/80'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setExpandedKey(expanded ? null : itemKey)}
                        aria-expanded={expanded}
                        className="flex w-full cursor-pointer items-start justify-between gap-2 text-left"
                      >
                        <div className="flex min-w-0 items-start gap-2">
                          <SeverityIcon severity={sev} />
                          <div className="min-w-0">
                            <p className="font-medium text-[#eaf7fc]">{al.title}</p>
                            <p className="mt-0.5 font-mono text-[9.5px] text-[#8eb0c3]">
                              {al.source}
                              {al.entityRef ? ` · ${al.entityRef}` : ''}
                              {ts ? ` · ${formatIstDateTime(ts)}` : ''}
                            </p>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <span
                            className={`rounded-full border px-1.5 py-0.5 font-mono text-[8.5px] font-bold ${severityBadgeClasses(sev)}`}
                          >
                            {sev}
                          </span>
                          {expanded ? (
                            <ChevronUp className="h-3.5 w-3.5 text-[#8eb0c3]" aria-hidden="true" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5 text-[#8eb0c3]" aria-hidden="true" />
                          )}
                        </div>
                      </button>

                      {expanded ? (
                        <div className="mt-2 border-t border-[#17445b]/60 pt-2 text-[10.5px] text-[#a9c2d0]">
                          <p>
                            <span className="font-semibold text-[#cde2ed]">Recommended:</span>{' '}
                            {al.recommendedAction}
                          </p>
                          <p className="mt-1 font-mono text-[9.5px] text-[#8eb0c3]">
                            Condition clears automatically once the underlying record is resolved.
                          </p>
                        </div>
                      ) : null}
                    </div>
                  );
                })
              )}
              {sortedAlerts.length > 20 ? (
                <p className="px-1 text-center font-mono text-[10px] text-[#8eb0c3]">
                  Showing top 20 of {sortedAlerts.length} prioritised alerts.
                </p>
              ) : null}
            </div>
          </>
        )}
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between gap-2 border-t border-[#17445b]/80 bg-[#051624]/95 px-4 py-2.5 text-[10.5px]">
        <span className="font-mono text-[9.5px] text-[#8eb0c3]">
          Ack ≠ Resolved · Audit preserved
        </span>
        <button
          type="button"
          onClick={() => {
            onClose();
            onOpenSecurityEvents();
          }}
          className="inline-flex cursor-pointer items-center gap-1 font-semibold text-[#27e8f2] hover:underline"
        >
          <span>Full Security Console</span>
          <ArrowRight className="h-3 w-3" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
