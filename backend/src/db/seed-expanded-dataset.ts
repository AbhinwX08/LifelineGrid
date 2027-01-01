import type { DatabaseClient } from '../config/database.js';
import { hashPassword } from '../common/security/password.js';
import { logger } from '../config/logger.js';
import { addMinutes, deterministicUuid, hashReferralSecret, SEED_IDS, SIM_CLOCK } from './seed-ids.js';
import { resolveDemoSeedPassword } from './seed-credentials.js';

/**
 * Platform-wide synthetic dataset expansion (DEMO_DATASET_PROFILE=expanded).
 * Runs AFTER core + Tricity seeds and enriches every applicable entity category
 * to 15-50+ complete, realistic, interconnected demonstration records.
 *
 * SAFETY:
 * - Never runs when NODE_ENV=production.
 * - Uses only synthetic names, @demo.lifeline.test emails, and synthetic contact references.
 * - Strictly idempotent via deterministic UUIDs and ON CONFLICT clauses.
 * - Leaves DEMO_DATASET_PROFILE=core and DEMO_DATASET_PROFILE=tricity untouched.
 */
export async function seedExpandedDataset(tx: DatabaseClient): Promise<Record<string, number>> {
  if (process.env['NODE_ENV'] === 'production') {
    throw new Error('SAFETY BLOCK: Refusing to seed synthetic expanded dataset in production.');
  }

  const demoPasswordHash = await hashPassword(resolveDemoSeedPassword());
  const counts: Record<string, number> = {};
  const addCount = (key: string, n = 1) => {
    counts[key] = (counts[key] ?? 0) + n;
  };

  // Lookup existing IDs dynamically so we never hardcode migration/lookup UUIDs.
  const rolesRes = await tx.query<{ id: string; code: string }>(`SELECT id, code FROM roles`);
  const roleIdByCode = new Map(rolesRes.rows.map((r) => [r.code, r.id]));

  const etRes = await tx.query<{ id: string; code: string }>(`SELECT id, code FROM evidence_types`);
  const etByCode = new Map(etRes.rows.map((r) => [r.code, r.id]));

  const vsRes = await tx.query<{ id: string; code: string }>(`SELECT id, code FROM verification_sources`);
  const vsByCode = new Map(vsRes.rows.map((r) => [r.code, r.id]));

  const vpRes = await tx.query<{ id: string; policy_name: string }>(
    `SELECT id, policy_name FROM verification_policies`
  );
  const vpByName = new Map(vpRes.rows.map((r) => [r.policy_name, r.id]));
  const firstPolicyId = vpRes.rows[0]?.id;
  if (!firstPolicyId) {
    throw new Error('Expected verification_policies to be seeded before expanded dataset.');
  }

  async function ensureDemoUser(opts: {
    key: string;
    email: string;
    displayName: string;
    phone: string;
    roleCode: string;
    orgId?: string | null;
    orgRole?: string | null;
    status?: 'ACTIVE' | 'PENDING_APPROVAL' | 'SUSPENDED';
  }): Promise<string> {
    const userId = deterministicUuid(`exp:user:${opts.key}`);
    await tx.query(
      `INSERT INTO users (id, tenant_id, email, phone_reference, display_name, password_hash, status, is_demo, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,TRUE,$8,$8)
       ON CONFLICT (email) DO NOTHING`,
      [
        userId,
        SEED_IDS.tenantDemo,
        opts.email,
        opts.phone,
        opts.displayName,
        demoPasswordHash,
        opts.status ?? 'ACTIVE',
        addMinutes(SIM_CLOCK, -1440),
      ]
    );
    const existing = await tx.query<{ id: string }>(`SELECT id FROM users WHERE email = $1 LIMIT 1`, [
      opts.email,
    ]);
    const finalUserId = existing.rows[0]?.id ?? userId;
    const roleId = roleIdByCode.get(opts.roleCode);
    if (roleId) {
      await tx.query(
        `INSERT INTO user_roles (user_id, role_id, organization_id)
         SELECT $1, $2, $3
         WHERE NOT EXISTS (
           SELECT 1 FROM user_roles WHERE user_id = $1 AND role_id = $2
         )`,
        [finalUserId, roleId, opts.orgId ?? null]
      );
      if (opts.orgId) {
        await tx.query(
          `UPDATE user_roles
           SET organization_id = $3
           WHERE user_id = $1 AND role_id = $2 AND organization_id IS NULL`,
          [finalUserId, roleId, opts.orgId]
        );
      }
    }
    if (opts.orgId) {
      await tx.query(
        `INSERT INTO organization_memberships (organization_id, user_id, membership_status, job_title, joined_at, sub_role)
         SELECT $1, $2, 'ACTIVE', $3, $4, $5
         WHERE NOT EXISTS (
           SELECT 1 FROM organization_memberships WHERE organization_id = $1 AND user_id = $2
         )`,
        [opts.orgId, finalUserId, opts.orgRole ?? opts.roleCode, addMinutes(SIM_CLOCK, -1440), opts.orgRole ?? opts.roleCode]
      );
    }
    addCount('users');
    return finalUserId;
  }

  // ---------------------------------------------------------------------------
  // 1. Add 3 more hospitals (15 from Tricity -> 18 total)
  // ---------------------------------------------------------------------------
  const extraHospitals = [
    ['H-CHD-44', 'Chandigarh Sector 44 Multispecialty [DEMO]', 'ZONE-CHANDIGARH', 'TERTIARY_CENTER', 30.720, 76.752, 'OPERATIONAL', 'MODERATE', 'VERIFIED_CURRENT', 'Sector 44-B Institutional Belt, Chandigarh'],
    ['H-MOH-78', 'Mohali Sector 78 Neuro & Cardiac [DEMO]', 'ZONE-MOHALI', 'TERTIARY_CENTER', 30.681, 76.701, 'OPERATIONAL', 'PREMIUM', 'VERIFIED_CURRENT', 'Sector 78 Medicity Corridor, Mohali'],
    ['H-PKL-11', 'Panchkula Sector 11 Trauma & Ortho [DEMO]', 'ZONE-PANCHKULA', 'TRAUMA_CENTER', 30.692, 76.835, 'OPERATIONAL', 'LOW_COST', 'STALE', 'Sector 11 Ring Avenue, Panchkula'],
  ] as const;

  for (const [code, name, zCode, fType, lat, lng, opStatus, affBand, verState, addr] of extraHospitals) {
    const orgId = deterministicUuid(`exp:hosp-org:${code}`);
    const hospId = deterministicUuid(`exp:hosp:${code}`);
    await tx.query(
      `INSERT INTO organizations (id, tenant_id, org_code, name, organization_type, jurisdiction_code, status, contact_reference, is_demo, created_at, updated_at)
       VALUES ($1,$2,$3,$4,'HOSPITAL','IN-DEMO-01','ACTIVE',$5,TRUE,$6,$6)
       ON CONFLICT (org_code) DO NOTHING`,
      [orgId, SEED_IDS.tenantDemo, `ORG-${code}`, name, `demo-ext-${code.toLowerCase()}`, addMinutes(SIM_CLOCK, -2880)]
    );
    await tx.query(
      `INSERT INTO hospitals (id, tenant_id, organization_id, service_zone_id, facility_code, name, facility_type, address_line, jurisdiction_code, latitude, longitude, operating_status, affordability_band, info_source, is_demo, last_updated_at, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'IN-DEMO-01',$9,$10,$11,$12,'DEMO_EXPANDED_SYNTHETIC',TRUE,$13,$13)
       ON CONFLICT (facility_code) DO NOTHING`,
      [
        hospId,
        SEED_IDS.tenantDemo,
        orgId,
        deterministicUuid(`tricity:hzone:${zCode}`),
        code,
        name,
        fType,
        addr,
        lat,
        lng,
        opStatus,
        affBand,
        addMinutes(SIM_CLOCK, -15),
      ]
    );
    await tx.query(
      `INSERT INTO trustnet_passports (
         tenant_id, organization_id, resource_id, resource_code, resource_type,
         verification_status, verification_category, evidence_type,
         verified_by_user_id, verification_timestamp, expiry_timestamp, next_check_timestamp,
         source_channel, verification_method, status_reason, created_at, updated_at
       ) VALUES ($1,$2,$3,$4,'HOSPITAL',$5,'HOSPITAL_CAPABILITY','HOSPITAL_CAPABILITY',$6,$7,$8,$8,'SIMULATION','EXPANDED_SEED',$9,$10,$10)
       ON CONFLICT (tenant_id, resource_type, resource_id) DO NOTHING`,
      [
        SEED_IDS.tenantDemo,
        orgId,
        hospId,
        code,
        verState,
        SEED_IDS.userAdmin,
        verState === 'VERIFIED_CURRENT' ? addMinutes(SIM_CLOCK, -20) : addMinutes(SIM_CLOCK, -120),
        addMinutes(SIM_CLOCK, verState === 'STALE' ? -120 : 180),
        `Expanded synthetic hospital passport (${verState}).`,
        SIM_CLOCK,
      ]
    );
    addCount('hospitals');
    addCount('organizations');
  }

  // Load ALL hospitals now in tenant (should be 18)
  const allHospitalsRes = await tx.query<{
    id: string;
    organization_id: string;
    facility_code: string;
    name: string;
    facility_type: string;
    operating_status: string;
  }>(
    `SELECT id, organization_id, facility_code, name, facility_type, operating_status
     FROM hospitals WHERE tenant_id = $1 ORDER BY facility_code ASC`,
    [SEED_IDS.tenantDemo]
  );
  const allHospitals = allHospitalsRes.rows;

  // ---------------------------------------------------------------------------
  // 2. Multi-department Hospitals, Capacity, Observations, Hours, Services & Capabilities
  // ---------------------------------------------------------------------------
  const deptTemplates = [
    ['EMERGENCY', 'Emergency Department'],
    ['ICU', 'Critical Care ICU'],
    ['CARDIOLOGY', 'Cardiology & Cath Lab'],
    ['TRAUMA', 'Trauma & Orthopedics'],
    ['RADIOLOGY', 'Diagnostic Imaging (CT/MRI)'],
    ['PEDIATRICS', 'Pediatric Emergency'],
  ] as const;

  const serviceTemplates = [
    ['SVC-CT', '24x7 CT Scan Imaging', 'AVAILABLE'],
    ['SVC-MRI', 'MRI Diagnostic Suite', 'AVAILABLE'],
    ['SVC-CATH', 'Cardiac Catheterization Lab', 'LIMITED'],
    ['SVC-BLOOD', 'Blood Bank & Component Lab', 'AVAILABLE'],
    ['SVC-DIAL', 'Emergency Dialysis Unit', 'LIMITED'],
    ['SVC-NICU', 'Neonatal Intensive Care', 'AVAILABLE'],
  ] as const;

  const capabilityTemplates = [
    ['EMERGENCY_ED', '24x7 Emergency Triage', 'EMERGENCY'],
    ['CARDIAC_CATH', 'Primary PCI / Cath Lab', 'CRITICAL_CARE'],
    ['STROKE_UNIT', 'Acute Stroke Thrombolysis', 'SPECIALIST'],
    ['TRAUMA_L1', 'Level-1 Trauma Bay', 'SURGICAL'],
    ['NEONATAL_ICU', 'Level-3 NICU Support', 'CRITICAL_CARE'],
    ['CT_IMAGING', 'Emergency CT Imaging', 'DIAGNOSTIC'],
    ['ICU_VENT', 'Ventilator ICU Beds', 'CRITICAL_CARE'],
    ['GENERAL_WARD', 'General Acute Medicine', 'GENERAL_MEDICINE'],
  ] as const;

  const capStates = ['VERIFIED_CURRENT', 'VERIFIED_CURRENT', 'REPORTED', 'STALE'] as const;

  const allDepartments: Array<{ id: string; hospitalId: string; code: string }> = [];

  for (let hIdx = 0; hIdx < allHospitals.length; hIdx++) {
    const h = allHospitals[hIdx]!;
    // Give each hospital 4 departments (first 6 core + specialty hospitals get all 6!)
    const deptCount = hIdx < 6 ? 6 : 4;
    for (let dIdx = 0; dIdx < deptCount; dIdx++) {
      const [dCode, dName] = deptTemplates[dIdx]!;
      const deptId = deterministicUuid(`exp:dept:${h.facility_code}:${dCode}`);
      await tx.query(
        `INSERT INTO hospital_departments (id, hospital_id, department_code, display_name, is_static_capability_listed, is_active)
         VALUES ($1,$2,$3,$4,TRUE,TRUE)
         ON CONFLICT (hospital_id, department_code) DO NOTHING`,
        [deptId, h.id, dCode, dName]
      );
      const foundDept = await tx.query<{ id: string }>(
        `SELECT id FROM hospital_departments WHERE hospital_id = $1 AND department_code = $2 LIMIT 1`,
        [h.id, dCode]
      );
      const finalDeptId = foundDept.rows[0]?.id ?? deptId;
      allDepartments.push({ id: finalDeptId, hospitalId: h.id, code: dCode });
      addCount('hospital_departments');

      // Capacity record per department (skip duplicate if one already exists in last hour)
      const capId = deterministicUuid(`exp:fcr:${h.facility_code}:${dCode}`);
      const totalBeds = dCode === 'ICU' ? 18 + (hIdx % 12) : dCode === 'EMERGENCY' ? 28 + (hIdx % 16) : 22 + (hIdx % 20);
      const availBeds = h.operating_status === 'LIMITED_DIVERSION'
        ? Math.max(1, Math.floor(totalBeds * 0.1))
        : Math.max(2, Math.floor(totalBeds * (0.18 + ((hIdx + dIdx) % 5) * 0.1)));
      const critAvail = dCode === 'ICU' ? Math.max(1, Math.floor(availBeds * 0.6)) : Math.max(0, Math.floor(availBeds * 0.2));
      const capStatus = h.operating_status === 'LIMITED_DIVERSION' ? 'DIVERTING' : availBeds <= 4 ? 'CONSTRAINED' : 'OPEN';
      const vState = capStates[(hIdx + dIdx) % capStates.length]!;
      await tx.query(
        `INSERT INTO facility_capacity_records (
           id, hospital_id, department_id, total_beds, available_beds, critical_care_beds_available,
           capacity_status, verification_state, source, reported_by_user_id, observed_at, expires_at
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'DEMO_EXPANDED_SEED',$9,$10,$11)
         ON CONFLICT (id) DO NOTHING`,
        [
          capId,
          h.id,
          finalDeptId,
          totalBeds,
          availBeds,
          critAvail,
          capStatus,
          vState,
          SEED_IDS.userHospNorthgate,
          addMinutes(SIM_CLOCK, -(10 + dIdx * 7)),
          addMinutes(SIM_CLOCK, vState === 'STALE' ? -15 : 45 + dIdx * 10),
        ]
      );
      addCount('facility_capacity_records');

      // Operating hours (ED/ICU 24h, specialty clinics 08:00-20:00 Mon-Sat)
      const is24 = dCode === 'EMERGENCY' || dCode === 'ICU' || dCode === 'RADIOLOGY';
      await tx.query(
        `INSERT INTO facility_operating_hours (id, hospital_id, department_id, day_of_week, is_24_hours, opens_at, closes_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7)
         ON CONFLICT (id) DO NOTHING`,
        [
          deterministicUuid(`exp:hours:${h.facility_code}:${dCode}`),
          h.id,
          finalDeptId,
          (hIdx + dIdx) % 7,
          is24,
          is24 ? null : '08:00',
          is24 ? null : '20:00',
        ]
      );
      addCount('facility_operating_hours');
    }

    // 2 Availability observations per hospital
    for (let o = 0; o < 2; o++) {
      const obsType = (['DISPATCH_VERIFIED', 'SELF_REPORTED', 'TIMEOUT_STALE', 'DIVERSION_NOTICE'] as const)[(hIdx + o) % 4]!;
      const dept = allDepartments.find((d) => d.hospitalId === h.id);
      await tx.query(
        `INSERT INTO facility_availability_observations (
           id, hospital_id, department_id, observation_type, reported_available_slots,
           is_verified_current, note, observed_by_user_id, observed_at, expires_at
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
         ON CONFLICT (id) DO NOTHING`,
        [
          deterministicUuid(`exp:obs:${h.facility_code}:${o}`),
          h.id,
          dept?.id ?? null,
          obsType,
          2 + ((hIdx * 3 + o) % 14),
          obsType === 'DISPATCH_VERIFIED',
          `[SIMULATED DEMO] ${obsType.replaceAll('_', ' ')} synthetic fixture for ${h.facility_code} (not live hospital capacity).`,
          o === 0 ? SEED_IDS.userDispatcher : SEED_IDS.userHospNorthgate,
          addMinutes(SIM_CLOCK, -(12 + o * 25)),
          addMinutes(SIM_CLOCK, obsType === 'TIMEOUT_STALE' ? -10 : 50),
        ]
      );
      addCount('facility_availability_observations');
    }

    // 3 Services per hospital
    for (let sIdx = 0; sIdx < 3; sIdx++) {
      const [sCode, sName, sDefault] = serviceTemplates[(hIdx + sIdx) % serviceTemplates.length]!;
      const dept = allDepartments.find((d) => d.hospitalId === h.id);
      await tx.query(
        `INSERT INTO hospital_services (id, hospital_id, department_id, service_code, service_name, service_status)
         VALUES ($1,$2,$3,$4,$5,$6)
         ON CONFLICT (hospital_id, service_code) DO NOTHING`,
        [
          deterministicUuid(`exp:svc:${h.facility_code}:${sCode}`),
          h.id,
          dept?.id ?? null,
          sCode,
          sName,
          h.operating_status === 'LIMITED_DIVERSION' && sIdx === 0 ? 'LIMITED' : sDefault,
        ]
      );
      addCount('hospital_services');
    }

    // 4-5 Capabilities per hospital
    for (let cIdx = 0; cIdx < 5; cIdx++) {
      const [cCode, cName, cCat] = capabilityTemplates[(hIdx + cIdx) % capabilityTemplates.length]!;
      const dept = allDepartments.find((d) => d.hospitalId === h.id);
      await tx.query(
        `INSERT INTO facility_capabilities (
           id, hospital_id, department_id, capability_code, capability_name, capability_category,
           verification_state, last_verified_at
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
         ON CONFLICT (hospital_id, capability_code) DO NOTHING`,
        [
          deterministicUuid(`exp:cap:${h.facility_code}:${cCode}`),
          h.id,
          dept?.id ?? null,
          cCode,
          cName,
          cCat,
          capStates[(hIdx + cIdx) % capStates.length]!,
          addMinutes(SIM_CLOCK, -(20 + cIdx * 30)),
        ]
      );
      addCount('facility_capabilities');
    }
  }

  // ---------------------------------------------------------------------------
  // 3. Patients (20 total) & Emergency Contacts (30+ total)
  // ---------------------------------------------------------------------------
  const extraPatients = [
    ['pat-arjun', 'Arjun Malhotra [DEMO]', 'PAT-EXP-003', 'en', 'Low cost preference; mild asthma, penicillin allergy. Blood group O+.', 'PUBLIC'],
    ['pat-priya', 'Priya Nair [DEMO]', 'PAT-EXP-004', 'en', 'Hypertension (controlled), prefers Hindi/English coordination. Blood group A+.', 'INSURED'],
    ['pat-rohan', 'Rohan Kulkarni [DEMO]', 'PAT-EXP-005', 'hi', 'Type-2 diabetes, insulin-managed. No known drug allergies. Blood group B+.', 'LOW_COST'],
    ['pat-ananya', 'Ananya Verma [DEMO]', 'PAT-EXP-006', 'en', 'Recent cardiac stent (2025). Carry aspirin history. Blood group AB+.', 'INSURED'],
    ['pat-vikas', 'Vikas Gill [DEMO]', 'PAT-EXP-007', 'pa', 'Punjabi-speaking caregiver preferred. Prior lumbar surgery. Blood group O-.', 'PUBLIC'],
    ['pat-kavita', 'Kavita Sharma [DEMO]', 'PAT-EXP-008', 'hi', 'Gestational history monitoring; sulfonamide sensitivity. Blood group A-.', 'INSURED'],
    ['pat-dev', 'Devendra Chauhan [DEMO]', 'PAT-EXP-009', 'hi', 'COPD; uses portable bronchodilator. Senior citizen assistance. Blood group B-.', 'PUBLIC'],
    ['pat-neha', 'Neha Bansal [DEMO]', 'PAT-EXP-010', 'en', 'Severe peanut allergy (EpiPen carried). Blood group O+.', 'LOW_COST'],
    ['pat-suresh', 'Suresh Menon [DEMO]', 'PAT-EXP-011', 'en', 'Post-stroke rehab follow-up; blood thinner alert. Blood group A+.', 'INSURED'],
    ['pat-sunita', 'Sunita Rani [DEMO]', 'PAT-EXP-012', 'hi', 'Chronic kidney disease stage 3; dialysis schedule Mon/Thu. Blood group B+.', 'PUBLIC'],
    ['pat-kabir', 'Kabir Sethi [DEMO]', 'PAT-EXP-013', 'en', 'Pediatric-adjacent adolescent asthma profile. Guardian consent on file. Blood group O+.', 'INSURED'],
    ['pat-ritika', 'Ritika Grover [DEMO]', 'PAT-EXP-014', 'en', 'Migraine & epilepsy history; carries lamotrigine note. Blood group AB-.', 'LOW_COST'],
    ['pat-harpreet', 'Harpreet Singh [DEMO]', 'PAT-EXP-015', 'pa', 'Previous orthopedic fracture pin (left tibia). Blood group A+.', 'PUBLIC'],
    ['pat-isha', 'Isha Tiwari [DEMO]', 'PAT-EXP-016', 'hi', 'Thyroid management; lactose intolerance. Blood group B+.', 'INSURED'],
    ['pat-manoj', 'Manoj Yadav [DEMO]', 'PAT-EXP-017', 'hi', 'Mild angina evaluation pending; family prefers Sector 32/16. Blood group O+.', 'PUBLIC'],
    ['pat-divya', 'Divya Kapoor [DEMO]', 'PAT-EXP-018', 'en', 'Postpartum cardiac follow-up alert. Blood group A+.', 'INSURED'],
    ['pat-nikhil', 'Nikhil Arora [DEMO]', 'PAT-EXP-019', 'en', 'No chronic conditions; road-safety commuter registration. Blood group B+.', 'ANY'],
    ['pat-pooja', 'Pooja Bhatia [DEMO]', 'PAT-EXP-020', 'hi', 'Latex sensitivity noted; prefers SMS updates to caregiver. Blood group O+.', 'INSURED'],
  ] as const;

  const contactRelations = ['Spouse', 'Parent', 'Sibling', 'Adult Child', 'Caregiver', 'Colleague'] as const;
  const contactNames = [
    'Meenakshi Malhotra [DEMO]', 'Sandeep Nair [DEMO]', 'Deepak Kulkarni [DEMO]', 'Ritu Verma [DEMO]',
    'Gurpreet Gill [DEMO]', 'Anil Sharma [DEMO]', 'Geeta Chauhan [DEMO]', 'Amit Bansal [DEMO]',
    'Lakshmi Menon [DEMO]', 'Ramesh Kumar [DEMO]', 'Shalini Sethi [DEMO]', 'Varun Grover [DEMO]',
    'Jasmeet Kaur [DEMO]', 'Alok Tiwari [DEMO]', 'Savita Yadav [DEMO]', 'Karan Kapoor [DEMO]',
    'Nandini Arora [DEMO]', 'Tarun Bhatia [DEMO]',
  ] as const;

  const patientUserIds: string[] = [SEED_IDS.userPatient1, SEED_IDS.userPatient2];

  // Give primary demo patient Kiran Desai extra emergency contacts so Patient Dashboard feels rich!
  const kiranProfileRes = await tx.query<{ id: string }>(
    `SELECT id FROM patient_profiles WHERE user_id = $1 LIMIT 1`,
    [SEED_IDS.userPatient1]
  );
  const kiranProfileId = kiranProfileRes.rows[0]?.id;
  if (kiranProfileId) {
    const extraKiranContacts = [
      ['Rohit Desai [DEMO]', 'Brother', '+91-98000-10102', 'en', false],
      ['Dr. Anjali Rao [DEMO]', 'Family Physician', '+91-98000-10103', 'en', false],
      ['Savitri Desai [DEMO]', 'Mother', '+91-98000-10104', 'hi', false],
    ] as const;
    for (let k = 0; k < extraKiranContacts.length; k++) {
      const [cName, rel, phone, lang, prim] = extraKiranContacts[k]!;
      await tx.query(
        `INSERT INTO emergency_contacts (id, patient_profile_id, contact_name, relationship, contact_reference, preferred_language, is_primary, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
         ON CONFLICT (id) DO NOTHING`,
        [deterministicUuid(`exp:kiran-ec:${k}`), kiranProfileId, cName, rel, phone, lang, prim, addMinutes(SIM_CLOCK, -600)]
      );
      addCount('emergency_contacts');
    }
  }

  for (let i = 0; i < extraPatients.length; i++) {
    const [key, name, refCode, lang, notes, aff] = extraPatients[i]!;
    const uid = await ensureDemoUser({
      key,
      email: `${key}@demo.lifeline.test`,
      displayName: name,
      phone: `+91-98000-${String(20000 + i).slice(0, 5)}`,
      roleCode: 'PATIENT',
    });
    patientUserIds.push(uid);

    const profId = deterministicUuid(`exp:patprof:${refCode}`);
    await tx.query(
      `INSERT INTO patient_profiles (id, tenant_id, user_id, patient_ref_code, display_name, contact_reference, preferred_language, coordination_notes, affordability_preference, consent_version, is_demo, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'v1-demo',TRUE,$10,$10)
       ON CONFLICT (patient_ref_code) DO NOTHING`,
      [
        profId,
        SEED_IDS.tenantDemo,
        uid,
        refCode,
        name,
        `+91-98000-${String(20000 + i).slice(0, 5)}`,
        lang,
        notes,
        aff,
        addMinutes(SIM_CLOCK, -(2000 - i * 40)),
      ]
    );
    addCount('patient_profiles');

    const actualProf = await tx.query<{ id: string }>(
      `SELECT id FROM patient_profiles WHERE patient_ref_code = $1 LIMIT 1`,
      [refCode]
    );
    const finalProfId = actualProf.rows[0]?.id ?? profId;

    await tx.query(
      `INSERT INTO emergency_contacts (id, patient_profile_id, contact_name, relationship, contact_reference, preferred_language, is_primary, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,TRUE,$7)
       ON CONFLICT (id) DO NOTHING`,
      [
        deterministicUuid(`exp:ec:${refCode}:0`),
        finalProfId,
        contactNames[i]!,
        contactRelations[i % contactRelations.length]!,
        `+91-98000-${String(30000 + i).slice(0, 5)}`,
        lang,
        addMinutes(SIM_CLOCK, -1500),
      ]
    );
    addCount('emergency_contacts');
  }

  // ---------------------------------------------------------------------------
  // 4. Dispatchers (14 new -> 16 total)
  // ---------------------------------------------------------------------------
  const extraDispatchers = [
    ['disp-rohit', 'Rohit Sen [DEMO]', 'Shift Lead — Chandigarh Central'],
    ['disp-kavya', 'Kavya Iyer [DEMO]', 'Senior Dispatcher — Mohali Corridor'],
    ['disp-arvind', 'Arvind Rao [DEMO]', 'Triage Dispatcher — Panchkula'],
    ['disp-meera-d', 'Meera Krishnan [DEMO]', 'Night Operations Dispatcher'],
    ['disp-tarun', 'Tarun Joshi [DEMO]', 'Coverage Guard Specialist'],
    ['disp-smita', 'Smita Das [DEMO]', 'Referral Desk Coordinator'],
    ['disp-kunal', 'Kunal Chatterjee [DEMO]', 'Inter-Hospital Transfer Lead'],
    ['disp-bhavna', 'Bhavna Pillai [DEMO]', 'Emergency Intake Dispatcher'],
    ['disp-deepak', 'Deepak Saxena [DEMO]', 'Fleet Routing Dispatcher'],
    ['disp-rekha', 'Rekha Agarwal [DEMO]', 'ALS Escalation Dispatcher'],
    ['disp-siddharth', 'Siddharth Bose [DEMO]', 'Regional Coordination Officer'],
    ['disp-tanvi', 'Tanvi Deshmukh [DEMO]', 'Family Coordination Liaison'],
    ['disp-ashok', 'Ashok Mishra [DEMO]', 'Backup Shift Dispatcher'],
    ['disp-nisha', 'Nisha Rawat [DEMO]', 'Quality & Escalation Lead'],
  ] as const;

  const coordOrgId = deterministicUuid('tricity:org:ORG-TRI-COORD');
  const dispatcherUserIds: string[] = [SEED_IDS.userDispatcher];

  for (let i = 0; i < extraDispatchers.length; i++) {
    const [key, name, label] = extraDispatchers[i]!;
    const uid = await ensureDemoUser({
      key,
      email: `${key}@demo.lifeline.test`,
      displayName: name,
      phone: `+91-98000-${String(40000 + i).slice(0, 5)}`,
      roleCode: 'DISPATCHER',
      orgId: i % 2 === 0 ? SEED_IDS.orgDispatch : coordOrgId,
      orgRole: label,
      status: i === 13 ? 'PENDING_APPROVAL' : 'ACTIVE',
    });
    dispatcherUserIds.push(uid);
  }

  // ---------------------------------------------------------------------------
  // 5. Clinicians (16 new -> 18 total), Credentials & Authorizations
  // ---------------------------------------------------------------------------
  const extraClinicians = [
    ['clin-anita', 'Dr. Anita Deshmukh [DEMO]', 'Emergency Medicine', 'DEMO-MED-2001'],
    ['clin-rajesh', 'Dr. Rajesh Khurana [DEMO]', 'Interventional Cardiology', 'DEMO-MED-2002'],
    ['clin-farhan', 'Dr. Farhan Qureshi [DEMO]', 'Neurology & Stroke Care', 'DEMO-MED-2003'],
    ['clin-shalini', 'Dr. Shalini Nambiar [DEMO]', 'Critical Care / ICU', 'DEMO-MED-2004'],
    ['clin-prakash', 'Dr. Prakash Tiwari [DEMO]', 'Trauma Surgery', 'DEMO-MED-2005'],
    ['clin-neerja', 'Dr. Neerja Kaul [DEMO]', 'Pediatric Emergency', 'DEMO-MED-2006'],
    ['clin-aditya', 'Dr. Aditya Mahajan [DEMO]', 'Pulmonology', 'DEMO-MED-2007'],
    ['clin-swati', 'Dr. Swati Gokhale [DEMO]', 'Obstetric Emergency', 'DEMO-MED-2008'],
    ['clin-vivek', 'Dr. Vivek Sood [DEMO]', 'Internal Medicine', 'DEMO-MED-2009'],
    ['clin-geetanjali', 'Dr. Geetanjali Rao [DEMO]', 'Orthopedic Trauma', 'DEMO-MED-2010'],
    ['clin-manish', 'Dr. Manish Tandon [DEMO]', 'Cardiothoracic Care', 'DEMO-MED-2011'],
    ['clin-radhika', 'Dr. Radhika Subramanian [DEMO]', 'Nephrology / Dialysis', 'DEMO-MED-2012'],
    ['clin-yash', 'Dr. Yashpal Sharma [DEMO]', 'Emergency Ultrasound', 'DEMO-MED-2013'],
    ['clin-komal', 'Dr. Komal Gill [DEMO]', 'Toxicology & Acute Care', 'DEMO-MED-2014'],
    ['clin-sanjeev', 'Dr. Sanjeev Verma [DEMO]', 'Anesthesiology & Airway', 'DEMO-MED-2015'],
    ['clin-ritu', 'Dr. Ritu Jindal [DEMO]', 'Infectious Disease', 'DEMO-MED-2016'],
  ] as const;

  const clinicianIds: Array<{ profileId: string; userId: string; orgId: string }> = [];
  const existingClin = await tx.query<{ id: string; user_id: string; organization_id: string }>(
    `SELECT id, user_id, organization_id FROM clinician_profiles WHERE tenant_id = $1`,
    [SEED_IDS.tenantDemo]
  );
  for (const row of existingClin.rows) {
    clinicianIds.push({ profileId: row.id, userId: row.user_id, orgId: row.organization_id });
  }

  for (let i = 0; i < extraClinicians.length; i++) {
    const [key, name, specialty, license] = extraClinicians[i]!;
    const hosp = allHospitals[i % allHospitals.length]!;
    const uid = await ensureDemoUser({
      key,
      email: `${key}@demo.lifeline.test`,
      displayName: name,
      phone: `+91-98000-${String(50000 + i).slice(0, 5)}`,
      roleCode: 'CLINICIAN',
      orgId: hosp.organization_id,
      orgRole: specialty,
    });
    const cpId = deterministicUuid(`exp:clinprof:${key}`);
    await tx.query(
      `INSERT INTO clinician_profiles (id, tenant_id, user_id, organization_id, display_name, specialty_area, license_reference, status, is_demo, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,TRUE,$9)
       ON CONFLICT (id) DO NOTHING`,
      [
        cpId,
        SEED_IDS.tenantDemo,
        uid,
        hosp.organization_id,
        name,
        specialty,
        license,
        i === 15 ? 'INACTIVE' : 'ACTIVE',
        addMinutes(SIM_CLOCK, -2400),
      ]
    );
    const credState = i % 5 === 4 ? 'STALE' : i % 4 === 3 ? 'REPORTED' : 'VERIFIED_CURRENT';
    await tx.query(
      `INSERT INTO professional_credentials (id, clinician_id, credential_code, issuing_body, verification_state, issued_at, expires_at)
       VALUES ($1,$2,$3,'Synthetic Medical Council [DEMO]',$4,'2024-01-15',$5)
       ON CONFLICT (id) DO NOTHING`,
      [
        deterministicUuid(`exp:cred:${key}`),
        cpId,
        `CRED-${license}`,
        credState,
        credState === 'STALE' ? '2025-12-31' : '2029-12-31',
      ]
    );
    await tx.query(
      `INSERT INTO clinical_authorizations (id, clinician_id, scope_code, granted_by_user_id, is_active, valid_from, valid_until)
       VALUES ($1,$2,$3,$4,TRUE,$5,$6)
       ON CONFLICT (id) DO NOTHING`,
      [
        deterministicUuid(`exp:cauth:${key}`),
        cpId,
        i % 3 === 2 ? 'SIGN_HANDOVER_SUMMARY' : i % 2 === 1 ? 'REVIEW_REFERRAL_PACKET' : 'AUTHOR_REFERRAL_PACKET',
        SEED_IDS.userAdmin,
        addMinutes(SIM_CLOCK, -1440),
        addMinutes(SIM_CLOCK, 525600),
      ]
    );
    clinicianIds.push({ profileId: cpId, userId: uid, orgId: hosp.organization_id });
    addCount('clinician_profiles');
    addCount('professional_credentials');
    addCount('clinical_authorizations');
  }

  // ---------------------------------------------------------------------------
  // 6. Hospital Staff (18 new -> 20 total across all 18 hospitals)
  // ---------------------------------------------------------------------------
  const staffRoles = ['RECEIVING_DESK', 'ED_COORDINATOR', 'DUTY_PHYSICIAN', 'FACILITY_ADMIN'] as const;
  const staffNames = [
    'Sunaina Arora [DEMO]', 'Harish Kumar [DEMO]', 'Pallavi Mehta [DEMO]', 'Gaurav Sharma [DEMO]',
    'Neha Saini [DEMO]', 'Rakesh Gupta [DEMO]', 'Kirti Bhardwaj [DEMO]', 'Mohit Jain [DEMO]',
    'Shruti Bedi [DEMO]', 'Praveen Dubey [DEMO]', 'Alka Thakur [DEMO]', 'Dinesh Walia [DEMO]',
    'Monika Chawla [DEMO]', 'Vineet Rana [DEMO]', 'Seema Kaul [DEMO]', 'Ankur Bansal [DEMO]',
    'Reema Malhotra [DEMO]', 'Sandeep Chauhan [DEMO]',
  ] as const;

  for (let i = 0; i < allHospitals.length; i++) {
    const hosp = allHospitals[i]!;
    const role = staffRoles[i % staffRoles.length]!;
    const uid = await ensureDemoUser({
      key: `hstaff-${hosp.facility_code.toLowerCase()}`,
      email: `staff.${hosp.facility_code.toLowerCase()}@demo.lifeline.test`,
      displayName: staffNames[i % staffNames.length]!,
      phone: `+91-98000-${String(60000 + i).slice(0, 5)}`,
      roleCode: 'HOSPITAL',
      orgId: hosp.organization_id,
      orgRole: role,
    });
    const dept = allDepartments.find((d) => d.hospitalId === hosp.id);
    await tx.query(
      `INSERT INTO hospital_staff (id, hospital_id, user_id, department_id, staff_role, can_decide_referrals, can_acknowledge_handover, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,'ACTIVE')
       ON CONFLICT (hospital_id, user_id) DO NOTHING`,
      [
        deterministicUuid(`exp:hstaff:${hosp.facility_code}`),
        hosp.id,
        uid,
        dept?.id ?? null,
        role,
        role === 'ED_COORDINATOR' || role === 'FACILITY_ADMIN' || role === 'DUTY_PHYSICIAN',
        true,
      ]
    );
    addCount('hospital_staff');
  }

  // ---------------------------------------------------------------------------
  // 7. Ambulances Fleet Enrichment: Crews (24+), Crew Members (27+), Shifts,
  //    Readiness Checks, Equipment, Equipment Checks, Location/Status History
  // ---------------------------------------------------------------------------
  const allAmbsRes = await tx.query<{
    id: string;
    vehicle_code: string;
    operator_id: string;
    operational_status: string;
    current_latitude: number | null;
    current_longitude: number | null;
  }>(
    `SELECT id, vehicle_code, operator_id, operational_status, current_latitude, current_longitude
     FROM ambulances WHERE tenant_id = $1 ORDER BY vehicle_code ASC`,
    [SEED_IDS.tenantDemo]
  );
  const allAmbs = allAmbsRes.rows;

  const certRoles = ['CREW_LEAD', 'PARAMEDIC', 'DRIVER_EMT', 'EMT_BASIC', 'CRITICAL_CARE_NURSE'] as const;
  const crewMemberNames = [
    'Arjun Negi [DEMO]', 'Sonia Gill [DEMO]', 'Ramesh Bisht [DEMO]', 'Pankaj Rana [DEMO]',
    'Kavita Joshi [DEMO]', 'Mahesh Saini [DEMO]', 'Jyoti Sharma [DEMO]', 'Vijender Singh [DEMO]',
    'Deepa Verma [DEMO]', 'Satish Chauhan [DEMO]', 'Nirmala Devi [DEMO]', 'Ashish Tiwari [DEMO]',
    'Sunil Kumar [DEMO]', 'Mamta Kumari [DEMO]', 'Rajinder Kaur [DEMO]', 'Lokesh Yadav [DEMO]',
    'Bharti Patel [DEMO]', 'Naresh Rawat [DEMO]',
  ] as const;

  const existingShiftsRes = await tx.query<{ count: string }>(`SELECT COUNT(*)::text AS count FROM crew_shift_records`);
  void existingShiftsRes;

  for (let i = 0; i < 18; i++) {
    const amb = allAmbs[(i + 9) % allAmbs.length]!; // prioritize Tricity ambulances without crews
    const crewCode = `CREW-EXP-${String(i + 1).padStart(2, '0')}`;
    const crewId = deterministicUuid(`exp:crew:${crewCode}`);
    await tx.query(
      `INSERT INTO ambulance_crews (id, ambulance_id, crew_code, shift_label, is_active, created_at)
       VALUES ($1,$2,$3,$4,TRUE,$5)
       ON CONFLICT (crew_code) DO NOTHING`,
      [crewId, amb.id, crewCode, i % 3 === 0 ? 'Morning Shift (06:00-14:00)' : i % 3 === 1 ? 'Afternoon Shift (14:00-22:00)' : 'Night Shift (22:00-06:00)', addMinutes(SIM_CLOCK, -480)]
    );
    const actualCrew = await tx.query<{ id: string }>(
      `SELECT id FROM ambulance_crews WHERE crew_code = $1 LIMIT 1`,
      [crewCode]
    );
    const finalCrewId = actualCrew.rows[0]?.id ?? crewId;
    addCount('ambulance_crews');

    const crewUserId = await ensureDemoUser({
      key: `crew-exp-${i + 1}`,
      email: `crew.exp${String(i + 1).padStart(2, '0')}@demo.lifeline.test`,
      displayName: crewMemberNames[i]!,
      phone: `+91-98000-${String(70000 + i).slice(0, 5)}`,
      roleCode: 'AMBULANCE_CREW',
      orgId: SEED_IDS.orgOpMetro,
      orgRole: certRoles[i % certRoles.length]!,
    });

    await tx.query(
      `INSERT INTO crew_members (id, operator_id, user_id, crew_id, display_name, certification_role, credential_reference, status, is_demo, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,TRUE,$9)
       ON CONFLICT (id) DO NOTHING`,
      [
        deterministicUuid(`exp:cm:${crewCode}`),
        amb.operator_id,
        crewUserId,
        finalCrewId,
        crewMemberNames[i]!,
        certRoles[i % certRoles.length]!,
        `DEMO-EMS-${String(3001 + i)}`,
        i === 17 ? 'OFF_DUTY' : 'ACTIVE',
        addMinutes(SIM_CLOCK, -1200),
      ]
    );
    addCount('crew_members');

    const shiftId = deterministicUuid(`exp:shift:${crewCode}`);
    const checkinStatus = (['ACKNOWLEDGED', 'RENEWED', 'UNCONFIRMED', 'ISSUE_REPORTED'] as const)[i % 4]!;
    await tx.query(
      `INSERT INTO crew_shift_records (
         id, crew_id, ambulance_id, duty_status, shift_start, shift_end, confirmed_by_user_id,
         confirmed_at, created_at, assigned_supervisor_id, checkin_status, last_checkin_at,
         next_checkin_due, shift_status
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
       ON CONFLICT (id) DO NOTHING`,
      [
        shiftId,
        finalCrewId,
        amb.id,
        i === 17 ? 'OFF_DUTY' : i % 6 === 5 ? 'BREAK' : 'ON_DUTY',
        addMinutes(SIM_CLOCK, -240),
        addMinutes(SIM_CLOCK, 240),
        SEED_IDS.userAdmin,
        addMinutes(SIM_CLOCK, -230),
        addMinutes(SIM_CLOCK, -240),
        SEED_IDS.userAdmin,
        checkinStatus,
        addMinutes(SIM_CLOCK, -35),
        addMinutes(SIM_CLOCK, 85),
        i === 17 ? 'CLOSED' : 'ACTIVE',
      ]
    );
    addCount('crew_shift_records');

    await tx.query(
      `INSERT INTO shift_readiness_checks (
         id, tenant_id, shift_id, ambulance_id, crew_member_user_id, response,
         validity_minutes, acknowledged_at, valid_until, idempotency_key, disclaimer
       ) VALUES ($1,$2,$3,$4,$5,$6,120,$7,$8,$9,'Synthetic demo readiness check — not live clinical clearance.')
       ON CONFLICT (shift_id, idempotency_key) DO NOTHING`,
      [
        deterministicUuid(`exp:src:${crewCode}`),
        SEED_IDS.tenantDemo,
        shiftId,
        amb.id,
        crewUserId,
        checkinStatus === 'ISSUE_REPORTED' ? 'NO_ISSUE' : 'YES_READY',
        addMinutes(SIM_CLOCK, -35),
        addMinutes(SIM_CLOCK, 85),
        `exp-src-${crewCode}`,
      ]
    );
    addCount('shift_readiness_checks');
  }

  // Equipment, Equipment Checks, Location & Status History across all 36 ambulances
  const eqItems = [
    ['OXYGEN_CYL', 'Medical Oxygen Cylinder (D-Type)', true],
    ['DEFIBRILLATOR', 'Automated External Defibrillator', true],
    ['STRETCHER', 'Auto-Loading Hydraulic Stretcher', true],
    ['VENTILATOR', 'Portable Transport Ventilator', false],
  ] as const;

  for (let i = 0; i < allAmbs.length; i++) {
    const amb = allAmbs[i]!;
    const [eqCode, eqName, mandatory] = eqItems[i % eqItems.length]!;
    const eqId = deterministicUuid(`exp:eq:${amb.vehicle_code}:${eqCode}`);
    await tx.query(
      `INSERT INTO ambulance_equipment (id, ambulance_id, equipment_code, equipment_name, is_mandatory, quantity, operational_condition)
       VALUES ($1,$2,$3,$4,$5,1,$6)
       ON CONFLICT (ambulance_id, equipment_code) DO NOTHING`,
      [eqId, amb.id, eqCode, eqName, mandatory, i % 9 === 8 ? 'MISSING' : i % 7 === 6 ? 'DEGRADED' : 'OPERATIONAL']
    );
    const existingEq = await tx.query<{ id: string }>(
      `SELECT id FROM ambulance_equipment WHERE ambulance_id = $1 AND equipment_code = $2 LIMIT 1`,
      [amb.id, eqCode]
    );
    const finalEqId = existingEq.rows[0]?.id ?? eqId;
    addCount('ambulance_equipment');

    await tx.query(
      `INSERT INTO ambulance_equipment_checks (id, ambulance_id, equipment_id, checked_by_user_id, check_status, checklist_notes, checked_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7)
       ON CONFLICT (id) DO NOTHING`,
      [
        deterministicUuid(`exp:eqchk:${amb.vehicle_code}`),
        amb.id,
        finalEqId,
        SEED_IDS.userCrewC3,
        i % 9 === 8 ? 'FAILED' : i % 7 === 6 ? 'INCOMPLETE' : 'PASSED',
        `[DEMO] Routine pre-shift check for ${eqName} on ${amb.vehicle_code}.`,
        addMinutes(SIM_CLOCK, -(25 + i * 3)),
      ]
    );
    addCount('ambulance_equipment_checks');

    // Breadcrumb location trail (2 points per ambulance where coords exist)
    if (amb.current_latitude != null && amb.current_longitude != null) {
      for (let step = 1; step <= 2; step++) {
        const lhId = 9000 + i * 10 + step;
        await tx.query(
          `INSERT INTO ambulance_location_history (id, ambulance_id, latitude, longitude, heading_deg, speed_kph, accuracy_meters, location_source, is_simulated, recorded_at, received_at)
           OVERRIDING SYSTEM VALUE
           VALUES ($1,$2,$3,$4,$5,$6,8.5,'SIMULATION',TRUE,$7,$7)
           ON CONFLICT (id) DO NOTHING`,
          [
            lhId,
            amb.id,
            amb.current_latitude - step * 0.004,
            amb.current_longitude - step * 0.003,
            (i * 37 + step * 15) % 360,
            24 + (i % 35),
            addMinutes(SIM_CLOCK, -(step * 8)),
          ]
        );
        addCount('ambulance_location_history');
      }
    }

    const shId = 9000 + i;
    await tx.query(
      `INSERT INTO ambulance_status_history (id, ambulance_id, previous_status, new_status, changed_by_user_id, reason, source, changed_at)
       OVERRIDING SYSTEM VALUE
       VALUES ($1,$2,'STANDBY',$3,$4,$5,'DEMO_EXPANDED_SEED',$6)
       ON CONFLICT (id) DO NOTHING`,
      [
        shId,
        amb.id,
        amb.operational_status,
        SEED_IDS.userDispatcher,
        `[DEMO] Shift status transition for ${amb.vehicle_code}.`,
        addMinutes(SIM_CLOCK, -(40 + i * 5)),
      ]
    );
    addCount('ambulance_status_history');
  }

  // Keep sequences past our explicit BIGINT ids for future runtime inserts
  await tx.query(
    `SELECT setval(pg_get_serial_sequence('ambulance_location_history','id'), GREATEST((SELECT COALESCE(MAX(id),1) FROM ambulance_location_history), 10000))`
  );
  await tx.query(
    `SELECT setval(pg_get_serial_sequence('ambulance_status_history','id'), GREATEST((SELECT COALESCE(MAX(id),1) FROM ambulance_status_history), 10000))`
  );

  // ---------------------------------------------------------------------------
  // 8. Missions, Assignments, Participants, Clinical Records, Notes & Docs
  // ---------------------------------------------------------------------------
  const missionsRes = await tx.query<{
    id: string;
    mission_code: string;
    current_state: string;
    emergency_request_id: string;
    incident_category_code: string | null;
  }>(
    `SELECT cm.id, cm.mission_code, cm.current_state, cm.emergency_request_id, ic.code AS incident_category_code
     FROM care_missions cm
     JOIN emergency_requests er ON er.id = cm.emergency_request_id
     LEFT JOIN incident_categories ic ON ic.id = er.incident_category_id
     WHERE cm.tenant_id = $1
     ORDER BY cm.created_at DESC
     LIMIT 60`,
    [SEED_IDS.tenantDemo]
  );
  const missions = missionsRes.rows;

  const referralsRes = await tx.query<{
    id: string;
    care_mission_id: string;
    receiving_hospital_id: string;
    status: string;
    public_reference: string | null;
    token_id: string | null;
  }>(
    `SELECT rr.id, rr.care_mission_id, rr.receiving_hospital_id, rr.status,
            rt.public_reference, rt.id AS token_id
     FROM referral_requests rr
     JOIN care_missions cm ON cm.id = rr.care_mission_id
     LEFT JOIN referral_tokens rt ON rt.referral_request_id = rr.id
     WHERE cm.tenant_id = $1
     ORDER BY rr.created_at DESC
     LIMIT 40`,
    [SEED_IDS.tenantDemo]
  );
  const referrals = referralsRes.rows;

  // Historical COMPLETED ambulance assignments (avoids partial unique index conflicts)
  const sampleMissionSlice = missions.slice(0, 26);
  for (let i = 0; i < sampleMissionSlice.length; i++) {
    const m = sampleMissionSlice[i]!;
    const amb = allAmbs[(i + 5) % allAmbs.length]!;
    await tx.query(
      `INSERT INTO ambulance_assignments (
         id, care_mission_id, ambulance_id, decided_by_user_id, assignment_status,
         is_override, override_reason, decline_reason_code, assigned_at, acknowledged_at, completed_at
       ) VALUES ($1,$2,$3,$4,$5,FALSE,NULL,$6,$7,$8,$9)
       ON CONFLICT (id) DO NOTHING`,
      [
        deterministicUuid(`exp:assign:${m.mission_code}`),
        m.id,
        amb.id,
        dispatcherUserIds[i % dispatcherUserIds.length]!,
        i % 7 === 6 ? 'DECLINED' : 'COMPLETED',
        i % 7 === 6 ? 'MECHANICAL_ISSUE' : null,
        addMinutes(SIM_CLOCK, -(180 + i * 15)),
        addMinutes(SIM_CLOCK, -(175 + i * 15)),
        addMinutes(SIM_CLOCK, -(130 + i * 15)),
      ]
    );
    addCount('ambulance_assignments');
  }

  // Mission participants: give Kiran (patient), Sanjay (clinician), Vikram (crew), Northgate (hospital) rich queues!
  for (let i = 0; i < Math.min(20, missions.length); i++) {
    const m = missions[i]!;
    const pUserId = i < 8 ? SEED_IDS.userPatient1 : patientUserIds[i % patientUserIds.length]!;
    const cInfo = i < 10
      ? clinicianIds[0]!
      : clinicianIds[i % clinicianIds.length]!;

    // Patient participant
    await tx.query(
      `INSERT INTO mission_participants (id, care_mission_id, organization_id, user_id, participant_role, access_scope, joined_at)
       VALUES ($1,$2,$3,$4,'PATIENT','PATIENT_LIMITED',$5)
       ON CONFLICT (id) DO NOTHING`,
      [deterministicUuid(`exp:mp:pat:${m.mission_code}`), m.id, SEED_IDS.orgDispatch, pUserId, addMinutes(SIM_CLOCK, -(120 + i * 10))]
    );
    // In expanded demo profile, assign 12 Tricity missions to primary demo patient Kiran Desai
    // so the Patient Dashboard & Medical Records card visibly display a rich mission history.
    if (i < 12 && kiranProfileId) {
      await tx.query(
        `UPDATE emergency_requests SET requester_user_id = $1 WHERE id = $2`,
        [SEED_IDS.userPatient1, m.emergency_request_id]
      );
      await tx.query(
        `UPDATE care_missions SET patient_profile_id = $1 WHERE id = $2`,
        [kiranProfileId, m.id]
      );
    }
    // Clinician participant
    await tx.query(
      `INSERT INTO mission_participants (id, care_mission_id, organization_id, user_id, participant_role, access_scope, joined_at)
       VALUES ($1,$2,$3,$4,'CLINICIAN','CLINICAL_AUTHOR',$5)
       ON CONFLICT (id) DO NOTHING`,
      [deterministicUuid(`exp:mp:clin:${m.mission_code}`), m.id, cInfo.orgId, cInfo.userId, addMinutes(SIM_CLOCK, -(110 + i * 10))]
    );
    // Crew participant
    await tx.query(
      `INSERT INTO mission_participants (id, care_mission_id, organization_id, user_id, participant_role, access_scope, joined_at)
       VALUES ($1,$2,$3,$4,'AMBULANCE_CREW','ASSIGNED_CREW',$5)
       ON CONFLICT (id) DO NOTHING`,
      [deterministicUuid(`exp:mp:crew:${m.mission_code}`), m.id, SEED_IDS.orgOpMetro, SEED_IDS.userCrewC3, addMinutes(SIM_CLOCK, -(100 + i * 10))]
    );
    addCount('mission_participants', 3);

    // Emergency assessment
    const sev = (['CRITICAL', 'HIGH', 'MODERATE', 'LOW'] as const)[i % 4]!;
    await tx.query(
      `INSERT INTO emergency_assessments (
         id, emergency_request_id, recorded_by_user_id, source_authority, severity_classification,
         required_vehicle_category, required_capability_code, operational_summary, recorded_at
       ) VALUES ($1,$2,$3,'AUTHORIZED_DISPATCHER',$4,$5,'EMERGENCY_ED',$6,$7)
       ON CONFLICT (id) DO NOTHING`,
      [
        deterministicUuid(`exp:ea:${m.mission_code}`),
        m.emergency_request_id,
        dispatcherUserIds[i % dispatcherUserIds.length]!,
        sev,
        sev === 'CRITICAL' ? 'ALS' : 'BLS',
        `[DEMO] Triage assessment for ${m.mission_code}: ${m.incident_category_code ?? 'EMERGENCY'} (${sev}).`,
        addMinutes(SIM_CLOCK, -(115 + i * 10)),
      ]
    );
    addCount('emergency_assessments');

    // Mission notes
    const scopes = ['CARE_TEAM', 'INTERNAL_DISPATCH', 'PATIENT_VISIBLE'] as const;
    await tx.query(
      `INSERT INTO mission_notes (id, care_mission_id, author_user_id, visibility_scope, body, created_at)
       VALUES ($1,$2,$3,$4,$5,$6)
       ON CONFLICT (id) DO NOTHING`,
      [
        deterministicUuid(`exp:mnote:${m.mission_code}`),
        m.id,
        i % 2 === 0 ? cInfo.userId : dispatcherUserIds[i % dispatcherUserIds.length]!,
        scopes[i % scopes.length]!,
        `[DEMO] Field coordination note #${i + 1} for ${m.mission_code}: vitals trend stable; receiving bay briefed.`,
        addMinutes(SIM_CLOCK, -(90 + i * 8)),
      ]
    );
    addCount('mission_notes');

    // Mission documents
    const docKinds = ['REFERRAL_SUMMARY', 'CONSENT_RECORD', 'HANDOVER_SHEET', 'INCIDENT_PHOTO'] as const;
    const visScopes = ['CLINICIAN', 'HOSPITAL', 'DISPATCH', 'ADMIN'] as const;
    await tx.query(
      `INSERT INTO mission_documents (id, care_mission_id, uploaded_by_user_id, document_kind, storage_key, sha256_checksum, visibility_scope, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       ON CONFLICT (id) DO NOTHING`,
      [
        deterministicUuid(`exp:mdoc:${m.mission_code}`),
        m.id,
        cInfo.userId,
        docKinds[i % docKinds.length]!,
        `demo/synthetic/${m.mission_code.toLowerCase()}/${docKinds[i % docKinds.length]!.toLowerCase()}.pdf`,
        hashReferralSecret(`doc-checksum-${m.mission_code}-${i}`),
        visScopes[i % visScopes.length]!,
        addMinutes(SIM_CLOCK, -(85 + i * 7)),
      ]
    );
    addCount('mission_documents');
  }

  // Mission exceptions (16 records)
  const excTypes = ['NO_ELIGIBLE_AMBULANCE', 'HOSPITAL_DECLINED', 'AMBULANCE_DECLINED', 'NETWORK_INTERRUPTION', 'INCOMPLETE_LOCATION'] as const;
  for (let i = 0; i < Math.min(16, missions.length); i++) {
    const m = missions[i]!;
    await tx.query(
      `INSERT INTO mission_exceptions (
         id, care_mission_id, tenant_id, exception_type, severity, status, summary, detail,
         raised_by_user_id, resolved_by_user_id, resolution_note, raised_at, resolved_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,$11,$12,$13)
       ON CONFLICT (id) DO NOTHING`,
      [
        deterministicUuid(`exp:mexc:${m.mission_code}`),
        m.id,
        SEED_IDS.tenantDemo,
        excTypes[i % excTypes.length]!,
        (['INFO', 'WARNING', 'HIGH', 'CRITICAL'] as const)[i % 4]!,
        i % 3 === 0 ? 'OPEN' : i % 3 === 1 ? 'ACKNOWLEDGED' : 'RESOLVED',
        `[DEMO] ${excTypes[i % excTypes.length]!.replaceAll('_', ' ')} on ${m.mission_code}`,
        JSON.stringify({ note: 'Synthetic operational exception recorded during Tricity multi-agency simulation.', synthetic: true }),
        dispatcherUserIds[i % dispatcherUserIds.length]!,
        i % 3 === 2 ? SEED_IDS.userAdmin : null,
        i % 3 === 2 ? 'Resolved via alternate routing / backup unit reassignment.' : null,
        addMinutes(SIM_CLOCK, -(75 + i * 12)),
        i % 3 === 2 ? addMinutes(SIM_CLOCK, -(40 + i * 10)) : null,
      ]
    );
    addCount('mission_exceptions');
  }

  // Mission closures (add up to 20 total linked to CLOSED missions)
  const closedMissionsRes = await tx.query<{ id: string; mission_code: string }>(
    `SELECT id, mission_code FROM care_missions
     WHERE tenant_id = $1 AND current_state IN ('CLOSED','MISSION_COMPLETED','CANCELLED')
     LIMIT 25`,
    [SEED_IDS.tenantDemo]
  );
  for (let i = 0; i < Math.min(20, closedMissionsRes.rows.length); i++) {
    const cm = closedMissionsRes.rows[i]!;
    await tx.query(
      `INSERT INTO mission_closures (id, care_mission_id, closure_type, closed_by_user_id, closure_evidence_ref, summary, closed_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7)
       ON CONFLICT (care_mission_id) DO NOTHING`,
      [
        deterministicUuid(`exp:closure:${cm.mission_code}`),
        cm.id,
        i % 5 === 4 ? 'RESOLVED_ON_SCENE' : 'HANDOVER_COMPLETED',
        dispatcherUserIds[i % dispatcherUserIds.length]!,
        `CLS-REF-${cm.mission_code}`,
        `[DEMO] Verified closure for ${cm.mission_code} with audit trail intact.`,
        addMinutes(SIM_CLOCK, -(60 + i * 30)),
      ]
    );
    addCount('mission_closures');
  }

  // ---------------------------------------------------------------------------
  // 9. Referral Packets, Versions, Authorship, Reviews, Clarifications,
  //    Decisions, Recipients, Handovers, Notifications & Family Requests
  // ---------------------------------------------------------------------------
  const refBatch = referrals.slice(0, 22);
  const northgateHosp = allHospitals.find((h) => h.organization_id === SEED_IDS.orgHospNorthgate);
  const primaryClinician = clinicianIds.find((c) => c.orgId === SEED_IDS.orgHospCity) ?? clinicianIds[0];

  for (let i = 0; i < refBatch.length; i++) {
    const r = refBatch[i]!;
    const clin = clinicianIds[i % clinicianIds.length]!;
    // Ensure primary demo clinician (Sanjay) & Northgate Hospital have rich queues in expanded demo mode
    if (primaryClinician && i < 16) {
      await tx.query(
        `INSERT INTO mission_participants (id, care_mission_id, organization_id, user_id, participant_role, access_scope, joined_at)
         VALUES ($1,$2,$3,$4,'CLINICIAN','CLINICAL_AUTHOR',$5)
         ON CONFLICT (id) DO NOTHING`,
        [
          deterministicUuid(`exp:mp:refclin:${r.id}`),
          r.care_mission_id,
          primaryClinician.orgId,
          primaryClinician.userId,
          addMinutes(SIM_CLOCK, -(110 + i * 4)),
        ]
      );
      addCount('mission_participants');
    }
    if (northgateHosp && r.token_id && r.receiving_hospital_id !== northgateHosp.id && i < 16) {
      await tx.query(
        `INSERT INTO referral_recipients (
           id, referral_request_id, referral_token_id, hospital_id, priority_rank,
           suitability_rationale, recipient_status, sent_at
         ) VALUES ($1,$2,$3,$4,2,'Secondary receiving backup hospital for Tricity coordination [DEMO].','PENDING',$5)
         ON CONFLICT (referral_request_id, hospital_id) DO NOTHING`,
        [
          deterministicUuid(`exp:rrec:ng:${r.id}`),
          r.id,
          r.token_id,
          northgateHosp.id,
          addMinutes(SIM_CLOCK, -(95 + i * 3)),
        ]
      );
      addCount('referral_recipients');
    }
    const pktId = deterministicUuid(`exp:rpkt:${r.id}`);
    await tx.query(
      `INSERT INTO referral_packets (id, referral_request_id, care_mission_id, latest_version_number, created_at)
       VALUES ($1,$2,$3,2,$4)
       ON CONFLICT (referral_request_id) DO NOTHING`,
      [pktId, r.id, r.care_mission_id, addMinutes(SIM_CLOCK, -(120 + i * 8))]
    );
    const actualPkt = await tx.query<{ id: string }>(
      `SELECT id FROM referral_packets WHERE referral_request_id = $1 LIMIT 1`,
      [r.id]
    );
    const finalPktId = actualPkt.rows[0]?.id ?? pktId;
    addCount('referral_packets');

    const v1Id = deterministicUuid(`exp:rpv:${r.id}:1`);
    const v2Id = deterministicUuid(`exp:rpv:${r.id}:2`);
    const payloadV1 = {
      source: 'SYNTHETIC_DEMO_PACKET',
      patientSummary: `Synthetic case summary #${i + 1} — monitored transfer.`,
      vitals: { heartRateBpm: 74 + (i % 28), spo2Percent: 94 + (i % 6), temperatureC: 36.6 + (i % 3) * 0.3, systolicMmHg: 118 + (i % 30), diastolicMmHg: 76 + (i % 16) },
      allergies: i % 3 === 0 ? 'Penicillin (reported)' : i % 3 === 1 ? 'None reported' : 'Sulfonamides (reported)',
      observations: 'Initial field assessment captured during ambulance dispatch.',
    };
    const payloadV2 = {
      ...payloadV1,
      vitals: { ...payloadV1.vitals, spo2Percent: Math.min(100, payloadV1.vitals.spo2Percent + 1) },
      observations: 'Updated en-route vitals confirmed; receiving team notified.',
    };

    for (const [ver, vId, payload, reason] of [
      [1, v1Id, payloadV1, 'Initial synthetic referral packet'],
      [2, v2Id, payloadV2, 'En-route vitals & clinician update'],
    ] as const) {
      await tx.query(
        `INSERT INTO referral_packet_versions (
           id, referral_packet_id, version_number, information_provenance, authored_by_user_id,
           summary_payload, change_reason, requires_reacknowledgement, created_at
         ) VALUES ($1,$2,$3,'CLINICIAN_ENTERED',$4,$5::jsonb,$6,$7,$8)
         ON CONFLICT (referral_packet_id, version_number) DO NOTHING`,
        [vId, finalPktId, ver, clin.userId, JSON.stringify(payload), reason, ver === 2, addMinutes(SIM_CLOCK, -(115 - ver * 15 + i * 5))]
      );
      addCount('referral_packet_versions');
    }

    const actualV2 = await tx.query<{ id: string }>(
      `SELECT id FROM referral_packet_versions WHERE referral_packet_id = $1 AND version_number = 2 LIMIT 1`,
      [finalPktId]
    );
    const finalV2Id = actualV2.rows[0]?.id ?? v2Id;
    await tx.query(
      `UPDATE referral_packets
       SET latest_version_number = GREATEST(latest_version_number, (
         SELECT COALESCE(MAX(version_number), 1) FROM referral_packet_versions WHERE referral_packet_id = $1
       ))
       WHERE id = $1`,
      [finalPktId]
    );

    await tx.query(
      `INSERT INTO referral_authorship_records (id, referral_packet_version_id, clinician_id, authorship_role, signed_at)
       VALUES ($1,$2,$3,'PRIMARY_AUTHOR',$4)
       ON CONFLICT (id) DO NOTHING`,
      [deterministicUuid(`exp:rauth:${r.id}`), finalV2Id, clin.profileId, addMinutes(SIM_CLOCK, -(95 + i * 5))]
    );
    addCount('referral_authorship_records');

    await tx.query(
      `INSERT INTO referral_review_records (id, referral_packet_version_id, reviewer_user_id, review_outcome, review_note, reviewed_at)
       VALUES ($1,$2,$3,$4,$5,$6)
       ON CONFLICT (id) DO NOTHING`,
      [
        deterministicUuid(`exp:rrev:${r.id}`),
        finalV2Id,
        clin.userId,
        (['APPROVED', 'AWAITING_REVIEW', 'NEEDS_REVISION'] as const)[i % 3]!,
        `[DEMO] Packet clinical review note #${i + 1}.`,
        addMinutes(SIM_CLOCK, -(90 + i * 4)),
      ]
    );
    addCount('referral_review_records');

    if (i < 18) {
      const cStat = (['OPEN', 'ANSWERED', 'WITHDRAWN'] as const)[i % 3]!;
      await tx.query(
        `INSERT INTO referral_clarifications (
           id, referral_request_id, requested_by_user_id, question, response_text,
           responded_by_user_id, status, requested_at, responded_at
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
         ON CONFLICT (id) DO NOTHING`,
        [
          deterministicUuid(`exp:rclar:${r.id}`),
          r.id,
          SEED_IDS.userHospNorthgate,
          `[DEMO] Please confirm current oxygen flow rate and last BP reading for referral #${i + 1}?`,
          cStat === 'ANSWERED' ? '4 L/min nasal cannula; BP 124/78 mmHg stable on monitor.' : null,
          cStat === 'ANSWERED' ? SEED_IDS.userCrewC3 : null,
          cStat,
          addMinutes(SIM_CLOCK, -(85 + i * 4)),
          cStat === 'ANSWERED' ? addMinutes(SIM_CLOCK, -(75 + i * 4)) : null,
        ]
      );
      addCount('referral_clarifications');
    }

    if (r.token_id) {
      const dec = i % 5 === 4 ? 'DECLINED' : i % 4 === 3 ? 'NEEDS_CLARIFICATION' : 'ACCEPTED';
      await tx.query(
        `INSERT INTO referral_decisions (
           id, referral_request_id, referral_token_id, hospital_id, decided_by_user_id,
           acknowledged_version_number, decision, decline_reason_code, reason_detail, conditions_note, decided_at
         ) VALUES ($1,$2,$3,$4,$5,2,$6,$7,$8,$9,$10)
         ON CONFLICT (id) DO NOTHING`,
        [
          deterministicUuid(`exp:rdec:${r.id}`),
          r.id,
          r.token_id,
          r.receiving_hospital_id,
          SEED_IDS.userHospNorthgate,
          dec,
          dec === 'DECLINED' ? 'NO_CRITICAL_CARE_BED' : null,
          `[DEMO] Decision recorded for synthetic referral #${i + 1}.`,
          dec === 'ACCEPTED' ? 'ED bay pre-assigned; notify on 5-minute ETA.' : null,
          addMinutes(SIM_CLOCK, -(70 + i * 4)),
        ]
      );
      addCount('referral_decisions');

      await tx.query(
        `INSERT INTO referral_recipients (
           id, referral_request_id, referral_token_id, hospital_id, priority_rank,
           suitability_rationale, recipient_status, sent_at, responded_at
         ) VALUES ($1,$2,$3,$4,1,$5,$6,$7,$8)
         ON CONFLICT (referral_request_id, hospital_id) DO NOTHING`,
        [
          deterministicUuid(`exp:rrec:${r.id}`),
          r.id,
          r.token_id,
          r.receiving_hospital_id,
          'Nearest verified facility with required acute capability.',
          dec === 'ACCEPTED' ? 'ACCEPTED' : dec === 'DECLINED' ? 'DECLINED' : 'NEEDS_CLARIFICATION',
          addMinutes(SIM_CLOCK, -(95 + i * 4)),
          addMinutes(SIM_CLOCK, -(70 + i * 4)),
        ]
      );
      addCount('referral_recipients');

      if (i < 17) {
        const hStat = (['HANDOVER_COMPLETED', 'ACKNOWLEDGED', 'HANDOVER_IN_PROGRESS'] as const)[i % 3]!;
        await tx.query(
          `INSERT INTO referral_handover_records (
             id, care_mission_id, referral_request_id, referral_token_id, receiving_hospital_id,
             acknowledged_by_user_id, handed_over_by_user_id, handover_status, handover_notes,
             handed_over_at, referral_match_verified, handover_reference, sending_ambulance_id,
             initiated_by_user_id, initiated_at, acknowledged_at, completed_at
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,TRUE,$11,$12,$7,$13,$14,$15)
           ON CONFLICT (handover_reference) DO NOTHING`,
          [
            deterministicUuid(`exp:hnd:${r.id}`),
            r.care_mission_id,
            r.id,
            r.token_id,
            r.receiving_hospital_id,
            SEED_IDS.userHospNorthgate,
            SEED_IDS.userCrewC3,
            hStat,
            `[DEMO] Structured bedside handover #${i + 1} verified against referral token.`,
            addMinutes(SIM_CLOCK, -(55 + i * 5)),
            `HND-EXP-${String(i + 1).padStart(4, '0')}`,
            allAmbs[i % allAmbs.length]!.id,
            addMinutes(SIM_CLOCK, -(65 + i * 5)),
            hStat !== 'HANDOVER_IN_PROGRESS' ? addMinutes(SIM_CLOCK, -(50 + i * 5)) : null,
            hStat === 'HANDOVER_COMPLETED' ? addMinutes(SIM_CLOCK, -(45 + i * 5)) : null,
          ]
        );
        addCount('referral_handover_records');
      }
    }

    const rHosp = allHospitals.find((h) => h.id === r.receiving_hospital_id);
    await tx.query(
      `INSERT INTO referral_notifications (id, referral_request_id, recipient_organization_id, event_kind, message, sent_at)
       VALUES ($1,$2,$3,$4,$5,$6)
       ON CONFLICT (id) DO NOTHING`,
      [
        deterministicUuid(`exp:rnotif:${r.id}`),
        r.id,
        rHosp?.organization_id ?? SEED_IDS.orgHospNorthgate,
        (['REFERRAL_SENT', 'PACKET_UPDATED', 'DECISION_RECORDED', 'HANDOVER_DUE'] as const)[i % 4]!,
        `[DEMO] Referral notification #${i + 1} for ${r.public_reference ?? r.id.slice(0, 8)}.`,
        addMinutes(SIM_CLOCK, -(60 + i * 3)),
      ]
    );
    addCount('referral_notifications');
  }

  // Extra family referral requests (10 from Tricity + 10 here -> 20 total)
  for (let i = 0; i < 10 && i < referrals.length; i++) {
    const r = referrals[i]!;
    const revStatuses = ['SUBMITTED', 'UNDER_REVIEW', 'ACKNOWLEDGED', 'NEEDS_INFORMATION', 'DECLINED', 'CLOSED'] as const;
    const reasons = ['REQUEST_FOR_INDEPENDENT_REVIEW', 'CONCERN_ABOUT_DESTINATION', 'REQUEST_FOR_SPECIALIST_CAPABILITY', 'FAMILY_REQUEST'] as const;
    await tx.query(
      `INSERT INTO family_referral_requests (
         id, tenant_id, request_reference, care_mission_id, original_referral_id,
         reason_category, explanation, review_status, created_at, updated_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$9)
       ON CONFLICT (request_reference) DO NOTHING`,
      [
        deterministicUuid(`exp:fam:${i}`),
        SEED_IDS.tenantDemo,
        `FAM-EXP-${String(i + 1).padStart(3, '0')}`,
        r.care_mission_id,
        r.id,
        reasons[i % reasons.length]!,
        `[DEMO] Family second-review request #${i + 1} asking for specialist confirmation.`,
        revStatuses[i % revStatuses.length]!,
        addMinutes(SIM_CLOCK, -(45 + i * 10)),
      ]
    );
    addCount('family_referral_requests');
  }

  // ---------------------------------------------------------------------------
  // 10. TRUSTNET Evidence (45+), Verification Records, Expiry Records,
  //     Org Verifications, Operational Incidents, Issues, Notifications, Audit
  // ---------------------------------------------------------------------------
  const etCodes = ['VEHICLE_READINESS', 'EQUIPMENT_CHECKLIST', 'HOSPITAL_CAPABILITY', 'FACILITY_AVAILABILITY', 'CREW_DUTY'] as const;
  const vsCodes = ['SRC-OPS-PORTAL', 'SRC-CREW-APP', 'SRC-HOSP-PORTAL', 'SRC-INSPECTOR', 'SRC-DOC-REG'] as const;

  for (let i = 0; i < 32; i++) {
    const isHosp = i < 16;
    const hosp = allHospitals[i % allHospitals.length]!;
    const amb = allAmbs[i % allAmbs.length]!;
    const resId = isHosp ? hosp.id : amb.id;
    const orgId = isHosp ? hosp.organization_id : SEED_IDS.orgOpMetro;
    const etCode = etCodes[isHosp ? 2 + (i % 2) : i % 2]!;
    const vsCode = vsCodes[i % vsCodes.length]!;
    const vState = i % 6 === 5 ? 'SUSPENDED_OUT_OF_SERVICE' : i % 5 === 4 ? 'STALE' : i % 4 === 3 ? 'REPORTED' : 'VERIFIED_CURRENT';
    const evId = deterministicUuid(`exp:ev:${i}`);
    const evPolicyId = vpByName.get('Vehicle Readiness 4h Policy') ?? firstPolicyId;

    await tx.query(
      `INSERT INTO resource_evidence (
         id, tenant_id, organization_id, resource_kind, resource_id, evidence_type_id,
         verification_source_id, policy_id, assertion_summary, evidence_payload,
         verified_by_user_id, verification_state, verified_at, expires_at,
         audit_reference, created_at, submitted_by_user_id, review_decision, rejection_reason
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11,$12,$13,$14,$15,$16,$17,$18,$19)
       ON CONFLICT (id) DO NOTHING`,
      [
        evId,
        SEED_IDS.tenantDemo,
        orgId,
        isHosp ? 'HOSPITAL' : 'AMBULANCE',
        resId,
        etByCode.get(etCode) ?? etRes.rows[0]!.id,
        vsByCode.get(vsCode) ?? vsRes.rows[0]!.id,
        evPolicyId,
        `[DEMO] ${isHosp ? hosp.facility_code : amb.vehicle_code} ${etCode.toLowerCase().replaceAll('_', ' ')} (${vState})`,
        JSON.stringify({ synthetic: true, index: i, source: vsCode }),
        vState === 'REPORTED' ? null : SEED_IDS.userAdmin,
        vState,
        vState === 'REPORTED' ? null : addMinutes(SIM_CLOCK, -(20 + i * 10)),
        vState === 'STALE' ? addMinutes(SIM_CLOCK, -30) : addMinutes(SIM_CLOCK, 180),
        `EV-EXP-${String(i + 1).padStart(4, '0')}`,
        addMinutes(SIM_CLOCK, -(30 + i * 10)),
        SEED_IDS.userDispatcher,
        vState === 'SUSPENDED_OUT_OF_SERVICE' ? 'REJECTED' : vState === 'REPORTED' ? 'PENDING' : 'APPROVED',
        vState === 'SUSPENDED_OUT_OF_SERVICE' ? 'Missing mandatory calibration certificate.' : null,
      ]
    );
    addCount('resource_evidence');

    await tx.query(
      `INSERT INTO verification_records (id, evidence_id, verifier_user_id, source_id, previous_state, resulting_state, verification_notes, recorded_at)
       VALUES ($1,$2,$3,$4,'REPORTED',$5,$6,$7)
       ON CONFLICT (id) DO NOTHING`,
      [
        deterministicUuid(`exp:vrec:${i}`),
        evId,
        SEED_IDS.userAdmin,
        vsByCode.get(vsCode) ?? vsRes.rows[0]!.id,
        vState,
        `[DEMO] Evidence review logged for EV-EXP-${String(i + 1).padStart(4, '0')}.`,
        addMinutes(SIM_CLOCK, -(15 + i * 8)),
      ]
    );
    addCount('verification_records');

    if (i < 15) {
      await tx.query(
        `INSERT INTO evidence_expiry_records (id, evidence_id, policy_id, expired_at, detected_at, previous_state, new_state, resolution_status)
         VALUES ($1,$2,$3,$4,$5,'VERIFIED_CURRENT',$6,$7)
         ON CONFLICT (id) DO NOTHING`,
        [
          deterministicUuid(`exp:eexp:${i}`),
          evId,
          evPolicyId,
          addMinutes(SIM_CLOCK, -(60 + i * 20)),
          addMinutes(SIM_CLOCK, -(50 + i * 20)),
          i % 4 === 3 ? 'UNKNOWN' : 'STALE',
          (['OPEN', 'RENEWED', 'WAIVED_BY_ADMIN'] as const)[i % 3]!,
        ]
      );
      addCount('evidence_expiry_records');
    }
  }

  // Organization verifications (18 records across organizations)
  const orgsRes = await tx.query<{ id: string; org_code: string; name: string }>(
    `SELECT id, org_code, name FROM organizations WHERE tenant_id = $1 ORDER BY org_code ASC LIMIT 20`,
    [SEED_IDS.tenantDemo]
  );
  const orgVerStatuses = ['VERIFIED', 'UNDER_REVIEW', 'SUBMITTED', 'NEEDS_INFORMATION', 'REJECTED', 'EXPIRED'] as const;
  for (let i = 0; i < Math.min(18, orgsRes.rows.length); i++) {
    const org = orgsRes.rows[i]!;
    const st = orgVerStatuses[i % orgVerStatuses.length]!;
    await tx.query(
      `INSERT INTO organization_verifications (
         id, tenant_id, organization_id, verification_status, evidence_references,
         reviewed_by_user_id, decision_reason, expires_at, reviewed_at, created_at, updated_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$10)
       ON CONFLICT (id) DO NOTHING`,
      [
        deterministicUuid(`exp:orgv:${org.org_code}`),
        SEED_IDS.tenantDemo,
        org.id,
        st,
        [`REG-${org.org_code}`, `SAFETY-${org.org_code}`],
        st === 'SUBMITTED' ? null : SEED_IDS.userAdmin,
        `[DEMO] Governance verification status (${st}) for ${org.org_code}.`,
        addMinutes(SIM_CLOCK, st === 'EXPIRED' ? -1440 : 43200),
        st === 'SUBMITTED' ? null : addMinutes(SIM_CLOCK, -(120 + i * 30)),
        addMinutes(SIM_CLOCK, -(240 + i * 30)),
      ]
    );
    addCount('organization_verifications');
  }

  // Operational incidents (18 records visible in Admin Alerts!)
  const incSeverities = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;
  const incStatuses = ['OPEN', 'ACKNOWLEDGED', 'IN_PROGRESS', 'RESOLVED'] as const;
  const incComponents = ['ED_CAPACITY', 'AMBULANCE_DISPATCH', 'TRUSTNET_VERIFICATION', 'SSE_RELAY', 'REFERRAL_ROUTING', 'FLEET_MAINTENANCE'] as const;
  for (let i = 0; i < 18; i++) {
    const st = incStatuses[i % incStatuses.length]!;
    await tx.query(
      `INSERT INTO operational_incidents (
         id, tenant_id, incident_reference, severity, source_component, summary,
         related_entity_type, related_entity_id, incident_status, owner_user_id,
         internal_note, resolution_summary, created_at, updated_at, resolved_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
       ON CONFLICT (incident_reference) DO NOTHING`,
      [
        deterministicUuid(`exp:opinc:${i}`),
        SEED_IDS.tenantDemo,
        `INC-EXP-${String(i + 1).padStart(4, '0')}`,
        incSeverities[i % incSeverities.length]!,
        incComponents[i % incComponents.length]!,
        `[DEMO] ${incComponents[i % incComponents.length]!.replaceAll('_', ' ')} alert #${i + 1} monitored in Tricity network`,
        i % 2 === 0 ? 'HOSPITAL' : 'AMBULANCE',
        i % 2 === 0 ? allHospitals[i % allHospitals.length]!.id : allAmbs[i % allAmbs.length]!.id,
        st,
        SEED_IDS.userAdmin,
        'Tracked during expanded synthetic demo operations.',
        st === 'RESOLVED' ? 'Mitigated and closed after operational check.' : null,
        addMinutes(SIM_CLOCK, -(180 + i * 25)),
        addMinutes(SIM_CLOCK, -(30 + i * 10)),
        st === 'RESOLVED' ? addMinutes(SIM_CLOCK, -(20 + i * 10)) : null,
      ]
    );
    addCount('operational_incidents');
  }

  // Operational issues (16 new -> 17 total)
  const issueCats = ['OXYGEN_READINESS', 'STRETCHER_ISSUE', 'EQUIPMENT_ISSUE', 'VEHICLE_ISSUE', 'CREW_AVAILABILITY', 'OTHER'] as const;
  for (let i = 0; i < 16; i++) {
    const amb = allAmbs[i % allAmbs.length]!;
    const resStat = (['OPEN', 'UNDER_REVIEW', 'RESOLVED', 'WAIVED'] as const)[i % 4]!;
    await tx.query(
      `INSERT INTO operational_issues (
         id, tenant_id, organization_id, ambulance_id, reported_by_user_id, issue_category, severity,
         explanation, triggered_restriction, resolution_status, resolved_by_user_id,
         resolution_note, reported_at, resolved_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
       ON CONFLICT (id) DO NOTHING`,
      [
        deterministicUuid(`exp:opiss:${i}`),
        SEED_IDS.tenantDemo,
        SEED_IDS.orgOpMetro,
        amb.id,
        SEED_IDS.userCrewC3,
        issueCats[i % issueCats.length]!,
        (['MINOR', 'MODERATE', 'CRITICAL_SAFETY'] as const)[i % 3]!,
        `[DEMO] Fleet issue report #${i + 1} on ${amb.vehicle_code}.`,
        i % 3 === 2,
        resStat,
        resStat === 'RESOLVED' || resStat === 'WAIVED' ? SEED_IDS.userAdmin : null,
        resStat === 'RESOLVED' ? 'Replaced/inspected by maintenance depot.' : null,
        addMinutes(SIM_CLOCK, -(200 + i * 15)),
        resStat === 'RESOLVED' ? addMinutes(SIM_CLOCK, -(80 + i * 10)) : null,
      ]
    );
    addCount('operational_issues');
  }

  // Notification records (32 new -> 35 total across all roles)
  const notifTargets = [
    SEED_IDS.userPatient1,
    SEED_IDS.userDispatcher,
    SEED_IDS.userCrewC3,
    SEED_IDS.userHospNorthgate,
    clinicianIds[0]?.userId ?? SEED_IDS.userAdmin,
    SEED_IDS.userAdmin,
  ];
  const channels = ['IN_APP', 'SMS_SIMULATED', 'PUSH_SIMULATED', 'EMAIL_SIMULATED'] as const;
  for (let i = 0; i < 32; i++) {
    const recipient = notifTargets[i % notifTargets.length]!;
    const m = missions[i % missions.length]!;
    const isRead = i % 3 === 0;
    await tx.query(
      `INSERT INTO notification_records (
         id, tenant_id, recipient_user_id, care_mission_id, channel, event_type,
         title, body, is_read, read_at, created_at, idempotency_key
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
       ON CONFLICT (id) DO NOTHING`,
      [
        deterministicUuid(`exp:notif:${i}`),
        SEED_IDS.tenantDemo,
        recipient,
        m.id,
        channels[i % channels.length]!,
        i % 4 === 0 ? 'MISSION_UPDATE' : i % 4 === 1 ? 'REFERRAL_STATUS' : i % 4 === 2 ? 'TRUSTNET_ALERT' : 'HANDOVER_NOTICE',
        `[DEMO] Alert #${i + 1}: ${m.mission_code}`,
        `Simulated notification for ${m.mission_code} (${m.current_state}). External delivery unconfigured.`,
        isRead,
        isRead ? addMinutes(SIM_CLOCK, -(10 + i * 2)) : null,
        addMinutes(SIM_CLOCK, -(15 + i * 6)),
        `exp-notif-${i}`,
      ]
    );
    addCount('notification_records');
  }

  // Audit events (35 new -> 56+ total)
  const auditActions = [
    'MISSION_STATUS_TRANSITIONED', 'AMBULANCE_ASSIGNED', 'REFERRAL_DECISION_RECORDED',
    'TRUSTNET_EVIDENCE_REVIEWED', 'HOSPITAL_CAPACITY_UPDATED', 'ORG_VERIFICATION_UPDATED',
    'CREW_SHIFT_CONFIRMED', 'AUDIT_EXPORT_REQUESTED',
  ] as const;
  for (let i = 0; i < 35; i++) {
    const m = missions[i % missions.length]!;
    const action = auditActions[i % auditActions.length]!;
    await tx.query(
      `INSERT INTO audit_events (
         id, tenant_id, actor_user_id, actor_role, organization_id, action, entity_type,
         entity_id, new_state_ref, reason, source, event_timestamp, received_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,'DEMO_EXPANDED_SEED',$11,$11)
       ON CONFLICT (id) DO NOTHING`,
      [
        deterministicUuid(`exp:audit:${i}`),
        SEED_IDS.tenantDemo,
        i % 2 === 0 ? SEED_IDS.userAdmin : dispatcherUserIds[i % dispatcherUserIds.length]!,
        i % 2 === 0 ? 'ADMIN' : 'DISPATCHER',
        SEED_IDS.orgDispatch,
        action,
        'CARE_MISSION',
        m.mission_code,
        JSON.stringify({ synthetic: true, missionCode: m.mission_code, action }),
        `[DEMO] Expanded audit trail event #${i + 1}`,
        addMinutes(SIM_CLOCK, -(12 + i * 9)),
      ]
    );
    addCount('audit_events');
  }

  // Route plans, versions, legs, alternatives & waypoints (16 new -> 17 total)
  for (let i = 0; i < Math.min(16, missions.length); i++) {
    const m = missions[i]!;
    const hosp = allHospitals[i % allHospitals.length]!;
    const amb = allAmbs[i % allAmbs.length]!;
    const planId = deterministicUuid(`exp:rplan:${m.mission_code}`);
    const planCode = `RPL-EXP-${String(i + 1).padStart(3, '0')}`;
    await tx.query(
      `INSERT INTO route_plans (id, care_mission_id, plan_code, active_version_number, created_at, updated_at)
       VALUES ($1,$2,$3,1,$4,$4)
       ON CONFLICT (plan_code) DO NOTHING`,
      [planId, m.id, planCode, addMinutes(SIM_CLOCK, -(100 + i * 10))]
    );
    const rvId = deterministicUuid(`exp:rver:${planCode}`);
    await tx.query(
      `INSERT INTO route_versions (id, route_plan_id, version_number, routing_provider, data_source, confidence, is_simulated, change_reason, calculated_at)
       VALUES ($1,$2,1,'SIMULATED_HAVERSINE','DEMO_EXPANDED_SEED','MEDIUM',TRUE,'Initial simulated Tricity dispatch route',$3)
       ON CONFLICT DO NOTHING`,
      [rvId, planId, addMinutes(SIM_CLOCK, -(100 + i * 10))]
    );
    const lat0 = amb.current_latitude ?? 30.73;
    const lng0 = amb.current_longitude ?? 76.78;
    const lat1 = 30.715 + (i % 7) * 0.008;
    const lng1 = 76.745 + (i % 6) * 0.012;
    const leg1Id = deterministicUuid(`exp:rleg:${planCode}:1`);
    await tx.query(
      `INSERT INTO route_legs (
         id, route_version_id, leg_sequence, leg_type, origin_label, origin_lat, origin_lng,
         destination_label, destination_lat, destination_lng, destination_hospital_id,
         distance_meters, estimated_duration_seconds, eta_min_seconds, eta_max_seconds,
         confidence, is_simulated
       ) VALUES ($1,$2,1,'AMBULANCE_TO_PICKUP',$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'MEDIUM',TRUE)
       ON CONFLICT (route_version_id, leg_sequence) DO NOTHING`,
      [
        leg1Id,
        rvId,
        amb.vehicle_code,
        lat0,
        lng0,
        `Pickup ${m.mission_code}`,
        lat1,
        lng1,
        hosp.id,
        2400 + i * 320,
        360 + i * 40,
        300 + i * 35,
        480 + i * 45,
      ]
    );
    await tx.query(
      `INSERT INTO route_alternatives (id, route_leg_id, alternative_label, distance_meters, estimated_duration_seconds, traffic_delay_seconds, is_selected, comparison_note)
       VALUES ($1,$2,'Primary Corridor (Simulated)',$3,$4,60,TRUE,'Fastest estimated corridor under simulated traffic.')
       ON CONFLICT (id) DO NOTHING`,
      [deterministicUuid(`exp:ralt:${planCode}`), leg1Id, 2400 + i * 320, 360 + i * 40]
    );
    await tx.query(
      `INSERT INTO route_waypoints (id, route_leg_id, sequence_order, label, latitude, longitude)
       VALUES ($1,$2,1,'Midpoint Junction',$3,$4)
       ON CONFLICT (id) DO NOTHING`,
      [deterministicUuid(`exp:rwp:${planCode}`), leg1Id, (lat0 + lat1) / 2, (lng0 + lng1) / 2]
    );
    addCount('route_plans');
    addCount('route_legs');
  }

  logger.info({ counts }, 'Expanded synthetic dataset completed cleanly (idempotent)');
  return counts;
}
