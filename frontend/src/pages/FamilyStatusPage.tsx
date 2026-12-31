import {
  AlertTriangle,
  ArrowRight,
  Eye,
  EyeOff,
  KeyRound,
  LogIn,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  WifiOff,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { LoadingState } from '../components/ui/LoadingState';
import { ApiClientError, apiGet, apiPost } from '../services/http-client';
import { formatIstDateTime } from '../utils/datetime';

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

export type FamilyStatusErrorKind = 'invalid_token' | 'rate_limited' | 'service_unavailable';

export interface ClassifiedFamilyError {
  kind: FamilyStatusErrorKind;
  title: string;
  message: string;
}

const REASON_OPTIONS = [
  'REQUEST_FOR_INDEPENDENT_REVIEW',
  'CONCERN_ABOUT_DESTINATION',
  'REQUEST_FOR_SPECIALIST_CAPABILITY',
  'FAMILY_REQUEST',
  'OTHER',
] as const;

/**
 * Maps API and network errors into safe, user-facing messages.
 * Never echoes raw tokens or low-level stack details into the UI.
 */
export function classifyFamilyStatusError(err: unknown): ClassifiedFamilyError {
  if (err instanceof ApiClientError) {
    if (err.statusCode === 429) {
      return {
        kind: 'rate_limited',
        title: 'Too many status checks',
        message: 'For privacy and security, please wait a minute before checking this link again.',
      };
    }
    if (err.statusCode >= 500 || err.statusCode === 0) {
      return {
        kind: 'service_unavailable',
        title: 'Status service temporarily unavailable',
        message:
          'Unable to reach the Family Status service right now. No status update could be retrieved.',
      };
    }
    if (
      err.statusCode === 400 ||
      err.statusCode === 401 ||
      err.statusCode === 403 ||
      err.statusCode === 404
    ) {
      return {
        kind: 'invalid_token',
        title: 'Tracking link could not be verified',
        message:
          'This private tracking link is invalid, expired, or has been revoked. Please request a fresh link from the patient or dispatcher.',
      };
    }
  }

  return {
    kind: 'service_unavailable',
    title: 'Status service temporarily unavailable',
    message:
      'Unable to reach the Family Status service right now. No status update could be retrieved.',
  };
}

export function FamilyStatusPage() {
  const [params, setParams] = useSearchParams();
  const token = (params.get('token') ?? '').trim();

  const [tokenInput, setTokenInput] = useState('');
  const [showTokenInput, setShowTokenInput] = useState(false);
  const [tokenInputError, setTokenInputError] = useState<string | null>(null);

  const [status, setStatus] = useState<FamilyStatusPayload | null>(null);
  const [loading, setLoading] = useState(Boolean(token));
  const [statusError, setStatusError] = useState<ClassifiedFamilyError | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const [reasonCategory, setReasonCategory] = useState<string>('REQUEST_FOR_INDEPENDENT_REVIEW');
  const [explanation, setExplanation] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  async function loadStatus(activeToken: string) {
    if (!activeToken) {
      setStatus(null);
      setStatusError(null);
      setLoading(false);
      return;
    }

    if (activeToken.length < 10) {
      setStatus(null);
      setStatusError({
        kind: 'invalid_token',
        title: 'Tracking link could not be verified',
        message:
          'The provided tracking token is incomplete. Please paste the full link or token shared by the patient or dispatcher.',
      });
      setLoading(false);
      return;
    }

    setLoading(true);
    setStatusError(null);
    setFormError(null);
    try {
      const res = await apiGet<FamilyStatusPayload>(
        `/public/family/status?token=${encodeURIComponent(activeToken)}`
      );
      setStatus(res.data);
    } catch (err) {
      setStatus(null);
      setStatusError(classifyFamilyStatusError(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadStatus(token);
  }, [token]);

  function extractTokenFromInput(raw: string): string {
    const trimmed = raw.trim();
    if (!trimmed) return '';
    try {
      const maybeUrl = trimmed.startsWith('http://') || trimmed.startsWith('https://')
        ? new URL(trimmed)
        : trimmed.startsWith('/family-status')
          ? new URL(trimmed, 'http://localhost')
          : null;
      if (maybeUrl) {
        return (maybeUrl.searchParams.get('token') ?? '').trim();
      }
    } catch {
      // Treat as raw token string below
    }
    return trimmed;
  }

  function handleTokenSubmit(e: React.FormEvent) {
    e.preventDefault();
    const extracted = extractTokenFromInput(tokenInput);
    if (!extracted) {
      setTokenInputError('Please enter your private tracking token or paste the shared link.');
      return;
    }
    if (extracted.length < 10) {
      setTokenInputError(
        'That tracking token looks too short. Please paste the full token shared by the patient or dispatcher.'
      );
      return;
    }
    setTokenInputError(null);
    setTokenInput('');
    setParams({ token: extracted });
  }

  function handleClearToken() {
    setStatus(null);
    setStatusError(null);
    setFormError(null);
    setFeedback(null);
    setTokenInputError(null);
    setParams({});
  }

  async function handleSecondReferral(e: React.FormEvent) {
    e.preventDefault();
    if (!token) return;
    setSubmitting(true);
    setFormError(null);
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
      await loadStatus(token);
    } catch (err) {
      const classified = classifyFamilyStatusError(err);
      setFormError(classified.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-5 px-4 py-10">
      <div className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--color-amber)]/45 bg-[var(--color-amber-soft)] p-3.5 text-xs text-[var(--color-amber-ink)]">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <span>
          Privacy-preserving limited status view. For emergencies call <strong>112</strong> directly.
          A second-referral request never delays ongoing stabilization or cancels an accepted hospital.
        </span>
      </div>

      {!token ? (
        <section
          aria-labelledby="family-access-heading"
          className="space-y-5 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-6 shadow-xs"
        >
          <div className="space-y-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--color-teal)]/35 bg-[var(--color-teal-soft)] px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--color-teal-ink)]">
              <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
              Private Tracking Access
            </span>
            <h1
              id="family-access-heading"
              className="text-xl font-extrabold tracking-tight text-[var(--color-navy)]"
            >
              Open a Family Status Link
            </h1>
            <p className="text-xs leading-relaxed text-[var(--color-ink-muted)]">
              To protect patient privacy, Family Status never exposes mission details without a
              valid, revocable tracking link. Paste the private link or token created during
              Emergency Intake or shared from the Patient Dashboard.
            </p>
          </div>

          <form onSubmit={handleTokenSubmit} noValidate className="space-y-3">
            <div>
              <label
                htmlFor="family-token-input"
                className="block text-xs font-semibold text-[var(--color-navy)]"
              >
                Tracking token or shared link
              </label>
              <div className="relative mt-1.5 flex items-center">
                <input
                  id="family-token-input"
                  name="token"
                  type={showTokenInput ? 'text' : 'password'}
                  autoComplete="off"
                  spellCheck={false}
                  value={tokenInput}
                  onChange={(e) => {
                    setTokenInput(e.target.value);
                    if (tokenInputError) setTokenInputError(null);
                  }}
                  aria-invalid={Boolean(tokenInputError)}
                  aria-describedby={tokenInputError ? 'family-token-error' : 'family-token-hint'}
                  placeholder="Paste private tracking token or /family-status?token=..."
                  className="w-full rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-offwhite)] px-3 py-2.5 pr-10 font-mono text-xs text-[var(--color-navy)] focus:outline-none focus:ring-2 focus:ring-[var(--color-teal)]"
                />
                <button
                  type="button"
                  onClick={() => setShowTokenInput((prev) => !prev)}
                  aria-label={showTokenInput ? 'Hide tracking token' : 'Show tracking token'}
                  className="absolute right-2 inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded text-[var(--color-ink-muted)] hover:text-[var(--color-navy)]"
                >
                  {showTokenInput ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
              {tokenInputError ? (
                <p
                  id="family-token-error"
                  role="alert"
                  className="mt-1.5 text-[11px] font-medium text-[var(--color-coral-ink)]"
                >
                  {tokenInputError}
                </p>
              ) : (
                <p id="family-token-hint" className="mt-1.5 text-[11px] text-[var(--color-ink-muted)]">
                  Tokens are verified on the server using SHA-256 hashing and are never stored in browser logs.
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="submit"
                className="inline-flex cursor-pointer items-center gap-2 rounded-[var(--radius-md)] bg-[var(--color-navy)] px-4 py-2 text-xs font-bold text-white transition hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-teal)]"
              >
                <span>View Status</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </form>

          <div className="grid gap-3 border-t border-[var(--color-border)] pt-4 sm:grid-cols-2">
            <Link
              to="/login?workspace=PATIENT"
              className="flex items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-offwhite)] px-3.5 py-3 text-xs font-semibold text-[var(--color-navy)] no-underline transition hover:border-[var(--color-teal)]"
            >
              <span className="inline-flex items-center gap-2">
                <LogIn className="h-4 w-4 text-[var(--color-teal)]" aria-hidden="true" />
                Sign in to Patient Dashboard
              </span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[var(--color-ink-muted)]" aria-hidden="true" />
            </Link>
            <Link
              to="/intake"
              className="flex items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-offwhite)] px-3.5 py-3 text-xs font-semibold text-[var(--color-navy)] no-underline transition hover:border-[var(--color-teal)]"
            >
              <span className="inline-flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[var(--color-teal)]" aria-hidden="true" />
                Start Emergency Intake
              </span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[var(--color-ink-muted)]" aria-hidden="true" />
            </Link>
          </div>
        </section>
      ) : loading ? (
        <LoadingState label="Verifying limited access token..." />
      ) : statusError && !status ? (
        <section
          role="alert"
          className="space-y-4 rounded-[var(--radius-lg)] border border-[var(--color-coral)]/40 bg-[var(--color-surface)] p-6 shadow-xs"
        >
          <div className="flex items-start gap-3">
            {statusError.kind === 'service_unavailable' ? (
              <WifiOff className="mt-0.5 h-5 w-5 shrink-0 text-[var(--color-coral-ink)]" aria-hidden="true" />
            ) : (
              <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-[var(--color-coral-ink)]" aria-hidden="true" />
            )}
            <div className="space-y-1">
              <h1 className="text-base font-bold text-[var(--color-navy)]">{statusError.title}</h1>
              <p className="text-xs leading-relaxed text-[var(--color-ink-muted)]">
                {statusError.message}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 border-t border-[var(--color-border)] pt-4">
            <button
              type="button"
              onClick={handleClearToken}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-[var(--radius-md)] bg-[var(--color-navy)] px-4 py-2 text-xs font-bold text-white"
            >
              <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
              Enter a different token
            </button>
            <button
              type="button"
              onClick={() => void loadStatus(token)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-offwhite)] px-3.5 py-2 text-xs font-semibold text-[var(--color-navy)]"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Retry
            </button>
            <Link
              to="/login?workspace=PATIENT"
              className="inline-flex items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--color-border)] px-3.5 py-2 text-xs font-semibold text-[var(--color-navy)] no-underline hover:bg-[var(--color-offwhite)]"
            >
              <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
              Sign in
            </Link>
          </div>
        </section>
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
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleClearToken}
                className="inline-flex cursor-pointer items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-offwhite)] px-2.5 py-1 text-xs font-semibold text-[var(--color-ink-muted)] hover:text-[var(--color-navy)]"
              >
                Change link
              </button>
              <button
                type="button"
                onClick={() => void loadStatus(token)}
                className="inline-flex cursor-pointer items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-offwhite)] px-2.5 py-1 text-xs font-semibold text-[var(--color-navy)]"
              >
                <RefreshCw className="h-3 w-3" aria-hidden="true" />
                Refresh
              </button>
            </div>
          </div>

          <div className="rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-offwhite)] p-4">
            <span className="font-mono text-[10px] font-bold uppercase text-[var(--color-ink-muted)]">
              Current Status
            </span>
            <p className="mt-1 text-base font-bold text-[var(--color-navy)]">{status.truthLabel}</p>
            <div className="mt-3 grid gap-2 text-xs text-[var(--color-ink-muted)] sm:grid-cols-2">
              <div>
                Resource Assigned:{' '}
                <strong className="text-[var(--color-navy)]">
                  {status.ambulanceAssigned ? 'Yes' : 'Pending'}
                </strong>
              </div>
              <div>
                ETA:{' '}
                <strong className="text-[var(--color-navy)]">
                  {status.etaMinSeconds !== null && status.etaMaxSeconds !== null
                    ? `${Math.round(status.etaMinSeconds / 60)}–${Math.round(status.etaMaxSeconds / 60)} min (${status.isSimulatedEta ? 'SIMULATED' : status.etaSource})`
                    : 'Unavailable'}
                </strong>
              </div>
              <div>
                Hospital Status:{' '}
                <strong className="text-[var(--color-navy)]">{status.receivingHospitalStatus}</strong>
              </div>
              <div>
                Confirmed Hospital:{' '}
                <strong className="text-[var(--color-navy)]">
                  {status.confirmedReceivingHospital ?? 'Not yet accepted'}
                </strong>
              </div>
            </div>
          </div>

          {feedback ? (
            <div
              role="status"
              className="rounded-[var(--radius-md)] border border-[var(--color-teal)]/45 bg-[var(--color-teal-soft)] p-3 text-xs text-[var(--color-teal-ink)]"
            >
              {feedback}
            </div>
          ) : null}
          {formError ? (
            <div
              role="alert"
              className="rounded-[var(--radius-md)] border border-[var(--color-coral)]/45 bg-[var(--color-coral-soft)] p-3 text-xs text-[var(--color-coral-ink)]"
            >
              {formError}
            </div>
          ) : null}

          <form
            onSubmit={(e) => void handleSecondReferral(e)}
            className="space-y-3 border-t border-[var(--color-border)] pt-4"
          >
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
                <option key={opt} value={opt}>
                  {opt}
                </option>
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
