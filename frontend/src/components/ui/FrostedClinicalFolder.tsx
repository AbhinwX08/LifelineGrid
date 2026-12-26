import * as React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileText,
  FolderClosed,
  FolderOpen,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import '../../styles/frosted-clinical-folder.css';

/* ============================================================================
 * Lifeline Grid — Frosted Clinical Folder
 * Adapted from Frosted Folder Lookbook (@kedhareswer) for authorized clinical
 * document navigation across Clinician, Hospital, and compact Crew views.
 *
 * Strictly zero fabricated records, zero fashion demo imagery, safe reduced-
 * motion & static-list fallback if animation/ResizeObserver fails.
 * ============================================================================ */

export interface ClinicalFolderField {
  label: string;
  value: string;
  mono?: boolean;
}

export interface ClinicalFolderSheet {
  id: string;
  code: string;
  title: string;
  subtitle?: string;
  status: 'verified' | 'partial' | 'unavailable';
  statusLabel: string;
  source?: string;
  updatedAt?: string | null;
  previewLines: Array<{ label: string; value: string }>;
  fields: ClinicalFolderField[];
  notes?: string | null;
  missingNotice?: string | null;
}

export interface FrostedClinicalFolderProps {
  /** Folder cover title — keep non-sensitive (e.g. "Clinical Referral Packet"). */
  title: string;
  /** Operational reference code only — never sensitive patient names/PHI. */
  referenceCode: string;
  /** Referring or receiving organization name. */
  organizationLabel: string;
  /** Packet status badge label (e.g. "PENDING", "ACCEPTED", "VERIFIED"). */
  packetStatus: string;
  /** Last updated timestamp string (formatted or ISO). */
  lastUpdatedLabel?: string | null;
  /** TRUSTNET verification label, rendered ONLY when backed by real data. */
  trustnetStatus?: string | null;
  /** Small footer line on folder cover. */
  footerLabel?: string;
  /** Up to 4 real document sheets derived from authorized backend records. */
  sheets: ClinicalFolderSheet[];
  /** Selected sheet id (controlled or uncontrolled). */
  selectedSheetId?: string | null;
  onSelectSheet?: (sheetId: string) => void;
  /** Display mode: 'full' (Clinician/Hospital desktop) or 'compact' (Crew / narrow). */
  mode?: 'full' | 'compact';
  /** Height for the desktop animated folder stage. */
  height?: string;
  /** Optional open/close control callbacks. */
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Explicit state handling */
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  emptyMessage?: string;
  /** Optional footer action (e.g. "Open Full Clinical Review"). */
  primaryActionLabel?: string;
  onPrimaryAction?: () => void;
  /** Optional disclaimer rendered quietly below folder stage. */
  disclaimer?: string | null;
  className?: string;
}

// #region geometry (pure spring physics & layout math — zero DOM access)
const ASPECT = 0.78;
const SPINE = 0.07;
const HINT_H = 30;
const PRINT_RATIO = 1.32;
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

const PAPER = [
  { dx: 0.05, dy: -0.04, w: 0.9, h: 0.95, r: -1.5 },
  { dx: 0.06, dy: 0.005, w: 0.93, h: 0.93, r: 1.0 },
  { dx: 0.055, dy: 0.032, w: 0.87, h: 0.955, r: -0.5 },
];
const STACK = [
  { dx: -0.02, r: -2.0 },
  { dx: 0.022, r: 1.3 },
  { dx: -0.01, r: -0.7 },
  { dx: 0.014, r: 0.6 },
];
const SPREAD_R = [-2.4, 1.3, -1.1, 2.2];

function layoutFor(W: number, H: number, n: number) {
  const compact = W < 700;
  const g = compact ? 16 : W < 1100 ? 32 : 48;
  const vp = compact ? 16 : 24;
  const cy = (H - vp - HINT_H) / 2;
  const areaH = cy * 2 - vp * 2;
  const fh = Math.max(
    140,
    Math.round(
      compact
        ? Math.min(areaH / 1.12, (W - g * 2) / 1.08 / ASPECT)
        : Math.min(areaH / 1.24, H * 0.72, (W / 2 - g) / 1.18 / ASPECT)
    )
  );
  const fw = Math.round(fh * ASPECT);
  const closed = { x: W / 2 - fw / 2, y: cy - fh / 2 };
  const cols = compact ? 2 : Math.max(1, n);
  const rows = Math.ceil(Math.max(1, n) / cols);
  const gap = Math.max(12, Math.round(fw * 0.06));
  const turn = Math.sin(((compact ? 1.4 : 2.4) * Math.PI) / 180) * (PRINT_RATIO / 2);
  const pw = Math.floor(
    Math.min(
      (W - g * 2 - gap * (cols - 1)) / (cols + turn * 2),
      fw * 0.7,
      compact ? (fh * 1.1 - gap * (rows - 1)) / rows / PRINT_RATIO : fw
    )
  );
  const ph = Math.round(pw * PRINT_RATIO);
  const cards = [];
  for (let i = 0; i < n; i++) {
    const c = i % cols;
    const r = Math.floor(i / cols);
    const inRow = Math.min(cols, n - r * cols);
    cards.push({
      x: W / 2 + (c - (inRow - 1) / 2) * (pw + gap),
      y: cy + (r - (rows - 1) / 2) * (ph + gap),
      r: compact ? SPREAD_R[i % 4]! * 0.45 : SPREAD_R[i % 4]!,
    });
  }
  const bcW = fw * (compact ? 0.24 : 0.26);
  const jaw = { x: closed.x + fw - (bcW * 8) / 120, y: closed.y + fh * 0.42 };
  const hintTop = H - vp - HINT_H;
  const rest = compact
    ? { x: W / 2 + fw * 0.3, y: closed.y + fh + (hintTop - closed.y - fh) * 0.52, r: -14 }
    : { x: jaw.x + fw * 0.42 + bcW * 0.88, y: closed.y + fh * 0.94, r: 16 };
  const via = compact
    ? { x: jaw.x + bcW * 0.55, y: jaw.y + (rest.y - jaw.y) * 0.35 }
    : { x: jaw.x + (rest.x - jaw.x) * 0.85, y: jaw.y };
  return { W, H, compact, g, vp, cy, fw, fh, closed, pw, ph, gap, cards, n, bcW, jaw, rest, via };
}

