'use client';

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ElementType,
  type KeyboardEvent,
  type MouseEvent,
} from 'react';
import { ArrowRight, Link2, List, Orbit, X } from 'lucide-react';
import { cn } from '../../lib/utils';

export type OrbitalNodeStatus =
  | 'completed'
  | 'active'
  | 'pending'
  | 'awaiting-data'
  | 'unavailable'
  | 'attention'
  | 'not-applicable';

export interface OrbitalTimelineNode {
  id: string;
  title: string;
  shortLabel: string;
  category: string;
  status: OrbitalNodeStatus;
  statusLabel: string;
  meta: string;
  primaryLine: string;
  secondaryLine: string;
  summary: string;
  provenanceLabel?: string | null;
  icon: ElementType;
  relatedIds: string[];
  actionLabel?: string;
  onAction?: () => void;
}

export interface RadialOrbitalTimelineProps {
  nodes: OrbitalTimelineNode[];
  centerCode: string;
  centerStatus: string;
  centerStage: string;
  resetKey?: string | null;
  emptyMessage?: string;
  className?: string;
}

interface StatusStyle {
  label: string;
  nodeRing: string;
  nodeBg: string;
  badge: string;
  dot: string;
}

const STATUS_STYLES: Record<OrbitalNodeStatus, StatusStyle> = {
  completed: {
    label: 'Completed',
    nodeRing: 'border-[#00c99a]',
    nodeBg: 'bg-[#073832] text-[#7ef2d4]',
    badge: 'border-[#00c99a]/45 bg-[#00c99a]/15 text-[#7ef2d4]',
    dot: 'bg-[#00c99a]',
  },
  active: {
    label: 'Active',
    nodeRing: 'border-[#27e8f2]',
    nodeBg: 'bg-[#083a4a] text-[#27e8f2]',
    badge: 'border-[#27e8f2]/50 bg-[#27e8f2]/15 text-[#7ef2f7]',
    dot: 'bg-[#27e8f2]',
  },
  pending: {
    label: 'Pending',
    nodeRing: 'border-[#2a556e]',
    nodeBg: 'bg-[#071f31] text-[#96b3c4]',
    badge: 'border-[#2a556e] bg-[#0a2437] text-[#a9c2d0]',
    dot: 'bg-[#6b8ca1]',
  },
  'awaiting-data': {
    label: 'Awaiting Data',
    nodeRing: 'border-[#ffb547]/70',
    nodeBg: 'bg-[#2b2212] text-[#ffd38f]',
    badge: 'border-[#ffb547]/45 bg-[#ffb547]/15 text-[#ffd38f]',
    dot: 'bg-[#ffb547]',
  },
  unavailable: {
    label: 'Unavailable',
    nodeRing: 'border-[#475569]',
    nodeBg: 'bg-[#0d1c29] text-[#8fa6b5]',
    badge: 'border-[#475569]/70 bg-[#112434] text-[#94a8b7]',
    dot: 'bg-[#64748b]',
  },
  attention: {
    label: 'Attention Required',
    nodeRing: 'border-[#ff4d61]',
    nodeBg: 'bg-[#36141d] text-[#ff9aa6]',
    badge: 'border-[#ff4d61]/50 bg-[#ff4d61]/15 text-[#fecdd3]',
    dot: 'bg-[#ff4d61]',
  },
  'not-applicable': {
    label: 'Not Applicable',
    nodeRing: 'border-[#1e3c50]',
    nodeBg: 'bg-[#061826] text-[#6d8798]',
    badge: 'border-[#1e3c50] bg-[#071a29] text-[#7c99aa]',
    dot: 'bg-[#4b6577]',
  },
};

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReduced(mq.matches);
    sync();
    mq.addEventListener?.('change', sync);
    return () => mq.removeEventListener?.('change', sync);
  }, []);
  return reduced;
}

