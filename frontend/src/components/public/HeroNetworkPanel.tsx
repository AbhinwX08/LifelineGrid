import { motion, useReducedMotion } from 'framer-motion';
import { Ambulance, Building2, CheckCircle2, Clock, Radio, ShieldCheck } from 'lucide-react';

export interface HeroNetworkPanelProps {
  /** Optional real aggregate counts from `/api/v1/public/stats` (synthetic seed DB). */
  hospitalCount?: number | null;
  ambulanceCount?: number | null;
}

// Smooth arterial route connecting Incident (92, 212) -> Ambulance (258, 134) -> City General Hospital (422, 84)
const ACTIVE_ROUTE_PATH =
  'M 92 212 L 154 212 Q 168 212 168 198 L 168 148 Q 168 134 182 134 L 298 134 Q 312 134 312 120 L 312 98 Q 312 84 326 84 L 422 84';

const ALT_ROUTE_NORTH = 'M 168 148 L 168 74 Q 168 62 180 62 L 246 62';
const ALT_ROUTE_SOUTH = 'M 298 134 L 298 198 Q 298 210 310 210 L 392 210';

const CITY_BLOCKS = [
  { x: 24, y: 26, w: 62, h: 42 },
  { x: 100, y: 26, w: 54, h: 42 },
  { x: 184, y: 24, w: 50, h: 28 },
  { x: 268, y: 24, w: 64, h: 36 },
  { x: 348, y: 24, w: 54, h: 44 },
  { x: 420, y: 24, w: 72, h: 42 },
  { x: 24, y: 84, w: 56, h: 48 },
  { x: 96, y: 84, w: 58, h: 48 },
  { x: 184, y: 82, w: 112, h: 38 },
  { x: 328, y: 100, w: 58, h: 46 },
  { x: 400, y: 108, w: 92, h: 40 },
  { x: 24, y: 150, w: 56, h: 44 },
  { x: 100, y: 150, w: 52, h: 44 },
  { x: 184, y: 152, w: 96, h: 42 },
  { x: 322, y: 162, w: 60, h: 36 },
  { x: 414, y: 166, w: 78, h: 36 },
  { x: 24, y: 226, w: 128, h: 30 },
  { x: 184, y: 214, w: 96, h: 42 },
  { x: 314, y: 224, w: 178, h: 32 },
] as const;

/**
 * Right-side hero panel — Emergency Response Network Visualization.
 * Clearly distinguishes illustrative synthetic routing from live backend aggregate counts.
 */
