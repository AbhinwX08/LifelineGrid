import * as React from 'react';
import { createPortal } from 'react-dom';
import { Mark, MarkerText } from '../ui/kokonut-marker-text';

/* ============================================================================
 * Lifeline Grid — SkateDeckRail (Adapted from @dhxwhy)
 * Preserves hanging-rail spring physics, hooks, tags, 3D turn lift, drag
 * threshold, carousel fallback on narrow viewports, keyboard navigation, and
 * accessible detail modal with focus trap & restoration.
 * Adapted strictly to Lifeline Grid's Midnight/Navy/Teal design tokens.
 * ============================================================================ */

export interface SkateDeck {
  id: string;
  name: string;
  series?: string;
  width?: string;
  description?: string;
  image: string;
  gripImage?: string;
  tag?: string;
  details?: string[];
  accentHex?: string;
}

export interface SkateDeckRailLabels {
  graphic: string;
  grip: string;
  close: string;
  open: string;
}

export interface SkateDeckRailProps extends React.ComponentProps<'section'> {
  items: SkateDeck[];
  eyebrow?: string;
  heading?: string;
  subheading?: string;
  caption?: string;
  action?: React.ReactNode;
  detailAction?: (deck: SkateDeck, index: number) => React.ReactNode;
  autoplay?: boolean;
  interval?: number;
  active?: number | null;
  onActiveChange?: (index: number | null) => void;
  onOpenChange?: (index: number | null) => void;
  labels?: SkateDeckRailLabels;
}

const DECK_ASPECT = 0.357;
const PERSPECTIVE = 950;
const LIFT_Z = 42;
const LIFT_SCALE = 0.055;
const GAP = 0.075;
const FRONT_EXTRA = 0.28;
const MAX_H = 440;
const MIN_RAIL_H = 220;
const CAROUSEL_MAX_H = 430;
const EDGE = 28;
const RAIL_TOP = 14;
const RAIL_Y = 0.022;
const HOOK_LEN = 0.082;
const HOLE_Y = 0.034;
const FOOT_PX = 36;
const FOOT = 0.1;
const STAGE_K = 1 + RAIL_Y + HOOK_LEN - HOLE_Y + FOOT;
const SWING_K = 26;
const SWING_DAMP = 2.4;
const SWING_LIMIT = 11;
const COUPLE = 0.032;
const HANG_SHARE = 0.3;
const RAD = Math.PI / 180;
const DEFAULT_LABELS: SkateDeckRailLabels = {
  graphic: 'Preview',
  grip: 'Capabilities',
  close: 'Close',
  open: 'Inspect',
};

const DECK_PATH =
  'M4,124 C4,42 62,4 150,4 C238,4 296,42 296,124 L296,716 C296,798 238,836 150,836 C62,836 4,798 4,716 Z';
const FALLBACK_MASK = `url("data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 300 840' preserveAspectRatio='none'><path d='${DECK_PATH}'/></svg>`
)}")`;
const RAIL_GRADIENT =
  'linear-gradient(to bottom, #92b8d4 0%, #e4f2fb 18%, #34546f 48%, #101e30 82%, #080f1c 100%)';
const REST_SHADE =
  'linear-gradient(90deg, rgba(0,0,0,0.28), rgba(0,0,0,0.08) 46%, rgba(0,0,0,0.01))';
const BRACKET_GRADIENT =
  'linear-gradient(to right, #7a9fb8, #29435b 54%, #0b1525)';

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function restAngle(i: number) {
  return -7 - ((i * 5 + 3) % 6);
}

function maskStyle(mask: string, fallback: boolean): React.CSSProperties {
  const value = `${mask} center / ${fallback ? '100% 100%' : 'contain'} no-repeat`;
  return { WebkitMask: value, mask: value };
}

function tagScale(h: number) {
  return clamp(h / 300, 0.82, 1);
}

function railThickness(h: number) {
  return Math.max(8, Math.round(h * 0.032));
}

function stageGeometry(h: number) {
  const railY = Math.round(RAIL_TOP + RAIL_Y * h);
  const top = railY + (HOOK_LEN - HOLE_Y) * h;
  return {
    railY,
    railT: railThickness(h),
    top,
    height: Math.round(top + h + FOOT_PX + FOOT * h),
  };
}

function hookGeometry(h: number) {
  const r = railThickness(h) / 2;
  const t = Math.max(1.7, h * 0.0078);
  const rc = r * 0.95 + t * 0.6;
  const lift = r * 0.25;
  const length = HOOK_LEN * h;
  const pad = t + 3;
  const cx = pad + t / 2;
  const cy = r + rc + pad;
  const width = cx + 2 * rc + pad + t;
  const height = cy + length + pad;
  const f = (n: number) => n.toFixed(2);
  return {
    t,
    rc,
    cx,
    cy,
    width,
    height,
    left: -cx,
    top: HOLE_Y * h - (cy + length),
    pivotX: rc,
    pivotY: -(HOOK_LEN - HOLE_Y) * h - lift,
    shank: `M${f(cx)},${f(cy + length)} L${f(cx)},${f(cy - lift)}`,
    curl: `M${f(cx)},${f(cy - lift)} A${f(rc)},${f(rc)} 0 0 1 ${f(cx + 2 * rc)},${f(cy - lift)} L${f(cx + 2 * rc)},${f(cy + r * 0.3)}`,
    curlX: cx + rc,
    curlY: cy - lift,
  };
}

function HookDefs({ uid, h }: { uid: string; h: number }) {
  const g = hookGeometry(h);
  const inner = Math.max(0, (g.rc - g.t / 2) / (g.rc + g.t / 2));
  const span = 1 - inner;
  return (
    <svg aria-hidden="true" width="0" height="0" className="absolute" focusable="false">
      <defs>
        <linearGradient
          id={`${uid}-shank`}
          gradientUnits="userSpaceOnUse"
          x1={g.cx - g.t / 2}
          x2={g.cx + g.t / 2}
          y1="0"
          y2="0"
        >
          <stop offset="0" stopColor="#3c556a" />
          <stop offset="0.35" stopColor="#ddf5f1" />
          <stop offset="0.5" stopColor="#ffffff" />
          <stop offset="0.78" stopColor="#263c4f" />
          <stop offset="1" stopColor="#9ab8c8" />
        </linearGradient>
        <radialGradient
          id={`${uid}-curl`}
          gradientUnits="userSpaceOnUse"
          cx={g.curlX}
          cy={g.curlY}
          r={g.rc + g.t / 2}
        >
          <stop offset={inner} stopColor="#32495c" />
          <stop offset={inner + span * 0.4} stopColor="#ffffff" />
          <stop offset={inner + span * 0.72} stopColor="#223648" />
          <stop offset="1" stopColor="#a9c6d6" />
        </radialGradient>
      </defs>
    </svg>
  );
}

