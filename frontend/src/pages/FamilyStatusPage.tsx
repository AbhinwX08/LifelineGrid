import { AlertTriangle, RefreshCw, ShieldAlert } from 'lucide-react';
import { formatIstDateTime } from '../utils/datetime';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { apiGet, apiPost } from '../services/http-client';
import { LoadingState } from '../components/ui/LoadingState';

interface FamilyStatusPayload {
  missionCode: string;
  truthLabel: string;
  ambulanceAssigned: boolean;
  etaMinSeconds: number | null;
  etaMaxSeconds: number | null;
  etaSource: string;
  isSimulatedEta: boolean;
  receivingHospitalStatus: string;
  confirmedReceivingHospital: string | null;
  secondReferralUnderReview: boolean;
  secondReferralReference: string | null;
  lastUpdatedAt: string;
  disclaimer: string;
}

const REASON_OPTIONS = [
  'REQUEST_FOR_INDEPENDENT_REVIEW',
  'CONCERN_ABOUT_DESTINATION',
  'REQUEST_FOR_SPECIALIST_CAPABILITY',
  'FAMILY_REQUEST',
  'OTHER',
] as const;

export function FamilyStatusPage() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const [status, setStatus] = useState<FamilyStatusPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reasonCategory, setReasonCategory] = useState<string>('REQUEST_FOR_INDEPENDENT_REVIEW');
  const [explanation, setExplanation] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  async function loadStatus() {
    if (!token) {
      setError('Missing access token link.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await apiGet<FamilyStatusPayload>(
        `/public/family/status?token=${encodeURIComponent(token)}`
      );
      setStatus(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to verify access link.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadStatus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  async function handleSecondReferral(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await apiPost<{ requestReference: string; message: string }>(
        '/public/family/second-referral',
        {
          token,
          reasonCategory,
          explanation: explanation.trim() || undefined,
          idempotencyKey: `fam-${crypto.randomUUID()}`,
        }
      );
      setFeedback(`Submitted ${res.data.requestReference}. ${res.data.message}`);
      setExplanation('');
      await loadStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit second-referral request.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-5 px-4 py-8">
      <div className="flex items-start gap-2 rounded-[var(--radius-md)] border border-[var(--color-amber)]/45 bg-[var(--color-amber-soft)] p-3 text-xs text-[var(--color-amber-ink)]">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <span>
          Privacy-preserving limited status view. For emergencies call <strong>112</strong> directly.
          A second-referral request never delays ongoing stabilization or cancels an accepted hospital.
        </span>
      </div>

      {loading ? (
        <LoadingState label="Verifying limited access token..." />
      ) : error && !status ? (
        <div role="alert" className="rounded-[var(--radius-md)] border border-[var(--color-coral)]/45 bg-[var(--color-coral-soft)] p-4 text-sm text-[var(--color-coral-ink)]">
          {error}
        </div>
      ) : status ? (
        <section className="space-y-4 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--color-border)] pb-3">
            <div>
              <h1 className="font-mono text-lg font-bold text-[var(--color-navy)]">
                {status.missionCode}
              </h1>
              <p className="text-xs text-[var(--color-ink-muted)]">
                Last updated {formatIstDateTime(status.lastUpdatedAt)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadStatus()}
              className="inline-flex cursor-pointer items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-offwhite)] px-2.5 py-1 text-xs font-semibold text-[var(--color-navy)]"
            >
              <RefreshCw className="h-3 w-3" aria-hidden="true" />
              Refresh
            </button>
          </div>

          <div className="rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-offwhite)] p-4">
            <span className="font-mono text-[10px] font-bold uppercase text-[var(--color-ink-muted)]">
              Current Status
            </span>
            <p className="mt-1 text-base font-bold text-[var(--color-navy)]">{status.truthLabel}</p>
            <div className="mt-3 grid gap-2 text-xs text-[var(--color-ink-muted)] sm:grid-cols-2">
              <div>Resource Assigned: <strong className="text-[var(--color-navy)]">{status.ambulanceAssigned ? 'Yes' : 'Pending'}</strong></div>
              <div>
                ETA:{' '}
                <strong className="text-[var(--color-navy)]">
                  {status.etaMinSeconds !== null && status.etaMaxSeconds !== null
                    ? `${Math.round(status.etaMinSeconds / 60)}–${Math.round(status.etaMaxSeconds / 60)} min (${status.isSimulatedEta ? 'SIMULATED' : status.etaSource})`
                    : 'Unavailable'}
                </strong>
              </div>
              <div>Hospital Status: <strong className="text-[var(--color-navy)]">{status.receivingHospitalStatus}</strong></div>
              <div>
                Confirmed Hospital:{' '}
                <strong className="text-[var(--color-navy)]">
                  {status.confirmedReceivingHospital ?? 'Not yet accepted'}
                </strong>
              </div>
            </div>
          </div>

          {feedback ? (
            <div role="status" className="rounded-[var(--radius-md)] border border-[var(--color-teal)]/45 bg-[var(--color-teal-soft)] p-3 text-xs text-[var(--color-teal-ink)]">
              {feedback}
            </div>
          ) : null}
          {error ? (
            <div role="alert" className="rounded-[var(--radius-md)] border border-[var(--color-coral)]/45 bg-[var(--color-coral-soft)] p-3 text-xs text-[var(--color-coral-ink)]">
              {error}
            </div>
          ) : null}

          <form onSubmit={(e) => void handleSecondReferral(e)} className="space-y-3 border-t border-[var(--color-border)] pt-4">
            <h2 className="flex items-center gap-1.5 text-sm font-bold text-[var(--color-navy)]">
              <AlertTriangle className="h-4 w-4 text-[var(--color-amber)]" aria-hidden="true" />
              Request Independent Second Referral Review
            </h2>
            <select
              value={reasonCategory}
              onChange={(e) => setReasonCategory(e.target.value)}
              className="w-full rounded-[var(--radius-sm)] border border-[var(--color-border)] px-3 py-2 text-xs"
            >
              {REASON_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>{opt}</option>
              ))}
            </select>
            <input
              type="text"
              value={explanation}
              onChange={(e) => setExplanation(e.target.value)}
              placeholder="Short optional note (avoid unnecessary medical details)..."
              className="w-full rounded-[var(--radius-sm)] border border-[var(--color-border)] px-3 py-2 text-xs"
            />
            <button
              type="submit"
              disabled={submitting}
              className="cursor-pointer rounded-[var(--radius-md)] bg-[var(--color-navy)] px-4 py-2 text-xs font-bold text-white disabled:opacity-60"
            >
              {submitting ? 'Submitting...' : 'Submit Second-Referral Request'}
            </button>
          </form>
        </section>
      ) : null}
    </div>
  );
}
