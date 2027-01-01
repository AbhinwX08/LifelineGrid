import type { WorkspaceType } from '../types/auth';

export interface DemoAccountEntry {
  email: string;
  roleLabel: string;
  organizationHint: string;
  workspace: WorkspaceType;
  additionalWorkspaces?: ReadonlyArray<WorkspaceType>;
  route: string;
  isPrimary?: boolean;
}

/**
 * Returns whether the local demonstration account explorer/quick-fill UI is enabled.
 * Always returns false in production builds unless explicitly overridden for a staging demo.
 * Note: actual authorization is strictly enforced server-side via Argon2 + RBAC + `/auth/demo-mode`.
 */
export function isDemoQuickFillEnabled(
  env: { DEV?: boolean; PROD?: boolean; MODE?: string } = import.meta.env
): boolean {
  if (env.MODE === 'test' || env.DEV === true) return true;
  if (env.PROD === true) return false;
  return false;
}

/**
 * Security boundary: backend seed passwords MUST NEVER be hardcoded into frontend bundles.
 * Demo quick-fill fills only the account email; operators enter the `DEMO_SEED_PASSWORD`
 * configured for their local/demo environment.
 */
export const DEMO_ACCESS_PASSWORD = '';

export const DEMO_ACCOUNTS_CATALOG: ReadonlyArray<DemoAccountEntry> = [
  {
    email: 'patient.kiran@demo.lifeline.test',
    roleLabel: 'Patient / Caller',
    organizationHint: 'Personal Care & Family Portal',
    workspace: 'PATIENT',
    route: '/patient',
    isPrimary: true,
  },
  {
    email: 'patient.meera@demo.lifeline.test',
    roleLabel: 'Patient / Caller (Secondary)',
    organizationHint: 'Personal Care Portal',
    workspace: 'PATIENT',
    route: '/patient',
  },
  {
    email: 'dispatch.maya@demo.lifeline.test',
    roleLabel: 'Senior Dispatcher',
    organizationHint: 'Metro Emergency Dispatch',
    workspace: 'DISPATCHER',
    route: '/dispatcher',
    isPrimary: true,
  },
  {
    email: 'crew.c3@demo.lifeline.test',
    roleLabel: 'Ambulance Crew Lead (AMB-C3)',
    organizationHint: 'Metro EMS Fleet',
    workspace: 'AMBULANCE',
    route: '/ambulance',
    isPrimary: true,
  },
  {
    email: 'provider.admin@demo.lifeline.test',
    roleLabel: 'Ambulance Provider Admin',
    organizationHint: 'Metro EMS Fleet Operations',
    workspace: 'AMBULANCE',
    route: '/ambulance',
  },
  {
    email: 'crew.a1@demo.lifeline.test',
    roleLabel: 'Ambulance Driver-EMT (AMB-A1)',
    organizationHint: 'Metro EMS Fleet',
    workspace: 'AMBULANCE',
    route: '/ambulance',
  },
  {
    email: 'crew.b2@demo.lifeline.test',
    roleLabel: 'Ambulance Paramedic (AMB-B2)',
    organizationHint: 'Metro EMS Fleet',
    workspace: 'AMBULANCE',
    route: '/ambulance',
  },
  {
    email: 'crew.c4@demo.lifeline.test',
    roleLabel: 'Critical Care Nurse (AMB-C4)',
    organizationHint: 'Metro EMS Fleet',
    workspace: 'AMBULANCE',
    route: '/ambulance',
  },
  {
    email: 'ops.horizon@demo.lifeline.test',
    roleLabel: 'Fleet Supervisor',
    organizationHint: 'Horizon Ambulance Services',
    workspace: 'AMBULANCE',
    route: '/ambulance',
  },
  {
    email: 'crew.h2@demo.lifeline.test',
    roleLabel: 'Ambulance Paramedic Lead (AMB-H2)',
    organizationHint: 'Horizon Ambulance Services',
    workspace: 'AMBULANCE',
    route: '/ambulance',
  },
  {
    email: 'crew.h3@demo.lifeline.test',
    roleLabel: 'Ambulance Crew (AMB-H3)',
    organizationHint: 'Horizon Ambulance Services',
    workspace: 'AMBULANCE',
    route: '/ambulance',
  },
  {
    email: 'crew.m4@demo.lifeline.test',
    roleLabel: 'Ambulance Crew (AMB-M4)',
    organizationHint: 'Metro EMS Fleet',
    workspace: 'AMBULANCE',
    route: '/ambulance',
  },
  {
    email: 'crew.u1@demo.lifeline.test',
    roleLabel: 'Ambulance Crew (AMB-U1 · BLS)',
    organizationHint: 'Metro EMS Fleet · Urban Central',
    workspace: 'AMBULANCE',
    route: '/ambulance',
  },
  {
    email: 'crew.u2@demo.lifeline.test',
    roleLabel: 'Ambulance Paramedic (AMB-U2 · ALS)',
    organizationHint: 'Metro EMS Fleet · Urban Central',
    workspace: 'AMBULANCE',
    route: '/ambulance',
  },
  {
    email: 'crew.u3@demo.lifeline.test',
    roleLabel: 'Ambulance Crew Lead (AMB-U3 · ALS)',
    organizationHint: 'Metro EMS Fleet · Urban Central',
    workspace: 'AMBULANCE',
    route: '/ambulance',
  },
  {
    email: 'crew.m5@demo.lifeline.test',
    roleLabel: 'Ambulance Paramedic (AMB-M5)',
    organizationHint: 'Metro EMS Fleet',
    workspace: 'AMBULANCE',
    route: '/ambulance',
  },
  {
    email: 'ed.northgate@demo.lifeline.test',
    roleLabel: 'Hospital ED Coordinator (Northgate)',
    organizationHint: 'Northgate General Hospital (HOSP-NORTH-02)',
    workspace: 'HOSPITAL',
    route: '/hospital/HOSP-NORTH-02',
    isPrimary: true,
  },
  {
    email: 'ed.citycentral@demo.lifeline.test',
    roleLabel: 'Hospital ED Coordinator (City Central)',
    organizationHint: 'City Central Medical Center (HOSP-CITY-01)',
    workspace: 'HOSPITAL',
    route: '/hospital/HOSP-CITY-01',
  },
  {
    email: 'ed.greenfield@demo.lifeline.test',
    roleLabel: 'Hospital ED Coordinator (Greenfield)',
    organizationHint: 'Greenfield Community Health Center (HOSP-GREEN-05)',
    workspace: 'HOSPITAL',
    route: '/hospital/HOSP-GREEN-05',
  },
  {
    email: 'ed.eastvale@demo.lifeline.test',
    roleLabel: 'Hospital Trauma Coordinator (Eastvale)',
    organizationHint: 'Eastvale Trauma Institute (HOSP-EAST-04)',
    workspace: 'HOSPITAL',
    route: '/hospital/HOSP-EAST-04',
  },
  {
    email: 'ed.oakridge@demo.lifeline.test',
    roleLabel: 'Hospital Urgent Care Desk (Oakridge)',
    organizationHint: 'Oakridge Urgent Care Clinic (HOSP-OAK-06)',
    workspace: 'HOSPITAL',
    route: '/hospital/HOSP-OAK-06',
  },
  {
    email: 'hospital.admin@demo.lifeline.test',
    roleLabel: 'Hospital Operations Admin (Riverview)',
    organizationHint: 'Riverview Tertiary Center (HOSP-RIVER-03)',
    workspace: 'HOSPITAL',
    route: '/hospital/HOSP-RIVER-03',
  },
  {
    email: 'ed.riverview@demo.lifeline.test',
    roleLabel: 'Hospital Duty Physician (Riverview)',
    organizationHint: 'Riverview Tertiary Center (HOSP-RIVER-03)',
    workspace: 'HOSPITAL',
    route: '/hospital/HOSP-RIVER-03',
  },
  {
    email: 'clinician.sanjay@demo.lifeline.test',
    roleLabel: 'Emergency Physician',
    organizationHint: 'City Care Hospital',
    workspace: 'CLINICIAN',
    route: '/clinician',
    isPrimary: true,
  },
  {
    email: 'admin@demo.lifeline.test',
    roleLabel: 'Platform Super Admin',
    organizationHint: 'Lifeline Grid Governance',
    workspace: 'ADMIN',
    route: '/admin',
    isPrimary: true,
  },
  {
    email: 'multi.role@demo.lifeline.test',
    roleLabel: 'Multi-Role Coordinator',
    organizationHint: 'Dispatcher + Clinician Workspaces',
    workspace: 'DISPATCHER',
    additionalWorkspaces: ['CLINICIAN'],
    route: '/select-workspace',
  },
];

export function matchesWorkspaceAccount(
  account: DemoAccountEntry,
  workspace: WorkspaceType
): boolean {
  return (
    account.workspace === workspace ||
    Boolean(account.additionalWorkspaces?.includes(workspace))
  );
}
