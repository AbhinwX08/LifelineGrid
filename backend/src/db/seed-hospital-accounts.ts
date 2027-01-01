import type { DatabaseClient } from '../config/database.js';
import { hashPassword } from '../common/security/password.js';
import { deterministicUuid, SEED_IDS, SIM_CLOCK } from './seed-ids.js';
import { resolveDemoSeedPassword } from './seed-credentials.js';

export interface HospitalDemoAccountSpec {
  facilityCode: string;
  hospitalId: string;
  orgId: string;
  userId: string;
  email: string;
  displayName: string;
  staffRole: string;
  jobTitle: string;
}

/**
 * Complete 1:1 authoritative demo account registry for the six synthetic hospitals.
 * Preserves existing Northgate & Riverview accounts untouched and adds dedicated accounts
 * for City Central, Greenfield, Eastvale, and Oakridge so every facility has its own
 * isolated HAVEN workspace login.
 */
export const HOSPITAL_DEMO_ACCOUNTS: readonly HospitalDemoAccountSpec[] = [
  {
    facilityCode: 'HOSP-NORTH-02',
    hospitalId: SEED_IDS.hospNorthgate,
    orgId: SEED_IDS.orgHospNorthgate,
    userId: SEED_IDS.userHospNorthgate,
    email: 'ed.northgate@demo.lifeline.test',
    displayName: 'Desk Coordinator Northgate [DEMO]',
    staffRole: 'ED_COORDINATOR',
    jobTitle: 'ED Coordinator',
  },
  {
    facilityCode: 'HOSP-CITY-01',
    hospitalId: SEED_IDS.hospCity,
    orgId: SEED_IDS.orgHospCity,
    userId: deterministicUuid('user:hosp-city-central'),
    email: 'ed.citycentral@demo.lifeline.test',
    displayName: 'City Central ED Coordinator [DEMO]',
    staffRole: 'ED_COORDINATOR',
    jobTitle: 'ED Coordinator',
  },
  {
    facilityCode: 'HOSP-RIVER-03',
    hospitalId: SEED_IDS.hospRiverview,
    orgId: SEED_IDS.orgHospRiverview,
    userId: SEED_IDS.userHospRiverview,
    email: 'ed.riverview@demo.lifeline.test',
    displayName: 'Dr. Priya Iyer [DEMO]',
    staffRole: 'DUTY_PHYSICIAN',
    jobTitle: 'Duty Physician',
  },
  {
    facilityCode: 'HOSP-GREEN-05',
    hospitalId: SEED_IDS.hospGreenfield,
    orgId: SEED_IDS.orgHospGreenfield,
    userId: deterministicUuid('user:hosp-greenfield'),
    email: 'ed.greenfield@demo.lifeline.test',
    displayName: 'Greenfield ED Coordinator [DEMO]',
    staffRole: 'ED_COORDINATOR',
    jobTitle: 'ED Coordinator',
  },
  {
    facilityCode: 'HOSP-EAST-04',
    hospitalId: SEED_IDS.hospEastvale,
    orgId: SEED_IDS.orgHospEastvale,
    userId: deterministicUuid('user:hosp-eastvale'),
    email: 'ed.eastvale@demo.lifeline.test',
    displayName: 'Eastvale Trauma Coordinator [DEMO]',
    staffRole: 'ED_COORDINATOR',
    jobTitle: 'Trauma Desk Coordinator',
  },
  {
    facilityCode: 'HOSP-OAK-06',
    hospitalId: SEED_IDS.hospOakridge,
    orgId: SEED_IDS.orgHospOakridge,
    userId: deterministicUuid('user:hosp-oakridge'),
    email: 'ed.oakridge@demo.lifeline.test',
    displayName: 'Oakridge Urgent Care Desk [DEMO]',
    staffRole: 'ED_COORDINATOR',
    jobTitle: 'Urgent Care Coordinator',
  },
];

