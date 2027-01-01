import { CheckCircle2, ChevronDown, ChevronUp, XCircle } from 'lucide-react';
import { useState } from 'react';
import type { RecommendationCandidateItem } from '../../services/allocation.service';
import { formatIstDateTime } from '../../utils/datetime';
import { humanizeGateCode, summarizeGateCounts } from './ambulancePresenter';

interface AmbulanceEligibilityTableProps {
  candidate: RecommendationCandidateItem;
  evaluatedAt?: string;
  algorithmVersion?: string;
  policyVersion?: string;
  theme?: 'light' | 'dark';
  compact?: boolean;
}

/**
 * Reusable 8-gate eligibility table + collapsible Audit Details tier.
 * Never hides failed checks or raw technical evidence — uses progressive disclosure.
 */
export function AmbulanceEligibilityTable({
  candidate,
  evaluatedAt,
  algorithmVersion,
  policyVersion,
  theme = 'light',
  compact = false,
}: AmbulanceEligibilityTableProps) {
  const [auditOpen, setAuditOpen] = useState(false);
  const summary = summarizeGateCounts(candidate);
  const isDark = theme === 'dark';

  const wrapperCls = isDark
    ? 'rounded-lg border border-[#17445b] bg-[#041421] text-[#eaf7fc]'
    : 'rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-ink)]';
  const headCls = isDark
    ? 'border-b border-[#17445b]/80 bg-[#082034] text-[#9eb8c7]'
    : 'border-b border-[var(--color-border)] bg-[var(--color-offwhite)] text-[var(--color-ink-muted)]';
  const rowBorderCls = isDark ? 'divide-[#17445b]/45' : 'divide-[var(--color-border)]';
  const mutedTextCls = isDark ? 'text-[#96b3c4]' : 'text-[var(--color-ink-muted)]';

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <span
          className={`font-bold ${
            summary.failed === 0
              ? isDark
                ? 'text-[#7ef2d4]'
                : 'text-[var(--color-teal-ink)]'
              : isDark
                ? 'text-[#ff9aa6]'
                : 'text-[var(--color-coral-ink)]'
          }`}
        >
          {summary.label}
        </span>
        {summary.failed > 0 ? (
          <span className={`font-mono text-[10px] ${isDark ? 'text-[#ffd38f]' : 'text-[var(--color-coral-ink)]'}`}>
            {summary.failed} failed — cannot be dispatched
          </span>
        ) : (
          <span className={`font-mono text-[10px] ${mutedTextCls}`}>
            Mandatory safety checks passed
          </span>
        )}
      </div>

      <div className={`overflow-x-auto ${wrapperCls}`}>
        <table className={`w-full text-left ${compact ? 'text-[10.5px]' : 'text-[11.5px]'}`}>
          <thead className={`text-[10px] uppercase tracking-wide ${headCls}`}>
            <tr>
              <th className={compact ? 'px-2.5 py-1.5 font-semibold' : 'px-3 py-2 font-semibold'}>
                Eligibility check
              </th>
              <th className={compact ? 'px-2.5 py-1.5 text-right font-semibold' : 'px-3 py-2 text-right font-semibold'}>
                Result
              </th>
            </tr>
          </thead>
          <tbody className={`divide-y ${rowBorderCls}`}>
            {candidate.gates.length === 0 ? (
              <tr>
                <td colSpan={2} className={`px-3 py-2.5 ${mutedTextCls}`}>
                  Detailed gate breakdown unavailable for this snapshot.
                </td>
              </tr>
            ) : (
              candidate.gates.map((g) => (
                <tr key={g.gateCode}>
                  <td className={compact ? 'px-2.5 py-1.5 align-top' : 'px-3 py-2 align-top'}>
                    <div className="font-semibold">{humanizeGateCode(g.gateCode)}</div>
                    {!g.passed && g.detail ? (
                      <p className={`mt-0.5 text-[10.5px] leading-snug ${isDark ? 'text-[#ffb4be]' : 'text-[var(--color-coral-ink)]'}`}>
                        {g.detail}
                      </p>
                    ) : null}
                  </td>
                  <td className={compact ? 'px-2.5 py-1.5 text-right align-top whitespace-nowrap' : 'px-3 py-2 text-right align-top whitespace-nowrap'}>
                    {g.passed ? (
                      <span
                        className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                          isDark
                            ? 'bg-[#00c99a]/15 text-[#7ef2d4]'
                            : 'bg-[var(--color-teal-soft)] text-[var(--color-teal-ink)]'
                        }`}
                      >
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                        PASS
                      </span>
                    ) : (
                      <span
                        className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                          isDark
                            ? 'bg-[#ff4d61]/18 text-[#ff9aa6]'
                            : 'bg-[var(--color-coral-soft)] text-[var(--color-coral-ink)]'
                        }`}
                      >
                        <XCircle className="h-3 w-3" aria-hidden="true" />
                        FAIL
                      </span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Tier 3: Expandable Audit Details (raw codes & timestamps preserved) */}
      <div>
        <button
          type="button"
          onClick={() => setAuditOpen((p) => !p)}
          aria-expanded={auditOpen}
          className={`inline-flex cursor-pointer items-center gap-1 text-[10.5px] font-semibold ${
            isDark ? 'text-[#7cd4e0] hover:text-white' : 'text-[var(--color-navy)] hover:underline'
          }`}
        >
          <span>{auditOpen ? 'Hide audit details' : 'Show audit details'}</span>
          {auditOpen ? (
            <ChevronUp className="h-3 w-3" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-3 w-3" aria-hidden="true" />
          )}
        </button>

        {auditOpen ? (
          <div
            className={`mt-1.5 space-y-1.5 rounded-lg border p-2.5 font-mono text-[10px] ${
              isDark
                ? 'border-[#17445b]/80 bg-[#03101b] text-[#9eb8c7]'
                : 'border-[var(--color-border)] bg-[var(--color-offwhite)] text-[var(--color-ink-muted)]'
            }`}
          >
            <p>
              Unit: {candidate.vehicleCode} · Zone: {candidate.homeZoneCode ?? 'N/A'} · Truth:{' '}
              {candidate.readinessFreshnessState} · ETA source: {candidate.etaSource ?? 'UNAVAILABLE'}
            </p>
            {evaluatedAt ? <p>Evaluated: {formatIstDateTime(evaluatedAt)}</p> : null}
            {algorithmVersion || policyVersion ? (
              <p>
                Engine: {algorithmVersion ?? 'n/a'} · Policy: {policyVersion ?? 'n/a'}
              </p>
            ) : null}
            {candidate.passportExpiry ? (
              <p>Evidence expires: {formatIstDateTime(candidate.passportExpiry)}</p>
            ) : null}
            {candidate.shiftNextCheckinDue ? (
              <p>Crew check-in due: {formatIstDateTime(candidate.shiftNextCheckinDue)}</p>
            ) : null}
            <ul className="space-y-0.5 border-t border-current/15 pt-1.5">
              {candidate.gates.map((g) => (
                <li key={g.gateCode}>
                  {g.passed ? 'PASS' : 'FAIL'} · {g.gateCode}: {g.detail}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </div>
  );
}
