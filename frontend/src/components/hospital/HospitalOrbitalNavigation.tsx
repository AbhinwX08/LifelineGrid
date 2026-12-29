import { useMemo } from 'react';
import {
  Activity,
  BarChart3,
  BedDouble,
  Box,
  Layers,
} from 'lucide-react';
import {
  RadialOrbitalTimeline,
  type OrbitalTimelineNode,
} from '../ui/radial-orbital-timeline';
import type {
  HospitalActivityRow,
  HospitalCapabilityRow,
  HospitalDepartmentCapacity,
  HospitalServiceRow,
} from '../../services/hospital-ops.service';
import { isCapacitySnapshotStale } from './hospitalFormatters';

interface HospitalOrbitalNavigationProps {
  hospitalName: string;
  departments: HospitalDepartmentCapacity[];
  capabilities: HospitalCapabilityRow[];
  services: HospitalServiceRow[];
  recentActivity: HospitalActivityRow[];
  onOpenRecentActivity: () => void;
  onOpenResourceAvailability: () => void;
  onOpenManagement: () => void;
  onOpenResources: () => void;
  onOpenReports: () => void;
}

/**
 * Exactly FIVE interactive orbital navigation destinations replacing the old permanent
 * Resource Availability / Recent Activity / TRUSTNET dashboard cards.
 * Reuses the existing RadialOrbitalTimeline component for zero duplication.
 */
export function HospitalOrbitalNavigation({
  hospitalName,
  departments,
  capabilities,
  services,
  recentActivity,
  onOpenRecentActivity,
  onOpenResourceAvailability,
  onOpenManagement,
  onOpenResources,
  onOpenReports,
}: HospitalOrbitalNavigationProps) {
  const nodes = useMemo<OrbitalTimelineNode[]>(() => {
    const staleDepts = departments.filter((d) => isCapacitySnapshotStale(d.expires_at)).length;
    const verifiedCaps = capabilities.filter((c) => c.verification_state === 'VERIFIED_CURRENT').length;
    const availServices = services.filter((s) => s.service_status?.toUpperCase() === 'AVAILABLE').length;
    const totalBeds = departments.reduce((s, d) => s + (d.total_beds ?? 0), 0);
    const availBeds = departments.reduce((s, d) => s + (d.available_beds ?? 0), 0);

    return [
      {
        id: 'recent-activity',
        title: 'Recent Activity',
        shortLabel: 'Activity',
        category: 'Operations Log',
        status: recentActivity.length > 0 ? 'active' : 'pending',
        statusLabel: recentActivity.length > 0 ? `${recentActivity.length} events` : 'Empty',
        meta: 'Source: mission_events (separate from Notification Centre)',
        primaryLine: `${recentActivity.length} recorded event${recentActivity.length === 1 ? '' : 's'}`,
        secondaryLine: 'Filter by Referrals, Decisions & Mission',
        summary: 'Inspect deduplicated chronological hospital operations events with authoritative IST timestamps and expandable details.',
        icon: Activity,
        relatedIds: ['resource-availability', 'reports-analytics'],
        actionLabel: 'Open Recent Activity',
        onAction: onOpenRecentActivity,
      },
      {
        id: 'resource-availability',
        title: 'Resource Availability',
        shortLabel: 'Availability',
        category: 'Operational Readiness',
        status: staleDepts > 0 ? 'awaiting-data' : 'completed',
        statusLabel: staleDepts > 0 ? `${staleDepts} stale` : 'Current',
        meta: 'Availability, verification, and freshness shown independently',
        primaryLine: `${verifiedCaps}/${capabilities.length} verified capabilities`,
        secondaryLine: `${availServices}/${services.length} services available`,
        summary: 'Review operational readiness across capabilities, hospital-wide services, and department bed snapshots without conflating verification with live beds.',
        provenanceLabel: staleDepts > 0 ? 'STALE SNAPSHOTS' : null,
        icon: BedDouble,
        relatedIds: ['recent-activity', 'management', 'resources'],
        actionLabel: 'Open Resource Availability',
        onAction: onOpenResourceAvailability,
      },
      {
        id: 'management',
        title: 'Management',
        shortLabel: 'Management',
        category: 'Unified Operations',
        status: departments.length > 0 ? 'active' : 'pending',
        statusLabel: '3 modules',
        meta: 'Bed Management · ICU Management · Operating Rooms',
        primaryLine: `${availBeds} / ${totalBeds} beds (snapshot)`,
        secondaryLine: `${departments.length} departments configured`,
        summary: 'Unified console consolidating Bed Management, ICU Management, and Operating Rooms under tabbed navigation.',
        icon: Layers,
        relatedIds: ['resource-availability', 'resources'],
        actionLabel: 'Open Management',
        onAction: onOpenManagement,
      },
      {
        id: 'resources',
        title: 'Resources',
        shortLabel: 'Resources',
        category: 'Inventory & Capabilities',
        status: capabilities.length > 0 ? 'completed' : 'pending',
        statusLabel: `${capabilities.length} listed`,
        meta: 'Hospital-wide capability inventory & TRUSTNET passports',
        primaryLine: `${capabilities.length} capabilities · ${services.length} services`,
        secondaryLine: 'Distinct from live readiness view',
        summary: 'Browse registered hospital capabilities, resource records, and entity-scoped TRUSTNET evidence passports.',
        icon: Box,
        relatedIds: ['resource-availability', 'management', 'reports-analytics'],
        actionLabel: 'Open Resources',
        onAction: onOpenResources,
      },
      {
        id: 'reports-analytics',
        title: 'Reports & Analytics',
        shortLabel: 'Reports',
        category: 'Operational Insights',
        status: 'active',
        statusLabel: 'Persisted data',
        meta: 'Referral lifecycle counts & handover metrics',
        primaryLine: 'Referrals & handover breakdown',
        secondaryLine: 'Grounded in persisted DB records',
        summary: 'View persisted referral summary counts, handover acknowledgement metrics, and hospital verification history.',
        icon: BarChart3,
        relatedIds: ['recent-activity', 'resources'],
        actionLabel: 'Open Reports & Analytics',
        onAction: onOpenReports,
      },
    ];
  }, [
    departments,
    capabilities,
    services,
    recentActivity.length,
    onOpenRecentActivity,
    onOpenResourceAvailability,
    onOpenManagement,
    onOpenResources,
    onOpenReports,
  ]);

  const shortFacility = hospitalName.replace(/\s*\[DEMO\]/i, '').split(/\s+/)[0] || 'HUB';

  return (
    <div className="lg-hosp-panel flex min-w-0 flex-col p-4">
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-sm font-bold text-[#eaf7fc]">
            Operations Navigation Hub
          </h2>
          <p className="text-[10.5px] text-[#96b3c4]">
            5 destinations · Select any circle to inspect or navigate
          </p>
        </div>
        <span className="rounded-full border border-[#27e8f2]/35 bg-[#27e8f2]/10 px-2 py-0.5 font-mono text-[9px] font-bold text-[#8df4f9]">
          5 DESTINATIONS
        </span>
      </div>

      <RadialOrbitalTimeline
        nodes={nodes}
        centerCode={shortFacility.toUpperCase()}
        centerStage="Hospital Ops"
        centerStatus="5 NODES"
        emptyMessage="No hospital destinations available."
      />
    </div>
  );
}
