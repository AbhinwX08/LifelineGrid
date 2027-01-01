import type { DemoAccountEntry } from '../../config/demo-accounts';

export interface RoleVisualConfig {
  key: string;
  badgeLabel: string;
  headline: string;
  description: string;
  mascotSrc: string;
  /** Optional transparent 3D render produced directly from `modelSrc`. Falls back to `mascotSrc`. */
  mascot3dSrc?: string;
  /** Optional GLB 3D model path for on-demand Three.js viewing. */
  modelSrc?: string;
  mascotAlt: string;
  cardBg: string;
  borderActive: string;
  pillBg: string;
  pillText: string;
  ctaBg: string;
  ctaHover: string;
  checkBg: string;
  checkText: string;
  capabilities: ReadonlyArray<string>;
  spanClass: string;
  compact?: boolean;
}

export const ROLE_VISUAL_MAP: Record<string, RoleVisualConfig> = {
  'patient.kiran@demo.lifeline.test': {
    key: 'patient',
    badgeLabel: 'Patient',
    headline: 'Your Care Workspace',
    description: 'View your health overview, track Care Missions, and explore nearby hospitals.',
    mascotSrc: '/images/mascots/patient.webp',
    mascotAlt: '3D stylized illustration of a friendly patient character in a lavender hoodie',
    cardBg: 'linear-gradient(140deg, #f3eefe 0%, #e7defb 100%)',
    borderActive: '#7652c8',
    pillBg: '#ded2fa',
    pillText: '#4c2f96',
    ctaBg: '#50359a',
    ctaHover: '#412980',
    checkBg: '#e1d6fa',
    checkText: '#50359a',
    capabilities: ['Health Overview', 'Care Missions', 'Nearby Hospitals'],
    spanClass: 'sm:col-span-3',
  },
  'dispatch.maya@demo.lifeline.test': {
    key: 'dispatcher',
    badgeLabel: 'Dispatcher',
    headline: 'Coordinate Care Services',
    description: 'Manage emergency requests, verify resources, and coordinate active teams.',
    mascotSrc: '/images/mascots/dispatcher.webp',
    mascotAlt: '3D stylized illustration of a focused dispatcher wearing a headset at a laptop',
    cardBg: 'linear-gradient(140deg, #eaf6f3 0%, #d5ece7 100%)',
    borderActive: '#0f766e',
    pillBg: '#c9e8e1',
    pillText: '#0b534d',
    ctaBg: '#0f6a62',
    ctaHover: '#0b544e',
    checkBg: '#cdebe4',
    checkText: '#0b5e57',
    capabilities: ['Track Missions', 'Assign Resources', 'Monitor Status'],
    spanClass: 'sm:col-span-3',
  },
  'crew.c3@demo.lifeline.test': {
    key: 'ambulance',
    badgeLabel: 'Ambulance Crew',
    headline: 'Be Ready On The Go',
    description: 'Respond to assigned missions and coordinate timely field handovers.',
    mascotSrc: '/images/mascots/ambulance-crew.webp',
    mascotAlt: '3D stylized illustration of an ambulance responder with a miniature ambulance behind',
    cardBg: 'linear-gradient(140deg, #fff4eb 0%, #fce4d1 100%)',
    borderActive: '#d97706',
    pillBg: '#f9d8bc',
    pillText: '#8a3d06',
    ctaBg: '#a84e0a',
    ctaHover: '#a8510d',
    checkBg: '#fbe0c7',
    checkText: '#a04d08',
    capabilities: ['View Assignments', 'Update Status', 'Handover Workflow'],
    spanClass: 'sm:col-span-3',
  },
  'ed.northgate@demo.lifeline.test': {
    key: 'hospital',
    badgeLabel: 'Hospital',
    headline: 'Deliver Better Care',
    description: 'Review incoming referrals, confirm capacity, and coordinate arrivals.',
    mascotSrc: '/images/mascots/hospital.webp',
    mascot3dSrc: '/images/mascots/3d/hospital.webp',
    modelSrc: '/models/mascots/hospital.glb',
    mascotAlt: '3D stylized isometric architectural illustration of a modern white and powder-blue hospital',
    cardBg: 'linear-gradient(140deg, #eef5fd 0%, #d8e9fb 100%)',
    borderActive: '#1d4ed8',
    pillBg: '#c9e0fa',
    pillText: '#173f8f',
    ctaBg: '#1c4d9c',
    ctaHover: '#163d7d',
    checkBg: '#cfe3fb',
    checkText: '#17448f',
    capabilities: ['Incoming Referrals', 'Capacity Checks', 'Arrival Coordination'],
    spanClass: 'sm:col-span-3',
  },
  'clinician.sanjay@demo.lifeline.test': {
    key: 'clinician',
    badgeLabel: 'Clinician',
    headline: 'Provide Expert Care',
    description: 'Review authorized clinical context and support safe care continuity.',
    mascotSrc: '/images/mascots/clinician.webp',
    mascotAlt: '3D stylized illustration of a clinician in a white coat with stethoscope holding a tablet',
    cardBg: 'linear-gradient(140deg, #e8f7f2 0%, #d1eee5 100%)',
    borderActive: '#0f766e',
    pillBg: '#c5e8dc',
    pillText: '#0b5349',
    ctaBg: '#0f6d60',
    ctaHover: '#0b564c',
    checkBg: '#cbece0',
    checkText: '#0c5c50',
    capabilities: ['Clinical Review', 'Assessment Packets', 'Handover Sign-Off'],
    spanClass: 'sm:col-span-3',
  },
  'admin@demo.lifeline.test': {
    key: 'admin',
    badgeLabel: 'Admin',
    headline: 'Manage Platform',
    description: 'Oversee governance, user roles, and audit records.',
    mascotSrc: '/images/mascots/administrator.webp',
    mascotAlt: '3D stylized illustration of a platform administrator holding a tablet beside a violet gear',
    cardBg: 'linear-gradient(140deg, #f1ecfd 0%, #e4dbfa 100%)',
    borderActive: '#6d4bc4',
    pillBg: '#dacffb',
    pillText: '#492b96',
    ctaBg: '#5b3dad',
    ctaHover: '#492f8f',
    checkBg: '#ded4fb',
    checkText: '#4b2f96',
    capabilities: ['User & RBAC Control', 'Audit Log Export', 'Verification Oversight'],
    spanClass: 'sm:col-span-3',
  },
  'multi.role@demo.lifeline.test': {
    key: 'multi-role',
    badgeLabel: 'Multi-Role',
    headline: 'Switch Workspaces',
    description: 'Coordinate across Dispatcher & Clinician roles.',
    mascotSrc: '/images/mascots/multi-role.webp',
    mascotAlt: '3D stylized illustration of a coordinator gesturing between Dispatcher and Clinician workspace icons',
    cardBg: 'linear-gradient(140deg, #eff2fd 0%, #e6e3fa 100%)',
    borderActive: '#6457b8',
    pillBg: '#dad9f9',
    pillText: '#3b327f',
    ctaBg: '#4c419b',
    ctaHover: '#3d3480',
    checkBg: '#e0dffb',
    checkText: '#41378a',
    capabilities: ['Workspace Selector', 'Dispatcher Access', 'Clinician Access'],
    spanClass: 'sm:col-span-2',
    compact: true,
  },
};

export function getRoleVisual(account: DemoAccountEntry): RoleVisualConfig | null {
  return ROLE_VISUAL_MAP[account.email] ?? null;
}
