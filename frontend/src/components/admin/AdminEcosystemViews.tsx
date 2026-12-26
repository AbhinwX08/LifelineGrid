import { useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Download,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import {
  decideOrgVerificationApi,
  exportAuditCsvApi,
  fetchAdminAmbulancesApi,
  fetchAdminCliniciansApi,
  fetchAdminDispatchersApi,
  fetchAdminHospitalsApi,
  fetchAdminIncidentsApi,
  fetchAdminPatientServicesApi,
  fetchAdminRolesMatrixApi,
  fetchAdminTrustnetEvidenceApi,
  fetchAdminUsersApi,
  searchAuditLogsApi,
  updateIncidentStatusApi,
  type AdminAlertRow,
  type AdminAnalyticsPayload,
  type AdminAuditEventRow,
  type AdminOrgRow,
  type AdminServiceHealthRow,
} from '../../services/admin.service';
import { ApiClientError, triggerBlobDownload } from '../../services/http-client';
import type { AdminSectionId } from './AdminSidebar';

interface AdminEcosystemViewsProps {
  section: Exclude<AdminSectionId, 'overview'>;
  organizations: AdminOrgRow[];
  services: AdminServiceHealthRow[];
  alerts: AdminAlertRow[];
  analytics: AdminAnalyticsPayload;
  onRefreshCore: () => void;
}

function TableCard({
  title,
  subtitle,
  rows,
  columns,
}: {
  title: string;
  subtitle?: string;
  rows: Array<Record<string, unknown>>;
  columns: ReadonlyArray<{ key: string; label: string }>;
}) {
  return (
    <section className="lg-admin-panel p-5">
      <div className="border-b border-[#17445b]/80 pb-3">
        <h2 className="font-display text-base font-bold text-[#eaf7fc]">
          {title} ({rows.length})
        </h2>
        {subtitle ? <p className="mt-0.5 text-xs text-[#96b3c4]">{subtitle}</p> : null}
      </div>
      {rows.length === 0 ? (
        <p className="mt-4 text-xs text-[#96b3c4]">No records available in this view.</p>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-xs">
            <thead>
              <tr className="border-b border-[#17445b] font-mono text-[10px] uppercase text-[#96b3c4]">
                {columns.map((c) => (
                  <th key={c.key} className="py-2 pr-4">
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#17445b]/60">
              {rows.map((r, i) => (
                <tr key={String(r['id'] ?? i)} className="hover:bg-[#0d2b40]/50">
                  {columns.map((c) => {
                    const v = r[c.key];
                    const txt = Array.isArray(v)
                      ? v.join(', ')
                      : v === null || v === undefined
                        ? '—'
                        : String(v).replace(/\s*\[DEMO\]/gi, '');
                    return (
                      <td key={c.key} className="max-w-[240px] truncate py-2.5 pr-4 text-[#d6eaf5]">
                        {txt}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export function AdminEcosystemViews({
  section,
  organizations,
  services,
  alerts,
  analytics,
  onRefreshCore,
}: AdminEcosystemViewsProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [users, setUsers] = useState<Array<Record<string, unknown>>>([]);
  const [userSearch, setUserSearch] = useState('');
  const [rolesData, setRolesData] = useState<Awaited<ReturnType<typeof fetchAdminRolesMatrixApi>>['data'] | null>(null);
  const [hospitals, setHospitals] = useState<Array<Record<string, unknown>>>([]);
  const [ambulances, setAmbulances] = useState<Array<Record<string, unknown>>>([]);
  const [clinicians, setClinicians] = useState<Array<Record<string, unknown>>>([]);
  const [dispatchers, setDispatchers] = useState<Array<Record<string, unknown>>>([]);
  const [patientAgg, setPatientAgg] = useState<Awaited<ReturnType<typeof fetchAdminPatientServicesApi>>['data'] | null>(null);
  const [evidence, setEvidence] = useState<Array<Record<string, unknown>>>([]);
  const [incidents, setIncidents] = useState<Array<Record<string, unknown>>>([]);
  const [auditLogs, setAuditLogs] = useState<AdminAuditEventRow[]>([]);
  const [auditFilter, setAuditFilter] = useState('');
  const [exportingCsv, setExportingCsv] = useState(false);

  useEffect(() => {
    setError(null);
    setFeedback(null);
    setLoading(true);

    const run = async () => {
      try {
        if (section === 'users' || section === 'access') {
          const r = await fetchAdminUsersApi(userSearch);
          setUsers(r.data.users);
        } else if (section === 'roles') {
          const r = await fetchAdminRolesMatrixApi();
          setRolesData(r.data);
        } else if (section === 'hospitals') {
          const r = await fetchAdminHospitalsApi();
          setHospitals(r.data.hospitals);
        } else if (section === 'ambulances') {
          const r = await fetchAdminAmbulancesApi();
          setAmbulances(r.data.ambulances);
        } else if (section === 'clinicians') {
          const r = await fetchAdminCliniciansApi();
          setClinicians(r.data.clinicians);
        } else if (section === 'dispatchers') {
          const r = await fetchAdminDispatchersApi();
          setDispatchers(r.data.dispatchers);
        } else if (section === 'patient-services') {
          const r = await fetchAdminPatientServicesApi();
          setPatientAgg(r.data);
        } else if (section === 'trustnet') {
          const r = await fetchAdminTrustnetEvidenceApi();
          setEvidence(r.data.evidence);
        } else if (section === 'security-events') {
          const r = await fetchAdminIncidentsApi();
          setIncidents(r.data.incidents);
        } else if (section === 'audit-logs') {
          const r = await searchAuditLogsApi(auditFilter);
          setAuditLogs(r.data.events);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load section data.');
      } finally {
        setLoading(false);
      }
    };

    void run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [section]);

  async function handleOrgDecision(orgId: string, decision: 'VERIFIED' | 'SUSPENDED' | 'NEEDS_INFORMATION') {
    setError(null);
    setFeedback(null);
    try {
      await decideOrgVerificationApi(orgId, decision);
      setFeedback(`Organization updated to ${decision}.`);
      onRefreshCore();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update organization.');
    }
  }

  async function handleIncident(id: string, status: 'ACKNOWLEDGED' | 'IN_PROGRESS' | 'RESOLVED') {
    setError(null);
    setFeedback(null);
    try {
      await updateIncidentStatusApi(id, status);
      setFeedback(`Incident status updated to ${status}.`);
      const r = await fetchAdminIncidentsApi();
      setIncidents(r.data.incidents);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update incident.');
    }
  }

  async function handleExportAuditCsv() {
    if (exportingCsv) return;
    setError(null);
    setFeedback(null);
    setExportingCsv(true);
    try {
      const result = await exportAuditCsvApi({ action: auditFilter });
      const filename = result.filename || 'lifeline-audit-redacted.csv';
      triggerBlobDownload(result.blob, filename);
      setFeedback(`Exported ${filename}.`);
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.statusCode === 401) {
          setError('Your session has expired or you are not signed in. Please sign in again to export audit logs.');
        } else if (err.statusCode === 403) {
          setError('You are not authorized to export audit logs.');
        } else if (err.code === 'NETWORK_ERROR') {
          setError('Network error while exporting audit logs. Check your connection and try again.');
        } else if (err.code === 'EMPTY_RESPONSE') {
          setError('The audit export response was empty. Please try again.');
        } else if (err.code === 'INVALID_RESPONSE') {
          setError('The server returned an invalid CSV response. Please try again.');
        } else if (err.statusCode >= 500) {
          setError('The server is temporarily unavailable. Please try again.');
        } else {
          setError(err.message || 'Unable to export audit logs. Please try again.');
        }
      } else {
        setError('Unable to export audit logs. Please try again.');
      }
    } finally {
      setExportingCsv(false);
    }
  }

  if (loading) {
    return (
      <div className="lg-admin-panel p-8 text-center text-xs text-[#96b3c4]">
        Loading authorized Admin records…
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {error ? (
        <div role="alert" className="rounded-xl border border-[#ff4d61]/45 bg-[#ff4d61]/15 p-3 text-xs text-[#fecdd3]">
          {error}
        </div>
      ) : null}
      {feedback ? (
        <div role="status" className="rounded-xl border border-[#00c99a]/45 bg-[#00c99a]/15 p-3 text-xs text-[#99f6e4]">
          {feedback}
        </div>
      ) : null}

      {section === 'users' || section === 'access' ? (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              placeholder="Search users by name or email…"
              className="min-w-[220px] flex-1 rounded-xl border border-[#17445b] bg-[#061c2c] px-3 py-2 text-xs text-[#eaf7fc]"
            />
            <button
              type="button"
              onClick={() => {
                void fetchAdminUsersApi(userSearch).then((r) => setUsers(r.data.users));
              }}
              className="cursor-pointer rounded-xl bg-[#077d73] px-4 py-2 text-xs font-bold text-white"
            >
              Search
            </button>
          </div>
          <TableCard
            title={section === 'access' ? 'Access Management — Active Accounts' : 'User Management'}
            subtitle="Passwords, hashes, and credentials are never exposed in Admin responses."
            rows={users}
            columns={[
              { key: 'display_name', label: 'Name' },
              { key: 'email', label: 'Account Email' },
              { key: 'roles', label: 'Roles' },
              { key: 'organizations', label: 'Organization' },
              { key: 'status', label: 'Status' },
            ]}
          />
        </div>
      ) : section === 'roles' && rolesData ? (
        <div className="space-y-4">
          <div className="rounded-xl border border-[#ffb547]/45 bg-[#2a2114]/60 p-3 text-xs text-[#fde68a]">
            <strong>Permission Naming Audit:</strong> {rolesData.permissionNamingAudit.note}
          </div>
          <TableCard
            title="RBAC Roles"
            rows={rolesData.roles.map((r) => ({
              ...r,
              users: rolesData.userCounts.find((u) => u.role_code === r.code)?.user_count ?? 0,
              permCount: rolesData.mappings.filter((m) => m.role_code === r.code).length,
            }))}
            columns={[
              { key: 'code', label: 'Role Code' },
              { key: 'name', label: 'Display Name' },
              { key: 'dashboard_scope', label: 'Workspace Scope' },
              { key: 'users', label: 'Users' },
              { key: 'permCount', label: 'Permissions' },
            ]}
          />
        </div>
      ) : section === 'hospitals' ? (
        <TableCard
          title="Hospital Management"
          subtitle="Reported capacity is distinguished from verified confirmation status."
          rows={hospitals}
          columns={[
            { key: 'facility_code', label: 'Code' },
            { key: 'name', label: 'Hospital' },
            { key: 'operating_status', label: 'Operating' },
            { key: 'trustnet_status', label: 'TRUSTNET' },
            { key: 'reported_available_beds', label: 'Rep. Avail' },
            { key: 'reported_total_beds', label: 'Rep. Total' },
          ]}
        />
      ) : section === 'ambulances' ? (
        <TableCard
          title="Ambulance Network"
          subtitle="Location provenance is stored/simulated only — live GPS AVL hardware is not connected."
          rows={ambulances}
          columns={[
            { key: 'vehicle_code', label: 'Unit' },
            { key: 'type_code', label: 'Type' },
            { key: 'operator_name', label: 'Operator' },
            { key: 'operational_status', label: 'Operational' },
            { key: 'trustnet_status', label: 'TRUSTNET' },
            { key: 'last_checkin_status', label: 'Last Check-in' },
          ]}
        />
      ) : section === 'dispatchers' ? (
        <TableCard
          title="Dispatcher Management"
          rows={dispatchers}
          columns={[
            { key: 'display_name', label: 'Dispatcher' },
            { key: 'email', label: 'Account' },
            { key: 'organization_name', label: 'Organization' },
            { key: 'status', label: 'Status' },
            { key: 'active_sessions', label: 'Active Sessions' },
          ]}
        />
      ) : section === 'clinicians' ? (
        <TableCard
          title="Clinician Management"
          subtitle="No identifiable patient information is exposed in Admin clinician oversight."
          rows={clinicians}
          columns={[
            { key: 'display_name', label: 'Clinician' },
            { key: 'specialty_area', label: 'Specialty' },
            { key: 'license_reference', label: 'License Ref' },
            { key: 'credential_state', label: 'Credential' },
            { key: 'active_scopes', label: 'Scopes' },
          ]}
        />
      ) : section === 'patient-services' && patientAgg ? (
        <section className="lg-admin-panel space-y-4 p-5">
          <div className="border-b border-[#17445b]/80 pb-3">
            <h2 className="font-display text-base font-bold text-[#eaf7fc]">
              Patient Services — Aggregated Operations
            </h2>
            <p className="mt-1 text-xs text-[#ffd38f]">{patientAgg.dataMinimizationNotice}</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {Object.entries(patientAgg.totals).map(([k, v]) => (
              <div key={k} className="rounded-xl border border-[#17445b] bg-[#061c2c] p-3">
                <p className="font-mono text-[10px] uppercase text-[#96b3c4]">{k.replaceAll('_', ' ')}</p>
                <p className="mt-1 font-mono text-2xl font-extrabold text-[#27e8f2] tabular-nums">{v}</p>
              </div>
            ))}
          </div>
        </section>
      ) : section === 'trustnet' ? (
        <div className="space-y-4">
          <section className="lg-admin-panel p-5">
            <div className="flex items-center justify-between gap-2 border-b border-[#17445b]/80 pb-3">
              <h2 className="flex items-center gap-2 font-display text-base font-bold text-[#eaf7fc]">
                <ShieldCheck className="h-4.5 w-4.5 text-[#7ef2d4]" aria-hidden="true" />
                Organization Verification Lifecycle ({organizations.length})
              </h2>
              <button type="button" onClick={onRefreshCore} className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#17445b] px-2.5 py-1 text-xs text-[#a9c2d0]">
                <RefreshCw className="h-3 w-3" aria-hidden="true" /> Refresh
              </button>
            </div>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-xs">
                <thead>
                  <tr className="border-b border-[#17445b] font-mono text-[10px] uppercase text-[#96b3c4]">
                    <th className="py-2 pr-4">Organization</th>
                    <th className="py-2 pr-4">Type</th>
                    <th className="py-2 pr-4">Status</th>
                    <th className="py-2">Decision</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#17445b]/60">
                  {organizations.map((o) => (
                    <tr key={o.id}>
                      <td className="py-2.5 pr-4 font-semibold text-[#eaf7fc]">{o.name.replace(/\s*\[DEMO\]/gi, '')}</td>
                      <td className="py-2.5 pr-4 font-mono text-[11px] text-[#a9c2d0]">{o.organization_type}</td>
                      <td className="py-2.5 pr-4 font-mono text-[11px] text-[#27e8f2]">{o.status}</td>
                      <td className="py-2.5">
                        <div className="flex flex-wrap gap-1.5">
                          <button type="button" onClick={() => void handleOrgDecision(o.id, 'VERIFIED')} className="cursor-pointer rounded bg-[#077d73] px-2 py-1 text-[10px] font-bold text-white">Verify</button>
                          <button type="button" onClick={() => void handleOrgDecision(o.id, 'NEEDS_INFORMATION')} className="cursor-pointer rounded border border-[#ffb547]/55 bg-[#ffb547]/15 px-2 py-1 text-[10px] font-bold text-[#ffd38f]">Needs Info</button>
                          <button type="button" onClick={() => void handleOrgDecision(o.id, 'SUSPENDED')} className="cursor-pointer rounded bg-[#c81e36] px-2 py-1 text-[10px] font-bold text-white">Suspend</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <TableCard
            title="TRUSTNET Evidence Oversight"
            rows={evidence}
            columns={[
              { key: 'resource_kind', label: 'Resource Kind' },
              { key: 'organization_name', label: 'Organization' },
              { key: 'evidence_type_code', label: 'Evidence' },
              { key: 'source_code', label: 'Source' },
              { key: 'verification_state', label: 'State' },
              { key: 'verified_at', label: 'Verified At' },
            ]}
          />
        </div>
      ) : section === 'security-events' ? (
        <div className="space-y-4">
          <section className="lg-admin-panel p-5">
            <h2 className="flex items-center gap-2 border-b border-[#17445b]/80 pb-3 font-display text-base font-bold text-[#eaf7fc]">
              <ShieldAlert className="h-4.5 w-4.5 text-[#ff7888]" aria-hidden="true" />
              Active Alerts ({alerts.length}) &amp; Operational Incidents ({incidents.length})
            </h2>
            <div className="mt-3 space-y-2">
              {incidents.map((inc) => (
                <div key={String(inc['id'])} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#17445b] bg-[#061c2c] p-3 text-xs">
                  <div>
                    <p className="font-bold text-[#eaf7fc]">[{String(inc['severity'])}] {String(inc['summary'])}</p>
                    <p className="font-mono text-[10px] text-[#96b3c4]">{String(inc['source_component'])} · Status: {String(inc['status'])}</p>
                  </div>
                  <div className="flex gap-1.5">
                    <button type="button" onClick={() => void handleIncident(String(inc['id']), 'ACKNOWLEDGED')} className="cursor-pointer rounded border border-[#27e8f2]/45 px-2 py-1 text-[10px] font-bold text-[#27e8f2]">Ack</button>
                    <button type="button" onClick={() => void handleIncident(String(inc['id']), 'RESOLVED')} className="cursor-pointer rounded bg-[#077d73] px-2 py-1 text-[10px] font-bold text-white">Resolve</button>
                  </div>
                </div>
              ))}
              {incidents.length === 0 ? (
                <p className="text-xs text-[#96b3c4]">No formal incident tickets recorded yet. Current alerts appear below:</p>
              ) : null}
              {alerts.map((al) => (
                <div key={al.id} className="rounded-xl border border-[#ffb547]/40 bg-[#2a2114]/50 p-3 text-xs text-[#fde68a]">
                  <strong>[{al.severity}] {al.source}:</strong> {al.title} — {al.recommendedAction}
                </div>
              ))}
            </div>
          </section>
        </div>
      ) : section === 'audit-logs' ? (
        <section className="lg-admin-panel space-y-3 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#17445b]/80 pb-3">
            <h2 className="font-display text-base font-bold text-[#eaf7fc]">Audit Log Investigation</h2>
            <button
              type="button"
              onClick={() => void handleExportAuditCsv()}
              disabled={exportingCsv}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#077d73] px-3 py-1.5 text-xs font-bold text-white transition-opacity disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              {exportingCsv ? 'Exporting…' : 'Export Redacted CSV'}
            </button>
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={auditFilter}
              onChange={(e) => setAuditFilter(e.target.value)}
              placeholder="Filter by action (e.g. REFERRAL, MISSION, CLINICAL)…"
              className="flex-1 rounded-xl border border-[#17445b] bg-[#061c2c] px-3 py-2 text-xs text-[#eaf7fc]"
            />
            <button
              type="button"
              onClick={() => void searchAuditLogsApi(auditFilter).then((r) => setAuditLogs(r.data.events))}
              className="cursor-pointer rounded-xl border border-[#27e8f2]/50 bg-[#0d2b40] px-4 py-2 text-xs font-bold text-[#27e8f2]"
            >
              Filter
            </button>
          </div>
          <div className="max-h-96 space-y-1.5 overflow-y-auto">
            {auditLogs.map((ev) => (
              <div key={ev.id} className="rounded-lg border border-[#17445b]/70 bg-[#061c2c] px-3 py-2 text-[11px]">
                <strong className="font-mono text-[#27e8f2]">{ev.action}</strong> · {ev.entity_type} · {ev.actor_role ?? 'SYSTEM'}
                {ev.reason ? <span className="text-[#c6dce8]"> — {ev.reason}</span> : null}
              </div>
            ))}
          </div>
        </section>
      ) : section === 'system-health' || section === 'api-monitoring' || section === 'database' || section === 'integrations' ? (
        <section className="lg-admin-panel p-5">
          <h2 className="border-b border-[#17445b]/80 pb-3 font-display text-base font-bold text-[#eaf7fc]">
            {section === 'integrations'
              ? 'Integrations & External Adapters'
              : section === 'database'
                ? 'Database Monitoring'
                : section === 'api-monitoring'
                  ? 'API & Service Monitoring'
                  : 'System Health'}
          </h2>
          <p className="mt-2 text-xs text-[#96b3c4]">
            Actual backend-reported statuses. Unconfigured third-party adapters are never presented as operational.
          </p>
          <div className="mt-4 space-y-2">
            {services.map((s) => (
              <div key={s.key} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#17445b] bg-[#061c2c] px-4 py-3 text-xs">
                <span className="flex items-center gap-2 font-bold text-[#eaf7fc]">
                  {s.status === 'HEALTHY' ? (
                    <CheckCircle2 className="h-4 w-4 text-[#7ef2d4]" aria-hidden="true" />
                  ) : (
                    <Activity className="h-4 w-4 text-[#ffd38f]" aria-hidden="true" />
                  )}
                  {s.label}
                </span>
                <span className="font-mono text-[11px] font-bold text-[#27e8f2]">{s.status}</span>
                <span className="w-full text-[11px] text-[#a9c2d0] sm:w-auto">{s.detail}</span>
              </div>
            ))}
          </div>
        </section>
      ) : section === 'analytics' || section === 'reports' ? (
        <section className="lg-admin-panel grid gap-4 p-5 sm:grid-cols-3">
          <div className="rounded-xl border border-[#17445b] bg-[#061c2c] p-4 text-xs">
            <h3 className="font-mono text-[10px] font-bold uppercase text-[#96b3c4]">Missions (n={analytics.missions.sampleSize})</h3>
            <p className="mt-2 text-[#eaf7fc]">Avg Assign: <strong>{analytics.missions.avgMinutesToAssignment ?? '—'}</strong> min</p>
            <p className="mt-1 text-[#eaf7fc]">Avg Crew Ack: <strong>{analytics.missions.avgMinutesToCrewAck ?? '—'}</strong> min</p>
          </div>
          <div className="rounded-xl border border-[#17445b] bg-[#061c2c] p-4 text-xs">
            <h3 className="font-mono text-[10px] font-bold uppercase text-[#96b3c4]">Referrals (n={analytics.referrals.sampleSize})</h3>
            <p className="mt-2 text-[#7ef2d4]">Accepted: <strong>{analytics.referrals.accepted}</strong></p>
            <p className="mt-1 text-[#ff9aa6]">Declined: <strong>{analytics.referrals.declined}</strong></p>
            <p className="mt-1 text-[#27e8f2]">Pending: <strong>{analytics.referrals.pending}</strong></p>
          </div>
          <div className="rounded-xl border border-[#17445b] bg-[#061c2c] p-4 text-xs">
            <h3 className="font-mono text-[10px] font-bold uppercase text-[#96b3c4]">Handovers</h3>
            <p className="mt-2 text-[#eaf7fc]">Initiated: <strong>{analytics.handovers.initiated}</strong></p>
            <p className="mt-1 text-[#7ef2d4]">Completed: <strong>{analytics.handovers.completed}</strong></p>
            <p className="mt-1 text-[#a9c2d0]">Avg Duration: <strong>{analytics.handovers.avgDurationMinutes ?? '—'}</strong> min</p>
          </div>
        </section>
      ) : (
        <section className="lg-admin-panel p-5 text-xs">
          <h2 className="border-b border-[#17445b]/80 pb-3 font-display text-base font-bold text-[#eaf7fc]">
            Settings &amp; Preferences (Read-Only Environment Status)
          </h2>
          <p className="mt-3 text-[#c6dce8]">
            Deployment configuration secrets, API keys, and environment flags are managed outside the Admin UI for security.
          </p>
          <ul className="mt-3 space-y-2">
            {[
              ['Authentication', 'HttpOnly cookie + CSRF double-submit + RBAC'],
              ['Database Engine', 'PostgreSQL 16 compatible / Embedded PGlite (local)'],
              ['Live GPS / Routing / Weather / SMS', 'Not configured in local demo'],
              ['Audit Log Policy', 'Append-only immutable triggers enabled'],
            ].map(([k, v]) => (
              <li key={k} className="flex flex-wrap justify-between gap-2 rounded-xl border border-[#17445b] bg-[#061c2c] px-4 py-2.5">
                <span className="font-bold text-[#eaf7fc]">{k}</span>
                <span className="font-mono text-[11px] text-[#27e8f2]">{v}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
