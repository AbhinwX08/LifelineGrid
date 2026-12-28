'use client';

import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import {
  AnimatePresence,
  animate,
  motion,
  useMotionValue,
  useMotionValueEvent,
  useReducedMotion,
  useTransform,
  type MotionValue,
} from 'framer-motion';
import { Sunrise, Sunset } from 'lucide-react';
import { cn } from '../../lib/utils';

/* -------------------------------------------------------------------------- */
/*  Types                                                                     */
/* -------------------------------------------------------------------------- */

export interface SunArcProps {
  place?: string;
  /** Minutes after midnight */
  sunrise?: number;
  sunset?: number;
  /** The real current time, in minutes after midnight. The "Back to now" button returns here. */
  now?: number;
  /** 12 or 24 hour labels */
  clock?: 12 | 24;
  onTimeChange?: (minutes: number) => void;
  className?: string;
}

const W = 360;
const H = 250;
const HORIZON = 158;
const DAY = 1440;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/* -------------------------------------------------------------------------- */
/*  Sky. Every phase of light is a set of colours, blended by sun height.      */
/* -------------------------------------------------------------------------- */

type Sky = { top: string; mid: string; low: string; far: string; near: string; sea: string; sun: string };

/** Keyed by sun elevation: -1 deepest night, 0 on the horizon, 1 noon */
const PHASES: { at: number; sky: Sky }[] = [
  { at: -1, sky: { top: '#070b1f', mid: '#0d1433', low: '#182149', far: '#121a3c', near: '#080c20', sea: '#1b2650', sun: '#dfe6ff' } },
  { at: -0.35, sky: { top: '#10163a', mid: '#26285e', low: '#54407e', far: '#262653', near: '#10122c', sea: '#4a3c78', sun: '#ffd9c2' } },
  { at: -0.06, sky: { top: '#28306f', mid: '#87508f', low: '#f0806c', far: '#5a3a6e', near: '#231c45', sea: '#b05a80', sun: '#ff7d52' } },
  { at: 0.12, sky: { top: '#4a63b4', mid: '#dc8fa2', low: '#ffc98a', far: '#8c6590', near: '#33295a', sea: '#d08a98', sun: '#ffa94d' } },
  { at: 0.4, sky: { top: '#3f86d8', mid: '#8dc2ec', low: '#f3e4c6', far: '#7fa2b4', near: '#2c5f7a', sea: '#8fbccb', sun: '#ffdf7e' } },
  { at: 1, sky: { top: '#1f78d8', mid: '#5fb0f0', low: '#c4e6fb', far: '#74a9c4', near: '#185f8c', sea: '#6fb9dc', sun: '#fff0a8' } },
];

const parse = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

const blend = (a: string, b: string, t: number) => {
  const p = parse(a);
  const q = parse(b);
  return `rgb(${p.map((v, i) => Math.round(v + ((q[i] ?? v) - v) * t)).join(',')})`;
};

export function sunArcSkyAt(e: number, key: keyof Sky): string {
  let i = 0;
  while (i < PHASES.length - 2 && e > (PHASES[i + 1]?.at ?? 1)) i++;
  const a = PHASES[i] ?? PHASES[0]!;
  const b = PHASES[i + 1] ?? PHASES[PHASES.length - 1]!;
  const span = b.at - a.at || 1;
  return blend(a.sky[key], b.sky[key], clamp((e - a.at) / span, 0, 1));
}

export function sunArcElevation(minute: number, sunrise: number, sunset: number): number {
  const noon = (sunrise + sunset) / 2;
  const half = Math.max(1, (sunset - sunrise) / 2);
  const rawDiff = Math.abs(minute - noon);
  const fromNoon = rawDiff > DAY / 2 ? DAY - rawDiff : rawDiff;
  return fromNoon <= half
    ? Math.cos((fromNoon / half) * (Math.PI / 2))
    : -Math.sin(((fromNoon - half) / Math.max(1, DAY / 2 - half)) * (Math.PI / 2));
}

export function sunArcPhaseLabel(elev: number): string {
  if (elev > 0.34) return 'Daylight';
  if (elev > 0) return 'Golden hour';
  if (elev > -0.16) return 'Blue hour';
  if (elev > -0.34) return 'Twilight';
  return 'Night';
}

