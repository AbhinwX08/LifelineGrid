import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  ChevronDown,
  Clock,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import type {
  AdminAlertRow,
  AdminEcosystemSummary,
  AdminOperationalIncidentRow,
  AdminServiceHealthRow,
} from '../../../services/admin.service';
import { formatIstTime } from '../../../utils/datetime';
import { PlatformHealthPopover } from './PlatformHealthPopover';
import { SecurityTrustPopover } from './SecurityTrustPopover';
import {
  isIncidentActiveCritical,
  isIncidentResolved,
  normalizeServiceStatus,
  normalizeSeverity,
  type PlatformOverallStatus,
} from './statusTypes';

type OpenPanel = 'health' | 'security' | null;

interface SystemStatusCentreProps {
  platformStatus: PlatformOverallStatus;
  services: ReadonlyArray<AdminServiceHealthRow>;
  servicesCapturedAt: string | null;
  trustnet: AdminEcosystemSummary['counts']['trustnet'];
  alerts: ReadonlyArray<AdminAlertRow>;
  incidents: ReadonlyArray<AdminOperationalIncidentRow>;
  incidentsAllowed: boolean;
  onRefreshCore: () => Promise<void> | void;
  onOpenSystemHealth: () => void;
  onOpenTrustnet: () => void;
  onOpenSecurityEvents: () => void;
}

