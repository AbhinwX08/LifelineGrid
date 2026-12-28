export type NotificationPriority = 'critical' | 'attention' | 'informational';

export type NotificationCategory =
  | 'emergency'
  | 'verification'
  | 'hospital'
  | 'coverage'
  | 'assignment'
  | 'system';

export interface RawDispatcherNotification {
  id: string;
  eventType: string;
  rawTitle: string;
  rawBody: string;
  timestamp: string | null;
  source: 'DB_NOTIFICATION' | 'LIVE_OPERATIONAL';
  isEscalated?: boolean;
  isSuspended?: boolean;
  isStale?: boolean;
  missionId?: string | null;
  missionCode?: string | null;
  zoneCode?: string | null;
  zoneName?: string | null;
  resourceCode?: string | null;
  hospitalName?: string | null;
  pendingReferrals?: number;
  capacityState?: string | null;
  coverageWarnings?: number;
  verificationReason?: string | null;
  evidenceReference?: string | null;
}

export interface PresentedNotification {
  id: string;
  eventId: string;
  title: string;
  summary: string;
  locationOrResource: string | null;
  priority: NotificationPriority;
  category: NotificationCategory;
  occurredAt: string | null;
  isSynthetic: boolean;
  actionLabel: string | null;
  groupingKey: string | null;
  destination: {
    kind: 'mission' | 'verification' | 'hospitals' | 'incidents' | 'reports';
    missionId?: string;
    resourceCode?: string;
  };
  details: {
    rawTitle: string;
    rawBody: string;
    eventType: string;
    source: string;
    missionCode?: string | null;
    resourceCode?: string | null;
    zoneCode?: string | null;
    evidenceReference?: string | null;
    verificationReason?: string | null;
    isSynthetic: boolean;
  };
}

export interface NotificationGroupItem {
  kind: 'group';
  key: string;
  title: string;
  summary: string;
  priority: NotificationPriority;
  category: NotificationCategory;
  actionLabel: string;
  children: PresentedNotification[];
  latestTimestamp: string | null;
}

export interface NotificationSingleItem {
  kind: 'single';
  item: PresentedNotification;
}

export type NotificationDisplayEntry = NotificationGroupItem | NotificationSingleItem;

export interface DateBucket {
  label: 'Today' | 'Yesterday' | 'Earlier';
  entries: NotificationDisplayEntry[];
}

const SYNTHETIC_PATTERNS = [
  /\[DEMO\]/i,
  /SYNTHETIC[-_ ]?E2E/i,
  /\[SYNTHETIC[^\]]*\]/i,
  /\bSYN\b/i,
  /Simulated notification/i,
  /External delivery unconfigured/i,
];

export function detectSynthetic(raw: RawDispatcherNotification): boolean {
  const combined = `${raw.rawTitle} ${raw.rawBody} ${raw.missionCode ?? ''} ${raw.zoneName ?? ''}`;
  return SYNTHETIC_PATTERNS.some((rx) => rx.test(combined));
}

export function cleanHumanLabel(value: string | null | undefined): string | null {
  if (!value) return null;
  const cleaned = value
    .replace(/\[DEMO\]/gi, '')
    .replace(/\[SYNTHETIC[^\]]*\]/gi, '')
    .replace(/\(Synthetic[^)]*\)/gi, '')
    .replace(/External delivery unconfigured\.?/gi, '')
    .replace(/ZONE-/gi, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/[·\-–]\s*$/, '')
    .trim();
  return cleaned.length > 0 ? cleaned : null;
}

function extractLandmark(rawBody: string): string | null {
  const match = rawBody.match(/Landmark:\s*([^·|]+)/i);
  return cleanHumanLabel(match?.[1]);
}

function extractCategoryPhrase(rawBody: string): string | null {
  const match = rawBody.match(/Category:\s*([A-Z_]+)/i);
  if (!match?.[1]) return null;
  const nice = match[1].toLowerCase().replaceAll('_', ' ');
  return nice.charAt(0).toUpperCase() + nice.slice(1);
}

