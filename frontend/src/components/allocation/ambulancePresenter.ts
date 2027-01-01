import type { RecommendationCandidateItem } from '../../services/allocation.service';

export type SignalTone = 'ok' | 'warn' | 'bad' | 'muted';

export interface ReadinessSignal {
  key: 'eligibility' | 'crew' | 'vehicle' | 'equipment' | 'evidence' | 'coverage' | 'eta';
  label: string;
  tone: SignalTone;
  detail: string;
}

const GATE_LABEL_MAP: Record<string, string> = {
  AUTHORIZED_OPERATOR: 'Authorized operator',
  OPERATOR_AUTHORIZED: 'Authorized operator',
  RESOURCE_NOT_REGISTERED: 'Authorized operator',
  CREW_DUTY_READY: 'Crew duty readiness',
  CREW_SHIFT_INACTIVE: 'Crew duty readiness',
  CREW_READINESS_STALE: 'Crew duty readiness',
  EVIDENCE_FRESHNESS: 'Evidence freshness',
  VERIFICATION_CURRENT: 'Evidence freshness',
  TRUSTNET_STALE: 'Evidence freshness',
  TRUSTNET_UNKNOWN: 'Evidence freshness',
  TRUSTNET_REPORTED: 'Evidence freshness',
  OPERATIONAL_STATE_AVAILABLE: 'Vehicle availability',
  VEHICLE_AVAILABLE: 'Vehicle availability',
  RESOURCE_UNAVAILABLE: 'Vehicle availability',
  RESOURCE_ALREADY_ASSIGNED: 'Vehicle availability',
  RESOURCE_SUSPENDED: 'Vehicle availability',
  REQUIRED_EQUIPMENT: 'Required equipment',
  EQUIPMENT_READY: 'Required equipment',
  EQUIPMENT_NOT_READY: 'Required equipment',
  SERVICE_AREA_MATCH: 'Service area match',
  SERVICE_ZONE_MATCH: 'Service area match',
  SERVICE_CAPABILITY_MATCH: 'Service capability',
  SERVICE_CAPABILITY: 'Service capability',
  REQUIRED_CAPABILITY_MISSING: 'Service capability',
  VEHICLE_CATEGORY_MATCH: 'Vehicle category',
  VEHICLE_CATEGORY: 'Vehicle category',
};

