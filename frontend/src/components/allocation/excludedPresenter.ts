import type { RecommendationCandidateItem } from '../../services/allocation.service';
import type { TrustnetPassportStatus } from '../../services/trustnet.service';

export type TruthStateFilter =
  | 'ALL'
  | 'SUSPENDED'
  | 'STALE'
  | 'REPORTED'
  | 'UNKNOWN'
  | 'VERIFIED_CURRENT';

const CODE_LABEL_MAP: Record<string, string> = {
  RESOURCE_SUSPENDED: 'Resource suspended',
  RESOURCE_NOT_REGISTERED: 'Not registered',
  CREW_SHIFT_INACTIVE: 'Crew shift inactive',
  CREW_READINESS_STALE: 'Crew check expired',
  EQUIPMENT_NOT_READY: 'Equipment check failed',
  REQUIRED_CAPABILITY_MISSING: 'Capability missing',
  RESOURCE_ALREADY_ASSIGNED: 'Already assigned',
  RESOURCE_UNAVAILABLE: 'Resource unavailable',
  TRUSTNET_STALE: 'Verification expired',
  TRUSTNET_UNKNOWN: 'Verification unknown',
  TRUSTNET_REPORTED: 'Awaiting verification',
};

// Higher priority comes first so the most critical blocker is always shown on the main screen
const CODE_PRIORITY: Record<string, number> = {
  RESOURCE_SUSPENDED: 1,
  RESOURCE_NOT_REGISTERED: 2,
  REQUIRED_CAPABILITY_MISSING: 3,
  CREW_SHIFT_INACTIVE: 4,
  EQUIPMENT_NOT_READY: 5,
  RESOURCE_ALREADY_ASSIGNED: 6,
  RESOURCE_UNAVAILABLE: 7,
  CREW_READINESS_STALE: 8,
  TRUSTNET_STALE: 9,
  TRUSTNET_UNKNOWN: 10,
  TRUSTNET_REPORTED: 11,
};

export function humanizeExclusionCode(code: string): string {
  const mapped = CODE_LABEL_MAP[code];
  if (mapped) return mapped;
  return code
    .toLowerCase()
    .split('_')
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

export function getPrimaryExclusion(codes: string[]): {
  primaryLabel: string;
  remainingCount: number;
} {
  if (codes.length === 0) {
    return { primaryLabel: 'Readiness gate failed', remainingCount: 0 };
  }
  const sorted = [...codes].sort(
    (a, b) => (CODE_PRIORITY[a] ?? 99) - (CODE_PRIORITY[b] ?? 99)
  );
  const first = sorted[0] ?? '';
  return {
    primaryLabel: humanizeExclusionCode(first),
    remainingCount: Math.max(0, sorted.length - 1),
  };
}

export function getVerificationMeta(status: TrustnetPassportStatus): {
  label: string;
  toneClass: string;
  filterKey: TruthStateFilter;
} {
  switch (status) {
    case 'VERIFIED_CURRENT':
      return {
        label: 'Verified evidence',
        toneClass: 'border-[#00c99a]/40 bg-[#00c99a]/12 text-[#7ef2d4]',
        filterKey: 'VERIFIED_CURRENT',
      };
    case 'SUSPENDED':
      return {
        label: 'Suspended',
        toneClass: 'border-[#ff4d61]/45 bg-[#ff4d61]/14 text-[#ff9aa6]',
        filterKey: 'SUSPENDED',
      };
    case 'STALE':
      return {
        label: 'Verification expired',
        toneClass: 'border-[#f59e0b]/40 bg-[#f59e0b]/14 text-[#fde68a]',
        filterKey: 'STALE',
      };
    case 'REPORTED':
      return {
        label: 'Self-reported',
        toneClass: 'border-[#f59e0b]/35 bg-[#f59e0b]/10 text-[#fcd34d]',
        filterKey: 'REPORTED',
      };
    case 'UNKNOWN':
    default:
      return {
        label: 'Verification unknown',
        toneClass: 'border-[#64748b]/45 bg-[#64748b]/18 text-[#cbd5e1]',
        filterKey: 'UNKNOWN',
      };
  }
}

export function getRowPrimaryStatus(c: RecommendationCandidateItem): {
  label: string;
  dotClass: string;
  textClass: string;
} {
  if (
    c.readinessFreshnessState === 'SUSPENDED' ||
    c.exclusionCodes.includes('RESOURCE_SUSPENDED')
  ) {
    return {
      label: 'Suspended',
      dotClass: 'bg-[#ff4d61]',
      textClass: 'text-[#ff9aa6]',
    };
  }
  if (c.exclusionCodes.includes('RESOURCE_ALREADY_ASSIGNED')) {
    return {
      label: 'Assigned',
      dotClass: 'bg-[#f59e0b]',
      textClass: 'text-[#fde68a]',
    };
  }
  if (c.readinessFreshnessState === 'STALE') {
    return {
      label: 'Stale',
      dotClass: 'bg-[#f59e0b]',
      textClass: 'text-[#fde68a]',
    };
  }
  if (c.readinessFreshnessState === 'REPORTED') {
    return {
      label: 'Unverified',
      dotClass: 'bg-[#f59e0b]',
      textClass: 'text-[#fcd34d]',
    };
  }
  if (c.readinessFreshnessState === 'UNKNOWN') {
    return {
      label: 'Unknown',
      dotClass: 'bg-[#94a3b8]',
      textClass: 'text-[#cbd5e1]',
    };
  }
  // VERIFIED_CURRENT but still blocked by readiness/operational gates
  return {
    label: 'Blocked',
    dotClass: 'bg-[#ff4d61]',
    textClass: 'text-[#ff9aa6]',
  };
}

export function summarizeExcludedCounts(candidates: RecommendationCandidateItem[]) {
  let suspended = 0;
  let stale = 0;
  let reported = 0;
  let unknown = 0;
  let verifiedCurrent = 0;

  for (const c of candidates) {
    switch (c.readinessFreshnessState) {
      case 'SUSPENDED':
        suspended += 1;
        break;
      case 'STALE':
        stale += 1;
        break;
      case 'REPORTED':
        reported += 1;
        break;
      case 'UNKNOWN':
        unknown += 1;
        break;
      case 'VERIFIED_CURRENT':
        verifiedCurrent += 1;
        break;
      default:
        break;
    }
  }

  return {
    total: candidates.length,
    suspended,
    stale,
    reported,
    unknown,
    verifiedCurrent,
    needsVerification: reported + unknown,
  };
}

export function findGatesByCodes(
  c: RecommendationCandidateItem,
  gateCodes: string[]
) {
  return c.gates.filter((g) => gateCodes.includes(g.gateCode));
}
