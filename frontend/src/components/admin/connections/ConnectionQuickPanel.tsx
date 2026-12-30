import { useEffect, useRef, type CSSProperties } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowUpRight, Lock, X } from 'lucide-react';
import type {
  AdminAlertRow,
  AdminAnalyticsPayload,
  AdminEcosystemSummary,
  AdminOperationalIncidentRow,
  AdminOrgRow,
} from '../../../services/admin.service';
import type { AdminSectionId } from '../AdminSidebar';
import {
  HUB_VIEWBOX,
  MANAGEMENT_SUBSECTIONS,
  computeAlertSeveritySummary,
  computeAmbulanceStatusBreakdown,
  type ConnectionNodeConfig,
} from './connectionsConfig';

export interface ConnectionQuickPanelProps {
  node: ConnectionNodeConfig;
  summary: AdminEcosystemSummary;
  alerts: AdminAlertRow[];
  incidents: AdminOperationalIncidentRow[];
  incidentsAllowed: boolean;
  organizations: AdminOrgRow[];
  analytics: AdminAnalyticsPayload;
  onClose: () => void;
  onNavigate: (section: AdminSectionId, opts?: { trustnetTab?: 'lifecycle' | 'evidence' }) => void;
  /** Render variant: anchored inside desktop/tablet diagram vs floating mobile sheet. */
  variant: 'anchored' | 'mobile';
}

interface ConciseItem {
  label: string;
  tone?: 'default' | 'cyan' | 'emerald' | 'amber' | 'rose';
}

const TONE_DOT: Record<NonNullable<ConciseItem['tone']>, string> = {
  default: 'bg-[#8eb0c3]',
  cyan: 'bg-[#27e8f2]',
  emerald: 'bg-[#34d399]',
  amber: 'bg-[#fbbf24]',
  rose: 'bg-[#fb7185]',
};

const TONE_TEXT: Record<NonNullable<ConciseItem['tone']>, string> = {
  default: 'text-[#d6eaf5]',
  cyan: 'text-[#7eefff]',
  emerald: 'text-[#7ef2d4]',
  amber: 'text-[#fde68a]',
  rose: 'text-[#fecdd3]',
};

function getAnchorStyle(node: ConnectionNodeConfig): CSSProperties {
  const isLeft = node.x < HUB_VIEWBOX.centerX;
  const xPct = (node.x / HUB_VIEWBOX.width) * 100;
  const yPct = (node.y / HUB_VIEWBOX.height) * 100;

  // Position cleanly inward from the node so it never clips outside the hub bounds.
  const horizontal: CSSProperties = isLeft
    ? { left: `calc(${xPct}% + 72px)` }
    : { right: `calc(${100 - xPct}% + 72px)` };

  if (node.y <= 90) {
    return { ...horizontal, top: `max(12px, calc(${yPct}% - 36px))` };
  }
  if (node.y >= 270) {
    return { ...horizontal, bottom: `max(12px, calc(${100 - yPct}% - 36px))` };
  }
  return { ...horizontal, top: `${yPct}%`, transform: 'translateY(-50%)' };
}