function Hook({ uid, h }: { uid: string; h: number }) {
  const g = hookGeometry(h);
  return (
    <svg
      aria-hidden="true"
      width={g.width}
      height={g.height}
      viewBox={`0 0 ${g.width.toFixed(2)} ${g.height.toFixed(2)}`}
      className="pointer-events-none absolute overflow-visible"
      style={{ left: `calc(50% + ${g.left.toFixed(2)}px)`, top: g.top }}
    >
      <g
        fill="none"
        strokeLinecap="round"
        stroke="black"
        strokeOpacity="0.36"
        strokeWidth={g.t + 0.6}
        transform="translate(0.9 1.3)"
      >
        <path d={g.shank} />
        <path d={g.curl} />
      </g>
      <path d={g.shank} fill="none" stroke={`url(#${uid}-shank)`} strokeWidth={g.t} strokeLinecap="round" />
      <path d={g.curl} fill="none" stroke={`url(#${uid}-curl)`} strokeWidth={g.t} strokeLinecap="round" />
    </svg>
  );
}

function Hole({ h }: { h: number }) {
  const size = Math.max(4, h * 0.022);
  return (
    <span
      aria-hidden="true"
      className="absolute left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-black/85"
      style={{
        top: `${HOLE_Y * 100}%`,
        width: size,
        height: size,
        boxShadow: '0 1px 0 rgba(255,255,255,0.32), inset 0 1px 1px rgba(0,0,0,0.8)',
      }}
    />
  );
}

type Sim = {
  x: number[];
  vx: number[];
  tx: number[];
  turn: number[];
  vturn: number[];
  tturn: number[];
  swing: number[];
  vswing: number[];
  tag: number[];
  vtag: number[];
  frameX: number[];
  frameV: number[];
  acc: number[];
  drag: number;
  grab: number;
  free: number;
  last: number;
  raf: number;
};

function emptySim(): Sim {
  return {
    x: [],
    vx: [],
    tx: [],
    turn: [],
    vturn: [],
    tturn: [],
    swing: [],
    vswing: [],
    tag: [],
    vtag: [],
    frameX: [],
    frameV: [],
    acc: [],
    drag: -1,
    grab: 0,
    free: 0,
    last: 0,
    raf: 0,
  };
}

function footprint(h: number, e: number) {
  return h * DECK_ASPECT * (1 + FRONT_EXTRA * clamp(e, 0, 1));
}

function progress(turn: number, i: number) {
  return clamp(1 - turn / restAngle(i), 0, 1.12);
}