type Layout = ReturnType<typeof layoutFor>;
type Motion = { cover: number; vc: number; clip: number; vk: number; prints: number[]; vp: number[] };

function restState(n: number, open: boolean): Motion {
  const v = open ? 1 : 0;
  return {
    cover: v,
    vc: 0,
    clip: v,
    vk: 0,
    prints: Array.from({ length: n }, () => v),
    vp: Array.from({ length: n }, () => 0),
  };
}

function step(S: Motion, open: boolean, ms: number): boolean {
  const n = S.prints.length;
  let left = Math.min(ms, 100) / 1000;
  while (left > 1e-6) {
    const dt = Math.min(left, 0.008);
    left -= dt;
    const clipTo = open || S.cover > 0.02 ? 1 : 0;
    S.vk += ((clipTo - S.clip) * 110 - S.vk * 19) * dt;
    S.clip += S.vk * dt;

    let home = true;
    for (let i = 0; i < n; i++) if ((S.prints[i] ?? 0) > 0.06) home = false;
    const coverTo = open
      ? S.clip > 0.4 || S.cover > 0.001
        ? 1.06
        : -0.06
      : home
        ? -0.06
        : 1.06;
    S.vc += ((coverTo - S.cover) * 22 - S.vc * 5.6) * dt;
    S.cover += S.vc * dt;
    if (S.cover > 1) {
      S.cover = 1;
      S.vc = S.vc > 0.3 ? -S.vc * 0.28 : 0;
    } else if (S.cover < 0) {
      S.cover = 0;
      S.vc = S.vc < -0.3 ? -S.vc * 0.22 : 0;
    }

    for (let i = 0; i < n; i++) {
      const p = S.prints[i] ?? 0;
      const vp = S.vp[i] ?? 0;
      const nextP = i === n - 1 ? 1 : (S.prints[i + 1] ?? 0);
      const prevP = i === 0 ? 0 : (S.prints[i - 1] ?? 1);
      const to = open
        ? (S.cover > 0.56 && (i === n - 1 || nextP > 0.2)) || p > 0.02
          ? 1
          : 0
        : i === 0 || prevP < 0.8 || p < 0.98
          ? 0
          : 1;
      const nvp = vp + ((to - p) * 90 - vp * 15.5) * dt;
      S.vp[i] = nvp;
      S.prints[i] = p + nvp * dt;
    }
  }
  const goal = open ? 1 : 0;
  let still =
    Math.abs(S.clip - goal) < 0.002 &&
    Math.abs(S.vk) < 0.02 &&
    S.cover === goal &&
    S.vc === 0;
  for (let i = 0; i < n; i++) {
    if (
      Math.abs((S.prints[i] ?? 0) - goal) > 0.002 ||
      Math.abs(S.vp[i] ?? 0) > 0.02
    ) {
      still = false;
    }
  }
  if (still) {
    S.clip = goal;
    S.vk = 0;
    for (let i = 0; i < n; i++) {
      S.prints[i] = goal;
      S.vp[i] = 0;
    }
  }
  return still;
}

function pose(L: Layout, S: Motion, lift: number) {
  const angle = clamp01(S.cover) * 180;
  const cos = Math.cos((angle * Math.PI) / 180);
  const leftEdge = L.compact ? 0 : Math.min(0, SPINE * L.fw + (1 - SPINE) * L.fw * cos);
  const bx = L.W / 2 - (leftEdge + L.fw) / 2;
  const by = L.closed.y;
  const prints = [];
  for (let i = 0; i < L.n; i++) {
    const k = STACK[i % 4]!;
    const p = S.prints[i] ?? 0;
    const vp = S.vp[i] ?? 0;
    const pc = clamp01(p);
    const hx = bx + L.fw * (0.53 + k.dx);
    const hy =
      by +
      L.fh * (0.045 + i * 0.012) +
      L.ph / 2 -
      lift * (1 - clamp01(S.cover * 6)) * (0.055 + 0.011 * i) * L.fh;
    const c = L.cards[i]!;
    const swing = Math.max(-4.5, Math.min(4.5, vp * 1.4)) * (c.x < hx ? 1 : -1);
    prints.push({
      x: hx + (c.x - hx) * p,
      y: hy + (c.y - hy) * p,
      r: k.r + (c.r - k.r) * p + swing * Math.sin(pc * Math.PI),
      p,
    });
  }
  const u = Math.max(0, Math.min(1.02, S.clip));
  const jx = (1 - u) * (1 - u) * L.jaw.x + 2 * (1 - u) * u * L.via.x + u * u * L.rest.x;
  const jy = (1 - u) * (1 - u) * L.jaw.y + 2 * (1 - u) * u * L.via.y + u * u * L.rest.y;
  return {
    bx,
    by,
    angle,
    front: angle < 90,
    flash: Math.sin((angle * Math.PI) / 180) * 0.18,
    clip: { x: jx, y: jy, r: L.rest.r * u },
    prints,
  };
}
// #endregion

