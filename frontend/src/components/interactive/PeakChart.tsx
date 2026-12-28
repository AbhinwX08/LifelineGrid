import * as React from 'react';

/* ============================================================================
 * Lifeline Grid — PeakChart (Adapted from Louis Studios @louisstudios)
 * Preserves the signature glowing canvas card, Steffen monotone cubic curve,
 * luminous peak indicator, smooth count-up morphing, hover readout tooltip,
 * and keyboard-accessible period selector — adapted to respond smoothly to
 * container width and Lifeline Grid's teal/blue operational palette.
 * ZERO hardcoded production demo data: always consumes real API arrays.
 * ============================================================================ */

const CW = 540;
const CH = 696;
const CR = 44;
const HN = CH / CW;
const RN = CR / CW;
const BX = 0.22 * CW;
const BY = 0.12 * CW;

const FIELD_FILL = '#1678ff';
const FIELD_SHADES = [
  { shape: [0.4748, 0.8152, 0.7509, 0.8801, 0.7026] as const, color: '#000000', opacity: 1.0 },
  { shape: [0.3741, 0.2723, 0.7371, 0.3009, 0.1168] as const, color: '#020000', opacity: 1.0 },
  { shape: [0.7846, 0.0251, 0.3833, 0.1301, -0.5566] as const, color: '#2e85ff', opacity: 0.45 },
  { shape: [0.6206, -0.2018, 0.1282, 0.5909, 0.2754] as const, color: '#3584ff', opacity: 0.28 },
  { shape: [0.6, 1.2391, 0.827, 0.2111, -1.6357] as const, color: '#000d1e', opacity: 1.0 },
  { shape: [0.0964, 0.5388, 1000.0, 0.1285, 0.5421] as const, color: '#000005', opacity: 0.22 },
];
const FIELD_RIMS = [
  { shape: [0.1207, -0.0365, 0.0492] as const, color: '#2667ff', opacity: 1.0 },
  { shape: [0.0667, -0.0166, 0.0176] as const, color: '#467dff', opacity: 1.0 },
  { shape: [0.037, -0.0134, 0.0154] as const, color: '#c2ffff', opacity: 0.78 },
];
const HALO = { cx: 0.5, cy: 0.64, sx: 0.25, sy: 0.24, opacity: 0.65, color: '#0e50ff' };
const GRAIN = 1.4;

const PLOT_X0 = 24;
const PLOT_X1 = 516;
const PLOT_TOP = 156;
const PLOT_BOTTOM = 382;
const LINE_W = 6.5;
const LINE_COLOR = '#6496e2';
const LINE_FALLOFF = 128;
const LINE_POWER = 1.4;
const LINE_CENTER = 10;
const DOT_R = 12;
const GRID_DX = 42;
const GRID_DY = 40;
const GRID_Y0 = 468;
const GRID_COLOR = '#5a87e1';
const GRID_ALPHA = 0.22;

const T_GRID = 0.4;
const T_DRAW0 = 0.1;
const T_DRAW = 0.8;
const T_NUM0 = 0.25;
const T_NUM = 0.65;
const T_ARROW = 0.95;
const T_REST = 1.2;
const T_MORPH = 0.45;
const BASE_ACCENT = '#4f8ef7';
const DOT_TOP = '#2680ff';
const DOT_MID = '#75aafa';
const DOT_BOTTOM = '#d0e4fd';
const DOT_GLOW = '#287dff';

