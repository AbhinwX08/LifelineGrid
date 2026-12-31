import { useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  Activity,
  ArrowRight,
  Clock,
  Headset,
  Play,
  ShieldCheck,
} from 'lucide-react';
import { Mark, MarkerText } from '../../ui/kokonut-marker-text';
import { DisplayHeading } from '../../ui/Typography';
import { ProcessTimeline } from '../../ui/mg-hire-process';
import { PlatformSimulationModal } from './PlatformSimulationModal';

export interface TrustNetStateItem {
  id: string;
  label: string;
  accentColor: string;
  tone: string;
  desc: string;
}

export interface AboutLifelineSectionProps {
  trustnetStates: ReadonlyArray<TrustNetStateItem>;
  selectedTrustState: string;
  onSelectTrustState: (id: string) => void;
}

const ECOSYSTEM_PILLARS = [
  {
    icon: Clock,
    title: 'Single Mission Record',
    desc: 'Links intake, ambulance, hospital, and clinician updates onto one auditable timeline.',
  },
  {
    icon: Headset,
    title: 'Human Dispatch Authority',
    desc: 'Evaluates eligibility and district coverage first while keeping dispatchers in control.',
  },
  {
    icon: ShieldCheck,
    title: 'Evidence-Backed Trust',
    desc: 'Records readiness verification, freshness windows, and provenance transparently.',
  },
] as const;

const ORBIT_LABELS = [
  { label: 'Patients', top: '12%', left: '8%' },
  { label: 'Dispatchers', top: '8%', right: '8%' },
  { label: 'Ambulances', bottom: '18%', left: '6%' },
  { label: 'Hospitals', bottom: '12%', right: '8%' },
] as const;

