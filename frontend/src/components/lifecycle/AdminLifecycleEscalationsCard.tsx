import { AlertTriangle, CheckCircle2, RefreshCw, ShieldCheck } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import {
  acknowledgeLifecycleEscalationApi,
  fetchLifecycleEscalationsApi,
  runLifecycleEscalationSweepApi,
  type LifecycleEscalationDto,
} from '../../services/lifecycle-remediation.service';
import { formatIstDateTime } from '../../utils/datetime';

export function AdminLifecycleEscalationsCard({ refreshSignal = 0 }: { refreshSignal?: number }) {
  const [items, setItems] = useState<LifecycleEscalationDto[]>([]);
  const [summary, setSummary] = useState({ open: 0, acknowledged: 0, resolved: 0 });
  const [noteById, setNoteById] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [sweeping, setSweeping] = useState(false);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    try {
      const res = await fetchLifecycleEscalationsApi(undefined, signal);
      if (!signal?.aborted) {
        setItems(res.data.escalations ?? []);
        setSummary(res.data.summary ?? { open: 0, acknowledged: 0, resolved: 0 });
      }
    } catch {
      // Quietly degrade if pre-0034 environment
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load, refreshSignal]);

  async function runSweep() {
    setSweeping(true);
    setFeedback(null);
    try {
      const res = await runLifecycleEscalationSweepApi();
      setFeedback({
        kind: 'ok',
        text: `Escalation sweep finished (${res.data.createdCount} new escalation${res.data.createdCount === 1 ? '' : 's'}). Zero clinical or operational records were mutated.`,
      });
      await load();
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Unable to execute lifecycle escalation sweep.',
      });
    } finally {
      setSweeping(false);
    }
  }

  async function ack(item: LifecycleEscalationDto) {
    const note = (noteById[item.id] ?? '').trim() || 'Reviewed by administrator.';
    setBusyId(item.id);
    setFeedback(null);
    try {
      await acknowledgeLifecycleEscalationApi(item.id, note);
      setFeedback({ kind: 'ok', text: `Escalation acknowledged (${item.escalation_kind}).` });
      await load();
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Unable to acknowledge escalation.',
      });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="lg-admin-panel space-y-3 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#17445b]/80 pb-2.5">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[#ffb547]" aria-hidden="true" />
            <h4 className="font-display text-xs font-bold uppercase tracking-wide text-[#eaf7fc]">
              Lifecycle Escalations &amp; Overdue Operations (L5)
            </h4>
          </div>
          <p className="mt-0.5 text-[11px] text-[#8eb0c3]">
            Idempotent monitoring for overdue cancellation reviews, handover reviews, open encounters, and withdrawn referrals. Never silently mutates clinical state.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 font-mono text-[10px]">
          <span className="rounded-md border border-[#ff4d61]/45 bg-[#2a1219]/75 px-2 py-0.5 text-[#ff9aa6]">
            Open: {summary.open}
          </span>
          <span className="rounded-md border border-[#ffb547]/40 bg-[#2a2114]/70 px-2 py-0.5 text-[#ffd38f]">
            Ack: {summary.acknowledged}
          </span>
          <span className="rounded-md border border-[#00c99a]/40 bg-[#072b26]/70 px-2 py-0.5 text-[#7ef2d4]">
            Resolved: {summary.resolved}
          </span>
          <button
            type="button"
            disabled={sweeping}
            onClick={() => void runSweep()}
            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#17445b] bg-[#061c2c] px-2.5 py-1 text-[10.5px] font-semibold text-[#c6dce8] hover:border-[#27e8f2] disabled:opacity-50"
          >
            <RefreshCw className={`h-3 w-3 ${sweeping ? 'animate-spin' : ''}`} aria-hidden="true" />
            Run Sweep
          </button>
        </div>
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

      {items.length === 0 ? (
        <p className="py-2 text-xs text-[#8eb0c3]">
          {loading ? 'Loading lifecycle escalations…' : 'No lifecycle escalations recorded.'}
        </p>
      ) : (
        <ul className="space-y-2">
          {items.slice(0, 12).map((item) => (
            <li
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#17445b] bg-[#051828] px-3 py-2.5 text-xs"
            >
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
                  <span
                    className={`rounded-full border px-2 py-0.5 font-bold ${
                      item.severity === 'CRITICAL'
                        ? 'border-[#ff4d61]/55 bg-[#ff4d61]/18 text-[#ff9aa6]'
                        : item.severity === 'HIGH'
                          ? 'border-[#ffb547]/50 bg-[#ffb547]/15 text-[#ffd38f]'
                          : 'border-[#27e8f2]/45 bg-[#27e8f2]/15 text-[#9cf4fa]'
                    }`}
                  >
                    {item.severity}
                  </span>
                  <span className="text-[#eaf7fc]">{item.escalation_kind.replaceAll('_', ' ')}</span>
                  <span className="text-[#8eb0c3]">· {item.escalation_status}</span>
                  <span className="text-[#7f9fb1]">· {formatIstDateTime(item.detected_at)}</span>
                </div>
                <p className="text-[11px] text-[#c6dce8]">{item.summary}</p>
              </div>
              {item.escalation_status === 'OPEN' ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  <input
                    type="text"
                    value={noteById[item.id] ?? ''}
                    onChange={(e) => setNoteById((prev) => ({ ...prev, [item.id]: e.target.value }))}
                    placeholder="Ack note…"
                    aria-label="Escalation acknowledgement note"
                    className="w-36 rounded-lg border border-[#17445b] bg-[#061c2c] px-2 py-1 text-[11px] text-[#eaf7fc]"
                  />
                  <button
                    type="button"
                    disabled={busyId === item.id}
                    onClick={() => void ack(item)}
                    className="cursor-pointer rounded-lg border border-[#ffb547]/50 bg-[#ffb547]/15 px-2.5 py-1 text-[11px] font-bold text-[#ffd38f] disabled:opacity-50"
                  >
                    Acknowledge
                  </button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
