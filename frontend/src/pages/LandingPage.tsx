import {
  Activity,
  AlertCircle,
  ArrowRight,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Database,
  Eye,
  GitBranch,
  Link2,
  PhoneCall,
  Radio,
  Route,
  Server,
  ShieldCheck,
  Stethoscope,
  Truck,
  UserRound,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { HeroNetworkIllustration } from '../components/public/HeroNetworkIllustration';
import { OrganicWaveDivider } from '../components/public/OrganicWaveDivider';
import { LoadingState } from '../components/ui/LoadingState';
import { StatusBadge, type BadgeTone } from '../components/ui/StatusBadge';
import { clientEnv } from '../config/env';
import { fetchReadiness } from '../services/health.service';
import type { ReadinessData } from '../types/api';

const HERO_HIGHLIGHTS = [
  {
    icon: Link2,
    title: 'Connected Coordination',
    body: 'One platform connecting the emergency response.',
  },
  {
    icon: Eye,
    title: 'Operational Visibility',
    body: 'Mission progress and critical decisions made visible.',
  },
  {
    icon: ShieldCheck,
    title: 'Evidence-Based Trust',
    body: 'Transparent verification and auditable activity.',
  },
] as const;

const WORKSPACES = [
  {
    to: '/patient',
    name: 'Patients',
    icon: UserRound,
    summary: 'Simple emergency intake, request tracking, and accepted receiving hospital status.',
    highlight: 'Minimum necessary info',
    wide: false,
  },
  {
    to: '/dispatcher',
    name: 'Dispatchers',
    icon: Radio,
    summary: 'Tricity Command Centre, eligibility-first recommendations, Coverage Guard, and interactive 2D ops map.',
    highlight: 'Human dispatch authority',
    wide: true,
  },
  {
    to: '/ambulance',
    name: 'Ambulance Crews',
    icon: Truck,
    summary: 'One-tap shift check-ins, incoming assignments, escalations, and journey updates.',
    highlight: 'Mobile-first ops',
    wide: true,
  },
  {
    to: '/hospital',
    name: 'Hospitals',
    icon: Building2,
    summary: 'Incoming referral queue, separate capacity confirmation, clarification loops, and handover acknowledgement.',
    highlight: 'No silent acceptance',
    wide: false,
  },
  {
    to: '/clinician',
    name: 'Clinicians',
    icon: Stethoscope,
    summary: 'Author, review, and version referral packets within strictly authorized clinical scope.',
    highlight: 'Clear provenance',
    wide: false,
  },
  {
    to: '/admin',
    name: 'Administrators',
    icon: ShieldCheck,
    summary: 'Organization verification, TRUSTNET oversight, append-only audit search, and service health.',
    highlight: 'Tenant governance',
    wide: false,
  },
] as const;

const STEPS = [
  { num: '01', title: 'Emergency intake', detail: 'Short landmark-aware intake with prominent 112/108 notices.' },
  { num: '02', title: 'Dispatch coordination', detail: 'Eligibility gates run before ETA ranking; dispatcher approves.' },
  { num: '03', title: 'Hospital referral', detail: 'Structured referral sent with explicit acceptance or decline.' },
  { num: '04', title: 'Mission tracking', detail: 'SSE live stream with backoff and polling fallback.' },
  { num: '05', title: 'Patient handover', detail: 'Completed only after explicit hospital acknowledgement.' },
] as const;

const TRUSTNET_STATES = [
  { tone: 'verified' as const, label: 'VERIFIED_CURRENT', desc: 'Backed by accepted evidence within its valid expiry window.' },
  { tone: 'pending' as const, label: 'REPORTED', desc: 'Claim submitted by an identified source, awaiting verification.' },
  { tone: 'stale' as const, label: 'STALE', desc: 'Previous verification exceeded validity; re-check required.' },
  { tone: 'unavailable' as const, label: 'UNKNOWN', desc: 'Insufficient evidence to establish current operational truth.' },
  { tone: 'critical' as const, label: 'SUSPENDED', desc: 'Restricted from dispatch until authorized release completes.' },
];

type HealthState =
  | { state: 'loading' }
  | { state: 'loaded'; data: ReadinessData }
  | { state: 'error'; message: string };

export function LandingPage() {
  const [health, setHealth] = useState<HealthState>({ state: 'loading' });

  useEffect(() => {
    const controller = new AbortController();
    fetchReadiness(controller.signal)
      .then((data) => setHealth({ state: 'loaded', data }))
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setHealth({
          state: 'error',
          message: error instanceof Error ? error.message : 'Unable to reach backend API server.',
        });
      });
    return () => controller.abort();
  }, []);

  const apiBadge = (): { tone: BadgeTone; label: string } => {
    if (health.state === 'loading') return { tone: 'unavailable', label: 'Checking API' };
    if (health.state === 'error') return { tone: 'critical', label: 'API Unreachable' };
    if (health.data.status === 'ready') return { tone: 'verified', label: 'Ready (DB Connected)' };
    if (health.data.status === 'foundation_only') return { tone: 'verified', label: 'Online' };
    return { tone: 'warning', label: 'Degraded (No PostGIS)' };
  };

  const dbBadge = (): { tone: BadgeTone; label: string } => {
    if (health.state !== 'loaded') return { tone: 'unavailable', label: 'Checking' };
    if (health.data.database.status === 'connected' && health.data.database.postgisAvailable) {
      return { tone: 'verified', label: 'Connected + PostGIS' };
    }
    if (health.data.database.status === 'connected') {
      return { tone: 'warning', label: 'PGlite (No PostGIS)' };
    }
    return { tone: 'critical', label: 'Disconnected' };
  };

  return (
    <div className="lg-fade-in">
      {/* SECTION A: Reference-Inspired Pale-Aqua Hero */}
      <section
        className="relative overflow-hidden"
        style={{
          background:
            'radial-gradient(circle at 76% 38%, #D9F2F1 0%, #EAF8F7 44%, #F7FCFB 100%)',
        }}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 -top-28 h-[460px] w-[460px] rounded-full bg-[#23C7B7]/12"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-24 bottom-24 h-[300px] w-[300px] rounded-full bg-[#00A99D]/8"
        />

        <div className="relative z-10 mx-auto max-w-7xl px-4 pb-8 pt-10 sm:px-6 sm:pt-14 lg:px-10 lg:pt-16">
          <div className="grid items-center gap-10 lg:grid-cols-12 lg:gap-6">
            {/* Left Column (~50% — balanced 3-line headline lock) */}
            <div className="lg:col-span-6">
              <span className="inline-flex items-center gap-2 rounded-full border border-[#00A99D]/25 bg-[#DDF5F1] px-3 py-1 font-mono text-[11px] font-medium text-[#077D73]">
                <Activity className="h-3.5 w-3.5" aria-hidden="true" />
                Connected Network · Synthetic Demo
              </span>

              <h1 className="type-hero mt-5 text-[var(--brand-navy)]">
                A Smarter
                <br />
                <span className="text-[#00A99D]">Emergency</span>
                <br />
                <span className="sm:whitespace-nowrap">Response Network</span>
              </h1>

              <p className="type-hero-sub mt-5 max-w-[460px] text-[var(--text-secondary)]">
                From the first alert to final handover — all in one connected emergency-response
                platform.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3.5">
                <Link
                  to="/intake"
                  className="inline-flex items-center gap-2 rounded-[10px] bg-[#077D73] px-6 py-3.5 text-[15px] font-semibold text-white no-underline shadow-[0_8px_22px_rgba(7,125,115,0.22)] transition-all hover:-translate-y-0.5 hover:bg-[#06645c]"
                >
                  <span>Get Started</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <a
                  href="#how-it-works"
                  className="inline-flex items-center gap-2 rounded-[10px] border-[1.5px] border-[#00A99D] bg-white/90 px-6 py-3.5 text-[15px] font-semibold text-[var(--brand-navy)] no-underline transition-colors hover:bg-[#DDF5F1]"
                >
                  Explore Features
                </a>
              </div>
            </div>

            {/* Right Column (~50%) */}
            <div className="lg:col-span-6">
              <HeroNetworkIllustration />
            </div>
          </div>

          {/* Supporting Highlights Row */}
          <div className="mt-12 grid gap-6 border-t border-[#00A99D]/18 pt-8 sm:grid-cols-3 lg:mt-14">
            {HERO_HIGHLIGHTS.map(({ icon: Icon, title, body }) => (
              <div key={title} className="flex items-start gap-3.5">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] border border-[var(--border-default)] bg-white text-[#077D73] shadow-[var(--shadow-xs)]">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="font-display text-[16px] font-bold text-[var(--brand-navy)]">
                    {title}
                  </h2>
                  <p className="mt-0.5 text-[14px] leading-snug text-[var(--text-secondary)]">
                    {body}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <OrganicWaveDivider fill="#FFFFFF" accentOpacity={0.12} />
      </section>

      {/* Official Emergency Notice Strip */}
      <section
        id="emergency-notice"
        aria-label="Official emergency telephone numbers"
        className="border-b border-[var(--border-default)] bg-white"
      >
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-4 text-xs sm:px-6 lg:px-10">
          <span className="flex items-center gap-2 font-medium text-[var(--text-secondary)]">
            <PhoneCall className="h-4 w-4 shrink-0 text-[#B42332]" aria-hidden="true" />
            In a real medical emergency, do not wait for this prototype — call official emergency
            services immediately:
          </span>
          <div className="flex flex-wrap items-center gap-2.5 font-mono font-semibold">
            <a
              href="tel:112"
              className="rounded-[8px] bg-[#B42332] px-3.5 py-1.5 text-white no-underline hover:bg-[#961b28]"
            >
              Call 112 (National)
            </a>
            <a
              href="tel:108"
              className="rounded-[8px] border border-[#B42332] px-3.5 py-1.5 text-[#B42332] no-underline hover:bg-[#FCE8E9]"
            >
              Call 108 (Ambulance)
            </a>
          </div>
        </div>
      </section>

      {/* SECTION B: The Emergency Coordination Challenge */}
      <section id="challenge" className="bg-white py-16 lg:py-20">
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 sm:px-6 lg:grid-cols-12 lg:px-10">
          <div className="lg:col-span-6">
            <p className="font-mono text-[11px] font-semibold tracking-wider text-[#077D73] uppercase">
              The Challenge
            </p>
            <h2 className="mt-2 font-display text-[30px] font-bold leading-tight text-[var(--brand-navy)] sm:text-[38px]">
              Emergency response needs more than individual systems.
            </h2>
            <p className="mt-4 text-[16px] leading-relaxed text-[var(--text-secondary)]">
              Patients, dispatchers, ambulance crews, hospitals, and clinicians often operate inside
              separate tools with partial context. When readiness is stale or a hospital referral is
              unconfirmed, critical handoffs become guesswork.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:col-span-6">
            {[
              { icon: AlertCircle, title: 'Fragmented updates', text: 'Separate systems hide whether a unit actually accepted or a hospital confirmed.' },
              { icon: Clock, title: 'Unverified readiness', text: 'Nearest GPS pin does not guarantee stocked equipment or an active crew shift.' },
              { icon: GitBranch, title: 'Lost referral history', text: 'Declined or redirected destinations must stay traceable across one mission.' },
              { icon: ClipboardCheck, title: 'Unclear handovers', text: 'Vehicle arrival does not mean a receiving hospital has acknowledged care.' },
            ].map(({ icon: Icon, title, text }) => (
              <div
                key={title}
                className="rounded-[12px] border border-[var(--border-default)] bg-[#F7F8F5] p-5"
              >
                <Icon className="h-5 w-5 text-[#077D73]" aria-hidden="true" />
                <h3 className="mt-3 font-display text-[17px] font-bold text-[var(--brand-navy)]">
                  {title}
                </h3>
                <p className="mt-1 text-[14px] leading-relaxed text-[var(--text-secondary)]">
                  {text}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* SECTION C: One Connected Response Network */}
      <section
        id="connected-network"
        className="border-y border-[var(--border-default)] bg-[#EAF8F7] py-16 lg:py-20"
      >
        <div className="mx-auto max-w-7xl px-4 text-center sm:px-6 lg:px-10">
          <p className="font-mono text-[11px] font-semibold tracking-wider text-[#077D73] uppercase">
            One Care Mission
          </p>
          <h2 className="mx-auto mt-2 max-w-3xl font-display text-[30px] font-bold leading-tight text-[var(--brand-navy)] sm:text-[40px]">
            Every participant connected. Every critical handoff visible.
          </h2>
          <p className="mx-auto mt-4 max-w-2xl text-[17px] leading-relaxed text-[var(--text-secondary)]">
            Every alert creates one canonical Care Mission. Multiple organizations coordinate over
            the same auditable record — with strict role-scoped access and zero silent overwrites.
          </p>

          <div className="mx-auto mt-10 grid max-w-4xl gap-3 sm:grid-cols-3">
            {[
              { code: '01', title: 'Single Mission ID', desc: 'One canonical identifier links intake, fleet, referrals, and handover.' },
              { code: '02', title: 'Tenant-Safe Access', desc: 'Each organization sees strictly the records authorized for its role.' },
              { code: '03', title: 'Append-Only Events', desc: 'Historical decisions, declines, and escalations stay permanently auditable.' },
            ].map((item) => (
              <div
                key={item.code}
                className="rounded-[12px] border border-[#00A99D]/20 bg-white p-6 text-left shadow-[var(--shadow-xs)]"
              >
                <span className="font-mono text-xs font-semibold text-[#077D73]">
                  PRINCIPLE {item.code}
                </span>
                <h3 className="mt-2 font-display text-[18px] font-bold text-[var(--brand-navy)]">
                  {item.title}
                </h3>
                <p className="mt-1.5 text-[14px] leading-relaxed text-[var(--text-secondary)]">
                  {item.desc}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* SECTION D: Six Role-Based Workspaces (Varied Grid) */}
      <section className="bg-white py-16 lg:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-10">
          <div className="max-w-2xl">
            <p className="font-mono text-[11px] font-semibold tracking-wider text-[#077D73] uppercase">
              Role-Scoped Access
            </p>
            <h2 className="mt-2 font-display text-[30px] font-bold leading-tight text-[var(--brand-navy)] sm:text-[40px]">
              One platform. Six connected workspaces.
            </h2>
          </div>

          <div className="mt-10 grid gap-4 md:grid-cols-3">
            {WORKSPACES.map(({ to, name, icon: Icon, summary, highlight, wide }) => (
              <Link
                key={to}
                to={to}
                className={`group flex flex-col justify-between rounded-[14px] border border-[var(--border-default)] p-6 no-underline transition-all hover:-translate-y-0.5 hover:border-[#00A99D] hover:shadow-[var(--shadow-sm)] ${
                  wide ? 'bg-[#F7F8F5] md:col-span-2' : 'bg-white'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex h-10 w-10 items-center justify-center rounded-[10px] bg-[#DDF5F1] text-[#077D73]">
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <span className="font-mono text-[11px] font-medium text-[var(--text-muted)]">
                      {highlight}
                    </span>
                  </div>
                  <h3 className="mt-4 font-display text-[21px] font-bold text-[var(--brand-navy)]">
                    {name}
                  </h3>
                  <p className="mt-2 max-w-xl text-[15px] leading-relaxed text-[var(--text-secondary)]">
                    {summary}
                  </p>
                </div>
                <span className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-[#077D73] group-hover:gap-2">
                  <span>Open {name}</span>
                  <ArrowRight className="h-4 w-4 transition-all" aria-hidden="true" />
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* SECTION E: How Lifeline Grid Works (5-Step Horizontal Process) */}
      <section
        id="how-it-works"
        className="border-y border-[var(--border-default)] bg-[#F7F8F5] py-16 lg:py-20"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-10">
          <div className="max-w-2xl">
            <p className="font-mono text-[11px] font-semibold tracking-wider text-[#077D73] uppercase">
              Workflow
            </p>
            <h2 className="mt-2 font-display text-[30px] font-bold leading-tight text-[var(--brand-navy)] sm:text-[40px]">
              From first alert to final handover.
            </h2>
          </div>

          <ol className="mt-10 grid gap-4 md:grid-cols-5">
            {STEPS.map((s) => (
              <li
                key={s.num}
                className="relative rounded-[12px] border border-[var(--border-default)] bg-white p-5 shadow-[var(--shadow-xs)]"
              >
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#077D73] font-mono text-xs font-semibold text-white">
                  {s.num}
                </span>
                <h3 className="mt-4 font-display text-[17px] font-bold text-[var(--brand-navy)]">
                  {s.title}
                </h3>
                <p className="mt-1.5 text-[13.5px] leading-relaxed text-[var(--text-secondary)]">
                  {s.detail}
                </p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* SECTIONS F & G: Ambulance Readiness + Hospital Coordination */}
      <section className="bg-white py-16 lg:py-20">
        <div className="mx-auto max-w-7xl space-y-16 px-4 sm:px-6 lg:px-10">
          <div id="ambulance-coordination" className="grid items-center gap-10 lg:grid-cols-2">
            <div>
              <p className="font-mono text-[11px] font-semibold tracking-wider text-[#077D73] uppercase">
                Eligibility-First Coordination
              </p>
              <h2 className="mt-2 font-display text-[28px] font-bold leading-tight text-[var(--brand-navy)] sm:text-[36px]">
                Readiness that can be seen. Coordination that can be trusted.
              </h2>
              <p className="mt-4 text-[16px] leading-relaxed text-[var(--text-secondary)]">
                A low ETA never overrides failed mandatory eligibility checks. Lifeline Grid
                excludes unready or suspended ambulances transparently and alerts dispatchers about
                District Coverage Guard reserve impacts before assignment.
              </p>
            </div>
            <div className="rounded-[16px] border border-[var(--border-default)] bg-[#F7F8F5] p-6">
              <p className="mb-3 font-mono text-[11px] font-medium text-[var(--text-muted)] uppercase">
                Illustrative Concept · Synthetic Example (Not Live Data)
              </p>
              <div className="space-y-2.5 text-sm">
                <div className="flex items-center justify-between rounded-[10px] border border-[#066C5F]/25 bg-white px-4 py-3">
                  <div>
                    <p className="font-mono text-xs font-semibold text-[var(--brand-navy)]">UNIT-DEMO-A</p>
                    <p className="text-xs text-[var(--text-secondary)]">All gates passed · SIMULATED ETA</p>
                  </div>
                  <StatusBadge tone="verified" label="ELIGIBLE" />
                </div>
                <div className="flex items-center justify-between rounded-[10px] border border-[#9A5700]/25 bg-white px-4 py-3">
                  <div>
                    <p className="font-mono text-xs font-semibold text-[var(--brand-navy)]">UNIT-DEMO-B</p>
                    <p className="text-xs text-[var(--text-secondary)]">Shift check expired · Excluded</p>
                  </div>
                  <StatusBadge tone="stale" label="STALE" />
                </div>
                <div className="flex items-center justify-between rounded-[10px] border border-[#B42332]/25 bg-white px-4 py-3">
                  <div>
                    <p className="font-mono text-xs font-semibold text-[var(--brand-navy)]">UNIT-DEMO-C</p>
                    <p className="text-xs text-[var(--text-secondary)]">Suspended · Override blocked</p>
                  </div>
                  <StatusBadge tone="critical" label="SUSPENDED" />
                </div>
              </div>
            </div>
          </div>

          <div id="hospital-coordination" className="grid items-center gap-10 lg:grid-cols-2">
            <div className="order-2 rounded-[16px] border border-[var(--border-default)] bg-[#EAF8F7] p-6 lg:order-1">
              <p className="mb-3 font-mono text-[11px] font-medium text-[#077D73] uppercase">
                Explicit Referral Outcomes (Concept Preview)
              </p>
              <div className="flex flex-wrap gap-2.5">
                <StatusBadge tone="pending" label="PENDING" />
                <StatusBadge tone="verified" label="ACCEPTED" />
                <StatusBadge tone="critical" label="DECLINED" />
                <StatusBadge tone="warning" label="NEEDS_CLARIFICATION" />
                <StatusBadge tone="unavailable" label="CAPACITY_UNCONFIRMED" />
              </div>
              <p className="mt-4 text-xs leading-relaxed text-[var(--text-secondary)]">
                Sending a referral is never displayed as acceptance. Hospital capability evidence
                and live capacity confirmation remain separate, auditable facts.
              </p>
            </div>
            <div className="order-1 lg:order-2">
              <p className="font-mono text-[11px] font-semibold tracking-wider text-[#077D73] uppercase">
                Closed-Loop Hospital Referrals
              </p>
              <h2 className="mt-2 font-display text-[28px] font-bold leading-tight text-[var(--brand-navy)] sm:text-[36px]">
                A clearer picture of every incoming referral.
              </h2>
              <p className="mt-4 text-[16px] leading-relaxed text-[var(--text-secondary)]">
                Receiving hospitals explicitly accept, decline with a structured reason, or request
                clarification. Every prior referral stays permanently visible inside the mission
                history.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION H: TRUSTNET */}
      <section
        id="trustnet"
        className="border-y border-[var(--border-default)] bg-[#F7F8F5] py-16 lg:py-20"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-10">
          <div className="max-w-2xl">
            <p className="font-mono text-[11px] font-semibold tracking-wider text-[#077D73] uppercase">
              TRUSTNET Evidence Passport
            </p>
            <h2 className="mt-2 font-display text-[30px] font-bold leading-tight text-[var(--brand-navy)] sm:text-[40px]">
              Trust built on evidence, not assumptions.
            </h2>
            <p className="mt-3 text-[16px] text-[var(--text-secondary)]">
              Not an AI score or popularity rating — five explicit evidence truth states backed by
              source, verifier, and expiry provenance.
            </p>
          </div>
          <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {TRUSTNET_STATES.map((s) => (
              <div
                key={s.label}
                className="rounded-[12px] border border-[var(--border-default)] bg-white p-4"
              >
                <StatusBadge tone={s.tone} label={s.label} />
                <p className="mt-3 text-[13px] leading-relaxed text-[var(--text-secondary)]">
                  {s.desc}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* SECTION I: Mission Visibility + Live Platform Health */}
      <section id="mission-visibility" className="bg-white py-16 lg:py-20">
        <div className="mx-auto max-w-7xl space-y-12 px-4 sm:px-6 lg:px-10">
          <div className="grid items-center gap-10 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <p className="font-mono text-[11px] font-semibold tracking-wider text-[#077D73] uppercase">
                Audit &amp; Continuity
              </p>
              <h2 className="mt-2 font-display text-[28px] font-bold leading-tight text-[var(--brand-navy)] sm:text-[36px]">
                Follow the mission. Understand every important handoff.
              </h2>
              <p className="mt-4 text-[16px] leading-relaxed text-[var(--text-secondary)]">
                Every assignment, ETA update, escalation, referral decision, and handover step is
                appended chronologically with responsible actor and timestamp.
              </p>
            </div>
            <div className="lg:col-span-7">
              <ol className="space-y-3 rounded-[16px] border border-[var(--border-default)] bg-[#F7F8F5] p-6">
                <li className="flex items-start gap-3">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#066C5F]" aria-hidden="true" />
                  <div className="text-sm"><strong className="text-[var(--brand-navy)]">Mission created</strong> <span className="font-mono text-xs text-[var(--text-muted)]">· Intake landmark captured</span></div>
                </li>
                <li className="flex items-start gap-3">
                  <Route className="mt-0.5 h-4 w-4 shrink-0 text-[#077D73]" aria-hidden="true" />
                  <div className="text-sm"><strong className="text-[var(--brand-navy)]">Assignment authorized</strong> <span className="font-mono text-xs text-[var(--text-muted)]">· Human dispatcher approved</span></div>
                </li>
                <li className="flex items-start gap-3">
                  <Building2 className="mt-0.5 h-4 w-4 shrink-0 text-[#245D9B]" aria-hidden="true" />
                  <div className="text-sm"><strong className="text-[var(--brand-navy)]">Hospital referral accepted</strong> <span className="font-mono text-xs text-[var(--text-muted)]">· Receiving desk confirmed</span></div>
                </li>
                <li className="flex items-start gap-3">
                  <ClipboardCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#066C5F]" aria-hidden="true" />
                  <div className="text-sm"><strong className="text-[var(--brand-navy)]">Handover completed</strong> <span className="font-mono text-xs text-[var(--text-muted)]">· Explicit hospital acknowledgement</span></div>
                </li>
                <p className="pt-1 font-mono text-[11px] text-[var(--text-muted)]">
                  Illustrative sequence preview — live mission events are visible inside authenticated workspaces.
                </p>
              </ol>
            </div>
          </div>

          {/* Live Backend & Database Health Readout */}
          <div
            id="system-status"
            className="rounded-[16px] border border-[var(--border-default)] bg-[#F7F8F5] p-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-default)] pb-3">
              <div>
                <h2 className="font-display text-lg font-bold text-[var(--brand-navy)]">
                  Live Platform Health
                </h2>
                <p className="font-mono text-[11px] text-[var(--text-muted)]">
                  GET {clientEnv.apiBaseUrl}/health/ready
                </p>
              </div>
              <StatusBadge tone={apiBadge().tone} label={apiBadge().label} />
            </div>

            <div className="mt-4">
              {health.state === 'loading' ? <LoadingState label="Checking backend readiness..." /> : null}
              {health.state === 'error' ? (
                <p role="alert" className="rounded-[8px] border border-[#B42332]/30 bg-[#FCE8E9] p-3 text-xs text-[#B42332]">
                  {health.message}
                </p>
              ) : null}
              {health.state === 'loaded' ? (
                <div className="grid gap-3 md:grid-cols-2">
                  <div className="rounded-[12px] border border-[var(--border-default)] bg-white p-4">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-2 text-sm font-bold text-[var(--brand-navy)]">
                        <Server className="h-4 w-4 text-[#077D73]" aria-hidden="true" />
                        API Service
                      </span>
                      <StatusBadge tone="verified" label={health.data.service} />
                    </div>
                    <p className="mt-2 font-mono text-xs text-[var(--text-secondary)]">
                      map:{health.data.integrations.mapProvider} · telemetry:{health.data.integrations.telemetryMode}
                    </p>
                  </div>
                  <div className="rounded-[12px] border border-[var(--border-default)] bg-white p-4">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-2 text-sm font-bold text-[var(--brand-navy)]">
                        <Database className="h-4 w-4 text-[#8A5104]" aria-hidden="true" />
                        Database Engine
                      </span>
                      <StatusBadge tone={dbBadge().tone} label={dbBadge().label} />
                    </div>
                    <p className="mt-2 text-xs text-[var(--text-secondary)]">
                      {health.data.database.message}
                    </p>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </section>

      {/* SECTION J: Final CTA Band */}
      <section className="bg-[#172A40] py-16 text-white lg:py-20">
        <div className="mx-auto max-w-4xl px-4 text-center sm:px-6 lg:px-10">
          <h2 className="font-display text-[30px] font-bold leading-tight text-white sm:text-[42px]">
            A smarter way to coordinate emergency response.
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-[17px] leading-relaxed text-[#C2D2E0]">
            Connect the people, resources, and decisions that matter throughout an emergency
            mission.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Link
              to="/login"
              className="inline-flex items-center gap-2 rounded-[10px] bg-[#00A99D] px-7 py-3.5 text-[15px] font-bold text-[#101C2C] no-underline transition-colors hover:bg-[#23C7B7]"
            >
              <span>Explore Lifeline Grid</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link
              to="/intake"
              className="inline-flex items-center gap-2 rounded-[10px] border border-white/30 bg-transparent px-6 py-3.5 text-[15px] font-semibold text-white no-underline hover:bg-white/10"
            >
              Try Demo Intake
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