export function humanizeGateCode(code: string): string {
  const mapped = GATE_LABEL_MAP[code];
  if (mapped) return mapped;
  return code
    .toLowerCase()
    .split('_')
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

export function formatReadableEta(c: RecommendationCandidateItem): {
  label: string;
  sourceLabel: string;
  tone: SignalTone;
} {
  if (c.etaMinSeconds === null || c.etaMaxSeconds === null) {
    return {
      label: 'ETA unavailable',
      sourceLabel: 'GPS unavailable — ETA cannot be verified',
      tone: 'warn',
    };
  }
  const minMin = Math.round(c.etaMinSeconds / 60);
  const maxMin = Math.max(minMin + 1, Math.round(c.etaMaxSeconds / 60));
  const simulated = c.isSimulatedEta || c.etaSource === 'SIMULATED_HAVERSINE_FALLBACK';
  return {
    label: `${minMin}–${maxMin} min (${simulated ? 'simulated' : 'estimated'})`,
    sourceLabel: simulated
      ? 'Simulated estimate (not live GPS/traffic)'
      : 'Estimated route ETA',
    tone: 'ok',
  };
}

export function summarizeGateCounts(c: RecommendationCandidateItem): {
  passed: number;
  failed: number;
  total: number;
  label: string;
} {
  const total = c.gates.length;
  const passed = c.gates.filter((g) => g.passed).length;
  const failed = total - passed;
  return {
    passed,
    failed,
    total,
    label: total > 0 ? `${passed}/${total} checks passed` : c.isEligible ? 'All checks passed' : 'Checks failed',
  };
}

function findGatePassed(c: RecommendationCandidateItem, matchers: RegExp[]): boolean | null {
  const hits = c.gates.filter((g) => matchers.some((rx) => rx.test(g.gateCode)));
  if (hits.length === 0) return null;
  return hits.every((g) => g.passed);
}

/**
 * Produces concise, plain-language at-a-glance status signals for ANY ambulance candidate
 * across happy-path, warning, and blocked states (zero hardcoded unit IDs or missions).
 */
export function buildAmbulanceSignals(
  c: RecommendationCandidateItem,
  options?: { snapshotStale?: boolean }
): ReadinessSignal[] {
  const liveBlocked =
    c.liveRevalidationPassed === false || Boolean(options?.snapshotStale);
  const reserveBreach = Boolean(c.liveReserveBreached ?? c.reserveBreached);
  const crewOk = findGatePassed(c, [/CREW/i]) ?? c.isEligible;
  const vehicleOk = findGatePassed(c, [/OPERATIONAL_STATE|AVAIL|ASSIGNED|SUSPENDED/i]) ?? c.isEligible;
  const equipOk = findGatePassed(c, [/EQUIP/i]) ?? c.isEligible;
  const evidenceOk =
    c.readinessFreshnessState === 'VERIFIED_CURRENT' &&
    (findGatePassed(c, [/EVIDENCE|VERIF|TRUSTNET/i]) ?? true);
  const eta = formatReadableEta(c);

  return [
    {
      key: 'eligibility',
      label: liveBlocked
        ? 'Blocked'
        : c.isEligible
          ? 'Eligible'
          : 'Blocked',
      tone: liveBlocked || !c.isEligible ? 'bad' : 'ok',
      detail: liveBlocked
        ? 'Live revalidation failed or snapshot expired. Re-evaluate before assigning.'
        : c.isEligible
          ? 'Passed mandatory eligibility checks.'
          : c.exclusionReason ?? 'One or more mandatory eligibility checks failed.',
    },
    {
      key: 'crew',
      label: crewOk ? 'Crew ready' : 'Crew check needed',
      tone: crewOk ? 'ok' : 'warn',
      detail: crewOk ? 'Current duty acknowledgement.' : 'Crew shift inactive or check-in expired.',
    },
    {
      key: 'vehicle',
      label: vehicleOk ? 'Vehicle available' : 'Vehicle unavailable',
      tone: vehicleOk ? 'ok' : 'bad',
      detail: vehicleOk ? 'Ready for dispatch.' : 'Vehicle is assigned, returning, or suspended.',
    },
    {
      key: 'equipment',
      label: equipOk ? 'Equipment ready' : 'Equipment issue',
      tone: equipOk ? 'ok' : 'bad',
      detail: equipOk ? 'Required equipment operational.' : 'Equipment readiness check failed.',
    },
    {
      key: 'evidence',
      label: evidenceOk
        ? 'Evidence verified'
        : c.readinessFreshnessState === 'STALE'
          ? 'Evidence expired'
          : c.readinessFreshnessState === 'SUSPENDED'
            ? 'Suspended'
            : 'Evidence unverified',
      tone: evidenceOk ? 'ok' : c.readinessFreshnessState === 'SUSPENDED' ? 'bad' : 'warn',
      detail: evidenceOk
        ? 'Operational evidence is current.'
        : `Verification status: ${c.readinessFreshnessState.replaceAll('_', ' ')}.`,
    },
    {
      key: 'coverage',
      label: reserveBreach ? 'Coverage warning' : 'Coverage OK',
      tone: reserveBreach ? 'warn' : 'ok',
      detail: reserveBreach
        ? `Reduces ${c.homeZoneCode ?? 'district'} reserve to ${c.remainingEligibleAfter ?? 0} (minimum ${c.minReserveUnits ?? 1}).`
        : c.remainingEligibleAfter !== null && c.minReserveUnits !== null
          ? `Leaves ${c.remainingEligibleAfter} available (minimum ${c.minReserveUnits}).`
          : 'Within district coverage reserve.',
    },
    {
      key: 'eta',
      label: eta.label,
      tone: eta.tone,
      detail: eta.sourceLabel,
    },
  ];
}

export function signalToneClasses(tone: SignalTone, theme: 'light' | 'dark'): string {
  if (theme === 'dark') {
    switch (tone) {
      case 'ok':
        return 'border-[#00c99a]/40 bg-[#00c99a]/12 text-[#7ef2d4]';
      case 'warn':
        return 'border-[#ffb547]/50 bg-[#ffb547]/14 text-[#ffd38f]';
      case 'bad':
        return 'border-[#ff4d61]/45 bg-[#ff4d61]/14 text-[#ff9aa6]';
      default:
        return 'border-[#41657a] bg-[#0b2030] text-[#b4cddb]';
    }
  }
  switch (tone) {
    case 'ok':
      return 'border-[var(--color-teal)]/40 bg-[var(--color-teal-soft)] text-[var(--color-teal-ink)]';
    case 'warn':
      return 'border-[var(--color-amber)]/55 bg-[var(--color-amber-soft)] text-[var(--color-amber-ink)]';
    case 'bad':
      return 'border-[var(--color-coral)]/45 bg-[var(--color-coral-soft)] text-[var(--color-coral-ink)]';
    default:
      return 'border-[var(--color-border)] bg-[var(--color-offwhite)] text-[var(--color-ink-muted)]';
  }
}

export function buildCoverageImpactLabel(c: RecommendationCandidateItem): string {
  const zone = c.homeZoneCode ?? 'Home district';
  if (c.remainingEligibleAfter === null || c.minReserveUnits === null) {
    return c.reserveBreached
      ? `Reduces ${zone} below minimum reserve`
      : `Within ${zone} reserve`;
  }
  const breach = Boolean(c.liveReserveBreached ?? c.reserveBreached);
  return `${zone}: ${c.remainingEligibleAfter} left after dispatch (min ${c.minReserveUnits})${breach ? ' — BELOW RESERVE' : ' — OK'}`;
}
