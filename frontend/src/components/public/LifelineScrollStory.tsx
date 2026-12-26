import { useEffect, useRef, useState } from 'react';
import {
  motion,
  useMotionValueEvent,
  useScroll,
  useSpring,
  useTransform,
  type MotionValue,
} from 'framer-motion';
import {
  Ambulance,
  ArrowRight,
  Building2,
  CheckCircle2,
  Headset,
  ShieldCheck,
  Stethoscope,
  UserRound,
  type LucideIcon,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import '../../styles/lifeline-scroll-story.css';

/* ============================================================================
 * Lifeline Grid — Cinematic Scroll Story
 * Adapted from Stone House Scroll Hero (@systra-tools) scroll choreography.
 * Replaces all architectural/villa imagery with Lifeline Grid emergency
 * coordination beats backed by real local assets & design-system visuals.
 * Zero audio, zero scroll hijacking, full reduced-motion & mobile fallback.
 * ============================================================================ */

interface StoryScene {
  num: string;
  role: string;
  eyebrow: string;
  description: string;
  highlight: string;
  image: string | null;
  imageAlt: string;
  gradientBg: string;
  Icon: LucideIcon;
  ctaLabel: string;
  ctaTo: string;
}

const STORY_SCENES: readonly StoryScene[] = [
  {
    num: '01',
    role: 'Patient Emergency',
    eyebrow: 'First Request · Privacy-First',
    description:
      'Patients or authorized callers initiate a Care Mission with essential location context while keeping official 112 / 108 emergency access permanently visible.',
    highlight: 'One emergency request starts a single auditable mission record.',
    image: '/assets/patient/hero-hospital.jpg',
    imageAlt: 'Hospital campus prepared for coordinated emergency patient intake',
    gradientBg: 'linear-gradient(135deg, #101c2c 0%, #172a40 50%, #07444b 100%)',
    Icon: UserRound,
    ctaLabel: 'Open Emergency Intake',
    ctaTo: '/intake',
  },
  {
    num: '02',
    role: 'Intelligent Dispatch',
    eyebrow: 'Eligibility-First · Coverage Guard',
    description:
      'Human dispatchers evaluate TRUSTNET-verified ambulance readiness, clinical capabilities, and district coverage before confirming any assignment.',
    highlight: 'Human authority retained on every dispatch decision.',
    image: '/assets/dispatcher/dark-city-map.jpg',
    imageAlt: 'Regional emergency dispatch operations map backdrop (synthetic demonstration)',
    gradientBg: 'linear-gradient(135deg, #101c2c 0%, #203c56 100%)',
    Icon: Headset,
    ctaLabel: 'Explore Dispatcher Workspace',
    ctaTo: '/login?workspace=DISPATCHER',
  },
  {
    num: '03',
    role: 'Ambulance Response',
    eyebrow: 'Field Readiness · Live Status',
    description:
      'Assigned ambulance crews acknowledge missions, confirm shift readiness through TRUSTNET, and share structured field observations in real time.',
    highlight: 'ETA labels explicitly surface simulated vs live routing provenance.',
    image: '/assets/dispatcher/ambulance-3d.jpg',
    imageAlt: 'Emergency ambulance vehicle illustration prepared for dispatch response',
    gradientBg: 'linear-gradient(135deg, #0d2233 0%, #103847 100%)',
    Icon: Ambulance,
    ctaLabel: 'Explore Crew Workspace',
    ctaTo: '/login?workspace=AMBULANCE',
  },
  {
    num: '04',
    role: 'Hospital Preparation',
    eyebrow: 'Closed-Loop Referrals · Capacity Check',
    description:
      'Receiving hospitals review incoming referral packets, confirm bed capacity separately from acceptance, and explicitly accept, clarify, or decline referrals.',
    highlight: 'No silent acceptance — every hospital decision is auditable.',
    image: '/assets/patient/hospital-thumb.jpg',
    imageAlt: 'Receiving hospital emergency department building visual',
    gradientBg: 'linear-gradient(135deg, #101c2c 0%, #17344d 100%)',
    Icon: Building2,
    ctaLabel: 'Explore Hospital Workspace',
    ctaTo: '/login?workspace=HOSPITAL',
  },
  {
    num: '05',
    role: 'Clinical Handover',
    eyebrow: 'Versioned Packets · Clinician Review',
    description:
      'Authorized clinicians inspect crew-submitted referral packets in the frosted Clinical Referral Packet viewer, request clarifications, and record append-only review notes.',
    highlight: 'Zero overwritten notes — every packet revision preserves provenance.',
    image: null,
    imageAlt: 'Design-system schematic representing clinical handover packet verification',
    gradientBg: 'linear-gradient(135deg, #101c2c 0%, #172a40 48%, #074f52 100%)',
    Icon: Stethoscope,
    ctaLabel: 'Explore Clinician Workspace',
    ctaTo: '/login?workspace=CLINICIAN',
  },
  {
    num: '06',
    role: 'Coordinated Care',
    eyebrow: 'Closed Loop · TRUSTNET Audit Trail',
    description:
      'Arrival confirmation and handover acknowledgement connect patients, dispatchers, crews, hospitals, and clinicians along one traceable timeline.',
    highlight: 'One emergency. One Care Mission. Every critical connection.',
    image: null,
    imageAlt: 'Connected healthcare network visualization using Lifeline Grid design tokens',
    gradientBg: 'linear-gradient(135deg, #0b1b29 0%, #172a40 45%, #007d73 100%)',
    Icon: CheckCircle2,
    ctaLabel: 'Sign In to Platform',
    ctaTo: '/login',
  },
];

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smoothstep = (t: number) => t * t * (3 - 2 * t);
const risenAt = (s: number, i: number) => (i <= 0 ? 1 : smoothstep(clamp01((s - (i - 1) - 0.16) / 0.64)));

function StorySheet({
  step,
  index,
  scene,
}: {
  step: MotionValue<number>;
  index: number;
  scene: StoryScene;
}) {
  const isLast = index === STORY_SCENES.length - 1;
  const Icon = scene.Icon;

  const y = useTransform(step, (s) => {
    const enter = (1 - risenAt(s, index)) * 100;
    const nudgeUp = isLast ? 0 : risenAt(s, index + 1) * 10;
    return `${(enter - nudgeUp).toFixed(3)}%`;
  });
  const mediaY = useTransform(step, (s) => `${(-(1 - risenAt(s, index)) * 28).toFixed(3)}%`);
  const mediaScale = useTransform(step, (s) => 1.07 - 0.07 * risenAt(s, index));
  const dimOpacity = useTransform(step, (s) => (isLast ? 0 : risenAt(s, index + 1) * 0.55));

  return (
    <motion.div
      className="lg-story-sheet"
      style={{ y, zIndex: index + 1, background: scene.gradientBg }}
      aria-hidden={false}
    >
      {scene.image ? (
        <motion.img
          src={scene.image}
          alt={scene.imageAlt}
          loading={index === 0 ? 'eager' : 'lazy'}
          decoding="async"
          className="lg-story-sheet-media"
          style={{ y: mediaY, scale: mediaScale }}
        />
      ) : (
        <motion.div
          className="absolute inset-0 flex items-center justify-center p-10"
          style={{ y: mediaY, scale: mediaScale }}
          aria-hidden="true"
        >
          <div className="relative flex h-full w-full items-center justify-center rounded-2xl border border-[#23c7b7]/25 bg-[#101c2c]/35">
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_45%,rgba(35,199,183,0.22),transparent_62%)]" />
            <div className="relative z-10 flex flex-col items-center gap-4 text-center">
              <span className="flex h-20 w-20 items-center justify-center rounded-3xl border border-[#23c7b7]/55 bg-[#00a99d]/20 text-[#ddf5f1] shadow-[0_0_40px_rgba(0,169,157,0.3)]">
                <Icon className="h-10 w-10" aria-hidden="true" />
              </span>
              <div className="flex flex-wrap items-center justify-center gap-2 font-mono text-[11px] font-bold tracking-wider text-[#ddf5f1]/85">
                <span className="rounded-full border border-[#23c7b7]/45 bg-[#101c2c]/80 px-3 py-1">
                  STAGE {scene.num}
                </span>
                <span className="rounded-full border border-[#00a99d]/45 bg-[#00a99d]/20 px-3 py-1">
                  {scene.role.toUpperCase()}
                </span>
              </div>
              {index === 5 ? (
                <div className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-[#7ef2d4]/45 bg-[#061c2c]/80 px-3.5 py-1.5 font-mono text-[10px] font-bold text-[#7ef2d4]">
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  AUDITABLE CARE MISSION TIMELINE
                </div>
              ) : null}
            </div>
          </div>
        </motion.div>
      )}

      <div className="lg-story-sheet-gradient" aria-hidden="true" />
      <motion.div className="lg-story-sheet-dim" style={{ opacity: dimOpacity }} aria-hidden="true" />

      <div className="lg-story-sheet-caption">
        <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-[#23c7b7]/50 bg-[#101c2c]/80 px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-[#23c7b7]">
          <Icon className="h-3 w-3" aria-hidden="true" />
          {scene.num} · {scene.eyebrow}
        </span>
        <h3 className="font-display text-2xl font-extrabold text-white drop-shadow-sm">
          {scene.role}
        </h3>
        <p className="max-w-lg text-xs font-medium text-[#ddf5f1]/90">
          {scene.highlight}
        </p>
      </div>
    </motion.div>
  );
}

export function LifelineScrollStory() {
  const [reducedMotion, setReducedMotion] = useState(false);
  const [isDesktop, setIsDesktop] = useState(true);
  const [activeIndex, setActiveIndex] = useState(0);
  const trackRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const widthMq = window.matchMedia('(min-width: 1024px)');
    const motionMq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setIsDesktop(widthMq.matches);
    setReducedMotion(motionMq.matches);
    const onWidth = () => setIsDesktop(widthMq.matches);
    const onMotion = () => setReducedMotion(motionMq.matches);
    widthMq.addEventListener('change', onWidth);
    motionMq.addEventListener('change', onMotion);
    return () => {
      widthMq.removeEventListener('change', onWidth);
      motionMq.removeEventListener('change', onMotion);
    };
  }, []);

  const useStickyChoreography = isDesktop && !reducedMotion;

  const { scrollYProgress } = useScroll({
    target: trackRef,
    offset: ['start start', 'end end'],
  });
  const smoothProgress = useSpring(scrollYProgress, {
    stiffness: 165,
    damping: 30,
    mass: 0.38,
    restDelta: 0.0005,
  });
  const stepValue = useTransform(smoothProgress, (v) => v * (STORY_SCENES.length - 1));
  const progressScaleX = useTransform(smoothProgress, [0, 1], [0.06, 1]);

  useMotionValueEvent(stepValue, 'change', (s) => {
    const next = Math.min(STORY_SCENES.length - 1, Math.max(0, Math.floor(s + 0.45)));
    setActiveIndex((prev) => (prev === next ? prev : next));
  });

  const handleJumpToStage = (index: number) => {
    setActiveIndex(index);
    const el = trackRef.current;
    if (!el || !useStickyChoreography) return;
    const rect = el.getBoundingClientRect();
    const docTop = window.scrollY + rect.top;
    const scrollable = Math.max(1, el.offsetHeight - window.innerHeight * 0.85);
    const ratio = index / (STORY_SCENES.length - 1);
    window.scrollTo({
      top: docTop + scrollable * ratio,
      behavior: reducedMotion ? 'auto' : 'smooth',
    });
  };

  const activeScene = STORY_SCENES[activeIndex] ?? STORY_SCENES[0]!;

  return (
    <section
      id="coordination-story"
      aria-labelledby="lg-story-heading"
      className="lg-story-section border-y border-[#17445b]/60"
    >
      {/* Editorial Intro Header */}
      <motion.div
        className="lg-story-intro"
        initial={reducedMotion ? false : { opacity: 0, y: 20 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 'some' }}
        transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
      >
        <span className="inline-flex items-center gap-2 rounded-full border border-[#23c7b7]/45 bg-[#00a99d]/15 px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[#23c7b7]">
          Coordinated Care Story · Synthetic Demo Visuals
        </span>
        <h2 id="lg-story-heading" className="lg-story-headline mt-4">
          <span className="lg-story-mask">One Emergency.</span>
          <span className="lg-story-mask lg-story-headline-accent">
            Every Critical Connection.
          </span>
        </h2>
        <p className="lg-story-sub">
          From the first emergency request to ambulance response, hospital preparation and
          clinical handover, Lifeline Grid connects every critical step through one coordinated
          platform.
        </p>
      </motion.div>

      {/* Desktop Scroll-Linked Stage OR Tablet/Mobile/Reduced-Motion Vertical Story */}
      {useStickyChoreography ? (
        <div ref={trackRef} className="lg-story-track">
          <div className="lg-story-sticky">
            {/* Rising Stacked Visual Frame */}
            <div className="lg-story-frame" role="region" aria-label="Emergency response sequence visual">
              {STORY_SCENES.map((scene, i) => (
                <StorySheet key={scene.num} step={stepValue} index={i} scene={scene} />
              ))}
            </div>

            {/* Right Narrative Index */}
            <div className="lg-story-index-col">
              <div className="flex items-center justify-between gap-2 font-mono text-[10px] font-bold uppercase tracking-widest text-[#b8c8d6]">
                <span>Scroll to advance stages</span>
                <span className="text-[#23c7b7]">
                  {activeScene.num} / 0{STORY_SCENES.length}
                </span>
              </div>
              <div className="lg-story-progress-bar" aria-hidden="true">
                <motion.div className="lg-story-progress-fill" style={{ scaleX: progressScaleX }} />
              </div>

              <ol className="lg-story-list" aria-label="Six connected Lifeline Grid roles">
                {STORY_SCENES.map((scene, i) => {
                  const active = i === activeIndex;
                  return (
                    <li key={scene.num}>
                      <button
                        type="button"
                        data-active={active ? 'true' : 'false'}
                        aria-current={active ? 'step' : undefined}
                        onClick={() => handleJumpToStage(i)}
                        className="lg-story-item-btn"
                      >
                        <span className="lg-story-item-num">{scene.num}</span>
                        <span className="lg-story-item-title">{scene.role}</span>
                      </button>
                    </li>
                  );
                })}
              </ol>

              <div className="lg-story-desc-box" aria-live="polite">
                <p key={activeScene.num}>{activeScene.description}</p>
              </div>

              <div className="pt-1">
                <Link
                  to={activeScene.ctaTo}
                  className="inline-flex items-center gap-2 rounded-full border border-[#23c7b7]/55 bg-[#077d73] px-5 py-2.5 text-xs font-bold text-white no-underline transition-colors hover:bg-[#00a99d] focus-visible:outline-2 focus-visible:outline-[#23c7b7]"
                >
                  <span>{activeScene.ctaLabel}</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* Simplified accessible vertical sequence for mobile, tablet & reduced motion */
        <div className="lg-story-vertical" role="list" aria-label="Six connected emergency response roles">
          {STORY_SCENES.map((scene) => {
            const Icon = scene.Icon;
            return (
              <article
                key={scene.num}
                role="listitem"
                className="overflow-hidden rounded-2xl border border-[#1d516c] bg-[#101c2c] shadow-lg"
              >
                <div
                  className="relative h-44 w-full overflow-hidden"
                  style={{ background: scene.gradientBg }}
                >
                  {scene.image ? (
                    <img
                      src={scene.image}
                      alt={scene.imageAlt}
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center">
                      <span className="flex h-16 w-16 items-center justify-center rounded-2xl border border-[#23c7b7]/50 bg-[#00a99d]/20 text-[#ddf5f1]">
                        <Icon className="h-8 w-8" aria-hidden="true" />
                      </span>
                    </div>
                  )}
                  <div className="lg-story-sheet-gradient" aria-hidden="true" />
                  <span className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 rounded-full border border-[#23c7b7]/50 bg-[#101c2c]/85 px-2.5 py-1 font-mono text-[10px] font-bold text-[#23c7b7]">
                    {scene.num} · {scene.role}
                  </span>
                </div>
                <div className="space-y-2 p-4">
                  <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#7ef2d4]">
                    {scene.eyebrow}
                  </p>
                  <p className="text-xs leading-relaxed text-[#ddf5f1]/90">{scene.description}</p>
                  <Link
                    to={scene.ctaTo}
                    className="inline-flex items-center gap-1 text-xs font-bold text-[#23c7b7] no-underline hover:underline"
                  >
                    <span>{scene.ctaLabel}</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}

export default LifelineScrollStory;