/**
 * Strictly additive, idempotent seed helper for facility-specific HOSPITAL demo accounts.
 * NEVER modifies existing missions, referrals, capacities, handovers, or audit logs.
 */
export async function seedMissingHospitalAccounts(tx: DatabaseClient): Promise<{ ensured: number }> {
  const demoPasswordHash = await hashPassword(resolveDemoSeedPassword());
  let ensured = 0;

  for (const spec of HOSPITAL_DEMO_ACCOUNTS) {
    // Look up actual hospital/org IDs by facility_code so existing DB rows are always respected
    const hospRes = await tx.query<{ id: string; organization_id: string; tenant_id: string }>(
      `SELECT id, organization_id, tenant_id
         FROM hospitals
        WHERE facility_code = $1
        LIMIT 1`,
      [spec.facilityCode]
    );
    const hosp = hospRes.rows[0];
    if (!hosp) continue;

    // Resolve existing user ID if email already exists (preserves Northgate & Riverview verbatim)
    const existingUser = await tx.query<{ id: string }>(
      `SELECT id FROM users WHERE lower(email) = lower($1) LIMIT 1`,
      [spec.email]
    );
    let userId = existingUser.rows[0]?.id ?? spec.userId;

    if (!existingUser.rows[0]) {
      const inserted = await tx.query<{ id: string }>(
        `INSERT INTO users (id, tenant_id, email, phone_reference, display_name, password_hash, status, is_demo, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, 'ACTIVE', TRUE, $7, $7)
         ON CONFLICT (email) DO NOTHING
         RETURNING id`,
        [
          userId,
          hosp.tenant_id,
          spec.email,
          `+91-00000-${userId.slice(-4)}`,
          spec.displayName,
          demoPasswordHash,
          SIM_CLOCK,
        ]
      );
      if (inserted.rows[0]?.id) {
        userId = inserted.rows[0].id;
      }
    }

    const roleRes = await tx.query<{ id: string }>(
      `SELECT id FROM roles WHERE code = 'HOSPITAL' LIMIT 1`
    );
    const roleId = roleRes.rows[0]?.id;
    if (roleId) {
      await tx.query(
        `INSERT INTO user_roles (id, user_id, role_id, organization_id, granted_by, granted_at)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT DO NOTHING`,
        [
          deterministicUuid(`ur:${spec.email}:HOSPITAL`),
          userId,
          roleId,
          hosp.organization_id,
          SEED_IDS.userAdmin,
          SIM_CLOCK,
        ]
      );
    }

    await tx.query(
      `INSERT INTO organization_memberships (id, organization_id, user_id, membership_status, job_title, joined_at)
       VALUES ($1, $2, $3, 'ACTIVE', $4, $5)
       ON CONFLICT (organization_id, user_id) DO NOTHING`,
      [
        deterministicUuid(`mem:${spec.email}:${hosp.organization_id}`),
        hosp.organization_id,
        userId,
        spec.jobTitle,
        SIM_CLOCK,
      ]
    );

    const deptRes = await tx.query<{ id: string }>(
      `SELECT id FROM hospital_departments WHERE hospital_id = $1 AND department_code = 'EMERGENCY_ED' LIMIT 1`,
      [hosp.id]
    );
    const deptId = deptRes.rows[0]?.id ?? null;

    await tx.query(
      `INSERT INTO hospital_staff (id, hospital_id, user_id, department_id, staff_role, can_decide_referrals, can_acknowledge_handover, status)
       VALUES ($1, $2, $3, $4, $5, TRUE, TRUE, 'ACTIVE')
       ON CONFLICT (hospital_id, user_id) DO NOTHING`,
      [
        deterministicUuid(`hstaff:${spec.facilityCode}:${userId}`),
        hosp.id,
        userId,
        deptId,
        spec.staffRole,
      ]
    );

    ensured += 1;
  }

  return { ensured };
}
