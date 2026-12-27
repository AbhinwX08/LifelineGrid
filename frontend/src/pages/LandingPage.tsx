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
import { HeroNetworkPanel } from '../components/public/HeroNetworkPanel';
import { LifelineScrollStory } from '../components/public/LifelineScrollStory';
import { HyperText } from '../components/ui/hyper-text';
import { Mark, MarkerText } from '../components/ui/kokonut-marker-text';
import { ProcessTimeline } from '../components/ui/mg-hire-process';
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

const TRUSTNET_STATES = [
  { id: 'verified', label: 'VERIFIED_CURRENT', accentColor: '#64ddb0', tone: 'border-[#00c99a]/50 bg-[#00c99a]/15 text-[#7ef2d4]', desc: 'Evidence verified within validity window.' },
  { id: 'reported', label: 'REPORTED', accentColor: '#35d6c3', tone: 'border-[#27e8f2]/45 bg-[#00d5e8]/15 text-[#7ef2ff]', desc: 'Submitted by source; awaiting review.' },
  { id: 'stale', label: 'STALE', accentColor: '#ffb547', tone: 'border-[#ffb547]/50 bg-[#ffb547]/15 text-[#ffd38f]', desc: 'Previous verification exceeded freshness period.' },
  { id: 'unknown', label: 'UNKNOWN', accentColor: '#91a5b8', tone: 'border-[#41657a] bg-[#0d2b40] text-[#c6dce8]', desc: 'Insufficient current evidence on record.' },
  { id: 'suspended', label: 'SUSPENDED', accentColor: '#ff6b7d', tone: 'border-[#ff4d61]/50 bg-[#ff4d61]/15 text-[#ff9aa6]', desc: 'Restricted pending safety/compliance action.' },
] as const;

