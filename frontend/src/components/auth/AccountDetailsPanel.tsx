import {
  ArrowRight,
  Briefcase,
  Check,
  CheckCircle2,
  Mail,
  ShieldCheck,
} from 'lucide-react';
import type { DemoAccountEntry } from '../../config/demo-accounts';
import type { RoleVisualConfig } from './role-mascot-config';

interface AccountDetailsPanelProps {
  account: DemoAccountEntry;
  visual: RoleVisualConfig;
  isPopulatedInForm: boolean;
  isOpening?: boolean;
  oneClickDemoSupported?: boolean;
  isAuthorizedSession?: boolean;
  demoQuickFillEnabled?: boolean;
  onUseAccount: (account: DemoAccountEntry) => void;
}

export function AccountDetailsPanel({
  account,
  visual,
  isPopulatedInForm,
  isOpening = false,
  oneClickDemoSupported = false,
  isAuthorizedSession = false,
  demoQuickFillEnabled = true,
  onUseAccount,
}: AccountDetailsPanelProps) {
  return (
    <div
      aria-live="polite"
      className="rounded-2xl border border-[#e2dcf0] bg-white/90 p-3.5 shadow-[0_10px_24px_-18px_rgba(32,36,58,0.22)] transition-[border-color,box-shadow] duration-200 sm:p-4"
    >
      <div className="flex flex-col gap-3">
        {/* Top Row — Visual Identity + Action CTA */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <img
              src={visual.mascot3dSrc ?? visual.mascotSrc}
              alt={visual.mascotAlt}
              width={54}
              height={54}
              onError={(e) => {
                if (e.currentTarget.src.endsWith(visual.mascotSrc)) return;
                e.currentTarget.src = visual.mascotSrc;
              }}
              className={`h-[54px] w-[54px] shrink-0 rounded-full border-2 border-white shadow-sm ${
                visual.mascot3dSrc ? 'bg-[#eef5fd] object-contain p-0.5' : 'object-cover'
              }`}
            />
            <div className="min-w-0">
              <span className="inline-flex items-center gap-1 rounded-full bg-[#dff5ed] px-2 py-0.5 text-[10px] font-bold text-[#0e6b54]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#10b981]" aria-hidden="true" />
                {isAuthorizedSession
                  ? 'Authorized Session'
                  : oneClickDemoSupported
                    ? 'One-Click Demo Ready'
                    : isPopulatedInForm
                      ? 'Email Filled — Enter Password'
                      : 'Selected Workspace'}
              </span>
              <h3 className="mt-0.5 truncate text-sm font-bold text-[#20243a] sm:text-base">
                {account.roleLabel}
              </h3>
              <p className="truncate text-[11px] text-[#697083]">{account.organizationHint}</p>
            </div>
          </div>

          <button
            type="button"
            disabled={isOpening}
            onClick={() => onUseAccount(account)}
            className="inline-flex min-h-[38px] shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-4 py-2 text-xs font-bold text-white shadow-sm transition-[filter,transform] duration-150 hover:brightness-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7652c8] focus-visible:ring-offset-2 disabled:opacity-60"
            style={{ backgroundColor: visual.ctaBg }}
          >
            {isOpening ? (
              <span>Opening Dashboard…</span>
            ) : isAuthorizedSession || oneClickDemoSupported ? (
              <>
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Open Dashboard</span>
              </>
            ) : isPopulatedInForm ? (
              <>
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Focus Password Field</span>
              </>
            ) : demoQuickFillEnabled ? (
              <>
                <span>Fill Demo Email</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </>
            ) : (
              <>
                <span>Sign In Required</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </>
            )}
          </button>
        </div>

        {/* Bottom Row — Verified Account Metadata + Key Features */}
        <div className="grid gap-3 border-t border-[#e8e4f0] pt-3 sm:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] sm:items-start">
          <dl className="space-y-1 text-[11px]">
            <div className="flex items-center gap-2">
              <Mail className="h-3.5 w-3.5 shrink-0 text-[#7652c8]" aria-hidden="true" />
              <dt className="sr-only">Email</dt>
              <dd className="truncate font-mono font-semibold text-[#20243a]">{account.email}</dd>
            </div>
            <div className="flex items-center gap-2">
              <Briefcase className="h-3.5 w-3.5 shrink-0 text-[#278f83]" aria-hidden="true" />
              <dt className="sr-only">Workspace</dt>
              <dd className="truncate text-[#697083]">
                Workspace:{' '}
                <span className="font-semibold text-[#20243a]">{visual.badgeLabel}</span>
              </dd>
            </div>
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#278f83]" aria-hidden="true" />
              <dt className="sr-only">Route</dt>
              <dd className="text-[#697083]">
                Route:{' '}
                <code className="rounded bg-[#f0edfa] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#50359a]">
                  {account.route}
                </code>
              </dd>
            </div>
          </dl>

          <div className="border-t border-[#e8e4f0] pt-2.5 sm:border-l sm:border-t-0 sm:pl-3 sm:pt-0">
            <p className="text-[10.5px] font-bold text-[#20243a]">Key Features</p>
            <ul className="mt-1 space-y-0.5">
              {visual.capabilities.map((cap) => (
                <li
                  key={cap}
                  className="flex items-center gap-1.5 text-[11px] font-medium text-[#4a5165]"
                >
                  <span
                    className="flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full"
                    style={{ backgroundColor: visual.checkBg, color: visual.checkText }}
                  >
                    <Check className="h-2.5 w-2.5" aria-hidden="true" />
                  </span>
                  <span>{cap}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
