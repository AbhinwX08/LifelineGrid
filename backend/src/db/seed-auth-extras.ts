import type { DatabaseClient } from '../config/database.js';
import { hashPassword } from '../common/security/password.js';
import { deterministicUuid, SEED_IDS, SIM_CLOCK } from './seed-ids.js';
import { resolveDemoSeedPassword } from './seed-credentials.js';

/**
 * Supplements Prompt 02 seeds with complete Prompt 03 role granularity,
 * sub-roles, jurisdiction scopes, hospital/provider admin accounts,
 * a multi-workspace user (to demonstrate workspace selector),
 * and pending/suspended accounts (for auth lifecycle testing).
 */
export async function seedAuthWorkspaces(tx: DatabaseClient): Promise<void> {
  const demoPasswordHash = await hashPassword(resolveDemoSeedPassword());

  // 1. Complete granular dot-notation permission catalogue
  const extraPermissions = [
    ['users.read.self', 'identity', 'Read own profile'],
    ['users.update.self', 'identity', 'Update own profile'],
    ['users.manage.organization', 'identity', 'Manage members inside own organization'],
    ['users.manage.platform', 'identity', 'Manage platform users and invitations'],
    ['missions.create.own', 'patient', 'Submit own emergency request'],
    ['missions.read.own', 'patient', 'Read own Care Missions'],
    ['missions.read.assigned', 'ambulance', 'Read assigned mission details'],
    ['missions.read.jurisdiction', 'dispatcher', 'Read missions within authorized jurisdiction'],
    ['missions.manage.jurisdiction', 'dispatcher', 'Manage mission workflow within jurisdiction'],
    ['resources.read.jurisdiction', 'dispatcher', 'Read resources within jurisdiction'],
    ['resources.recommend', 'dispatcher', 'Run eligibility-first recommendation evaluations'],
    ['assignments.create', 'dispatcher', 'Create human-authorised assignments'],
    ['assignments.override', 'dispatcher', 'Override recommendation with mandatory reason'],
    ['referrals.monitor', 'dispatcher', 'Monitor mission referral chains'],
    ['assignments.read.organization', 'ambulance', 'Read organization assignments'],
    ['assignments.accept', 'ambulance', 'Accept incoming ambulance assignment'],
    ['assignments.decline', 'ambulance', 'Decline incoming ambulance assignment with reason'],
    ['fleet.read.organization', 'ambulance', 'Read own organization fleet'],
    ['fleet.manage.organization', 'ambulance', 'Manage own organization fleet (provider admin/manager)'],
    ['readiness.update', 'ambulance', 'Update ambulance readiness and checklists'],
    ['mission.status.update', 'ambulance', 'Update active mission journey status'],
    ['referrals.read.received', 'hospital', 'Read referrals addressed to own facility'],
    ['referrals.accept', 'hospital', 'Accept referral packet version'],
    ['referrals.decline', 'hospital', 'Decline referral with structured reason'],
    ['referrals.clarify', 'hospital', 'Request clarification on referral'],
    ['facility.availability.update', 'hospital', 'Update own facility availability observations'],
    ['handover.acknowledge', 'hospital', 'Acknowledge patient handover at facility'],
    ['referral.read.authorized', 'clinician', 'Read authorized mission referrals'],
    ['referral.create', 'clinician', 'Create referral packet'],
    ['referral.update.own', 'clinician', 'Update/version own referral packet'],
    ['referral.submit', 'clinician', 'Submit referral packet for receiving hospital'],
    ['referral.review', 'clinician', 'Review referral packet versions'],
    ['organizations.manage', 'admin', 'Manage organizations and registrations'],
    ['policies.manage', 'admin', 'Manage TRUSTNET and decline policies'],
    ['service_zones.manage', 'admin', 'Manage service zones'],
    ['verification.manage', 'admin', 'Oversee resource verification states'],
    ['audit.read', 'admin', 'Read immutable audit logs'],
    ['integrations.manage', 'admin', 'Manage external integrations'],
    ['admin.overview.read', 'admin', 'Read admin governance overview metrics and alerts'],
    ['admin.verifications.manage', 'admin', 'Review, verify, reject, suspend, or reinstate organizations'],
    ['admin.trustnet.review', 'admin', 'Oversee TRUSTNET evidence records'],
    ['admin.audit.read', 'admin', 'Search and inspect append-only audit records'],
    ['admin.audit.export', 'admin', 'Export redacted CSV audit reports'],
    ['admin.analytics.read', 'admin', 'Read factual operational performance analytics'],
    ['admin.services.read', 'admin', 'Read service and provider health status'],
    ['admin.incidents.manage', 'admin', 'Acknowledge, assign, and resolve operational incidents'],
  ] as const;

  for (const [code, domain, desc] of extraPermissions) {
    await tx.query(
      `INSERT INTO permissions (id, code, domain, description)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (code) DO NOTHING`,
      [deterministicUuid(`perm:${code}`), code, domain, desc]
    );
  }

  const roleGrantMap: Record<string, string[]> = {
    PATIENT: ['users.read.self', 'users.update.self', 'missions.create.own', 'missions.read.own'],
    DISPATCHER: [
      'users.read.self', 'users.update.self',
      'missions.read.jurisdiction', 'missions.manage.jurisdiction',
      'resources.read.jurisdiction', 'resources.recommend',
      'assignments.create', 'assignments.override', 'referrals.monitor',
    ],
    AMBULANCE_CREW: [
      'users.read.self', 'users.update.self',
      'missions.read.assigned', 'assignments.read.organization',
      'assignments.accept', 'assignments.decline',
      'fleet.read.organization', 'readiness.update', 'mission.status.update',
    ],
    HOSPITAL: [
      'users.read.self', 'users.update.self',
      'referrals.read.received', 'referrals.accept', 'referrals.decline', 'referrals.clarify',
      'facility.availability.update', 'handover.acknowledge',
    ],
    CLINICIAN: [
      'users.read.self', 'users.update.self',
      'referral.read.authorized', 'referral.create', 'referral.update.own',
      'referral.submit', 'referral.review',
    ],
    ADMIN: [
      'users.read.self', 'users.update.self', 'users.manage.organization', 'users.manage.platform',
      'organizations.manage', 'policies.manage', 'service_zones.manage',
      'verification.manage', 'audit.read', 'integrations.manage',
      'admin.overview.read', 'admin.verifications.manage', 'admin.trustnet.review',
      'admin.audit.read', 'admin.audit.export', 'admin.analytics.read',
      'admin.services.read', 'admin.incidents.manage',
      // Deliberately NO unrestricted clinical referral.read.authorized without break-glass!
    ],
  };

  for (const [roleCode, codes] of Object.entries(roleGrantMap)) {
    for (const code of codes) {
      await tx.query(
        `INSERT INTO role_permissions (role_id, permission_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
        [deterministicUuid(`role:${roleCode}`), deterministicUuid(`perm:${code}`)]
      );
    }
  }

  // 2. Backfill jurisdiction_codes for dispatcher & sub_roles for existing accounts
  await tx.query(
    `UPDATE user_roles SET jurisdiction_codes = ARRAY['IN-DEMO-01']
     WHERE user_id = $1 AND role_id = $2`,
    [SEED_IDS.userDispatcher, deterministicUuid('role:DISPATCHER')]
  );
  await tx.query(
    `UPDATE organization_memberships SET sub_role = 'CREW_MEMBER'
     WHERE user_id IN ($1, $2, $3, $4) AND sub_role IS NULL`,
    [SEED_IDS.userCrewA1, SEED_IDS.userCrewB2, SEED_IDS.userCrewC3, SEED_IDS.userCrewC4]
  );
  await tx.query(
    `UPDATE organization_memberships SET sub_role = 'REFERRAL_COORDINATOR'
     WHERE user_id = $1 AND sub_role IS NULL`,
    [SEED_IDS.userHospNorthgate]
  );
  await tx.query(
    `UPDATE organization_memberships SET sub_role = 'RECEIVING_CLINICIAN'
     WHERE user_id = $1 AND sub_role IS NULL`,
    [SEED_IDS.userHospRiverview]
  );
  await tx.query(
    `UPDATE organization_memberships SET sub_role = 'FLEET_MANAGER'
     WHERE user_id = $1 AND sub_role IS NULL`,
    [SEED_IDS.userOpHorizonMgr]
  );

  // 3. Additional Demo Accounts requested by Prompt 03:
  //    - Ambulance Provider Admin
  //    - Hospital Administrator (Riverview)
  //    - Multi-workspace user (Dispatcher + Clinician -> demonstrates workspace selector!)
  //    - Pending approval account
  //    - Suspended account
  const extraUsers = [
    [
      deterministicUuid('user:amb-admin'),
      'provider.admin@demo.lifeline.test',
      'Metro EMS Admin [DEMO]',
      'ACTIVE',
      'AMBULANCE_CREW',
      SEED_IDS.orgOpMetro,
      'PROVIDER_ADMIN',
      'Provider Administrator',
      ['IN-DEMO-01'],
    ],
    [
      deterministicUuid('user:hosp-admin'),
      'hospital.admin@demo.lifeline.test',
      'Riverview Hospital Admin [DEMO]',
      'ACTIVE',
      'HOSPITAL',
      SEED_IDS.orgHospRiverview,
      'HOSPITAL_ADMIN',
      'Hospital Administrator',
      ['IN-DEMO-01'],
    ],
    [
      deterministicUuid('user:multi-role'),
      'multi.role@demo.lifeline.test',
      'Dr. Elena Rao [DEMO — Multi-Role]',
      'ACTIVE',
      'DISPATCHER',
      SEED_IDS.orgDispatch,
      'LEAD_DISPATCHER',
      'Shift Coordinator',
      ['IN-DEMO-01'],
    ],
    [
      deterministicUuid('user:pending'),
      'pending.user@demo.lifeline.test',
      'Pending Volunteer [DEMO]',
      'PENDING_APPROVAL',
      'AMBULANCE_CREW',
      SEED_IDS.orgOpMetro,
      'CREW_MEMBER',
      'Pending Crew Member',
      ['IN-DEMO-01'],
    ],
    [
      deterministicUuid('user:suspended'),
      'suspended.user@demo.lifeline.test',
      'Suspended Account [DEMO]',
      'SUSPENDED',
      'PATIENT',
      null,
      null,
      null,
      [],
    ],
  ] as const;

  for (const [id, email, name, status, roleCode, orgId, subRole, jobTitle, jurisdictions] of extraUsers) {
    await tx.query(
      `INSERT INTO users (id, tenant_id, email, phone_reference, display_name, password_hash, status, is_demo, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, TRUE, $8, $8)
       ON CONFLICT (email) DO NOTHING`,
      [id, SEED_IDS.tenantDemo, email, `+91-00000-${id.slice(-4)}`, name, demoPasswordHash, status, SIM_CLOCK]
    );
    await tx.query(
      `INSERT INTO user_roles (id, user_id, role_id, organization_id, granted_by, jurisdiction_codes, granted_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT DO NOTHING`,
      [deterministicUuid(`ur:${email}:${roleCode}`), id, deterministicUuid(`role:${roleCode}`), orgId, SEED_IDS.userAdmin, [...jurisdictions], SIM_CLOCK]
    );
    if (orgId) {
      await tx.query(
        `INSERT INTO organization_memberships (id, organization_id, user_id, membership_status, sub_role, job_title, joined_at)
         VALUES ($1, $2, $3, 'ACTIVE', $4, $5, $6)
         ON CONFLICT (organization_id, user_id) DO NOTHING`,
        [deterministicUuid(`mem:${email}:${orgId}`), orgId, id, subRole, jobTitle, SIM_CLOCK]
      );
    }
  }

  // Second membership for multi-role user (CLINICIAN at City Central)
  await tx.query(
    `INSERT INTO user_roles (id, user_id, role_id, organization_id, granted_by, jurisdiction_codes, granted_at)
     VALUES ($1, $2, $3, $4, $5, ARRAY['IN-DEMO-01'], $6)
     ON CONFLICT DO NOTHING`,
    [
      deterministicUuid('ur:multi-role:CLINICIAN'),
      deterministicUuid('user:multi-role'),
      deterministicUuid('role:CLINICIAN'),
      SEED_IDS.orgHospCity,
      SEED_IDS.userAdmin,
      SIM_CLOCK,
    ]
  );
  await tx.query(
    `INSERT INTO organization_memberships (id, organization_id, user_id, membership_status, sub_role, job_title, joined_at)
     VALUES ($1, $2, $3, 'ACTIVE', 'REFERRAL_AUTHOR', 'Consulting Physician', $4)
     ON CONFLICT (organization_id, user_id) DO NOTHING`,
    [
      deterministicUuid('mem:multi-role:hosp-city'),
      SEED_IDS.orgHospCity,
      deterministicUuid('user:multi-role'),
      SIM_CLOCK,
    ]
  );
  await tx.query(
    `INSERT INTO clinician_profiles (id, tenant_id, user_id, organization_id, display_name, specialty_area, license_reference, status, is_demo, created_at)
     VALUES ($1, $2, $3, $4, 'Dr. Elena Rao [DEMO]', 'Emergency Coordination', 'DEMO-MED-REG-9188', 'ACTIVE', TRUE, $5)
     ON CONFLICT (license_reference) DO NOTHING`,
    [deterministicUuid('clinician:multi-role'), SEED_IDS.tenantDemo, deterministicUuid('user:multi-role'), SEED_IDS.orgHospCity, SIM_CLOCK]
  );

  // Authorized secondary demo hospital affiliation for Dr. Sanjay Kapoor (CLARITY):
  // Preserves primary City Central (HOSP-CITY-01) affiliation while granting an explicit,
  // scoped demo CLINICIAN membership at Northgate General Hospital (HOSP-NORTH-02) so
  // Northgate referrals appear automatically in CLARITY under existing org-level RBAC.
  // Does not grant access to other hospitals (Eastvale, Greenfield, Oakridge, Riverview).
  await tx.query(
    `INSERT INTO user_roles (id, user_id, role_id, organization_id, granted_by, jurisdiction_codes, granted_at)
     VALUES ($1, $2, $3, $4, $5, ARRAY['IN-DEMO-01'], $6)
     ON CONFLICT DO NOTHING`,
    [
      deterministicUuid('ur:clinician.sanjay:CLINICIAN:hosp-northgate'),
      SEED_IDS.userClinician1,
      deterministicUuid('role:CLINICIAN'),
      SEED_IDS.orgHospNorthgate,
      SEED_IDS.userAdmin,
      SIM_CLOCK,
    ]
  );
  await tx.query(
    `INSERT INTO organization_memberships (id, organization_id, user_id, membership_status, sub_role, job_title, joined_at)
     VALUES ($1, $2, $3, 'ACTIVE', 'RECEIVING_CLINICIAN', 'Visiting Emergency Physician [DEMO]', $4)
     ON CONFLICT (organization_id, user_id) DO NOTHING`,
    [
      deterministicUuid('mem:clinician.sanjay:hosp-northgate'),
      SEED_IDS.orgHospNorthgate,
      SEED_IDS.userClinician1,
      SIM_CLOCK,
    ]
  );
  // Explicit clinician_hospital_affiliations rows for both authorized demo hospitals
  for (const [hospId, deptCode, affType] of [
    [SEED_IDS.hospCity, 'HOSP-CITY-01', 'FULL_TIME'],
    [SEED_IDS.hospNorthgate, 'HOSP-NORTH-02', 'EMERGENCY_ON_CALL'],
  ] as const) {
    await tx.query(
      `INSERT INTO clinician_hospital_affiliations (
         tenant_id, clinician_profile_id, hospital_id, department_id, affiliation_type,
         status, start_date, verification_status, source_type, source_reference, is_demo, is_synthetic
       )
       SELECT $1, $2, $3, $4, $5, 'ACTIVE', '2025-01-01'::date, 'UNVERIFIED', 'SIMULATED_DEMO',
              'seed-auth-extras', TRUE, TRUE
       WHERE EXISTS (
         SELECT 1 FROM clinician_profiles cp
         WHERE cp.id = $2 AND cp.tenant_id = $1 AND cp.is_demo = TRUE
       )
         AND NOT EXISTS (
           SELECT 1 FROM clinician_hospital_affiliations cha
           WHERE cha.clinician_profile_id = $2 AND cha.hospital_id = $3 AND cha.status = 'ACTIVE'
         )`,
      [
        SEED_IDS.tenantDemo,
        SEED_IDS.clinician1,
        hospId,
        deterministicUuid(`dept:${deptCode}:ED`),
        affType,
      ]
    );
  }
}
