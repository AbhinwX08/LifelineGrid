import { useCallback, useEffect, useRef, useState } from 'react';
import { Activity, AlertTriangle, RefreshCw } from 'lucide-react';
import {
  fetchCommandCentreTrendsApi,
  type OperationalTrendsPayload,
  type TrendPeriod,
} from '../../services/command-centre.service';
import { PeakChart } from '../interactive/PeakChart';

const PERIODS: TrendPeriod[] = ['Weekly', 'Monthly', 'Yearly'];

function getPeakLabel(labels: string[], data: number[]): string | null {
  if (labels.length === 0 || data.length === 0) return null;
  let peakIdx = 0;
  for (let i = 1; i < data.length; i++) {
    if ((data[i] ?? 0) > (data[peakIdx] ?? 0)) peakIdx = i;
  }
  return labels[peakIdx] ?? null;
}

export function OperationalTrends() {
  const [period, setPeriod] = useState<TrendPeriod>('Monthly');
  const [trends, setTrends] = useState<OperationalTrendsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const reqSeqRef = useRef(0);

  const load = useCallback((p: TrendPeriod, signal?: AbortSignal) => {
    const seq = ++reqSeqRef.current;
    setLoading(true);
    setError(null);
    fetchCommandCentreTrendsApi(p, signal)
      .then((res) => {
        if (signal?.aborted || reqSeqRef.current !== seq) return;
        setTrends(res);
      })
      .catch((err) => {
        if (signal?.aborted || reqSeqRef.current !== seq) return;
        setError(err instanceof Error ? err.message : 'Unable to load operational trends.');
      })
      .finally(() => {
        if (!signal?.aborted && reqSeqRef.current === seq) setLoading(false);
      });
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    load(period, controller.signal);
    return () => controller.abort();
  }, [period, load]);

  const handlePeriodChange = (next: string) => {
    if (next === 'Weekly' || next === 'Monthly' || next === 'Yearly') {
      setPeriod(next);
    }
  };

  return (
    <section
      aria-labelledby="dispatch-operational-trends-title"
      className="min-w-0 overflow-hidden rounded-2xl border border-[#1d516c] bg-[#071524] p-4 text-[#eef7fc] sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#17445b]/80 pb-3">
        <div className="flex items-center gap-2">
          <Activity className="h-4.5 w-4.5 text-[#23c7b7]" aria-hidden="true" />
          <div>
            <h2
              id="dispatch-operational-trends-title"
              className="font-display text-base font-extrabold text-white"
            >
              Operational Trends
            </h2>
            <p className="text-xs text-[#b8c8d6]">
              Understand mission activity and referral patterns across the selected period (synthetic demo database; displayed in IST).
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label="Select trends period" className="inline-flex rounded-lg border border-[#17445b] bg-[#0c1a29] p-0.5">
            {PERIODS.map((p) => (
              <button
                key={p}
                type="button"
                aria-pressed={period === p}
                onClick={() => setPeriod(p)}
                className={`cursor-pointer rounded-md px-2.5 py-1 font-mono text-[10px] font-bold transition-colors ${
                  period === p
                    ? 'bg-[#077d73] text-white'
                    : 'text-[#b8c8d6] hover:text-white'
                }`}
              >
                {p}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => load(period)}
            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#17445b] bg-[#101c2c] px-2.5 py-1.5 font-mono text-[10px] font-bold text-[#ddf5f1] hover:border-[#23c7b7]"
          >
            <RefreshCw className="h-3 w-3" aria-hidden="true" />
            Refresh
          </button>
        </div>
      </div>

      {error ? (
        <div role="alert" className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-[#ff4d61]/45 bg-[#261621] p-4 text-xs text-[#fecdd3]">
          <span className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            {error}
          </span>
          <button
            type="button"
            onClick={() => load(period)}
            className="cursor-pointer rounded-lg border border-[#ff9aa6]/45 bg-[#ff4d61]/20 px-3 py-1 font-bold text-white"
          >
            Retry
          </button>
        </div>
      ) : loading || !trends ? (
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <div className="h-[360px] rounded-2xl border border-[#17445b]/70 bg-[#101c2c]/70" />
          <div className="h-[360px] rounded-2xl border border-[#17445b]/70 bg-[#101c2c]/70" />
        </div>
      ) : (
        <div className="mt-4 min-w-0 max-w-full">
          {trends.metrics.missionsCreated.labels.length >= 2 ? (
            <p className="mb-1 text-center font-mono text-[10.5px] text-[#89a8ba]">
              Range:{' '}
              <span className="text-[#cfe4ee]">
                {trends.metrics.missionsCreated.labels[0]} –{' '}
                {trends.metrics.missionsCreated.labels[trends.metrics.missionsCreated.labels.length - 1]}
              </span>{' '}
              · {trends.metrics.missionsCreated.labels.length}{' '}
              {period === 'Yearly' ? 'monthly' : 'daily'} buckets
            </p>
          ) : null}

          <div className="grid min-w-0 gap-6 md:grid-cols-2">
            <PeakChart
              data={trends.metrics.missionsCreated.data}
              labels={trends.metrics.missionsCreated.labels}
              value={trends.metrics.missionsCreated.total}
              title="Mission volume"
              caption={`Peak: ${trends.metrics.missionsCreated.peak}${
                getPeakLabel(
                  trends.metrics.missionsCreated.labels,
                  trends.metrics.missionsCreated.data
                )
                  ? ` (${getPeakLabel(
                      trends.metrics.missionsCreated.labels,
                      trends.metrics.missionsCreated.data
                    )})`
                  : ''
              } · ${trends.metrics.missionsCreated.sourceTable}`}
              updatedText={`Synthetic DB · ${period}`}
              trend="none"
              accent="#23c7b7"
              periods={PERIODS}
              period={period}
              onPeriodChange={handlePeriodChange}
              maxWidth={360}
              formatValue={(v) => `${Math.round(v)} missions`}
              ariaSummary={`Mission volume for ${period}: total ${trends.metrics.missionsCreated.total} missions from ${trends.metrics.missionsCreated.sourceTable}.`}
            />

            <PeakChart
              data={trends.metrics.referralsAccepted.data}
              labels={trends.metrics.referralsAccepted.labels}
              value={trends.referralAcceptance.ratePercent ?? 0}
              valueSuffix={trends.referralAcceptance.ratePercent === null ? '' : '%'}
              decimals={trends.referralAcceptance.ratePercent === null ? 0 : 1}
              title="Referral acceptance rate"
              caption={`${trends.referralAcceptance.acceptedCount} accepted / ${trends.referralAcceptance.totalCount} total (${trends.referralAcceptance.declinedCount} declined)`}
              updatedText={`IST display · ${period}`}
              trend="none"
              accent="#2e85ff"
              periods={PERIODS}
              period={period}
              onPeriodChange={handlePeriodChange}
              maxWidth={360}
              formatValue={(v) => `${Math.round(v)} accepted`}
              ariaSummary={`Referral acceptance rate for ${period}: ${trends.referralAcceptance.acceptedCount} accepted out of ${trends.referralAcceptance.totalCount} total referrals.`}
            />
          </div>
        </div>
      )}
    </section>
  );
}

export default OperationalTrends;