export function ConnectionQuickPanel({
  node,
  summary,
  alerts,
  incidents,
  incidentsAllowed,
  organizations,
  analytics,
  onClose,
  onNavigate,
  variant,
}: ConnectionQuickPanelProps) {
  const reducedMotion = useReducedMotion();
  const panelRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const Icon = node.icon;

  useEffect(() => {
    closeBtnRef.current?.focus();
  }, [node.id]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (panelRef.current?.contains(target)) return;
      if (target.closest('[data-connection-popup="true"]')) return;
      if (target.closest('[data-connection-node="true"]')) return;
      onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onMouseDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onMouseDown);
    };
  }, [onClose]);

  const buildItems = (): { items: ConciseItem[]; quickLinks?: Array<{ label: string; section: AdminSectionId; trustnetTab?: 'lifecycle' | 'evidence' }> } => {
    switch (node.id) {
      case 'alerts': {
        const s = computeAlertSeveritySummary(alerts);
        if (s.total === 0) {
          return { items: [{ label: 'No Active Alerts', tone: 'emerald' }] };
        }
        const items: ConciseItem[] = [
          { label: `${s.total} Active Alerts`, tone: 'amber' },
        ];
        if (s.critical > 0) {
          items.push({ label: `${s.critical} Critical Priority`, tone: 'rose' });
        } else if (s.high > 0) {
          items.push({ label: `${s.high} High Priority`, tone: 'amber' });
        } else {
          items.push({ label: `${s.other} Standard Alerts`, tone: 'default' });
        }
        return { items };
      }

      case 'management': {
        return {
          items: [
            { label: `${summary.counts.activeUsers} Active Users`, tone: 'emerald' },
            { label: `${MANAGEMENT_SUBSECTIONS.length} Management Categories`, tone: 'cyan' },
          ],
          quickLinks: [
            { label: 'Users', section: 'users' },
            { label: 'Hospitals', section: 'hospitals' },
            { label: 'Dispatchers', section: 'dispatchers' },
            { label: 'Clinicians', section: 'clinicians' },
            { label: 'Access', section: 'access' },
          ],
        };
      }

      case 'ambulances': {
        const breakdown = computeAmbulanceStatusBreakdown(summary.network.ambulances);
        const top = breakdown.slice(0, 2);
        const items: ConciseItem[] =
          top.length > 0
            ? top.map((b, idx) => ({
                label: `${b.count} ${b.status.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())}`,
                tone: idx === 0 ? 'cyan' : 'default',
              }))
            : [{ label: `${summary.counts.ambulances} Registered Units`, tone: 'cyan' }];
        if (items.length < 2) {
          items.push({ label: `${summary.network.zones.length} Service Zones`, tone: 'default' });
        }
        return { items };
      }

      case 'trustnet': {
        const tn = summary.counts.trustnet;
        const attentionCount = organizations.filter(
          (o) => o.latest_verification_status !== 'VERIFIED'
        ).length;
        return {
          items: [
            { label: `${tn.verified} Verified Orgs`, tone: 'emerald' },
            {
              label:
                attentionCount > 0
                  ? `${attentionCount} Need Attention`
                  : `${tn.pendingOrUnknown} Pending Reviews`,
              tone: attentionCount > 0 ? 'amber' : 'cyan',
            },
          ],
          quickLinks: [
            { label: 'Lifecycle', section: 'trustnet', trustnetTab: 'lifecycle' },
            { label: 'Evidence', section: 'trustnet', trustnetTab: 'evidence' },
          ],
        };
      }

      case 'security': {
        if (!incidentsAllowed) {
          return {
            items: [{ label: 'Restricted Access', tone: 'amber' }],
          };
        }
        const openCount = incidents.filter((i) => i.incident_status !== 'RESOLVED').length;
        const highCount = incidents.filter(
          (i) => i.severity === 'CRITICAL' || i.severity === 'HIGH'
        ).length;
        return {
          items: [
            { label: `${highCount} High Priority`, tone: highCount > 0 ? 'rose' : 'default' },
            { label: `${openCount} Open Incidents`, tone: openCount > 0 ? 'amber' : 'emerald' },
          ],
        };
      }

      case 'analytics': {
        return {
          items: [
            { label: `${analytics.missions.sampleSize} Missions Logged`, tone: 'cyan' },
            { label: `${analytics.referrals.sampleSize} Referrals Tracked`, tone: 'emerald' },
          ],
          quickLinks: [
            { label: 'Platform', section: 'analytics' },
            { label: 'Reports & Insights', section: 'reports' },
          ],
        };
      }
    }
  };

  const { items, quickLinks } = buildItems();
  const isMobile = variant === 'mobile';

  return (
    <motion.div
      ref={panelRef}
      data-connection-popup="true"
      role="dialog"
      aria-modal="false"
      aria-label={`${node.label} quick popup`}
      style={isMobile ? undefined : getAnchorStyle(node)}
      initial={reducedMotion ? { opacity: 1 } : { opacity: 0, scale: 0.94, y: isMobile ? 16 : 4 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.95, y: isMobile ? 12 : 4 }}
      transition={{ duration: reducedMotion ? 0 : 0.16, ease: [0.22, 1, 0.36, 1] }}
      className={
        isMobile
          ? 'fixed inset-x-3 bottom-3 z-50 mx-auto max-w-sm rounded-2xl border border-[#27e8f2]/40 bg-[#061c2e]/95 p-3.5 shadow-[0_18px_40px_-10px_rgba(0,0,0,0.85)] backdrop-blur-xl'
          : 'absolute z-30 w-[246px] rounded-2xl border border-[#27e8f2]/40 bg-[#061c2e]/92 p-3 shadow-[0_14px_38px_-10px_rgba(0,0,0,0.78),0_0_24px_-14px_rgba(39,232,242,0.45)] backdrop-blur-xl'
      }
    >
      {/* Compact Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-[#27e8f2]/35 bg-[#092942] text-[#27e8f2]">
            {node.id === 'security' && !incidentsAllowed ? (
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </span>
          <h3 className="truncate font-display text-xs font-bold text-[#eaf7fc]">
            {node.label}
          </h3>
        </div>
        <button
          ref={closeBtnRef}
          type="button"
          onClick={onClose}
          aria-label={`Close ${node.label} popup`}
          className="cursor-pointer rounded-md p-1 text-[#8eb0c3] transition-colors hover:bg-[#0d2f49] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#27e8f2]"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      {/* Ultra-concise real status/count items (3–5 words max each) */}
      <ul className="mt-2.5 space-y-1.5">
        {items.map((item) => {
          const tone = item.tone ?? 'default';
          return (
            <li
              key={item.label}
              className="flex items-center gap-2 rounded-lg border border-[#17445b]/70 bg-[#082236]/80 px-2.5 py-1.5 text-[11px] font-semibold"
            >
              <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${TONE_DOT[tone]}`} aria-hidden="true" />
              <span className={`truncate ${TONE_TEXT[tone]}`}>{item.label}</span>
            </li>
          );
        })}
      </ul>

      {/* Optional compact jump chips for multi-view modules */}
      {quickLinks && quickLinks.length > 0 ? (
        <div className="mt-2 flex flex-wrap gap-1">
          {quickLinks.map((lnk) => (
            <button
              key={`${lnk.section}-${lnk.label}`}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onNavigate(
                  lnk.section,
                  lnk.trustnetTab ? { trustnetTab: lnk.trustnetTab } : undefined
                );
              }}
              className="cursor-pointer rounded-md border border-[#1d4c66]/85 bg-[#092438] px-2 py-0.5 text-[10px] font-semibold text-[#c6e2f0] transition-colors hover:border-[#27e8f2]/60 hover:text-[#7eefff]"
            >
              {lnk.label}
            </button>
          ))}
        </div>
      ) : null}

      {/* Single Compact Action */}
      <div className="mt-2.5 flex justify-end border-t border-[#17445b]/65 pt-2">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onNavigate(node.defaultSection);
          }}
          className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[#27e8f2]/45 bg-[#0b7285] px-2.5 py-1 text-[10.5px] font-bold text-white transition-colors hover:bg-[#0d899f] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#27e8f2]"
        >
          <span>View Details</span>
          <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
        </button>
      </div>
    </motion.div>
  );
}
