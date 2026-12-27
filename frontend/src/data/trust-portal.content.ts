export interface WorkflowStage {
  step: number;
  title: string;
  description: string;
  humanActionRequired: boolean;
  distinctionNote?: string;
}

export interface StakeholderGuide {
  id: string;
  role: string;
  workspacePath: string;
  summary: string;
  capabilities: string[];
  limitation: string;
}

export interface RoadmapItem {
  id: string;
  title: string;
  status: 'PLANNED' | 'EXPLORATORY';
  summary: string;
}

export interface VerificationConcept {
  status: 'VERIFIED' | 'UNVERIFIED' | 'STALE' | 'EXPIRED' | 'UNKNOWN' | 'UNAVAILABLE';
  meaning: string;
}

/**
 * Maintainable, evidence-backed public transparency content.
 * Zero fabricated statistics, partnerships, endorsements, ratings, or certifications.
 */
export const TRUST_PORTAL_META = {
  lastReviewed: '2026-12-27',
  scopeLabel: 'Regional Synthetic Prototype (Tricity Demo Environment)',
  emergencyNotice:
    'LifelineGrid is a software engineering prototype and supervised synthetic pilot platform. It complements—and does NOT replace—official emergency services such as India’s 112 and 108.',
};

export const WORKFLOW_STAGES: WorkflowStage[] = [
  {
    step: 1,
    title: 'Emergency information is submitted',
    description:
      'Submitted through /intake, the Patient workspace, or dispatcher entry with idempotency protection.',
    humanActionRequired: true,
    distinctionNote: 'A locally saved offline draft is NOT yet a submitted Care Mission.',
  },
  {
    step: 2,
    title: 'A Care Mission record is created',
    description:
      'The backend creates one auditable Care Mission linking all connected organizations.',
    humanActionRequired: false,
  },
  {
    step: 3,
    title: 'Eligible ambulance resources are evaluated',
    description:
      'Mandatory eligibility and TRUSTNET readiness checks run before ranking—a low ETA never rescues an ineligible or suspended unit.',
    humanActionRequired: false,
  },
  {
    step: 4,
    title: 'Ambulance assignment is confirmed by a dispatcher',
    description:
      'Authorized human dispatchers review recommendations and Coverage Guard warnings before confirming an assignment.',
    humanActionRequired: true,
    distinctionNote: 'A recommendation is NOT a confirmed assignment.',
  },
  {
    step: 5,
    title: 'Hospital capability & suitability evaluation',
    description:
      'Hospitals are evaluated deterministically on verified capabilities and operational status—never distance or cost alone.',
    humanActionRequired: false,
  },
  {
    step: 6,
    title: 'Hospital referral is sent with a hashed token',
    description:
      'Referrals carry a SHA-256-hashed scoped access token and versioned packet metadata.',
    humanActionRequired: true,
    distinctionNote: 'Sending a referral does NOT mean the hospital has received or accepted it.',
  },
  {
    step: 7,
    title: 'Receiving hospital reviews & accepts or declines',
    description:
      'Hospital staff acknowledge receipt, review, request clarification if needed, and explicitly accept or decline with a structured reason.',
    humanActionRequired: true,
  },
  {
    step: 8,
    title: 'Bed reservation (when ledger migration is enabled)',
    description:
      'Canonical bed-ledger reservation runs transactionally separate from acceptance and patient admission.',
    humanActionRequired: true,
    distinctionNote: 'Hospital acceptance does NOT automatically mean a patient is admitted.',
  },
  {
    step: 9,
    title: 'Arrival, clinical handover & completion recorded separately',
    description:
      'Ambulance arrival, clinician handover acknowledgement, admission, and mission completion are distinct auditable milestones.',
    humanActionRequired: true,
  },
];

