import { useEffect, useState } from 'react';
import {
  Activity,
  Building2,
  Download,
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
  fetchAdminMissionCaseTimelineApi,
  fetchAdminPatientServicesApi,
  fetchAdminRolesMatrixApi,
  fetchAdminTrustnetEvidenceApi,
  fetchAdminUsersApi,
  searchAuditLogsApi,
  updateIncidentStatusApi,
  type AdminAlertRow,
  type AdminAnalyticsPayload,
  type AdminAuditEventRow,
  type AdminMissionCaseTimelineDto,
  type AdminOperationalIncidentRow,
  type AdminOrgRow,
  type AdminServiceHealthRow,
} from '../../services/admin.service';
import { ApiClientError, triggerBlobDownload } from '../../services/http-client';
import { MetallicButton } from '../ui/button-metallic';
import { EmbossedSearch } from '../ui/embossed-search';
import { EntityInfoCard } from '../ui/entity-info-card';
import { AdminManagementRecordsView } from './AdminManagementRecordsView';
import { AdminOrgVerificationPanel } from './AdminOrgVerificationPanel';
import { AdminSecurityEventsPanel } from './AdminSecurityEventsPanel';
import { AdminSystemHealthPanel } from './AdminSystemHealthPanel';
import type { AdminSectionId } from './AdminSidebar';
import { AdminReportsInsightsPanel } from './data-centre/AdminReportsInsightsPanel';

interface AdminEcosystemViewsProps {
  section: Exclude<AdminSectionId, 'overview'>;
  initialTrustnetTab?: 'lifecycle' | 'evidence';
  organizations: AdminOrgRow[];
  services: AdminServiceHealthRow[];
  servicesCapturedAt?: string | null;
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
  initialTrustnetTab = 'lifecycle',
  organizations,
  services,
  servicesCapturedAt,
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
  const [trustnetTab, setTrustnetTab] = useState<'lifecycle' | 'evidence'>(initialTrustnetTab);

  useEffect(() => {
    setTrustnetTab(initialTrustnetTab);
  }, [initialTrustnetTab]);
  const [incidents, setIncidents] = useState<AdminOperationalIncidentRow[]>([]);
  const [auditLogs, setAuditLogs] = useState<AdminAuditEventRow[]>([]);
  const [auditFilter, setAuditFilter] = useState('');
  const [exportingCsv, setExportingCsv] = useState(false);
  const [caseQuery, setCaseQuery] = useState('');
  const [caseLoading, setCaseLoading] = useState(false);
  const [caseError, setCaseError] = useState<string | null>(null);
  const [caseTimeline, setCaseTimeline] = useState<AdminMissionCaseTimelineDto | null>(null);

  async function handleLookupCaseTimeline(refOverride?: string) {
    const target = (refOverride ?? caseQuery).trim();
    if (target.length < 2) {
      setCaseError('Enter a mission code (e.g. CM-2026-SYN-...) or UUID.');
      return;
    }
    setCaseLoading(true);
    setCaseError(null);
    try {
      const res = await fetchAdminMissionCaseTimelineApi(target);
      setCaseTimeline(res.data);
    } catch (e) {
      setCaseTimeline(null);
      setCaseError(e instanceof Error ? e.message : 'Unable to load unified case timeline.');
    } finally {
      setCaseLoading(false);
    }
  }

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

