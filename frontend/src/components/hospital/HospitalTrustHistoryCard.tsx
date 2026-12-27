import { AlertTriangle, RefreshCw, ShieldCheck } from 'lucide-react';
import { formatIstDateTime } from '../../utils/datetime';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  fetchHospitalTrustHistoryApi,
  fetchResourceEvidenceApi,
  type EvidenceRecordItem,
  type HospitalTrustHistoryPayload,
  type TrustnetPassportStatus,
} from '../../services/trustnet.service';
import { TrustnetStatusBadge } from '../trustnet/TrustnetStatusBadge';

interface HospitalTrustHistoryCardProps {
  hospitalId: string;
  passportStatus?: string | null;
}

type DateWindow = 'ALL' | '7D' | '30D';

function toBadgeStatus(raw: string | null | undefined): TrustnetPassportStatus {
  if (raw === 'VERIFIED_CURRENT' || raw === 'REPORTED' || raw === 'STALE' || raw === 'SUSPENDED') {
    return raw;
  }
  if (raw === 'SUSPENDED_OUT_OF_SERVICE') return 'SUSPENDED';
  return 'UNKNOWN';
}

export function HospitalTrustHistoryCard({
  hospitalId,
  passportStatus,
}: HospitalTrustHistoryCardProps) {
  const [history, setHistory] = useState<HospitalTrustHistoryPayload | null>(null);
  const [evidence, setEvidence] = useState<EvidenceRecordItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [stateFilter, setStateFilter] = useState<string>('ALL');
  const [windowFilter, setWindowFilter] = useState<DateWindow>('ALL');

  const load = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      try {
        const [histRes, evRes] = await Promise.allSettled([
          fetchHospitalTrustHistoryApi(hospitalId, signal),
          fetchResourceEvidenceApi(hospitalId, signal),
        ]);
        if (signal?.aborted) return;

        if (histRes.status === 'fulfilled') {
          setHistory(histRes.value);
        } else {
          setHistory(null);
          setError(
            histRes.reason instanceof Error
              ? histRes.reason.message
              : 'Unable to load Hospital Trust History.'
          );
        }

        if (evRes.status === 'fulfilled') {
          setEvidence(evRes.value);
        } else {
          setEvidence([]);
        }
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [hospitalId]
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const filteredEvidence = useMemo(() => {
    const nowMs = Date.now();
    const maxAgeMs =
      windowFilter === '7D'
        ? 7 * 86_400_000
        : windowFilter === '30D'
          ? 30 * 86_400_000
          : null;

    return evidence.filter((item) => {
      const normalized = toBadgeStatus(item.verification_state);
      if (stateFilter !== 'ALL' && normalized !== stateFilter) return false;
      if (maxAgeMs !== null) {
        const ts = new Date(item.verified_at || item.created_at).getTime();
        if (Number.isFinite(ts) && nowMs - ts > maxAgeMs) return false;
      }
      return true;
    });
  }, [evidence, stateFilter, windowFilter]);

  return (
    <section
      aria-label="Hospital Trust History"
      className="lg-hosp-panel space-y-4 p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#17445b] pb-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4.5 w-4.5 text-[#7ef2d4]" aria-hidden="true" />
          <div>
            <h2 className="font-display text-base font-extrabold text-[#eaf7fc]">
              Hospital Trust History (Raw Persisted Facts)
            </h2>
            <p className="text-[11px] text-[#96b3c4]">
              Factual counts from acknowledged handovers and referral records — no AI trust score.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {passportStatus ? (
            <TrustnetStatusBadge status={toBadgeStatus(passportStatus)} />
          ) : null}
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#17445b] bg-[#061a2b] px-3 py-1.5 font-mono text-[11px] font-semibold text-[#c6dce8] hover:border-[#27e8f2] hover:text-white disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Refresh
          </button>
        </div>
      </div>

      {loading ? (
        <p role="status" className="text-xs text-[#96b3c4]">
          Loading Hospital Trust History and evidence provenance...
        </p>
      ) : null}

      {!loading && error ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#ff7888]/40 bg-[#ff7888]/10 p-3.5 text-xs text-[#ffccd3]"
        >
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => void load()}
            className="cursor-pointer rounded-md border border-[#ff7888]/50 px-2.5 py-1 font-mono text-[11px] font-bold hover:bg-[#ff7888]/20"
          >
            Retry
          </button>
        </div>
      ) : null}

      {!loading && !error && history ? (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-[#17445b] bg-[#061a2b] p-4">
              <p className="font-mono text-[10px] text-[#96b3c4] uppercase">Handover Match</p>
              <p className="mt-1 font-display text-xl font-extrabold text-[#eaf7fc]">
                {history.handoverMatch.percentage === null
                  ? 'INSUFFICIENT HISTORY'
                  : `${history.handoverMatch.percentage}%`}
              </p>
              <p className="mt-1 font-mono text-[10px] text-[#96b3c4]">
                {history.handoverMatch.numerator} / {history.handoverMatch.denominator} acknowledged
              </p>
            </div>

            <div className="rounded-xl border border-[#17445b] bg-[#061a2b] p-4">
              <p className="font-mono text-[10px] text-[#96b3c4] uppercase">Unexplained Re-Referrals</p>
              <p
                className={`mt-1 font-display text-xl font-extrabold ${
                  history.reReferrals.flagged ? 'text-[#ffb547]' : 'text-[#7ef2d4]'
                }`}
              >
                {history.reReferrals.unexplainedCount}
              </p>
              <p className="mt-1 font-mono text-[10px] text-[#96b3c4]">
                of {history.reReferrals.total} total re-referrals
              </p>
            </div>

            <div className="rounded-xl border border-[#17445b] bg-[#061a2b] p-4">
              <p className="font-mono text-[10px] text-[#96b3c4] uppercase">Record Status</p>
              <p className="mt-1 font-mono text-sm font-bold text-[#27e8f2]">
                {history.status.replaceAll('_', ' ')}
              </p>
              <p className="mt-1 font-mono text-[11px] text-[#96b3c4]">
                Calculated {formatIstDateTime(history.calculatedAt)}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <h3 className="font-mono text-xs font-bold text-[#c6dce8] uppercase">
              Evidence Provenance ({filteredEvidence.length})
            </h3>
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-1.5 text-[11px] text-[#96b3c4]">
                <span>State</span>
                <select
                  aria-label="Filter evidence by verification state"
                  value={stateFilter}
                  onChange={(e) => setStateFilter(e.target.value)}
                  className="rounded-md border border-[#17445b] bg-[#061a2b] px-2 py-1 font-mono text-[11px] text-[#eaf7fc]"
                >
                  <option value="ALL">All</option>
                  <option value="VERIFIED_CURRENT">VERIFIED_CURRENT</option>
                  <option value="REPORTED">REPORTED</option>
                  <option value="STALE">STALE</option>
                  <option value="UNKNOWN">UNKNOWN</option>
                  <option value="SUSPENDED">SUSPENDED</option>
                </select>
              </label>
              <label className="flex items-center gap-1.5 text-[11px] text-[#96b3c4]">
                <span>Range</span>
                <select
                  aria-label="Filter evidence by date range"
                  value={windowFilter}
                  onChange={(e) => setWindowFilter(e.target.value as DateWindow)}
                  className="rounded-md border border-[#17445b] bg-[#061a2b] px-2 py-1 font-mono text-[11px] text-[#eaf7fc]"
                >
                  <option value="ALL">All dates</option>
                  <option value="7D">Last 7 days</option>
                  <option value="30D">Last 30 days</option>
                </select>
              </label>
            </div>
          </div>

          {filteredEvidence.length === 0 ? (
            <p className="rounded-xl border border-[#17445b] bg-[#061a2b] p-4 text-xs text-[#96b3c4]">
              No persisted evidence records match the current filter.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#17445b] text-[#96b3c4]">
                    <th className="py-2 pr-3 font-mono font-bold uppercase">Type</th>
                    <th className="py-2 pr-3 font-mono font-bold uppercase">State</th>
                    <th className="py-2 pr-3 font-mono font-bold uppercase">Source</th>
                    <th className="py-2 pr-3 font-mono font-bold uppercase">Summary</th>
                    <th className="py-2 font-mono font-bold uppercase">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#17445b]/60">
                  {filteredEvidence.map((item) => (
                    <tr key={item.id}>
                      <td className="py-2 pr-3 font-mono text-[11px] text-[#27e8f2] whitespace-nowrap">
                        {item.evidence_type_code}
                      </td>
                      <td className="py-2 pr-3">
                        <TrustnetStatusBadge status={toBadgeStatus(item.verification_state)} />
                      </td>
                      <td className="py-2 pr-3 text-[#c6dce8] whitespace-nowrap">
                        {item.source_name}
                      </td>
                      <td className="py-2 pr-3 text-[#c6dce8]">{item.assertion_summary}</td>
                      <td className="py-2 font-mono text-[11px] text-[#96b3c4] whitespace-nowrap">
                        {formatIstDateTime(item.verified_at || item.created_at)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <p className="font-mono text-[10px] text-[#96b3c4]">
            Method: {history.calculationMethod}
          </p>
        </>
      ) : null}
    </section>
  );
}
