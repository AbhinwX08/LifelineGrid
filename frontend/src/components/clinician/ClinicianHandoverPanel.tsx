import { CheckCircle2, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import {
  fetchHandoverSummaryApi,
  recordClinicalHandoverApi,
  type HandoverSummaryPayload,
} from '../../services/clinician.service';

export function ClinicianHandoverPanel({
  referralId,
  onRecorded,
}: {
  referralId: string | null;
  onRecorded?: () => void;
}) {
  const [summary, setSummary] = useState<HandoverSummaryPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [status, setStatus] = useState<'ACKNOWLEDGED' | 'EXCEPTION_HANDOVER'>('ACKNOWLEDGED');
  const [notes, setNotes] = useState('');
  const [exceptionReason, setExceptionReason] = useState('');

  const load = useCallback(async (signal?: AbortSignal) => {
    if (!referralId) {
      setSummary(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await fetchHandoverSummaryApi(referralId, signal);
      setSummary(data);
    } catch (e) {
      if (!signal?.aborted) {
        setError(e instanceof Error ? e.message : 'Unable to load handover summary.');
      }
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [referralId]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!referralId) return;
    if (status === 'EXCEPTION_HANDOVER' && exceptionReason.trim().length < 5) {
      setError('Exception reason (min 5 characters) is required for EXCEPTION_HANDOVER.');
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
      await load();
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
    <section className="lg-clin-panel lg-form-surface mt-4 space-y-4 p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-display text-base font-extrabold text-[#eaf7fc]">
            Structured Clinical Handover &amp; Distinct Milestones
          </h3>
          <p className="text-xs text-[#96b3c4]">
            {summary?.disclaimer ??
              'Acceptance, ambulance arrival, handover, and inpatient admission remain distinct events.'}
          </p>
        </div>
        <button
          type="button"
          disabled={loading}
          onClick={() => void load()}
          className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#17445b] bg-[#061a2b] px-3 py-1.5 text-xs text-[#eaf7fc] disabled:opacity-40"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          Refresh Summary
        </button>
      </div>

      {error ? (
        <p role="alert" className="rounded-lg bg-[#ff4d61]/18 p-2.5 text-xs text-[#ff9aa6]">
          {error}
        </p>
      ) : null}
      {feedback ? (
        <p role="status" className="rounded-lg bg-[#00c99a]/18 p-2.5 text-xs text-[#7ef2d4]">
          {feedback}
        </p>
      ) : null}

      {summary ? (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              ['Referral Accepted', summary.milestones.referralAccepted],
              ['Ambulance Arrived', summary.milestones.ambulanceArrived],
              ['Handover Recorded', summary.milestones.handoverRecorded],
              ['Admission Recorded', summary.milestones.admissionRecorded],
            ].map(([label, done]) => (
              <div
                key={String(label)}
                className={`flex items-center gap-2 rounded-lg border p-2.5 text-xs ${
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
            <div className="rounded-lg border border-[#17445b]/80 bg-[#061a2b]/60 p-3 space-y-1">
              <p className="font-mono text-[10px] font-bold uppercase text-[#96b3c4]">
                Recorded Clinical Facts
              </p>
              <p>Severity: <strong className="text-[#eaf7fc]">{summary.clinicalFacts.reportedSeverity}</strong></p>
              <p>Category: <strong className="text-[#eaf7fc]">{summary.clinicalFacts.incidentCategory}</strong></p>
              <p>Allergies: <strong className="text-[#fbbf24]">{summary.clinicalFacts.allergies}</strong></p>
              <p>Medications: <strong className="text-[#fbbf24]">{summary.clinicalFacts.medicationHistory}</strong></p>
              <p>Required Capability: <strong className="text-[#eaf7fc]">{summary.clinicalFacts.requiredCapabilityCode}</strong></p>
            </div>
            <div className="rounded-lg border border-[#17445b]/80 bg-[#061a2b]/60 p-3 space-y-1">
              <p className="font-mono text-[10px] font-bold uppercase text-[#96b3c4]">
                Transport &amp; Preliminary Care Offer
              </p>
              {summary.transport ? (
                <>
                  <p>Unit: <strong className="text-[#eaf7fc]">{summary.transport.vehicleCode}</strong> ({summary.transport.assignmentStatus})</p>
                  <p>GPS: <strong>{summary.transport.hasGpsLocation ? 'Available' : 'UNAVAILABLE'}</strong></p>
                  <p>ETA Source: <strong className="font-mono text-[10px]">{summary.transport.etaSource}</strong></p>
                </>
              ) : (
                <p className="text-[#96b3c4]">No ambulance assigned yet.</p>
              )}
              {summary.preliminaryCareOffer ? (
                <p className="pt-1 text-[#7ef2d4]">
                  Care Offer v{summary.preliminaryCareOffer.version_number} ({summary.preliminaryCareOffer.status}):{' '}
                  {summary.preliminaryCareOffer.proposed_care_pathway}
                </p>
              ) : (
                <p className="text-[#96b3c4]">No preliminary care offer submitted.</p>
              )}
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-2 rounded-lg border border-[#17445b] bg-[#061a2b]/80 p-3">
            <div className="flex flex-wrap gap-2">
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as typeof status)}
                className="rounded-lg border border-[#17445b] bg-[#041422] px-2.5 py-1.5 text-xs text-[#eaf7fc]"
              >
                <option value="ACKNOWLEDGED">ACKNOWLEDGED</option>
                <option value="EXCEPTION_HANDOVER">EXCEPTION_HANDOVER</option>
              </select>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Handover summary notes (recorded facts only)..."
                className="min-w-[200px] flex-1 rounded-lg border border-[#17445b] bg-[#041422] px-2.5 py-1.5 text-xs text-[#eaf7fc]"
              />
            </div>
            {status === 'EXCEPTION_HANDOVER' ? (
              <input
                type="text"
                value={exceptionReason}
                onChange={(e) => setExceptionReason(e.target.value)}
                placeholder="Required exception reason (min 5 characters)..."
                className="w-full rounded-lg border border-[#f59e0b]/50 bg-[#041422] px-2.5 py-1.5 text-xs text-[#eaf7fc]"
              />
            ) : null}
            <button
              type="submit"
              disabled={busy}
              className="cursor-pointer rounded-lg bg-[#00c99a] px-3 py-1.5 text-xs font-bold text-[#04241c] disabled:opacity-40"
            >
              {busy ? 'Recording…' : 'Record Explicit Handover'}
            </button>
          </form>
        </>
      ) : null}
    </section>
  );
}