function statusPillClasses(status: ClinicalFolderSheet['status']): string {
  switch (status) {
    case 'verified':
      return 'border-[#00c99a]/45 bg-[#00c99a]/15 text-[#7ef2d4]';
    case 'partial':
      return 'border-[#ffb547]/45 bg-[#ffb547]/15 text-[#ffd38f]';
    default:
      return 'border-[#41657a] bg-[#0d2b40] text-[#b8c8d6]';
  }
}

export function FrostedClinicalFolder({
  title,
  referenceCode,
  organizationLabel,
  packetStatus,
  lastUpdatedLabel,
  trustnetStatus,
  footerLabel = 'Authorized clinical record',
  sheets,
  selectedSheetId: controlledSelectedId,
  onSelectSheet,
  mode = 'full',
  height = '430px',
  defaultOpen = false,
  onOpenChange,
  loading = false,
  error = null,
  onRetry,
  emptyMessage = 'No supporting documents have been attached to this referral.',
  primaryActionLabel,
  onPrimaryAction,
  disclaimer,
  className,
}: FrostedClinicalFolderProps) {
  const list = React.useMemo(() => sheets.slice(0, 4), [sheets]);
  const n = list.length;
  const uid = React.useId().replace(/[^a-zA-Z0-9]/g, '');

  const [open, setOpen] = React.useState(defaultOpen);
  const [internalSelectedId, setInternalSelectedId] = React.useState<string | null>(
    list[0]?.id ?? null
  );
  const [animationFailed, setAnimationFailed] = React.useState(false);
  const [isNarrow, setIsNarrow] = React.useState(false);
  const [reducedMotion, setReducedMotion] = React.useState(false);
  const [L, setL] = React.useState<Layout | null>(null);

  const activeSheetId = controlledSelectedId ?? internalSelectedId;
  const activeSheet = list.find((s) => s.id === activeSheetId) ?? list[0] ?? null;

  const selectSheet = React.useCallback(
    (id: string) => {
      setInternalSelectedId(id);
      if (onSelectSheet) onSelectSheet(id);
    },
    [onSelectSheet]
  );

  React.useEffect(() => {
    if (!activeSheetId && list[0]) {
      setInternalSelectedId(list[0].id);
    } else if (activeSheetId && list.length > 0 && !list.some((s) => s.id === activeSheetId)) {
      setInternalSelectedId(list[0]!.id);
    }
  }, [activeSheetId, list]);

  const rootRef = React.useRef<HTMLDivElement | null>(null);
  const shellRef = React.useRef<HTMLDivElement | null>(null);
  const coverRef = React.useRef<HTMLDivElement | null>(null);
  const faceRef = React.useRef<HTMLDivElement | null>(null);
  const bclipRef = React.useRef<SVGSVGElement | null>(null);
  const sheetRefs = React.useRef<(HTMLButtonElement | null)[]>([]);
  const gradRef = React.useRef<SVGLinearGradientElement | null>(null);
  const glossRef = React.useRef<SVGRectElement | null>(null);
  const m = React.useRef({
    L: null as Layout | null,
    S: restState(n, defaultOpen),
    open: defaultOpen,
    raf: 0,
    last: 0,
    reduced: false,
    mx: 0,
    my: 0,
    tx: 0,
    ty: 0,
    vx: 0,
    vy: 0,
    hover: 0,
    lift: 0,
    vl: 0,
  });

  const paint = React.useCallback(() => {
    const s = m.current;
    const lay = s.L;
    const shell = shellRef.current;
    const cover = coverRef.current;
    if (!lay || !shell || !cover) return;
    const P = pose(lay, s.S, s.lift);
    const amp = 8 - 6 * (P.angle / 180);
    shell.style.transformOrigin =
      (lay.W / 2 - P.bx).toFixed(1) + 'px ' + (lay.cy - P.by).toFixed(1) + 'px';
    shell.style.transform =
      'translate3d(' +
      P.bx.toFixed(2) +
      'px,' +
      P.by.toFixed(2) +
      'px,0) rotateX(' +
      (-s.ty * amp).toFixed(3) +
      'deg) rotateY(' +
      (s.tx * amp).toFixed(3) +
      'deg)';
    shell.style.setProperty('--fcf-lx', (50 + s.tx * 38).toFixed(1) + '%');
    shell.style.setProperty('--fcf-ly', (38 + s.ty * 32).toFixed(1) + '%');
    shell.style.setProperty('--fcf-fl', P.flash.toFixed(3));
    cover.style.transform = 'rotateY(' + (-P.angle).toFixed(2) + 'deg)';
    if (faceRef.current) faceRef.current.style.opacity = P.front ? '1' : '0';

    for (let i = 0; i < P.prints.length; i++) {
      const el = sheetRefs.current[i];
      if (!el) continue;
      const q = P.prints[i]!;
      const deep = (1 - Math.max(0, Math.min(1, q.p))) * lay.fw * 0.006 * (1 + i * 0.2);
      el.style.transform =
        'translate3d(' +
        (q.x - lay.pw / 2 - P.bx - s.tx * deep).toFixed(2) +
        'px,' +
        (q.y - lay.ph / 2 - P.by - s.ty * deep).toFixed(2) +
        'px,0) rotate(' +
        q.r.toFixed(3) +
        'deg)';
      el.style.zIndex = P.front ? '2' : '6';
    }
    const bc = bclipRef.current;
    if (bc) {
      bc.style.transform =
        'translate3d(' +
        (P.clip.x - lay.jaw.x - (P.bx - lay.closed.x)).toFixed(2) +
        'px,' +
        (P.clip.y - lay.jaw.y).toFixed(2) +
        'px,0) rotate(' +
        P.clip.r.toFixed(2) +
        'deg)';
    }
    if (gradRef.current) {
      gradRef.current.setAttribute(
        'gradientTransform',
        'rotate(' + (18 + s.tx * 48 + s.ty * 22).toFixed(1) + ' .5 .5)'
      );
    }
    if (glossRef.current) {
      glossRef.current.setAttribute('x', (86 + s.tx * 9).toFixed(1));
    }
  }, []);

  const kick = React.useCallback(() => {
    const s = m.current;
    if (s.raf) return;
    s.last = 0;
    const tick = () => {
      try {
        const now = performance.now();
        const dt = s.last ? Math.min(100, now - s.last) : 16;
        s.last = now;
        let still = true;
        if (s.reduced) {
          s.S = restState(s.S.prints.length, s.open);
          s.tx = s.ty = s.vx = s.vy = s.lift = s.vl = 0;
        } else {
          still = step(s.S, s.open, dt);
          let left = dt / 1000;
          while (left > 1e-6) {
            const h = Math.min(left, 0.008);
            left -= h;
            s.vx += ((s.mx - s.tx) * 70 - s.vx * 11.5) * h;
            s.tx += s.vx * h;
            s.vy += ((s.my - s.ty) * 70 - s.vy * 11.5) * h;
            s.ty += s.vy * h;
            s.vl += ((s.hover - s.lift) * 150 - s.vl * 14) * h;
            s.lift += s.vl * h;
          }
          if (
            Math.abs(s.mx - s.tx) > 0.002 ||
            Math.abs(s.my - s.ty) > 0.002 ||
            Math.abs(s.vx) > 0.01 ||
            Math.abs(s.vy) > 0.01
          ) {
            still = false;
          }
          if (Math.abs(s.hover - s.lift) > 0.003 || Math.abs(s.vl) > 0.01) {
            still = false;
          }
        }
        paint();
        s.raf = still ? 0 : requestAnimationFrame(tick);
      } catch {
        s.raf = 0;
        setAnimationFailed(true);
      }
    };
    s.raf = requestAnimationFrame(tick);
  }, [paint]);

  React.useEffect(() => {
    const mq =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;
    if (mq) {
      m.current.reduced = mq.matches;
      setReducedMotion(mq.matches);
    }
    const onMq = () => {
      if (!mq) return;
      m.current.reduced = mq.matches;
      setReducedMotion(mq.matches);
      kick();
    };
    mq?.addEventListener('change', onMq);

    const widthMq =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(max-width: 767px)')
        : null;
    if (widthMq) setIsNarrow(widthMq.matches);
    const onWidthMq = () => {
      if (widthMq) setIsNarrow(widthMq.matches);
    };
    widthMq?.addEventListener('change', onWidthMq);

    return () => {
      mq?.removeEventListener('change', onMq);
      widthMq?.removeEventListener('change', onWidthMq);
    };
  }, [kick]);

  const useStaticLayout = mode === 'compact' || animationFailed || isNarrow;

  React.useEffect(() => {
    if (useStaticLayout || loading || error || n === 0) return;
    const el = rootRef.current;
    if (!el) return;
    if (typeof ResizeObserver === 'undefined') {
      setAnimationFailed(true);
      return;
    }
    let ro: ResizeObserver | null = null;
    try {
      ro = new ResizeObserver((entries) => {
        const entry = entries[0];
        if (!entry) return;
        const r = entry.contentRect;
        if (r.width < 10 || r.height < 10) return;
        const lay = layoutFor(r.width, r.height, n);
        m.current.L = lay;
        if (m.current.S.prints.length !== n) m.current.S = restState(n, m.current.open);
        setL(lay);
      });
      ro.observe(el);
    } catch {
      setAnimationFailed(true);
    }
    return () => {
      ro?.disconnect();
      if (m.current.raf) {
        cancelAnimationFrame(m.current.raf);
        m.current.raf = 0;
      }
    };
  }, [useStaticLayout, loading, error, n]);

  React.useLayoutEffect(() => {
    if (!useStaticLayout) paint();
  }, [L, paint, useStaticLayout]);

  const toggle = React.useCallback(
    (next?: boolean) => {
      const s = m.current;
      const to = next === undefined ? !s.open : next;
      if (to === s.open) return;
      s.open = to;
      if (to) s.hover = 0;
      setOpen(to);
      if (onOpenChange) onOpenChange(to);
      if (!useStaticLayout) kick();
    },
    [kick, onOpenChange, useStaticLayout]
  );

  // Sync motion state if user switches referral while folder is open
  React.useEffect(() => {
    if (m.current.S.prints.length !== n) {
      m.current.S = restState(n, m.current.open);
      if (!useStaticLayout) paint();
    }
  }, [n, paint, useStaticLayout]);

  // Escape closes folder wherever focus sits
  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') toggle(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, toggle]);

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const s = m.current;
    if (e.pointerType !== 'mouse' || s.reduced || useStaticLayout) return;
    const r = e.currentTarget.getBoundingClientRect();
    s.mx = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width) * 2 - 1));
    s.my = Math.max(-1, Math.min(1, ((e.clientY - r.top) / r.height) * 2 - 1));
    kick();
  };

  const onPointerLeave = () => {
    const s = m.current;
    s.mx = s.my = 0;
    s.hover = 0;
    if (!useStaticLayout) kick();
  };

  const onHover = (v: number) => (e: React.PointerEvent) => {
    const s = m.current;
    if (e.pointerType !== 'mouse' || s.reduced || useStaticLayout) return;
    s.hover = s.open ? 0 : v;
    kick();
  };

  // --- Explicit States: Loading / Error / Empty ---
  if (loading) {
    return (
      <div
        role="status"
        aria-live="polite"
        className={`rounded-[16px] border border-[#17445b] bg-[#0d1d2e] p-6 text-xs text-[#b8c8d6] ${className ?? ''}`}
      >
        <div className="flex items-center gap-2.5">
          <div className="h-4 w-4 animate-spin rounded-full border-2 border-[#23c7b7] border-t-transparent" aria-hidden="true" />
          <span className="font-semibold text-[#eaf7fc]">Loading referral packet documents…</span>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-20 rounded-xl border border-[#17445b]/80 bg-[#101c2c]/70" />
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div
        role="alert"
        className={`rounded-[16px] border border-[#ff4d61]/45 bg-[#261621] p-5 text-xs text-[#fecdd3] ${className ?? ''}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#ff9aa6]" aria-hidden="true" />
            <div>
              <p className="font-display text-sm font-bold text-white">
                Unable to load referral packet
              </p>
              <p className="mt-1 text-[#fecdd3]/90">{error}</p>
            </div>
          </div>
          {onRetry ? (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#ff9aa6]/45 bg-[#ff4d61]/20 px-3 py-1.5 text-xs font-bold text-white hover:bg-[#ff4d61]/30 focus-visible:outline-2 focus-visible:outline-[#23c7b7]"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Retry
            </button>
          ) : null}
        </div>
      </div>
    );
  }

  if (n === 0) {
    return (
      <div
        className={`rounded-[16px] border border-dashed border-[#274059] bg-[#101c2c]/90 p-6 text-center text-xs text-[#b8c8d6] ${className ?? ''}`}
      >
        <FolderClosed className="mx-auto h-6 w-6 text-[#23c7b7]" aria-hidden="true" />
        <p className="mt-2 font-display text-sm font-bold text-[#eaf7fc]">{title}</p>
        <p className="mt-1 text-[#b8c8d6]">{emptyMessage}</p>
      </div>
    );
  }

  const fw = L ? L.fw : 0;
  const fh = L ? L.fh : 0;
  const pw = L ? L.pw : 0;
  const pcH = fh * 0.16;
  const bcW = L ? L.bcW : 0;

  const vars = {
    '--fcf-bg': '#0c1a29',
    '--fcf-tint': '#00a99d',
    '--fcf-paper': '#f7f8f5',
    '--fcf-t': (L ? Math.max(12, Math.min(18, fw * 0.056)) : 14).toFixed(2) + 'px',
    '--fcf-s': (L ? Math.max(7.5, Math.min(10.5, fw * 0.032)) : 9).toFixed(2) + 'px',
    '--fcf-c': (L ? Math.max(9.5, Math.min(12.5, pw * 0.068)) : 11).toFixed(2) + 'px',
    '--fcf-m': (L ? Math.max(7, Math.round(pw * 0.055)) : 9) + 'px',
    '--fcf-lx': '50%',
    '--fcf-ly': '38%',
    '--fcf-fl': '0',
  } as React.CSSProperties;

  return (
    <div className={`space-y-3 ${className ?? ''}`}>
      {/* Header Control Bar — ensures touch/keyboard/screen-reader access independent of animation */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#17445b] bg-[#101c2c] px-4 py-2.5 text-xs">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {open ? (
            <FolderOpen className="h-4 w-4 shrink-0 text-[#23c7b7]" aria-hidden="true" />
          ) : (
            <FolderClosed className="h-4 w-4 shrink-0 text-[#23c7b7]" aria-hidden="true" />
          )}
          <span className="font-display font-bold text-white">{title}</span>
          <span className="rounded bg-[#172a40] px-2 py-0.5 font-mono text-[10px] font-bold text-[#23c7b7]">
            {referenceCode}
          </span>
          <span className="rounded-full border border-[#23c7b7]/40 bg-[#00a99d]/15 px-2 py-0.5 font-mono text-[10px] font-bold text-[#ddf5f1]">
            {packetStatus.replaceAll('_', ' ')}
          </span>
          {trustnetStatus ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-[#00c99a]/45 bg-[#00c99a]/15 px-2 py-0.5 font-mono text-[10px] font-bold text-[#7ef2d4]">
              <ShieldCheck className="h-3 w-3" aria-hidden="true" />
              {trustnetStatus.replaceAll('_', ' ')}
            </span>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => toggle()}
            aria-expanded={open}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#23c7b7]/50 bg-[#077d73] px-3 py-1.5 text-[11px] font-bold text-white transition-colors hover:bg-[#00a99d] focus-visible:outline-2 focus-visible:outline-[#23c7b7]"
          >
            {open ? (
              <>
                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                Close Packet
              </>
            ) : (
              <>
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                Open Packet ({n})
              </>
            )}
          </button>
          {primaryActionLabel && onPrimaryAction ? (
            <button
              type="button"
              onClick={onPrimaryAction}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#274059] bg-[#172a40] px-3 py-1.5 text-[11px] font-bold text-[#ddf5f1] hover:border-[#23c7b7] hover:text-white focus-visible:outline-2 focus-visible:outline-[#23c7b7]"
            >
              {primaryActionLabel}
            </button>
          ) : null}
        </div>
      </div>

      {/* Interactive Stage: Full Frosted Folder on Desktop OR Compact/Accessible Fallback */}
      {useStaticLayout ? (
        <div className="rounded-2xl border border-[#17445b] bg-[#101c2c] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#b8c8d6]">
            <span>{organizationLabel}</span>
            {lastUpdatedLabel ? <span className="font-mono">{lastUpdatedLabel}</span> : null}
          </div>
          {open ? (
            <div
              role="tablist"
              aria-label={`${title} document sheets`}
              className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4"
            >
              {list.map((sh) => {
                const selected = sh.id === activeSheet?.id;
                return (
                  <button
                    key={sh.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => selectSheet(sh.id)}
                    className={`cursor-pointer rounded-xl border p-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-[#23c7b7] ${
                      selected
                        ? 'border-[#23c7b7] bg-[#172a40] shadow-[0_0_0_1px_#23c7b7]'
                        : 'border-[#203c56] bg-[#0c1a29] hover:border-[#00a99d]/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] font-bold uppercase text-[#23c7b7]">
                        {sh.code}
                      </span>
                      <span
                        className={`rounded-full border px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase ${statusPillClasses(sh.status)}`}
                      >
                        {sh.statusLabel}
                      </span>
                    </div>
                    <p className="mt-1.5 font-display text-xs font-bold text-white">{sh.title}</p>
                    {sh.subtitle ? (
                      <p className="mt-0.5 text-[11px] text-[#b8c8d6]">{sh.subtitle}</p>
                    ) : null}
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="mt-2 text-xs text-[#b8c8d6]">
              Select <strong className="text-[#ddf5f1]">Open Packet ({n})</strong> to inspect available clinical sheets.
            </p>
          )}
        </div>
      ) : (
        <div
          ref={rootRef}
          className={`lg-fcf-root ${open ? 'lg-fcf-open' : ''}`}
          style={{ ...vars, height, minHeight: height }}
          onPointerMove={onPointerMove}
          onPointerLeave={onPointerLeave}
        >
          <div className="lg-fcf-glow" aria-hidden="true" />
          <div className="lg-fcf-rig" style={{ visibility: L ? 'visible' : 'hidden' }}>
            <div
              ref={shellRef}
              className="lg-fcf-shell"
              style={{ width: fw, height: fh }}
              onClick={() => toggle()}
              onPointerEnter={onHover(1)}
              onPointerLeave={onHover(0)}
              role="button"
              tabIndex={0}
              aria-expanded={open}
              aria-label={`${open ? 'Close' : 'Open'} ${title} ${referenceCode}`}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  toggle();
                }
              }}
            >
              <div className="lg-fcf-back" aria-hidden="true" />
              {L && !L.compact ? <div className="lg-fcf-tab" aria-hidden="true" /> : null}

              {PAPER.map((k, i) => (
                <div
                  key={i}
                  className={`lg-fcf-paper ${i === PAPER.length - 1 ? 'lg-fcf-ruled' : ''}`}
                  aria-hidden="true"
                  style={{
                    left: `${((0.5 + k.dx - k.w / 2) * 100).toFixed(2)}%`,
                    top: `${((0.5 + k.dy - k.h / 2) * 100).toFixed(2)}%`,
                    width: `${(k.w * 100).toFixed(2)}%`,
                    height: `${(k.h * 100).toFixed(2)}%`,
                    transform: `rotate(${k.r}deg)`,
                  }}
                />
              ))}

              {list.map((sh, i) => {
                const selected = sh.id === activeSheet?.id;
                return (
                  <button
                    key={sh.id}
                    type="button"
                    ref={(el) => {
                      sheetRefs.current[i] = el;
                    }}
                    className="lg-fcf-sheet"
                    data-selected={selected ? 'true' : 'false'}
                    style={{ width: pw, height: L ? L.ph : 0 }}
                    aria-label={`${sh.code}: ${sh.title} (${sh.statusLabel})`}
                    aria-pressed={selected}
                    tabIndex={open ? 0 : -1}
                    aria-hidden={!open}
                    onClick={(e) => {
                      if (m.current.open) {
                        e.stopPropagation();
                        selectSheet(sh.id);
                      }
                    }}
                  >
                    <div className="lg-fcf-in">
                      <div className="lg-fcf-sheet-body">
                        <div className="lg-fcf-sheet-top">
                          <span className="lg-fcf-sheet-code">{sh.code}</span>
                          <span className="lg-fcf-sheet-badge" data-tone={sh.status}>
                            {sh.statusLabel}
                          </span>
                        </div>
                        <div className="lg-fcf-sheet-lines">
                          {sh.previewLines.slice(0, 3).map((line, li) => (
                            <div key={li} className="lg-fcf-line-item">
                              <span className="lg-fcf-line-label">{line.label}</span>
                              <span className="lg-fcf-line-val">{line.value}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                      <div className="lg-fcf-cap">
                        <span className="lg-fcf-name">{sh.title}</span>
                        <span className="lg-fcf-sheet-code">
                          {selected ? 'Active' : 'Select'}
                        </span>
                        {sh.subtitle ? <span className="lg-fcf-det">{sh.subtitle}</span> : null}
                      </div>
                    </div>
                  </button>
                );
              })}

              {/* Frosted translucent cover */}
              <div
                ref={coverRef}
                className="lg-fcf-cover"
                style={{ left: `${SPINE * 100}%`, transformOrigin: '0 50%' }}
              >
                <div className="lg-fcf-sheen" aria-hidden="true" />
                <div ref={faceRef} className="lg-fcf-face">
                  <div className="lg-fcf-brand-row">
                    <span className="lg-fcf-brand-tag">Lifeline Grid</span>
                    <span className="lg-fcf-status-chip">{packetStatus.replaceAll('_', ' ')}</span>
                  </div>
                  <div className="lg-fcf-head">
                    <h3 className="lg-fcf-title">{title}</h3>
                    <p className="lg-fcf-ref">{referenceCode}</p>
                    <p>{organizationLabel}</p>
                    <div className="lg-fcf-meta-grid">
                      {lastUpdatedLabel ? <span>Updated: {lastUpdatedLabel}</span> : null}
                      {trustnetStatus ? (
                        <span>TRUSTNET: {trustnetStatus.replaceAll('_', ' ')}</span>
                      ) : null}
                      <span>Sheets attached: {n}</span>
                    </div>
                  </div>
                  <div className="lg-fcf-foot">
                    <p>{footerLabel}</p>
                    <span className="lg-fcf-wordmark">LG</span>
                  </div>

                  {/* Top metallic paperclip */}
                  <svg
                    className="lg-fcf-pclip"
                    viewBox="0 0 24 94"
                    width={pcH * (24 / 94)}
                    height={pcH}
                    style={{ top: -pcH * 0.13 }}
                    aria-hidden="true"
                  >
                    <defs>
                      <linearGradient
                        ref={gradRef}
                        id={`${uid}p`}
                        x1="0"
                        y1="0"
                        x2="1"
                        y2="0"
                        gradientTransform="rotate(18 .5 .5)"
                      >
                        <stop offset="0" stopColor="#8fa1a6" />
                        <stop offset=".3" stopColor="#f7f8f5" />
                        <stop offset=".5" stopColor="#7c8d92" />
                        <stop offset=".72" stopColor="#ddf5f1" />
                        <stop offset="1" stopColor="#6d7d82" />
                      </linearGradient>
                    </defs>
                    <path
                      d="M9 26V72a4.5 4.5 0 0 0 9 0V12a8 8 0 0 0-16 0V80a10 10 0 0 0 20 0V30"
                      fill="none"
                      stroke={`url(#${uid}p)`}
                      strokeWidth="2.1"
                      strokeLinecap="round"
                    />
                  </svg>
                </div>
              </div>

              <div className="lg-fcf-spine" style={{ width: `${SPINE * 100}%` }} aria-hidden="true" />

              {/* Side binder clip */}
              <svg
                ref={bclipRef}
                className="lg-fcf-bclip"
                viewBox="0 0 120 64"
                width={bcW}
                height={bcW * (64 / 120)}
                style={{
                  marginLeft: fw - bcW * (104 / 120),
                  marginTop: fh * 0.42 - bcW * (32 / 120),
                  transformOrigin: '80% 50%',
                }}
                aria-hidden="true"
              >
                <defs>
                  <linearGradient id={`${uid}w`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#f7f8f5" />
                    <stop offset=".5" stopColor="#8b9a9f" />
                    <stop offset="1" stopColor="#ddf5f1" />
                  </linearGradient>
                  <linearGradient id={`${uid}b`} x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0" stopColor="#203c56" />
                    <stop offset=".35" stopColor="#101c2c" />
                    <stop offset="1" stopColor="#172a40" />
                  </linearGradient>
                  <linearGradient id={`${uid}g`} x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0" stopColor="#ffffff" stopOpacity="0" />
                    <stop offset=".5" stopColor="#ddf5f1" stopOpacity=".5" />
                    <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
                  </linearGradient>
                  <clipPath id={`${uid}k`}>
                    <path d="M76 5h30a5 5 0 0 1 5 5v44a5 5 0 0 1-5 5H76z" />
                  </clipPath>
                </defs>
                <path
                  d="M80 15C60 19 46 27 31 23.5a9 9 0 1 0 0 17C46 37 60 45 80 49"
                  fill="none"
                  stroke={`url(#${uid}w)`}
                  strokeWidth="2.6"
                  strokeLinecap="round"
                />
                <path
                  d="M76 5h30a5 5 0 0 1 5 5v44a5 5 0 0 1-5 5H76z"
                  fill={`url(#${uid}b)`}
                />
                <g clipPath={`url(#${uid}k)`}>
                  <rect ref={glossRef} x="86" y="5" width="9" height="54" fill={`url(#${uid}g)`} />
                </g>
                <path d="M76 5v54" stroke="#3b5a73" strokeWidth="1.4" />
              </svg>
            </div>
          </div>

          <button
            type="button"
            className="lg-fcf-hint"
            style={{ bottom: L ? L.vp : 16, height: HINT_H }}
            aria-expanded={open}
            onClick={(e) => {
              e.stopPropagation();
              toggle();
            }}
          >
            <i aria-hidden="true" />
            {open ? 'Close packet · Esc' : 'Open packet'}
          </button>
        </div>
      )}

      {/* Selected Sheet Reader — always readable & keyboard accessible even when folder is closed */}
      {activeSheet ? (
        <section
          aria-label={`Selected document: ${activeSheet.title}`}
          className="rounded-2xl border border-[#17445b] bg-[#0d1f30] p-4 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#17445b]/80 pb-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <FileText className="h-4 w-4 text-[#23c7b7]" aria-hidden="true" />
              <span className="font-mono text-[10px] font-bold uppercase text-[#23c7b7]">
                {activeSheet.code}
              </span>
              <h4 className="font-display text-sm font-bold text-white">{activeSheet.title}</h4>
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[9px] font-bold uppercase ${statusPillClasses(activeSheet.status)}`}
              >
                {activeSheet.status === 'verified' ? (
                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                ) : null}
                {activeSheet.statusLabel}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[10px] text-[#b8c8d6]">
              {activeSheet.source ? (
                <span className="font-mono">Source: {activeSheet.source}</span>
              ) : null}
              {activeSheet.updatedAt ? (
                <span className="font-mono">{activeSheet.updatedAt}</span>
              ) : null}
            </div>
          </div>

          {/* Quick sheet switcher tabs so users never depend on the animation */}
          <div className="mt-2.5 flex flex-wrap gap-1.5" role="tablist" aria-label="Switch clinical packet sheet">
            {list.map((sh) => {
              const selected = sh.id === activeSheet.id;
              return (
                <button
                  key={sh.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => selectSheet(sh.id)}
                  className={`cursor-pointer rounded-lg border px-2.5 py-1 font-mono text-[10px] font-bold transition-colors focus-visible:outline-2 focus-visible:outline-[#23c7b7] ${
                    selected
                      ? 'border-[#23c7b7] bg-[#00a99d]/20 text-[#ddf5f1]'
                      : 'border-[#203c56] bg-[#101c2c] text-[#b8c8d6] hover:border-[#00a99d]/50 hover:text-white'
                  }`}
                >
                  {sh.code}: {sh.title}
                </button>
              );
            })}
          </div>

          <dl className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {activeSheet.fields.map((f) => (
              <div
                key={f.label}
                className="rounded-lg border border-[#17445b]/80 bg-[#101c2c]/85 px-3 py-2"
              >
                <dt className="font-mono text-[10px] uppercase tracking-wider text-[#96b3c4]">
                  {f.label}
                </dt>
                <dd
                  className={`mt-1 text-xs font-semibold text-[#eaf7fc] break-words ${
                    f.mono ? 'font-mono' : ''
                  }`}
                >
                  {f.value}
                </dd>
              </div>
            ))}
          </dl>

          {activeSheet.notes ? (
            <div className="mt-3 rounded-lg border border-[#203c56] bg-[#101c2c]/90 p-3 text-xs leading-relaxed text-[#ddf5f1]">
              {activeSheet.notes}
            </div>
          ) : null}

          {activeSheet.missingNotice ? (
            <p className="mt-3 rounded-lg border border-dashed border-[#ffb547]/45 bg-[#2a2114]/60 px-3 py-2 text-[11px] text-[#fde68a]">
              {activeSheet.missingNotice}
            </p>
          ) : null}

          {reducedMotion ? (
            <p className="mt-2 font-mono text-[10px] text-[#96b3c4]">
              Reduced-motion preference active — instant sheet transitions enabled.
            </p>
          ) : null}
        </section>
      ) : null}

      {disclaimer ? (
        <p className="text-[11px] leading-relaxed text-[#96b3c4]">{disclaimer}</p>
      ) : null}
    </div>
  );
}

export default FrostedClinicalFolder;
