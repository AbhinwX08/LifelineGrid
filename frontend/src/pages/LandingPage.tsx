import { useEffect, useState } from 'react';
import {
  Activity,
  Ambulance,
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  Cpu,
  HeartPulse,
  Headset,
  LayoutGrid,
  Lock,
  Mail,
  PhoneCall,
  Play,
  ShieldCheck,
  Siren,
  Stethoscope,
  UserRound,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { LifelineScrollStory } from '../components/public/LifelineScrollStory';
import { WorkspaceShowcase } from '../components/interactive/WorkspaceShowcase';
import { apiGet } from '../services/http-client';
import '../styles/public-website.css';

interface PublicStatsPayload {
  dataOrigin: string;
  deploymentScope: string;
  disclaimer: string;
  counts: {
    organizations: number;
    hospitals: number;
    ambulances: number;
    missions: number;
    referrals: number;
  };
}

const JOURNEY_STEPS = [
  {
    num: 1,
    title: 'Patient Emergency',
    icon: UserRound,
    tone: 'border-[#ff6b7a]/70 bg-[#ff4d61]/15 text-[#ff9aa6]',
    detail: 'Caller or patient submits a minimal emergency request with landmark or coordinates and keeps direct 112/108 access visible.',
  },
  {
    num: 2,
    title: 'Intelligent Dispatch',
    icon: Headset,
    tone: 'border-[#27e8f2]/70 bg-[#00d5e8]/15 text-[#7ef2ff]',
    detail: 'Human dispatchers review eligibility-first ambulance recommendations backed by TRUSTNET readiness and District Coverage Guard.',
  },
  {
    num: 3,
    title: 'Ambulance Response',
    icon: Ambulance,
    tone: 'border-[#38bdf8]/70 bg-[#38bdf8]/15 text-[#bae6fd]',
    detail: 'Assigned crews acknowledge missions, confirm shift readiness, submit field observations, and share updates over SSE/polling.',
  },
  {
    num: 4,
    title: 'Hospital Preparation',
    icon: Building2,
    tone: 'border-[#00c99a]/70 bg-[#00c99a]/15 text-[#7ef2d4]',
    detail: 'Receiving facilities inspect referral packets, verify capacity separately, and explicitly accept, clarify, or decline referrals.',
  },
  {
    num: 5,
    title: 'Clinical Handover',
    icon: Stethoscope,
    tone: 'border-[#a78bfa]/70 bg-[#7c5cfc]/20 text-[#ddd6fe]',
    detail: 'Authorized clinicians review mission-linked packets, request clarifications, and record append-only review notes before arrival.',
  },
  {
    num: 6,
    title: 'Clinical Care',
    icon: CheckCircle2,
    tone: 'border-[#23c7b7]/70 bg-[#00a99d]/20 text-[#99f6e4]',
    detail: 'Arrival and handover acknowledgements close the coordination loop on one auditable Care Mission timeline.',
  },
] as const;

const DASHBOARDS = [
  {
    title: 'Patient',
    brand: 'AURORA HEALTH',
    desc: 'Access emergency services, share essential info, and track your Care Mission.',
    cta: 'Explore Patient Dashboard',
    to: '/login?workspace=PATIENT',
    image: '/assets/patient/hero-hospital.jpg',
    accent: 'from-[#0a3c58]/60 to-[#041827]/95',
    badgeClass: 'text-[#7ef2ff]',
  },
  {
    title: 'Dispatcher',
    brand: 'SENTINEL COMMAND',
    desc: 'Coordinate missions, eligibility-first recommendations, and hospital referrals.',
    cta: 'Explore Dispatcher Dashboard',
    to: '/login?workspace=DISPATCHER',
    image: '/assets/dispatcher/dark-city-map.jpg',
    accent: 'from-[#072645]/60 to-[#041424]/95',
    badgeClass: 'text-[#27e8f2]',
  },
  {
    title: 'Ambulance Crew + Clinician',
    brand: 'FIELDOPS NEON',
    desc: 'Integrated field operations, clinical packet sharing, and handover workflows.',
    cta: 'Explore Field Operations',
    to: '/login?workspace=AMBULANCE',
    image: '/assets/dispatcher/ambulance-3d.jpg',
    accent: 'from-[#06383b]/60 to-[#041824]/95',
    badgeClass: 'text-[#7ef2d4]',
  },
  {
    title: 'Hospital',
    brand: 'MEDNEXUS',
    desc: 'Manage incoming referrals, bed readiness, and explicit acceptance decisions.',
    cta: 'Explore Hospital Dashboard',
    to: '/login?workspace=HOSPITAL',
    image: '/assets/patient/hospital-thumb.jpg',
    accent: 'from-[#0b314a]/65 to-[#041827]/95',
    badgeClass: 'text-[#7ef2ff]',
  },
  {
    title: 'Clinical Care',
    brand: 'VITALIS INTELLIGENCE',
    desc: 'Review crew-submitted clinical packets, notes, and clarifications within scope.',
    cta: 'Explore Clinical Care',
    to: '/login?workspace=CLINICIAN',
    image: null,
    accent: 'from-[#2f2363] via-[#17214c] to-[#06182b]',
    badgeClass: 'text-[#d8b4fe]',
    customIcon: Stethoscope,
  },
  {
    title: 'Admin',
    brand: 'NEXUS COMMAND',
    desc: 'Govern organizations, RBAC, TRUSTNET verification, audits, and service health.',
    cta: 'Explore Admin Dashboard',
    to: '/login?workspace=ADMIN',
    image: null,
    accent: 'from-[#09424d] via-[#072a3e] to-[#041522]',
    badgeClass: 'text-[#7ef2d4]',
    customIcon: LayoutGrid,
  },
] as const;

const TRUSTNET_STATES = [
  { label: 'VERIFIED_CURRENT', tone: 'border-[#00c99a]/50 bg-[#00c99a]/15 text-[#7ef2d4]', desc: 'Evidence verified within validity window.' },
  { label: 'REPORTED', tone: 'border-[#27e8f2]/45 bg-[#00d5e8]/15 text-[#7ef2ff]', desc: 'Submitted by source; awaiting review.' },
  { label: 'STALE', tone: 'border-[#ffb547]/50 bg-[#ffb547]/15 text-[#ffd38f]', desc: 'Previous verification exceeded freshness period.' },
  { label: 'UNKNOWN', tone: 'border-[#41657a] bg-[#0d2b40] text-[#c6dce8]', desc: 'Insufficient current evidence on record.' },
  { label: 'SUSPENDED', tone: 'border-[#ff4d61]/50 bg-[#ff4d61]/15 text-[#ff9aa6]', desc: 'Restricted pending safety/compliance action.' },
] as const;

export function LandingPage() {
  const [selectedStep, setSelectedStep] = useState<number>(1);
  const [stats, setStats] = useState<PublicStatsPayload | null>(null);

  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactTopic, setContactTopic] = useState('Hospital Partnership');
  const [contactMessage, setContactMessage] = useState('');
  const [contactNotice, setContactNotice] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    apiGet<PublicStatsPayload>('/public/stats', controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) setStats(res.data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setStats(null);
      });
    return () => controller.abort();
  }, []);

  const activeJourney = JOURNEY_STEPS.find((s) => s.num === selectedStep) ?? JOURNEY_STEPS[0];

  function handleContactSubmit(e: React.FormEvent) {
    e.preventDefault();
    setContactNotice(
      'External email/SMTP contact submission is not configured in this prototype environment. No message was transmitted. Configure a mail provider or contact the project owner directly.'
    );
  }

  return (
    <div id="home" className="w-full overflow-x-clip pb-16">
      {/* =====================================================================
       * 1. HERO SECTION — Dark Midnight-Blue + Cyan Healthcare Ecosystem
       * ===================================================================== */}
      <section className="relative mx-auto max-w-7xl px-4 pt-10 pb-10 sm:px-6 lg:pt-14 lg:pb-12">
        <div className="grid items-center gap-8 lg:grid-cols-12">
          {/* Left Copy */}
          <div className="min-w-0 lg:col-span-6">
            <span className="inline-flex items-center gap-2 rounded-full border border-[#27e8f2]/35 bg-[#09273e]/80 px-3 py-1 font-mono text-[10px] font-bold tracking-[0.08em] text-[#7ef2ff] uppercase">
              <Activity className="h-3.5 w-3.5 text-[#27e8f2]" aria-hidden="true" />
              Next-Gen Emergency Healthcare Platform
            </span>

            <h1 className="mt-5 font-display text-4xl leading-[1.06] font-extrabold tracking-tight text-[#eef7fc] sm:text-5xl xl:text-[54px]">
              EVERY SECOND
              <span className="block">CONNECTS A LIFE</span>
              <span className="block text-[#23c7b7]">TO CARE.</span>
            </h1>

            <p className="mt-5 max-w-xl text-sm leading-relaxed text-[#bdd4e1] sm:text-base">
              Lifeline Grid connects patients, emergency dispatchers, ambulance crews, hospitals
              and clinicians through one coordinated emergency healthcare ecosystem.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <a
                href="#ecosystem"
                className="lg-pub-cta-violet inline-flex items-center gap-2 rounded-full px-5 py-3 text-sm font-bold no-underline"
              >
                <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                <span>Explore the Ecosystem</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </a>

              <Link
                to="/login"
                className="inline-flex items-center gap-2 rounded-full border border-[#27e8f2]/45 bg-[#061c2c]/85 px-5 py-3 text-sm font-bold text-[#eef7fc] no-underline transition-colors hover:border-[#27e8f2] hover:bg-[#0d2d44]"
              >
                <LayoutGrid className="h-4 w-4 text-[#27e8f2]" aria-hidden="true" />
                <span>Enter the Platform</span>
              </Link>
            </div>
          </div>

          {/* Right Ecosystem Visual (Tricity-scoped — zero global claim) */}
          <div className="min-w-0 lg:col-span-6">
            <div className="lg-pub-card relative overflow-hidden p-2">
              <div className="relative h-[280px] overflow-hidden rounded-[14px] sm:h-[340px]">
                <img
                  src="/assets/dispatcher/dark-city-map.jpg"
                  alt="Connected regional emergency healthcare network visualization"
                  className="h-full w-full object-cover object-center opacity-85"
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-[radial-gradient(circle_at_60%_42%,rgba(0,213,232,0.28)_0%,rgba(3,14,26,0.78)_74%)]"
                />

                {/* Overlay regional hospital & ambulance showcase */}
                <div className="absolute right-4 bottom-4 left-4 grid gap-3 sm:grid-cols-2">
                  <div className="flex items-center gap-2.5 rounded-xl border border-[#27e8f2]/40 bg-[#051828]/88 p-2.5 backdrop-blur-md">
                    <img
                      src="/assets/dispatcher/ambulance-3d.jpg"
                      alt="Emergency ambulance unit illustration"
                      className="h-12 w-14 shrink-0 rounded-lg object-cover"
                    />
                    <div className="min-w-0 leading-tight">
                      <p className="font-mono text-[9px] font-bold text-[#27e8f2]">FIELD RESPONSE</p>
                      <p className="truncate text-xs font-bold text-[#eef7fc]">Readiness &amp; Handover</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5 rounded-xl border border-[#00c99a]/40 bg-[#051828]/88 p-2.5 backdrop-blur-md">
                    <img
                      src="/assets/patient/hero-hospital.jpg"
                      alt="Hospital emergency coordination facility illustration"
                      className="h-12 w-14 shrink-0 rounded-lg object-cover"
                    />
                    <div className="min-w-0 leading-tight">
                      <p className="font-mono text-[9px] font-bold text-[#7ef2d4]">HOSPITAL CARE</p>
                      <p className="truncate text-xs font-bold text-[#eef7fc]">Closed-Loop Referrals</p>
                    </div>
                  </div>
                </div>

                {/* Regional demo badge */}
                <span className="absolute top-3 left-3 inline-flex items-center gap-1.5 rounded-full border border-[#ffb547]/45 bg-[#051828]/88 px-2.5 py-1 font-mono text-[10px] font-bold text-[#ffd38f]">
                  TRICITY REGIONAL DEMO · SYNTHETIC NETWORK
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* =====================================================================
       * 1B. CINEMATIC SCROLL STORY ("One Emergency. Every Critical Connection.")
       * ===================================================================== */}
      <LifelineScrollStory />

      {/* =====================================================================
       * 1C. SKATEDECKRAIL — INTERACTIVE SIX-WORKSPACE SHOWCASE
       * ===================================================================== */}
      <WorkspaceShowcase />

      {/* =====================================================================
       * 2. SIGNATURE THREE-CARD BAND (Our Mission · Journey · TrustNet)
       * ===================================================================== */}
      <section className="mx-auto max-w-7xl px-4 pb-8 sm:px-6">
        <div className="grid gap-4 lg:grid-cols-12">
          {/* Our Mission */}
          <div className="lg-pub-card flex flex-col justify-between p-5 lg:col-span-3">
            <div>
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-base font-extrabold text-[#eef7fc]">Our Mission</h2>
                <HeartPulse className="h-7 w-7 text-[#27e8f2]" aria-hidden="true" />
              </div>
              <p className="mt-3 text-xs leading-relaxed text-[#bdd4e1]">
                To build a connected emergency healthcare ecosystem that supports faster
                coordination, clearer communication, better care transitions, and stronger
                healthcare collaboration.
              </p>
            </div>
            <a
              href="#about"
              className="mt-4 inline-flex items-center gap-1 text-xs font-bold text-[#27e8f2] no-underline hover:underline"
            >
              <span>Learn More</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          </div>

          {/* Interactive 6-step Coordinated Response Journey */}
          <div className="lg-pub-card flex flex-col justify-between p-5 lg:col-span-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-base font-extrabold text-[#eef7fc]">
                The Coordinated Response Journey
              </h2>
              <span className="font-mono text-[10px] text-[#96b3c4]">Select a stage</span>
            </div>

            <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-6">
              {JOURNEY_STEPS.map((st) => {
                const Icon = st.icon;
                const active = st.num === selectedStep;
                return (
                  <button
                    key={st.num}
                    type="button"
                    onClick={() => setSelectedStep(st.num)}
                    aria-pressed={active}
                    className={`flex cursor-pointer flex-col items-center rounded-xl border px-1.5 py-2.5 text-center transition-all ${
                      active
                        ? 'border-[#27e8f2]/75 bg-[#0a2f4a] shadow-[0_0_18px_-8px_rgba(0,213,232,0.75)]'
                        : 'border-transparent hover:border-[#17445b] hover:bg-[#082237]'
                    }`}
                  >
                    <span className={`flex h-10 w-10 items-center justify-center rounded-full border-2 ${st.tone}`}>
                      <Icon className="h-4.5 w-4.5" aria-hidden="true" />
                    </span>
                    <span className="mt-2 text-[10px] leading-tight font-bold text-[#eaf7fc]">
                      {st.num}. {st.title}
                    </span>
                  </button>
                );
              })}
            </div>

            <p className="mt-3 rounded-xl border border-[#17445b] bg-[#061c2c] px-3 py-2 text-xs text-[#c6dce8]">
              <strong className="text-[#27e8f2]">Stage {activeJourney.num}:</strong>{' '}
              {activeJourney.detail}
            </p>
          </div>

          {/* TrustNet Shield Card */}
          <div className="lg-pub-card flex flex-col justify-between p-5 lg:col-span-3">
            <div>
              <div className="flex items-center gap-3">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-[#00c99a]/50 bg-[#00c99a]/15 text-[#7ef2d4]">
                  <ShieldCheck className="h-7 w-7" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="font-display text-base font-extrabold text-[#eef7fc]">TrustNet</h2>
                  <p className="text-[11px] font-semibold text-[#7ef2d4]">Evidence-Based Trust</p>
                </div>
              </div>
              <p className="mt-3 text-xs leading-relaxed text-[#bdd4e1]">
                Transparent verification, freshness tracking, and evidence provenance for
                operational readiness and credentials.
              </p>
            </div>
            <a
              href="#trustnet"
              className="mt-4 inline-flex items-center gap-1 text-xs font-bold text-[#27e8f2] no-underline hover:underline"
            >
              <span>Explore TrustNet</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          </div>
        </div>
      </section>

      {/* =====================================================================
       * 3. SIX POWERFUL DASHBOARDS + PLATFORM IMPACT (Demo Environment)
       * ===================================================================== */}
      <section id="ecosystem" className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        <div className="grid gap-4 xl:grid-cols-12">
          {/* Six Powerful Dashboards */}
          <div className="lg-pub-card p-5 xl:col-span-8">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <h2 className="font-display text-lg font-extrabold text-[#eef7fc]">
                  Six Powerful Dashboards
                </h2>
                <p className="mt-0.5 text-xs text-[#96b3c4]">
                  Purpose-built experiences for every role in the Lifeline Grid emergency healthcare ecosystem.
                </p>
              </div>
              <Link
                to="/login"
                className="inline-flex items-center gap-1 text-xs font-bold text-[#27e8f2] no-underline hover:underline"
              >
                <span>Explore All Dashboards</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {DASHBOARDS.map((d) => {
                const CustomIcon = 'customIcon' in d ? d.customIcon : null;
                return (
                  <Link
                    key={d.title}
                    to={d.to}
                    className="lg-pub-card-hover group relative flex h-44 flex-col justify-end overflow-hidden rounded-2xl border border-[#1d516c] p-4 no-underline"
                  >
                    {d.image ? (
                      <img
                        src={d.image}
                        alt={`${d.title} workspace visual`}
                        loading="lazy"
                        className="absolute inset-0 h-full w-full object-cover object-center transition-transform duration-300 group-hover:scale-105"
                      />
                    ) : null}
                    <div
                      aria-hidden="true"
                      className={`absolute inset-0 bg-gradient-to-t ${d.accent}`}
                    />
                    {CustomIcon ? (
                      <CustomIcon
                        aria-hidden="true"
                        className="absolute top-4 right-4 h-12 w-12 text-white/25 transition-transform group-hover:scale-110"
                      />
                    ) : null}

                    <div className="relative z-10 flex items-end justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-display text-sm font-extrabold text-white">{d.title}</p>
                        <p className={`font-mono text-[9px] font-bold tracking-wider ${d.badgeClass}`}>
                          {d.brand}
                        </p>
                        <p className="mt-1 line-clamp-2 text-[10px] leading-snug text-[#d6eaf5]">
                          {d.desc}
                        </p>
                      </div>
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-white/30 bg-white/10 text-white transition-colors group-hover:border-[#27e8f2] group-hover:bg-[#077d73]">
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                    </div>
                  </Link>
                );
              })}
            </div>
          </div>

          {/* Platform Impact (REAL DB synthetic demo metrics — ZERO invented 86+/420+/12K+/99.9%) */}
          <div id="impact" className="lg-pub-card flex flex-col justify-between p-5 xl:col-span-4">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-lg font-extrabold text-[#eef7fc]">
                  Platform Impact
                </h2>
                <span className="rounded-full border border-[#ffb547]/45 bg-[#ffb547]/15 px-2.5 py-0.5 font-mono text-[9px] font-bold text-[#ffd38f]">
                  DEMO ENVIRONMENT
                </span>
              </div>
              <p className="mt-1 text-[11px] text-[#96b3c4]">
                Live counts from the Tricity synthetic seed database (not real-world operating claims).
              </p>

              <div className="mt-4 grid grid-cols-2 gap-3">
                {[
                  { label: 'Registered Hospitals', val: stats ? stats.counts.hospitals : '—', icon: Building2, color: 'text-[#27e8f2]' },
                  { label: 'Registered Ambulances', val: stats ? stats.counts.ambulances : '—', icon: Ambulance, color: 'text-[#7ef2d4]' },
                  { label: 'Care Missions', val: stats ? stats.counts.missions : '—', icon: Activity, color: 'text-[#c4b5fd]' },
                  { label: 'Referrals Logged', val: stats ? stats.counts.referrals : '—', icon: ShieldCheck, color: 'text-[#ffd38f]' },
                ].map(({ label, val, icon: Icon, color }) => (
                  <div key={label} className="rounded-xl border border-[#17445b] bg-[#061c2c] p-3.5">
                    <Icon className={`h-5 w-5 ${color}`} aria-hidden="true" />
                    <p className="mt-2 font-mono text-2xl leading-none font-extrabold text-[#eef7fc] tabular-nums">
                      {val}
                    </p>
                    <p className="mt-1 text-[10px] text-[#a9c2d0]">{label}</p>
                  </div>
                ))}
              </div>
            </div>

            <p className="mt-4 rounded-lg border border-[#17445b] bg-[#061a2b] px-3 py-2 text-[10px] text-[#96b3c4]">
              {stats
                ? `${stats.counts.organizations} organizations seeded · ${stats.disclaimer}`
                : 'Aggregate demo statistics unavailable while backend is offline.'}
            </p>
          </div>
        </div>
      </section>

      {/* =====================================================================
       * 4. EMERGENCY ACCESS (112/108 + /intake) & FAMILY STATUS (/family-status)
       * ===================================================================== */}
      <section className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="lg-pub-card border-[#ff4d61]/40 p-6">
            <div className="flex items-start gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#c81e36] text-white">
                <Siren className="h-6 w-6" aria-hidden="true" />
              </span>
              <div>
                <h2 className="font-display text-lg font-extrabold text-[#eef7fc]">
                  Need Emergency Assistance?
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-[#c6dce8]">
                  Lifeline Grid is a coordination prototype and does <strong>not</strong> replace
                  official emergency services. For real emergencies call 112 or 108 immediately.
                </p>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap gap-2.5">
              <a
                href="tel:112"
                className="inline-flex items-center gap-1.5 rounded-full bg-[#c81e36] px-4 py-2 text-xs font-bold text-white no-underline hover:brightness-110"
              >
                <PhoneCall className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Call 112 (National)</span>
              </a>
              <a
                href="tel:108"
                className="inline-flex items-center gap-1.5 rounded-full border border-[#ff7888]/60 bg-[#ff4d61]/15 px-4 py-2 text-xs font-bold text-[#fecdd3] no-underline hover:bg-[#ff4d61]/25"
              >
                <PhoneCall className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Call 108 (Ambulance)</span>
              </a>
              <Link
                to="/intake"
                className="inline-flex items-center gap-1.5 rounded-full bg-[#077d73] px-4 py-2 text-xs font-bold text-white no-underline hover:brightness-110"
              >
                <span>Open Synthetic Intake</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>

          <div className="lg-pub-card flex flex-col justify-between p-6">
            <div>
              <div className="flex items-start gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#27e8f2]/45 bg-[#00d5e8]/15 text-[#7ef2ff]">
                  <Lock className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="font-display text-lg font-extrabold text-[#eef7fc]">
                    Stay Informed. Stay Connected.
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-[#c6dce8]">
                    Authorized family members can check mission progress using hashed, time-limited,
                    mission-bound status tokens without exposing private clinical details.
                  </p>
                </div>
              </div>
            </div>
            <div className="mt-5">
              <Link
                to="/family-status"
                className="inline-flex items-center gap-2 rounded-full border border-[#27e8f2]/50 bg-[#0d2b40] px-5 py-2.5 text-xs font-bold text-[#7ef2ff] no-underline hover:bg-[#123852]"
              >
                <span>Check Mission Status</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* =====================================================================
       * 5. ABOUT · TRUSTNET · TECHNOLOGY
       * ===================================================================== */}
      <section id="about" className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        <div className="lg-pub-card p-6 sm:p-8">
          <p className="font-mono text-[10px] font-bold tracking-[0.12em] text-[#27e8f2] uppercase">
            About Lifeline Grid
          </p>
          <h2 className="mt-2 font-display text-2xl font-extrabold text-[#eef7fc] sm:text-3xl">
            One Connected Ecosystem. A More Coordinated Emergency Response.
          </h2>
          <p className="mt-3 max-w-3xl text-sm leading-relaxed text-[#bdd4e1]">
            Emergency care often fragments between intake, ambulance operators, hospitals, and
            clinicians. Lifeline Grid links every authorized participant to a single auditable Care
            Mission record—preserving human dispatch authority, explicit hospital acceptance, and
            transparent verification provenance.
          </p>

          <div id="trustnet" className="mt-6 border-t border-[#17445b] pt-6">
            <h3 className="font-display text-base font-extrabold text-[#eef7fc]">
              TrustNet — Five Canonical Verification States
            </h3>
            <p className="mt-1 text-xs text-[#96b3c4]">
              TRUSTNET does not replace licensing authorities or formal accreditation. It records
              verifiable operational evidence, freshness, and expiry timestamps transparently.
            </p>
            <div className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
              {TRUSTNET_STATES.map((s) => (
                <div key={s.label} className={`rounded-xl border p-3 ${s.tone}`}>
                  <p className="font-mono text-[10px] font-bold">{s.label}</p>
                  <p className="mt-1 text-[11px] text-[#eaf7fc]/90">{s.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section id="technology" className="mx-auto max-w-7xl px-4 py-4 sm:px-6">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { icon: Cpu, title: 'Eligibility-First Logic', text: 'Evaluates readiness, verified capabilities, and District Coverage Guard before ranking units.' },
            { icon: Clock, title: 'Auditable Mission Timeline', text: 'Append-only mission events, versioned referral packets, and immutable audit triggers.' },
            { icon: ShieldCheck, title: 'Strict RBAC & Tenant Isolation', text: 'HttpOnly cookies, CSRF protection, role-scoped workspaces, and hashed referral tokens.' },
            { icon: Activity, title: 'Honest Integration Boundaries', text: 'Simulated ETA/GPS and unconfigured SMS/email/AI providers are always labelled clearly.' },
          ].map(({ icon: Icon, title, text }) => (
            <div key={title} className="lg-pub-card p-5">
              <Icon className="h-5 w-5 text-[#27e8f2]" aria-hidden="true" />
              <h3 className="mt-3 font-display text-sm font-bold text-[#eef7fc]">{title}</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[#a9c2d0]">{text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* =====================================================================
       * 6. CONTACT & PARTNERSHIP (Honest Validation — Zero Fake Sending)
       * ===================================================================== */}
      <section id="contact" className="mx-auto max-w-7xl px-4 pt-6 sm:px-6">
        <div className="lg-pub-card grid gap-6 p-6 lg:grid-cols-2 sm:p-8">
          <div>
            <p className="font-mono text-[10px] font-bold tracking-[0.12em] text-[#27e8f2] uppercase">
              Contact &amp; Partnerships
            </p>
            <h2 className="mt-2 font-display text-2xl font-extrabold text-[#eef7fc]">
              Collaborate With Lifeline Grid
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-[#bdd4e1]">
              Reach out regarding hospital partnerships, technical integrations, or prototype
              demonstrations. Note: external email/SMTP delivery is not configured in this local
              build, so form submission will transparently indicate that no email was sent.
            </p>
            <div className="mt-4 inline-flex items-center gap-2 rounded-xl border border-[#17445b] bg-[#061c2c] px-3 py-2 font-mono text-xs text-[#a9c2d0]">
              <Mail className="h-4 w-4 text-[#27e8f2]" aria-hidden="true" />
              <span>contact-placeholder@configure-domain.example</span>
            </div>
          </div>

          <form onSubmit={handleContactSubmit} className="space-y-3 text-xs">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-[#c6dce8]">
                Name
                <input
                  type="text"
                  required
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#17445b] bg-[#061c2c] px-3 py-2 text-xs text-[#eef7fc]"
                />
              </label>
              <label className="block text-[#c6dce8]">
                Email
                <input
                  type="email"
                  required
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#17445b] bg-[#061c2c] px-3 py-2 text-xs text-[#eef7fc]"
                />
              </label>
            </div>
            <label className="block text-[#c6dce8]">
              Topic
              <select
                value={contactTopic}
                onChange={(e) => setContactTopic(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#17445b] bg-[#061c2c] px-3 py-2 text-xs text-[#eef7fc]"
              >
                <option>Hospital Partnership</option>
                <option>Platform Demonstration</option>
                <option>Technical &amp; Integration Enquiry</option>
                <option>General Enquiry</option>
              </select>
            </label>
            <label className="block text-[#c6dce8]">
              Message
              <textarea
                rows={3}
                required
                minLength={10}
                value={contactMessage}
                onChange={(e) => setContactMessage(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#17445b] bg-[#061c2c] px-3 py-2 text-xs text-[#eef7fc]"
              />
            </label>
            <button
              type="submit"
              className="lg-pub-cta-violet inline-flex cursor-pointer items-center gap-2 rounded-full px-5 py-2.5 text-xs font-bold"
            >
              <span>Validate Enquiry</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            {contactNotice ? (
              <p role="status" className="rounded-xl border border-[#ffb547]/45 bg-[#2a2114]/60 p-3 text-[11px] text-[#fde68a]">
                {contactNotice}
              </p>
            ) : null}
          </form>
        </div>
      </section>
    </div>
  );
}
