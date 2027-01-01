import { AlertTriangle, Undo2 } from 'lucide-react';
import { useState } from 'react';
import {
  WITHDRAWAL_REASONS,
  withdrawAcceptedReferralApi,
} from '../../services/lifecycle-remediation.service';

export function HospitalReferralWithdrawalControl({
  referralId,
  versionNumber,
  onWithdrawn,
}: {
  referralId: string;
  versionNumber: number;
  onWithdrawn: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [reasonCode, setReasonCode] = useState<string>(WITHDRAWAL_REASONS[0].code);
  const [explanation, setExplanation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (explanation.trim().length < 5) {
      setError('Explanation (at least 5 characters) is required.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await withdrawAcceptedReferralApi(referralId, {
        withdrawalReasonCode: reasonCode,
        explanation: explanation.trim(),
        expectedVersion: versionNumber,
      });
      setOpen(false);
      setExplanation('');
      onWithdrawn();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to withdraw accepted referral.');
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#ff4d61]/45 bg-[#2a1219]/75 px-2.5 py-1 text-[11px] font-semibold text-[#ffb4be] hover:border-[#ff4d61]"
      >
        <Undo2 className="h-3 w-3" aria-hidden="true" />
        Withdraw Acceptance
      </button>
    );
  }

  return (
    <form
      onSubmit={(e) => void submit(e)}
      className="mt-2 space-y-2 rounded-xl border border-[#ff4d61]/45 bg-[#241016] p-3 text-xs"
    >
      <p className="font-semibold text-[#ffb4be]">
        Withdraw Accepted Referral (preserves original acceptance history)
      </p>
      {error ? (
        <p role="alert" className="flex items-center gap-1.5 text-[11px] text-[#ff9aa6]">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          {error}
        </p>
      ) : null}
      <div className="grid gap-2 sm:grid-cols-[200px_minmax(0,1fr)]">
        <select
          aria-label="Withdrawal reason"
          value={reasonCode}
          onChange={(e) => setReasonCode(e.target.value)}
          className="rounded-lg border border-[#612733] bg-[#160a0e] px-2 py-1.5 text-xs text-[#ffdfe4]"
        >
          {WITHDRAWAL_REASONS.map((r) => (
            <option key={r.code} value={r.code}>{r.label}</option>
          ))}
        </select>
        <input
          type="text"
          aria-label="Withdrawal explanation"
          value={explanation}
          onChange={(e) => setExplanation(e.target.value)}
          placeholder="Document operational reason for withdrawal…"
          className="rounded-lg border border-[#612733] bg-[#160a0e] px-2.5 py-1.5 text-xs text-[#ffdfe4]"
        />
      </div>
      <div className="flex items-center gap-2">
        <button
          type="submit"
          disabled={busy}
          className="cursor-pointer rounded-lg bg-[#c0394a] px-3 py-1 text-[11px] font-bold text-white disabled:opacity-50"
        >
          {busy ? 'Withdrawing…' : 'Confirm Withdrawal'}
        </button>
        <button
          type="button"
          onClick={() => {
            setOpen(false);
            setError(null);
          }}
          className="cursor-pointer rounded-lg border border-[#17445b] px-3 py-1 text-[11px] text-[#c6dce8]"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