export function SkateDeckRail({
  items,
  eyebrow,
  heading,
  subheading,
  caption,
  action,
  detailAction,
  autoplay = false,
  interval = 3400,
  active: activeProp,
  onActiveChange,
  onOpenChange,
  labels = DEFAULT_LABELS,
  className,
  ...rest
}: SkateDeckRailProps) {
  const uid = React.useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const count = items.length;
  const stageRef = React.useRef<HTMLDivElement | null>(null);
  const slots = React.useRef<(HTMLButtonElement | null)[]>([]);
  const hangs = React.useRef<(HTMLSpanElement | null)[]>([]);
  const swings = React.useRef<(HTMLSpanElement | null)[]>([]);
  const turns = React.useRef<(HTMLSpanElement | null)[]>([]);
  const shades = React.useRef<(HTMLSpanElement | null)[]>([]);
  const glints = React.useRef<(HTMLSpanElement | null)[]>([]);
  const tags = React.useRef<(HTMLSpanElement | null)[]>([]);
  const sim = React.useRef(emptySim());

  const [size, setSize] = React.useState({ width: 0, h: 320, carousel: false });
  const [innerActive, setInnerActive] = React.useState<number | null>(null);
  const controlled = activeProp !== undefined;
  const wanted = controlled ? activeProp : innerActive;
  const active = wanted !== null && wanted !== undefined && wanted >= 0 && wanted < count ? wanted : null;
  const [focusIndex, setFocusIndex] = React.useState(0);
  const [openIndex, setOpenIndex] = React.useState<number | null>(null);
  const [reduced, setReduced] = React.useState(false);
  const [playing, setPlaying] = React.useState(autoplay);
  const [lifted, setLifted] = React.useState<number | null>(null);
  const returnFocus = React.useRef<number | null>(null);
  const pendingOpen = React.useRef(-1);
  const pointer = React.useRef({
    id: -1,
    index: -1,
    x: 0,
    y: 0,
    moved: false,
    kind: '',
    swipe: 0,
    lastX: 0,
    lastT: 0,
    v: 0,
  });
  const live = React.useRef({
    active: null as number | null,
    requested: undefined as number | null | undefined,
    size,
    reduced,
    count,
    openIndex: null as number | null,
    carouselIndex: 0,
    controlled,
    onActiveChange,
    onOpenChange,
  });
  live.current = {
    ...live.current,
    active,
    size,
    reduced,
    count,
    openIndex,
    controlled,
    onActiveChange,
    onOpenChange,
  };

  const carouselIndex = size.carousel ? (active ?? live.current.carouselIndex) : null;
  const geo = stageGeometry(size.h);
  const w = size.h * DECK_ASPECT;

  React.useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  React.useEffect(() => {
    setPlaying(autoplay);
  }, [autoplay]);

  React.useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const measure = () => {
      const width = stage.clientWidth;
      if (!width) return;
      const byHeight = (Math.min(window.innerHeight * 0.72, 620) - 24 - RAIL_TOP - FOOT_PX) / STAGE_K;
      const fit =
        (width - 2 * EDGE) /
        (Math.max(1, count) * (DECK_ASPECT + GAP) + FRONT_EXTRA * DECK_ASPECT);
      const carousel = fit < MIN_RAIL_H;
      const raw = carousel
        ? Math.min(CAROUSEL_MAX_H, width * 0.86, byHeight)
        : Math.min(MAX_H, fit, byHeight);
      const h = Math.round(Math.max(210, raw));
      setSize((old) =>
        Math.abs(old.width - width) < 0.5 && old.carousel === carousel && Math.abs(old.h - h) < 1
          ? old
          : { width, h, carousel }
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(stage);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [count]);

  const targets = React.useCallback(
    (h: number, width: number, carousel: boolean, front: number | null, centre: number) => {
      const deckW = h * DECK_ASPECT;
      const feet = items.map((_, i) => footprint(h, i === front ? 1 : 0));
      if (carousel) {
        const gap = GAP * h * 1.45;
        const c = clamp(centre, 0, Math.max(0, feet.length - 1));
        const xs = feet.map(() => 0);
        xs[c] = width / 2;
        for (let i = c + 1; i < feet.length; i++) {
          xs[i] = (xs[i - 1] ?? 0) + ((feet[i - 1] ?? 0) + (feet[i] ?? 0)) / 2 + gap;
        }
        for (let i = c - 1; i >= 0; i--) {
          xs[i] = (xs[i + 1] ?? 0) - ((feet[i + 1] ?? 0) + (feet[i] ?? 0)) / 2 - gap;
        }
        const left = (xs[0] ?? 0) - (feet[0] ?? 0) / 2;
        const right = (xs[feet.length - 1] ?? 0) + (feet[feet.length - 1] ?? 0) / 2;
        const shift =
          right - left <= width - 2 * EDGE
            ? (width - left - right) / 2
            : left > EDGE
              ? EDGE - left
              : right < width - EDGE
                ? width - EDGE - right
                : 0;
        return xs.map((x) => x + shift);
      }
      const n = feet.length;
      const restGap = clamp(
        (width - 2 * EDGE - n * deckW - FRONT_EXTRA * deckW) / Math.max(1, n - 1),
        GAP * h,
        deckW * 0.72
      );
      const total = feet.reduce((sum, f) => sum + f, 0) + restGap * Math.max(0, n - 1);
      let cursor = (width - total) / 2;
      return feet.map((f) => {
        const x = cursor + f / 2;
        cursor += f + restGap;
        return x;
      });
    },
    [items]
  );

  const paint = React.useCallback((i: number) => {
    const s = sim.current;
    const { h } = live.current.size;
    const deckW = h * DECK_ASPECT;
    const slot = slots.current[i];
    if (!slot) return;
    const angle = s.turn[i] ?? restAngle(i);
    const e = progress(angle, i);
    const lift = Math.min(1, e);
    const theta = s.swing[i] ?? 0;
    slot.style.transform = `translate3d(${((s.x[i] ?? 0) - deckW / 2).toFixed(2)}px,0,0)`;
    const hang = hangs.current[i];
    if (hang) hang.style.transform = `rotate(${(theta * HANG_SHARE).toFixed(3)}deg)`;
    const sw = swings.current[i];
    if (sw) sw.style.transform = `rotate(${(theta * (1 - HANG_SHARE)).toFixed(3)}deg)`;
    const tu = turns.current[i];
    if (tu) {
      tu.style.transform = `perspective(${PERSPECTIVE}px) rotateY(${angle.toFixed(2)}deg) translateZ(${(LIFT_Z * lift).toFixed(2)}px) scale(${(1 + LIFT_SCALE * e).toFixed(4)})`;
    }
    const shade = shades.current[i];
    if (shade) shade.style.opacity = (1 - lift).toFixed(3);
    const glint = glints.current[i];
    if (glint) {
      glint.style.transform = `translate3d(${(-140 + 290 * lift).toFixed(1)}%,0,0) skewX(-14deg)`;
      glint.style.opacity = (Math.sin(Math.PI * clamp(lift, 0, 1)) * 0.72).toFixed(3);
    }
    const tag = tags.current[i];
    if (tag) {
      tag.style.transform = `rotate(${(-8 + (s.tag[i] ?? 0)).toFixed(2)}deg) scale(${tagScale(h).toFixed(3)})`;
    }
  }, []);

  const step = React.useCallback(
    (now: number) => {
      const s = sim.current;
      const n = live.current.count;
      const dt = s.last ? Math.min(0.1, (now - s.last) / 1000) : 1 / 60;
      s.last = now;
      const { h, width, carousel } = live.current.size;
      const deckW = h * DECK_ASPECT;
      const tail = h * (1 - HOLE_Y) + HOOK_LEN * h * HANG_SHARE;
      const spacing = (i: number) =>
        (footprint(h, progress(s.turn[i] ?? 0, i)) +
          footprint(h, progress(s.turn[i + 1] ?? 0, i + 1))) /
          2 +
        h * 0.015;
      for (let i = 0; i < n; i++) s.frameX[i] = s.x[i] ?? 0;
      const sub = Math.max(2, Math.ceil(dt / 0.017));
      const sdt = dt / sub;

      for (let k = 0; k < sub; k++) {
        for (let i = 0; i < n; i++) {
          if (i === s.drag) continue;
          const restoring = now > s.free;
          const stiff = restoring ? 130 : 0;
          const damp = restoring ? 2 * Math.sqrt(130) * 0.86 : 3.2;
          const ax = -stiff * ((s.x[i] ?? 0) - (s.tx[i] ?? 0)) - damp * (s.vx[i] ?? 0);
          s.vx[i] = (s.vx[i] ?? 0) + ax * sdt;
          s.x[i] = (s.x[i] ?? 0) + (s.vx[i] ?? 0) * sdt;
        }
        for (let pass = 0; pass < 2; pass++) {
          for (let i = 0; i < n - 1; i++) {
            const a = s.x[i] ?? 0;
            const b = s.x[i + 1] ?? 0;
            const overlap = spacing(i) - (b - a);
            if (overlap <= 0) continue;
            if (i === s.drag) s.x[i + 1] = b + overlap;
            else if (i + 1 === s.drag) s.x[i] = a - overlap;
            else {
              s.x[i] = a - overlap / 2;
              s.x[i + 1] = b + overlap / 2;
            }
          }
        }
        if (!carousel && n > 0) {
          const first = EDGE * 0.5 + footprint(h, progress(s.turn[0] ?? 0, 0)) / 2;
          const last = width - EDGE * 0.5 - footprint(h, progress(s.turn[n - 1] ?? 0, n - 1)) / 2;
          if ((s.x[0] ?? 0) < first) {
            s.x[0] = first;
            s.vx[0] = Math.abs(s.vx[0] ?? 0) * 0.3;
          }
          if ((s.x[n - 1] ?? 0) > last) {
            s.x[n - 1] = last;
            s.vx[n - 1] = -Math.abs(s.vx[n - 1] ?? 0) * 0.3;
          }
        }
        for (let i = 0; i < n; i++) {
          const ta =
            -150 * ((s.turn[i] ?? 0) - (s.tturn[i] ?? 0)) -
            2 * Math.sqrt(150) * 0.8 * (s.vturn[i] ?? 0);
          s.vturn[i] = (s.vturn[i] ?? 0) + ta * sdt;
          s.turn[i] = (s.turn[i] ?? 0) + (s.vturn[i] ?? 0) * sdt;
          const sa =
            -SWING_K * (s.swing[i] ?? 0) -
            SWING_DAMP * (s.vswing[i] ?? 0) +
            (s.acc[i] ?? 0) * COUPLE;
          s.vswing[i] = (s.vswing[i] ?? 0) + sa * sdt;
          s.swing[i] = clamp((s.swing[i] ?? 0) + (s.vswing[i] ?? 0) * sdt, -SWING_LIMIT, SWING_LIMIT);
          const tagA =
            -46 * ((s.tag[i] ?? 0) - (s.swing[i] ?? 0) * 0.6) -
            3.4 * (s.vtag[i] ?? 0) -
            (s.vswing[i] ?? 0) * 0.9;
          s.vtag[i] = (s.vtag[i] ?? 0) + tagA * sdt;
          s.tag[i] = clamp((s.tag[i] ?? 0) + (s.vtag[i] ?? 0) * sdt, -26, 26);
        }
        for (let i = 0; i < n - 1; i++) {
          if (progress(s.turn[i] ?? 0, i) > 0.5 || progress(s.turn[i + 1] ?? 0, i + 1) > 0.5) {
            continue;
          }
          const ta = (s.x[i] ?? 0) - tail * Math.sin((s.swing[i] ?? 0) * RAD);
          const tb = (s.x[i + 1] ?? 0) - tail * Math.sin((s.swing[i + 1] ?? 0) * RAD);
          const overlap = deckW * 0.98 + 1 - (tb - ta);
          if (overlap > 0) {
            const delta = overlap / 2 / tail / RAD;
            s.swing[i] = clamp((s.swing[i] ?? 0) + delta, -SWING_LIMIT, SWING_LIMIT);
            s.swing[i + 1] = clamp((s.swing[i + 1] ?? 0) - delta, -SWING_LIMIT, SWING_LIMIT);
          }
        }
      }

      for (let i = 0; i < n; i++) {
        const v = ((s.x[i] ?? 0) - (s.frameX[i] ?? 0)) / dt;
        const a = (v - (s.frameV[i] ?? 0)) / dt;
        s.frameV[i] = v;
        s.acc[i] = (s.acc[i] ?? 0) * 0.5 + clamp(a, -28000, 28000) * 0.5;
      }

      let busy = s.drag >= 0 || now < s.free;
      for (let i = 0; i < n; i++) {
        paint(i);
        if (
          Math.abs(s.vx[i] ?? 0) > 0.4 ||
          (now > s.free && Math.abs((s.x[i] ?? 0) - (s.tx[i] ?? 0)) > 0.25) ||
          Math.abs((s.turn[i] ?? 0) - (s.tturn[i] ?? 0)) > 0.05 ||
          Math.abs(s.vturn[i] ?? 0) > 0.05 ||
          Math.abs(s.swing[i] ?? 0) > 0.02 ||
          Math.abs(s.vswing[i] ?? 0) > 0.05 ||
          Math.abs(s.tag[i] ?? 0) > 0.05
        ) {
          busy = true;
        }
      }

      if (busy) s.raf = requestAnimationFrame(step);
      else {
        s.raf = 0;
        s.last = 0;
        for (let i = 0; i < n; i++) {
          if (now > s.free) s.x[i] = s.tx[i] ?? 0;
          s.turn[i] = s.tturn[i] ?? restAngle(i);
          s.vturn[i] = 0;
          s.swing[i] = 0;
          s.vswing[i] = 0;
          s.tag[i] = 0;
          s.vtag[i] = 0;
          s.acc[i] = 0;
          s.frameV[i] = 0;
          paint(i);
        }
      }
    },
    [paint]
  );

  const kick = React.useCallback(() => {
    const s = sim.current;
    if (live.current.reduced) {
      for (let i = 0; i < live.current.count; i++) {
        s.x[i] = s.tx[i] ?? 0;
        s.vx[i] = 0;
        s.turn[i] = s.tturn[i] ?? restAngle(i);
        s.vturn[i] = 0;
        s.swing[i] = 0;
        s.vswing[i] = 0;
        s.tag[i] = 0;
        s.vtag[i] = 0;
        paint(i);
      }
      return;
    }
    if (!s.raf) {
      s.last = 0;
      s.raf = requestAnimationFrame(step);
    }
  }, [paint, step]);

  const impulse = React.useCallback(
    (i: number, amount: number) => {
      const s = sim.current;
      if (live.current.reduced || i < 0 || i >= live.current.count) return;
      s.vswing[i] = (s.vswing[i] ?? 0) + amount;
      kick();
    },
    [kick]
  );

  const choose = React.useCallback((index: number | null) => {
    const l = live.current;
    if (index === l.active || index === l.requested) return;
    l.requested = index;
    if (!l.controlled) {
      l.active = index;
      setInnerActive(index);
    }
    l.onActiveChange?.(index);
  }, []);

  const previous = React.useRef<number | null>(null);
  React.useLayoutEffect(() => {
    const old = previous.current;
    live.current.requested = undefined;
    if (old === active) return;
    previous.current = active;
    if (active !== null) {
      impulse(active - 1, -24);
      impulse(active + 1, 24);
      live.current.carouselIndex = active;
    }
    if (old !== null) {
      impulse(old - 1, 10);
      impulse(old + 1, -10);
    }
  }, [active, impulse]);

  React.useLayoutEffect(() => {
    if (!size.width) return;
    const s = sim.current;
    const xs = targets(size.h, size.width, size.carousel, active, active ?? live.current.carouselIndex);
    const fresh = s.x.length !== count;
    for (let i = 0; i < count; i++) {
      s.tx[i] = (xs[i] ?? 0) + (size.carousel ? pointer.current.swipe : 0);
      s.tturn[i] = i === active ? 0 : restAngle(i);
      if (fresh || reduced) {
        s.x[i] = s.tx[i] ?? 0;
        s.vx[i] = 0;
        s.frameX[i] = s.x[i] ?? 0;
        s.frameV[i] = 0;
        s.acc[i] = 0;
        s.turn[i] = s.tturn[i] ?? restAngle(i);
        s.vturn[i] = 0;
        s.swing[i] = 0;
        s.vswing[i] = 0;
        s.tag[i] = 0;
        s.vtag[i] = 0;
      }
    }
    if (fresh) {
      s.x.length = count;
      for (let i = 0; i < count; i++) paint(i);
    }
    kick();
  }, [size, active, count, reduced, targets, paint, kick]);

  React.useEffect(() => () => {
    cancelAnimationFrame(sim.current.raf);
    sim.current.raf = 0;
  }, []);

  React.useLayoutEffect(() => {
    if (openIndex !== null || lifted !== null || returnFocus.current === null) return;
    const idx = returnFocus.current;
    returnFocus.current = null;
    slots.current[idx]?.focus({ preventScroll: true });
  }, [openIndex, lifted]);

  const stop = React.useCallback(() => setPlaying(false), []);

  React.useEffect(() => {
    if (!playing || reduced || openIndex !== null || count === 0 || !size.width) return;
    let timer = window.setTimeout(function advance() {
      const current = live.current.active;
      choose(current === null ? 0 : (current + 1) % live.current.count);
      timer = window.setTimeout(advance, interval);
    }, active === null ? 1400 : interval);
    return () => window.clearTimeout(timer);
  }, [playing, reduced, openIndex, count, interval, size.width, choose, active]);

  const open = React.useCallback(
    (index: number) => {
      stop();
      choose(index);
      setOpenIndex(index);
      live.current.onOpenChange?.(index);
    },
    [choose, stop]
  );

  const source = React.useCallback(
    () => (openIndex === null ? null : turns.current[openIndex]?.getBoundingClientRect() ?? null),
    [openIndex]
  );
  const onLift = React.useCallback((lift: boolean) => setLifted(lift ? openIndex : null), [openIndex]);
  const onDetailClose = React.useCallback(() => {
    const index = openIndex;
    if (index === null) return;
    returnFocus.current = index;
    setOpenIndex(null);
    live.current.onOpenChange?.(null);
    impulse(index, (index % 2 ? 1 : -1) * 34);
  }, [openIndex, impulse]);

  function nearest(clientX: number, clientY: number) {
    const stage = stageRef.current;
    if (!stage) return null;
    const box = stage.getBoundingClientRect();
    const x = clientX - box.left;
    const y = clientY - box.top;
    const { h } = live.current.size;
    const g = stageGeometry(h);
    if (y < g.railY - 10 || y > g.height) return null;
    const s = sim.current;
    let best: number | null = null;
    let distance = Infinity;
    for (let i = 0; i < live.current.count; i++) {
      const half = footprint(h, progress(s.turn[i] ?? 0, i)) / 2 + 6;
      const d = Math.abs(x - (s.x[i] ?? 0));
      if (d < half && d < distance) {
        best = i;
        distance = d;
      }
    }
    return best;
  }

  const onPointerMove = (event: React.PointerEvent) => {
    const p = pointer.current;
    const s = sim.current;
    const stage = stageRef.current;
    if (p.id === event.pointerId && stage) {
      const dx = event.clientX - p.x;
      const now = performance.now();
      if (!p.moved && Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(event.clientY - p.y)) {
        p.moved = true;
        stop();
        if (stage.isConnected) stage.setPointerCapture(event.pointerId);
        if (!live.current.size.carousel && p.index >= 0) {
          s.drag = p.index;
          s.grab = event.clientX - stage.getBoundingClientRect().left - (s.x[p.index] ?? 0);
        }
      }
      if (p.moved) {
        const v = (event.clientX - p.lastX) / Math.max(1, now - p.lastT);
        p.v = p.v * 0.6 + v * 0.4;
        p.lastX = event.clientX;
        p.lastT = now;
        if (s.drag >= 0) {
          s.vx[s.drag] = p.v * 1000;
          s.x[s.drag] = event.clientX - stage.getBoundingClientRect().left - s.grab;
          s.free = now + 800;
          kick();
        } else if (live.current.size.carousel) {
          p.swipe = dx;
          const xs = targets(
            live.current.size.h,
            live.current.size.width,
            true,
            live.current.active,
            live.current.active ?? live.current.carouselIndex
          );
          for (let i = 0; i < live.current.count; i++) s.tx[i] = (xs[i] ?? 0) + dx;
          kick();
        }
      }
      return;
    }
    if (event.pointerType !== 'mouse' || live.current.size.carousel || live.current.openIndex !== null) {
      return;
    }
    const hit = nearest(event.clientX, event.clientY);
    if (hit !== null) {
      stop();
      choose(hit);
    }
  };

  const onPointerDown = (event: React.PointerEvent) => {
    if (event.button !== 0) return;
    const hit = nearest(event.clientX, event.clientY);
    pendingOpen.current = -1;
    pointer.current = {
      id: event.pointerId,
      index: hit ?? -1,
      x: event.clientX,
      y: event.clientY,
      moved: false,
      kind: event.pointerType,
      swipe: 0,
      lastX: event.clientX,
      lastT: performance.now(),
      v: 0,
    };
  };

  const finishPointer = (event: React.PointerEvent, cancelled: boolean) => {
    const p = pointer.current;
    if (p.id !== event.pointerId) return;
    const s = sim.current;
    const stage = stageRef.current;
    if (stage?.hasPointerCapture(event.pointerId)) stage.releasePointerCapture(event.pointerId);
    pointer.current = { ...p, id: -1 };
    if (s.drag >= 0) {
      s.vx[s.drag] = (s.vx[s.drag] ?? 0) * 0.4;
      s.drag = -1;
      s.free = performance.now() + 600;
      kick();
      return;
    }
    if (p.moved && live.current.size.carousel) {
      const dx = event.clientX - p.x;
      const current = live.current.active ?? live.current.carouselIndex;
      const advance = Math.abs(dx) > 40 || Math.abs(p.v) > 0.45 ? (dx < 0 ? 1 : -1) : 0;
      pointer.current.swipe = 0;
      choose(clamp(current + advance, 0, live.current.count - 1));
      return;
    }
    if (cancelled || p.moved || p.index < 0) return;
    stop();
    const touch = p.kind !== 'mouse';
    if (touch && live.current.active !== p.index) choose(p.index);
    else pendingOpen.current = p.index;
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    const keys = ['ArrowRight', 'ArrowLeft', 'Home', 'End'];
    if (!keys.includes(event.key) || count === 0) return;
    event.preventDefault();
    stop();
    const from = active ?? focusIndex;
    const next =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? count - 1
          : clamp(from + (event.key === 'ArrowRight' ? 1 : -1), 0, count - 1);
    setFocusIndex(next);
    choose(next);
    slots.current[next]?.focus({ preventScroll: true });
  };

  const current = active === null ? null : items[active];
  const hook = hookGeometry(size.h);

  return (
    <section
      {...rest}
      data-slot="skate-deck-rail"
      data-mode={size.carousel ? 'carousel' : 'rail'}
      className={`relative isolate w-full overflow-hidden rounded-3xl border border-[#29435b] text-[#f3f7fc] shadow-[0_28px_72px_-28px_rgba(2,6,14,0.92),inset_0_1px_0_rgba(145,240,227,0.12)] ${className ?? ''}`}
      style={{
        background: 'linear-gradient(135deg, #10243a 0%, #091727 55%, #0d1b30 100%)',
      }}
    >
      <HookDefs uid={uid} h={size.h} />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10"
        style={{
          background:
            'radial-gradient(48% 42% at 14% 8%, rgba(53,214,195,0.22), transparent 72%), radial-gradient(44% 40% at 86% 12%, rgba(86,140,255,0.14), transparent 70%), radial-gradient(42% 46% at 72% 76%, rgba(167,139,250,0.14), transparent 72%), radial-gradient(46% 36% at 24% 88%, rgba(100,221,176,0.1), transparent 74%)',
        }}
      />

      {(eyebrow || heading || subheading) && (
        <header className="relative z-10 mx-auto flex max-w-4xl flex-col items-center gap-3 px-6 pt-10 text-center sm:pt-12">
          {eyebrow && (
            <div className="flex items-center gap-3">
              <span aria-hidden="true" className="hidden h-px w-12 bg-gradient-to-r from-transparent to-[#35d6c3]/65 sm:block" />
              <p className="font-mono text-[11px] font-bold uppercase tracking-[0.26em] text-[#35d6c3]">
                {eyebrow}
              </p>
              <span aria-hidden="true" className="hidden h-px w-12 bg-gradient-to-l from-transparent to-[#35d6c3]/65 sm:block" />
            </div>
          )}
          {heading && (
            <h2 className="font-display text-balance text-2xl font-bold leading-[1.15] tracking-[-0.025em] text-[#f3f7fc] sm:text-4xl">
              {heading}
            </h2>
          )}
          {subheading && (
            <p className="max-w-2xl text-sm leading-relaxed text-[#bdccda] sm:text-[15px]">{subheading}</p>
          )}
        </header>
      )}

      <div
        ref={stageRef}
        data-stage
        role="group"
        aria-roledescription="workspace rail"
        aria-label={heading ?? 'Workspace showcase rail'}
        className="relative mt-4 w-full touch-pan-y select-none"
        style={{ height: geo.height, overflowX: 'clip' }}
        onPointerMove={onPointerMove}
        onPointerDown={onPointerDown}
        onPointerUp={(event) => finishPointer(event, false)}
        onPointerCancel={(event) => finishPointer(event, true)}
        onPointerLeave={(event) => {
          if (
            event.pointerType === 'mouse' &&
            pointer.current.id < 0 &&
            !live.current.size.carousel &&
            !document.activeElement?.matches('[data-deck]:focus-visible')
          ) {
            choose(null);
          }
        }}
        onKeyDown={onKeyDown}
      >
        {/* Subtle dot grid */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage: 'radial-gradient(circle, rgba(221,245,241,0.09) 0 1.2px, transparent 1.7px)',
            backgroundSize: '24px 24px',
            WebkitMaskImage: 'linear-gradient(to bottom, transparent, black 16%, black 76%, transparent)',
            maskImage: 'linear-gradient(to bottom, transparent, black 16%, black 76%, transparent)',
          }}
        />

        {/* Metallic rail bar */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 z-[5]"
          style={{ top: geo.railY - geo.railT / 2, height: geo.railT }}
        >
          <div className="absolute inset-x-3 h-3 rounded-full bg-black/45 blur-[5px]" style={{ top: geo.railT + 1 }} />
          <div
            className="absolute inset-0 rounded-full"
            style={{ background: RAIL_GRADIENT, boxShadow: '0 1px 0 rgba(221,245,241,0.18)' }}
          />
          <div className="absolute inset-x-2 top-[20%] h-px rounded-full bg-white/30" />
          {[0, 1].map((side) => (
            <div
              key={side}
              className="absolute top-1/2 w-3.5 -translate-y-1/2 rounded-[3px]"
              style={{
                [side ? 'right' : 'left']: 8,
                height: geo.railT * 2.7,
                background: BRACKET_GRADIENT,
                boxShadow: '0 3px 6px rgba(0,0,0,0.4)',
              }}
            />
          ))}
        </div>

        {items.map((item, i) => {
          const mask = `url("${item.image}")`;
          const facing = active === i;
          return (
            <button
              key={item.id}
              ref={(node) => {
                slots.current[i] = node;
              }}
              type="button"
              data-deck={i}
              data-front={facing || undefined}
              tabIndex={i === (active ?? focusIndex) ? 0 : -1}
              aria-label={`${item.name} — ${item.series ?? ''}${item.tag ? ` — ${item.tag}` : ''} — ${labels.open}`}
              aria-describedby={`${uid}-caption`}
              aria-pressed={facing}
              className="group absolute left-0 cursor-pointer rounded-xl outline-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#23c7b7]"
              style={{
                top: geo.top,
                width: w,
                height: size.h,
                zIndex: facing ? 30 : 10 + i,
                transform: `translate3d(${((sim.current.x[i] ?? 0) - w / 2).toFixed(2)}px,0,0)`,
              }}
              onFocus={() => {
                setFocusIndex(i);
                if (pointer.current.id < 0) {
                  stop();
                  choose(i);
                }
              }}
              onClick={(event) => {
                const pending = pendingOpen.current;
                pendingOpen.current = -1;
                if (event.detail === 0 || pending === i) open(i);
              }}
            >
              <span
                ref={(node) => {
                  hangs.current[i] = node;
                }}
                className="absolute inset-0"
                style={{
                  transformOrigin: `calc(50% + ${hook.pivotX.toFixed(2)}px) ${hook.pivotY.toFixed(2)}px`,
                }}
              >
                <span
                  ref={(node) => {
                    swings.current[i] = node;
                  }}
                  className="absolute inset-0"
                  style={{
                    transformOrigin: `50% ${HOLE_Y * 100}%`,
                    visibility: lifted === i ? 'hidden' : undefined,
                  }}
                >
                  <span
                    ref={(node) => {
                      turns.current[i] = node;
                    }}
                    className="absolute inset-0"
                    style={{
                      transformOrigin: `50% ${HOLE_Y * 100}%`,
                      transform: `perspective(${PERSPECTIVE}px) rotateY(${restAngle(i)}deg)`,
                    }}
                  >
                    <img
                      src={item.image}
                      alt=""
                      draggable={false}
                      decoding="async"
                      className="pointer-events-none absolute inset-0 size-full select-none object-contain drop-shadow-[0_18px_28px_rgba(0,0,0,0.65)]"
                    />
                    <span
                      ref={(node) => {
                        shades.current[i] = node;
                      }}
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0"
                      style={{ ...maskStyle(mask, false), background: REST_SHADE }}
                    />
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 overflow-hidden"
                      style={maskStyle(mask, false)}
                    >
                      <span
                        ref={(node) => {
                          glints.current[i] = node;
                        }}
                        className="absolute inset-y-0 left-0 w-[68%] opacity-0"
                        style={{
                          background:
                            'linear-gradient(90deg, transparent, rgba(221,245,241,0.48) 50%, transparent)',
                        }}
                      />
                    </span>
                    <Hole h={size.h} />
                  </span>
                </span>
                <Hook uid={uid} h={size.h} />
                {item.tag && (
                  <span
                    ref={(node) => {
                      tags.current[i] = node;
                    }}
                    aria-hidden="true"
                    className="pointer-events-none absolute origin-top"
                    style={{
                      left: `calc(50% + ${(hook.t * 0.6).toFixed(1)}px)`,
                      top: `${HOLE_Y * 100}%`,
                      transform: `rotate(-8deg) scale(${tagScale(size.h).toFixed(3)})`,
                    }}
                  >
                    <span className="block h-[12px] w-px bg-[#e4f2fb]/55" />
                    <span
                      className="relative -ml-2 block whitespace-nowrap rounded-md border bg-[#0b1525]/92 px-2 pb-1 pt-1 font-mono text-[9px] font-bold uppercase leading-none tracking-[0.14em] text-[#f3f7fc] shadow-lg backdrop-blur-sm"
                      style={{
                        borderColor: item.accentHex ? `${item.accentHex}88` : 'rgba(53,214,195,0.55)',
                        boxShadow: item.accentHex ? `0 0 12px -4px ${item.accentHex}88` : undefined,
                      }}
                    >
                      {item.tag}
                    </span>
                  </span>
                )}
              </span>

              <span
                aria-hidden="true"
                className="pointer-events-none absolute left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full border border-[#23c7b7]/65 bg-[#077d73] px-3 py-1 font-mono text-[10px] font-bold uppercase leading-none tracking-[0.14em] text-white opacity-0 shadow-sm transition-opacity duration-200 group-data-[front]:opacity-100 motion-reduce:transition-none"
                style={{ top: size.h + 10 }}
              >
                {labels.open}
              </span>
            </button>
          );
        })}
      </div>

      {/* Explicit non-drag selector legend dock (accessible on touch, narrow screens & keyboard) */}
      <div className="relative z-10 flex justify-center px-4">
        <div
          className="flex flex-wrap items-center justify-center gap-1.5 rounded-full border border-[#29435b] bg-[#0b1525]/82 p-1.5 shadow-[0_14px_32px_-16px_rgba(2,6,14,0.85)] backdrop-blur-md"
          role="group"
          aria-label="Select workspace"
        >
          {items.map((item, i) => {
            const isCurrent = (carouselIndex ?? active) === i;
            const dotColor = item.accentHex ?? '#35D6C3';
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={isCurrent}
                onClick={() => {
                  stop();
                  choose(i);
                  setFocusIndex(i);
                }}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-[10.5px] font-semibold transition-all duration-200 focus-visible:outline-2 focus-visible:outline-[#35d6c3] ${
                  isCurrent
                    ? 'text-[#f3f7fc] shadow-sm'
                    : 'border-transparent bg-transparent text-[#bdccda] hover:border-[#29435b] hover:bg-[#14253a]/80 hover:text-[#f3f7fc]'
                }`}
                style={
                  isCurrent
                    ? {
                        borderColor: `${dotColor}99`,
                        backgroundColor: `${dotColor}24`,
                        boxShadow: `0 0 14px -6px ${dotColor}`,
                      }
                    : undefined
                }
              >
                <span
                  aria-hidden="true"
                  className="h-2 w-2 rounded-full"
                  style={{
                    backgroundColor: dotColor,
                    boxShadow: `0 0 8px ${dotColor}aa`,
                  }}
                />
                <span>
                  {String(i + 1).padStart(2, '0')} · {item.name}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="relative z-10 flex flex-col items-center gap-3 px-6 pb-9 pt-4 text-center">
        <div id={`${uid}-caption`} aria-live="polite" className="min-h-[3rem] max-w-xl">
          <p className="font-display text-[15px] font-semibold text-[#f3f7fc] sm:text-base">
            {current ? current.name : caption}
          </p>
          {current && (
            <p className="mt-1 text-xs leading-relaxed text-[#bdccda]">
              {[current.series, current.description].filter(Boolean).join(' — ')}
            </p>
          )}
        </div>
        {current ? (
          <button
            type="button"
            onClick={() => {
              const idx = items.findIndex((x) => x.id === current.id);
              if (idx >= 0) open(idx);
            }}
            className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-[#286b76] bg-[#112d40] px-5 py-2 text-xs font-semibold text-[#78e6de] transition-all duration-200 hover:border-[#43c9bb] hover:bg-[#174c58] hover:text-[#c0fff6] hover:shadow-[0_0_18px_-6px_rgba(67,201,187,0.6)] focus-visible:outline-2 focus-visible:outline-[#35d6c3]"
          >
            Inspect {current.name}
          </button>
        ) : (
          action
        )}
      </div>

      {openIndex !== null && items[openIndex] && (
        <DetailModal
          uid={uid}
          item={items[openIndex]!}
          index={openIndex}
          total={count}
          labels={labels}
          reduced={reduced}
          extra={detailAction?.(items[openIndex]!, openIndex)}
          source={source}
          onLift={onLift}
          onClose={onDetailClose}
        />
      )}
    </section>
  );
}

function DetailModal({
  uid,
  item,
  index,
  total,
  labels,
  reduced,
  extra,
  source,
  onLift,
  onClose,
}: {
  uid: string;
  item: SkateDeck;
  index: number;
  total: number;
  labels: SkateDeckRailLabels;
  reduced: boolean;
  extra: React.ReactNode;
  source: () => DOMRect | null;
  onLift: (lifted: boolean) => void;
  onClose: () => void;
}) {
  const dialogRef = React.useRef<HTMLDivElement | null>(null);
  const figureRef = React.useRef<HTMLDivElement | null>(null);
  const spinRef = React.useRef<HTMLDivElement | null>(null);
  const closeRef = React.useRef<HTMLButtonElement | null>(null);
  const [side, setSide] = React.useState<'graphic' | 'grip'>('graphic');
  const [shown, setShown] = React.useState(false);
  const titleId = `${uid}-deck-title`;

  React.useLayoutEffect(() => {
    const figure = figureRef.current;
    const from = source();
    closeRef.current?.focus({ preventScroll: true });
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    let animation: Animation | null = null;
    if (figure && from && !reduced && from.width > 0) {
      const to = figure.getBoundingClientRect();
      const scale = from.height / Math.max(1, to.height);
      const dx = from.left + from.width / 2 - (to.left + to.width / 2);
      const dy = from.top - to.top;
      onLift(true);
      animation = figure.animate(
        [
          { transform: `translate(${dx}px, ${dy}px) scale(${scale})` },
          { transform: 'none' },
        ],
        { duration: 420, easing: 'cubic-bezier(.22,.85,.3,1)' }
      );
    }
    const raf = requestAnimationFrame(() => setShown(true));
    return () => {
      cancelAnimationFrame(raf);
      animation?.cancel();
      document.body.style.overflow = prevOverflow;
      onLift(false);
    };
  }, [source, reduced, onLift]);

  const dismiss = React.useCallback(() => {
    setShown(false);
    onClose();
  }, [onClose]);

  React.useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        dismiss();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [dismiss]);

  const onDialogKeyDown = (event: React.KeyboardEvent) => {
    if (event.key !== 'Tab') return;
    const controls = [
      ...(dialogRef.current?.querySelectorAll(
        'button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
      ) ?? []),
    ].filter((node) => !(node as HTMLButtonElement).disabled) as HTMLElement[];
    const first = controls[0];
    const last = controls.at(-1);
    if (!first || !last) return;
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  return createPortal(
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto p-4 sm:p-8"
      onKeyDown={onDialogKeyDown}
    >
      <div
        aria-hidden="true"
        onClick={dismiss}
        className={`absolute inset-0 bg-[#050d17]/88 backdrop-blur-md transition-opacity duration-250 motion-reduce:transition-none ${
          shown ? 'opacity-100' : 'opacity-0'
        }`}
      />
      <div
        className="relative z-10 grid w-full max-w-3xl gap-6 rounded-2xl border bg-[#0d1929] p-6 text-[#f3f7fc] shadow-2xl sm:grid-cols-[auto_minmax(0,1fr)] sm:items-center sm:p-8 transition-[opacity,transform] duration-250 motion-reduce:transition-none"
        style={{
          borderColor: item.accentHex ? `${item.accentHex}66` : 'rgba(53,214,195,0.4)',
          boxShadow: item.accentHex
            ? `0 28px 64px -20px rgba(2,6,14,0.92), 0 0 36px -14px ${item.accentHex}55`
            : undefined,
          transform: shown ? 'translateY(0)' : 'translateY(12px)',
          opacity: shown ? 1 : 0,
        }}
      >
        <button
          ref={closeRef}
          type="button"
          onClick={dismiss}
          className="absolute right-4 top-4 inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#274059] bg-[#172a40] px-3 py-1.5 font-mono text-[11px] font-bold text-[#ddf5f1] hover:border-[#23c7b7] hover:text-white focus-visible:outline-2 focus-visible:outline-[#23c7b7]"
        >
          {labels.close}
          <span aria-hidden="true">×</span>
        </button>

        <div
          ref={figureRef}
          className="relative mx-auto h-[240px] sm:h-[360px]"
          style={{ aspectRatio: String(DECK_ASPECT) }}
        >
          <div
            ref={spinRef}
            className="relative h-full w-full transition-transform duration-500 motion-reduce:transition-none"
            style={{
              transform: side === 'grip' ? 'rotateY(180deg)' : 'rotateY(0deg)',
              transformStyle: 'preserve-3d',
            }}
          >
            <div className="absolute inset-0 [backface-visibility:hidden]">
              <img src={item.image} alt={item.name} loading="lazy" decoding="async" className="h-full w-full object-contain" />
            </div>
            <div
              className="absolute inset-0 flex flex-col items-center justify-center rounded-[28px] border border-[#23c7b7]/45 bg-[#0c1a29] p-4 text-center [backface-visibility:hidden]"
              style={{ transform: 'rotateY(180deg)' }}
            >
              <p className="font-mono text-[10px] font-bold uppercase tracking-widest text-[#23c7b7]">
                Capabilities
              </p>
              <ul className="mt-3 space-y-2 text-[11px] font-semibold text-[#ddf5f1]">
                {(item.details ?? []).map((d) => (
                  <li key={d} className="rounded-lg border border-[#203c56] bg-[#101c2c] px-2 py-1.5">
                    {d}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>

        <div className="flex min-w-0 flex-col gap-3 pt-2 sm:pt-0">
          <p
            className="font-mono text-[11px] font-bold uppercase tracking-[0.2em]"
            style={{ color: item.accentHex ?? '#35d6c3' }}
          >
            {String(index + 1).padStart(2, '0')} / {String(total).padStart(2, '0')}
            {item.series ? ` · ${item.series}` : ''}
          </p>
          <MarkerText as="div" key={item.id} show={shown} gap={180}>
            <h3 id={titleId} className="font-display text-2xl font-extrabold text-[#f3f7fc] sm:text-3xl">
              <Mark type="underline" color={item.accentHex ?? '#35d6c3'} strokeWidth={2.8}>
                {item.name}
              </Mark>
            </h3>
            {item.description && (
              <p className="mt-2.5 text-sm leading-relaxed text-[#bdccda]">{item.description}</p>
            )}
          </MarkerText>
          {item.details && item.details.length > 0 && (
            <ul className="flex flex-wrap gap-1.5">
              {item.details.map((detail) => (
                <li
                  key={detail}
                  className="rounded-full border border-[#23c7b7]/40 bg-[#00a99d]/15 px-3 py-1 font-mono text-[11px] font-semibold text-[#ddf5f1]"
                >
                  {detail}
                </li>
              ))}
            </ul>
          )}

          <div
            role="group"
            aria-label={`${labels.graphic} / ${labels.grip}`}
            className="mt-1 inline-flex self-start rounded-full border border-[#203c56] bg-[#0c1a29] p-1"
          >
            {(['graphic', 'grip'] as const).map((face) => (
              <button
                key={face}
                type="button"
                aria-pressed={side === face}
                onClick={() => setSide(face)}
                className={`cursor-pointer rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors focus-visible:outline-2 focus-visible:outline-[#23c7b7] ${
                  side === face
                    ? 'bg-[#077d73] text-white'
                    : 'text-[#b8c8d6] hover:text-white'
                }`}
              >
                {face === 'graphic' ? labels.graphic : labels.grip}
              </button>
            ))}
          </div>

          {extra && <div className="mt-2">{extra}</div>}
        </div>
      </div>
    </div>,
    document.body
  );
}

export default SkateDeckRail;
