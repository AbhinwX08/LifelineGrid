export interface WorkspaceShowcaseItem {
  id: string;
  number: string;
  name: string;
  shortTitle: string;
  subtitle: string;
  description: string;
  modalSummary: string;
  ctaLabel: string;
  ctaTo: string;
  tag: string;
  accentHex: string;
  secondaryHex: string;
  capabilities: string[];
  previewLines: string[];
  image: string;
}

/**
 * Generates crisp, self-contained vertical workspace preview artwork (238 × 1000)
 * matching SkateDeckRail's 0.238 aspect ratio — zero broken external URLs or stock photos.
 */
function buildDeckPreviewUri(
  number: string,
  title: string,
  tag: string,
  accent: string,
  secondary: string,
  lines: readonly string[]
): string {
  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  const bars = lines
    .slice(0, 4)
    .map(
      (line, idx) => `
      <rect x="26" y="${430 + idx * 84}" width="186" height="62" rx="12" fill="rgba(16,28,44,0.72)" stroke="${accent}" stroke-opacity="0.45" stroke-width="1.5"/>
      <rect x="38" y="${448 + idx * 84}" width="44" height="5" rx="2.5" fill="${accent}" fill-opacity="0.85"/>
      <text x="38" y="${474 + idx * 84}" font-family="system-ui,sans-serif" font-size="14" font-weight="700" fill="#eef7fc">${esc(line)}</text>`
    )
    .join('');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 238 1000" width="238" height="1000">
    <defs>
      <clipPath id="deck">
        <path d="M3,150 C3,46 53,4 119,4 C185,4 235,46 235,150 L235,850 C235,954 185,996 119,996 C53,996 3,954 3,850 Z"/>
      </clipPath>
      <linearGradient id="bg" x1="0" y1="0" x2="0.8" y2="1">
        <stop offset="0%" stop-color="${secondary}"/>
        <stop offset="48%" stop-color="#101c2c"/>
        <stop offset="100%" stop-color="${accent}" stop-opacity="0.48"/>
      </linearGradient>
      <radialGradient id="glow" cx="50%" cy="28%" r="45%">
        <stop offset="0%" stop-color="${accent}" stop-opacity="0.52"/>
        <stop offset="100%" stop-color="${accent}" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <g clip-path="url(#deck)">
      <rect width="238" height="1000" fill="url(#bg)"/>
      <rect width="238" height="1000" fill="url(#glow)"/>
      <g stroke="${accent}" stroke-opacity="0.14" stroke-width="1">
        <line x1="0" y1="210" x2="238" y2="210"/>
        <line x1="0" y1="360" x2="238" y2="360"/>
        <line x1="0" y1="810" x2="238" y2="810"/>
        <line x1="59" y1="0" x2="59" y2="1000"/>
        <line x1="179" y1="0" x2="179" y2="1000"/>
      </g>
      <circle cx="119" cy="186" r="56" fill="rgba(16,28,44,0.72)" stroke="${accent}" stroke-width="2.5"/>
      <text x="119" y="198" text-anchor="middle" font-family="monospace" font-size="38" font-weight="800" fill="${accent}">${esc(number)}</text>
      <text x="119" y="290" text-anchor="middle" font-family="system-ui,sans-serif" font-size="23" font-weight="800" fill="#ffffff" letter-spacing="0.5">${esc(title)}</text>
      <rect x="34" y="314" width="170" height="28" rx="14" fill="${accent}" fill-opacity="0.22" stroke="${accent}" stroke-opacity="0.65" stroke-width="1.2"/>
      <text x="119" y="333" text-anchor="middle" font-family="monospace" font-size="11" font-weight="700" fill="#ddf5f1" letter-spacing="1.2">${esc(tag.toUpperCase())}</text>
      ${bars}
      <path d="M52 848 L88 848 L102 818 L120 874 L134 838 L148 848 L186 848" fill="none" stroke="${accent}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
      <text x="119" y="922" text-anchor="middle" font-family="monospace" font-size="11" font-weight="700" fill="#b8c8d6" letter-spacing="2.4">LIFELINE GRID</text>
    </g>
    <path d="M3,150 C3,46 53,4 119,4 C185,4 235,46 235,150 L235,850 C235,954 185,996 119,996 C53,996 3,954 3,850 Z" fill="none" stroke="${accent}" stroke-opacity="0.58" stroke-width="2"/>
  </svg>`;

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export const WORKSPACE_SHOWCASE_ITEMS: readonly WorkspaceShowcaseItem[] = [
  {
    id: 'patient',
    number: '01',
    name: 'Patient',
    shortTitle: 'Patient',
    subtitle: 'Emergency Assistance & Referral Visibility',
    description:
      'A dedicated space for requesting emergency assistance, sharing essential information and following the progress of an emergency response.',
    modalSummary:
      'The Patient workspace connects authorized callers to structured emergency intake, mission reference tracking, minimal consent-gated profile details, and privacy-preserving family status visibility — while keeping direct 112 / 108 access permanently visible.',
    ctaLabel: 'Explore Patient Workspace',
    ctaTo: '/login?workspace=PATIENT',
    tag: 'Intake',
    accentHex: '#23c7b7',
    secondaryHex: '#0d3142',
    capabilities: ['Emergency Intake', 'Referral Tracking', 'Family Coordination'],
    previewLines: ['Emergency Intake', 'Mission Ref ID', 'Hospital Status', 'Family Updates'],
    image: buildDeckPreviewUri('01', 'Patient', 'Emergency Care', '#23c7b7', '#0d3142', [
      'Emergency Intake',
      'Referral Tracking',
      'Family Status',
      '112 / 108 Access',
    ]),
  },
  {
    id: 'dispatcher',
    number: '02',
    name: 'Dispatcher',
    shortTitle: 'Dispatcher',
    subtitle: 'Command, Allocation & Coordination',
    description:
      'A centralized workspace for coordinating emergency missions, ambulance eligibility, hospital referrals and operational progress.',
    modalSummary:
      'The Dispatcher Command Centre puts human dispatchers in control with eligibility-first ambulance recommendations, TRUSTNET readiness verification, District Coverage Guard checks, live mission tracking, and closed-loop hospital referrals.',
    ctaLabel: 'Explore Dispatcher Workspace',
    ctaTo: '/login?workspace=DISPATCHER',
    tag: 'Command',
    accentHex: '#27e8f2',
    secondaryHex: '#10243d',
    capabilities: ['Mission Coordination', 'Ambulance Allocation', 'Hospital Referrals'],
    previewLines: ['Command Map', 'Coverage Guard', 'Eligibility Engine', 'Referral Queue'],
    image: buildDeckPreviewUri('02', 'Dispatcher', 'Command Center', '#27e8f2', '#10243d', [
      'Active Incidents',
      'Eligibility Match',
      'Coverage Guard',
      'Hospital Capacity',
    ]),
  },
  {
    id: 'ambulance',
    number: '03',
    name: 'Ambulance Crew',
    shortTitle: 'Crew',
    subtitle: 'Readiness, Missions & Handover',
    description:
      'A focused workspace for ambulance teams to manage readiness, receive mission information, report operational changes and complete structured handovers.',
    modalSummary:
      'Built for field responsiveness: One-Tap Shift Check-In backed by TRUSTNET, active mission transitions, structured clinical packet updates linked directly to authorized clinicians, and unobstructed emergency escalation controls.',
    ctaLabel: 'Explore Ambulance Workspace',
    ctaTo: '/login?workspace=AMBULANCE',
    tag: 'Field Ops',
    accentHex: '#00c99a',
    secondaryHex: '#0a2d34',
    capabilities: ['Shift Check-in', 'Mission Updates', 'Patient Handover'],
    previewLines: ['Shift Readiness', 'Active Mission', 'Clinical Packet', 'Handover Step'],
    image: buildDeckPreviewUri('03', 'Ambulance', 'Field Ops', '#00c99a', '#0a2d34', [
      'TRUSTNET Check-In',
      'Mission Timeline',
      'Crew Escalation',
      'Handover Preview',
    ]),
  },
  {
    id: 'hospital',
    number: '04',
    name: 'Hospital',
    shortTitle: 'Hospital',
    subtitle: 'Incoming Referrals & Emergency Preparation',
    description:
      'A dedicated operational view for receiving referrals, communicating acceptance decisions and preparing for incoming ambulances.',
    modalSummary:
      'Hospital coordinators inspect incoming referral packets through the frosted Hospital Referral Folder (or instant Document List view), track department bed snapshots, and record explicit Accept, Clarify, or Decline decisions with full audit logging.',
    ctaLabel: 'Explore Hospital Workspace',
    ctaTo: '/login?workspace=HOSPITAL',
    tag: 'Receiving',
    accentHex: '#38bdf8',
    secondaryHex: '#102944',
    capabilities: ['Referral Acceptance', 'Emergency Preparation', 'Handover Coordination'],
    previewLines: ['Incoming Queue', 'Referral Folder', 'Bed Capacity', 'Explicit Accept'],
    image: buildDeckPreviewUri('04', 'Hospital', 'Emergency Prep', '#38bdf8', '#102944', [
      'Incoming Referrals',
      'Referral Folder',
      'ED Bed Snapshots',
      'Handover Confirm',
    ]),
  },
  {
    id: 'clinician',
    number: '05',
    name: 'Clinician',
    shortTitle: 'Clinician',
    subtitle: 'Verified Clinical Coordination',
    description:
      'A secure workspace for authorized clinicians to access relevant clinical handover information and participate in coordinated patient-care workflows.',
    modalSummary:
      'Authorized clinicians review versioned crew-submitted referral packets in the Clinical Referral Packet viewer, request clarifications, append immutable care-team notes, and complete formal packet reviews within strict role & org boundaries.',
    ctaLabel: 'Explore Clinician Workspace',
    ctaTo: '/login?workspace=CLINICIAN',
    tag: 'Clinical',
    accentHex: '#00a99d',
    secondaryHex: '#162447',
    capabilities: ['Clinician Verification', 'Clinical Handover', 'Authorized Case Access'],
    previewLines: ['Packet Review', 'Care-Team Notes', 'Clarifications', 'Audit Provenance'],
    image: buildDeckPreviewUri('05', 'Clinician', 'Clinical Review', '#00a99d', '#162447', [
      'Packet Folder',
      'Review Outcome',
      'Clarification Log',
      'VITALIS Check',
    ]),
  },
  {
    id: 'admin',
    number: '06',
    name: 'Administration',
    shortTitle: 'Admin',
    subtitle: 'Governance, Verification & Oversight',
    description:
      'A governance workspace for managing participating organizations, verification processes, TRUSTNET oversight and platform operations.',
    modalSummary:
      'Administrators govern organization verification lifecycles, inspect TRUSTNET evidence passports, review append-only audit logs with redacted CSV export, monitor service health honestly, and track platform analytics across the demo ecosystem.',
    ctaLabel: 'Explore Admin Workspace',
    ctaTo: '/login?workspace=ADMIN',
    tag: 'Governance',
    accentHex: '#7dd3fc',
    secondaryHex: '#172a40',
    capabilities: ['Organization Governance', 'TRUSTNET Oversight', 'Audit & Analytics'],
    previewLines: ['Org Verification', 'TRUSTNET Logs', 'Service Health', 'Audit Export'],
    image: buildDeckPreviewUri('06', 'Admin', 'Governance', '#7dd3fc', '#172a40', [
      'Org Verification',
      'RBAC Matrix',
      'Service Health',
      'Audit Export',
    ]),
  },
];
