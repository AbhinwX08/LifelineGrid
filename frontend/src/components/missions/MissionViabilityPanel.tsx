import { AlertTriangle, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import {
  acknowledgeViabilityAlertApi,
  fetchMissionViabilityApi,
  reevaluateMissionViabilityApi,
  type MissionViabilityReport,
  type ViabilityStatus,
} from '../../services/viability.service';
import { ShowMoreToggle } from '../ui/ShowMoreToggle';

const INITIAL_ALERTS_COUNT = 4;

const STATUS_STYLE: Record<ViabilityStatus, string> = {
  VIABLE: 'bg-[#00c99a]/18 text-[#7ef2d4] border-[#00c99a]/40',
  VIABLE_WITH_WARNINGS: 'bg-[#f59e0b]/18 text-[#fde68a] border-[#f59e0b]/40',
  AT_RISK: 'bg-[#f97316]/18 text-[#fdba74] border-[#f97316]/45',
  NON_VIABLE: 'bg-[#ff4d61]/18 text-[#ff9aa6] border-[#ff4d61]/50',
  UNKNOWN: 'bg-[#64748b]/20 text-[#cbd5e1] border-[#64748b]/40',
  EVALUATION_FAILED: 'bg-[#ff4d61]/25 text-[#fecdd3] border-[#ff4d61]/60',
};

export function MissionViabilityPanel({
  missionId,
  canReevaluate = false,
}: {
  missionId: string | null;
  canReevaluate?: boolean;
}) {
  const [report, setReport] = useState<MissionViabilityReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [alertsExpanded, setAlertsExpanded] = useState(false);

  useEffect(() => {
    setAlertsExpanded(false);
  }, [missionId]);

  const load = useCallback(async (signal?: AbortSignal) => {
    if (!missionId) {
      setReport(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await fetchMissionViabilityApi(missionId, signal);
      setReport(data);
    } catch (e) {
      if (!signal?.aborted) {
        setError(e instanceof Error ? e.message : 'Unable to evaluate mission viability.');
      }
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [missionId]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  async function handleReevaluate() {
    if (!missionId) return;
    setBusy(true);
    setError(null);
    try {
      const data = await reevaluateMissionViabilityApi(missionId);
      setReport(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to trigger re-evaluation.');
    } finally {
      setBusy(false);
    }
  }

  async function handleAck(alertId: string) {
    if (!missionId) return;
    setBusy(true);
    setError(null);
    try {
      await acknowledgeViabilityAlertApi(missionId, alertId, 'Reviewed in operational workspace.');
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to acknowledge alert.');
    } finally {
      setBusy(false);
    }
  }

  if (!missionId) return null;

  return (
    <section className="rounded-xl border border-[#17445b] bg-[#061a2b]/90 p-4 text-[#eaf7fc]">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-2 font-display text-sm font-extrabold">
            <AlertTriangle className="h-4 w-4 text-[#27e8f2]" aria-hidden="true" />
            Mission Viability Monitor
          </h3>
          <p className="mt-0.5 text-[11px] text-[#96b3c4]">
            {report?.disclaimer ?? 'Continuous operational assessment — never assumes UNKNOWN is VIABLE.'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {report ? (
            <span className={`rounded border px-2 py-0.5 font-mono text-[10px] font-bold ${STATUS_STYLE[report.overallStatus]}`}>
              {report.overallStatus}
            </span>
          ) : null}
          {canReevaluate ? (
            <button
              type="button"
              disabled={busy || loading}
              onClick={() => void handleReevaluate()}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#17445b] bg-[#041422] px-2.5 py-1 text-[11px] font-semibold text-[#7ef2d4] disabled:opacity-40"
            >
              <RefreshCw className={`h-3 w-3 ${busy || loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              Re-evaluate
            </button>
          ) : null}
        </div>
      </div>

      {error ? (
        <p role="alert" className="mt-2 rounded bg-[#ff4d61]/18 p-2 text-xs text-[#ff9aa6]">
          {error}
        </p>
      ) : null}

      {report ? (
        <div className="mt-3 space-y-3">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {Object.entries(report.dimensions).map(([name, dim]) => (
              <div key={name} className="rounded-lg border border-[#17445b]/80 bg-[#041422]/80 p-2">
                <p className="font-mono text-[10px] uppercase text-[#96b3c4]">{name}</p>
                <p className="mt-0.5 font-mono text-[11px] font-bold text-[#eaf7fc]">{dim.status}</p>
                <p className="text-[10px] text-[#96b3c4]">Freshness: {dim.freshness}</p>
              </div>
            ))}
          </div>

          {report.activeAlerts.length > 0 ? (
            <div className="space-y-1.5">
              <p className="font-mono text-[10px] font-bold uppercase text-[#96b3c4]">
                Active Alerts ({report.activeAlerts.length})
              </p>
              <div id="viability-active-alerts-list" className="space-y-1.5">
                {(alertsExpanded
                  ? report.activeAlerts
                  : report.activeAlerts.slice(0, INITIAL_ALERTS_COUNT)
                ).map((a) => (
                  <div
                    key={a.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#f59e0b]/35 bg-[#f59e0b]/10 p-2 text-xs"
                  >
                    <div>
                      <span className="font-mono text-[10px] font-bold text-[#fde68a]">[{a.severity}]</span>{' '}
                      <span className="text-[#eaf7fc]">{a.summary}</span>{' '}
                      <span className="font-mono text-[10px] text-[#96b3c4]">({a.status})</span>
                    </div>
                    {a.status === 'OPEN' ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleAck(a.id)}
                        className="cursor-pointer rounded border border-[#f59e0b]/50 px-2 py-0.5 text-[10px] font-bold text-[#fde68a]"
                      >
                        Acknowledge
                      </button>
                    ) : null}
                  </div>
                ))}
              </div>
              <ShowMoreToggle
                expanded={alertsExpanded}
                onToggle={() => setAlertsExpanded((prev) => !prev)}
                totalCount={report.activeAlerts.length}
                initialCount={INITIAL_ALERTS_COUNT}
                tone="dark"
                controlsId="viability-active-alerts-list"
                sectionLabel="active viability alerts"
              />
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
