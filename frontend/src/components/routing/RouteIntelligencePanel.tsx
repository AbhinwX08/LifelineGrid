import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Compass, Radio, RefreshCw, Route, ShieldAlert } from 'lucide-react';
import {
  checkMissionRouteDeviation,
  fetchMissionRouteIntelligence,
  recalculateMissionRoute,
  requestTrafficAssistanceApi,
  selectRouteAlternativeApi,
  type MissionRouteIntelligenceDto,
} from '../../services/routing.service';

interface RouteIntelligencePanelProps {
  missionId: string;
  canManageRoute?: boolean;
  canRequestTrafficAssistance?: boolean;
}

export function RouteIntelligencePanel({
  missionId,
  canManageRoute = false,
  canRequestTrafficAssistance = false,
}: RouteIntelligencePanelProps) {
  const [data, setData] = useState<MissionRouteIntelligenceDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [authority, setAuthority] = useState('');
  const [corridor, setCorridor] = useState('');
  const [assistReason, setAssistReason] = useState('');

  const load = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const res = await fetchMissionRouteIntelligence(missionId, signal);
        if (!signal?.aborted) {
          setData(res);
          setError(null);
        }
      } catch (err) {
        if (!signal?.aborted) {
          setError(err instanceof Error ? err.message : 'Unable to load route intelligence.');
        }
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [missionId]
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const handleRecalculate = async () => {
    setBusy(true);
    setNotice(null);
    try {
      await recalculateMissionRoute(missionId, {
        changeReason: 'Authorized operator route refresh',
      });
      await load();
      setNotice('Route version recalculated and recorded.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Route recalculation failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeviationCheck = async () => {
    setBusy(true);
    setNotice(null);
    try {
      const res = await checkMissionRouteDeviation(missionId);
      await load();
      setNotice(res.evaluation.explanation);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Deviation check failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSelectAlt = async (altId: string, label: string) => {
    setBusy(true);
    setNotice(null);
    try {
      await selectRouteAlternativeApi(missionId, altId, `Selected alternative: ${label}`);
      await load();
      setNotice(`Selected alternative route "${label}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not select alternative route.');
    } finally {
      setBusy(false);
    }
  };

  const handleTrafficRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authority.trim() || !corridor.trim() || !assistReason.trim()) return;
    setBusy(true);
    setNotice(null);
    try {
      await requestTrafficAssistanceApi(missionId, {
        intendedRecipientAuthority: authority.trim(),
        corridorSummary: corridor.trim(),
        reason: assistReason.trim(),
        communicationMethod: 'MANUAL_PHONE_OR_DESK_LOG',
      });
      setAuthority('');
      setCorridor('');
      setAssistReason('');
      await load();
      setNotice('Manual traffic assistance record logged (no external authority contacted).');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not log traffic assistance request.');
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="rounded-xl border border-[#17445b] bg-[#061a2b] p-4 text-xs text-[#a9c2d0]">
        Loading route intelligence...
      </div>
    );
  }

  return (
    <section className="space-y-4 rounded-xl border border-[#17445b] bg-[#061a2b] p-4 text-[#eaf7fc]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Route className="h-4 w-4 text-[#27e8f2]" aria-hidden="true" />
          <h3 className="text-sm font-bold">Route Intelligence &amp; Traffic Coordination</h3>
          {data?.routePlan?.activeVersion && (
            <span className="rounded-full border border-[#27e8f2]/40 bg-[#27e8f2]/10 px-2 py-0.5 font-mono text-[10px] font-bold text-[#7ef2f7]">
              v{data.routePlan.active_version_number} · {data.routePlan.activeVersion.routing_provider}
            </span>
          )}
        </div>
        {canManageRoute && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={handleDeviationCheck}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#17445b] bg-[#0a263b] px-2.5 py-1.5 text-[11px] font-semibold text-[#cde3ee] hover:border-[#27e8f2]"
            >
              <Compass className="h-3.5 w-3.5" aria-hidden="true" />
              Check deviation
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleRecalculate}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#077d73] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:brightness-110"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Recalculate
            </button>
          </div>
        )}
      </div>

      {error && (
        <div className="rounded-lg border border-[#ff4d61]/45 bg-[#2a161c] p-2.5 text-xs text-[#ffb3bc]">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-lg border border-[#00c99a]/40 bg-[#092826] p-2.5 text-xs text-[#8ef5d9]">
          {notice}
        </div>
      )}

      {data && (
        <>
          {/* ETA, Traffic & GPS freshness summary */}
          <div className="grid gap-2 sm:grid-cols-3">
            <div className="rounded-lg border border-[#17445b] bg-[#051422] p-3">
              <p className="font-mono text-[10px] uppercase text-[#88aec2]">ETA Status</p>
              <p className="mt-1 text-xs font-bold text-[#eaf7fc]">
                {data.eta.etaMinSeconds !== null && data.eta.etaMaxSeconds !== null
                  ? `${Math.max(1, Math.round(data.eta.etaMinSeconds / 60))}–${Math.max(2, Math.round(data.eta.etaMaxSeconds / 60))} min`
                  : 'ETA unavailable'}
              </p>
              <p className="mt-0.5 font-mono text-[10px] text-[#ffd38f]">{data.eta.classification}</p>
            </div>
            <div className="rounded-lg border border-[#17445b] bg-[#051422] p-3">
              <p className="font-mono text-[10px] uppercase text-[#88aec2]">Traffic Data</p>
              <p className="mt-1 text-xs font-bold text-[#eaf7fc]">{data.traffic.trafficStatus}</p>
              <p className="mt-0.5 text-[10px] text-[#a9c2d0]">{data.traffic.note}</p>
            </div>
            <div className="rounded-lg border border-[#17445b] bg-[#051422] p-3">
              <p className="font-mono text-[10px] uppercase text-[#88aec2]">Location &amp; Deviation</p>
              <p className="mt-1 text-xs font-bold text-[#eaf7fc]">
                {data.ambulance?.gpsFreshness ?? 'UNKNOWN'} · {data.deviation.status}
              </p>
              <p className="mt-0.5 text-[10px] text-[#a9c2d0]">{data.deviation.explanation}</p>
            </div>
          </div>

          {data.deviation.status === 'DEVIATED' && (
            <div className="flex items-start gap-2 rounded-lg border border-[#ffb547]/50 bg-[#2a2114] p-2.5 text-xs text-[#fde68a]">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{data.deviation.explanation}</span>
            </div>
          )}

          {/* Alternative routes comparison */}
          <div className="space-y-2">
            <p className="font-mono text-[10px] font-bold uppercase text-[#88aec2]">
              Alternative Routes
            </p>
            {data.alternatives.length === 0 ? (
              <p className="rounded-lg border border-dashed border-[#17445b] p-2.5 text-xs text-[#a9c2d0]">
                {data.alternativesNote}
              </p>
            ) : (
              <ul className="space-y-2">
                {data.alternatives.map((alt) => (
                  <li
                    key={alt.id}
                    className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border p-2.5 text-xs ${
                      alt.is_selected
                        ? 'border-[#00c99a]/60 bg-[#092826]/70'
                        : 'border-[#17445b] bg-[#051422]'
                    }`}
                  >
                    <div>
                      <p className="font-bold text-[#eaf7fc]">
                        {alt.alternative_label}{' '}
                        {alt.is_selected && (
                          <span className="ml-1 rounded bg-[#00c99a]/20 px-1.5 py-0.5 text-[10px] text-[#7ef2d4]">
                            Selected
                          </span>
                        )}
                      </p>
                      <p className="font-mono text-[10px] text-[#a9c2d0]">
                        {(alt.distance_meters / 1000).toFixed(2)} km · ~
                        {Math.max(1, Math.round(alt.estimated_duration_seconds / 60))} min
                        {alt.comparison_note ? ` · ${alt.comparison_note}` : ''}
                      </p>
                    </div>
                    {canManageRoute && !alt.is_selected && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleSelectAlt(alt.id, alt.alternative_label)}
                        className="cursor-pointer rounded-md border border-[#27e8f2]/50 px-2.5 py-1 text-[10px] font-bold text-[#7ef2f7] hover:bg-[#27e8f2]/10"
                      >
                        Use route
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Controlled Manual Traffic Coordination */}
          <div className="lg-form-surface space-y-2 border-t border-[#17445b]/70 pt-3">
            <div className="flex items-center gap-2">
              <Radio className="h-3.5 w-3.5 text-[#ffd38f]" aria-hidden="true" />
              <p className="font-mono text-[10px] font-bold uppercase text-[#ffd38f]">
                Traffic Coordination (Manual Log Only — No Signal Control)
              </p>
            </div>
            {data.trafficAssistanceRequests.length > 0 && (
              <ul className="space-y-1.5 text-xs">
                {data.trafficAssistanceRequests.map((req) => (
                  <li
                    key={req.id}
                    className="rounded-lg border border-[#17445b] bg-[#051422] p-2.5"
                  >
                    <div className="flex flex-wrap justify-between gap-1">
                      <span className="font-bold text-[#eaf7fc]">
                        {req.reference_identifier} · {req.intended_recipient_authority}
                      </span>
                      <span className="font-mono text-[10px] text-[#ffd38f]">
                        {req.approval_state}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-[#a9c2d0]">{req.corridor_summary}</p>
                  </li>
                ))}
              </ul>
            )}
            {canRequestTrafficAssistance && (
              <form onSubmit={handleTrafficRequest} className="grid gap-2 sm:grid-cols-3">
                <input
                  value={authority}
                  onChange={(e) => setAuthority(e.target.value)}
                  placeholder="Traffic desk / authority"
                  aria-label="Intended recipient authority"
                  className="rounded-lg border border-[#17445b] bg-[#051422] px-2.5 py-1.5 text-xs text-[#eaf7fc] placeholder-[#6c8ea3]"
                />
                <input
                  value={corridor}
                  onChange={(e) => setCorridor(e.target.value)}
                  placeholder="Corridor summary"
                  aria-label="Corridor summary"
                  className="rounded-lg border border-[#17445b] bg-[#051422] px-2.5 py-1.5 text-xs text-[#eaf7fc] placeholder-[#6c8ea3]"
                />
                <div className="flex gap-2">
                  <input
                    value={assistReason}
                    onChange={(e) => setAssistReason(e.target.value)}
                    placeholder="Reason"
                    aria-label="Traffic assistance reason"
                    className="min-w-0 flex-1 rounded-lg border border-[#17445b] bg-[#051422] px-2.5 py-1.5 text-xs text-[#eaf7fc] placeholder-[#6c8ea3]"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="cursor-pointer rounded-lg bg-[#077d73] px-3 py-1.5 text-[11px] font-bold text-white hover:brightness-110"
                  >
                    Log
                  </button>
                </div>
              </form>
            )}
            <p className="flex items-start gap-1.5 text-[10px] text-[#88aec2]">
              <ShieldAlert className="mt-0.5 h-3 w-3 shrink-0 text-[#ffd38f]" aria-hidden="true" />
              <span>
                No third-party map data or traffic signals are modified. Priority passage is never
                guaranteed without confirmed human authority response.
              </span>
            </p>
          </div>
        </>
      )}
    </section>
  );
}
