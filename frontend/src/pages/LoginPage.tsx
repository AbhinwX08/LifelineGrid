import { AlertTriangle, ArrowRight, Building2, Eye, EyeOff, KeyRound, ShieldAlert } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { ApiClientError } from '../services/http-client';
import { StatusBadge } from '../components/ui/StatusBadge';
import {
  parseWorkspaceParam,
  resolvePostLoginRedirect,
  type PostLoginResolution,
} from '../utils/workspace-context';

const DEMO_REFERENCE_ACCOUNTS = [
  { role: 'Patient / Caller', email: 'patient.kiran@demo.lifeline.test', workspace: '/patient' },
  { role: 'Dispatcher', email: 'dispatch.maya@demo.lifeline.test', workspace: '/dispatcher' },
  { role: 'Ambulance Provider Admin', email: 'provider.admin@demo.lifeline.test', workspace: '/ambulance' },
  { role: 'Ambulance Crew Member', email: 'crew.c3@demo.lifeline.test', workspace: '/ambulance' },
  { role: 'Hospital Admin', email: 'hospital.admin@demo.lifeline.test', workspace: '/hospital' },
  { role: 'Hospital Referral Coordinator', email: 'ed.northgate@demo.lifeline.test', workspace: '/hospital' },
  { role: 'Clinician / Referral Author', email: 'clinician.sanjay@demo.lifeline.test', workspace: '/clinician' },
  { role: 'Platform Admin', email: 'admin@demo.lifeline.test', workspace: '/admin' },
  { role: 'Multi-Role (Selector)', email: 'multi.role@demo.lifeline.test', workspace: '/select-workspace' },
] as const;

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const selectedWorkspace = parseWorkspaceParam(searchParams);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mismatch, setMismatch] = useState<PostLoginResolution | null>(null);

  useEffect(() => {
    setMismatch(null);
  }, [selectedWorkspace?.type]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setMismatch(null);
    setSubmitting(true);

    try {
      const result = await login(email, password);
      const resolution = resolvePostLoginRedirect(result, selectedWorkspace);
      if (resolution.mismatchMessage) {
        setMismatch(resolution);
        return;
      }
      navigate(resolution.targetRoute, { replace: true });
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.code === 'ACCOUNT_PENDING_APPROVAL') {
          navigate('/pending-approval', { replace: true });
          return;
        }
        if (err.code === 'ACCOUNT_SUSPENDED') {
          navigate('/suspended', { replace: true });
          return;
        }
        setError(err.message);
      } else {
        setError('Unable to sign in right now. Verify the backend server is running.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto grid max-w-5xl gap-8 lg:grid-cols-12">
      <section className="min-w-0 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-6 sm:p-8 lg:col-span-5">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge tone="neutral" label="HttpOnly Cookie + CSRF" />
          {selectedWorkspace ? (
            <StatusBadge tone="healthy" label={selectedWorkspace.label} />
          ) : null}
        </div>
        <h1 className="mt-4 text-2xl font-bold text-[var(--color-navy)]">
          {selectedWorkspace ? `Sign in to your ${selectedWorkspace.label}` : 'Sign in to Lifeline Grid'}
        </h1>
        {selectedWorkspace ? (
          <div
            role="note"
            aria-label="Selected workspace context"
            className="mt-3 flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--color-teal)]/35 bg-[var(--color-teal-soft)] p-3 text-xs text-[var(--color-teal-ink)]"
          >
            <Building2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <p className="font-bold">You selected the {selectedWorkspace.label}</p>
              <p className="mt-0.5 leading-relaxed">{selectedWorkspace.description}</p>
              <Link
                to="/login"
                className="mt-1.5 inline-block font-semibold underline underline-offset-2 hover:text-[var(--color-navy)]"
              >
                Use standard sign-in instead
              </Link>
            </div>
          </div>
        ) : null}
        <p className="mt-2 text-sm text-[var(--color-ink-muted)]">
          Your authorized workspace is determined strictly by server-verified memberships and roles.
        </p>

        {mismatch ? (
          <div
            role="alert"
            className="mt-4 space-y-2.5 rounded-[var(--radius-md)] border border-[var(--color-amber)]/50 bg-[var(--color-amber-soft)] p-3.5 text-sm text-[var(--color-amber-ink)]"
          >
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <div>
                <p className="font-bold">{mismatch.mismatchMessage}</p>
                <p className="mt-1 text-xs leading-relaxed">
                  You are signed in with your server-verified account role. Selecting a workspace in the URL cannot grant access to an unauthorized workspace.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => navigate(mismatch.targetRoute, { replace: true })}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-[var(--radius-md)] bg-[var(--color-navy)] px-3 py-2 text-xs font-bold text-white hover:bg-[var(--color-slate)]"
            >
              <span>Continue to your authorized workspace</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label htmlFor="email" className="block text-sm font-bold text-[var(--color-navy)]">
              Work or account email
            </label>
            <input
              id="email"
              type="email"
              autoComplete="username"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@demo.lifeline.test"
              className="mt-1.5 w-full rounded-[var(--radius-md)] border border-[var(--color-border)] bg-white px-3 py-2 text-sm text-[var(--color-ink)]"
            />
          </div>

          <div>
            <label htmlFor="password" className="block text-sm font-bold text-[var(--color-navy)]">
              Password
            </label>
            <div className="relative mt-1.5">
              <input
                id="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-[var(--radius-md)] border border-[var(--color-border)] bg-white px-3 py-2 pr-10 text-sm text-[var(--color-ink)]"
              />
              <button
                type="button"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute inset-y-0 right-0 flex cursor-pointer items-center px-3 text-[var(--color-ink-muted)]"
              >
                {showPassword ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
              </button>
            </div>
          </div>

          {error ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-[var(--radius-md)] border border-[var(--color-coral)]/40 bg-[var(--color-coral-soft)] p-3 text-sm text-[var(--color-coral-ink)]"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          ) : null}

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-[var(--radius-md)] bg-[var(--color-navy)] px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[var(--color-slate)] disabled:opacity-60"
          >
            <KeyRound className="h-4 w-4" aria-hidden="true" />
            <span>{submitting ? 'Authenticating...' : 'Sign In'}</span>
          </button>
        </form>

        <div className="mt-5 flex items-start gap-2 rounded-[var(--radius-md)] border border-[var(--color-amber)]/40 bg-[var(--color-amber-soft)] p-3 text-xs text-[var(--color-amber-ink)]">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            Prototype system only. Not a replacement for contacting official emergency services.
          </span>
        </div>
      </section>

      <section className="min-w-0 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-6 sm:p-8 lg:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold text-[var(--color-navy)]">Local Demo Accounts</h2>
          <StatusBadge tone="warning" label="Development Only" />
        </div>
        <p className="mt-1 text-xs text-[var(--color-ink-muted)]">
          Synthetic local seed accounts created by <code className="font-mono">npm run db:seed</code>.
          Select an email to pre-fill the form. Password is set via <code className="font-mono">DEMO_SEED_PASSWORD</code> (default documented in README).
        </p>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--color-border)] text-[var(--color-ink-muted)]">
                <th className="py-2 pr-3 font-bold">Role / Sub-Role</th>
                <th className="py-2 pr-3 font-bold">Synthetic Email</th>
                <th className="py-2 font-bold">Workspace</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-border)]">
              {DEMO_REFERENCE_ACCOUNTS.map((acct) => (
                <tr key={acct.email} className="hover:bg-[var(--color-offwhite)]">
                  <td className="py-2.5 pr-3 font-medium text-[var(--color-ink)]">{acct.role}</td>
                  <td className="py-2.5 pr-3">
                    <button
                      type="button"
                      onClick={() => setEmail(acct.email)}
                      className="cursor-pointer font-mono text-[11px] text-[var(--color-teal-ink)] underline-offset-2 hover:underline"
                    >
                      {acct.email}
                    </button>
                  </td>
                  <td className="py-2.5 font-mono text-[11px] text-[var(--color-ink-muted)]">
                    {acct.workspace}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