export function AboutLifelineSection({
  trustnetStates,
  selectedTrustState,
  onSelectTrustState,
}: AboutLifelineSectionProps) {
  const reducedMotion = useReducedMotion();
  const [simulationOpen, setSimulationOpen] = useState(false);

  return (
    <>
      <section
        id="about"
        aria-labelledby="about-heading"
        className="lg-flow-seam lg-flow-band-deep relative w-full overflow-x-clip py-14 sm:py-18"
      >
        {/* Reference-video-inspired layered horizon atmosphere */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_24%_42%,rgba(39,232,242,0.12)_0%,transparent_48%),radial-gradient(ellipse_at_78%_30%,rgba(59,130,246,0.1)_0%,transparent_46%),radial-gradient(ellipse_at_30%_74%,rgba(245,158,11,0.08)_0%,transparent_44%)]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-[-15%] bottom-[-12%] h-[58%] opacity-25"
          style={{
            transform: 'perspective(620px) rotateX(64deg)',
            backgroundImage:
              'linear-gradient(to right, rgba(39,232,242,0.22) 1px, transparent 1px), linear-gradient(to bottom, rgba(39,232,242,0.22) 1px, transparent 1px)',
            backgroundSize: '46px 46px',
            maskImage: 'linear-gradient(to top, rgba(0,0,0,0.9) 10%, transparent 90%)',
            WebkitMaskImage: 'linear-gradient(to top, rgba(0,0,0,0.9) 10%, transparent 90%)',
          }}
        />

        <div className="relative mx-auto max-w-7xl px-4 sm:px-6">
          <div className="lg-pub-card overflow-hidden border-[#224f68]/90 bg-[#051423]/92 p-6 sm:p-9 lg:p-10">
            <div className="grid items-center gap-8 lg:grid-cols-12 lg:gap-10">
              {/* Left — Official Brand Identity Showcase */}
              <div className="lg:col-span-5">
                <div className="relative flex min-h-[290px] flex-col items-center justify-center overflow-hidden rounded-2xl border border-[#1d4c66]/85 bg-[radial-gradient(circle_at_50%_46%,rgba(30,90,140,0.28)_0%,rgba(4,16,30,0.96)_72%)] p-6 sm:min-h-[340px]">
                  {/* Subtle converging diagonal pathway lines */}
                  <svg
                    viewBox="0 0 400 340"
                    className="pointer-events-none absolute inset-0 h-full w-full opacity-55"
                    fill="none"
                    aria-hidden="true"
                  >
                    <path d="M 0 40 L 170 155" stroke="rgba(39,232,242,0.22)" strokeWidth="1" />
                    <path d="M 400 30 L 230 155" stroke="rgba(251,191,36,0.2)" strokeWidth="1" />
                    <path d="M 0 290 L 170 185" stroke="rgba(56,189,248,0.2)" strokeWidth="1" />
                    <path d="M 400 300 L 230 185" stroke="rgba(52,211,153,0.2)" strokeWidth="1" />
                    <circle
                      cx="200"
                      cy="168"
                      r="118"
                      stroke="rgba(39,232,242,0.14)"
                      strokeDasharray="4 8"
                    />
                  </svg>

                  {/* Soft ambient glow ring */}
                  {!reducedMotion ? (
                    <motion.div
                      aria-hidden="true"
                      className="pointer-events-none absolute h-52 w-52 rounded-full bg-[radial-gradient(circle,rgba(39,232,242,0.16)_0%,transparent_70%)]"
                      animate={{ scale: [0.96, 1.08, 0.96], opacity: [0.55, 0.85, 0.55] }}
                      transition={{ duration: 5, repeat: Infinity, ease: 'easeInOut' }}
                    />
                  ) : null}

                  {/* Official Transparent Lockup — WebP with original PNG fallback */}
                  <picture className="relative z-10 flex w-full max-w-[290px] justify-center">
                    <source srcSet="/assets/brand/lifeline-grid-lockup-official.webp" type="image/webp" />
                    <img
                      src="/assets/brand/lifeline-grid-lockup-official.png"
                      alt="Lifeline Grid — Every Second to Care"
                      width={290}
                      height={290}
                      className="h-auto w-full max-w-[290px] object-contain drop-shadow-[0_14px_30px_rgba(0,0,0,0.55)] select-none"
                      decoding="async"
                    />
                  </picture>

                  {/* Subtle ecosystem labels framing the logo */}
                  {ORBIT_LABELS.map((item) => (
                    <span
                      key={item.label}
                      style={{
                        top: 'top' in item ? item.top : undefined,
                        bottom: 'bottom' in item ? item.bottom : undefined,
                        left: 'left' in item ? item.left : undefined,
                        right: 'right' in item ? item.right : undefined,
                      }}
                      className="pointer-events-none absolute hidden rounded-full border border-[#27e8f2]/25 bg-[#061826]/85 px-2.5 py-0.5 font-mono text-[9px] font-semibold tracking-[0.06em] text-[#a9c9da] sm:inline-block"
                    >
                      {item.label}
                    </span>
                  ))}
                </div>
              </div>

              {/* Right — Factual About Us Narrative + Explore Simulation CTA */}
              <div className="lg:col-span-7">
                <p className="inline-flex items-center gap-2 rounded-full border border-[#27e8f2]/35 bg-[#09273e]/80 px-3 py-1 font-mono text-[10px] font-bold tracking-[0.14em] text-[#7ef2ff] uppercase">
                  <Activity className="h-3.5 w-3.5 text-[#27e8f2]" aria-hidden="true" />
                  About Lifeline Grid
                </p>

                <MarkerText as="div" gap={180}>
                  <DisplayHeading
                    id="about-heading"
                    className="mt-4 text-2xl font-extrabold leading-tight tracking-tight text-[#f3f7fc] sm:text-3xl lg:text-4xl"
                  >
                    One Connected Journey. A More{' '}
                    <Mark type="underline" color="#35d6c3" strokeWidth={2.5}>
                      Coordinated
                    </Mark>{' '}
                    Emergency Response.
                  </DisplayHeading>
                  <p className="mt-4 text-sm leading-relaxed text-[#c6d8e5] sm:text-[15px]">
                    Emergency coordination often fragments across phone calls, disconnected fleet
                    updates, and unconfirmed hospital transfers. Lifeline Grid brings patients,
                    dispatchers, ambulance crews, hospitals, and clinicians together around{' '}
                    <Mark type="highlight" color="#8b5cf6" className="text-[#f3f7fc]">
                      one auditable Care Mission
                    </Mark>
                    —supporting clearer communication, verified readiness, and closed-loop
                    handovers.
                  </p>
                </MarkerText>

                {/* Three Grounded Platform Pillars */}
                <div className="mt-6 grid gap-3 sm:grid-cols-3">
                  {ECOSYSTEM_PILLARS.map(({ icon: Icon, title, desc }) => (
                    <div
                      key={title}
                      className="rounded-xl border border-[#17445b]/85 bg-[#071c2e]/80 p-3.5"
                    >
                      <Icon className="h-4 w-4 text-[#27e8f2]" aria-hidden="true" />
                      <h3 className="mt-2 font-display text-xs font-bold text-[#eef7fc]">
                        {title}
                      </h3>
                      <p className="mt-1 text-[11px] leading-relaxed text-[#9cb8ca]">{desc}</p>
                    </div>
                  ))}
                </div>

                {/* Prominent Explore Simulation CTA */}
                <div className="mt-7 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setSimulationOpen(true)}
                    className="lg-pub-cta-violet inline-flex cursor-pointer items-center gap-2 rounded-full px-6 py-3 text-sm font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#27e8f2]"
                  >
                    <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                    <span>Explore Simulation</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>

                  <a
                    href="#ecosystem"
                    className="inline-flex items-center gap-2 rounded-full border border-[#27e8f2]/40 bg-[#061c2c]/85 px-5 py-3 text-sm font-bold text-[#eef7fc] no-underline transition-colors hover:border-[#27e8f2] hover:bg-[#0d2d44]"
                  >
                    <span>View Workspaces</span>
                  </a>
                </div>
                <p className="mt-2.5 text-[11px] text-[#8eb0c3]">
                  Official demonstration video · Loads on demand · No sign-in required
                </p>
              </div>
            </div>

            {/* Preserved TRUSTNET Five Canonical Verification States Band */}
            <div id="trustnet" className="mt-9 border-t border-[#17445b] pt-6">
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
                onSelect={onSelectTrustState}
                stages={trustnetStates.map((s) => ({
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

      <PlatformSimulationModal open={simulationOpen} onClose={() => setSimulationOpen(false)} />
    </>
  );
}