export function LandingPage() {
  const [selectedStep, setSelectedStep] = useState<number>(1);
  const [selectedTrustState, setSelectedTrustState] = useState<string>('verified');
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
    <div id="home" className="w-full overflow-x-clip">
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
              <HyperText text="EVERY SECOND" duration={600} containerClassName="block" />
              <HyperText text="CONNECTS A LIFE" duration={750} containerClassName="block" />
              <HyperText
                text="TO CARE."
                duration={650}
                containerClassName="block text-[#23c7b7]"
              />
            </h1>

            <MarkerText
              as="p"
              show
              gap={180}
              className="mt-5 max-w-xl text-sm leading-relaxed text-[#bdd4e1] sm:text-base"
            >
              Lifeline Grid connects patients, emergency dispatchers, ambulance crews, hospitals
              and clinicians through{' '}
              <Mark type="highlight" color="#8b5cf6" className="text-[#f4f8ff]">
                one coordinated
              </Mark>{' '}
              <Mark type="underline" color="#23c7b7" strokeWidth={2.2}>
                emergency healthcare ecosystem
              </Mark>
              .
            </MarkerText>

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

          {/* Right Emergency Response Network Visualization */}
          <div className="min-w-0 lg:col-span-6">
            <HeroNetworkPanel
              hospitalCount={stats?.counts.hospitals ?? null}
              ambulanceCount={stats?.counts.ambulances ?? null}
            />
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

          {/* Interactive 6-step Coordinated Response Journey (mg-hire-process timeline) */}
          <div className="lg-pub-card flex flex-col justify-between p-5 lg:col-span-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-base font-extrabold text-[#f3f7fc]">
                The Coordinated Response Journey
              </h2>
              <span className="font-mono text-[10px] text-[#91a5b8]">Select a stage</span>
            </div>

            <ProcessTimeline
              className="mt-4"
              ariaLabel="The Coordinated Response Journey timeline"
              activeId={String(selectedStep)}
              onSelect={(id) => setSelectedStep(Number(id))}
              stages={JOURNEY_STEPS.map((st, idx) => ({
                id: String(st.num),
                step: String(st.num),
                title: st.title,
                description: st.detail,
                icon: st.icon,
                toneClassName: st.tone,
                accentColor:
                  ['#ff6b7d', '#35d6c3', '#568cff', '#64ddb0', '#a78bfa', '#75d2b6'][idx] ??
                  '#35d6c3',
              }))}
            />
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
       * 4. IMPACT — Live Synthetic Demo Metrics (Dedicated Section)
       * ===================================================================== */}
      <section
        id="impact"
        aria-labelledby="impact-heading"
        className="w-full border-t border-[#17445b]/60 bg-[#081b2c]/70 py-12 sm:py-16"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <p className="inline-flex items-center gap-2 rounded-full border border-[#ffb547]/40 bg-[#ffb547]/15 px-3 py-1 font-mono text-[10px] font-bold tracking-[0.14em] text-[#ffd38f] uppercase">
                  Impact
                </p>
                <span className="rounded-full border border-[#ffb547]/35 bg-[#061a2b] px-2.5 py-0.5 font-mono text-[9px] font-bold text-[#ffd38f]">
                  DEMO ENVIRONMENT
                </span>
              </div>
              <h2
                id="impact-heading"
                className="mt-3 font-display text-2xl font-extrabold tracking-tight text-[#eef7fc] sm:text-3xl"
              >
                Platform Impact &amp; Scale
              </h2>
              <p className="mt-1.5 max-w-2xl text-sm text-[#a9c2d0]">
                Live aggregate counts queried from the Tricity synthetic seed database (not
                real-world clinical operating claims).
              </p>
            </div>
            <Link
              to="/public-stats"
              className="inline-flex items-center gap-1.5 rounded-full border border-[#27e8f2]/40 bg-[#09273e]/80 px-4 py-2 text-xs font-bold text-[#7ef2ff] no-underline transition-colors hover:border-[#27e8f2] hover:bg-[#0d2d44]"
            >
              <span>View Public Health Stats</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          <div className="lg-pub-card p-5 sm:p-6">
            <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
              {[
                { label: 'Registered Hospitals', val: stats ? stats.counts.hospitals : '—', icon: Building2, color: 'text-[#27e8f2]' },
                { label: 'Registered Ambulances', val: stats ? stats.counts.ambulances : '—', icon: Ambulance, color: 'text-[#7ef2d4]' },
                { label: 'Care Missions', val: stats ? stats.counts.missions : '—', icon: Activity, color: 'text-[#c4b5fd]' },
                { label: 'Referrals Logged', val: stats ? stats.counts.referrals : '—', icon: ShieldCheck, color: 'text-[#ffd38f]' },
              ].map(({ label, val, icon: Icon, color }) => (
                <div key={label} className="rounded-xl border border-[#17445b] bg-[#061c2c] p-5">
                  <Icon className={`h-5 w-5 ${color}`} aria-hidden="true" />
                  <p className="mt-3 font-mono text-3xl leading-none font-extrabold text-[#eef7fc] tabular-nums">
                    {val}
                  </p>
                  <p className="mt-1.5 text-xs text-[#a9c2d0]">{label}</p>
                </div>
              ))}
            </div>

            <p className="mt-4 rounded-lg border border-[#17445b] bg-[#061a2b] px-4 py-2.5 text-xs text-[#96b3c4]">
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
       * 6. ABOUT & TRUSTNET (Dedicated Section)
       * ===================================================================== */}
      <section
        id="about"
        aria-labelledby="about-heading"
        className="w-full border-t border-[#17445b]/60 bg-[#051423]/55 py-12 sm:py-16"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="lg-pub-card p-6 sm:p-8">
            <p className="inline-flex items-center gap-2 rounded-full border border-[#27e8f2]/35 bg-[#09273e]/80 px-3 py-1 font-mono text-[10px] font-bold tracking-[0.14em] text-[#7ef2ff] uppercase">
              About Lifeline Grid
            </p>
            <MarkerText as="div" gap={180}>
              <h2
                id="about-heading"
                className="mt-3 font-display text-2xl font-extrabold text-[#f3f7fc] sm:text-3xl"
              >
                One Connected Ecosystem. A More{' '}
                <Mark type="underline" color="#35d6c3" strokeWidth={2.5}>
                  Coordinated
                </Mark>{' '}
                Emergency Response.
              </h2>
              <p className="mt-3 max-w-3xl text-sm leading-relaxed text-[#bdccda]">
                Emergency care often fragments between intake, ambulance operators, hospitals, and
                clinicians. Lifeline Grid links every authorized participant to a{' '}
                <Mark type="highlight" color="#8b5cf6" className="text-[#f3f7fc]">
                  single auditable Care Mission record
                </Mark>
                —preserving{' '}
                <Mark type="underline" color="#35d6c3" strokeWidth={2}>
                  human dispatch authority
                </Mark>
                , explicit hospital acceptance, and{' '}
                <Mark type="underline" color="#568cff" strokeWidth={2}>
                  transparent verification provenance
                </Mark>
                .
              </p>
            </MarkerText>

            <div id="trustnet" className="mt-6 border-t border-[#17445b] pt-6">
              <h3 className="font-display text-base font-extrabold text-[#eef7fc]">
                TrustNet — Five Canonical Verification States
              </h3>
              <p className="mt-1 text-xs text-[#96b3c4]">
                TRUSTNET does not replace licensing authorities or formal accreditation. It records
                verifiable operational evidence, freshness, and expiry timestamps transparently.
              </p>
              <ProcessTimeline
                variant="states"
                className="mt-4"
                ariaLabel="TrustNet five canonical verification states"
                activeId={selectedTrustState}
                onSelect={setSelectedTrustState}
                stages={TRUSTNET_STATES.map((s) => ({
                  id: s.id,
                  title: s.label,
                  description: s.desc,
                  accentColor: s.accentColor,
                  toneClassName: s.tone,
                }))}
              />
            </div>
          </div>
        </div>
      </section>

      {/* =====================================================================
       * 7. TECHNOLOGY — Architecture & Safeguards (Dedicated Section + Heading)
       * ===================================================================== */}
      <section
        id="technology"
        aria-labelledby="technology-heading"
        className="w-full border-t border-[#17445b]/60 bg-[#081b2c]/70 py-12 sm:py-16"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="mb-6">
            <p className="inline-flex items-center gap-2 rounded-full border border-[#c4b5fd]/40 bg-[#7c3aed]/15 px-3 py-1 font-mono text-[10px] font-bold tracking-[0.14em] text-[#ddd6fe] uppercase">
              Technology
            </p>
            <h2
              id="technology-heading"
              className="mt-3 font-display text-2xl font-extrabold tracking-tight text-[#eef7fc] sm:text-3xl"
            >
              Built for Reliability, Auditability &amp; Truthful Boundaries
            </h2>
            <p className="mt-1.5 max-w-2xl text-sm text-[#a9c2d0]">
              Core engineering safeguards that keep emergency coordination decisions explainable,
              tenant-isolated, and honest about what is live versus simulated.
            </p>
          </div>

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
        </div>
      </section>

      {/* =====================================================================
       * 8. CONTACT & PARTNERSHIP (Dedicated Section — Honest Validation)
       * ===================================================================== */}
      <section
        id="contact"
        aria-labelledby="contact-heading"
        className="w-full border-t border-[#17445b]/60 bg-[#051423]/55 py-12 pb-24 sm:py-16 lg:pb-16"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="lg-pub-card grid gap-6 p-6 lg:grid-cols-2 sm:p-8">
            <div>
              <p className="inline-flex items-center gap-2 rounded-full border border-[#27e8f2]/35 bg-[#09273e]/80 px-3 py-1 font-mono text-[10px] font-bold tracking-[0.14em] text-[#7ef2ff] uppercase">
                Contact &amp; Partnerships
              </p>
              <h2
                id="contact-heading"
                className="mt-3 font-display text-2xl font-extrabold text-[#eef7fc]"
              >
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
        </div>
      </section>
    </div>
  );
}