export function RadialOrbitalTimeline({
  nodes,
  centerCode,
  centerStatus,
  centerStage,
  resetKey,
  emptyMessage = 'No active mission data available for the orbital timeline.',
  className,
}: RadialOrbitalTimelineProps) {
  const reducedMotion = usePrefersReducedMotion();
  const uid = useId().replace(/:/g, '');
  const [activeNodeId, setActiveNodeId] = useState<string | null>(null);
  const [rotationAngle, setRotationAngle] = useState(0);
  const [viewMode, setViewMode] = useState<'orbital' | 'list'>('orbital');
  const [radius, setRadius] = useState(118);
  const [isVisible, setIsVisible] = useState(true);
  const [isHovered, setIsHovered] = useState(false);

  const stageRef = useRef<HTMLDivElement>(null);
  const nodeMap = useMemo(() => {
    const map = new Map<string, OrbitalTimelineNode>();
    for (const n of nodes) map.set(n.id, n);
    return map;
  }, [nodes]);

  // Clear selection immediately when mission switches to prevent cross-mission stale state
  useEffect(() => {
    setActiveNodeId(null);
  }, [resetKey]);

  // If current active node disappears from the list, close cleanly
  useEffect(() => {
    if (activeNodeId && !nodeMap.has(activeNodeId)) {
      setActiveNodeId(null);
    }
  }, [activeNodeId, nodeMap]);

  // Observe viewport/stage width to compute safe non-overlapping orbital radius
  useEffect(() => {
    const el = stageRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width ?? 300;
      const computed = Math.max(72, Math.min(126, Math.floor((w - 88) / 2)));
      setRadius(computed);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Pause orbital timer when tab is hidden or component leaves viewport
  useEffect(() => {
    const handleVis = () => setIsVisible(!document.hidden);
    document.addEventListener('visibilitychange', handleVis);
    return () => document.removeEventListener('visibilitychange', handleVis);
  }, []);

  const isAutoRotating =
    viewMode === 'orbital' &&
    activeNodeId === null &&
    !isHovered &&
    !reducedMotion &&
    isVisible &&
    nodes.length > 0;

  useEffect(() => {
    if (!isAutoRotating) return;
    const timer = window.setInterval(() => {
      setRotationAngle((prev) => Number(((prev + 0.25) % 360).toFixed(3)));
    }, 50);
    return () => window.clearInterval(timer);
  }, [isAutoRotating]);

  const activeNode = activeNodeId ? nodeMap.get(activeNodeId) ?? null : null;
  const relatedSet = useMemo(() => new Set(activeNode?.relatedIds ?? []), [activeNode]);

  const selectNode = useCallback(
    (id: string) => {
      if (activeNodeId === id) {
        setActiveNodeId(null);
        return;
      }
      const idx = nodes.findIndex((n) => n.id === id);
      if (idx >= 0 && nodes.length > 0) {
        // Bring selected node calmly to top position (270 deg)
        const target = 270 - (idx / nodes.length) * 360;
        setRotationAngle(target);
      }
      setActiveNodeId(id);
    },
    [activeNodeId, nodes]
  );

  const handleBackgroundClick = (e: MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget) {
      setActiveNodeId(null);
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape' && activeNodeId !== null) {
      e.stopPropagation();
      setActiveNodeId(null);
      return;
    }
    if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && nodes.length > 0) {
      e.preventDefault();
      const idx = activeNodeId ? nodes.findIndex((n) => n.id === activeNodeId) : -1;
      const delta = e.key === 'ArrowRight' ? 1 : -1;
      const nextIdx = (idx + delta + nodes.length) % nodes.length;
      const next = nodes[nextIdx];
      if (next) selectNode(next.id);
    }
  };

  const positions = useMemo(() => {
    return nodes.map((node, index) => {
      const deg = ((index / Math.max(1, nodes.length)) * 360 + rotationAngle) % 360;
      const rad = (deg * Math.PI) / 180;
      const x = Math.cos(rad) * radius;
      const y = Math.sin(rad) * radius;
      return { id: node.id, x, y, deg };
    });
  }, [nodes, rotationAngle, radius]);

  const posMap = useMemo(() => {
    const m = new Map<string, { x: number; y: number }>();
    for (const p of positions) m.set(p.id, { x: p.x, y: p.y });
    return m;
  }, [positions]);

  if (nodes.length === 0) {
    return (
      <div className={cn('rounded-xl border border-[#17445b] bg-[#061c2c] p-4 text-xs text-[#96b3c4]', className)}>
        {emptyMessage}
      </div>
    );
  }

  const compact = radius < 102;

  return (
    <div className={cn('relative min-w-0', className)} onKeyDown={handleKeyDown}>
      {/* View Toggle (Accessible Orbital / List Alternative) */}
      <div className="mb-2 flex items-center justify-end gap-1">
        <div
          role="group"
          aria-label="Timeline display mode"
          className="inline-flex rounded-lg border border-[#17445b] bg-[#061a2b] p-0.5 text-[10px]"
        >
          <button
            type="button"
            onClick={() => setViewMode('orbital')}
            aria-pressed={viewMode === 'orbital'}
            className={cn(
              'inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 font-semibold transition-colors',
              viewMode === 'orbital'
                ? 'bg-[#0d3549] text-[#7ef2f7]'
                : 'text-[#91a7b6] hover:text-[#eaf7fc]'
            )}
          >
            <Orbit className="h-3 w-3" aria-hidden="true" />
            <span>Orbital</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('list')}
            aria-pressed={viewMode === 'list'}
            className={cn(
              'inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 font-semibold transition-colors',
              viewMode === 'list'
                ? 'bg-[#0d3549] text-[#7ef2f7]'
                : 'text-[#91a7b6] hover:text-[#eaf7fc]'
            )}
          >
            <List className="h-3 w-3" aria-hidden="true" />
            <span>List</span>
          </button>
        </div>
      </div>

      {viewMode === 'orbital' ? (
        <div
          ref={stageRef}
          onClick={handleBackgroundClick}
          onMouseEnter={() => setIsHovered(true)}
          onMouseLeave={() => setIsHovered(false)}
          className={cn(
            'relative mx-auto flex w-full items-center justify-center overflow-hidden rounded-xl border border-[#17445b]/80 bg-[#051828]',
            compact ? 'h-[268px]' : 'h-[304px]'
          )}
        >
          {/* Subtle SVG rings + logical relationship connectors */}
          <svg
            aria-hidden="true"
            viewBox={compact ? '-155 -140 310 280' : '-200 -160 400 320'}
            className="pointer-events-none absolute inset-0 h-full w-full"
          >
            <circle cx={0} cy={0} r={radius} fill="none" stroke="#1b4d66" strokeWidth={1} strokeDasharray="3 4" />
            <circle cx={0} cy={0} r={Math.max(38, radius - 34)} fill="none" stroke="#12384c" strokeWidth={0.8} />
            <defs>
              <radialGradient id={`${uid}-core`}>
                <stop offset="0%" stopColor="#27e8f2" stopOpacity="0.22" />
                <stop offset="100%" stopColor="#27e8f2" stopOpacity="0" />
              </radialGradient>
            </defs>
            <circle cx={0} cy={0} r={compact ? 46 : 58} fill={`url(#${uid}-core)`} />

            {/* Subtle connection lines for active node's related nodes */}
            {activeNode
              ? activeNode.relatedIds.map((relId) => {
                  const a = posMap.get(activeNode.id);
                  const b = posMap.get(relId);
                  if (!a || !b) return null;
                  return (
                    <line
                      key={`${activeNode.id}-${relId}`}
                      x1={a.x}
                      y1={a.y}
                      x2={b.x}
                      y2={b.y}
                      stroke="#27e8f2"
                      strokeOpacity={0.5}
                      strokeWidth={1.3}
                    />
                  );
                })
              : null}
          </svg>

          {/* Central Mission Indicator */}
          <div
            className={cn(
              'pointer-events-none relative z-10 flex flex-col items-center justify-center rounded-full border border-[#27e8f2]/45 bg-[#062235]/95 px-2 text-center shadow-[0_0_24px_-8px_rgba(39,232,242,0.45)]',
              compact ? 'h-[72px] w-[72px]' : 'h-[92px] w-[92px]'
            )}
          >
            <span className={cn('truncate font-mono font-bold text-[#7ef2f7]', compact ? 'max-w-[60px] text-[7.5px]' : 'text-[9px]')}>
              {centerCode}
            </span>
            <span className={cn('mt-0.5 leading-tight font-bold text-[#eaf7fc]', compact ? 'text-[8.5px]' : 'text-[10px]')}>
              {centerStage}
            </span>
            <span className={cn('mt-0.5 rounded-full bg-[#00c99a]/15 px-1.5 py-0.5 font-mono font-semibold text-[#7ef2d4]', compact ? 'text-[7px]' : 'text-[8px]')}>
              {centerStatus}
            </span>
          </div>

          {/* Orbital Nodes */}
          {nodes.map((node, idx) => {
            const pos = positions[idx];
            if (!pos) return null;
            const style = STATUS_STYLES[node.status];
            const Icon = node.icon;
            const isActive = node.id === activeNodeId;
            const isRelated = relatedSet.has(node.id);
            const dimmed = activeNodeId !== null && !isActive && !isRelated;

            return (
              <button
                key={node.id}
                type="button"
                aria-label={`${node.title}: ${node.statusLabel}`}
                aria-pressed={isActive}
                onClick={(e) => {
                  e.stopPropagation();
                  selectNode(node.id);
                }}
                style={{
                  transform: `translate(${pos.x}px, ${pos.y}px)`,
                  zIndex: isActive ? 30 : isRelated ? 20 : 12,
                }}
                className={cn(
                  'group absolute flex cursor-pointer flex-col items-center transition-opacity duration-300 motion-reduce:transition-none focus-visible:outline-none',
                  !isAutoRotating && 'transition-[transform,opacity] duration-500',
                  dimmed ? 'opacity-40 hover:opacity-90' : 'opacity-100'
                )}
              >
                <span
                  className={cn(
                    'flex items-center justify-center rounded-full border-2 shadow-md transition-transform duration-200 group-focus-visible:ring-2 group-focus-visible:ring-[#27e8f2]',
                    compact ? 'h-7.5 w-7.5' : 'h-9 w-9',
                    style.nodeBg,
                    isActive
                      ? 'scale-115 border-[#27e8f2] shadow-[0_0_16px_-2px_#27e8f2]'
                      : isRelated
                        ? 'scale-105 border-[#7ef2f7]'
                        : `${style.nodeRing} group-hover:scale-110`
                  )}
                >
                  <Icon className={compact ? 'h-3.5 w-3.5' : 'h-4 w-4'} aria-hidden="true" />
                </span>
                <span
                  className={cn(
                    'mt-0.5 whitespace-nowrap rounded px-1 py-0.5 leading-none font-semibold',
                    compact ? 'text-[8.5px]' : 'text-[9.5px]',
                    isActive
                      ? 'bg-[#072638] text-[#eaf7fc]'
                      : isRelated
                        ? 'bg-[#061c2c]/90 text-[#7ef2f7]'
                        : 'text-[#a9c2d0]'
                  )}
                >
                  {node.shortLabel}
                </span>
              </button>
            );
          })}
        </div>
      ) : (
        /* Accessible Compact List Alternative */
        <ul className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
          {nodes.map((node) => {
            const style = STATUS_STYLES[node.status];
            const Icon = node.icon;
            const isActive = node.id === activeNodeId;
            return (
              <li key={node.id}>
                <button
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => selectNode(node.id)}
                  className={cn(
                    'flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition-colors',
                    isActive
                      ? 'border-[#27e8f2] bg-[#0a2f43] text-[#eaf7fc]'
                      : 'border-[#17445b] bg-[#061c2c] text-[#a9c2d0] hover:border-[#27e8f2]/50 hover:text-[#eaf7fc]'
                  )}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <span className={cn('flex h-7 w-7 shrink-0 items-center justify-center rounded-full border', style.nodeBg, style.nodeRing)}>
                      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-[11px] font-bold text-[#eaf7fc]">{node.title}</span>
                      <span className="block truncate text-[9.5px] text-[#91a7b6]">{node.statusLabel}</span>
                    </span>
                  </span>
                  <span className={cn('h-2 w-2 shrink-0 rounded-full', style.dot)} aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {/* Selected Node Compact Information Panel (never clipped, never covers controls) */}
      {activeNode ? (
        <div
          role="region"
          aria-label={`${activeNode.title} details`}
          className="mt-2.5 rounded-xl border border-[#27e8f2]/45 bg-[#061e30] p-3 text-xs shadow-lg"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className={cn('inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[9px] font-bold', STATUS_STYLES[activeNode.status].badge)}>
                  <span className={cn('h-1.5 w-1.5 rounded-full', STATUS_STYLES[activeNode.status].dot)} aria-hidden="true" />
                  {activeNode.statusLabel}
                </span>
                {activeNode.provenanceLabel ? (
                  <span className="rounded-full border border-[#ffb547]/40 bg-[#ffb547]/15 px-1.5 py-0.5 font-mono text-[8.5px] font-semibold text-[#ffd38f]">
                    {activeNode.provenanceLabel}
                  </span>
                ) : null}
              </div>
              <h3 className="mt-1.5 font-display text-xs font-bold text-[#eaf7fc]">
                {activeNode.title}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setActiveNodeId(null)}
              aria-label="Close node details"
              className="shrink-0 cursor-pointer rounded-md border border-[#17445b] bg-[#0a2437] p-1 text-[#a9c2d0] hover:border-[#27e8f2]/60 hover:text-[#eaf7fc]"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="mt-2 grid grid-cols-1 gap-1 text-[11px] sm:grid-cols-2">
            <p className="truncate font-semibold text-[#eaf7fc]">{activeNode.primaryLine}</p>
            <p className="truncate text-[#96b3c4] sm:text-right">{activeNode.secondaryLine}</p>
          </div>
          <p className="mt-1 text-[10.5px] text-[#a9c2d0]">{activeNode.summary}</p>
          <p className="mt-1 font-mono text-[9.5px] text-[#7c99aa]">{activeNode.meta}</p>

          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-[#17445b]/80 pt-2">
            {/* Related Node Navigation */}
            <div className="flex flex-wrap items-center gap-1">
              {activeNode.relatedIds.length > 0 ? (
                <Link2 className="mr-0.5 h-3 w-3 text-[#7c99aa]" aria-hidden="true" />
              ) : null}
              {activeNode.relatedIds.map((relId) => {
                const rel = nodeMap.get(relId);
                if (!rel) return null;
                return (
                  <button
                    key={relId}
                    type="button"
                    onClick={() => selectNode(relId)}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-[#17445b] bg-[#082235] px-2 py-0.5 text-[10px] font-medium text-[#b8dbe9] hover:border-[#27e8f2]/60 hover:text-[#eaf7fc]"
                  >
                    <span>{rel.shortLabel}</span>
                    <ArrowRight className="h-2.5 w-2.5 text-[#27e8f2]" aria-hidden="true" />
                  </button>
                );
              })}
            </div>

            {activeNode.actionLabel && activeNode.onAction ? (
              <button
                type="button"
                onClick={activeNode.onAction}
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#077d73] px-2.5 py-1 text-[10.5px] font-bold text-white hover:brightness-110"
              >
                <span>{activeNode.actionLabel}</span>
                <ArrowRight className="h-3 w-3" aria-hidden="true" />
              </button>
            ) : null}
          </div>
        </div>
      ) : (
        <p className="mt-2 text-center text-[10px] text-[#7c99aa]">
          Select any orbital node to inspect mission data · {isAutoRotating ? 'Rotating gently' : 'Paused'}
        </p>
      )}
    </div>
  );
}

export default RadialOrbitalTimeline;