/**
 * Pure presentation transform: converts raw backend/operational notification
 * records into concise 2-second-scannable items while preserving every raw
 * field inside `.details`.
 */
export function presentNotification(raw: RawDispatcherNotification): PresentedNotification {
  const ev = raw.eventType.toUpperCase();
  const isSynthetic = detectSynthetic(raw);
  const niceZone = cleanHumanLabel(raw.zoneName);
  const niceHospital = cleanHumanLabel(raw.hospitalName);

  let title = cleanHumanLabel(raw.rawTitle) ?? 'Operational update';
  let summary = cleanHumanLabel(raw.rawBody) ?? 'Review event details for context.';
  let locationOrResource: string | null = niceZone ?? raw.resourceCode ?? niceHospital ?? null;
  let priority: NotificationPriority = 'informational';
  let category: NotificationCategory = 'system';
  let actionLabel: string | null = 'View Details';
  let groupingKey: string | null = null;
  let destination: PresentedNotification['destination'] = { kind: 'incidents' };

  if (ev === 'MISSION_ESCALATED' || raw.isEscalated) {
    title = 'Incident awaiting ambulance';
    summary = raw.rawBody.includes('AWAITING_ALLOCATION')
      ? 'Escalated — no ambulance assigned yet.'
      : cleanHumanLabel(raw.rawBody.split('·')[0]) ?? 'Escalated incident requires immediate review.';
    locationOrResource = niceZone ?? cleanHumanLabel(raw.missionCode);
    priority = 'critical';
    category = 'emergency';
    actionLabel = 'Review Dispatch';
    groupingKey = null; // Critical emergencies are NEVER grouped!
    destination = raw.missionId
      ? { kind: 'mission', missionId: raw.missionId }
      : { kind: 'incidents' };
  } else if (ev.includes('NEW_EMERGENCY') || /New Emergency Intake/i.test(raw.rawTitle)) {
    const catPhrase = extractCategoryPhrase(raw.rawBody);
    title = catPhrase ? `${catPhrase} reported` : 'New emergency reported';
    const landmark = extractLandmark(raw.rawBody);
    summary = landmark ? `Reported near ${landmark}` : 'New request received via portal.';
    locationOrResource = landmark ?? niceZone;
    priority = 'critical';
    category = 'emergency';
    actionLabel = 'View Incident';
    groupingKey = null; // Critical emergencies stay individually accessible!
    destination = raw.missionId
      ? { kind: 'mission', missionId: raw.missionId }
      : { kind: 'incidents' };
  } else if (ev === 'TRUSTNET_SUSPENDED' || raw.isSuspended) {
    const rText = (raw.verificationReason ?? '').toLowerCase();
    title = 'Ambulance verification suspended';
    summary = /defib|equip|oxygen|stretcher|battery/.test(rText)
      ? 'Equipment verification failed.'
      : /permit|compliance|license|doc/.test(rText)
        ? 'Compliance review pending.'
        : 'Dispatch eligibility restricted.';
    locationOrResource = raw.resourceCode ? `Resource ${raw.resourceCode}` : null;
    priority = 'attention';
    category = 'verification';
    actionLabel = 'View Details';
    groupingKey = 'resource-verification';
    destination = { kind: 'verification', resourceCode: raw.resourceCode ?? undefined };
  } else if (ev === 'TRUSTNET_STALE' || raw.isStale) {
    title = 'Ambulance verification expired';
    summary = 'Crew verification requires renewal.';
    locationOrResource = raw.resourceCode ? `Resource ${raw.resourceCode}` : null;
    priority = 'attention';
    category = 'verification';
    actionLabel = 'Review Resource';
    groupingKey = 'resource-verification';
    destination = { kind: 'verification', resourceCode: raw.resourceCode ?? undefined };
  } else if (ev === 'HOSPITAL_CAPACITY_UPDATE' || raw.hospitalName) {
    const cap = (raw.capacityState ?? 'UNCONFIRMED').toLowerCase();
    title = 'Hospital capacity update';
    summary =
      raw.pendingReferrals && raw.pendingReferrals > 0
        ? `${raw.pendingReferrals} pending referral${raw.pendingReferrals === 1 ? '' : 's'} · Capacity ${cap}`
        : `Capacity state: ${cap}`;
    locationOrResource = niceHospital;
    priority = raw.capacityState === 'DIVERTING' ? 'attention' : 'attention';
    category = 'hospital';
    actionLabel = 'View Hospital';
    groupingKey = 'hospital-capacity';
    destination = { kind: 'hospitals' };
  } else if (ev === 'DISTRICT_COVERAGE_WARNING') {
    const n = raw.coverageWarnings ?? 0;
    title = 'District coverage warning';
    summary =
      n > 0
        ? `${n} zone${n === 1 ? '' : 's'} below reserve threshold.`
        : 'Reserve ambulance coverage needs review.';
    locationOrResource = 'Tricity Zones';
    priority = 'attention';
    category = 'coverage';
    actionLabel = 'View Zones';
    groupingKey = 'district-coverage';
    destination = { kind: 'reports' };
  } else if (ev.includes('ASSIGN') || ev.includes('ACKNOWLED')) {
    title = ev.includes('ACKNOWLED') ? 'Crew acknowledged assignment' : 'Ambulance assigned';
    summary = cleanHumanLabel(raw.rawBody) ?? 'Assignment status updated.';
    locationOrResource = raw.resourceCode ? `Resource ${raw.resourceCode}` : niceZone;
    priority = 'informational';
    category = 'assignment';
    actionLabel = 'View Assignment';
    destination = raw.missionId
      ? { kind: 'mission', missionId: raw.missionId }
      : { kind: 'incidents' };
  } else if (ev.includes('HANDOVER')) {
    title = 'Patient handover update';
    summary = cleanHumanLabel(raw.rawBody) ?? 'Handover workflow progressed.';
    priority = 'informational';
    category = 'assignment';
    actionLabel = 'View Mission';
    destination = raw.missionId
      ? { kind: 'mission', missionId: raw.missionId }
      : { kind: 'incidents' };
  } else if (ev.includes('REFERRAL')) {
    title = 'Referral update';
    summary = cleanHumanLabel(raw.rawBody) ?? 'Hospital referral status changed.';
    priority = 'informational';
    category = 'hospital';
    actionLabel = 'View Hospital';
    destination = { kind: 'hospitals' };
  } else if (/Alert #\d+/i.test(raw.rawTitle)) {
    // Convert verbose seed demo alert titles into concise readable status updates
    const stateMatch = raw.rawBody.match(/\(([A-Z_]+)\)/);
    const niceState = stateMatch?.[1]?.toLowerCase().replaceAll('_', ' ') ?? 'updated';
    const isEsc = /ESCALATED/i.test(raw.rawBody);
    title = isEsc ? 'Incident escalated' : `Mission ${niceState}`;
    summary = isEsc
      ? 'No eligible resource found — review required.'
      : `Operational status changed to ${niceState}.`;
    locationOrResource = niceZone ?? (raw.missionCode ? `Mission ${raw.missionCode}` : null);
    priority = isEsc ? 'critical' : 'informational';
    category = isEsc ? 'emergency' : 'system';
    actionLabel = isEsc ? 'Review Incident' : 'View Mission';
    destination = raw.missionId
      ? { kind: 'mission', missionId: raw.missionId }
      : { kind: 'incidents' };
  }

  return {
    id: raw.id,
    eventId: raw.id,
    title,
    summary,
    locationOrResource,
    priority,
    category,
    occurredAt: raw.timestamp,
    isSynthetic,
    actionLabel,
    groupingKey,
    destination,
    details: {
      rawTitle: raw.rawTitle,
      rawBody: raw.rawBody,
      eventType: raw.eventType,
      source: raw.source,
      missionCode: raw.missionCode,
      resourceCode: raw.resourceCode,
      zoneCode: raw.zoneCode,
      evidenceReference: raw.evidenceReference,
      verificationReason: raw.verificationReason,
      isSynthetic,
    },
  };
}

