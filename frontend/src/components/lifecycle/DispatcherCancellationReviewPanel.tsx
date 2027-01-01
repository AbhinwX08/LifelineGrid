import { AlertTriangle, CheckCircle2, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import {
  decideMissionCancellationApi,
  fetchCancellationRequestsApi,
  type CancellationRequestDto,
} from '../../services/lifecycle-remediation.service';

export function DispatcherCancellationReviewPanel() {
  const [requests, setRequests] = useState<CancellationRequestDto[]>([]);
  const [noteById, setNoteById] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    try {
      const res = await fetchCancellationRequestsApi(undefined, signal);
      if (!signal?.aborted) setRequests(res.data.requests ?? []);
    } catch {
      // Ignore if unavailable
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  async function decide(
    req: CancellationRequestDto,
    decision: 'ACCEPT' | 'REJECT' | 'REQUEST_CLARIFICATION' | 'ESCALATE'
  ) {
    const note = (noteById[req.id] ?? '').trim();
    if (decision === 'REJECT' && note.length < 3) {
      setFeedback({ kind: 'err', text: 'Enter a rejection reason (min 3 characters) first.' });
      return;
    }
    if (decision === 'REQUEST_CLARIFICATION' && note.length < 5) {
      setFeedback({ kind: 'err', text: 'Enter a clarification question (min 5 characters) first.' });
      return;
    }
    setBusyId(req.id);
    setFeedback(null);
    try {
      const out = await decideMissionCancellationApi(req.id, {
        decision,
        dispatcherNote: decision === 'REQUEST_CLARIFICATION' ? undefined : note || undefined,
        clarificationQuestion: decision === 'REQUEST_CLARIFICATION' ? note : undefined,
        expectedVersion: req.version_number,
      });
      setFeedback({
        kind: 'ok',
        text: `Cancellation request ${out.data.request.status.replaceAll('_', ' ')} (Mission: ${out.data.missionState}).`,
      });
      await load();
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Unable to apply cancellation decision.',
      });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="lg-dispatch-panel space-y-3 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#17445b]/80 pb-2.5">
        <div>
          <h3 className="font-display text-sm font-bold text-[#eaf7fc]">
            Patient Cancellation Review Queue (L1)
          </h3>
          <p className="text-[11px] text-[#96b3c4]">
            Accepting cancels uncommitted missions only. Operationally committed missions must be escalated or rejected.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#17445b] bg-[#061c2c] px-2.5 py-1 text-[11px] font-semibold text-[#c6dce8] hover:border-[#27e8f2]"
        >
          <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          Refresh
        </button>
      </div>

      {feedback ? (
        <div
          role={feedback.kind === 'err' ? 'alert' : 'status'}
          className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs ${
            feedback.kind === 'ok'
              ? 'border-[#00c99a]/45 bg-[#072b26]/80 text-[#7ef2d4]'
              : 'border-[#ff4d61]/45 bg-[#2a1219]/80 text-[#ffb4be]'
          }`}
        >
          {feedback.kind === 'ok' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
          )}
          <span>{feedback.text}</span>
        </div>
      ) : null}

      {requests.length === 0 ? (
        <p className="py-3 text-xs text-[#96b3c4]">
          {loading ? 'Loading cancellation requests…' : 'No patient cancellation requests pending.'}
        </p>
      ) : (
        <ul className="space-y-2.5">
          {requests.map((r) => {
            const actionable = ['PENDING_REVIEW', 'NEEDS_CLARIFICATION', 'ESCALATED'].includes(r.status);
            return (
              <li
                key={r.id}
                className="space-y-2 rounded-xl border border-[#17445b] bg-[#051828] p-3 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono font-bold text-[#9cf4fa]">
                    {r.mission_code ?? r.care_mission_id.slice(0, 8)} · {r.reason_code.replaceAll('_', ' ')}
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {r.operationally_committed ? (
                      <span className="rounded-full border border-[#ff4d61]/45 bg-[#ff4d61]/15 px-2 py-0.5 font-mono text-[9.5px] font-bold text-[#ff9aa6]">
                        COMMITTED
                      </span>
                    ) : null}
                    <span className="rounded-full border border-[#17445b] bg-[#061c2c] px-2 py-0.5 font-mono text-[9.5px] font-bold text-[#eaf7fc]">
                      {r.status.replaceAll('_', ' ')}
                    </span>
                  </div>
                </div>
                {r.reason_detail ? <p className="text-[#b4cddb]">{r.reason_detail}</p> : null}
                {r.clarification_response ? (
                  <p className="text-[11px] text-[#7ef2d4]">Patient reply: {r.clarification_response}</p>
                ) : null}
                {actionable ? (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <input
                      type="text"
                      value={noteById[r.id] ?? ''}
                      onChange={(e) => setNoteById((prev) => ({ ...prev, [r.id]: e.target.value }))}
                      placeholder="Decision note or clarification question…"
                      className="min-w-[180px] flex-1 rounded-lg border border-[#17445b] bg-[#061c2c] px-2.5 py-1.5 text-xs text-[#eaf7fc]"
                    />
                    <button
                      type="button"
                      disabled={busyId === r.id || r.operationally_committed}
                      onClick={() => void decide(r, 'ACCEPT')}
                      className="cursor-pointer rounded-lg border border-[#00c99a]/50 bg-[#00c99a]/20 px-2.5 py-1 text-[11px] font-bold text-[#7ef2d4] disabled:opacity-40"
                    >
                      Accept Cancel
                    </button>
                    <button
                      type="button"
                      disabled={busyId === r.id}
                      onClick={() => void decide(r, 'REJECT')}
                      className="cursor-pointer rounded-lg border border-[#ff4d61]/50 bg-[#ff4d61]/20 px-2.5 py-1 text-[11px] font-bold text-[#ffb4be] disabled:opacity-40"
                    >
                      Reject
                    </button>
                    <button
                      type="button"
                      disabled={busyId === r.id}
                      onClick={() => void decide(r, 'REQUEST_CLARIFICATION')}
                      className="cursor-pointer rounded-lg border border-[#27e8f2]/45 bg-[#27e8f2]/15 px-2.5 py-1 text-[11px] font-bold text-[#9cf4fa] disabled:opacity-40"
                    >
                      Clarify
                    </button>
                    <button
                      type="button"
                      disabled={busyId === r.id}
                      onClick={() => void decide(r, 'ESCALATE')}
                      className="cursor-pointer rounded-lg border border-[#ffb547]/50 bg-[#ffb547]/15 px-2.5 py-1 text-[11px] font-bold text-[#ffd38f] disabled:opacity-40"
                    >
                      Escalate
                    </button>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
