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
 * Shared local demonstration password used by backend seed scripts (`DEMO_SEED_PASSWORD`).
 * All logins still undergo full server-side Argon2 password verification and RBAC checks.
 */
export const DEMO_ACCESS_PASSWORD = 'LifelineDemo!2026';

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
    email: 'crew.m5@demo.lifeline.test',
    roleLabel: 'Ambulance Paramedic (AMB-M5)',
    organizationHint: 'Metro EMS Fleet',
    workspace: 'AMBULANCE',
    route: '/ambulance',
  },
  {
    email: 'ed.northgate@demo.lifeline.test',
    roleLabel: 'Hospital ED Coordinator',
    organizationHint: 'Northgate General Hospital',
    workspace: 'HOSPITAL',
    route: '/hospital',
    isPrimary: true,
  },
  {
    email: 'hospital.admin@demo.lifeline.test',
    roleLabel: 'Hospital Operations Admin',
    organizationHint: 'Northgate General Hospital',
    workspace: 'HOSPITAL',
    route: '/hospital',
  },
  {
    email: 'ed.riverview@demo.lifeline.test',
    roleLabel: 'Hospital Duty Physician',
    organizationHint: 'Riverview Trauma Center',
    workspace: 'HOSPITAL',
    route: '/hospital',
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
