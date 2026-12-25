import { Activity, AlertTriangle, CheckCircle2, Download, RefreshCw, ShieldCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiGet, apiPost } from '../../services/http-client';
import { LoadingState } from '../ui/LoadingState';

type AdminTab = 'overview' | 'orgs' | 'audit' | 'analytics' | 'health';

export function AdminGovernancePanel() {
  const [tab, setTab] = useState<AdminTab>('overview');
  const [overview, setOverview] = useState<any>(null);
  const [alerts, setAlerts] = useState<Array<any>>([]);
  const [orgs, setOrgs] = useState<Array<any>>([]);
  const [auditEvents, setAuditEvents] = useState<Array<any>>([]);
  const [analytics, setAnalytics] = useState<any>(null);
  const [services, setServices] = useState<Array<any>>([]);
  const [auditQuery, setAuditQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  async function loadAll() {
    setLoading(true);
    setError(null);
    try {
      const [ov, al, og, an, sh] = await Promise.all([
        apiGet('/admin/overview'),
        apiGet<{ alerts: Array<any> }>('/admin/alerts'),
        apiGet<{ organizations: Array<any> }>('/admin/organizations'),
        apiGet('/admin/analytics/overview'),
        apiGet<{ services: Array<any> }>('/admin/services/health'),
      ]);
      setOverview(ov.data);
      setAlerts(al.data.alerts);
      setOrgs(og.data.organizations);
      setAnalytics(an.data);
      setServices(sh.data.services);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load admin governance data.');
    } finally {
      setLoading(false);
    }
  }

  async function searchAudit(action = auditQuery) {
    try {
      const qs = action.trim() ? `?action=${encodeURIComponent(action.trim())}` : '';
      const res = await apiGet<{ events: Array<any> }>(`/admin/audit${qs}`);
      setAuditEvents(res.data.events);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to search audit logs.');
    }
  }

  useEffect(() => {
    void loadAll();
    void searchAudit('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function decideOrg(orgId: string, decision: 'VERIFIED' | 'SUSPENDED' | 'NEEDS_INFORMATION') {
    setError(null);
    setFeedback(null);
    try {
      await apiPost(`/admin/verifications/${orgId}/decision`, {
        decision,
        reason: `Admin governance action: ${decision}.`,
        evidenceReferences: decision === 'VERIFIED' ? ['ADMIN-GOV-REVIEW-SYNTHETIC'] : [],
      });
      setFeedback(`Organization updated to ${decision}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification decision failed.');
    }
  }

  return (
    <section className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--color-border)] pb-3">
        <div>
          <h2 className="flex items-center gap-1.5 text-sm font-bold text-[var(--color-navy)]">
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            Admin Governance, Verification &amp; Operational Intelligence
          </h2>
          <p className="mt-0.5 text-xs text-[var(--color-ink-muted)]">
            Database-backed synthetic metrics · Honest integration states · Append-only audit investigation
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadAll()}
          className="inline-flex cursor-pointer items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-offwhite)] px-2.5 py-1 text-xs font-semibold text-[var(--color-navy)]"
        >
          <RefreshCw className="h-3 w-3" aria-hidden="true" />
          Refresh
        </button>
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5">
        {([
          ['overview', 'Overview & Alerts'],
          ['orgs', 'Organizations & Verification'],
          ['audit', 'Audit Investigation'],
          ['analytics', 'Operational Analytics'],
          ['health', 'Service Health & Providers'],
        ] as const).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`cursor-pointer rounded-[var(--radius-sm)] border px-3 py-1.5 text-xs font-bold ${
              tab === key
                ? 'border-[var(--color-navy)] bg-[var(--color-navy)] text-white'
                : 'border-[var(--color-border)] bg-[var(--color-offwhite)] text-[var(--color-ink-muted)]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {error ? (
        <div role="alert" className="mt-3 rounded-[var(--radius-md)] border border-[var(--color-coral)]/45 bg-[var(--color-coral-soft)] p-3 text-xs text-[var(--color-coral-ink)]">
          {error}
        </div>
      ) : null}
      {feedback ? (
        <div role="status" className="mt-3 rounded-[var(--radius-md)] border border-[var(--color-teal)]/45 bg-[var(--color-teal-soft)] p-3 text-xs text-[var(--color-teal-ink)]">
          {feedback}
        </div>
      ) : null}

      <div className="mt-4">
        {loading ? (
          <LoadingState label="Loading governance data..." />
        ) : tab === 'overview' && overview ? (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-offwhite)] p-3">
                <span className="font-mono text-[10px] text-[var(--color-ink-muted)]">ORGS (ACTIVE / SUSPENDED)</span>
                <p className="mt-1 text-xl font-bold text-[var(--color-navy)] tabular-nums">
                  {overview.organizations.activeVerified} / {overview.organizations.suspended}
                </p>
              </div>
              <div className="rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-offwhite)] p-3">
                <span className="font-mono text-[10px] text-[var(--color-ink-muted)]">FLEET (AVAIL / REG)</span>
                <p className="mt-1 text-xl font-bold text-[var(--color-navy)] tabular-nums">
                  {overview.resources.operationallyAvailable} / {overview.resources.registered}
                </p>
              </div>
              <div className="rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-offwhite)] p-3">
                <span className="font-mono text-[10px] text-[var(--color-ink-muted)]">MISSIONS (ACTIVE / DONE)</span>
                <p className="mt-1 text-xl font-bold text-[var(--color-navy)] tabular-nums">
                  {overview.missions.active} / {overview.missions.completed}
                </p>
              </div>
              <div className="rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-offwhite)] p-3">
                <span className="font-mono text-[10px] text-[var(--color-ink-muted)]">REFERRALS (PEND / ACC)</span>
                <p className="mt-1 text-xl font-bold text-[var(--color-navy)] tabular-nums">
                  {overview.referrals.pending} / {overview.referrals.accepted}
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <h3 className="text-xs font-bold uppercase text-[var(--color-ink-muted)]">
                Live Operational Alerts ({alerts.length})
              </h3>
              {alerts.map((al) => (
                <div key={al.id} className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-offwhite)] px-3 py-2 text-xs">
                  <span className="flex items-center gap-1.5">
                    <AlertTriangle className="h-3.5 w-3.5 text-[var(--color-amber)]" aria-hidden="true" />
                    <strong className="font-mono text-[10px] text-[var(--color-navy)]">[{al.severity}] {al.source}</strong>
                    <span>{al.title}</span>
                  </span>
                  <span className="text-[11px] text-[var(--color-ink-muted)]">{al.recommendedAction}</span>
                </div>
              ))}
            </div>
          </div>
        ) : tab === 'orgs' ? (
          <div className="overflow-x-auto rounded-[var(--radius-md)] border border-[var(--color-border)]">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--color-border)] bg-[var(--color-offwhite)] text-[var(--color-ink-muted)]">
                  <th className="px-3 py-2 font-mono uppercase">Organization</th>
                  <th className="px-3 py-2 font-mono uppercase">Type</th>
                  <th className="px-3 py-2 font-mono uppercase">Status</th>
                  <th className="px-3 py-2 font-mono uppercase">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border)]">
                {orgs.map((o) => (
                  <tr key={o.id}>
                    <td className="px-3 py-2 font-bold text-[var(--color-navy)]">{o.name}</td>
                    <td className="px-3 py-2 font-mono text-[11px]">{o.organization_type}</td>
                    <td className="px-3 py-2 font-mono text-[11px]">{o.status}</td>
                    <td className="px-3 py-2">
                      <div className="flex flex-wrap gap-1.5">
                        <button type="button" onClick={() => void decideOrg(o.id, 'VERIFIED')} className="cursor-pointer rounded-[var(--radius-sm)] bg-[var(--brand-deep-teal)] px-2 py-1 text-[10px] font-bold text-white">Verify</button>
                        <button type="button" onClick={() => void decideOrg(o.id, 'NEEDS_INFORMATION')} className="cursor-pointer rounded-[var(--radius-sm)] border border-[var(--color-amber)] bg-[var(--color-amber-soft)] px-2 py-1 text-[10px] font-bold text-[var(--color-amber-ink)]">Needs Info</button>
                        <button type="button" onClick={() => void decideOrg(o.id, 'SUSPENDED')} className="cursor-pointer rounded-[var(--radius-sm)] bg-[var(--color-coral)] px-2 py-1 text-[10px] font-bold text-white">Suspend</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : tab === 'audit' ? (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={auditQuery}
                onChange={(e) => setAuditQuery(e.target.value)}
                placeholder="Filter by action (e.g. REFERRAL, MISSION, ORG)..."
                className="min-w-[220px] flex-1 rounded-[var(--radius-sm)] border border-[var(--color-border)] px-2.5 py-1.5 text-xs"
              />
              <button type="button" onClick={() => void searchAudit()} className="cursor-pointer rounded-[var(--radius-sm)] bg-[var(--color-navy)] px-3 py-1.5 text-xs font-bold text-white">
                Search
              </button>
              <a
                href="/api/v1/admin/audit/export"
                className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-offwhite)] px-3 py-1.5 text-xs font-bold text-[var(--color-navy)] no-underline"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Export Redacted CSV
              </a>
            </div>
            <div className="max-h-72 space-y-1 overflow-y-auto">
              {auditEvents.map((ev) => (
                <div key={ev.id} className="rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-offwhite)] px-3 py-2 text-[11px]">
                  <strong className="font-mono text-[var(--color-navy)]">{ev.action}</strong> · {ev.entity_type} · {ev.actor_role ?? 'SYSTEM'}
                  {ev.reason ? ` — ${ev.reason}` : ''}
                </div>
              ))}
            </div>
          </div>
        ) : tab === 'analytics' && analytics ? (
          <div className="grid gap-3 text-xs sm:grid-cols-2 lg:grid-cols-3">
            <div className="rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-offwhite)] p-3">
              <h4 className="font-mono text-[10px] font-bold uppercase text-[var(--color-ink-muted)]">Missions (n={analytics.missions.sampleSize})</h4>
              <p className="mt-1">Avg Assign: <strong>{analytics.missions.avgMinutesToAssignment}</strong> min</p>
              <p>Avg Crew Ack: <strong>{analytics.missions.avgMinutesToCrewAck}</strong> min</p>
            </div>
            <div className="rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-offwhite)] p-3">
              <h4 className="font-mono text-[10px] font-bold uppercase text-[var(--color-ink-muted)]">Referrals (n={analytics.referrals.sampleSize})</h4>
              <p className="mt-1">Accepted: <strong>{analytics.referrals.accepted}</strong> · Declined: <strong>{analytics.referrals.declined}</strong></p>
              <p>Pending: <strong>{analytics.referrals.pending}</strong> · Unconfirmed Cap: <strong>{analytics.referrals.unconfirmedCapacity}</strong></p>
            </div>
            <div className="rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-offwhite)] p-3">
              <h4 className="font-mono text-[10px] font-bold uppercase text-[var(--color-ink-muted)]">Handovers</h4>
              <p className="mt-1">Initiated: <strong>{analytics.handovers.initiated}</strong> · Completed: <strong>{analytics.handovers.completed}</strong></p>
              <p>Avg Duration: <strong>{analytics.handovers.avgDurationMinutes}</strong> min</p>
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            {services.map((s) => (
              <div key={s.key} className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-offwhite)] px-3 py-2 text-xs">
                <span className="flex items-center gap-2 font-bold text-[var(--color-navy)]">
                  {s.status === 'HEALTHY' ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-[var(--color-teal)]" aria-hidden="true" />
                  ) : (
                    <Activity className="h-3.5 w-3.5 text-[var(--color-amber)]" aria-hidden="true" />
                  )}
                  {s.label}
                </span>
                <span className="font-mono text-[11px]">{s.status}</span>
                <span className="w-full text-[11px] text-[var(--color-ink-muted)] sm:w-auto">{s.detail}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
