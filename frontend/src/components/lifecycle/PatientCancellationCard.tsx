import { AlertTriangle, CheckCircle2, XCircle } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import {
  CANCELLATION_REASONS,
  fetchCancellationRequestsApi,
  requestMissionCancellationApi,
  respondCancellationClarificationApi,
  type CancellationRequestDto,
} from '../../services/lifecycle-remediation.service';

export function PatientCancellationCard({
  missionId,
  missionCode,
  missionState,
}: {
  missionId: string | null;
  missionCode?: string | null;
  missionState?: string | null;
}) {
  const [requests, setRequests] = useState<CancellationRequestDto[]>([]);
  const [reasonCode, setReasonCode] = useState<string>(CANCELLATION_REASONS[0].code);
  const [reasonDetail, setReasonDetail] = useState('');
  const [clarResponse, setClarResponse] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const load = useCallback(async (signal?: AbortSignal) => {
    if (!missionId) {
      setRequests([]);
      return;
    }
    try {
      const res = await fetchCancellationRequestsApi({ missionId }, signal);
      if (!signal?.aborted) setRequests(res.data.requests ?? []);
    } catch {
      // Quietly degrade if no request history yet
    }
  }, [missionId]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  if (!missionId) return null;

  const isTerminal =
    missionState === 'CLOSED' ||
    missionState === 'CANCELLED' ||
    missionState === 'MISSION_COMPLETED' ||
    missionState === 'MISSION_CANCELLED';
  const activeReq = requests.find((r) =>
    ['PENDING_REVIEW', 'NEEDS_CLARIFICATION', 'ESCALATED'].includes(r.status)
  );

  async function submitRequest(e: React.FormEvent) {
    e.preventDefault();
    if (!missionId) return;
    setBusy(true);
    setFeedback(null);
    try {
      await requestMissionCancellationApi(missionId, {
        reasonCode,
        reasonDetail: reasonDetail.trim() || undefined,
      });
      setReasonDetail('');
      setFeedback({
        kind: 'ok',
        text: 'Cancellation request submitted for Dispatcher review. Your request does not cancel the ambulance automatically.',
      });
      await load();
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Unable to submit cancellation request.',
      });
    } finally {
      setBusy(false);
    }
  }

  async function submitClarification(requestId: string) {
    if (clarResponse.trim().length < 2) return;
    setBusy(true);
    setFeedback(null);
    try {
      await respondCancellationClarificationApi(requestId, clarResponse.trim());
      setClarResponse('');
      setFeedback({ kind: 'ok', text: 'Clarification sent back to Dispatcher.' });
      await load();
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Unable to submit clarification.',
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-2xl border border-[#c8e0dc] bg-white/95 p-4 text-[#11313a] shadow-sm sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e2f0ee] pb-2.5">
        <div className="flex items-center gap-2">
          <XCircle className="h-4.5 w-4.5 text-[#c0394a]" aria-hidden="true" />
          <h3 className="font-display text-sm font-bold text-[#11313a]">
            Request Mission Cancellation {missionCode ? `(${missionCode})` : ''}
          </h3>
        </div>
        <span className="rounded-full bg-[#e6f5f3] px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#0f5c55]">
          DISPATCHER REVIEW REQUIRED
        </span>
      </div>

      {feedback ? (
        <div
          role={feedback.kind === 'err' ? 'alert' : 'status'}
          className={`mt-3 flex items-center gap-2 rounded-xl border px-3 py-2 text-xs ${
            feedback.kind === 'ok'
              ? 'border-[#1f9d87]/35 bg-[#e6f8f4] text-[#0d594d]'
              : 'border-[#c0394a]/35 bg-[#fdf0f2] text-[#8f2432]'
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

      {activeReq ? (
        <div className="mt-3 space-y-2 rounded-xl border border-[#d6e9e6] bg-[#f5fbfa] p-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-[#11313a]">
              Active request: {activeReq.reason_code.replaceAll('_', ' ')}
            </span>
            <span className="rounded-full bg-[#0f5c55] px-2 py-0.5 font-mono text-[10px] font-bold text-white">
              {activeReq.status.replaceAll('_', ' ')}
            </span>
          </div>
          {activeReq.operationally_committed ? (
            <p className="text-[11px] font-medium text-[#8f2432]">
              This mission is operationally committed. A Dispatcher or supervisor must review before any change.
            </p>
          ) : null}
          {activeReq.status === 'NEEDS_CLARIFICATION' && activeReq.clarification_question ? (
            <div className="space-y-2 border-t border-[#d6e9e6] pt-2">
              <p className="font-medium text-[#11313a]">
                Dispatcher question: {activeReq.clarification_question}
              </p>
              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={clarResponse}
                  onChange={(e) => setClarResponse(e.target.value)}
                  placeholder="Provide clarification for Dispatcher…"
                  className="min-w-[200px] flex-1 rounded-lg border border-[#b7d6d1] bg-white px-3 py-1.5 text-xs text-[#11313a]"
                />
                <button
                  type="button"
                  disabled={busy || clarResponse.trim().length < 2}
                  onClick={() => void submitClarification(activeReq.id)}
                  className="cursor-pointer rounded-lg bg-[#0f5c55] px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                >
                  Send Reply
                </button>
              </div>
            </div>
          ) : null}
        </div>
      ) : isTerminal ? (
        <p className="mt-3 text-xs text-[#4b6a72]">
          This mission is already closed ({missionState?.replaceAll('_', ' ')}) and cannot be cancelled.
        </p>
      ) : (
        <form onSubmit={(e) => void submitRequest(e)} className="mt-3 grid gap-2.5 sm:grid-cols-[220px_minmax(0,1fr)_auto]">
          <label className="flex flex-col gap-1 text-[10.5px] font-semibold text-[#3f5f67]">
            <span>Reason</span>
            <select
              value={reasonCode}
              onChange={(e) => setReasonCode(e.target.value)}
              className="rounded-lg border border-[#b7d6d1] bg-white px-2.5 py-2 text-xs text-[#11313a]"
            >
              {CANCELLATION_REASONS.map((r) => (
                <option key={r.code} value={r.code}>{r.label}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-[10.5px] font-semibold text-[#3f5f67]">
            <span>Details (optional)</span>
            <input
              type="text"
              value={reasonDetail}
              onChange={(e) => setReasonDetail(e.target.value)}
              placeholder="Explain why you want to request cancellation…"
              className="rounded-lg border border-[#b7d6d1] bg-white px-3 py-2 text-xs text-[#11313a]"
            />
          </label>
          <button
            type="submit"
            disabled={busy}
            className="cursor-pointer self-end rounded-lg border border-[#c0394a] bg-[#c0394a] px-4 py-2 text-xs font-semibold text-white hover:bg-[#a92f3e] disabled:opacity-50"
          >
            {busy ? 'Sending…' : 'Request Cancel'}
          </button>
        </form>
      )}
    </section>
  );
}