/** Fixed star field: the same on server and client */
const STARS = Array.from({ length: 46 }, (_, i) => {
  const r = (n: number) => {
    const v = Math.sin(i * 127.1 + n * 311.7) * 43758.5453;
    return v - Math.floor(v);
  };
  return { x: r(1) * W, y: r(2) * (HORIZON - 22), s: 0.5 + r(3) * 0.95, o: 0.35 + r(4) * 0.65 };
});

/** One stroke of light on the water. Tied to the time, so a resting scene costs nothing. */
function Glint({ i, minute, fill }: { i: number; minute: MotionValue<number>; fill: MotionValue<string> }) {
  const w = 27 - i * 1.6 + (i % 2) * 9;
  const x = useTransform(minute, (m) => -w / 2 + Math.sin(m / 9 + i * 1.9) * (2 + i * 0.7));
  return (
    <motion.rect
      style={{ x, fill }}
      y={HORIZON + 5 + i * 9}
      width={w}
      height={2.2}
      rx={1.1}
      opacity={0.95 - i * 0.13}
    />
  );
}

/* -------------------------------------------------------------------------- */
/*  Component                                                                 */
/* -------------------------------------------------------------------------- */

export function SunArc({
  place = 'Current Location',
  sunrise = 384,
  sunset = 1158,
  now = 1104,
  clock = 12,
  onTimeChange,
  className,
}: SunArcProps) {
  const reduce = useReducedMotion();
  const uid = useId().replace(/:/g, '');
  const minute = useMotionValue(clamp(now, 0, DAY));
  const [shown, setShown] = useState(Math.round(clamp(now, 0, DAY - 1)));
  const [held, setHeld] = useState(false);
  const scene = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; x: number; dx: number } | null>(null);

  /** Sun height, crossing 0 exactly at sunrise and sunset. Day and night halves each get their own half-wave. */
  const elevation = (m: number) => sunArcElevation(m, sunrise, sunset);
  const xOf = (m: number) => (m / DAY) * W;
  const yOf = (e: number) => HORIZON - (e > 0 ? e * 112 : e * 28);

  const elev = useTransform(minute, elevation);
  const x = useTransform(minute, xOf);
  const y = useTransform(elev, yOf);
  const gone = useTransform(x, (v) => v - W);
  const top = useTransform(elev, (e) => sunArcSkyAt(e, 'top'));
  const mid = useTransform(elev, (e) => sunArcSkyAt(e, 'mid'));
  const low = useTransform(elev, (e) => sunArcSkyAt(e, 'low'));
  const far = useTransform(elev, (e) => sunArcSkyAt(e, 'far'));
  const near = useTransform(elev, (e) => sunArcSkyAt(e, 'near'));
  const sea = useTransform(elev, (e) => sunArcSkyAt(e, 'sea'));
  const sun = useTransform(elev, (e) => sunArcSkyAt(e, 'sun'));
  const haze = useTransform(elev, [-0.3, 0.05, 0.4], [0, 0.6, 0.18]);
  const stars = useTransform(elev, [-0.5, -0.12], [1, 0]);
  const glow = useTransform(elev, [-0.3, 0, 0.25, 1], [0, 0.95, 0.6, 0.4]);
  const glowSize = useTransform(elev, [-0.2, 0.05, 1], [150, 120, 74]);
  const disc = useTransform(elev, [-0.5, 0, 1], [8, 15, 12]);

  const path = useMemo(() => {
    let d = '';
    for (let m = 0; m <= DAY; m += 12) {
      d += `${m ? 'L' : 'M'}${xOf(m).toFixed(1)} ${yOf(sunArcElevation(m, sunrise, sunset)).toFixed(1)}`;
    }
    return d;
  }, [sunrise, sunset]);

  useMotionValueEvent(minute, 'change', (v) => {
    const m = Math.round(clamp(v, 0, DAY - 1));
    setShown((p) => (p === m ? p : m));
  });

  useEffect(() => {
    if (!drag.current) minute.set(clamp(now, 0, DAY - 1));
  }, [now, minute]);

  const fmt = (m: number) => {
    const t = ((Math.round(m) % DAY) + DAY) % DAY;
    const h = Math.floor(t / 60);
    const mm = String(t % 60).padStart(2, '0');
    return clock === 24 ? `${String(h).padStart(2, '0')}:${mm}` : `${h % 12 || 12}:${mm} ${h < 12 ? 'AM' : 'PM'}`;
  };
  const span = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h ${Math.round(m % 60)} min` : `${Math.round(m)} min`);

  const e = elevation(shown);
  const phase = sunArcPhaseLabel(e);
  const caption =
    shown < sunrise
      ? `Sunrise in ${span(sunrise - shown)}`
      : shown < sunset
        ? `Sunset in ${span(sunset - shown)}`
        : `Sunrise in ${span(DAY - shown + sunrise)}`;
  const away = Math.abs(shown - Math.round(now)) > 1;

  const goTo = (m: number) => {
    const target = clamp(m, 0, DAY - 1);
    onTimeChange?.(Math.round(target));
    if (reduce) {
      minute.set(target);
      return;
    }
    animate(minute, target, { type: 'spring', duration: 0.9, bounce: 0 });
  };

  const toMinute = (clientX: number) => {
    const r = scene.current!.getBoundingClientRect();
    return ((clientX - r.left) / Math.max(1, r.width)) * DAY;
  };

  const down = (ev: PointerEvent<HTMLDivElement>) => {
    if (drag.current || (ev.target as HTMLElement).closest('button')) return;
    ev.currentTarget.setPointerCapture(ev.pointerId);
    minute.stop();
    const m = toMinute(ev.clientX);
    const onSun = Math.abs(m - minute.get()) < 70;
    drag.current = { id: ev.pointerId, x: ev.clientX, dx: onSun ? m - minute.get() : 0 };
    if (!onSun) goTo(clamp(m, 0, DAY - 1));
    setHeld(true);
  };

  const move = (ev: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.id !== ev.pointerId || ev.clientX === d.x) return;
    d.x = ev.clientX;
    minute.set(clamp(toMinute(ev.clientX) - d.dx, 0, DAY - 1));
  };

  const up = (ev: PointerEvent<HTMLDivElement>) => {
    if (drag.current?.id !== ev.pointerId) return;
    drag.current = null;
    setHeld(false);
    onTimeChange?.(Math.round(minute.get()));
  };

  const key = (ev: KeyboardEvent<HTMLDivElement>) => {
    const steps: Record<string, number> = {
      ArrowRight: 10,
      ArrowUp: 10,
      ArrowLeft: -10,
      ArrowDown: -10,
      PageUp: 60,
      PageDown: -60,
    };
    const step = steps[ev.key];
    if (!step) return;
    ev.preventDefault();
    const m = clamp(minute.get() + step, 0, DAY - 1);
    minute.set(m);
    onTimeChange?.(Math.round(m));
  };

  return (
    <div
      className={cn(
        'relative w-full max-w-[380px] select-none overflow-hidden rounded-[22px] border border-[#1d546e]/80 bg-[#061826] text-white shadow-[0_20px_50px_-24px_rgba(0,0,0,0.9)]',
        className
      )}
    >
      <div
        ref={scene}
        role="slider"
        tabIndex={0}
        aria-label={`Time of day in ${place}`}
        aria-valuemin={0}
        aria-valuemax={DAY - 1}
        aria-valuenow={shown}
        aria-valuetext={`${fmt(shown)}, ${phase}. ${caption}`}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onKeyDown={key}
        className={cn('group relative touch-pan-y outline-none', held ? 'cursor-grabbing' : 'cursor-grab')}
      >
        <svg viewBox={`0 0 ${W} ${H + 96}`} className="block w-full" aria-hidden>
          <defs>
            <linearGradient id={`${uid}s`} x1="0" y1="0" x2="0" y2="1">
              <motion.stop offset="0" style={{ stopColor: top }} />
              <motion.stop offset="0.52" style={{ stopColor: mid }} />
              <motion.stop offset="1" style={{ stopColor: low }} />
            </linearGradient>
            <radialGradient id={`${uid}g`}>
              <motion.stop offset="0" style={{ stopColor: sun }} stopOpacity="0.85" />
              <motion.stop offset="0.35" style={{ stopColor: sun }} stopOpacity="0.28" />
              <motion.stop offset="1" style={{ stopColor: sun }} stopOpacity="0" />
            </radialGradient>
            <linearGradient id={`${uid}m`} x1="0" y1="0" x2="0" y2="1">
              <motion.stop offset="0" style={{ stopColor: sea }} />
              <motion.stop offset="0.45" style={{ stopColor: sea }} stopOpacity="0.42" />
              <motion.stop offset="1" style={{ stopColor: sea }} stopOpacity="0" />
            </linearGradient>
            <radialGradient id={`${uid}d`} cx="0.42" cy="0.36" r="0.72">
              <stop offset="0" stopColor="#fff" stopOpacity="0.95" />
              <stop offset="0.5" stopColor="#fff" stopOpacity="0.38" />
              <stop offset="1" stopColor="#fff" stopOpacity="0" />
            </radialGradient>
            <filter id={`${uid}b`} x="-20%" y="-200%" width="140%" height="500%">
              <feGaussianBlur stdDeviation="7 2.4" />
            </filter>
            <clipPath id={`${uid}u`}>
              <rect width={W} height={HORIZON} />
            </clipPath>
            <clipPath id={`${uid}w`}>
              <rect y={HORIZON} width={W} height={H + 96 - HORIZON} />
            </clipPath>
            <clipPath id={`${uid}p`}>
              <motion.rect width={W} height={H} style={{ x: gone }} />
            </clipPath>
          </defs>
          <rect width={W} height={HORIZON + 34} fill={`url(#${uid}s)`} />
          <motion.g style={{ opacity: stars }}>
            {STARS.map((s, i) => (
              <circle key={i} cx={s.x} cy={s.y} r={s.s} fill="#fff" opacity={s.o} />
            ))}
          </motion.g>

          <motion.g style={{ x, y }}>
            <motion.circle r={glowSize} fill={`url(#${uid}g)`} style={{ opacity: glow }} />
          </motion.g>

          {/* Thin bands of haze catch the low light */}
          <motion.g style={{ opacity: haze }} filter={`url(#${uid}b)`}>
            <motion.rect x={196} y={74} width={150} height={5} rx={2.5} style={{ fill: low }} />
            <motion.rect x={24} y={92} width={118} height={4} rx={2} style={{ fill: low }} />
            <motion.rect x={236} y={101} width={96} height={6} rx={3} style={{ fill: sun }} />
          </motion.g>

          {/* The path ahead is faint, the part already travelled is bright */}
          <path d={path} fill="none" stroke="#fff" strokeOpacity={0.36} strokeWidth={1.4} strokeDasharray="0.1 5.2" strokeLinecap="round" />
          <g clipPath={`url(#${uid}p)`}>
            <path d={path} fill="none" stroke="#fff" strokeOpacity={0.85} strokeWidth={1.8} strokeDasharray="0.1 5.2" strokeLinecap="round" />
          </g>

          {/* Above the horizon the sun is whole; below it only a hint shows through the water */}
          <g clipPath={`url(#${uid}u)`}>
            <motion.g style={{ x, y }}>
              <motion.circle r={disc} style={{ fill: sun }} />
              <motion.circle r={disc} fill={`url(#${uid}d)`} />
            </motion.g>
          </g>

          {/* Headlands on both sides keep the horizon clear where the sun comes and goes */}
          <motion.path style={{ fill: far }} d={`M0 ${HORIZON - 14}C22 ${HORIZON - 26} 42 ${HORIZON - 35} 62 ${HORIZON - 26}S92 ${HORIZON - 5} 128 ${HORIZON}H0Z`} />
          <motion.path style={{ fill: far }} d={`M308 ${HORIZON}C322 ${HORIZON - 4} 332 ${HORIZON - 22} 346 ${HORIZON - 24}S356 ${HORIZON - 28} 360 ${HORIZON - 29}V${HORIZON}Z`} />
          <motion.rect y={HORIZON} width={W} height={H + 96 - HORIZON} style={{ fill: near }} />
          <rect y={HORIZON} width={W} height={130} fill={`url(#${uid}m)`} />
          <rect y={HORIZON} width={W} height={0.8} fill="#fff" opacity={0.28} />
          {/* The sun's path on the water sits right under the sun and glints as it moves */}
          <motion.g style={{ x, opacity: glow }}>
            {[0, 1, 2, 3, 4, 5, 6].map((i) => (
              <Glint key={i} i={i} minute={minute} fill={sun} />
            ))}
          </motion.g>
          <motion.path style={{ fill: near }} d={`M0 ${HORIZON + 3}V${HORIZON - 9}C16 ${HORIZON - 15} 34 ${HORIZON - 14} 48 ${HORIZON - 5}C56 ${HORIZON} 66 ${HORIZON + 2} 78 ${HORIZON + 3}Z`} />

          {/* A small boat, always out there */}
          <g transform={`translate(112 ${HORIZON + 13})`}>
            <path d="M-1 -1V-19C6 -14 9 -7 10 -1Z" fill="#fff" opacity={0.82} />
            <path d="M-2.6 -2V-14C-6 -10 -8 -6 -9 -2Z" fill="#fff" opacity={0.58} />
            <motion.path d="M-12 0.6H12.5C11 4.6 8 5.6 5 5.6H-6C-9 5.6 -11 3.6 -12 0.6Z" style={{ fill: near }} />
            <rect x={-7} y={8} width={13} height={1.4} rx={0.7} fill="#fff" opacity={0.3} />
            <rect x={-3} y={11.5} width={7} height={1.2} rx={0.6} fill="#fff" opacity={0.18} />
          </g>

          {[sunrise, sunset].map((m) => (
            <circle key={m} cx={xOf(m)} cy={HORIZON} r={2.6} fill="#fff" />
          ))}

          <g clipPath={`url(#${uid}w)`} opacity={0.42}>
            <motion.g style={{ x, y }}>
              <motion.circle r={disc} style={{ fill: sun }} />
            </motion.g>
          </g>
          <motion.g style={{ x, y }}>
            <circle
              r={21}
              fill="none"
              stroke="#fff"
              strokeWidth={1.4}
              className={cn('transition-opacity duration-200', held ? 'opacity-70' : 'opacity-0 group-focus-visible:opacity-100')}
            />
          </motion.g>
        </svg>

        <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-4 [text-shadow:0_1px_10px_rgba(0,0,0,0.3)]">
          <span className="truncate text-[13px] font-semibold tracking-tight">{place}</span>
          {away ? (
            <span className="shrink-0 rounded-full bg-black/35 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#7ef2f7] backdrop-blur-sm">
              Preview
            </span>
          ) : null}
        </div>

        <div className="pointer-events-none absolute inset-x-4 bottom-[66px] flex items-end justify-between gap-2">
          <div>
            <div className="relative h-5 text-[12.5px] font-medium text-white/80">
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.span
                  key={phase}
                  className="absolute left-0 whitespace-nowrap"
                  initial={{ opacity: 0, filter: 'blur(4px)' }}
                  animate={{ opacity: 1, filter: 'blur(0px)' }}
                  exit={{ opacity: 0, filter: 'blur(4px)' }}
                  transition={{ duration: 0.25 }}
                >
                  {phase}
                </motion.span>
              </AnimatePresence>
            </div>
            <p className="font-mono text-[34px] leading-none font-bold tracking-[-0.04em] tabular-nums">
              {fmt(shown)}
            </p>
          </div>
          <p className="pb-1 text-right text-[12px] font-medium tabular-nums text-white/80">{caption}</p>
        </div>
      </div>

      <div className="absolute inset-x-4 bottom-3 flex h-10 items-center justify-between border-t border-white/[0.16] pt-2 text-[12.5px] font-medium tabular-nums">
        <button
          type="button"
          onClick={() => goTo(sunrise)}
          className="-ml-1.5 flex h-7 cursor-pointer items-center gap-1.5 rounded-full px-2 outline-none transition-[background-color,transform] duration-150 hover:bg-white/10 active:scale-[0.96] focus-visible:ring-2 focus-visible:ring-[#38bfc4]"
        >
          <Sunrise className="h-4 w-4 text-white/75" aria-label="Sunrise" /> {fmt(sunrise)}
        </button>
        <button
          type="button"
          onClick={() => goTo(now)}
          tabIndex={away ? 0 : -1}
          aria-hidden={!away}
          className={cn(
            'h-7 cursor-pointer rounded-full bg-[#38bfc4]/25 px-3 text-[11.5px] font-semibold text-[#e6fcff] outline-none transition-[opacity,background-color,transform] duration-200 hover:bg-[#38bfc4]/35 active:scale-[0.96] focus-visible:ring-2 focus-visible:ring-[#38bfc4]',
            !away && 'pointer-events-none opacity-0'
          )}
        >
          Back to now
        </button>
        <button
          type="button"
          onClick={() => goTo(sunset)}
          className="-mr-1.5 flex h-7 cursor-pointer items-center gap-1.5 rounded-full px-2 outline-none transition-[background-color,transform] duration-150 hover:bg-white/10 active:scale-[0.96] focus-visible:ring-2 focus-visible:ring-[#38bfc4]"
        >
          <Sunset className="h-4 w-4 text-white/75" aria-label="Sunset" /> {fmt(sunset)}
        </button>
      </div>
    </div>
  );
}

export default SunArc;