export interface PeakChartProps {
  data: number[];
  labels?: string[];
  value: number;
  valueSuffix?: string;
  decimals?: number;
  title: string;
  caption?: string;
  updatedText?: string;
  trend?: 'up' | 'down' | 'none';
  periods?: string[];
  period?: string;
  onPeriodChange?: (period: string) => void;
  accent?: string;
  /** Maximum card width in px; scales fluidly down to container width. */
  maxWidth?: number;
  formatValue?: (value: number) => string;
  /** Accessible summary read by screen readers. */
  ariaSummary?: string;
  className?: string;
}

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (x: number) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};
const easeInOut = (x: number) => {
  const t = clamp01(x);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
};
const easeOut = (x: number) => 1 - Math.pow(1 - clamp01(x), 3);
const backOut = (x: number) => {
  const t = clamp01(x);
  const c = 1.8;
  return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2);
};
function erf(x: number) {
  const s = x < 0 ? -1 : 1;
  const a = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * a);
  const y =
    1 -
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) *
      t *
      Math.exp(-a * a);
  return s * y;
}
const phi = (x: number) => 0.5 * (1 + erf(x / Math.SQRT2));
function sdf(u: number, v: number) {
  const qx = Math.abs(u - 0.5) - (0.5 - RN);
  const qy = Math.abs(v - HN / 2) - (HN / 2 - RN);
  return Math.sqrt(Math.max(qx, 0) ** 2 + Math.max(qy, 0) ** 2) + Math.min(Math.max(qx, qy), 0) - RN;
}
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function rgbOf(color: string): [number, number, number] {
  const hex = /^#([0-9a-f]{6}|[0-9a-f]{3})(?![0-9a-f])/i.exec(color.trim());
  if (hex) {
    const h = hex[1]!.length === 3 ? hex[1]!.split('').map((d) => d + d).join('') : hex[1]!;
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  return [0, 0, 0];
}
const rgba = (color: string, a: number) => `rgba(${rgbOf(color).join(',')},${a.toFixed(4)})`;
function hslOf(color: string): [number, number] | null {
  const [r, g, b] = rgbOf(color).map((v) => v / 255);
  const mx = Math.max(r!, g!, b!);
  const mn = Math.min(r!, g!, b!);
  const l = (mx + mn) / 2;
  const d = mx - mn;
  if (d === 0) return [0, 0];
  const sat = d / (1 - Math.abs(2 * l - 1));
  const h =
    mx === r ? ((g! - b!) / d) % 6 : mx === g ? (b! - r!) / d + 2 : (r! - g!) / d + 4;
  return [(h * 60 + 360) % 360, sat];
}

function makeCanvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

function buildField(px: number, seed: number) {
  const w = Math.round(px);
  const h = Math.round(px * HN);
  const rest = makeCanvas(w, h);
  const c1 = rest.getContext('2d')!;
  const i1 = c1.createImageData(w, h);
  const d1 = i1.data;
  const rand = rng(seed);
  const fill = rgbOf(FIELD_FILL);
  const shades = FIELD_SHADES.map(({ shape: [cx, cy, sx, sy, th], color, opacity }) => ({
    cx,
    cy,
    isx: 1 / Math.abs(sx),
    isy: 1 / Math.abs(sy),
    c: Math.cos(th),
    s: Math.sin(th),
    rgb: rgbOf(color),
    a: opacity,
  }));
  const rims = FIELD_RIMS.map(({ shape: [off, sp, sg], color, opacity }) => ({
    off,
    sp,
    sg,
    rgb: rgbOf(color),
    a: opacity,
  }));
  for (let j = 0; j < h; j++) {
    const v = (j + 0.5) / w;
    for (let i = 0; i < w; i++) {
      const u = (i + 0.5) / w;
      let r = fill[0];
      let g = fill[1];
      let b = fill[2];
      for (const o of shades) {
        const du = u - o.cx;
        const dv = v - o.cy;
        const x = (o.c * du + o.s * dv) * o.isx;
        const y = (-o.s * du + o.c * dv) * o.isy;
        const m = o.a * Math.exp(-0.5 * (x * x + y * y));
        r += m * (o.rgb[0] - r);
        g += m * (o.rgb[1] - g);
        b += m * (o.rgb[2] - b);
      }
      for (const o of rims) {
        const vs = v + o.off;
        const dx = Math.min(u, 1 - u);
        const dy = Math.min(vs, HN - vs);
        const ratio = Math.min(
          1,
          phi((-sdf(u, vs) - o.sp) / o.sg) / Math.max(1e-9, phi((Math.min(dx, dy) - o.sp) / o.sg))
        );
        const m = o.a * (1 - phi((dx - o.sp) / o.sg) * phi((dy - o.sp) / o.sg) * ratio);
        r += m * (o.rgb[0] - r);
        g += m * (o.rgb[1] - g);
        b += m * (o.rgb[2] - b);
      }
      const n = (rand() + rand() - 1) * GRAIN;
      const p = (j * w + i) * 4;
      d1[p] = r + n;
      d1[p + 1] = g + n;
      d1[p + 2] = b + n;
      d1[p + 3] = 255;
    }
  }
  c1.putImageData(i1, 0, 0);
  return rest;
}

function buildHalo(px: number) {
  const s = 0.25;
  const w = Math.max(8, Math.round(((CW + 2 * BX) * px * s) / CW));
  const h = Math.max(8, Math.round(((CH + 2 * BY) * px * s) / CW));
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(w, h);
  const [hr, hg, hb] = rgbOf(HALO.color);
  for (let j = 0; j < h; j++) {
    const v = (((j + 0.5) / h) * (CH + 2 * BY) - BY) / CW;
    for (let i = 0; i < w; i++) {
      const u = (((i + 0.5) / w) * (CW + 2 * BX) - BX) / CW;
      const a = (u - HALO.cx) / HALO.sx;
      const e = (v - HALO.cy) / HALO.sy;
      const k = Math.exp(-0.5 * (a * a + e * e)) * HALO.opacity;
      const p = (j * w + i) * 4;
      img.data[p] = hr;
      img.data[p + 1] = hg;
      img.data[p + 2] = hb;
      img.data[p + 3] = Math.min(255, k * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function buildGrid(px: number) {
  const w = Math.round(px);
  const h = Math.round(px * HN);
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d')!;
  const s = px / CW;
  ctx.scale(s, s);
  ctx.strokeStyle = GRID_COLOR;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let k = -6; k <= 6; k++) {
    const x = CW / 2 + GRID_DX * k;
    ctx.moveTo(x, 250);
    ctx.lineTo(x, CH);
  }
  for (let k = -6; k <= 6; k++) {
    const y = GRID_Y0 + GRID_DY * k;
    if (y < 250 || y > CH) continue;
    ctx.moveTo(0, y);
    ctx.lineTo(CW, y);
  }
  ctx.stroke();
  const mw = 64;
  const mh = Math.round(64 * HN);
  const m = makeCanvas(mw, mh);
  const mc = m.getContext('2d')!;
  const img = mc.createImageData(mw, mh);
  for (let j = 0; j < mh; j++) {
    const y = ((j + 0.5) / mh) * CH;
    const my = smooth((y - 350) / 230);
    for (let i = 0; i < mw; i++) {
      const x = ((i + 0.5) / mw) * CW;
      const mx = Math.exp(-0.5 * Math.pow((x - CW / 2) / 96, 2));
      img.data[(j * mw + i) * 4 + 3] = Math.round(255 * GRID_ALPHA * mx * my);
    }
  }
  mc.putImageData(img, 0, 0);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = 'destination-in';
  ctx.drawImage(m, 0, 0, w, h);
  return c;
}

type Curve = { ys: Float32Array; peakX: number; lo: number; hi: number; n: number };

function buildCurve(data: number[]): Curve {
  const vals = data.length >= 2 ? data : data.length === 1 ? [data[0]!, data[0]!] : [0, 0];
  const n = vals.length;
  let lo = Infinity;
  let hi = -Infinity;
  let pk = 0;
  for (let i = 0; i < n; i++) {
    const v = vals[i]!;
    if (v < lo) lo = v;
    if (v > hi) {
      hi = v;
      pk = i;
    }
  }
  const span = hi - lo || 1;
  const yv = vals.map((v) =>
    hi === lo ? (PLOT_TOP + PLOT_BOTTOM) / 2 : PLOT_TOP + (1 - (v - lo) / span) * (PLOT_BOTTOM - PLOT_TOP)
  );
  const h = (PLOT_X1 - PLOT_X0) / (n - 1);
  const sl: number[] = [];
  for (let i = 0; i < n - 1; i++) sl.push((yv[i + 1]! - yv[i]!) / h);
  const m: number[] = [sl[0]!];
  for (let i = 1; i < n - 1; i++) {
    const a = sl[i - 1]!;
    const b = sl[i]!;
    m.push((Math.sign(a) + Math.sign(b)) * Math.min(Math.abs(a), Math.abs(b), 0.25 * Math.abs(a + b)));
  }
  m.push(sl[n - 2]!);
  const ys = new Float32Array(CW + 1);
  for (let x = 0; x <= CW; x++) {
    let y: number;
    if (x <= PLOT_X0) y = yv[0]! + (x - PLOT_X0) * m[0]!;
    else if (x >= PLOT_X1) y = yv[n - 1]! + (x - PLOT_X1) * m[n - 1]!;
    else {
      const t = (x - PLOT_X0) / h;
      const i = Math.min(n - 2, Math.floor(t));
      const f = t - i;
      const f2 = f * f;
      const f3 = f2 * f;
      y =
        (2 * f3 - 3 * f2 + 1) * yv[i]! +
        (f3 - 2 * f2 + f) * h * m[i]! +
        (-2 * f3 + 3 * f2) * yv[i + 1]! +
        (f3 - f2) * h * m[i + 1]!;
    }
    ys[x] = y;
  }
  return { ys, peakX: PLOT_X0 + pk * h, lo, hi, n };
}

function curveY(ys: Float32Array, x: number) {
  const xc = Math.max(0, Math.min(CW, x));
  const i = Math.min(CW - 1, Math.floor(xc));
  const f = xc - i;
  return ys[i]! * (1 - f) + ys[i + 1]! * f;
}

const lineAlpha = (d: number) => Math.exp(-Math.pow(Math.abs(d) / LINE_FALLOFF, LINE_POWER));

export function PeakChart({
  data,
  labels,
  value,
  valueSuffix = '',
  decimals = 0,
  title,
  caption = '',
  updatedText = 'Synthetic demo DB',
  trend = 'none',
  periods = ['Weekly', 'Monthly', 'Yearly'],
  period,
  onPeriodChange,
  accent = '#23c7b7',
  maxWidth = 340,
  formatValue,
  ariaSummary,
  className,
}: PeakChartProps) {
  const containerRef = React.useRef<HTMLDivElement>(null);
  const [measuredW, setMeasuredW] = React.useState(Math.min(maxWidth, 320));
  const [open, setOpen] = React.useState(false);

  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const digitsRef = React.useRef<HTMLSpanElement>(null);
  const numRef = React.useRef<HTMLDivElement>(null);
  const arrowRef = React.useRef<SVGSVGElement>(null);
  const readRef = React.useRef<HTMLDivElement>(null);
  const readValRef = React.useRef<HTMLSpanElement>(null);
  const readLabRef = React.useRef<HTMLSpanElement>(null);
  const pillRef = React.useRef<HTMLButtonElement>(null);
  const menuRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width ?? maxWidth;
      if (w > 40) setMeasuredW(Math.min(maxWidth, Math.floor(w)));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [maxWidth]);

  const width = Math.max(220, measuredW);
  const u = width / CW;
  const currentPeriod = period ?? periods[0] ?? 'Monthly';

  const live = React.useRef({
    curve: buildCurve(data),
    from: null as Curve | null,
    morph: 1,
    labels,
    value,
    shownValue: 0,
    valueFrom: 0,
    valueT: 1,
    hover: null as number | null,
    hoverX: 0,
    hoverMix: 0,
    fmt: formatValue,
    suffix: valueSuffix,
    decimals,
    kick: () => {},
  });
  live.current.labels = labels;
  live.current.fmt = formatValue;
  live.current.suffix = valueSuffix;
  live.current.decimals = decimals;

  const dataKey = data.join(',');
  const firstData = React.useRef(true);
  React.useEffect(() => {
    if (firstData.current) {
      firstData.current = false;
      return;
    }
    const L = live.current;
    const next = buildCurve(data);
    L.from = L.curve;
    L.curve = next;
    L.morph = 0;
    L.kick();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataKey]);

  React.useEffect(() => {
    const L = live.current;
    if (L.value === value) return;
    L.valueFrom = L.shownValue;
    L.value = value;
    L.valueT = 0;
    L.kick();
  }, [value]);

  React.useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const L = live.current;
    const reduce =
      typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
    const bxc = Math.ceil(BX * u);
    const byc = Math.ceil(BY * u);
    const bx = bxc * dpr;
    const by = byc * dpr;
    canvas.width = Math.ceil(CW * u * dpr + 2 * bx);
    canvas.height = Math.ceil(CH * u * dpr + 2 * by);
    canvas.style.left = `${-bxc}px`;
    canvas.style.top = `${-byc}px`;
    canvas.style.width = `${canvas.width / dpr}px`;
    canvas.style.height = `${canvas.height / dpr}px`;

    const field = buildField(Math.min(width * dpr, 540), 11);
    const grid = buildGrid(width * dpr);
    const halo = buildHalo(width);

    let clock = reduce ? T_REST + 0.01 : 0;
    let raf = 0;
    let last = performance.now();

    const roundRect = () => {
      ctx.beginPath();
      ctx.moveTo(CR, 0);
      ctx.arcTo(CW, 0, CW, CH, CR);
      ctx.arcTo(CW, CH, 0, CH, CR);
      ctx.arcTo(0, CH, 0, 0, CR);
      ctx.arcTo(0, 0, CW, 0, CR);
      ctx.closePath();
    };

    const draw = (dt: number) => {
      if (!reduce && clock < T_REST + 0.1) clock += dt;
      const t = clock;
      const fGrid = smooth(t / T_GRID);
      const fDraw = easeInOut((t - T_DRAW0) / T_DRAW);
      const fDotS = backOut((t - T_DRAW0) / 0.4);
      const fDotA = smooth((t - T_DRAW0) / 0.2);
      const fNum = easeOut((t - T_NUM0) / T_NUM);
      const fNumA = smooth((t - T_NUM0) / 0.4);
      const fArrow = backOut((t - T_ARROW) / 0.4);
      const fArrowA = smooth((t - T_ARROW) / 0.18);

      if (L.morph < 1) L.morph = reduce ? 1 : Math.min(1, L.morph + dt / T_MORPH);
      const mk = easeInOut(L.morph);
      const C = L.curve;
      const ys = L.from && L.morph < 1 ? new Float32Array(CW + 1) : C.ys;
      if (ys !== C.ys && L.from) {
        for (let x = 0; x <= CW; x++) ys[x] = L.from.ys[x]! + (C.ys[x]! - L.from.ys[x]!) * mk;
      }
      const peakX =
        L.from && L.morph < 1 ? L.from.peakX + (C.peakX - L.from.peakX) * mk : C.peakX;
      const lo = L.from && L.morph < 1 ? L.from.lo + (C.lo - L.from.lo) * mk : C.lo;
      const hi = L.from && L.morph < 1 ? L.from.hi + (C.hi - L.from.hi) * mk : C.hi;

      const wantHover = L.hover !== null;
      if (L.hover !== null) {
        L.hoverX = reduce ? L.hover : L.hoverX + (L.hover - L.hoverX) * (1 - Math.exp(-dt * 14));
      }
      L.hoverMix = reduce
        ? wantHover
          ? 1
          : 0
        : L.hoverMix + ((wantHover ? 1 : 0) - L.hoverMix) * (1 - Math.exp(-dt * 10));

      if (L.valueT < 1) L.valueT = reduce ? 1 : Math.min(1, L.valueT + dt / 0.7);
      const target = L.valueFrom + (L.value - L.valueFrom) * easeOut(L.valueT);
      const shown = target * fNum;
      L.shownValue = shown;
      if (digitsRef.current) {
        const txt = shown.toLocaleString('en-US', {
          minimumFractionDigits: L.decimals,
          maximumFractionDigits: L.decimals,
        });
        if (digitsRef.current.textContent !== txt) digitsRef.current.textContent = txt;
      }
      if (numRef.current) numRef.current.style.opacity = String(fNumA);
      if (arrowRef.current) {
        arrowRef.current.style.opacity = String(fArrowA);
        arrowRef.current.style.transform = `scale(${Math.max(0, fArrow).toFixed(3)})`;
      }

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const s = dpr * u;
      ctx.setTransform(s, 0, 0, s, bx, by);
      ctx.drawImage(halo, -BX, -BY, CW + 2 * BX, CH + 2 * BY);
      ctx.save();
      roundRect();
      ctx.clip();
      ctx.drawImage(field, 0, 0, CW, CH);
      if (fGrid > 0.001) {
        ctx.globalAlpha = fGrid;
        ctx.drawImage(grid, 0, 0, CW, CH);
      }
      ctx.globalAlpha = 1;

      const x1 = fDraw * CW;
      if (x1 > 0.5) {
        const g = ctx.createLinearGradient(0, 0, CW, 0);
        for (let i = 0; i <= 48; i++) {
          const x = (i / 48) * CW;
          g.addColorStop(i / 48, rgba(LINE_COLOR, Math.max(0.18, lineAlpha(x - peakX - LINE_CENTER))));
        }
        ctx.strokeStyle = g;
        ctx.lineWidth = LINE_W;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(0, curveY(ys, 0));
        for (let x = 1; x < x1; x++) ctx.lineTo(x, ys[x]!);
        ctx.lineTo(x1, curveY(ys, x1));
        ctx.stroke();
      }

      if (fDotA > 0.001) {
        const baseX = Math.min(x1, peakX);
        const dx = baseX + (L.hoverX - baseX) * L.hoverMix;
        const dy = curveY(ys, dx);
        ctx.globalAlpha = fDotA;
        ctx.translate(dx, dy);
        ctx.scale(fDotS, fDotS);
        const hg = ctx.createRadialGradient(0, 0, 0, 0, 0, 28);
        hg.addColorStop(0, rgba(DOT_GLOW, 0.5));
        hg.addColorStop(1, rgba(DOT_GLOW, 0));
        ctx.fillStyle = hg;
        ctx.beginPath();
        ctx.arc(0, 0, 28, 0, Math.PI * 2);
        ctx.fill();

        const bg = ctx.createLinearGradient(0, -DOT_R, 0, DOT_R);
        bg.addColorStop(0, DOT_TOP);
        bg.addColorStop(0.5, DOT_MID);
        bg.addColorStop(1, DOT_BOTTOM);
        ctx.fillStyle = bg;
        ctx.beginPath();
        ctx.arc(0, 0, DOT_R, 0, Math.PI * 2);
        ctx.fill();
        ctx.setTransform(s, 0, 0, s, bx, by);
        ctx.globalAlpha = 1;

        const rd = readRef.current;
        if (rd) {
          const clampedX = Math.max(84, Math.min(CW - 84, dx));
          rd.style.opacity = L.hoverMix.toFixed(3);
          rd.style.transform = `translate(${(clampedX * u).toFixed(1)}px, ${((dy - 24) * u).toFixed(1)}px) translate(-50%, -100%)`;
          if (L.hoverMix > 0.01) {
            const idx = Math.round(
              ((Math.max(PLOT_X0, Math.min(PLOT_X1, dx)) - PLOT_X0) / (PLOT_X1 - PLOT_X0)) *
                Math.max(0, C.n - 1)
            );
            const rawV = data[idx] ?? lo + ((PLOT_BOTTOM - curveY(ys, dx)) / (PLOT_BOTTOM - PLOT_TOP)) * (hi - lo);
            const txt = L.fmt ? L.fmt(rawV) : `${Math.round(rawV).toLocaleString('en-US')}${L.suffix}`;
            if (readValRef.current) readValRef.current.textContent = txt;
            const lab = L.labels?.[idx] ?? '';
            if (readLabRef.current) {
              readLabRef.current.textContent = lab;
              readLabRef.current.style.display = lab ? '' : 'none';
            }
          }
        }
      }
      ctx.restore();
    };

    const busy = () =>
      (!reduce && clock < T_REST + 0.1) ||
      L.morph < 1 ||
      L.valueT < 1 ||
      Math.abs(L.hoverMix - (L.hover !== null ? 1 : 0)) > 0.004;

    const tick = () => {
      raf = 0;
      const now = performance.now();
      const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
      last = now;
      draw(dt);
      if (!document.hidden && busy()) raf = requestAnimationFrame(tick);
    };
    const kick = () => {
      if (!raf && !document.hidden) {
        last = performance.now();
        raf = requestAnimationFrame(tick);
      }
    };
    L.kick = kick;
    draw(0);
    if (!reduce) kick();
    return () => {
      if (raf) cancelAnimationFrame(raf);
      L.kick = () => {};
    };
  }, [width, u, data]);

  React.useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (menuRef.current?.contains(t) || pillRef.current?.contains(t)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        pillRef.current?.focus();
      }
    };
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - r.left) / Math.max(1, r.width)) * CW;
    const L = live.current;
    const nx = Math.max(PLOT_X0, Math.min(PLOT_X1, x));
    if (L.hover === null && L.hoverMix < 0.02) L.hoverX = nx;
    L.hover = nx;
    L.kick();
  };

  const tint = (() => {
    const a = hslOf(accent);
    const b = hslOf(BASE_ACCENT);
    if (!a || !b) return undefined;
    let d = a[0] - b[0];
    if (d > 180) d -= 360;
    if (d < -180) d += 360;
    const k = b[1] > 0 ? a[1] / b[1] : 1;
    if (Math.abs(d) < 0.5 && Math.abs(k - 1) < 0.02) return undefined;
    return `hue-rotate(${d.toFixed(1)}deg) saturate(${k.toFixed(3)})`;
  })();

  const px = (n: number) => `${(n * u).toFixed(2)}px`;
  const trendColor = trend === 'down' ? '#f08a8a' : '#7ef2d4';
  const finalDigits = value.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });

  const axisFirst = labels?.[0] ?? '';
  const axisMid =
    labels && labels.length >= 3 ? labels[Math.floor((labels.length - 1) / 2)] ?? '' : '';
  const axisLast = labels && labels.length >= 2 ? labels[labels.length - 1] ?? '' : '';
  const hasAxisLabels = Boolean(axisFirst && axisLast);

  return (
    <div ref={containerRef} className={`flex w-full justify-center py-6 sm:px-4 ${className ?? ''}`}>
      <figure
        aria-label={ariaSummary ?? `${title}: ${finalDigits}${valueSuffix}`}
        style={{
          position: 'relative',
          width,
          height: width * HN,
          borderRadius: px(CR),
          flex: 'none',
          color: '#fff',
          userSelect: 'none',
        }}
      >
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            maxWidth: 'none',
            pointerEvents: 'none',
            filter: tint,
          }}
        />

        {/* Hover / touch scrubbing surface */}
        <div
          onPointerMove={onMove}
          onPointerDown={onMove}
          onPointerLeave={() => {
            live.current.hover = null;
            live.current.kick();
          }}
          style={{
            position: 'absolute',
            left: 0,
            top: px(92),
            width: '100%',
            height: px(320),
            touchAction: 'pan-y',
            cursor: 'crosshair',
          }}
        />

        <p
          style={{
            position: 'absolute',
            left: px(40),
            top: px(42),
            fontSize: px(16),
            fontFamily: 'var(--font-mono)',
            color: '#b8c8d6',
            margin: 0,
          }}
        >
          {updatedText}
        </p>

        {onPeriodChange && periods.length > 0 ? (
          <>
            <button
              ref={pillRef}
              type="button"
              aria-haspopup="listbox"
              aria-expanded={open}
              onClick={() => setOpen((o) => !o)}
              style={{
                position: 'absolute',
                right: px(38),
                top: px(32),
                height: px(36),
                borderRadius: px(18),
                border: '1px solid rgba(255,255,255,0.18)',
                padding: `0 ${px(16)}`,
                display: 'inline-flex',
                alignItems: 'center',
                gap: px(6),
                background: 'rgba(16,28,44,0.68)',
                cursor: 'pointer',
                color: '#ddf5f1',
                fontSize: px(15.5),
                fontWeight: 600,
              }}
            >
              <span>{currentPeriod}</span>
              <span aria-hidden="true" style={{ fontSize: px(11) }}>
                {open ? '▴' : '▾'}
              </span>
            </button>
            <div
              ref={menuRef}
              role="listbox"
              aria-label="Select period"
              style={{
                position: 'absolute',
                right: px(38),
                top: px(74),
                minWidth: px(136),
                padding: px(6),
                borderRadius: px(12),
                zIndex: 5,
                background: 'rgba(16,28,44,0.92)',
                border: '1px solid rgba(35,199,183,0.35)',
                display: open ? 'block' : 'none',
              }}
            >
              {periods.map((p) => (
                <button
                  key={p}
                  type="button"
                  role="option"
                  aria-selected={p === currentPeriod}
                  onClick={() => {
                    setOpen(false);
                    onPeriodChange(p);
                  }}
                  style={{
                    width: '100%',
                    textAlign: 'left',
                    border: 0,
                    borderRadius: px(8),
                    padding: `${px(7)} ${px(10)}`,
                    cursor: 'pointer',
                    background: p === currentPeriod ? 'rgba(0,169,157,0.28)' : 'transparent',
                    color: p === currentPeriod ? '#fff' : '#b8c8d6',
                    fontSize: px(14.5),
                    fontWeight: 600,
                  }}
                >
                  {p}
                </button>
              ))}
            </div>
          </>
        ) : null}

        {/* Hover readout tooltip */}
        <div
          ref={readRef}
          aria-hidden="true"
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            opacity: 0,
            pointerEvents: 'none',
            zIndex: 4,
            display: 'flex',
            alignItems: 'baseline',
            gap: px(7),
            padding: `${px(6)} ${px(11)}`,
            borderRadius: px(10),
            background: 'rgba(16,28,44,0.9)',
            border: '1px solid rgba(35,199,183,0.45)',
            whiteSpace: 'nowrap',
          }}
        >
          <span ref={readValRef} style={{ fontSize: px(16), fontWeight: 700, color: '#fff' }} />
          <span ref={readLabRef} style={{ fontSize: px(12.5), color: '#b8c8d6' }} />
        </div>

        <figcaption
          style={{
            position: 'absolute',
            left: px(20),
            right: px(20),
            textAlign: 'center',
            top: px(438),
            fontSize: px(19),
            fontWeight: 600,
            color: '#c6dce8',
            fontFamily: 'var(--font-display)',
          }}
        >
          {title}
        </figcaption>

        <div
          ref={numRef}
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: px(470),
            display: 'flex',
            justifyContent: 'center',
            opacity: 0,
          }}
        >
          <div
            style={{
              position: 'relative',
              fontWeight: 700,
              fontSize: px(82),
              lineHeight: 1,
              fontVariantNumeric: 'tabular-nums',
              fontFamily: 'var(--font-display)',
              whiteSpace: 'nowrap',
            }}
          >
            <span ref={digitsRef}>{finalDigits}</span>
            {valueSuffix ? <span style={{ fontSize: px(50), marginLeft: px(4) }}>{valueSuffix}</span> : null}
            {trend !== 'none' ? (
              <svg
                ref={arrowRef}
                viewBox="0 0 8 8"
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  left: '100%',
                  marginLeft: px(6),
                  top: px(16),
                  width: px(10),
                  height: px(10),
                  transformOrigin: '0% 100%',
                  opacity: 0,
                  rotate: trend === 'down' ? '90deg' : undefined,
                }}
              >
                <path
                  d="M0.6 7.4 L7.2 0.8 M2 0.6 L7.4 0.6 L7.4 6"
                  fill="none"
                  stroke={trendColor}
                  strokeWidth={1.3}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            ) : null}
          </div>
        </div>

        {hasAxisLabels ? (
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              left: px(PLOT_X0),
              right: px(CW - PLOT_X1),
              top: px(398),
              display: 'flex',
              justifyContent: 'space-between',
              fontFamily: 'var(--font-mono)',
              fontSize: px(13.5),
              color: 'rgba(184, 212, 228, 0.85)',
              pointerEvents: 'none',
            }}
          >
            <span>{axisFirst}</span>
            {axisMid ? <span>{axisMid}</span> : null}
            <span>{axisLast}</span>
          </div>
        ) : null}

        {caption ? (
          <p
            style={{
              position: 'absolute',
              left: px(24),
              right: px(24),
              textAlign: 'center',
              top: px(576),
              fontSize: px(13.5),
              color: '#b8c8d6',
              margin: 0,
            }}
          >
            {caption}
          </p>
        ) : null}
      </figure>
    </div>
  );
}

export default PeakChart;