export function HeroNetworkPanel({ hospitalCount, ambulanceCount }: HeroNetworkPanelProps) {
  const reducedMotion = useReducedMotion();

  return (
    <figure className="lg-pub-card relative overflow-hidden p-2.5 sm:p-3">
      <figcaption className="sr-only">
        Illustrative emergency response network diagram showing an emergency incident connected via a
        demonstration route to ambulance AMB-DEMO-014 and City General Hospital with confirmed
        referral coordination. All routing, markers, and ETAs are synthetic demonstration data.
      </figcaption>

      {/* Primary Map Canvas */}
      <div className="relative h-[292px] overflow-hidden rounded-[14px] border border-[#17445b]/80 bg-[#03101d] sm:h-[318px]">
        {/* Subtle base texture (WebP 44 KB vs 617 KB JPG) */}
        <picture>
          <source srcSet="/assets/dispatcher/dark-city-map.webp" type="image/webp" />
          <img
            src="/assets/dispatcher/dark-city-map.jpg"
            alt=""
            aria-hidden="true"
            width={1200}
            height={700}
            decoding="async"
            fetchPriority="high"
            className="h-full w-full object-cover object-center opacity-20 mix-blend-luminosity"
          />
        </picture>

        {/* Restrained atmospheric glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_54%_46%,rgba(0,213,232,0.16)_0%,rgba(4,18,32,0.72)_58%,rgba(2,10,19,0.92)_100%)]"
        />

        {/* Crisp Vector City Grid + Network Layer */}
        <svg
          viewBox="0 0 520 274"
          className="absolute inset-0 h-full w-full"
          preserveAspectRatio="xMidYMid slice"
          aria-hidden="true"
        >
          <defs>
            <pattern id="lg-hero-grid" width="26" height="26" patternUnits="userSpaceOnUse">
              <path
                d="M 26 0 L 0 0 0 26"
                fill="none"
                stroke="rgba(39,232,242,0.065)"
                strokeWidth="0.7"
              />
            </pattern>
            <filter id="lg-route-glow" x="-30%" y="-30%" width="160%" height="160%">
              <feGaussianBlur stdDeviation="3.4" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
            <linearGradient id="lg-route-grad" x1="0%" y1="100%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#ff5f74" />
              <stop offset="32%" stopColor="#27e8f2" />
              <stop offset="100%" stopColor="#00d6a3" />
            </linearGradient>
          </defs>

          {/* Background coordinate grid */}
          <rect width="520" height="274" fill="url(#lg-hero-grid)" />

          {/* Urban blocks */}
          <g fill="rgba(10,36,56,0.52)" stroke="rgba(39,232,242,0.09)" strokeWidth="0.8">
            {CITY_BLOCKS.map((b, i) => (
              <rect key={i} x={b.x} y={b.y} width={b.w} height={b.h} rx="4" />
            ))}
          </g>

          {/* Secondary roads */}
          <g stroke="rgba(79,138,166,0.22)" strokeWidth="1.2" fill="none">
            <path d="M 0 76 H 520" />
            <path d="M 0 142 H 520" />
            <path d="M 0 202 H 520" />
            <path d="M 90 0 V 274" />
            <path d="M 176 0 V 274" />
            <path d="M 306 0 V 274" />
            <path d="M 404 0 V 274" />
          </g>

          {/* Major arterial roads */}
          <g stroke="rgba(39,232,242,0.16)" strokeWidth="2.8" fill="none">
            <path d="M 0 134 H 520" />
            <path d="M 0 212 H 520" />
            <path d="M 168 0 V 274" />
            <path d="M 312 0 V 274" />
          </g>

          {/* Alternate standby hospital network links (dashed) */}
          <g stroke="rgba(126,242,255,0.28)" strokeWidth="1.2" strokeDasharray="4 4" fill="none">
            <path d={ALT_ROUTE_NORTH} />
            <path d={ALT_ROUTE_SOUTH} />
          </g>

          {/* Active illustrative response route — under-glow */}
          <path
            d={ACTIVE_ROUTE_PATH}
            fill="none"
            stroke="#27e8f2"
            strokeOpacity="0.24"
            strokeWidth="8"
            strokeLinecap="round"
            strokeLinejoin="round"
            filter="url(#lg-route-glow)"
          />

          {/* Active illustrative response route — core stroke */}
          <motion.path
            d={ACTIVE_ROUTE_PATH}
            fill="none"
            stroke="url(#lg-route-grad)"
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            initial={reducedMotion ? false : { pathLength: 0.15, opacity: 0.45 }}
            animate={{ pathLength: 1, opacity: 1 }}
            transition={
              reducedMotion ? { duration: 0 } : { duration: 1.35, ease: [0.22, 1, 0.36, 1] }
            }
          />

          {/* Subtle travelling highlight along route */}
          {!reducedMotion && (
            <motion.path
              d={ACTIVE_ROUTE_PATH}
              fill="none"
              stroke="#eafcff"
              strokeWidth="2"
              strokeLinecap="round"
              strokeDasharray="24 420"
              initial={{ strokeDashoffset: 444 }}
              animate={{ strokeDashoffset: 0 }}
              transition={{
                duration: 3.4,
                repeat: Infinity,
                ease: 'linear',
                repeatDelay: 0.6,
              }}
            />
          )}

          {/* Secondary Nearby Hospital Node 1 (North) */}
          <g transform="translate(246, 62)">
            <circle r="9" fill="rgba(5,24,40,0.92)" stroke="rgba(126,242,255,0.5)" strokeWidth="1.2" />
            <path d="M -3.5 0 H 3.5 M 0 -3.5 V 3.5" stroke="#7ef2ff" strokeWidth="1.6" strokeLinecap="round" />
          </g>

          {/* Secondary Nearby Hospital Node 2 (South) */}
          <g transform="translate(392, 210)">
            <circle r="9" fill="rgba(5,24,40,0.92)" stroke="rgba(126,242,255,0.45)" strokeWidth="1.2" />
            <path d="M -3.5 0 H 3.5 M 0 -3.5 V 3.5" stroke="#7ef2ff" strokeWidth="1.6" strokeLinecap="round" />
          </g>

          {/* Incident Origin Marker (Pulsing Coral/Rose) */}
          <g transform="translate(92, 212)">
            {!reducedMotion && (
              <motion.circle
                r="10"
                fill="none"
                stroke="#ff5f74"
                strokeWidth="1.8"
                initial={{ r: 8, opacity: 0.8 }}
                animate={{ r: 24, opacity: 0 }}
                transition={{ duration: 2.2, repeat: Infinity, ease: 'easeOut' }}
              />
            )}
            <circle r="11" fill="rgba(255,77,97,0.22)" stroke="#ff5f74" strokeWidth="1.5" />
            <circle r="4.5" fill="#ff5f74" />
          </g>

          {/* Assigned Receiving Hospital Marker (City General Hospital) */}
          <g transform="translate(422, 84)">
            {!reducedMotion && (
              <motion.circle
                r="13"
                fill="none"
                stroke="#00d6a3"
                strokeWidth="1.5"
                initial={{ r: 12, opacity: 0.65 }}
                animate={{ r: 26, opacity: 0 }}
                transition={{ duration: 2.6, repeat: Infinity, ease: 'easeOut' }}
              />
            )}
            <circle r="14" fill="rgba(0,201,154,0.2)" stroke="#00d6a3" strokeWidth="2" />
            <circle r="9" fill="#051828" />
            <path d="M -4.2 0 H 4.2 M 0 -4.2 V 4.2" stroke="#7ef2d4" strokeWidth="2.2" strokeLinecap="round" />
          </g>

          {/* Active Ambulance Marker along route */}
          <g transform="translate(242, 134)">
            {!reducedMotion && (
              <motion.circle
                r="12"
                fill="none"
                stroke="#27e8f2"
                strokeWidth="1.5"
                initial={{ r: 11, opacity: 0.7 }}
                animate={{ r: 23, opacity: 0 }}
                transition={{ duration: 2.0, repeat: Infinity, ease: 'easeOut' }}
              />
            )}
            <circle r="12.5" fill="#062235" stroke="#27e8f2" strokeWidth="2" />
            <circle r="3.5" fill="#27e8f2" />
          </g>
        </svg>

        {/* Top Bar: Demo Mode + Illustrative Route Labels */}
        <div className="pointer-events-none absolute top-3 right-3 left-3 flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#ffb547]/45 bg-[#051828]/90 px-2.5 py-1 font-mono text-[9.5px] font-bold tracking-wider text-[#ffd38f] backdrop-blur-md">
            <Radio className="h-3 w-3 text-[#ffb547]" aria-hidden="true" />
            <span>DEMO MODE · SYNTHETIC NETWORK</span>
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#27e8f2]/35 bg-[#051828]/88 px-2.5 py-1 font-mono text-[9.5px] font-bold tracking-wider text-[#7ef2ff] backdrop-blur-md">
            ILLUSTRATIVE ROUTE
          </span>
        </div>

        {/* Floating Label: Nearby Standby Hospitals */}
        <div className="pointer-events-none absolute top-[18%] left-[44%] hidden -translate-x-1/2 rounded-md border border-[#1d516c]/80 bg-[#051828]/85 px-1.5 py-0.5 font-mono text-[8.5px] text-[#9ec7d8] sm:block">
          STANDBY · DEMO
        </div>

        {/* Floating Label: Receiving Hospital Acceptance Card */}
        <motion.div
          initial={reducedMotion ? false : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={reducedMotion ? { duration: 0 } : { delay: 0.25, duration: 0.45 }}
          className="absolute top-[13%] right-3 max-w-[172px] rounded-xl border border-[#00c99a]/45 bg-[#041625]/92 px-2.5 py-2 shadow-lg backdrop-blur-md sm:top-[36%]"
        >
          <div className="flex items-center gap-1.5">
            <Building2 className="h-3.5 w-3.5 shrink-0 text-[#7ef2d4]" aria-hidden="true" />
            <p className="truncate font-display text-[11px] font-bold text-[#eef7fc]">
              City General Hospital
            </p>
          </div>
          <div className="mt-1.5 flex items-center justify-between gap-2 border-t border-[#17445b]/80 pt-1.5 font-mono text-[8.5px]">
            <span className="text-[#96b3c4]">REFERRAL</span>
            <span className="inline-flex items-center gap-1 font-bold text-[#7ef2d4]">
              <CheckCircle2 className="h-2.5 w-2.5" aria-hidden="true" />
              ACCEPTED
            </span>
          </div>
          <div className="mt-0.5 flex items-center justify-between gap-2 font-mono text-[8.5px]">
            <span className="text-[#96b3c4]">COORDINATION</span>
            <span className="font-bold text-[#27e8f2]">CONFIRMED</span>
          </div>
        </motion.div>

        {/* Floating Label: Incident Origin */}
        <div className="pointer-events-none absolute bottom-[27%] left-3 rounded-lg border border-[#ff5f74]/45 bg-[#1b0e19]/88 px-2 py-1 backdrop-blur-md sm:bottom-[10%]">
          <p className="font-mono text-[8.5px] font-bold tracking-wider text-[#ff9aa8]">
            INCIDENT ORIGIN
          </p>
          <p className="text-[10px] font-semibold text-[#ffe6ea]">Sector 17 · Demo</p>
        </div>

        {/* Compact Ambulance Status Panel (bottom-left/right inside map frame) */}
        <motion.div
          initial={reducedMotion ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={reducedMotion ? { duration: 0 } : { delay: 0.15, duration: 0.45 }}
          className="absolute right-3 bottom-3 left-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 rounded-xl border border-[#27e8f2]/35 bg-[#041625]/92 px-3 py-2 shadow-lg backdrop-blur-md sm:left-auto sm:w-[290px]"
        >
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[#27e8f2]/40 bg-[#00d5e8]/15 text-[#7ef2ff]">
              <Ambulance className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0 leading-tight">
              <div className="flex items-center gap-1.5">
                <span className="font-mono text-[10.5px] font-bold text-[#eef7fc]">
                  AMB-DEMO-014
                </span>
                <span className="rounded-full bg-[#00c99a]/20 px-1.5 py-0.5 font-mono text-[8px] font-bold text-[#7ef2d4]">
                  EN ROUTE
                </span>
              </div>
              <p className="truncate text-[9.5px] text-[#9ec7d8]">
                To City General Hospital
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 rounded-lg border border-[#17445b] bg-[#061c2c] px-2 py-1">
            <Clock className="h-3 w-3 text-[#27e8f2]" aria-hidden="true" />
            <div className="leading-none">
              <p className="font-mono text-[10.5px] font-bold text-[#eef7fc] tabular-nums">
                08 min
              </p>
              <p className="font-mono text-[7px] text-[#96b3c4]">SIM ETA</p>
            </div>
          </div>
        </motion.div>
      </div>

      {/* Preserved & Integrated FIELD RESPONSE + HOSPITAL CARE Cards (zero overlap with map) */}
      <div className="mt-2.5 grid gap-2.5 sm:grid-cols-2">
        <div className="flex items-center gap-2.5 rounded-xl border border-[#27e8f2]/35 bg-[#051828]/90 p-2.5">
          <picture className="h-12 w-14 shrink-0">
            <source srcSet="/assets/dispatcher/ambulance-3d.webp" type="image/webp" />
            <img
              src="/assets/dispatcher/ambulance-3d.jpg"
              alt="Emergency ambulance unit illustration"
              width={56}
              height={48}
              decoding="async"
              className="h-12 w-14 rounded-lg border border-[#17445b] object-cover"
            />
          </picture>
          <div className="min-w-0 leading-tight">
            <div className="flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-[#27e8f2]" aria-hidden="true" />
              <p className="font-mono text-[9px] font-bold tracking-wider text-[#27e8f2]">
                FIELD RESPONSE
              </p>
            </div>
            <p className="mt-0.5 truncate text-xs font-bold text-[#eef7fc]">
              Readiness &amp; Handover
            </p>
            {typeof ambulanceCount === 'number' && (
              <p className="mt-0.5 font-mono text-[8.5px] text-[#96b3c4]">
                {ambulanceCount} seeded demo units
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2.5 rounded-xl border border-[#00c99a]/35 bg-[#051828]/90 p-2.5">
          <picture className="h-12 w-14 shrink-0">
            <source srcSet="/assets/patient/hero-hospital.webp" type="image/webp" />
            <img
              src="/assets/patient/hero-hospital.jpg"
              alt="Hospital emergency coordination facility illustration"
              width={56}
              height={48}
              decoding="async"
              className="h-12 w-14 rounded-lg border border-[#17445b] object-cover"
            />
          </picture>
          <div className="min-w-0 leading-tight">
            <div className="flex items-center gap-1.5">
              <ShieldCheck className="h-2.5 w-2.5 text-[#7ef2d4]" aria-hidden="true" />
              <p className="font-mono text-[9px] font-bold tracking-wider text-[#7ef2d4]">
                HOSPITAL CARE
              </p>
            </div>
            <p className="mt-0.5 truncate text-xs font-bold text-[#eef7fc]">
              Closed-Loop Referrals
            </p>
            {typeof hospitalCount === 'number' && (
              <p className="mt-0.5 font-mono text-[8.5px] text-[#96b3c4]">
                {hospitalCount} seeded demo hospitals
              </p>
            )}
          </div>
        </div>
      </div>
    </figure>
  );
}
