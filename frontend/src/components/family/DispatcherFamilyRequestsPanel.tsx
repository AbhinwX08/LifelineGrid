import { Check, RefreshCw, Users, X } from 'lucide-react';
import { formatIstDateTime } from '../../utils/datetime';
import { useEffect, useState } from 'react';
import { apiGet, apiPost } from '../../services/http-client';
import { LoadingState } from '../ui/LoadingState';
import { ShowMoreToggle } from '../ui/ShowMoreToggle';

const INITIAL_FAMILY_REQUESTS_COUNT = 5;

interface FamilyRequestRow {
  id: string;
  request_reference: string;
  mission_code: string;
  reason_category: string;
  explanation: string | null;
  review_status: string;
  original_hospital_name: string | null;
  original_referral_status: string | null;
  clinician_review_status: string | null;
  clinician_name: string | null;
  created_at: string;
}

export function DispatcherFamilyRequestsPanel() {
  const [requests, setRequests] = useState<FamilyRequestRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [requestsExpanded, setRequestsExpanded] = useState(false);

  async function loadRequests() {
    setLoading(true);
    setError(null);
    try {
      const res = await apiGet<{ requests: FamilyRequestRow[] }>('/family-referrals');
      setRequests(res.data.requests);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load family second-referral requests.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadRequests();
  }, []);

  async function handleReview(
    id: string,
    action: 'ACKNOWLEDGE' | 'NEEDS_INFORMATION' | 'DECLINE' | 'CLOSE',
    note: string
  ) {
    setBusyId(id);
    setError(null);
    setFeedback(null);
    try {
      await apiPost(`/family-referrals/${id}/review`, { action, reviewNote: note });
      setFeedback(`Family request updated (${action}).`);
      await loadRequests();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Review action failed.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--color-border)] pb-3">
        <div>
          <h2 className="flex items-center gap-1.5 text-sm font-bold text-[var(--color-navy)]">
            <Users className="h-4 w-4" aria-hidden="true" />
            Family Second-Referral Review Queue
          </h2>
          <p className="mt-0.5 text-xs text-[var(--color-ink-muted)]">
            Family requests trigger review only — they never auto-cancel or replace an accepted hospital destination.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadRequests()}
          className="inline-flex cursor-pointer items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-offwhite)] px-2.5 py-1 text-xs font-semibold text-[var(--color-navy)]"
        >
          <RefreshCw className="h-3 w-3" aria-hidden="true" />
          Refresh
        </button>
      </div>

      {error ? (
        <div role="alert" className="mt-3 rounded-[var(--radius-md)] border border-[var(--color-coral)]/45 bg-[var(--color-coral-soft)] p-3 text-xs text-[var(--color-coral-ink)]">
          {error}
        </div>
      ) : null}
      {feedback ? (
        <div role="status" className="mt-3 rounded-[var(--radius-md)] border border-[var(--color-teal)]/45 bg-[var(--color-teal-soft)] p-3 text-xs text-[var(--color-teal-ink)]">
          {feedback}
        </div>
      ) : null}

      <div id="family-referral-requests-list" className="mt-4 space-y-2">
        {loading ? (
          <LoadingState label="Loading family requests..." />
        ) : requests.length === 0 ? (
          <p className="rounded-[var(--radius-md)] border border-dashed border-[var(--color-border)] bg-[var(--color-offwhite)] p-5 text-center text-xs text-[var(--color-ink-muted)]">
            No family second-referral requests currently pending review.
          </p>
        ) : (
          (requestsExpanded ? requests : requests.slice(0, INITIAL_FAMILY_REQUESTS_COUNT)).map((r) => (
            <div key={r.id} className="rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-offwhite)] p-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono font-bold text-[var(--color-navy)]">{r.request_reference}</span>
                  <span className="font-mono text-[11px] text-[var(--color-ink-muted)]">{r.mission_code}</span>
                  <span className="rounded-[var(--radius-sm)] border border-[var(--color-amber)]/50 bg-[var(--color-amber-soft)] px-2 py-0.5 font-mono text-[10px] font-bold text-[var(--color-amber-ink)]">
                    {r.review_status}
                  </span>
                </div>
                <span className="font-mono text-[11px] text-[var(--color-ink-muted)]">
                  {formatIstDateTime(r.created_at)}
                </span>
              </div>
              <p className="mt-1 text-[11px] text-[var(--color-ink-muted)]">
                Category: <strong className="text-[var(--color-navy)]">{r.reason_category}</strong> ·
                Existing Hospital: <strong className="text-[var(--color-navy)]">{r.original_hospital_name ?? 'None'} ({r.original_referral_status ?? '—'})</strong>
                {r.clinician_review_status ? ` · Clinician: ${r.clinician_review_status}` : ''}
              </p>
              {r.explanation ? <p className="mt-1 text-[11px] text-[var(--color-ink)]">{r.explanation}</p> : null}
              {['SUBMITTED', 'UNDER_REVIEW', 'NEEDS_INFORMATION'].includes(r.review_status) ? (
                <div className="mt-2 flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busyId === r.id}
                    onClick={() => void handleReview(r.id, 'ACKNOWLEDGE', 'Dispatcher acknowledged family request for review.')}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-[var(--radius-sm)] bg-[var(--brand-deep-teal)] px-2.5 py-1 text-[11px] font-bold text-white"
                  >
                    <Check className="h-3 w-3" aria-hidden="true" />
                    Acknowledge
                  </button>
                  <button
                    type="button"
                    disabled={busyId === r.id}
                    onClick={() => void handleReview(r.id, 'DECLINE', 'Declined after dispatcher operational review.')}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--color-coral)]/50 bg-[var(--color-coral-soft)] px-2.5 py-1 text-[11px] font-bold text-[var(--color-coral-ink)]"
                  >
                    <X className="h-3 w-3" aria-hidden="true" />
                    Decline Request
                  </button>
                </div>
              ) : null}
            </div>
          ))
        )}
      </div>
      {!loading ? (
        <ShowMoreToggle
          expanded={requestsExpanded}
          onToggle={() => setRequestsExpanded((prev) => !prev)}
          totalCount={requests.length}
          initialCount={INITIAL_FAMILY_REQUESTS_COUNT}
          tone="light"
          controlsId="family-referral-requests-list"
          sectionLabel="family second-referral requests"
        />
      ) : null}
    </section>
  );
}
