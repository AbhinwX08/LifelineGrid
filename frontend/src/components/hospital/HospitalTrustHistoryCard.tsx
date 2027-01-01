import { AlertTriangle, ChevronDown, ChevronUp, RefreshCw, ShieldCheck } from 'lucide-react';
import { formatIstDateTime } from '../../utils/datetime';
import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import {
  fetchHospitalTrustHistoryApi,
  fetchResourceEvidenceApi,
  type EvidenceRecordItem,
  type HospitalTrustHistoryPayload,
} from '../../services/trustnet.service';
import { TrustnetStatusBadge } from '../trustnet/TrustnetStatusBadge';
import {
  TRUSTNET_STATUS_LABEL,
  formatEvidenceTypeLabel,
  formatRecordStatusLabel,
  formatSourceLabel,
  normalizeTrustnetStatus,
} from '../trustnet/trustnetPresentation';

interface HospitalTrustHistoryCardProps {
  hospitalId: string;
  passportStatus?: string | null;
  sourceChannel?: string | null;
  isSimulated?: boolean;
}

type DateWindow = 'ALL' | '7D' | '30D';

export function HospitalTrustHistoryCard({
  hospitalId,
  passportStatus,
  sourceChannel,
  isSimulated,
}: HospitalTrustHistoryCardProps) {
  const [history, setHistory] = useState<HospitalTrustHistoryPayload | null>(null);
  const [evidence, setEvidence] = useState<EvidenceRecordItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [stateFilter, setStateFilter] = useState<string>('ALL');
  const [windowFilter, setWindowFilter] = useState<DateWindow>('ALL');
  const [openEvidenceId, setOpenEvidenceId] = useState<string | null>(null);
  const [showMethod, setShowMethod] = useState(false);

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
              : 'Unable to load Hospital Performance Record.'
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
      const normalized = normalizeTrustnetStatus(item.verification_state);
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
      aria-label="Hospital Performance Record"
      className="lg-hosp-panel space-y-4 p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#17445b] pb-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4.5 w-4.5 text-[#7ef2d4]" aria-hidden="true" />
          <div>
            <h2 className="font-display text-base font-extrabold text-[#eaf7fc]">
              Hospital Performance Record
            </h2>
            <p className="text-[11px] text-[#96b3c4]">
              Based on actual hospital records.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {passportStatus ? (
            <TrustnetStatusBadge
              status={passportStatus}
              tone="dark"
              sourceChannel={sourceChannel}
              isSimulated={isSimulated}
            />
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
          Loading performance record and verification history...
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
                  ? 'Not Enough Data'
                  : `${history.handoverMatch.percentage}%`}
              </p>
              <p className="mt-1 font-mono text-[10px] text-[#96b3c4]">
                {history.handoverMatch.numerator} of {history.handoverMatch.denominator} confirmed
              </p>
            </div>

            <div className="rounded-xl border border-[#17445b] bg-[#061a2b] p-4">
              <p className="font-mono text-[10px] text-[#96b3c4] uppercase">Repeat Referrals</p>
              <p
                className={`mt-1 font-display text-xl font-extrabold ${
                  history.reReferrals.flagged ? 'text-[#ffb547]' : 'text-[#7ef2d4]'
                }`}
              >
                {history.reReferrals.unexplainedCount}
              </p>
              <p className="mt-1 font-mono text-[10px] text-[#96b3c4]">
                of {history.reReferrals.total} total repeats
              </p>
            </div>

            <div className="rounded-xl border border-[#17445b] bg-[#061a2b] p-4">
              <p className="font-mono text-[10px] text-[#96b3c4] uppercase">Record Status</p>
              <p
                title={`Status code: ${history.status}`}
                className="mt-1 text-sm font-bold text-[#27e8f2]"
              >
                {formatRecordStatusLabel(history.status)}
              </p>
              <p className="mt-1 font-mono text-[11px] text-[#96b3c4]">
                Updated {formatIstDateTime(history.calculatedAt)}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <h3 className="font-mono text-xs font-bold text-[#c6dce8] uppercase">
              Verification History ({filteredEvidence.length})
            </h3>
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-1.5 text-[11px] text-[#96b3c4]">
                <span>Status</span>
                <select
                  aria-label="Filter verification history by status"
                  value={stateFilter}
                  onChange={(e) => setStateFilter(e.target.value)}
                  className="rounded-md border border-[#17445b] bg-[#061a2b] px-2 py-1 text-[11px] text-[#eaf7fc]"
                >
                  <option value="ALL">All</option>
                  <option value="VERIFIED_CURRENT">{TRUSTNET_STATUS_LABEL.VERIFIED_CURRENT}</option>
                  <option value="REPORTED">{TRUSTNET_STATUS_LABEL.REPORTED}</option>
                  <option value="STALE">{TRUSTNET_STATUS_LABEL.STALE}</option>
                  <option value="UNKNOWN">{TRUSTNET_STATUS_LABEL.UNKNOWN}</option>
                  <option value="SUSPENDED">{TRUSTNET_STATUS_LABEL.SUSPENDED}</option>
                </select>
              </label>
              <label className="flex items-center gap-1.5 text-[11px] text-[#96b3c4]">
                <span>Date</span>
                <select
                  aria-label="Filter verification history by date range"
                  value={windowFilter}
                  onChange={(e) => setWindowFilter(e.target.value as DateWindow)}
                  className="rounded-md border border-[#17445b] bg-[#061a2b] px-2 py-1 text-[11px] text-[#eaf7fc]"
                >
                  <option value="ALL">All Time</option>
                  <option value="7D">7 Days</option>
                  <option value="30D">30 Days</option>
                </select>
              </label>
            </div>
          </div>

          {filteredEvidence.length === 0 ? (
            <p className="rounded-xl border border-[#17445b] bg-[#061a2b] p-4 text-xs text-[#96b3c4]">
              No verification records match this filter.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[540px] text-left text-xs">
                <thead>
                  <tr className="border-b border-[#17445b] text-[#96b3c4]">
                    <th className="py-2 pr-3 font-mono font-bold uppercase">Type</th>
                    <th className="py-2 pr-3 font-mono font-bold uppercase">Status</th>
                    <th className="py-2 pr-3 font-mono font-bold uppercase">Source</th>
                    <th className="py-2 pr-3 font-mono font-bold uppercase">Summary</th>
                    <th className="py-2 pr-3 font-mono font-bold uppercase">Date</th>
                    <th className="py-2 text-right font-mono font-bold uppercase">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#17445b]/60">
                  {filteredEvidence.map((item) => {
                    const isOpen = openEvidenceId === item.id;
                    const displayTime = formatIstDateTime(item.verified_at || item.created_at);
                    return (
                      <Fragment key={item.id}>
                        <tr className="hover:bg-[#082034]/60">
                          <td className="py-2 pr-3 text-[11.5px] font-medium text-[#27e8f2] whitespace-nowrap">
                            {formatEvidenceTypeLabel(item.evidence_type_code)}
                          </td>
                          <td className="py-2 pr-3">
                            <TrustnetStatusBadge
                              status={item.verification_state}
                              tone="dark"
                              sourceChannel={item.source_name}
                              isSimulated={
                                Boolean(isSimulated) ||
                                /SIMULAT|DEMO/i.test(item.source_name ?? '') ||
                                /SIMULAT|DEMO/i.test(item.assertion_summary ?? '')
                              }
                            />
                          </td>
                          <td className="py-2 pr-3 text-[#c6dce8] whitespace-nowrap">
                            {formatSourceLabel(item.source_name)}
                          </td>
                          <td className="py-2 pr-3 text-[#c6dce8]">
                            {item.assertion_summary.length > 56
                              ? `${item.assertion_summary.slice(0, 53)}…`
                              : item.assertion_summary}
                          </td>
                          <td className="py-2 pr-3 font-mono text-[11px] text-[#96b3c4] whitespace-nowrap">
                            {displayTime}
                          </td>
                          <td className="py-2 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => setOpenEvidenceId((prev) => (prev === item.id ? null : item.id))}
                              aria-expanded={isOpen}
                              aria-controls={`evidence-detail-${item.id}`}
                              className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[#1e5c78] bg-[#0a2a3b] px-2.5 py-1 text-[10.5px] font-semibold text-[#7ef2f7] hover:border-[#27e8f2]/70"
                            >
                              <span>{isOpen ? 'Hide' : 'View Details'}</span>
                              {isOpen ? (
                                <ChevronUp className="h-3 w-3" aria-hidden="true" />
                              ) : (
                                <ChevronDown className="h-3 w-3" aria-hidden="true" />
                              )}
                            </button>
                          </td>
                        </tr>
                        {isOpen ? (
                          <tr id={`evidence-detail-${item.id}`} className="bg-[#051827]">
                            <td colSpan={6} className="p-3">
                              <dl className="grid gap-2 text-[11px] sm:grid-cols-2 lg:grid-cols-4">
                                <div>
                                  <dt className="text-[#7fa0b3]">Original Type Code</dt>
                                  <dd className="mt-0.5 font-mono text-[#eaf7fc]">{item.evidence_type_code}</dd>
                                </div>
                                <div>
                                  <dt className="text-[#7fa0b3]">Original Status Code</dt>
                                  <dd className="mt-0.5 font-mono text-[#eaf7fc]">{item.verification_state}</dd>
                                </div>
                                <div>
                                  <dt className="text-[#7fa0b3]">Original Source</dt>
                                  <dd className="mt-0.5 font-mono text-[#eaf7fc]">{item.source_name}</dd>
                                </div>
                                <div>
                                  <dt className="text-[#7fa0b3]">Recorded Time (IST)</dt>
                                  <dd className="mt-0.5 font-mono text-[#eaf7fc]">{displayTime}</dd>
                                </div>
                              </dl>
                              <p className="mt-2 border-t border-[#17445b]/60 pt-2 text-[11px] text-[#cfe4ee]">
                                {item.assertion_summary}
                              </p>
                            </td>
                          </tr>
                        ) : null}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <div className="pt-1">
            <button
              type="button"
              onClick={() => setShowMethod((prev) => !prev)}
              aria-expanded={showMethod}
              className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-medium text-[#89a8ba] hover:text-[#eaf7fc]"
            >
              <span>{showMethod ? 'Hide calculation details' : 'How this is calculated'}</span>
              {showMethod ? (
                <ChevronUp className="h-3 w-3" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-3 w-3" aria-hidden="true" />
              )}
            </button>
            {showMethod ? (
              <p className="mt-1.5 rounded-lg border border-[#17445b]/70 bg-[#041421] px-3 py-2 font-mono text-[10.5px] text-[#9eb8c7]">
                {history.calculationMethod}
              </p>
            ) : null}
          </div>
        </>
      ) : null}
    </section>
  );
}
