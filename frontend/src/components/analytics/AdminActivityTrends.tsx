import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, RefreshCw, ShieldCheck } from 'lucide-react';
import { formatIstDateTimeSeconds } from '../../utils/datetime';
import {
  fetchCommandCentreTrendsApi,
  type OperationalTrendsPayload,
  type TrendPeriod,
} from '../../services/command-centre.service';
import { PeakChart } from '../interactive/PeakChart';

const PERIODS: TrendPeriod[] = ['Weekly', 'Monthly', 'Yearly'];

export function AdminActivityTrends() {
  const [period, setPeriod] = useState<TrendPeriod>('Monthly');
  const [trends, setTrends] = useState<OperationalTrendsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback((p: TrendPeriod, signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    fetchCommandCentreTrendsApi(p, signal)
      .then((res) => {
        if (!signal?.aborted) setTrends(res);
      })
      .catch((err) => {
        if (!signal?.aborted) {
          setError(err instanceof Error ? err.message : 'Unable to load governance trends.');
        }
      })
      .finally(() => {
        if (!signal?.aborted) setLoading(false);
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
      aria-labelledby="admin-activity-trends-title"
      className="lg-admin-panel space-y-4 p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#17445b]/80 pb-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4.5 w-4.5 text-[#23c7b7]" aria-hidden="true" />
          <div>
            <h2
              id="admin-activity-trends-title"
              className="font-display text-base font-extrabold text-[#eaf7fc]"
            >
              Platform Activity &amp; Governance Trends
            </h2>
            <p className="text-xs text-[#b8c8d6]">
              Separate verified series from persisted database tables (synthetic demo environment). No patient PII included.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label="Select governance trend period" className="inline-flex rounded-lg border border-[#17445b] bg-[#061c2c] p-0.5">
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
            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#17445b] bg-[#0d2b40] px-2.5 py-1.5 font-mono text-[10px] font-bold text-[#ddf5f1] hover:border-[#23c7b7]"
          >
            <RefreshCw className="h-3 w-3" aria-hidden="true" />
            Refresh
          </button>
        </div>
      </div>

      {error ? (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-xl border border-[#ff4d61]/45 bg-[#261621] p-4 text-xs text-[#fecdd3]">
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
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-[340px] rounded-2xl border border-[#17445b]/70 bg-[#061c2c]" />
          ))}
        </div>
      ) : (
        <>
          <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
            <PeakChart
              data={trends.metrics.missionsCreated.data}
              labels={trends.metrics.missionsCreated.labels}
              value={trends.metrics.missionsCreated.total}
              title="Platform mission activity"
              caption={`Peak bucket: ${trends.metrics.missionsCreated.peak} · source: care_missions`}
              updatedText={`Synthetic DB · ${period}`}
              accent="#23c7b7"
              periods={PERIODS}
              period={period}
              onPeriodChange={handlePeriodChange}
              maxWidth={320}
              formatValue={(v) => `${Math.round(v)} missions`}
            />

            <PeakChart
              data={trends.metrics.referralsAccepted.data}
              labels={trends.metrics.referralsAccepted.labels}
              value={trends.metrics.referralsAccepted.total}
              title="Accepted referral activity"
              caption={`${trends.referralAcceptance.acceptedCount} accepted of ${trends.referralAcceptance.totalCount} total`}
              updatedText={`IST display · ${period}`}
              accent="#2e85ff"
              periods={PERIODS}
              period={period}
              onPeriodChange={handlePeriodChange}
              maxWidth={320}
              formatValue={(v) => `${Math.round(v)} accepted`}
            />

            <PeakChart
              data={trends.metrics.trustnetActivity.data}
              labels={trends.metrics.trustnetActivity.labels}
              value={trends.metrics.trustnetActivity.total}
              title="TRUSTNET verification events"
              caption="Activity count only — not a quality score"
              updatedText={`audit_events · ${period}`}
              accent="#00c99a"
              periods={PERIODS}
              period={period}
              onPeriodChange={handlePeriodChange}
              maxWidth={320}
              formatValue={(v) => `${Math.round(v)} events`}
            />
          </div>

          <p className="rounded-xl border border-[#17445b] bg-[#061c2c] px-3.5 py-2 font-mono text-[11px] text-[#b8c8d6]">
            Data Origin: {trends.dataOrigin} · Captured: {formatIstDateTimeSeconds(trends.capturedAt)} · Display Time Zone: IST (UTC+05:30). All series reflect persisted synthetic demo records in tenant scope.
          </p>
        </>
      )}
    </section>
  );
}

export default AdminActivityTrends;
