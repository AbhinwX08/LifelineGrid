import { useCallback, useEffect, useMemo, useState } from 'react';
import { formatIstDate } from '../utils/datetime';
import { CloudSun, Download, Globe2, RefreshCw, ShieldCheck } from 'lucide-react';
import {
  fetchPublicStatsOverview,
  fetchTricityWeather,
  refreshPublicStatsApi,
  type PublicStatRow,
  type PublicStatsOverviewPayload,
  type WeatherPayload,
} from '../services/public-stats.service';
import { LoadingState } from '../components/ui/LoadingState';
import { ErrorBanner } from '../components/ui/ErrorBanner';

function LineTrendChart({ rows, unit }: { rows: PublicStatRow[]; unit: string }) {
  const valid = rows.filter((r) => r.value !== null) as Array<PublicStatRow & { value: number }>;
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (valid.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-slate-300 px-4 py-8 text-center text-sm text-slate-500">
        No numeric observations available for this indicator. Missing values are preserved (never zeroed).
      </p>
    );
  }

  const W = 680;
  const H = 220;
  const padL = 56;
  const padR = 24;
  const padT = 18;
  const padB = 34;
  const vals = valid.map((r) => r.value);
  const minV = Math.min(...vals);
  const maxV = Math.max(...vals);
  const span = maxV - minV || 1;
  const xOf = (i: number) =>
    valid.length === 1 ? W / 2 : padL + (i / (valid.length - 1)) * (W - padL - padR);
  const yOf = (v: number) => padT + (1 - (v - minV) / span) * (H - padT - padB);

  const linePath = valid.map((r, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yOf(r.value).toFixed(1)}`).join(' ');
  const areaPath = `${linePath} L${xOf(valid.length - 1).toFixed(1)},${H - padB} L${xOf(0).toFixed(1)},${H - padB} Z`;
  const active = hoverIdx !== null ? valid[hoverIdx] : valid[valid.length - 1];

  const formatNum = (n: number) =>
    Math.abs(n) >= 1_000_000 ? `${(n / 1_000_000_000 >= 1 ? (n / 1_000_000_000).toFixed(3) + 'B' : (n / 1_000_000).toFixed(1) + 'M')}` : n.toFixed(2);

  return (
    <div>
      {active && (
        <div className="mb-2 flex flex-wrap items-baseline gap-3 text-sm">
          <span className="font-mono text-lg font-bold text-[#0b3948]">
            {formatNum(active.value)} <span className="text-xs font-normal text-slate-600">{unit}</span>
          </span>
          <span className="font-mono text-xs text-slate-600">Year {active.reportingYear}</span>
          {active.yoyChangePct !== null && (
            <span className={`font-mono text-xs font-semibold ${active.yoyChangePct >= 0 ? 'text-emerald-700' : 'text-amber-700'}`}>
              YoY: {active.yoyChangePct >= 0 ? '+' : ''}{active.yoyChangePct}%
            </span>
          )}
        </div>
      )}
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full overflow-visible" role="img" aria-label={`Historical trend chart (${unit})`}>
        <defs>
          <linearGradient id="lgPubArea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#077d73" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#077d73" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        <line x1={padL} y1={padT} x2={padL} y2={H - padB} stroke="#cbd5e1" />
        <line x1={padL} y1={H - padB} x2={W - padR} y2={H - padB} stroke="#cbd5e1" />
        <text x={padL - 8} y={padT + 4} textAnchor="end" fontSize="10" fill="#64748b">{formatNum(maxV)}</text>
        <text x={padL - 8} y={H - padB} textAnchor="end" fontSize="10" fill="#64748b">{formatNum(minV)}</text>
        <path d={areaPath} fill="url(#lgPubArea)" />
        <path d={linePath} fill="none" stroke="#077d73" strokeWidth="2.5" strokeLinejoin="round" />
        {valid.map((r, i) => (
          <g key={r.reportingYear} onMouseEnter={() => setHoverIdx(i)} onMouseLeave={() => setHoverIdx(null)}>
            <circle cx={xOf(i)} cy={yOf(r.value)} r={hoverIdx === i ? 6 : 3.5} fill={hoverIdx === i ? '#0b3948' : '#077d73'} stroke="#fff" strokeWidth="1.5" className="cursor-pointer" />
            {(i === 0 || i === valid.length - 1 || i % Math.max(1, Math.ceil(valid.length / 6)) === 0) && (
              <text x={xOf(i)} y={H - 12} textAnchor="middle" fontSize="10" fill="#475569">{r.reportingYear}</text>
            )}
          </g>
        ))}
      </svg>
    </div>
  );
}

function ComparisonBarChart({ rows, label }: { rows: PublicStatRow[]; label: string }) {
  const valid = rows.filter((r) => r.value !== null) as Array<PublicStatRow & { value: number }>;
  if (valid.length === 0) return null;
  const maxV = Math.max(...valid.map((r) => r.value), 1);

  return (
    <div className="space-y-2.5" role="region" aria-label={label}>
      {valid.map((r) => {
        const pct = Math.max(4, Math.round((r.value / maxV) * 100));
        const isIndia = r.countryCode === 'IND';
        return (
          <div key={`${r.indicatorCode}-${r.countryCode}`}>
            <div className="mb-1 flex justify-between text-xs">
              <span className={isIndia ? 'font-bold text-[#077d73]' : 'text-slate-700'}>
                {r.regionLabel} ({r.reportingYear})
              </span>
              <span className="font-mono font-semibold text-slate-900">
                {r.value.toFixed(2)} {r.unit}
              </span>
            </div>
            <div className="h-3 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className={`h-full rounded-full ${isIndia ? 'bg-[#077d73]' : 'bg-[#2a6f8f]'}`}
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function PublicStatsPage() {
  const [overview, setOverview] = useState<PublicStatsOverviewPayload | null>(null);
  const [weather, setWeather] = useState<WeatherPayload | null>(null);
  const [selectedKey, setSelectedKey] = useState<string>('WORLD_BANK:SP.POP.TOTL');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const [ov, wx] = await Promise.all([
        fetchPublicStatsOverview(signal),
        fetchTricityWeather(false, signal),
      ]);
      if (signal?.aborted) return;
      setOverview(ov);
      setWeather(wx);
      const keys = Object.keys(ov.series);
      if (keys.length > 0 && !ov.series[selectedKey]) {
        setSelectedKey(keys[0]!);
      }
    } catch (err) {
      if (!signal?.aborted) {
        setError(err instanceof Error ? err.message : 'Unable to load public statistics.');
      }
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [selectedKey]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  async function handleRefresh() {
    setRefreshing(true);
    setError(null);
    try {
      await refreshPublicStatsApi();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Refresh failed — previous valid records preserved.');
    } finally {
      setRefreshing(false);
    }
  }

  function exportCsv() {
    const rows = overview?.series[selectedKey] ?? [];
    if (rows.length === 0) return;
    const header = 'provider,indicator_code,country_code,reporting_year,value,unit,yoy_change_pct,license,retrieved_at\n';
    const body = rows
      .map((r) => [r.provider, r.indicatorCode, r.countryCode, r.reportingYear, r.value ?? '', `"${r.unit}"`, r.yoyChangePct ?? '', `"${r.license}"`, r.retrievedAt].join(','))
      .join('\n');
    const blob = new Blob([header + body], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lifeline-${selectedKey.replace(':', '_').toLowerCase()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const seriesKeys = useMemo(() => Object.keys(overview?.series ?? {}), [overview]);
  const activeRows = overview?.series[selectedKey] ?? [];
  const activeMeta = activeRows[0];
  const validVals = activeRows.map((r) => r.value).filter((v): v is number => v !== null);
  const avgVal = validVals.length ? validVals.reduce((a, b) => a + b, 0) / validVals.length : null;
  const bedCompare = (overview?.comparison ?? []).filter((r) => r.indicatorCode === 'SH.MED.BEDS.ZS');
  const whoKeys = seriesKeys.filter((k) => k.startsWith('WHO_GHO:'));

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-300 bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-900">
            <Globe2 className="h-3.5 w-3.5" aria-hidden="true" />
            REAL PUBLIC STATISTICS · SEPARATE FROM SYNTHETIC OPS
          </div>
          <h1 className="mt-2 font-display text-2xl font-bold text-[#0b2333] sm:text-3xl">
            India Public Health, Road Safety & Environmental Context
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-600">
            Sourced directly from World Bank Open Data, WHO Global Health Observatory, and Open-Meteo (zero paid APIs, full source attribution). Never mixed with LifelineGrid synthetic patients or simulated hospital capacity.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={exportCsv}
            disabled={activeRows.length === 0}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => void handleRefresh()}
            disabled={refreshing}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#077d73] px-3 py-2 text-xs font-semibold text-white hover:brightness-110 disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
            {refreshing ? 'Refreshing…' : 'Refresh Sources'}
          </button>
        </div>
      </div>

      {error && <ErrorBanner message={error} />}

      {loading ? (
        <LoadingState label="Retrieving real public statistics from World Bank, WHO GHO & Open-Meteo…" />
      ) : (
        <>
          {/* 1. Interactive World Bank / WHO Trend Chart */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <span className="rounded bg-emerald-100 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-900">
                  EXTERNAL_PUBLIC
                </span>
                <h2 className="mt-1 font-display text-lg font-bold text-slate-900">
                  {activeMeta?.indicatorName ?? 'Select an indicator'}
                </h2>
              </div>
              <select
                aria-label="Select public health indicator"
                value={selectedKey}
                onChange={(e) => setSelectedKey(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900"
              >
                {seriesKeys.map((k) => {
                  const sample = overview?.series[k]?.[0];
                  return (
                    <option key={k} value={k}>
                      [{sample?.provider}] {sample?.indicatorName ?? k}
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="mt-4">
              <LineTrendChart rows={activeRows} unit={activeMeta?.unit ?? ''} />
            </div>

            {activeMeta && (
              <div className="mt-4 grid gap-3 rounded-xl bg-slate-50 p-3 text-xs text-slate-700 sm:grid-cols-3">
                <div><strong>Min / Max:</strong> {validVals.length ? `${Math.min(...validVals).toFixed(2)} / ${Math.max(...validVals).toFixed(2)} ${activeMeta.unit}` : 'N/A'}</div>
                <div><strong>Mean:</strong> {avgVal !== null ? `${avgVal.toFixed(2)} ${activeMeta.unit}` : 'N/A'}</div>
                <div><strong>License:</strong> {activeMeta.license}</div>
                <div className="sm:col-span-3 text-[12px] text-slate-600">
                  Source: {activeMeta.datasetName} · Retrieved: {formatIstDate(activeMeta.retrievedAt)} · {activeMeta.methodologyNote}
                </div>
              </div>
            )}
          </section>

          {/* 2. Global Comparator + WHO GHO Split */}
          <div className="grid gap-5 lg:grid-cols-2">
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <span className="rounded bg-emerald-100 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-900">
                EXTERNAL_PUBLIC · WORLD BANK
              </span>
              <h2 className="mt-1 font-display text-base font-bold text-slate-900">
                Hospital Beds per 1,000 People (Latest Available)
              </h2>
              <p className="mb-4 text-xs text-slate-500">
                Historical national capacity — NOT real-time hospital availability.
              </p>
              <ComparisonBarChart rows={bedCompare} label="Hospital beds comparison across 5 countries" />
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <span className="rounded bg-sky-100 px-2 py-0.5 font-mono text-[10px] font-bold text-sky-900">
                EXTERNAL_PUBLIC · WHO GHO ODATA
              </span>
              <h2 className="mt-1 font-display text-base font-bold text-slate-900">
                WHO Global Health Observatory — India
              </h2>
              <div className="mt-3 space-y-3">
                {whoKeys.length === 0 ? (
                  <p className="text-xs text-slate-500">WHO GHO indicators unavailable; click Refresh Sources.</p>
                ) : (
                  whoKeys.map((k) => {
                    const list = overview?.series[k] ?? [];
                    const latest = [...list].reverse().find((x) => x.value !== null);
                    return (
                      <div key={k} className="rounded-xl border border-slate-200 p-3">
                        <p className="text-xs font-bold text-slate-900">{latest?.indicatorName ?? k}</p>
                        <p className="mt-1 font-mono text-base font-bold text-[#0b3948]">
                          {latest?.value !== null && latest?.value !== undefined ? `${latest.value.toFixed(2)} ${latest.unit}` : 'Unavailable'}
                          <span className="ml-2 text-xs font-normal text-slate-500">
                            Year {latest?.reportingYear ?? 'N/A'}
                          </span>
                        </p>
                        <p className="mt-1 text-[10px] text-slate-500">{latest?.methodologyNote}</p>
                      </div>
                    );
                  })
                )}
              </div>
            </section>
          </div>

          {/* 3. Live External Weather (Open-Meteo) */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center gap-2">
              <CloudSun className="h-5 w-5 text-[#077d73]" aria-hidden="true" />
              <h2 className="font-display text-base font-bold text-slate-900">
                Tricity Regional Weather Context (Open-Meteo)
              </h2>
              <span className="rounded bg-amber-100 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-900">
                EXTERNAL_WEATHER
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-500">{weather?.disclaimer}</p>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              {(weather?.locations ?? []).map((loc) => (
                <div key={loc.key} className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-bold text-slate-900">{loc.label}</p>
                    <span className={`rounded px-1.5 py-0.5 font-mono text-[9px] font-bold ${loc.isStaleFallback ? 'bg-amber-200 text-amber-900' : 'bg-emerald-100 text-emerald-900'}`}>
                      {loc.isStaleFallback ? 'FALLBACK' : 'LIVE'}
                    </span>
                  </div>
                  <p className="mt-2 font-mono text-2xl font-bold text-[#0b3948]">
                    {loc.temperatureC.toFixed(1)}°C
                  </p>
                  <p className="mt-1 text-[11px] text-slate-600">
                    Humidity {loc.relativeHumidityPct ?? '—'}% · Wind {loc.windSpeedKph ?? '—'} km/h · Precip {loc.precipitationMm ?? 0} mm
                  </p>
                  <p className="mt-1 font-mono text-[10px] text-slate-500">
                    Obs: {loc.observedAt} · {loc.license}
                  </p>
                </div>
              ))}
            </div>
          </section>

          {/* 4. Free Provider Transparency Matrix */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-[#077d73]" aria-hidden="true" />
              <h2 className="font-display text-base font-bold text-slate-900">
                Integrated Free API & Open-Data Provider Status
              </h2>
            </div>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-[10px] uppercase tracking-wider text-slate-500">
                    <th className="py-2 pr-3">Provider</th>
                    <th className="py-2 pr-3">Tier / Key</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 pr-3">License</th>
                    <th className="py-2">Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(overview?.providers ?? []).map((p) => (
                    <tr key={p.key}>
                      <td className="py-2.5 pr-3 font-semibold text-slate-900">{p.name}</td>
                      <td className="py-2.5 pr-3 font-mono text-[10px] text-slate-600">
                        {p.freeTier} {p.apiKeyRequired ? '(Key Required)' : '(No Key)'}
                      </td>
                      <td className="py-2.5 pr-3">
                        <span className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${p.configured ? 'bg-emerald-100 text-emerald-900' : 'bg-amber-100 text-amber-900'}`}>
                          {p.configured ? 'CONFIGURED' : 'UNCONFIGURED'}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 text-slate-600">{p.license}</td>
                      <td className="py-2.5 text-slate-600">{p.notes}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
