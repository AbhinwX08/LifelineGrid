import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ElementType,
  type ReactNode,
} from 'react';

interface HighlightSweepContextValue {
  activeOrder: number;
  color: string;
  reducedMotion: boolean;
  isVisible: boolean;
  registerOrder: (order: number) => () => void;
}

const HighlightSweepContext = createContext<HighlightSweepContextValue | null>(null);

export interface HighlightSweepProps {
  children: ReactNode;
  color?: string;
  repeat?: 'once' | 'forever';
  loop?: boolean;
  /** Milliseconds each phrase stays highlighted before advancing. */
  stepDurationMs?: number;
  className?: string;
  style?: CSSProperties;
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(mq.matches);
    update();
    mq.addEventListener?.('change', update);
    return () => mq.removeEventListener?.('change', update);
  }, []);

  return reduced;
}

export function HighlightSweep({
  children,
  color = '#27e8f2',
  repeat = 'once',
  loop,
  stepDurationMs = 2800,
  className,
  style,
}: HighlightSweepProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const reducedMotion = usePrefersReducedMotion();
  const [isVisible, setIsVisible] = useState(true);
  const [orders, setOrders] = useState<number[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);

  const shouldLoop = loop ?? repeat === 'forever';

  useEffect(() => {
    const el = rootRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) setIsVisible(entry.isIntersecting);
      },
      { threshold: 0.1 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const sortedOrders = useMemo(() => {
    const unique = Array.from(new Set(orders));
    unique.sort((a, b) => a - b);
    return unique;
  }, [orders]);

  useEffect(() => {
    if (reducedMotion || !isVisible || sortedOrders.length === 0) return;
    if (!shouldLoop && activeIndex >= sortedOrders.length - 1) return;

    const timer = window.setTimeout(() => {
      setActiveIndex((prev) => {
        if (sortedOrders.length === 0) return 0;
        const next = prev + 1;
        return shouldLoop ? next % sortedOrders.length : Math.min(next, sortedOrders.length - 1);
      });
    }, stepDurationMs);

    return () => window.clearTimeout(timer);
  }, [activeIndex, isVisible, reducedMotion, shouldLoop, sortedOrders.length, stepDurationMs]);

  const registerOrder = useMemo(
    () => (order: number) => {
      setOrders((prev) => (prev.includes(order) ? prev : [...prev, order]));
      return () => {
        setOrders((prev) => prev.filter((item) => item !== order));
      };
    },
    []
  );

  const activeOrder = sortedOrders.length > 0 ? sortedOrders[activeIndex % sortedOrders.length] ?? 0 : 0;

  const value = useMemo<HighlightSweepContextValue>(
    () => ({
      activeOrder,
      color,
      reducedMotion,
      isVisible,
      registerOrder,
    }),
    [activeOrder, color, reducedMotion, isVisible, registerOrder]
  );

  return (
    <HighlightSweepContext.Provider value={value}>
      <div ref={rootRef} className={className} style={style}>
        {children}
      </div>
    </HighlightSweepContext.Provider>
  );
}

export interface SweepTextProps {
  text: string;
  order?: number;
  as?: ElementType;
  className?: string;
}

function splitHighlightedSegments(text: string): Array<{ content: string; highlighted: boolean }> {
  const parts: Array<{ content: string; highlighted: boolean }> = [];
  const pattern = /\[\[([\s\S]+?)\]\]/g;
  let lastIndex = 0;
  let match = pattern.exec(text);

  if (!match) {
    return [{ content: text, highlighted: true }];
  }

  while (match !== null) {
    if (match.index > lastIndex) {
      parts.push({ content: text.slice(lastIndex, match.index), highlighted: false });
    }
    parts.push({ content: match[1] ?? '', highlighted: true });
    lastIndex = pattern.lastIndex;
    match = pattern.exec(text);
  }

  if (lastIndex < text.length) {
    parts.push({ content: text.slice(lastIndex), highlighted: false });
  }

  return parts;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    const r = parseInt(clean[0]! + clean[0]!, 16);
    const g = parseInt(clean[1]! + clean[1]!, 16);
    const b = parseInt(clean[2]! + clean[2]!, 16);
    if ([r, g, b].every(Number.isFinite)) return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if ([r, g, b].every(Number.isFinite)) return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  return `rgba(39, 232, 242, ${alpha})`;
}

export function SweepText({
  text,
  order = 0,
  as: Component = 'span',
  className,
}: SweepTextProps) {
  const ctx = useContext(HighlightSweepContext);

  useEffect(() => {
    if (!ctx) return;
    return ctx.registerOrder(order);
  }, [ctx, order]);

  const segments = useMemo(() => splitHighlightedSegments(text), [text]);
  const color = ctx?.color ?? '#27e8f2';
  const isActive = ctx ? ctx.isVisible && ctx.activeOrder === order : false;
  const reducedMotion = ctx?.reducedMotion ?? false;
  const softFill = hexToRgba(color, reducedMotion ? 0.18 : 0.22);
  const edgeLine = hexToRgba(color, 0.55);

  return (
    <Component className={className}>
      {segments.map((segment, idx) => {
        if (!segment.highlighted) {
          return <span key={`${idx}-plain`}>{segment.content}</span>;
        }
        const style: CSSProperties = reducedMotion
          ? {
              backgroundColor: softFill,
              boxShadow: `inset 0 -2px 0 ${edgeLine}`,
              borderRadius: '0.25rem',
              paddingInline: '0.2rem',
            }
          : {
              backgroundImage: `linear-gradient(120deg, ${softFill} 0%, ${softFill} 100%)`,
              backgroundRepeat: 'no-repeat',
              backgroundPosition: 'left 88%',
              backgroundSize: isActive ? '100% 34%' : '0% 34%',
              transition: 'background-size 680ms cubic-bezier(0.22, 1, 0.36, 1)',
              borderRadius: '0.15rem',
              boxDecorationBreak: 'clone',
              WebkitBoxDecorationBreak: 'clone',
              paddingInline: '0.12rem',
            };
        return (
          <span
            key={`${idx}-hl`}
            data-highlight-active={isActive && !reducedMotion ? 'true' : 'false'}
            style={style}
          >
            {segment.content}
          </span>
        );
      })}
    </Component>
  );
}
