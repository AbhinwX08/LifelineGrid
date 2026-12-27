export interface WorkspaceShowcaseItem {
  id: string;
  number: string;
  name: string;
  shortTitle: string;
  brand: string;
  subtitle: string;
  description: string;
  modalSummary: string;
  ctaLabel: string;
  ctaTo: string;
  tag: string;
  accentHex: string;
  secondaryHex: string;
  darkSurfaceHex: string;
  borderHex: string;
  capabilities: string[];
  previewLines: string[];
  image: string;
}

/**
 * Generates crisp, high-readability vertical workspace station artwork (300 × 840,
 * matching SkateDeckRail's 0.357 aspect ratio) — zero broken external URLs or stock photos.
 */
function buildDeckPreviewUri(
  number: string,
  title: string,
  brand: string,
  accent: string,
  secondary: string,
  darkSurface: string,
  borderHex: string,
  lines: readonly string[]
): string {
  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  const path =
    'M4,124 C4,42 62,4 150,4 C238,4 296,42 296,124 L296,716 C296,798 238,836 150,836 C62,836 4,798 4,716 Z';

  const bars = lines
    .slice(0, 4)
    .map(
      (line, idx) => `
      <rect x="24" y="${378 + idx * 78}" width="252" height="62" rx="14" fill="rgba(8,15,28,0.62)" stroke="${borderHex}" stroke-opacity="0.88" stroke-width="1.5"/>
      <rect x="38" y="${401 + idx * 78}" width="16" height="16" rx="5" fill="${accent}" fill-opacity="0.24" stroke="${accent}" stroke-opacity="0.72" stroke-width="1.2"/>
      <circle cx="46" cy="${409 + idx * 78}" r="3.2" fill="${secondary}"/>
      <text x="66" y="${415 + idx * 78}" font-family="system-ui,-apple-system,sans-serif" font-size="16.5" font-weight="650" fill="#F3F7FC">${esc(line)}</text>`
    )
    .join('');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 840" width="300" height="840">
    <defs>
      <clipPath id="deck">
        <path d="${path}"/>
      </clipPath>
      <linearGradient id="bg" x1="0" y1="0" x2="0.6" y2="1">
        <stop offset="0%" stop-color="${accent}" stop-opacity="0.34"/>
        <stop offset="28%" stop-color="${darkSurface}"/>
        <stop offset="72%" stop-color="#0A1525"/>
        <stop offset="100%" stop-color="${accent}" stop-opacity="0.36"/>
      </linearGradient>
      <radialGradient id="topGlow" cx="50%" cy="18%" r="48%">
        <stop offset="0%" stop-color="${secondary}" stop-opacity="0.48"/>
        <stop offset="65%" stop-color="${accent}" stop-opacity="0.1"/>
        <stop offset="100%" stop-color="${accent}" stop-opacity="0"/>
      </radialGradient>
      <radialGradient id="botGlow" cx="50%" cy="88%" r="36%">
        <stop offset="0%" stop-color="${accent}" stop-opacity="0.34"/>
        <stop offset="100%" stop-color="${accent}" stop-opacity="0"/>
      </radialGradient>
      <linearGradient id="edge" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${secondary}" stop-opacity="0.92"/>
        <stop offset="48%" stop-color="${borderHex}" stop-opacity="0.72"/>
        <stop offset="100%" stop-color="${accent}" stop-opacity="0.88"/>
      </linearGradient>
    </defs>
    <g clip-path="url(#deck)">
      <rect width="300" height="840" fill="url(#bg)"/>
      <rect width="300" height="840" fill="url(#topGlow)"/>
      <rect width="300" height="840" fill="url(#botGlow)"/>
      <g stroke="${secondary}" stroke-opacity="0.1" stroke-width="1">
        <line x1="0" y1="226" x2="300" y2="226"/>
        <line x1="0" y1="354" x2="300" y2="354"/>
        <line x1="0" y1="696" x2="300" y2="696"/>
      </g>
      <circle cx="150" cy="172" r="56" fill="${accent}" fill-opacity="0.12" stroke="${accent}" stroke-opacity="0.45" stroke-width="1.5"/>
      <circle cx="150" cy="172" r="44" fill="rgba(8,15,28,0.78)" stroke="${secondary}" stroke-width="2.4"/>
      <text x="150" y="185" text-anchor="middle" font-family="ui-monospace,monospace" font-size="38" font-weight="800" fill="${secondary}">${esc(number)}</text>
      <text x="150" y="274" text-anchor="middle" font-family="system-ui,-apple-system,sans-serif" font-size="29" font-weight="750" fill="#F3F7FC" letter-spacing="-0.3">${esc(title)}</text>
      <rect x="34" y="298" width="232" height="32" rx="16" fill="${accent}" fill-opacity="0.2" stroke="${accent}" stroke-opacity="0.65" stroke-width="1.3"/>
      <text x="150" y="319" text-anchor="middle" font-family="ui-monospace,monospace" font-size="11.5" font-weight="700" fill="${secondary}" letter-spacing="1.4">${esc(brand.toUpperCase())}</text>
      ${bars}
      <path d="M46 734 L104 734 L120 704 L142 764 L162 722 L176 734 L254 734" fill="none" stroke="${secondary}" stroke-opacity="0.92" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
      <text x="150" y="794" text-anchor="middle" font-family="ui-monospace,monospace" font-size="11.5" font-weight="700" fill="#BDCCDA" letter-spacing="2.8">LIFELINE GRID</text>
    </g>
    <path d="${path}" fill="none" stroke="url(#edge)" stroke-width="2.4"/>
  </svg>`;

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export const WORKSPACE_SHOWCASE_ITEMS: readonly WorkspaceShowcaseItem[] = [
  {
    id: 'patient',
    number: '01',
    name: 'Patient',
    shortTitle: 'Patient',
    brand: 'Aurora Health',
    subtitle: 'Emergency Assistance & Referral Visibility',
    description:
      'A dedicated space for requesting emergency assistance, sharing essential information and following the progress of an emergency response.',
    modalSummary:
      'The Patient workspace connects authorized callers to structured emergency intake, mission reference tracking, minimal consent-gated profile details, and privacy-preserving family status visibility — while keeping direct 112 / 108 access permanently visible.',
    ctaLabel: 'Explore Patient Workspace',
    ctaTo: '/login?workspace=PATIENT',
    tag: 'Intake',
    accentHex: '#35D6C3',
    secondaryHex: '#55E5D4',
    darkSurfaceHex: '#103A40',
    borderHex: '#287F79',
    capabilities: ['Emergency Intake', 'Referral Tracking', 'Family Coordination'],
    previewLines: ['Emergency Intake', 'Mission Ref ID', 'Hospital Status', 'Family Updates'],
    image: buildDeckPreviewUri('01', 'Patient', 'Aurora Health', '#35D6C3', '#55E5D4', '#103A40', '#287F79', [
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
    brand: 'Sentinel Command',
    subtitle: 'Command, Allocation & Coordination',
    description:
      'A centralized workspace for coordinating emergency missions, ambulance eligibility, hospital referrals and operational progress.',
    modalSummary:
      'The Dispatcher Command Centre puts human dispatchers in control with eligibility-first ambulance recommendations, TRUSTNET readiness verification, District Coverage Guard checks, live mission tracking, and closed-loop hospital referrals.',
    ctaLabel: 'Explore Dispatcher Workspace',
    ctaTo: '/login?workspace=DISPATCHER',
    tag: 'Command',
    accentHex: '#568CFF',
    secondaryHex: '#83ADFF',
    darkSurfaceHex: '#132A4C',
    borderHex: '#365C98',
    capabilities: ['Mission Coordination', 'Ambulance Allocation', 'Hospital Referrals'],
    previewLines: ['Command Map', 'Coverage Guard', 'Eligibility Engine', 'Referral Queue'],
    image: buildDeckPreviewUri('02', 'Dispatcher', 'Sentinel Command', '#568CFF', '#83ADFF', '#132A4C', '#365C98', [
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
    brand: 'FieldOps Neon',
    subtitle: 'Readiness, Missions & Handover',
    description:
      'A focused workspace for ambulance teams to manage readiness, receive mission information, report operational changes and complete structured handovers.',
    modalSummary:
      'Built for field responsiveness: One-Tap Shift Check-In backed by TRUSTNET, active mission transitions, structured clinical packet updates linked directly to authorized clinicians, and unobstructed emergency escalation controls.',
    ctaLabel: 'Explore Ambulance Workspace',
    ctaTo: '/login?workspace=AMBULANCE',
    tag: 'Field Ops',
    accentHex: '#64DDB0',
    secondaryHex: '#A0F0D0',
    darkSurfaceHex: '#103A35',
    borderHex: '#287C65',
    capabilities: ['Shift Check-in', 'Mission Updates', 'Patient Handover'],
    previewLines: ['Shift Readiness', 'Active Mission', 'Clinical Packet', 'Handover Step'],
    image: buildDeckPreviewUri('03', 'Ambulance', 'FieldOps Neon', '#64DDB0', '#A0F0D0', '#103A35', '#287C65', [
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
    brand: 'MedNexus',
    subtitle: 'Incoming Referrals & Emergency Preparation',
    description:
      'A dedicated operational view for receiving referrals, communicating acceptance decisions and preparing for incoming ambulances.',
    modalSummary:
      'Hospital coordinators inspect incoming referral packets through the frosted Hospital Referral Folder (or instant Document List view), track department bed snapshots, and record explicit Accept, Clarify, or Decline decisions with full audit logging.',
    ctaLabel: 'Explore Hospital Workspace',
    ctaTo: '/login?workspace=HOSPITAL',
    tag: 'Receiving',
    accentHex: '#48A8E8',
    secondaryHex: '#8ACDF5',
    darkSurfaceHex: '#122E4B',
    borderHex: '#326A99',
    capabilities: ['Referral Acceptance', 'Emergency Preparation', 'Handover Coordination'],
    previewLines: ['Incoming Queue', 'Referral Folder', 'Bed Capacity', 'Explicit Accept'],
    image: buildDeckPreviewUri('04', 'Hospital', 'MedNexus', '#48A8E8', '#8ACDF5', '#122E4B', '#326A99', [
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
    brand: 'Vitalis Intelligence',
    subtitle: 'Verified Clinical Coordination',
    description:
      'A secure workspace for authorized clinicians to access relevant clinical handover information and participate in coordinated patient-care workflows.',
    modalSummary:
      'Authorized clinicians review versioned crew-submitted referral packets in the Clinical Referral Packet viewer, request clarifications, append immutable care-team notes, and complete formal packet reviews within strict role & org boundaries.',
    ctaLabel: 'Explore Clinician Workspace',
    ctaTo: '/login?workspace=CLINICIAN',
    tag: 'Clinical',
    accentHex: '#A78BFA',
    secondaryHex: '#C4B5FD',
    darkSurfaceHex: '#282044',
    borderHex: '#69539F',
    capabilities: ['Clinician Verification', 'Clinical Handover', 'Authorized Case Access'],
    previewLines: ['Packet Review', 'Care-Team Notes', 'Clarifications', 'Audit Provenance'],
    image: buildDeckPreviewUri('05', 'Clinician', 'Vitalis Intelligence', '#A78BFA', '#C4B5FD', '#282044', '#69539F', [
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
    brand: 'Nexus Command',
    subtitle: 'Governance, Verification & Oversight',
    description:
      'A governance workspace for managing participating organizations, verification processes, TRUSTNET oversight and platform operations.',
    modalSummary:
      'Administrators govern organization verification lifecycles, inspect TRUSTNET evidence passports, review append-only audit logs with redacted CSV export, monitor service health honestly, and track platform analytics across the demo ecosystem.',
    ctaLabel: 'Explore Admin Workspace',
    ctaTo: '/login?workspace=ADMIN',
    tag: 'Governance',
    accentHex: '#75D2B6',
    secondaryHex: '#A5E9D4',
    darkSurfaceHex: '#123832',
    borderHex: '#397B68',
    capabilities: ['Organization Governance', 'TRUSTNET Oversight', 'Audit & Analytics'],
    previewLines: ['Org Verification', 'TRUSTNET Logs', 'Service Health', 'Audit Export'],
    image: buildDeckPreviewUri('06', 'Admin', 'Nexus Command', '#75D2B6', '#A5E9D4', '#123832', '#397B68', [
      'Org Verification',
      'RBAC Matrix',
      'Service Health',
      'Audit Export',
    ]),
  },
];
