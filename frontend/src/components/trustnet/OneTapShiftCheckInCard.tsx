import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { formatIstTime } from '../../utils/datetime';
import { useEffect, useState, type FormEvent } from 'react';
import {
  fetchMyActiveShiftsApi,
  reportShiftIssueApi,
  submitOneTapCheckInApi,
  type ActiveShiftItem,
} from '../../services/trustnet.service';
import { TrustnetStatusBadge } from './TrustnetStatusBadge';

export function OneTapShiftCheckInCard() {
  const [shifts, setShifts] = useState<ActiveShiftItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyShiftId, setBusyShiftId] = useState<string | null>(null);
  const [reportingShiftId, setReportingShiftId] = useState<string | null>(null);
  const [issueCategory, setIssueCategory] = useState<
    'OXYGEN_READINESS' | 'STRETCHER_ISSUE' | 'EQUIPMENT_ISSUE' | 'VEHICLE_ISSUE' | 'CREW_AVAILABILITY' | 'OTHER'
  >('EQUIPMENT_ISSUE');
  const [severity, setSeverity] = useState<'MINOR' | 'MODERATE' | 'CRITICAL_SAFETY'>('MINOR');
  const [explanation, setExplanation] = useState('');
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetchMyActiveShiftsApi(controller.signal)
      .then((rows) => setShifts(rows))
      .catch(() => setShifts([]))
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, []);

  async function handleYes(shift: ActiveShiftItem) {
    setBusyShiftId(shift.shift_id);
    setFeedback(null);
    try {
      const result = await submitOneTapCheckInApi(
        shift.shift_id,
        `ui-checkin-${shift.shift_id}-${Date.now()}`
      );
      setFeedback({
        tone: 'ok',
        text: `${result.vehicleCode} acknowledged as VERIFIED_CURRENT. Next check due: ${formatIstTime(
          result.checkIn.valid_until
        )}. (${result.checkIn.disclaimer})`,
      });
      const refreshed = await fetchMyActiveShiftsApi();
      setShifts(refreshed);
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Unable to record shift acknowledgement.',
      });
    } finally {
      setBusyShiftId(null);
    }
  }

  async function handleNoSubmit(event: FormEvent, shift: ActiveShiftItem) {
    event.preventDefault();
    setBusyShiftId(shift.shift_id);
    setFeedback(null);
    try {
      const result = await reportShiftIssueApi(shift.shift_id, {
        issueCategory,
        severity,
        explanation: explanation.trim() || undefined,
      });
      setFeedback({
        tone: 'ok',
        text: `Issue recorded for ${result.vehicleCode}. Passport state: ${result.resultingPassportStatus}${
          result.triggeredRestriction ? ' (immediate safety restriction applied)' : ' (awaiting supervisor review)'
        }.`,
      });
      setReportingShiftId(null);
      setExplanation('');
      const refreshed = await fetchMyActiveShiftsApi();
      setShifts(refreshed);
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Unable to submit issue report.',
      });
    } finally {
      setBusyShiftId(null);
    }
  }

  if (loading || shifts.length === 0) return null;

  return (
    <section
      aria-label="TRUSTNET One-Tap Shift Check"
      className="rounded-[var(--radius-lg)] border border-[var(--color-border-dark)] bg-[var(--color-navy)] p-5 text-[var(--color-ink-inverse)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-mono text-xs font-bold tracking-widest text-[var(--color-amber)] uppercase">
          Shift Check · TRUSTNET
        </span>
        <span className="font-mono text-[11px] text-[var(--color-ink-inverse-muted)]">
          2-hour configurable validity
        </span>
      </div>

      {feedback ? (
        <div
          role="status"
          className={`mt-3 flex items-start gap-2 rounded-[var(--radius-md)] border p-3 text-xs ${
            feedback.tone === 'ok'
              ? 'border-[var(--color-teal)]/50 bg-[var(--color-teal)]/15 text-white'
              : 'border-[var(--color-coral)]/50 bg-[var(--color-coral)]/15 text-white'
          }`}
        >
          {feedback.tone === 'ok' ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-teal)]" aria-hidden="true" />
          ) : (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-coral)]" aria-hidden="true" />
          )}
          <span>{feedback.text}</span>
        </div>
      ) : null}

      <div className="mt-4 space-y-4">
        {shifts.map((shift) => (
          <div
            key={shift.shift_id}
            className="rounded-[var(--radius-md)] border border-[var(--color-border-dark)] bg-[var(--color-slate)] p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-lg font-bold text-white">
                Is {shift.vehicle_code} stocked and ready?
              </p>
              {shift.passport_status ? (
                <TrustnetStatusBadge
                  status={shift.passport_status}
                  sourceChannel="SIMULATION"
                  isSimulated
                />
              ) : null}
            </div>
            <p className="mt-1 text-xs text-[var(--color-ink-inverse-muted)]">
              Crew acknowledgement verifies shift readiness only — it does not replace independent
              physical inspection.
            </p>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <button
                type="button"
                disabled={busyShiftId === shift.shift_id || shift.passport_status === 'SUSPENDED'}
                onClick={() => void handleYes(shift)}
                className="min-h-[48px] cursor-pointer rounded-[var(--radius-md)] bg-[#077D73] px-4 py-3 text-sm font-bold text-white transition-colors hover:bg-[#06645c] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {busyShiftId === shift.shift_id ? 'Recording...' : 'YES — 1 TAP'}
              </button>
              <button
                type="button"
                disabled={busyShiftId === shift.shift_id}
                onClick={() =>
                  setReportingShiftId((prev) => (prev === shift.shift_id ? null : shift.shift_id))
                }
                className="min-h-[48px] cursor-pointer rounded-[var(--radius-md)] border border-[var(--color-coral)] bg-[var(--color-coral)]/15 px-4 py-3 text-sm font-bold text-white hover:bg-[var(--color-coral)]/30"
              >
                NO — REPORT ISSUE
              </button>
            </div>

            {reportingShiftId === shift.shift_id ? (
              <form
                onSubmit={(e) => void handleNoSubmit(e, shift)}
                className="mt-4 space-y-3 border-t border-[var(--color-border-dark)] pt-4"
              >
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block text-xs">
                    <span className="text-[var(--color-ink-inverse-muted)]">Issue category</span>
                    <select
                      value={issueCategory}
                      onChange={(e) => setIssueCategory(e.target.value as typeof issueCategory)}
                      className="mt-1 w-full rounded-[var(--radius-sm)] border border-[var(--color-border-dark)] bg-[var(--color-navy)] px-2.5 py-2 text-xs text-white"
                    >
                      <option value="OXYGEN_READINESS">Oxygen readiness issue</option>
                      <option value="STRETCHER_ISSUE">Stretcher issue</option>
                      <option value="EQUIPMENT_ISSUE">Equipment issue</option>
                      <option value="VEHICLE_ISSUE">Vehicle issue</option>
                      <option value="CREW_AVAILABILITY">Crew availability issue</option>
                      <option value="OTHER">Other operational issue</option>
                    </select>
                  </label>
                  <label className="block text-xs">
                    <span className="text-[var(--color-ink-inverse-muted)]">Severity</span>
                    <select
                      value={severity}
                      onChange={(e) => setSeverity(e.target.value as typeof severity)}
                      className="mt-1 w-full rounded-[var(--radius-sm)] border border-[var(--color-border-dark)] bg-[var(--color-navy)] px-2.5 py-2 text-xs text-white"
                    >
                      <option value="MINOR">Minor (no auto-suspend)</option>
                      <option value="MODERATE">Moderate (supervisor review)</option>
                      <option value="CRITICAL_SAFETY">Critical safety (immediate restriction)</option>
                    </select>
                  </label>
                </div>
                <label className="block text-xs">
                  <span className="text-[var(--color-ink-inverse-muted)]">Short explanation (optional)</span>
                  <input
                    type="text"
                    value={explanation}
                    onChange={(e) => setExplanation(e.target.value)}
                    placeholder="Briefly describe the operational issue..."
                    className="mt-1 w-full rounded-[var(--radius-sm)] border border-[var(--color-border-dark)] bg-[var(--color-navy)] px-2.5 py-2 text-xs text-white"
                  />
                </label>
                <button
                  type="submit"
                  className="cursor-pointer rounded-[var(--radius-md)] bg-[var(--color-coral)] px-4 py-2 text-xs font-bold text-white hover:bg-[var(--color-coral-hover)]"
                >
                  Submit Issue Report
                </button>
              </form>
            ) : null}
          </div>
        ))}
      </div>
    </section>
  );
}
