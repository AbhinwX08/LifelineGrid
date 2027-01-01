import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  Eye,
  EyeOff,
  KeyRound,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { LifelineLogo } from '../components/brand/LifelineLogo';
import { FacilityExterior3DViewer } from '../components/hospital/FacilityExterior3DViewer';
import { useAuth } from '../context/AuthContext';
import {
  fetchHospitalDirectoryItemApi,
  type HospitalDirectoryItemDto,
} from '../services/hospital-directory.service';
import { apiGet, ApiClientError } from '../services/http-client';

export function HospitalFacilitySignupPage() {
  const { facilityCode = '' } = useParams<{ facilityCode: string }>();
  const navigate = useNavigate();
  const { login, demoLogin } = useAuth();

  const [hospital, setHospital] = useState<HospitalDirectoryItemDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState<string | null>(null);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [oneClickDemoSupported, setOneClickDemoSupported] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setLoadErr(null);

    Promise.all([
      fetchHospitalDirectoryItemApi(facilityCode, controller.signal),
      apiGet<{ oneClickDemoLoginSupported?: boolean }>('/auth/demo-mode', controller.signal).catch(
        () => ({ data: { oneClickDemoLoginSupported: false } })
      ),
    ])
      .then(([itemRes, demoRes]) => {
        if (controller.signal.aborted) return;
        setHospital(itemRes.hospital);
        if (itemRes.hospital.demoEmail) {
          setEmail(itemRes.hospital.demoEmail);
        }
        setOneClickDemoSupported(Boolean(demoRes.data?.oneClickDemoLoginSupported));
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setLoadErr(err instanceof Error ? err.message : 'Unable to load hospital facility.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [facilityCode]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!hospital || submitting) return;
    setAuthError(null);
    setSubmitting(true);

    try {
      const normalizedEmail = email.trim().toLowerCase();
      let loginRes;
      if (!password && oneClickDemoSupported) {
        loginRes = await demoLogin({
          workspaceType: 'HOSPITAL',
          email: normalizedEmail,
          expectedFacilityCode: hospital.facilityCode,
        });
      } else {
        loginRes = await login(normalizedEmail, password);
      }

      const authUser = loginRes.user;
      if (authUser.activeWorkspace !== 'HOSPITAL') {
        setAuthError('This account is not authorized for the HAVEN Hospital workspace.');
        return;
      }

      const activeOrgId = authUser.activeOrganizationId;
      if (activeOrgId && activeOrgId !== hospital.organizationId) {
        setAuthError(
          `This account belongs to another hospital organization and cannot access ${hospital.name}.`
        );
        return;
      }

      navigate(`/hospital/${encodeURIComponent(hospital.facilityCode)}`, { replace: true });
    } catch (err) {
      if (err instanceof ApiClientError) {
        setAuthError(err.message);
      } else {
        setAuthError('Sign-in failed. Verify your credentials and retry.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#03111d] text-xs text-[#9ebdce]">
        Loading facility sign-in for {facilityCode}…
      </div>
    );
  }

  if (loadErr || !hospital) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#03111d] p-6 text-center text-xs text-[#eaf7fc]">
        <AlertTriangle className="h-8 w-8 text-amber-300" aria-hidden="true" />
        <p className="text-base font-bold">Hospital facility not found</p>
        <p className="text-[#9ebdce]">{loadErr ?? `Unknown facility code: ${facilityCode}`}</p>
        <Link
          to="/hospital/directory"
          className="rounded-xl border border-[#27e8f2]/45 bg-[#08263b] px-4 py-2 font-semibold text-[#7ef2f7]"
        >
          Back to Hospital Directory
        </Link>
      </div>
    );
  }

  const cleanName = hospital.name.replace(/\s*\[DEMO\]/i, '');

  return (
    <div className="min-h-screen bg-[#03111d] text-[#eaf7fc]">
      <header className="border-b border-[#17445b] bg-[#051828]/92 px-4 py-3 sm:px-6">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              to="/hospital/directory"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#1d546e] bg-[#082236] px-2.5 py-1.5 text-xs font-semibold text-[#cde3f0] hover:border-[#27e8f2] hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Directory
            </Link>
            <LifelineLogo size={32} />
            <span className="font-mono text-xs font-bold text-[#27e8f2]">{hospital.facilityCode}</span>
          </div>
          <span className="rounded-full border border-cyan-400/30 bg-cyan-500/10 px-3 py-1 text-[10.5px] font-semibold text-cyan-200">
            Facility-Scoped Sign-In
          </span>
        </div>
      </header>

      <main className="mx-auto grid max-w-6xl gap-6 px-4 py-8 lg:grid-cols-[minmax(0,1fr)_440px] lg:items-center sm:px-6">
        {/* Live 3D Architectural Preview */}
        <FacilityExterior3DViewer
          facilityCode={hospital.facilityCode}
          facilityName={hospital.name}
          operatingStatus={hospital.operatingStatus}
        />

        {/* Facility-Bound Auth Form */}
        <section className="rounded-2xl border border-[#17445b] bg-[#061b2c] p-6 shadow-2xl">
          <div className="flex items-center gap-2 text-[#27e8f2]">
            <Building2 className="h-4 w-4" aria-hidden="true" />
            <span className="font-mono text-[11px] font-bold uppercase tracking-wider">
              {hospital.facilityCode} · HAVEN Workspace
            </span>
          </div>
          <h1 className="mt-2 text-xl font-extrabold text-white">{cleanName}</h1>
          <p className="mt-1 text-xs leading-relaxed text-[#9ebdce]">
            Sign in with the account assigned to this hospital organization. Cross-facility access is strictly blocked on the server.
          </p>

          {hospital.referralsSummary.pending > 0 ? (
            <div className="mt-4 flex items-center gap-2 rounded-xl border border-amber-400/35 bg-amber-500/12 px-3 py-2 text-[11px] font-semibold text-amber-100">
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-amber-300" aria-hidden="true" />
              <span>
                {hospital.referralsSummary.pending} pending incoming referral
                {hospital.referralsSummary.pending === 1 ? '' : 's'} awaiting review in this facility inbox.
              </span>
            </div>
          ) : null}

          {authError ? (
            <div
              role="alert"
              className="mt-4 rounded-xl border border-rose-400/45 bg-rose-500/15 px-3 py-2 text-xs font-semibold text-rose-100"
            >
              {authError}
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div>
              <label htmlFor="hosp-email" className="block text-xs font-semibold text-[#cbe3f0]">
                Facility Account Email
              </label>
              <input
                id="hosp-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#1d546e] bg-[#041522] px-3 py-2.5 text-sm text-white outline-none focus:border-[#27e8f2]"
              />
            </div>

            <div>
              <label htmlFor="hosp-password" className="block text-xs font-semibold text-[#cbe3f0]">
                Password
              </label>
              <div className="relative mt-1">
                <input
                  id="hosp-password"
                  type={showPassword ? 'text' : 'password'}
                  required={!oneClickDemoSupported}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={
                    oneClickDemoSupported
                      ? 'Optional for local demo account (server-verified)'
                      : 'Enter facility password'
                  }
                  className="w-full rounded-xl border border-[#1d546e] bg-[#041522] px-3 py-2.5 pr-10 text-sm text-white placeholder-[#6f93a8] outline-none focus:border-[#27e8f2]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((p) => !p)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer text-[#8db2c6] hover:text-white"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#0e7490] to-[#1d4ed8] px-4 py-2.5 text-sm font-bold text-white shadow-lg transition hover:brightness-110 disabled:opacity-60"
            >
              <KeyRound className="h-4 w-4" aria-hidden="true" />
              <span>{submitting ? 'Signing In…' : `Sign In to ${hospital.facilityCode}`}</span>
            </button>
          </form>

          <p className="mt-4 flex items-center gap-1.5 text-[10.5px] text-[#7ea3b8]">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-cyan-400" aria-hidden="true" />
            Authoritative facility binding enforced server-side via organization membership.
          </p>
        </section>
      </main>
    </div>
  );
}