export const STAKEHOLDER_GUIDES: StakeholderGuide[] = [
  {
    id: 'patients-families',
    role: 'Patients & Families',
    workspacePath: '/patient',
    summary:
      'Submit requests, track confirmed status, manage emergency contacts, and share scoped revocable links.',
    capabilities: [
      'Plain-language mission status and 6-state GPS freshness labels',
      'Emergency contact creation without implying automatic data sharing',
      'Explicit 7-scope consent APIs and revocable SHA-256 family status links (/family-status)',
      'Offline local draft preservation with clear 112 fallback instructions',
    ],
    limitation:
      'Response times and hospital acceptance cannot be promised. External SMS/email verification providers are not configured in this prototype.',
  },
  {
    id: 'ambulance',
    role: 'Ambulance Providers & Crews',
    workspacePath: '/ambulance',
    summary:
      'Respond to assignments, submit TRUSTNET shift readiness check-ins, and review route provenance.',
    capabilities: [
      'Structured accept/decline actions with mandatory decline reasons',
      'One-tap shift readiness evidence check-ins',
      'Route Intelligence panel with explicit traffic/ETA fallback notices',
    ],
    limitation:
      'Vehicle GPS telemetry in the demo environment is simulated and labelled accordingly. Device interaction while driving is discouraged.',
  },
  {
    id: 'hospitals',
    role: 'Hospitals',
    workspacePath: '/hospital',
    summary:
      'Manage incoming referrals, capabilities, versioned care offers, and bed-ledger reservations.',
    capabilities: [
      'Separate Receipt Acknowledgement, Review, Clarification, Accept, and Decline steps',
      'Canonical bed-ledger reservation, expiry guard, and reconciliation (tested in isolated PGlite)',
      'Strict organization-level access boundaries on referrals and tokens',
    ],
    limitation:
      'Live HMS/HL7/FHIR feeds are not connected. Verified hospital profiles do not guarantee live bed availability.',
  },
  {
    id: 'clinicians',
    role: 'Clinicians',
    workspacePath: '/clinician',
    summary:
      'Review scoped referral packets, author clinical notes, and complete auditable handover acknowledgements.',
    capabilities: [
      'Evidence-grounded handover summary preserving UNKNOWN vs recorded fields',
      'Immutable handover acknowledgement and exception handover records',
      'Strict separation from ambulance allocation and bed inventory mutation',
    ],
    limitation:
      'LifelineGrid does not diagnose patients, prescribe treatments, or provide automated clinical decisions.',
  },
  {
    id: 'allocators',
    role: 'Emergency Allocators & Dispatchers',
    workspacePath: '/dispatcher',
    summary:
      'Oversee active missions, eligibility-first recommendations, Coverage Guard, viability alerts, and manual traffic coordination.',
    capabilities: [
      'Tricity Command Centre KPIs and operational map',
      'Mission Viability Monitor (5 dimensions, deduplicated alerts, ack without auto-resolve)',
      'Route alternatives and manual traffic-assistance logging (no signal control)',
    ],
    limitation:
      'Live licensed traffic feeds and external traffic-authority APIs are not configured.',
  },
];

export const VERIFICATION_CONCEPTS: VerificationConcept[] = [
  { status: 'VERIFIED', meaning: 'Supported by current, non-expired evidence from an authorized source.' },
  { status: 'UNVERIFIED', meaning: 'Entered or reported without verified provider/authority confirmation.' },
  { status: 'STALE', meaning: 'Evidence exists but has passed its freshness window and requires re-check.' },
  { status: 'EXPIRED', meaning: 'Validity period has ended; resource cannot be assumed ready or eligible.' },
  { status: 'UNKNOWN', meaning: 'No reliable record is available. Never treated as verified or negative.' },
  { status: 'UNAVAILABLE', meaning: 'Required data source or external provider is not configured or unreachable.' },
];

export const PLATFORM_LIMITATIONS: string[] = [
  'Synthetic demonstration dataset only — no real patients, live clinical approvals, or real ambulance dispatches.',
  'External SMS, email, and push notification providers are unconfigured in the local prototype (IN_APP delivery active only).',
  'Live licensed traffic feeds and direct traffic-signal control do not exist; traffic coordination is manual logging only.',
  'Unconfigured external routing falls back explicitly to simulated Haversine straight-line estimates (NO_TRAFFIC_DATA).',
  'External LLMs, cloud speech-to-text, and automated translation providers are not configured.',
  'Non-English UI display strings (Hindi, Punjabi) are unverified draft translations awaiting formal clinical review.',
  'Public hospital/provider ratings and reviews are NOT implemented and never override clinical suitability.',
];

export const FUTURE_ROADMAP: RoadmapItem[] = [
  {
    id: 'road-hms',
    title: 'Hospital Information System (HL7/FHIR) Live Feeds',
    status: 'EXPLORATORY',
    summary: 'Replace manual/demo hospital capability and bed updates with verified live integrations.',
  },
  {
    id: 'road-traffic',
    title: 'Licensed Traffic & Self-Hosted Routing Deployment',
    status: 'PLANNED',
    summary: 'Connect production self-hosted OSRM/Valhalla and licensed real-time traffic overlays.',
  },
  {
    id: 'road-notify',
    title: 'Verified SMS / Email / Push Delivery & Contact OTP',
    status: 'PLANNED',
    summary: 'Enable audited external delivery callbacks and genuine contact verification.',
  },
  {
    id: 'road-ai-eval',
    title: 'Formally Evaluated Task-Specific AI Adapters',
    status: 'EXPLORATORY',
    summary: 'Optional model adapters behind existing human-reviewed contracts after formal safety evaluation.',
  },
  {
    id: 'road-rural',
    title: 'Expanded Rural Reachability & Regional Disaster Simulations',
    status: 'EXPLORATORY',
    summary: 'Multi-operator coverage modelling and controlled mass-incident tabletop simulations.',
  },
];
