import { useCallback, useEffect, useId, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { LifelineLogo } from '../../brand/LifelineLogo';
import type {
  AdminAlertRow,
  AdminAnalyticsPayload,
  AdminEcosystemSummary,
  AdminOperationalIncidentRow,
  AdminOrgRow,
} from '../../../services/admin.service';
import type { AdminSectionId } from '../AdminSidebar';
import { ConnectionQuickPanel } from './ConnectionQuickPanel';
import {
  CONNECTION_NODES,
  HUB_VIEWBOX,
  computeAlertSeveritySummary,
  type ConnectionId,
} from './connectionsConfig';

export interface AdminConnectionsHubProps {
  summary: AdminEcosystemSummary;
  alerts: AdminAlertRow[];
  incidents: AdminOperationalIncidentRow[];
  incidentsAllowed: boolean;
  organizations: AdminOrgRow[];
  analytics: AdminAnalyticsPayload;
  onNavigate: (section: AdminSectionId, opts?: { trustnetTab?: 'lifecycle' | 'evidence' }) => void;
}

function useIsDesktop(): boolean {
  const [isDesktop, setIsDesktop] = useState<boolean>(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(min-width: 768px)').matches
      : true
  );
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(min-width: 768px)');
    const onChange = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    setIsDesktop(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return isDesktop;
}

export function AdminConnectionsHub({
  summary,
  alerts,
  incidents,
  incidentsAllowed,
  organizations,
  analytics,
  onNavigate,
}: AdminConnectionsHubProps) {
  const uid = useId();
  const reducedMotion = useReducedMotion();
  const isDesktop = useIsDesktop();
  const [selectedId, setSelectedId] = useState<ConnectionId | null>(null);

  const selectedNode = selectedId
    ? CONNECTION_NODES.find((n) => n.id === selectedId) ?? null
    : null;

  const alertStats = computeAlertSeveritySummary(alerts);

  const handleToggleNode = useCallback((id: ConnectionId) => {
    setSelectedId((prev) => (prev === id ? null : id));
  }, []);

  const handleClose = useCallback(() => {
    setSelectedId(null);
  }, []);

  return (
    <section
      aria-label="Healthcare Network Connections Hub"
      className="lg-admin-panel overflow-hidden p-0"
    >
      {/* Card Visual Area — adapted from @shadcnspace Integration Card */}
      <div className="relative overflow-hidden bg-[#051421]">
        {/* Dotted Grid Background */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-30"
          style={{
            backgroundImage:
              'radial-gradient(circle, rgba(126, 239, 255, 0.35) 1px, transparent 1px)',
            backgroundSize: '28px 28px',
          }}
        />
        {/* Soft Vertical Gradient Mask */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(6,24,38,0.72)_0%,transparent_22%,transparent_78%,rgba(6,24,38,0.88)_100%)]"
        />

        {/* Desktop & Tablet Spatial Network Composition */}
        <div className="relative hidden md:block">
          <div className="relative mx-auto aspect-[760/360] w-full max-w-[980px]">
            {/* SVG Animated Connection Paths */}
            <svg
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 h-full w-full"
              viewBox={`0 0 ${HUB_VIEWBOX.width} ${HUB_VIEWBOX.height}`}
              fill="none"
            >
              <defs>
                {CONNECTION_NODES.map((node) => {
                  const gradId = `${uid}-grad-${node.id}`;
                  return (
                    <linearGradient
                      key={gradId}
                      id={gradId}
                      gradientUnits="userSpaceOnUse"
                      x1="0"
                      y1="0"
                      x2={HUB_VIEWBOX.width}
                      y2={HUB_VIEWBOX.height}
                    >
                      <stop offset="0%" stopColor="rgba(39, 232, 242, 0)" />
                      <stop offset="50%" stopColor="rgba(39, 232, 242, 0.85)" />
                      <stop offset="100%" stopColor="rgba(39, 232, 242, 0)" />
                    </linearGradient>
                  );
                })}
              </defs>

              {CONNECTION_NODES.map((node) => {
                const isSelected = selectedId === node.id;
                const gradId = `${uid}-grad-${node.id}`;
                return (
                  <g key={node.id}>
                    <path
                      d={node.path}
                      stroke={isSelected ? 'rgba(39, 232, 242, 0.65)' : 'rgba(148, 195, 219, 0.22)'}
                      strokeWidth={isSelected ? 1.75 : 1.15}
                      fill="none"
                    />
                    {!reducedMotion ? (
                      <motion.path
                        d={node.path}
                        stroke={`url(#${gradId})`}
                        strokeWidth={isSelected ? 2.5 : 2}
                        strokeLinecap="round"
                        fill="none"
                        strokeDasharray="48 220"
                        initial={{ strokeDashoffset: 268 }}
                        animate={{ strokeDashoffset: -268 }}
                        transition={{
                          duration: 4.4,
                          repeat: Infinity,
                          ease: 'linear',
                          delay: node.delay,
                        }}
                      />
                    ) : null}
                  </g>
                );
              })}
            </svg>

            {/* Central Platform Hub */}
            <div
              className="pointer-events-none absolute top-1/2 left-1/2 z-20 -translate-x-1/2 -translate-y-1/2"
              aria-hidden="true"
            >
              <div className="relative flex h-20 w-20 items-center justify-center rounded-2xl border border-[#27e8f2]/45 bg-[#082236] shadow-[0_12px_36px_-10px_rgba(0,0,0,0.75)]">
                <div className="flex h-14 w-14 items-center justify-center rounded-xl border border-[#27e8f2]/25 bg-[#061826]">
                  <LifelineLogo size={38} />
                </div>
                {!reducedMotion ? (
                  <motion.div
                    className="absolute inset-0 rounded-2xl border border-[#27e8f2]/25"
                    animate={{ scale: [1, 1.14, 1], opacity: [0.32, 0, 0.32] }}
                    transition={{ duration: 3.8, repeat: Infinity, ease: 'easeInOut' }}
                  />
                ) : null}
              </div>
              <p className="mt-2 text-center font-display text-[10px] font-bold tracking-[0.18em] text-[#7eefff]">
                LIFELINE GRID
              </p>
            </div>

            {/* Six Surrounding Interactive Connection Nodes */}
            {CONNECTION_NODES.map((node) => {
              const Icon = node.icon;
              const isSelected = selectedId === node.id;
              const isAlertNode = node.id === 'alerts' && alertStats.total > 0;
              return (
                <button
                  key={node.id}
                  type="button"
                  data-connection-node="true"
                  aria-expanded={isSelected}
                  onClick={() => handleToggleNode(node.id)}
                  style={{
                    left: `${(node.x / HUB_VIEWBOX.width) * 100}%`,
                    top: `${(node.y / HUB_VIEWBOX.height) * 100}%`,
                  }}
                  className={`group absolute z-10 flex w-[148px] -translate-x-1/2 -translate-y-1/2 cursor-pointer flex-col items-center gap-1.5 rounded-2xl border px-3 py-2.5 transition-[border-color,background-color,box-shadow] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#27e8f2] ${
                    isSelected
                      ? 'border-[#27e8f2] bg-[#0b314b] shadow-[0_0_24px_-6px_rgba(39,232,242,0.5)]'
                      : 'border-[#1d4c66]/90 bg-[#082033]/95 shadow-lg shadow-black/40 hover:border-[#27e8f2]/70 hover:bg-[#0b2b42]'
                  }`}
                >
                  <span
                    className={`relative flex h-10 w-10 items-center justify-center rounded-xl border transition-colors ${
                      isSelected
                        ? 'border-[#27e8f2]/60 bg-[#0e3f5e] text-[#27e8f2]'
                        : 'border-[#27e8f2]/20 bg-[#061826] text-[#d6eaf5] group-hover:border-[#27e8f2]/50 group-hover:text-[#27e8f2]'
                    }`}
                  >
                    <Icon className="h-5 w-5" aria-hidden="true" />
                    {isAlertNode ? (
                      <span className="absolute -top-1.5 -right-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full border border-[#061826] bg-[#e11d48] px-1 font-mono text-[9px] font-bold text-white">
                        {alertStats.total > 99 ? '99+' : alertStats.total}
                        <span className="sr-only"> active alerts</span>
                      </span>
                    ) : null}
                  </span>
                  <span className="max-w-full truncate text-[11px] font-semibold text-[#eaf7fc]">
                    {node.shortLabel}
                  </span>
                  <span className="sr-only"> — {node.ariaLabel}</span>
                </button>
              );
            })}

            {/* Anchored Floating Popup (desktop & tablet only — single mounted instance) */}
            <AnimatePresence mode="wait">
              {isDesktop && selectedNode ? (
                <ConnectionQuickPanel
                  key={`desktop-${selectedNode.id}`}
                  variant="anchored"
                  node={selectedNode}
                  summary={summary}
                  alerts={alerts}
                  incidents={incidents}
                  incidentsAllowed={incidentsAllowed}
                  organizations={organizations}
                  analytics={analytics}
                  onClose={handleClose}
                  onNavigate={(section, opts) => {
                    setSelectedId(null);
                    onNavigate(section, opts);
                  }}
                />
              ) : null}
            </AnimatePresence>
          </div>
        </div>

        {/* Mobile Responsive Network Layout (central hub + all 6 nodes simultaneously visible) */}
        <div className="relative flex flex-col items-center gap-4 px-4 py-6 md:hidden">
          <div className="flex flex-col items-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-[#27e8f2]/45 bg-[#082236] shadow-lg">
              <LifelineLogo size={34} />
            </div>
            <p className="mt-1.5 font-display text-[10px] font-bold tracking-[0.18em] text-[#7eefff]">
              LIFELINE GRID
            </p>
          </div>
          <div className="h-4 w-px bg-[#27e8f2]/40" aria-hidden="true" />
          <div className="grid w-full grid-cols-2 gap-2.5">
            {CONNECTION_NODES.map((node) => {
              const Icon = node.icon;
              const isSelected = selectedId === node.id;
              const isAlertNode = node.id === 'alerts' && alertStats.total > 0;
              return (
                <button
                  key={node.id}
                  type="button"
                  data-connection-node="true"
                  aria-label={`${node.shortLabel}${isAlertNode ? `, ${alertStats.total} active alerts` : ''} — ${node.ariaLabel}`}
                  aria-expanded={isSelected}
                  onClick={() => handleToggleNode(node.id)}
                  className={`flex cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#27e8f2] ${
                    isSelected
                      ? 'border-[#27e8f2] bg-[#0b314b] text-white'
                      : 'border-[#1d4c66]/90 bg-[#082033]/95 text-[#eaf7fc] hover:border-[#27e8f2]/65'
                  }`}
                >
                  <span className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#27e8f2]/25 bg-[#061826] text-[#27e8f2]">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                    {isAlertNode ? (
                      <span className="absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full bg-[#e11d48] ring-2 ring-[#061826]" />
                    ) : null}
                  </span>
                  <span className="min-w-0 truncate text-[11px] font-semibold">
                    {node.shortLabel}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Mobile Floating Popup Overlay (mobile only — single mounted instance) */}
      {!isDesktop ? (
        <AnimatePresence mode="wait">
          {selectedNode ? (
            <ConnectionQuickPanel
              key={`mobile-${selectedNode.id}`}
              variant="mobile"
              node={selectedNode}
              summary={summary}
              alerts={alerts}
              incidents={incidents}
              incidentsAllowed={incidentsAllowed}
              organizations={organizations}
              analytics={analytics}
              onClose={handleClose}
              onNavigate={(section, opts) => {
                setSelectedId(null);
                onNavigate(section, opts);
              }}
            />
          ) : null}
        </AnimatePresence>
      ) : null}

      {/* Compact Card Footer (mirrors reference structure) */}
      <div className="flex flex-col gap-1 border-t border-[#17445b]/80 bg-[#071c2d]/95 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div>
          <h2 className="font-display text-lg font-bold tracking-tight text-[#eaf7fc]">
            Connections
          </h2>
          <p className="text-xs text-[#96b3c4]">
            Your healthcare network, connected in one place.
          </p>
        </div>
        <p className="font-mono text-[10px] text-[#8eb0c3]">
          Select any node for quick access · 6 destinations connected
        </p>
      </div>
    </section>
  );
}
