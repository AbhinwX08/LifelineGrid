import { CheckCircle2, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  fetchHandoverSummaryApi,
  recordClinicalHandoverApi,
  type HandoverSummaryPayload,
} from '../../services/clinician.service';
import { formatCategoryDisplay, formatReadableCode } from '../../utils/mission-display';
import { ClinicianLifecyclePanel } from '../lifecycle/ClinicianLifecyclePanel';

export function ClinicianHandoverPanel({
  referralId,
  onRecorded,
}: {
  referralId: string | null;
  onRecorded?: () => void;
}) {
  const summaryCacheRef = useRef<Map<string, HandoverSummaryPayload>>(new Map());
  const [summary, setSummary] = useState<HandoverSummaryPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [status, setStatus] = useState<'ACKNOWLEDGED' | 'EXCEPTION_HANDOVER'>('ACKNOWLEDGED');
  const [notes, setNotes] = useState('');
  const [exceptionReason, setExceptionReason] = useState('');

  const load = useCallback(
    async (signal?: AbortSignal, forceRefresh = false) => {
      if (!referralId) {
        setSummary(null);
        return;
      }
      const cached = summaryCacheRef.current.get(referralId);
      if (cached && !forceRefresh) {
        setSummary(cached);
      }
      setLoading(true);
      setError(null);
      try {
        const data = await fetchHandoverSummaryApi(referralId, signal);
        if (!signal?.aborted) {
          summaryCacheRef.current.set(referralId, data);
          setSummary(data);
        }
      } catch (e) {
        if (!signal?.aborted) {
          setError(e instanceof Error ? e.message : 'Unable to load handover summary.');
        }
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [referralId]
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!referralId) return;
    if (status === 'EXCEPTION_HANDOVER' && exceptionReason.trim().length < 5) {
      setError('Exception reason (min 5 characters) is required.');
      return;
    }
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await recordClinicalHandoverApi(referralId, {
        handoverStatus: status,
        handoverNotes: notes.trim() || undefined,
        exceptionReason: status === 'EXCEPTION_HANDOVER' ? exceptionReason.trim() : undefined,
      });
      setNotes('');
      setExceptionReason('');
      setFeedback(res.notice);
      await load(undefined, true);
      onRecorded?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to record handover.');
    } finally {
      setBusy(false);
    }
  }

  if (!referralId) {
    return null;
  }

  return (
    <>
    <section className="lg-clin-panel lg-form-surface mt-4 space-y-4 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#17445b]/80 pb-3">
        <div>
          <h3 className="font-display text-base font-bold text-[#eaf7fc]">Handover Milestones</h3>
          <p className="text-[11px] text-[#96b3c4]">
            Acceptance, arrival, handover, and admission are tracked separately.
          </p>
        </div>
        <button
          type="button"
          disabled={loading}
          onClick={() => void load(undefined, true)}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#17445b] bg-[#061a2b] px-3 py-1.5 text-xs text-[#eaf7fc] transition-colors hover:border-[#27e8f2]/50 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>Refresh</span>
        </button>
      </div>

      {error ? (
        <p role="alert" className="rounded-lg border border-[#ff4d61]/35 bg-[#ff4d61]/15 p-2.5 text-xs text-[#ff9aa6]">
          {error}
        </p>
      ) : null}
      {feedback ? (
        <p role="status" className="rounded-lg border border-[#00c99a]/35 bg-[#00c99a]/15 p-2.5 text-xs text-[#7ef2d4]">
          {feedback}
        </p>
      ) : null}

      {summary ? (
        <div className={`space-y-3 transition-opacity duration-150 ${loading ? 'opacity-85' : 'opacity-100'}`}>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {[
              ['Accepted', summary.milestones.referralAccepted],
              ['Arrived', summary.milestones.ambulanceArrived],
              ['Handover', summary.milestones.handoverRecorded],
              ['Admitted', summary.milestones.admissionRecorded],
            ].map(([label, done]) => (
              <div
                key={String(label)}
                className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs ${
                  done
                    ? 'border-[#00c99a]/45 bg-[#00c99a]/12 text-[#7ef2d4]'
                    : 'border-[#17445b] bg-[#061a2b]/70 text-[#96b3c4]'
                }`}
              >
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="font-semibold">{label}</span>
              </div>
            ))}
          </div>

          <div className="grid gap-3 text-xs text-[#c6dce8] sm:grid-cols-2">
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-lg border border-[#17445b]/80 bg-[#051827]/75 p-3">
              <div className="col-span-2 font-mono text-[10px] font-bold uppercase tracking-wider text-[#9db9c9]">
                Clinical Facts
              </div>
              <div>
                <dt className="text-[10px] text-[#8eb0c3]">Severity</dt>
                <dd className="font-semibold text-[#eaf7fc]">
                  {formatReadableCode(summary.clinicalFacts.reportedSeverity)}
                </dd>
              </div>
              <div>
                <dt className="text-[10px] text-[#8eb0c3]">Category</dt>
                <dd className="font-semibold text-[#eaf7fc]">
                  {formatCategoryDisplay(summary.clinicalFacts.incidentCategory)}
                </dd>
              </div>
              <div>
                <dt className="text-[10px] text-[#8eb0c3]">Allergies</dt>
                <dd className="font-semibold text-[#fbbf24]">{summary.clinicalFacts.allergies}</dd>
              </div>
              <div>
                <dt className="text-[10px] text-[#8eb0c3]">Medications</dt>
                <dd className="font-semibold text-[#fbbf24]">
                  {summary.clinicalFacts.medicationHistory}
                </dd>
              </div>
              <div className="col-span-2">
                <dt className="text-[10px] text-[#8eb0c3]">Capability</dt>
                <dd className="font-semibold text-[#eaf7fc]">
                  {formatReadableCode(summary.clinicalFacts.requiredCapabilityCode)}
                </dd>
              </div>
            </dl>

            <div className="space-y-2 rounded-lg border border-[#17445b]/80 bg-[#051827]/75 p-3">
              <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#9db9c9]">
                Transport
              </p>
              {summary.transport ? (
                <dl className="grid grid-cols-2 gap-x-4 gap-y-2">
                  <div>
                    <dt className="text-[10px] text-[#8eb0c3]">Unit</dt>
                    <dd className="font-semibold text-[#eaf7fc]">
                      {summary.transport.vehicleCode}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[10px] text-[#8eb0c3]">GPS</dt>
                    <dd className="font-semibold text-[#eaf7fc]">
                      {summary.transport.hasGpsLocation ? 'Available' : 'Unavailable'}
                    </dd>
                  </div>
                  <div className="col-span-2">
                    <dt className="text-[10px] text-[#8eb0c3]">ETA Source</dt>
                    <dd className="font-mono text-[10px] text-[#c6dce8]">
                      {summary.transport.etaSource}
                    </dd>
                  </div>
                </dl>
              ) : (
                <p className="text-[#96b3c4]">No unit assigned.</p>
              )}
              {summary.preliminaryCareOffer ? (
                <p className="border-t border-[#17445b]/50 pt-2 text-[#7ef2d4]">
                  Care Offer v{summary.preliminaryCareOffer.version_number} ·{' '}
                  {formatReadableCode(summary.preliminaryCareOffer.status)}
                </p>
              ) : null}
            </div>
          </div>

          <form
            onSubmit={handleSubmit}
            className="space-y-2.5 rounded-lg border border-[#17445b]/80 bg-[#051827]/80 p-3"
          >
            <div className="flex flex-wrap gap-2">
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as typeof status)}
                aria-label="Handover status"
                className="rounded-lg border border-[#17445b] bg-[#041422] px-2.5 py-1.5 text-xs text-[#eaf7fc]"
              >
                <option value="ACKNOWLEDGED">Acknowledged</option>
                <option value="EXCEPTION_HANDOVER">Exception Handover</option>
              </select>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Handover note…"
                className="min-w-[200px] flex-1 rounded-lg border border-[#17445b] bg-[#041422] px-2.5 py-1.5 text-xs text-[#eaf7fc] placeholder-[#7f9fb1]"
              />
            </div>
            {status === 'EXCEPTION_HANDOVER' ? (
              <input
                type="text"
                value={exceptionReason}
                onChange={(e) => setExceptionReason(e.target.value)}
                placeholder="Exception reason (min 5 characters)…"
                className="w-full rounded-lg border border-[#f59e0b]/50 bg-[#041422] px-2.5 py-1.5 text-xs text-[#eaf7fc] placeholder-[#7f9fb1]"
              />
            ) : null}
            <button
              type="submit"
              disabled={busy}
              className="cursor-pointer rounded-lg bg-[#00c99a] px-3.5 py-1.5 text-xs font-bold text-[#04241c] transition-all hover:brightness-105 disabled:opacity-40"
            >
              {busy ? 'Recording…' : 'Record Handover'}
            </button>
          </form>
        </div>
      ) : null}
    </section>
    <div className="mt-4">
      <ClinicianLifecyclePanel />
    </div>
    </>
  );
}
