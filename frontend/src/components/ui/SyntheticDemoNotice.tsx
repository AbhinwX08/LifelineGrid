import { Info } from 'lucide-react';
import { Link } from 'react-router-dom';

interface SyntheticDemoNoticeProps {
  variant?: 'public' | 'dispatcher';
}

/**
 * Temporary, reversible transparency banner identifying LifelineGrid strictly as a
 * synthetic-data demonstration prototype (never operational emergency dispatch).
 * Safe to remove in a single revert if no longer needed for public demo deployments.
 */
export function SyntheticDemoNotice({ variant = 'public' }: SyntheticDemoNoticeProps) {
  if (variant === 'dispatcher') {
    return (
      <div
        role="note"
        data-testid="dispatcher-synthetic-demo-notice"
        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#e6b65e]/45 bg-[#2a210f]/90 px-3.5 py-2 text-[11.5px] leading-snug text-[#ffe1a6]"
      >
        <div className="flex min-w-0 items-start gap-2 sm:items-center">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#ffcf6e] sm:mt-0" aria-hidden="true" />
          <span>
            <strong className="font-bold text-[#fff1cc]">SIMULATED DEMO DATA:</strong> All
            dispatches, missions, crews, maps, and hospital capacities shown here are fictional for
            demonstration only. This is <strong>not</strong> an operational emergency dispatch
            service and is not affiliated with any government or hospital.
          </span>
        </div>
        <Link
          to="/trust"
          className="shrink-0 font-semibold text-[#ffdf99] underline underline-offset-2 hover:text-white"
        >
          Demo info
        </Link>
      </div>
    );
  }

  return (
    <div
      role="note"
      data-testid="public-synthetic-demo-notice"
      className="border-b border-[#e5c073]/35 bg-[#1b160b] px-4 py-1.5 text-center text-[11.5px] leading-snug text-[#f6e4b8]"
    >
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-center gap-x-2 gap-y-0.5">
        <span className="inline-flex items-center gap-1.5">
          <Info className="h-3.5 w-3.5 shrink-0 text-[#ffcf6e]" aria-hidden="true" />
          <span>
            <strong className="font-bold text-[#fff2cf]">Synthetic Demo Prototype:</strong> Fictional
            data &amp; <span className="font-mono text-[10.5px]">.test</span> accounts only. Not an
            operational emergency service and not affiliated with any government or hospital.
          </span>
        </span>
        <Link
          to="/trust"
          className="font-semibold text-[#ffdf99] underline underline-offset-2 hover:text-white"
        >
          About this demo
        </Link>
      </div>
    </div>
  );
}
