export type FaqCategory =
  | 'GENERAL'
  | 'PATIENTS'
  | 'FAMILIES'
  | 'AMBULANCE'
  | 'HOSPITALS'
  | 'CLINICIANS'
  | 'ALLOCATORS'
  | 'PRIVACY_SECURITY'
  | 'LIMITATIONS'
  | 'WORKFLOWS';

export interface FaqEntry {
  id: string;
  question: string;
  variations: string[];
  keywords: string[];
  answer: string;
  category: FaqCategory;
  lastReviewed: string;
  publicationStatus: 'PUBLISHED';
  followUpId?: string;
  /** Developer traceability reference only — not exposed prominently in end-user UI. */
  sourceDoc: string;
}

/**
 * Deliberately simple, hardcoded, source-backed FAQ entries derived strictly from
 * verified LifelineGrid documentation and repository implementation files.
 * Never claims unconfigured external integrations or clinical validation.
 */
export const LIFELINE_FAQ_ENTRIES: FaqEntry[] = [
  {
    id: 'what-is-lifelinegrid',
    question: 'What is LifelineGrid?',
    variations: ['what is lifeline grid', 'tell me about lifelinegrid', 'explain lifelinegrid'],
    keywords: ['lifelinegrid', 'platform', 'overview', 'about'],
    answer:
      'LifelineGrid is a software engineering prototype for emergency response coordination. It connects patients, dispatchers, ambulance crews, hospitals, clinicians, and administrators around one auditable Care Mission record.',
    category: 'GENERAL', lastReviewed: '2026-12-27', publicationStatus: 'PUBLISHED',
    followUpId: 'replaces-emergency-services',
    sourceDoc: 'README.md',
  },
  {
    id: 'problem-solved',
    question: 'What problem does LifelineGrid aim to solve?',
    variations: ['why lifelinegrid', 'what problem does it solve', 'purpose of lifelinegrid'],
    keywords: ['problem', 'solve', 'purpose', 'vision', 'why'],
    answer:
      'Conventional emergency coordination often relies on proximity alone and fragmented phone updates. LifelineGrid verifies eligibility and readiness before ranking ambulances, tracks district reserve coverage, and requires explicit receiving-hospital acceptance for referrals.',
    category: 'GENERAL', lastReviewed: '2026-12-27', publicationStatus: 'PUBLISHED',
    followUpId: 'ambulance-coordination',
    sourceDoc: 'README.md',
  },
  {
    id: 'who-can-use',
    question: 'Who can use LifelineGrid?',
    variations: ['who uses lifelinegrid', 'what are the user roles', 'which workspaces exist'],
    keywords: ['who', 'users', 'roles', 'workspaces', 'dashboards'],
    answer:
      'LifelineGrid provides six separate role-based workspaces: Patient (/patient), Dispatcher (/dispatcher), Ambulance Crew (/ambulance), Hospital (/hospital), Clinician (/clinician), and Admin (/admin), plus public pages such as intake (/intake) and family status (/family-status).',
    category: 'GENERAL', lastReviewed: '2026-12-27', publicationStatus: 'PUBLISHED',
    followUpId: 'emergency-request-start',
    sourceDoc: 'README.md',
  },
  {
    id: 'emergency-request-start',
    question: 'How does an emergency request begin?',
    variations: ['how to request an ambulance', 'how do i start an emergency request', 'how intake works'],
    keywords: ['begin', 'start', 'intake', 'request', 'submit', 'emergency'],
    answer:
      'An emergency request can be initiated through the public rapid intake page (/intake) without forcing account creation, or by authenticated users inside the Patient or Dispatcher workflows. Every submission generates an auditable Care Mission record.',
    category: 'PATIENTS', lastReviewed: '2026-12-27', publicationStatus: 'PUBLISHED',
    followUpId: 'care-mission-id',
    sourceDoc: 'README.md',
  },
  {
    id: 'care-mission-id',
    question: 'What is a Care Mission ID?',
    variations: ['what is mission id', 'what is a care mission', 'explain care mission'],
    keywords: ['care', 'mission', 'id', 'code', 'orchestrator'],
    answer:
      'A Care Mission is the central database-backed record that links a single emergency across all connected organizations—tracking status transitions, append-only mission events, ambulance assignments, routes, referrals, and handover acknowledgements.',
    category: 'WORKFLOWS', lastReviewed: '2026-12-27', publicationStatus: 'PUBLISHED',
    followUpId: 'hospital-referral',
    sourceDoc: 'README.md',
  },
  {
    id: 'ambulance-coordination',
    question: 'How does ambulance coordination work?',
    variations: ['how are ambulances allocated', 'how does ambulance selection work', 'how dispatch works'],
    keywords: ['ambulance', 'allocation', 'dispatch', 'eligibility', 'coverage'],
    answer:
      'The eligibility-first recommendation engine checks mandatory eligibility and TRUSTNET readiness before ranking units—a short ETA never rescues an ineligible or suspended ambulance. District Coverage Guard also warns dispatchers when assigning a unit would deplete local reserves.',
    category: 'AMBULANCE', lastReviewed: '2026-12-27', publicationStatus: 'PUBLISHED',
    followUpId: 'track-ambulance',
    sourceDoc: 'README.md',
  },
  {
    id: 'hospital-selection',
    question: 'How does hospital selection work?',
    variations: ['how are hospitals ranked', 'how does hospital matching work'],
    keywords: ['hospital', 'selection', 'matching', 'ranking', 'suitability'],
    answer:
      'Hospital selection evaluates documented facility capabilities and eligibility first, then ranks eligible hospitals deterministically using suitability, capacity freshness, and estimated travel factors—never distance or cost alone. Final decisions remain subject to human review.',
    category: 'HOSPITALS', lastReviewed: '2026-12-27', publicationStatus: 'PUBLISHED',
    followUpId: 'hospital-referral',
    sourceDoc: 'backend/src/modules/referrals/hospital-matching.service.ts',
  },
  {
    id: 'hospital-referral',
    question: 'What is a hospital referral?',
    variations: ['explain hospital referral', 'how do referrals work'],
    keywords: ['referral', 'packet', 'transfer', 'token'],
    answer:
      'A hospital referral is a structured, auditable request sent to a receiving hospital for a Care Mission. It tracks explicit states including PENDING, ACCEPTED, DECLINED, NEEDS_CLARIFICATION, CAPACITY_UNCONFIRMED, and CANCELLED, plus versioned care offers and referral tokens.',
    category: 'HOSPITALS', lastReviewed: '2026-12-27', publicationStatus: 'PUBLISHED',
    followUpId: 'hospital-acceptance',
    sourceDoc: 'README.md',
  },
  {
    id: 'hospital-acceptance',
    question: 'How does hospital acceptance work?',
    variations: ['how do hospitals accept a referral', 'can a hospital decline'],
    keywords: ['accept', 'acceptance', 'decline', 'confirm', 'receiving'],
    answer:
      'A referral is not complete until an authorized hospital user explicitly accepts or declines it. Declines require structured reasons, and destination changes are guarded and audited rather than happening silently.',
    category: 'HOSPITALS', lastReviewed: '2026-12-27', publicationStatus: 'PUBLISHED',
    followUpId: 'clinician-role',
    sourceDoc: 'README.md',
  },
  {
    id: 'clinician-role',
    question: 'What is the role of a clinician?',
    variations: ['what does a clinician do', 'clinician workspace responsibilities'],
    keywords: ['clinician', 'doctor', 'handover', 'review'],
    answer:
      'Clinicians use the /clinician workspace to review scoped referral packets, author clinical notes, request clarification, and complete auditable handover acknowledgements. The platform coordinates workflow states and does not provide automated medical diagnoses.',
    category: 'CLINICIANS', lastReviewed: '2026-12-27', publicationStatus: 'PUBLISHED',
    followUpId: 'allocator-role',
    sourceDoc: 'README.md',
  },
  {
    id: 'allocator-role',
    question: 'What is the role of a dispatcher or allocator?',
    variations: ['what is the role of an allocator', 'what does a dispatcher do'],
    keywords: ['allocator', 'dispatcher', 'command', 'centre'],
    answer:
      'Dispatchers operate the Tricity Command Centre (/dispatcher) to triage the mission queue, review eligibility-first ambulance recommendations, check District Coverage Guard warnings, coordinate referrals and manual traffic assistance, and monitor escalations.',
    category: 'ALLOCATORS', lastReviewed: '2026-12-27', publicationStatus: 'PUBLISHED',
    followUpId: 'track-ambulance',
    sourceDoc: 'README.md',
  },
  {
    id: 'track-ambulance',
    question: 'Can users track an ambulance?',
    variations: ['can i track the ambulance', 'is gps tracking live', 'family status tracking'],
    keywords: ['track', 'tracking', 'gps', 'location', 'eta', 'family'],
    answer:
      'Authorized staff see ambulance positions with explicit freshness and provenance labels, and families can view scoped updates via revocable tokens at /family-status. In this prototype environment, GPS coordinates and fallback ETAs are simulated and clearly labelled—they are not live vehicle telemetry.',
    category: 'FAMILIES', lastReviewed: '2026-12-27', publicationStatus: 'PUBLISHED',
    followUpId: 'current-limitations',
    sourceDoc: 'README.md',
  },
  {
    id: 'poor-connectivity',
    question: 'What happens when internet connectivity is poor?',
    variations: ['does it work offline', 'what happens offline', 'low connectivity support'],
    keywords: ['offline', 'connectivity', 'rural', 'poor', 'internet', 'network', 'draft'],
    answer:
      'When a submission fails during poor connectivity, LifelineGrid saves a local draft on the device (stripping sensitive keys and keeping server mission IDs blank until confirmed) and preserves the idempotency key for safe retry. Online-authoritative actions like accepting referrals or reserving beds are never blindly replayed offline. Call 112 directly in a real emergency.',
    category: 'WORKFLOWS', lastReviewed: '2026-12-27', publicationStatus: 'PUBLISHED',
    followUpId: 'replaces-emergency-services',
    sourceDoc: 'frontend/src/utils/offline-drafts.ts',
  },
  {
    id: 'uses-ai',
    question: 'Does LifelineGrid use AI?',
    variations: ['is there ai in lifelinegrid', 'is this chatbot ai', 'does it use llm'],
    keywords: ['ai', 'llm', 'chatbot', 'machine', 'learning', 'automated'],
    answer:
      'Core LifelineGrid workflows—eligibility filtering, hospital ranking, mission viability monitoring, and this FAQ chatbot—use deterministic, auditable rules rather than autonomous AI decisions. This chatbot only matches predefined questions to documented project answers and does not call any external AI or LLM service.',
    category: 'PRIVACY_SECURITY', lastReviewed: '2026-12-27', publicationStatus: 'PUBLISHED',
    followUpId: 'current-limitations',
    sourceDoc: 'README.md',
  },
  {
    id: 'information-displayed',
    question: 'What information does LifelineGrid display?',
    variations: ['what data does lifelinegrid show', 'what metrics are shown'],
    keywords: ['display', 'show', 'information', 'data', 'trustnet', 'synthetic'],
    answer:
      'LifelineGrid displays role-scoped mission timelines, TRUSTNET 5-state evidence readiness (VERIFIED_CURRENT, REPORTED, STALE, UNKNOWN, SUSPENDED), fleet coverage views, route/ETA provenance, hospital capability status, and audit logs. Demonstration records, simulated telemetry, and optional external map geometry are labelled separately.',
    category: 'PRIVACY_SECURITY', lastReviewed: '2026-12-27', publicationStatus: 'PUBLISHED',
    followUpId: 'current-limitations',
    sourceDoc: 'README.md',
  },
  {
    id: 'replaces-emergency-services',
    question: 'Does LifelineGrid replace emergency services?',
    variations: ['should i call 112', 'is lifelinegrid a real ambulance service', 'does it replace 108'],
    keywords: ['replace', '112', '108', 'emergency', 'services', 'official'],
    answer:
      'No. LifelineGrid is a software engineering prototype and supervised synthetic pilot platform. It complements—and does NOT replace—official emergency services such as India’s 112 and 108. It is not approved for live clinical or emergency dispatch operations.',
    category: 'GENERAL', lastReviewed: '2026-12-27', publicationStatus: 'PUBLISHED',
    sourceDoc: 'README.md',
  },
  {
    id: 'current-limitations',
    question: 'What are the current limitations of the project?',
    variations: ['limitations', 'what is not implemented yet', 'what is simulated'],
    keywords: ['limitations', 'limits', 'prototype', 'simulated', 'traffic', 'live'],
    answer:
      'Current limitations include: synthetic demonstration data and simulated GPS/telemetry, no live licensed traffic feed or direct traffic-signal control (traffic coordination is manual logging only), unconfigured external routing falls back to Haversine straight-line estimates, and optional external SMS/email providers require separate configuration. It is not clinically certified.',
    category: 'LIMITATIONS', lastReviewed: '2026-12-27', publicationStatus: 'PUBLISHED',
    sourceDoc: 'docs/architecture/system-architecture.md',
  },
  {
    id: 'rural-workflows',
    question: 'Does LifelineGrid support rural emergency workflows?',
    variations: ['rural support', 'rural emergency', 'phone assisted intake'],
    keywords: ['rural', 'phone', 'assisted', 'landmark', 'low'],
    answer:
      'Yes, prototype foundations support landmark-based incident descriptions, phone-reported intake drafts, idempotent offline-sync reconciliation endpoints, and strict stale-GPS guards so delayed updates never overwrite newer accepted positions.',
    category: 'WORKFLOWS', lastReviewed: '2026-12-27', publicationStatus: 'PUBLISHED',
    followUpId: 'poor-connectivity',
    sourceDoc: 'backend/src/modules/missions/offline-sync.routes.ts',
  },
];