export function SystemStatusCentre({
  platformStatus,
  services,
  servicesCapturedAt,
  trustnet,
  alerts,
  incidents,
  incidentsAllowed,
  onRefreshCore,
  onOpenSystemHealth,
  onOpenTrustnet,
  onOpenSecurityEvents,
}: SystemStatusCentreProps) {
  const [openPanel, setOpenPanel] = useState<OpenPanel>(null);
  const rootRef = useRef<HTMLElement | null>(null);
  const healthTriggerRef = useRef<HTMLButtonElement | null>(null);
  const securityTriggerRef = useRef<HTMLButtonElement | null>(null);
  const lastTriggerRef = useRef<'health' | 'security' | null>(null);

  useEffect(() => {
    if (!openPanel) return;
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpenPanel(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        const prev = lastTriggerRef.current;
        setOpenPanel(null);
        window.setTimeout(() => {
          if (prev === 'health') healthTriggerRef.current?.focus();
          else if (prev === 'security') securityTriggerRef.current?.focus();
        }, 0);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [openPanel]);

  const healthyCount = services.filter((s) => normalizeServiceStatus(s.status) === 'HEALTHY').length;
  const issueServiceCount = services.filter((s) => {
    const n = normalizeServiceStatus(s.status);
    return n === 'UNAVAILABLE' || n === 'DEGRADED';
  }).length;
  const hasUnavailable = services.some((s) => normalizeServiceStatus(s.status) === 'UNAVAILABLE');

  const activeIncidents = incidents.filter((i) => !isIncidentResolved(i.incident_status));
  const criticalIncidentCount = activeIncidents.filter(isIncidentActiveCritical).length;
  const criticalAlertCount = alerts.filter((a) => normalizeSeverity(a.severity) === 'CRITICAL').length;
  const totalCritical = criticalIncidentCount + criticalAlertCount;
  const totalActiveSecurity = activeIncidents.length + alerts.length;

  const togglePanel = (panel: 'health' | 'security') => {
    lastTriggerRef.current = panel;
    setOpenPanel((curr) => (curr === panel ? null : panel));
  };

  const healthToneClasses =
    platformStatus === 'Operational'
      ? 'border-[#00c99a]/40 bg-[#062624]/80 text-[#7ef2d4]'
      : platformStatus === 'Degraded'
        ? 'border-[#ffb547]/45 bg-[#2a2114]/75 text-[#ffd38f]'
        : 'border-[#ff4d61]/55 bg-[#2a161c]/80 text-[#ff9aa6]';

  const securityToneClasses =
    totalCritical > 0
      ? 'border-[#ff4d61]/60 bg-[#2a161c]/80 text-[#fecdd3]'
      : totalActiveSecurity > 0
        ? 'border-[#ffb547]/40 bg-[#1a2230]/85 text-[#fde68a]'
        : 'border-[#00c99a]/35 bg-[#062624]/80 text-[#7ef2d4]';

  return (
    <section
      ref={rootRef}
      aria-label="System Status Centre"
      className="lg-admin-panel relative flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-2.5"
    >
      <div className="flex flex-wrap items-center gap-2.5">
        <span className="hidden font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#8eb0c3] md:inline">
          System Status Centre
        </span>

        {/* Trigger 1: Platform Health */}
        <div className="relative">
          <button
            ref={healthTriggerRef}
            type="button"
            aria-expanded={openPanel === 'health'}
            aria-controls="lg-platform-health-popover"
            onClick={() => togglePanel('health')}
            className={`inline-flex cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-1.5 text-left transition-[border-color,background-color,box-shadow] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#27e8f2] ${
              hasUnavailable ? 'lg-admin-critical-pulse' : ''
            } ${
              openPanel === 'health'
                ? 'border-[#27e8f2] bg-[#0b3146] shadow-[0_0_18px_-6px_rgba(39,232,242,0.55)]'
                : 'border-[#17445b] bg-[#061c2c]/90 hover:border-[#27e8f2]/55'
            }`}
          >
            <span
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border ${healthToneClasses}`}
            >
              <Activity className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <span className="leading-tight">
              <span className="block text-[11px] font-bold text-[#eaf7fc]">Platform Health</span>
              <span className="flex items-center gap-1.5 font-mono text-[10px] text-[#9ebcd0]">
                <span>{platformStatus}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {healthyCount}/{services.length}
                </span>
                {issueServiceCount > 0 ? (
                  <span className="rounded bg-[#ff4d61]/25 px-1 text-[9px] font-bold text-[#ff9aa6]">
                    {issueServiceCount} issue
                  </span>
                ) : null}
              </span>
            </span>
            <ChevronDown
              className={`h-3.5 w-3.5 text-[#8eb0c3] transition-transform ${
                openPanel === 'health' ? 'rotate-180 text-[#27e8f2]' : ''
              }`}
              aria-hidden="true"
            />
          </button>

          {openPanel === 'health' ? (
            <PlatformHealthPopover
              id="lg-platform-health-popover"
              platformStatus={platformStatus}
              services={services}
              capturedAt={servicesCapturedAt}
              onRefresh={() => void onRefreshCore()}
              onOpenSystemHealth={onOpenSystemHealth}
              onClose={() => {
                setOpenPanel(null);
                healthTriggerRef.current?.focus();
              }}
            />
          ) : null}
        </div>

        {/* Trigger 2: Security & Trust */}
        <div className="relative">
          <button
            ref={securityTriggerRef}
            type="button"
            aria-expanded={openPanel === 'security'}
            aria-controls="lg-security-trust-popover"
            onClick={() => togglePanel('security')}
            className={`inline-flex cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-1.5 text-left transition-[border-color,background-color,box-shadow] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#27e8f2] ${
              totalCritical > 0 ? 'lg-admin-critical-pulse' : ''
            } ${
              openPanel === 'security'
                ? 'border-[#27e8f2] bg-[#0b3146] shadow-[0_0_18px_-6px_rgba(39,232,242,0.55)]'
                : 'border-[#17445b] bg-[#061c2c]/90 hover:border-[#27e8f2]/55'
            }`}
          >
            <span
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border ${securityToneClasses}`}
            >
              {totalCritical > 0 ? (
                <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </span>
            <span className="leading-tight">
              <span className="block text-[11px] font-bold text-[#eaf7fc]">
                Security &amp; Trust
              </span>
              <span className="flex items-center gap-1.5 font-mono text-[10px] text-[#9ebcd0]">
                <span className="text-[#7ef2d4] tabular-nums">{trustnet.verified} verified</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{totalActiveSecurity} active</span>
                {totalCritical > 0 ? (
                  <span className="rounded bg-[#ff4d61]/30 px-1 text-[9px] font-bold text-[#fecdd3]">
                    {totalCritical} critical
                  </span>
                ) : null}
              </span>
            </span>
            <ChevronDown
              className={`h-3.5 w-3.5 text-[#8eb0c3] transition-transform ${
                openPanel === 'security' ? 'rotate-180 text-[#27e8f2]' : ''
              }`}
              aria-hidden="true"
            />
          </button>

          {openPanel === 'security' ? (
            <SecurityTrustPopover
              id="lg-security-trust-popover"
              trustnet={trustnet}
              alerts={alerts}
              incidents={incidents}
              incidentsAllowed={incidentsAllowed}
              onRefreshCore={onRefreshCore}
              onOpenTrustnet={onOpenTrustnet}
              onOpenSecurityEvents={onOpenSecurityEvents}
              onClose={() => {
                setOpenPanel(null);
                securityTriggerRef.current?.focus();
              }}
            />
          ) : null}
        </div>
      </div>

      {/* Right inline freshness / status note */}
      <div className="flex items-center gap-2 font-mono text-[10px] text-[#8eb0c3]">
        <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
        <span>
          {servicesCapturedAt
            ? `Status checked ${formatIstTime(servicesCapturedAt)}`
            : 'Click controls for details'}
        </span>
      </div>
    </section>
  );
}
