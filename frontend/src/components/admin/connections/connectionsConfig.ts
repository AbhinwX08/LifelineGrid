import {
  Ambulance,
  BarChart3,
  BellRing,
  FolderCog,
  ShieldAlert,
  ShieldCheck,
  type LucideIcon,
} from 'lucide-react';
import type { AdminSectionId } from '../AdminSidebar';

export type ConnectionId =
  | 'alerts'
  | 'management'
  | 'ambulances'
  | 'trustnet'
  | 'security'
  | 'analytics';

export interface ConnectionNodeConfig {
  id: ConnectionId;
  label: string;
  shortLabel: string;
  ariaLabel: string;
  icon: LucideIcon;
  defaultSection: AdminSectionId;
  /** Center coordinates inside the 760 × 360 SVG viewBox. */
  x: number;
  y: number;
  /** Orthogonal rounded connector path from the central hub to (x, y). */
  path: string;
  /** Deterministic animation delay in seconds (no random values during render). */
  delay: number;
}

export const HUB_VIEWBOX = {
  width: 760,
  height: 360,
  centerX: 380,
  centerY: 180,
} as const;

export const CONNECTION_NODES: ReadonlyArray<ConnectionNodeConfig> = [
  {
    id: 'alerts',
    label: 'Active Alerts',
    shortLabel: 'Active Alerts',
    ariaLabel: 'Open Active Alerts quick-access panel',
    icon: BellRing,
    defaultSection: 'security-events',
    x: 112,
    y: 74,
    path: 'M 332 162 V 88 Q 332 74 318 74 H 112',
    delay: 0,
  },
  {
    id: 'management',
    label: 'Management',
    shortLabel: 'Management',
    ariaLabel: 'Open Management overview panel',
    icon: FolderCog,
    defaultSection: 'users',
    x: 648,
    y: 74,
    path: 'M 428 162 V 88 Q 428 74 442 74 H 648',
    delay: 0.65,
  },
  {
    id: 'ambulances',
    label: 'Ambulance Network',
    shortLabel: 'Ambulance Network',
    ariaLabel: 'Open Ambulance Network quick-access panel',
    icon: Ambulance,
    defaultSection: 'ambulances',
    x: 92,
    y: 180,
    path: 'M 326 180 H 92',
    delay: 1.3,
  },
  {
    id: 'trustnet',
    label: 'TrustNet Verification',
    shortLabel: 'TrustNet',
    ariaLabel: 'Open TrustNet Verification quick-access panel',
    icon: ShieldCheck,
    defaultSection: 'trustnet',
    x: 668,
    y: 180,
    path: 'M 434 180 H 668',
    delay: 1.95,
  },
  {
    id: 'security',
    label: 'Security Events',
    shortLabel: 'Security Events',
    ariaLabel: 'Open Security Events quick-access panel',
    icon: ShieldAlert,
    defaultSection: 'security-events',
    x: 112,
    y: 286,
    path: 'M 332 198 V 272 Q 332 286 318 286 H 112',
    delay: 2.6,
  },
  {
    id: 'analytics',
    label: 'Analytics',
    shortLabel: 'Analytics',
    ariaLabel: 'Open Analytics overview panel',
    icon: BarChart3,
    defaultSection: 'analytics',
    x: 648,
    y: 286,
    path: 'M 428 198 V 272 Q 428 286 442 286 H 648',
    delay: 3.25,
  },
];

export const MANAGEMENT_SUBSECTIONS: ReadonlyArray<{
  id: AdminSectionId;
  label: string;
  description: string;
}> = [
  { id: 'users', label: 'User Management', description: 'Authorized platform accounts' },
  { id: 'hospitals', label: 'Hospital Management', description: 'Registered facilities & status' },
  { id: 'dispatchers', label: 'Dispatcher Management', description: 'Coordination centre accounts' },
  { id: 'clinicians', label: 'Clinician Management', description: 'Verified clinician credentials' },
  { id: 'access', label: 'Access Management', description: 'Workspace access & roles' },
];

export interface AlertSeveritySummary {
  total: number;
  critical: number;
  high: number;
  other: number;
}

export function computeAlertSeveritySummary(
  alerts: ReadonlyArray<{ severity?: string; status?: string }>
): AlertSeveritySummary {
  const active = alerts.filter((a) => {
    const st = (a.status ?? '').toUpperCase();
    return st !== 'RESOLVED' && st !== 'CLOSED';
  });
  let critical = 0;
  let high = 0;
  let other = 0;
  for (const a of active) {
    const sev = (a.severity ?? '').toUpperCase();
    if (sev === 'CRITICAL') critical += 1;
    else if (sev === 'HIGH') high += 1;
    else other += 1;
  }
  return { total: active.length, critical, high, other };
}

export function computeAmbulanceStatusBreakdown(
  ambulances: ReadonlyArray<{ operational_status?: string }>
): Array<{ status: string; count: number }> {
  const map = new Map<string, number>();
  for (const a of ambulances) {
    const key = (a.operational_status ?? 'UNKNOWN').toUpperCase();
    map.set(key, (map.get(key) ?? 0) + 1);
  }
  return Array.from(map.entries())
    .map(([status, count]) => ({ status, count }))
    .sort((a, b) => b.count - a.count);
}
