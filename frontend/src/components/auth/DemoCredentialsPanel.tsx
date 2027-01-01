import { Check, Copy, LogIn, ShieldAlert } from 'lucide-react';
import { useState } from 'react';
import { DEMO_ACCOUNTS_CATALOG, type DemoAccountEntry } from '../../config/demo-accounts';

const ROLE_PERMISSIONS_SUMMARY: Readonly<Record<string, string>> = {
  PATIENT: 'Submit emergency requests, track own missions, share family status tokens.',
  DISPATCHER: 'Manage incident queue, 8-gate ambulance allocation, Coverage Guard & map.',
  AMBULANCE: 'Vehicle-bound RELAY cockpit, shift check-in, mission transitions & handover.',
  HOSPITAL: 'Incoming referral queue, accept/decline/clarify, bed ledger & handover ack.',
  CLINICIAN: 'Review affiliated referral packets, clinical notes, encounters & coordination.',
  ADMIN: 'Command Centre KPIs, governance, audit export, case timeline & event health.',
};

interface DemoCredentialsPanelProps {
  visible: boolean;
  oneClickDemoSupported: boolean;
  openingEmail: string | null;
  onFillCredentials: (email: string, password: string) => void;
  onQuickLogin: (account: DemoAccountEntry) => void;
}

/**
 * Transparent DEMO LOGIN CREDENTIALS card for synthetic demo deployments.
 *
 * Security boundaries:
 * - Never displays database passwords, JWT secrets, API keys, SMTP, or real credentials.
 * - Reads optional demo password strictly from public build-time `VITE_DEMO_DISPLAY_PASSWORD`
 *   so no secret is hardcoded inside `demo-accounts.ts`.
 * - Clearly labelled synthetic demonstration only — unsuitable for production use.
 */
export function DemoCredentialsPanel({
  visible,
  oneClickDemoSupported,
  openingEmail,
  onFillCredentials,
  onQuickLogin,
}: DemoCredentialsPanelProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const displayPassword = (import.meta.env.VITE_DEMO_DISPLAY_PASSWORD || '').trim();
  const primaryAccounts = DEMO_ACCOUNTS_CATALOG.filter((a) => a.isPrimary);

  if (!visible) return null;

  async function handleCopy(key: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1500);
    } catch {
      // Clipboard API unavailable — leave text selectable
    }
  }

  return (
    <section
      aria-label="Demo Login Credentials"
      data-testid="demo-credentials-panel"
      className="mt-6 w-full rounded-2xl border border-[#ddd6ee] bg-[#f8f6fc] p-4 text-left"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xs font-extrabold uppercase tracking-[0.12em] text-[#3f2b7a]">
          DEMO LOGIN CREDENTIALS
        </h2>
        <span className="rounded-full border border-[#c9bcec] bg-white px-2 py-0.5 font-mono text-[10px] font-bold text-[#4d3596]">
          6 Demo Roles
        </span>
      </div>

      <div className="mt-2.5 flex items-start gap-2 rounded-xl border border-[#e3b56c]/50 bg-[#fff8ea] px-3 py-2 text-[11px] leading-snug text-[#7c4a03]">
        <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>
          Synthetic demonstration accounts only — unsuitable for real production or clinical use.
          {displayPassword
            ? ' Click Copy or use one-click demo login below.'
            : ' Enter your environment DEMO_SEED_PASSWORD to sign in with password.'}
        </span>
      </div>

      <div className="mt-3 space-y-2">
        {primaryAccounts.map((account) => {
          const emailKey = `email:${account.email}`;
          const pwdKey = `pwd:${account.email}`;
          const isOpening = openingEmail === account.email;
          return (
            <div
              key={account.email}
              className="rounded-xl border border-[#e4dff2] bg-white p-3 text-xs shadow-2xs"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="font-bold text-[#20243a]">{account.roleLabel}</p>
                    <span className="rounded bg-[#f0ebf9] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#4d3596]">
                      {account.workspace === 'AMBULANCE' && account.isPrimary
                        ? '/relay/fleet'
                        : account.workspace === 'HOSPITAL' && account.isPrimary
                          ? '/hospital/directory'
                          : account.route}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] leading-snug text-[#5e6478]">
                    {ROLE_PERMISSIONS_SUMMARY[account.workspace] ?? account.organizationHint}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={Boolean(openingEmail)}
                  onClick={() => {
                    if (oneClickDemoSupported) {
                      onQuickLogin(account);
                    } else {
                      onFillCredentials(account.email, displayPassword);
                    }
                  }}
                  className="inline-flex shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-full bg-[#4d3596] px-3 py-1.5 text-[11px] font-bold text-white transition hover:bg-[#3e297d] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <LogIn className="h-3 w-3" aria-hidden="true" />
                  <span>
                    {isOpening
                      ? 'Opening…'
                      : oneClickDemoSupported
                        ? 'Demo Login'
                        : 'Fill Login'}
                  </span>
                </button>
              </div>

              <div className="mt-2.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2 rounded-lg border border-[#ece8f5] bg-[#faf9fd] px-2.5 py-1.5">
                  <div className="min-w-0">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-[#6f7488]">
                      Username
                    </p>
                    <p className="break-all font-mono text-[11.5px] font-medium text-[#1f2438]">
                      {account.email}
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label={`Copy username for ${account.roleLabel}`}
                    onClick={() => void handleCopy(emailKey, account.email)}
                    className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded border border-[#d9d2ec] bg-white px-2 py-1 text-[10.5px] font-semibold text-[#3f2b7a] hover:bg-[#f2eefb]"
                  >
                    {copiedKey === emailKey ? (
                      <Check className="h-3 w-3 text-[#066c5f]" aria-hidden="true" />
                    ) : (
                      <Copy className="h-3 w-3" aria-hidden="true" />
                    )}
                    <span>{copiedKey === emailKey ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2 rounded-lg border border-[#ece8f5] bg-[#faf9fd] px-2.5 py-1.5">
                  <div className="min-w-0">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-[#6f7488]">
                      Demo Password
                    </p>
                    <p className="break-all font-mono text-[11.5px] font-medium text-[#1f2438]">
                      {displayPassword || 'Configured via DEMO_SEED_PASSWORD'}
                    </p>
                  </div>
                  {displayPassword ? (
                    <button
                      type="button"
                      aria-label={`Copy demo password for ${account.roleLabel}`}
                      onClick={() => void handleCopy(pwdKey, displayPassword)}
                      className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded border border-[#d9d2ec] bg-white px-2 py-1 text-[10.5px] font-semibold text-[#3f2b7a] hover:bg-[#f2eefb]"
                    >
                      {copiedKey === pwdKey ? (
                        <Check className="h-3 w-3 text-[#066c5f]" aria-hidden="true" />
                      ) : (
                        <Copy className="h-3 w-3" aria-hidden="true" />
                      )}
                      <span>{copiedKey === pwdKey ? 'Copied' : 'Copy'}</span>
                    </button>
                  ) : null}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