  async function handleIncident(
    id: string,
    status: 'ACKNOWLEDGED' | 'IN_PROGRESS' | 'RESOLVED',
    note?: string
  ) {
    setError(null);
    setFeedback(null);
    try {
      await updateIncidentStatusApi(id, status, note);
      setFeedback(`Incident status updated to ${status}.`);
      const r = await fetchAdminIncidentsApi();
      setIncidents(r.data.incidents);
      onRefreshCore();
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

  const isMgmtCardSection =
    section === 'users' ||
    section === 'hospitals' ||
    section === 'ambulances' ||
    section === 'dispatchers' ||
    section === 'clinicians' ||
    section === 'access';

  if (loading && !isMgmtCardSection) {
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
        <AdminManagementRecordsView
          key={section}
          category={section}
          rows={users}
          loading={loading}
          searchValue={userSearch}
          onSearchValueChange={setUserSearch}
          onServerSearch={(term) => {
            setLoading(true);
            void fetchAdminUsersApi(term)
              .then((r) => setUsers(r.data.users))
              .catch((err) => setError(err instanceof Error ? err.message : 'Unable to search users.'))
              .finally(() => setLoading(false));
          }}
          renderTable={(filtered) => (
            <TableCard
              title={section === 'access' ? 'Access Management — Active Accounts' : 'User Management'}
              subtitle="Passwords, hashes, and credentials are never exposed in Admin responses."
              rows={filtered}
              columns={[
                { key: 'display_name', label: 'Name' },
                { key: 'email', label: 'Account Email' },
                { key: 'roles', label: 'Roles' },
                { key: 'organizations', label: 'Organization' },
                { key: 'status', label: 'Status' },
              ]}
            />
          )}
        />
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
        <AdminManagementRecordsView
          key="hospitals"
          category="hospitals"
          rows={hospitals}
          loading={loading}
          renderTable={(filtered) => (
            <TableCard
              title="Hospital Management"
              subtitle="Reported capacity is distinguished from verified confirmation status."
              rows={filtered}
              columns={[
                { key: 'facility_code', label: 'Code' },
                { key: 'name', label: 'Hospital' },
                { key: 'operating_status', label: 'Operating' },
                { key: 'trustnet_status', label: 'TRUSTNET' },
                { key: 'reported_available_beds', label: 'Rep. Avail' },
                { key: 'reported_total_beds', label: 'Rep. Total' },
              ]}
            />
          )}
        />
      ) : section === 'ambulances' ? (
        <AdminManagementRecordsView
          key="ambulances"
          category="ambulances"
          rows={ambulances}
          loading={loading}
          renderTable={(filtered) => (
            <TableCard
              title="Ambulance Network"
              subtitle="Location provenance is stored/simulated only — live GPS AVL hardware is not connected."
              rows={filtered}
              columns={[
                { key: 'vehicle_code', label: 'Unit' },
                { key: 'type_code', label: 'Type' },
                { key: 'operator_name', label: 'Operator' },
                { key: 'operational_status', label: 'Operational' },
                { key: 'trustnet_status', label: 'TRUSTNET' },
                { key: 'last_checkin_status', label: 'Last Check-in' },
              ]}
            />
          )}
        />
      ) : section === 'dispatchers' ? (
        <AdminManagementRecordsView
          key="dispatchers"
          category="dispatchers"
          rows={dispatchers}
          loading={loading}
          renderTable={(filtered) => (
            <TableCard
              title="Dispatcher Management"
              rows={filtered}
              columns={[
                { key: 'display_name', label: 'Dispatcher' },
                { key: 'email', label: 'Account' },
                { key: 'organization_name', label: 'Organization' },
                { key: 'status', label: 'Status' },
                { key: 'active_sessions', label: 'Active Sessions' },
              ]}
            />
          )}
        />
      ) : section === 'clinicians' ? (
        <AdminManagementRecordsView
          key="clinicians"
          category="clinicians"
          rows={clinicians}
          loading={loading}
          renderTable={(filtered) => (
            <TableCard
              title="Clinician Management"
              subtitle="No identifiable patient information is exposed in Admin clinician oversight."
              rows={filtered}
              columns={[
                { key: 'display_name', label: 'Clinician' },
                { key: 'specialty_area', label: 'Specialty' },
                { key: 'license_reference', label: 'License Ref' },
                { key: 'credential_state', label: 'Credential' },
                { key: 'active_scopes', label: 'Scopes' },
              ]}
            />
          )}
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
              <EntityInfoCard
                key={k}
                label={k
                  .replaceAll('_', ' ')
                  .replace(/\b\w/g, (ch) => ch.toUpperCase())}
                value={v}
                subtitle="Aggregated total"
                icon={<Activity className="h-4.5 w-4.5" />}
                iconContainerClassName="border-[#27e8f2]/40 bg-[#083044] text-[#27e8f2]"
                statusTone="info"
                statusLabel="Aggregate count"
              />
            ))}
          </div>
        </section>
      ) : section === 'trustnet' ? (
        <div className="space-y-4">
          <div className="lg-admin-panel flex flex-wrap items-center justify-between gap-3 px-4 py-3">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[#00c99a]/40 bg-[#062d28] text-[#7ef2d4]">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <h2 className="font-display text-sm font-bold text-[#eaf7fc]">
                  TRUSTNET Verification
                </h2>
                <p className="text-[11px] text-[#96b3c4]">
                  Switch directly between organization verification and evidence oversight.
                </p>
              </div>
            </div>

            <div
              role="tablist"
              aria-label="TrustNet Verification sections"
              className="flex flex-wrap items-center gap-2"
            >
              <MetallicButton
                role="tab"
                size="sm"
                tone={trustnetTab === 'lifecycle' ? 'teal' : 'silver'}
                aria-selected={trustnetTab === 'lifecycle'}
                onClick={() => setTrustnetTab('lifecycle')}
              >
                <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Organization Verification Lifecycle ({organizations.length})</span>
              </MetallicButton>
              <MetallicButton
                role="tab"
                size="sm"
                tone={trustnetTab === 'evidence' ? 'teal' : 'silver'}
                aria-selected={trustnetTab === 'evidence'}
                onClick={() => setTrustnetTab('evidence')}
              >
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                <span>TrustNet Evidence Oversight ({evidence.length})</span>
              </MetallicButton>
            </div>
          </div>

          {trustnetTab === 'lifecycle' ? (
            <AdminOrgVerificationPanel
              organizations={organizations}
              onDecision={handleOrgDecision}
              onRefresh={onRefreshCore}
            />
          ) : (
            <AdminManagementRecordsView
              key="evidence"
              category="evidence"
              rows={evidence}
              loading={loading}
              renderTable={(filtered) => (
                <TableCard
                  title="TRUSTNET Evidence Oversight"
                  rows={filtered}
                  columns={[
                    { key: 'resource_kind', label: 'Resource Kind' },
                    { key: 'organization_name', label: 'Organization' },
                    { key: 'evidence_type_code', label: 'Evidence' },
                    { key: 'source_code', label: 'Source' },
                    { key: 'verification_state', label: 'State' },
                    { key: 'verified_at', label: 'Verified At' },
                  ]}
                />
              )}
            />
          )}
        </div>
      ) : section === 'security-events' ? (
        <AdminSecurityEventsPanel
          alerts={alerts}
          incidents={incidents}
          onUpdateIncident={handleIncident}
        />
      ) : section === 'audit-logs' ? (
        <div className="space-y-4">
          <section className="lg-admin-panel space-y-3 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#17445b]/80 pb-3">
              <div>
                <h2 className="font-display text-base font-bold text-[#eaf7fc]">
                  Unified Case Timeline Lookup
                </h2>
                <p className="text-[11px] text-[#96b3c4]">
                  Reconstruct persisted cross-workspace links for any Care Mission (data-minimized — zero patient PII or clinical note bodies).
                </p>
              </div>
              {caseTimeline ? (
                <MetallicButton
                  size="sm"
                  tone="silver"
                  onClick={() => {
                    setCaseTimeline(null);
                    setCaseQuery('');
                    setCaseError(null);
                  }}
                >
                  Clear
                </MetallicButton>
              ) : null}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleLookupCaseTimeline();
              }}
              className="flex flex-wrap items-center gap-2"
            >
              <input
                type="text"
                aria-label="Mission code or UUID"
                value={caseQuery}
                onChange={(e) => setCaseQuery(e.target.value)}
                placeholder="Enter mission code (e.g. CM-2026-SYN-...) or UUID"
                className="min-w-[260px] flex-1 rounded-lg border border-[#17445b] bg-[#061c2c] px-3 py-2 font-mono text-xs text-[#eaf7fc] placeholder:text-[#6f90a3]"
              />
              <MetallicButton size="sm" tone="teal" type="submit" disabled={caseLoading}>
                {caseLoading ? 'Loading…' : 'Trace Case'}
              </MetallicButton>
            </form>
            {caseError ? (
              <p role="alert" className="rounded-lg border border-[#ff4d61]/40 bg-[#ff4d61]/15 px-3 py-2 text-xs text-[#ff9aa6]">
                {caseError}
              </p>
            ) : null}
            {caseTimeline ? (
              <div className="space-y-3 pt-1 text-xs">
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="rounded-xl border border-[#17445b] bg-[#061c2c] p-3">
                    <p className="font-mono text-[10px] uppercase text-[#96b3c4]">Mission</p>
                    <p className="mt-1 font-mono font-bold text-[#27e8f2]">{caseTimeline.mission.missionCode}</p>
                    <p className="text-[11px] text-[#c6dce8]">{caseTimeline.mission.currentState} · {caseTimeline.mission.source}</p>
                    <p className="text-[10px] text-[#96b3c4]">
                      Patient: {caseTimeline.mission.patientAccountLinked ? (caseTimeline.mission.patientRefCode ?? 'LINKED') : 'UNLINKED (PUBLIC)'}
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#17445b] bg-[#061c2c] p-3">
                    <p className="font-mono text-[10px] uppercase text-[#96b3c4]">Dispatch &amp; Crew</p>
                    <p className="mt-1 font-bold text-[#eaf7fc]">
                      {caseTimeline.assignments[0]?.vehicle_code ?? 'Unassigned'}
                    </p>
                    <p className="text-[11px] text-[#c6dce8]">
                      {caseTimeline.assignments[0]?.assignment_status ?? 'NO_ASSIGNMENT'}
                    </p>
                    <p className="text-[10px] text-[#96b3c4]">
                      Dispatcher: {caseTimeline.mission.responsibleDispatcherName ?? 'Pending'}
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#17445b] bg-[#061c2c] p-3">
                    <p className="font-mono text-[10px] uppercase text-[#96b3c4]">Hospital &amp; Handover</p>
                    <p className="mt-1 font-bold text-[#eaf7fc]">
                      {caseTimeline.referrals[0]?.hospital_name ?? 'No referral yet'}
                    </p>
                    <p className="text-[11px] text-[#c6dce8]">
                      {caseTimeline.referrals[0]?.status ?? '—'} · {caseTimeline.handovers[0]?.handover_status ?? 'NO_HANDOVER'}
                    </p>
                    <p className="text-[10px] text-[#96b3c4]">
                      Admissions: {caseTimeline.admissions.length} ({caseTimeline.admissions[0]?.status ?? 'NONE'})
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#17445b] bg-[#061c2c] p-3">
                    <p className="font-mono text-[10px] uppercase text-[#96b3c4]">Clinical Oversight</p>
                    <p className="mt-1 font-bold text-[#eaf7fc]">
                      {caseTimeline.clinicalOversight.reviewCount} review(s) · {caseTimeline.clinicalOversight.noteCount} note(s)
                    </p>
                    <p className="text-[11px] text-[#c6dce8]">
                      Content redacted (RBAC)
                    </p>
                    <p className="text-[10px] text-[#96b3c4]">
                      Timeline events: {caseTimeline.timeline.length}
                    </p>
                  </div>
                </div>
                <div className="max-h-72 space-y-1.5 overflow-y-auto rounded-xl border border-[#17445b]/80 bg-[#051522] p-3">
                  {caseTimeline.timeline.map((ev) => (
                    <div key={ev.id} className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#17445b]/45 pb-1.5 last:border-b-0 last:pb-0 text-[11px]">
                      <div className="min-w-0">
                        <span className="mr-2 rounded bg-[#0d2b40] px-1.5 py-0.5 font-mono text-[9px] font-bold text-[#7ef2d4]">
                          {ev.stream === 'MISSION_EVENT' ? 'MISSION' : 'AUDIT'}
                        </span>
                        <strong className="font-mono text-[#27e8f2]">{ev.type}</strong>
                        {ev.transition ? <span className="ml-1.5 font-mono text-[#ffd38f]">({ev.transition})</span> : null}
                        <span className="ml-1.5 text-[#c6dce8]">— {ev.summary}</span>
                      </div>
                      <span className="shrink-0 font-mono text-[10px] text-[#96b3c4]">
                        {ev.actorRole} · {new Date(ev.timestamp).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </section>

          <section className="lg-admin-panel space-y-3 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#17445b]/80 pb-3">
            <h2 className="font-display text-base font-bold text-[#eaf7fc]">Audit Log Investigation</h2>
            <MetallicButton
              size="sm"
              tone="teal"
              onClick={() => void handleExportAuditCsv()}
              disabled={exportingCsv}
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{exportingCsv ? 'Exporting…' : 'Export Redacted CSV'}</span>
            </MetallicButton>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <EmbossedSearch
              value={auditFilter}
              onQueryChange={setAuditFilter}
              onSearch={(term) => {
                void searchAuditLogsApi(term).then((r) => setAuditLogs(r.data.events));
              }}
              onOpenChange={(open) => {
                if (!open && auditFilter.trim().length > 0) {
                  setAuditFilter('');
                  void searchAuditLogsApi('').then((r) => setAuditLogs(r.data.events));
                }
              }}
              placeholder="Filter by action (e.g. REFERRAL, MISSION, CLINICAL)…"
              label="Filter audit logs by action"
              className="[--diameter:42px] [--expanded-width:460px]"
            />
            {auditFilter.trim().length > 0 ? (
              <MetallicButton
                size="sm"
                tone="silver"
                onClick={() =>
                  void searchAuditLogsApi(auditFilter).then((r) => setAuditLogs(r.data.events))
                }
              >
                Filter
              </MetallicButton>
            ) : null}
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
        </div>
      ) : section === 'system-health' || section === 'api-monitoring' || section === 'database' || section === 'integrations' ? (
        <AdminSystemHealthPanel
          key={section}
          initialTab={section}
          services={services}
          capturedAt={servicesCapturedAt}
          onRefresh={onRefreshCore}
        />
      ) : section === 'analytics' || section === 'reports' ? (
        <AdminReportsInsightsPanel
          analytics={analytics}
          exportingCsv={exportingCsv}
          onExportAuditCsv={() => void handleExportAuditCsv()}
        />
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
