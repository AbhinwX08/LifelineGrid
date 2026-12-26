import type { UserRole, WorkspaceType } from '../common/types/roles.js';

export type SeededAccountStatus = 'ACTIVE' | 'PENDING_APPROVAL' | 'SUSPENDED';

export interface AuthoritativeDemoAccount {
  email: string;
  displayName: string;
  primaryRole: UserRole;
  workspaces: WorkspaceType[];
  subRole: string | null;
  status: SeededAccountStatus;
  primaryForWorkspace?: WorkspaceType;
}

export const DEFAULT_DEMO_SEED_PASSWORD =
  process.env['DEMO_SEED_PASSWORD'] || 'LifelineDemo!2026';

export const AUTHORITATIVE_DEMO_ACCOUNTS: ReadonlyArray<AuthoritativeDemoAccount> = [
  {
    email: 'patient.kiran@demo.lifeline.test',
    displayName: 'Kiran Desai [DEMO]',
    primaryRole: 'PATIENT',
    workspaces: ['PATIENT'],
    subRole: null,
    status: 'ACTIVE',
    primaryForWorkspace: 'PATIENT',
  },
  {
    email: 'patient.meera@demo.lifeline.test',
    displayName: 'Meera Joshi [DEMO]',
    primaryRole: 'PATIENT',
    workspaces: ['PATIENT'],
    subRole: null,
    status: 'ACTIVE',
  },
  {
    email: 'dispatch.maya@demo.lifeline.test',
    displayName: 'Dispatcher Maya Nair [DEMO]',
    primaryRole: 'DISPATCHER',
    workspaces: ['DISPATCHER'],
    subRole: 'Senior Dispatcher',
    status: 'ACTIVE',
    primaryForWorkspace: 'DISPATCHER',
  },
  {
    email: 'crew.c3@demo.lifeline.test',
    displayName: 'Vikram Verma [DEMO]',
    primaryRole: 'AMBULANCE_CREW',
    workspaces: ['AMBULANCE'],
    subRole: 'Crew Lead',
    status: 'ACTIVE',
    primaryForWorkspace: 'AMBULANCE',
  },
  {
    email: 'provider.admin@demo.lifeline.test',
    displayName: 'Provider Ops Coordinator [DEMO]',
    primaryRole: 'AMBULANCE_CREW',
    workspaces: ['AMBULANCE'],
    subRole: 'Provider Admin',
    status: 'ACTIVE',
  },
  {
    email: 'crew.a1@demo.lifeline.test',
    displayName: 'Ravi Sharma [DEMO]',
    primaryRole: 'AMBULANCE_CREW',
    workspaces: ['AMBULANCE'],
    subRole: 'Driver-EMT',
    status: 'ACTIVE',
  },
  {
    email: 'crew.b2@demo.lifeline.test',
    displayName: 'Sonia Patel [DEMO]',
    primaryRole: 'AMBULANCE_CREW',
    workspaces: ['AMBULANCE'],
    subRole: 'Paramedic',
    status: 'ACTIVE',
  },
  {
    email: 'crew.c4@demo.lifeline.test',
    displayName: 'Anita Menon [DEMO]',
    primaryRole: 'AMBULANCE_CREW',
    workspaces: ['AMBULANCE'],
    subRole: 'Critical Care Nurse',
    status: 'ACTIVE',
  },
  {
    email: 'ops.horizon@demo.lifeline.test',
    displayName: 'Rohan Kulkarni [DEMO]',
    primaryRole: 'AMBULANCE_CREW',
    workspaces: ['AMBULANCE'],
    subRole: 'Fleet Supervisor',
    status: 'ACTIVE',
  },
  {
    email: 'crew.h2@demo.lifeline.test',
    displayName: 'Crew H2 Unit Lead [DEMO]',
    primaryRole: 'AMBULANCE_CREW',
    workspaces: ['AMBULANCE'],
    subRole: 'Paramedic Lead',
    status: 'ACTIVE',
  },
  {
    email: 'crew.h3@demo.lifeline.test',
    displayName: 'Crew H3 Unit Lead [DEMO]',
    primaryRole: 'AMBULANCE_CREW',
    workspaces: ['AMBULANCE'],
    subRole: 'Driver-EMT',
    status: 'ACTIVE',
  },
  {
    email: 'crew.m4@demo.lifeline.test',
    displayName: 'Crew M4 Unit Lead [DEMO]',
    primaryRole: 'AMBULANCE_CREW',
    workspaces: ['AMBULANCE'],
    subRole: 'Crew Lead',
    status: 'ACTIVE',
  },
  {
    email: 'crew.m5@demo.lifeline.test',
    displayName: 'Crew M5 Unit Lead [DEMO]',
    primaryRole: 'AMBULANCE_CREW',
    workspaces: ['AMBULANCE'],
    subRole: 'Paramedic',
    status: 'ACTIVE',
  },
  {
    email: 'ed.northgate@demo.lifeline.test',
    displayName: 'Desk Coordinator Northgate [DEMO]',
    primaryRole: 'HOSPITAL',
    workspaces: ['HOSPITAL'],
    subRole: 'ED Coordinator',
    status: 'ACTIVE',
    primaryForWorkspace: 'HOSPITAL',
  },
  {
    email: 'hospital.admin@demo.lifeline.test',
    displayName: 'Hospital Operations Admin [DEMO]',
    primaryRole: 'HOSPITAL',
    workspaces: ['HOSPITAL'],
    subRole: 'Hospital Admin',
    status: 'ACTIVE',
  },
  {
    email: 'ed.riverview@demo.lifeline.test',
    displayName: 'Dr. Priya Iyer [DEMO]',
    primaryRole: 'HOSPITAL',
    workspaces: ['HOSPITAL'],
    subRole: 'Duty Physician',
    status: 'ACTIVE',
  },
  {
    email: 'clinician.sanjay@demo.lifeline.test',
    displayName: 'Dr. Sanjay Kapoor [DEMO]',
    primaryRole: 'CLINICIAN',
    workspaces: ['CLINICIAN'],
    subRole: 'Emergency Physician',
    status: 'ACTIVE',
    primaryForWorkspace: 'CLINICIAN',
  },
  {
    email: 'admin@demo.lifeline.test',
    displayName: 'Admin Arjun Rao [DEMO]',
    primaryRole: 'ADMIN',
    workspaces: ['ADMIN'],
    subRole: 'Platform Coordinator',
    status: 'ACTIVE',
    primaryForWorkspace: 'ADMIN',
  },
  {
    email: 'multi.role@demo.lifeline.test',
    displayName: 'Multi-Role Coordinator [DEMO]',
    primaryRole: 'DISPATCHER',
    workspaces: ['DISPATCHER', 'CLINICIAN'],
    subRole: 'Senior Coordinator',
    status: 'ACTIVE',
  },
  {
    email: 'pending.user@demo.lifeline.test',
    displayName: 'Pending Verification User [DEMO]',
    primaryRole: 'AMBULANCE_CREW',
    workspaces: ['AMBULANCE'],
    subRole: null,
    status: 'PENDING_APPROVAL',
  },
  {
    email: 'suspended.user@demo.lifeline.test',
    displayName: 'Suspended User [DEMO]',
    primaryRole: 'PATIENT',
    workspaces: ['PATIENT'],
    subRole: null,
    status: 'SUSPENDED',
  },
];
