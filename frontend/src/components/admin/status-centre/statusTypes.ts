import type {
  AdminAlertRow,
  AdminOperationalIncidentRow,
  AdminServiceHealthRow,
} from '../../../services/admin.service';

export type CanonicalServiceStatus =
  | 'UNAVAILABLE'
  | 'DEGRADED'
  | 'UNKNOWN'
  | 'NOT_CONFIGURED'
  | 'HEALTHY';

export type CanonicalSeverity = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';

export type PlatformOverallStatus = 'Operational' | 'Degraded' | 'Unavailable';

export function normalizeServiceStatus(raw: string | undefined | null): CanonicalServiceStatus {
  const s = (raw ?? '').trim().toUpperCase();
  if (s === 'DOWN' || s === 'UNAVAILABLE' || s === 'ERROR') return 'UNAVAILABLE';
  if (s === 'DEGRADED' || s === 'WARNING') return 'DEGRADED';
  if (s === 'HEALTHY' || s === 'OPERATIONAL' || s === 'OK') return 'HEALTHY';
  if (s === 'NOT_CONFIGURED' || s === 'UNCONFIGURED') return 'NOT_CONFIGURED';
  return 'UNKNOWN';
}

export function servicePriority(status: CanonicalServiceStatus): number {
  switch (status) {
    case 'UNAVAILABLE':
      return 0;
    case 'DEGRADED':
      return 1;
    case 'UNKNOWN':
      return 2;
    case 'NOT_CONFIGURED':
      return 3;
    case 'HEALTHY':
      return 4;
  }
}

export function sortServicesByPriority(
  services: ReadonlyArray<AdminServiceHealthRow>
): AdminServiceHealthRow[] {
  return [...services].sort((a, b) => {
    const pa = servicePriority(normalizeServiceStatus(a.status));
    const pb = servicePriority(normalizeServiceStatus(b.status));
    if (pa !== pb) return pa - pb;
    return a.label.localeCompare(b.label);
  });
}

/**
 * Single authoritative platform health calculation shared by top bar and
 * System Status Centre. Optional unconfigured adapters (`NOT_CONFIGURED`,
 * `UNKNOWN`) never silently mislabel healthy core API/DB services as Degraded.
 */
export function computeOverallPlatformStatus(
  services: ReadonlyArray<AdminServiceHealthRow>,
  hasFetchError: boolean
): PlatformOverallStatus {
  if (hasFetchError) return 'Unavailable';
  if (services.length === 0) return 'Unavailable';
  const normalized = services.map((s) => normalizeServiceStatus(s.status));
  if (normalized.includes('UNAVAILABLE')) return 'Unavailable';
  if (normalized.includes('DEGRADED')) return 'Degraded';
  return 'Operational';
}

export function normalizeSeverity(raw: string | undefined | null): CanonicalSeverity {
  const s = (raw ?? '').trim().toUpperCase();
  if (s === 'CRITICAL' || s === 'CRITICAL_SAFETY') return 'CRITICAL';
  if (s === 'HIGH') return 'HIGH';
  if (s === 'MEDIUM' || s === 'MODERATE') return 'MEDIUM';
  return 'LOW';
}

export function severityPriority(severity: CanonicalSeverity): number {
  switch (severity) {
    case 'CRITICAL':
      return 0;
    case 'HIGH':
      return 1;
    case 'MEDIUM':
      return 2;
    case 'LOW':
      return 3;
  }
}

export function incidentStatusPriority(statusRaw: string | undefined | null): number {
  const s = (statusRaw ?? 'OPEN').trim().toUpperCase();
  if (s === 'OPEN' || s === 'NEW') return 0;
  if (s === 'IN_PROGRESS') return 1;
  if (s === 'ACKNOWLEDGED') return 2;
  if (s === 'RESOLVED' || s === 'CLOSED') return 3;
  return 2;
}

export function isIncidentResolved(statusRaw: string | undefined | null): boolean {
  const s = (statusRaw ?? '').trim().toUpperCase();
  return s === 'RESOLVED' || s === 'CLOSED';
}

export function isIncidentActiveCritical(inc: AdminOperationalIncidentRow): boolean {
  const s = (inc.incident_status ?? 'OPEN').trim().toUpperCase();
  return normalizeSeverity(inc.severity) === 'CRITICAL' && (s === 'OPEN' || s === 'NEW');
}

export function sortAlertsByPriority(alerts: ReadonlyArray<AdminAlertRow>): AdminAlertRow[] {
  return [...alerts].sort((a, b) => {
    const sa = severityPriority(normalizeSeverity(a.severity));
    const sb = severityPriority(normalizeSeverity(b.severity));
    if (sa !== sb) return sa - sb;
    const ta = a.createdAt ?? a.detectedAt ?? '';
    const tb = b.createdAt ?? b.detectedAt ?? '';
    return tb.localeCompare(ta);
  });
}

export function sortIncidentsByPriority(
  incidents: ReadonlyArray<AdminOperationalIncidentRow>
): AdminOperationalIncidentRow[] {
  return [...incidents].sort((a, b) => {
    const pa = incidentStatusPriority(a.incident_status);
    const pb = incidentStatusPriority(b.incident_status);
    if (pa !== pb) return pa - pb;
    const sa = severityPriority(normalizeSeverity(a.severity));
    const sb = severityPriority(normalizeSeverity(b.severity));
    if (sa !== sb) return sa - sb;
    return (b.created_at ?? '').localeCompare(a.created_at ?? '');
  });
}

export function serviceBadgeClasses(status: CanonicalServiceStatus): string {
  switch (status) {
    case 'HEALTHY':
      return 'border-[#00c99a]/40 bg-[#00c99a]/15 text-[#7ef2d4]';
    case 'DEGRADED':
      return 'border-[#ffb547]/45 bg-[#ffb547]/15 text-[#ffd38f]';
    case 'UNAVAILABLE':
      return 'border-[#ff4d61]/55 bg-[#ff4d61]/18 text-[#ff9aa6]';
    case 'NOT_CONFIGURED':
      return 'border-[#38bdf8]/35 bg-[#0e3f54]/55 text-[#9fd8ef]';
    case 'UNKNOWN':
      return 'border-[#41657a]/70 bg-[#0d2b40]/80 text-[#b7cfdd]';
  }
}

export function severityBadgeClasses(severity: CanonicalSeverity): string {
  switch (severity) {
    case 'CRITICAL':
      return 'border-[#ff4d61]/60 bg-[#ff4d61]/22 text-[#fecdd3]';
    case 'HIGH':
      return 'border-[#fb923c]/50 bg-[#fb923c]/16 text-[#fed7aa]';
    case 'MEDIUM':
      return 'border-[#ffb547]/45 bg-[#ffb547]/15 text-[#fde68a]';
    case 'LOW':
      return 'border-[#41657a]/70 bg-[#0d2b40]/70 text-[#b7cfdd]';
  }
}