/**
 * Groups repetitive verification, hospital capacity, and district coverage
 * items while strictly preserving every CRITICAL emergency individually.
 */
export function groupNotifications(
  items: ReadonlyArray<PresentedNotification>
): NotificationDisplayEntry[] {
  const entries: NotificationDisplayEntry[] = [];
  const buckets = new Map<string, PresentedNotification[]>();

  for (const item of items) {
    if (item.priority === 'critical' || !item.groupingKey) {
      entries.push({ kind: 'single', item });
      continue;
    }
    const list = buckets.get(item.groupingKey) ?? [];
    list.push(item);
    buckets.set(item.groupingKey, list);
  }

  for (const [key, children] of buckets.entries()) {
    if (children.length === 1) {
      entries.push({ kind: 'single', item: children[0]! });
      continue;
    }
    const latestTimestamp =
      children
        .map((c) => c.occurredAt)
        .filter((t): t is string => Boolean(t))
        .sort((a, b) => new Date(b).getTime() - new Date(a).getTime())[0] ?? null;

    if (key === 'resource-verification') {
      const suspended = children.filter((c) =>
        c.details.eventType.toUpperCase().includes('SUSPENDED')
      ).length;
      const expired = children.length - suspended;
      const parts: string[] = [];
      if (suspended > 0) parts.push(`${suspended} suspended`);
      if (expired > 0) parts.push(`${expired} expired`);
      entries.push({
        kind: 'group',
        key,
        title: `${children.length} resources require attention`,
        summary: parts.join(' · ') || 'Review resource verification status.',
        priority: 'attention',
        category: 'verification',
        actionLabel: 'View Resources',
        children,
        latestTimestamp,
      });
    } else if (key === 'hospital-capacity') {
      entries.push({
        kind: 'group',
        key,
        title: `${children.length} hospitals updated`,
        summary: 'Pending referrals or capacity confirmation updates.',
        priority: 'attention',
        category: 'hospital',
        actionLabel: 'View Hospitals',
        children,
        latestTimestamp,
      });
    } else {
      entries.push({
        kind: 'group',
        key,
        title: `${children.length} zone warnings`,
        summary: 'Review reserve ambulance thresholds.',
        priority: 'attention',
        category: 'coverage',
        actionLabel: 'View Zones',
        children,
        latestTimestamp,
      });
    }
  }

  // Deterministic ordering: critical first, attention second, informational third
  const rank = (p: NotificationPriority) =>
    p === 'critical' ? 0 : p === 'attention' ? 1 : 2;

  return entries.sort((a, b) => {
    const pa = a.kind === 'single' ? a.item.priority : a.priority;
    const pb = b.kind === 'single' ? b.item.priority : b.priority;
    if (rank(pa) !== rank(pb)) return rank(pa) - rank(pb);
    const ta = a.kind === 'single' ? a.item.occurredAt : a.latestTimestamp;
    const tb = b.kind === 'single' ? b.item.occurredAt : b.latestTimestamp;
    const ma = ta ? new Date(ta).getTime() : 0;
    const mb = tb ? new Date(tb).getTime() : 0;
    return mb - ma;
  });
}

function istDayKey(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(d);
}

export function groupEntriesByIstDate(
  entries: ReadonlyArray<NotificationDisplayEntry>,
  now = new Date()
): DateBucket[] {
  const todayKey = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(now);
  const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const yesterdayKey = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(yesterday);

  const today: NotificationDisplayEntry[] = [];
  const yest: NotificationDisplayEntry[] = [];
  const earlier: NotificationDisplayEntry[] = [];

  for (const e of entries) {
    const ts = e.kind === 'single' ? e.item.occurredAt : e.latestTimestamp;
    const dk = istDayKey(ts);
    if (dk === todayKey) today.push(e);
    else if (dk === yesterdayKey) yest.push(e);
    else earlier.push(e);
  }

  const out: DateBucket[] = [];
  if (today.length > 0) out.push({ label: 'Today', entries: today });
  if (yest.length > 0) out.push({ label: 'Yesterday', entries: yest });
  if (earlier.length > 0) out.push({ label: 'Earlier', entries: earlier });
  return out;
}
