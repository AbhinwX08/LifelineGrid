import type { DatabaseClient } from '../config/database.js';
import { hashPassword } from '../common/security/password.js';
import { logger } from '../config/logger.js';
import { generateVitalSample } from '../modules/simulation/vitals-engine.js';
import {
  addMinutes,
  deterministicUuid,
  hashReferralSecret,
  SEED_IDS,
  SIM_CLOCK,
} from './seed-ids.js';

const DEMO_PASSWORD = process.env['DEMO_SEED_PASSWORD'] || 'LifelineDemo!2026';

// Deterministic PRNG (mulberry32) so reruns generate identical distributions & records.
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FIRST_NAMES_F = [
  'Aarohi', 'Ananya', 'Bhavna', 'Charu', 'Deepika', 'Divya', 'Gauri', 'Harleen',
  'Ishita', 'Jaspreet', 'Kavya', 'Kiran', 'Meenakshi', 'Nandini', 'Navneet', 'Pooja',
  'Priya', 'Radhika', 'Simran', 'Tanvi', 'Urvi', 'Vandana', 'Zoya', 'Sakshi',
];
const FIRST_NAMES_M = [
  'Aarav', 'Aditya', 'Ajay', 'Arjun', 'Devansh', 'Gaurav', 'Gurpreet', 'Harsh',
  'Ishaan', 'Karan', 'Manish', 'Nikhil', 'Pranav', 'Raghav', 'Rohan', 'Sahil',
  'Sandeep', 'Siddharth', 'Tarun', 'Varun', 'Vikram', 'Yash', 'Kabir', 'Mohit',
];
const LAST_NAMES = [
  'Sharma', 'Verma', 'Gill', 'Sandhu', 'Dhillon', 'Kapoor', 'Malhotra', 'Mehta',
  'Nair', 'Rao', 'Gupta', 'Aggarwal', 'Bansal', 'Chopra', 'Khanna', 'Bhatia',
  'Joshi', 'Kaur', 'Singh', 'Patel', 'Reddy', 'Iyer', 'Desai', 'Sethi',
];

const BLOOD_GROUPS = ['O+', 'A+', 'B+', 'AB+', 'O-', 'A-', 'B-', 'AB-'] as const;
const BLOOD_WEIGHTS = [0.34, 0.24, 0.27, 0.06, 0.04, 0.025, 0.02, 0.005];
const LANGUAGES = ['en', 'hi', 'pa'] as const;
const AFFORDABILITY = ['PUBLIC', 'LOW_COST', 'INSURED', 'ANY'] as const;

const SPECIALTIES = [
  'Emergency Medicine',
  'Cardiology',
  'Neurology',
  'Trauma Surgery',
  'Internal Medicine',
  'Orthopaedics',
  'Paediatrics',
  'Pulmonology',
  'Critical Care',
] as const;

const ALLERGIES_POOL = [
  'None reported', 'Penicillin', 'Sulfa drugs', 'NSAIDs', 'Aspirin',
  'Contrast dye', 'Latex', 'Peanuts', 'Seafood', 'Codeine',
];

const CHRONIC_CONDITIONS_POOL = [
  'Hypertension', 'Type 2 Diabetes Mellitus', 'Coronary Artery Disease',
  'Asthma', 'COPD', 'Hypothyroidism', 'Chronic Kidney Disease (Stage 2)',
  'Dyslipidaemia', 'Osteoarthritis', 'Migraine', 'Epilepsy', 'Anaemia',
];

interface SymptomProfile {
  categoryCode: string;
  requiredCapability: string;
  vehicleCategory: 'BLS' | 'ALS' | 'ICU' | 'FIRST_RESPONDER';
  scenarioCode: string;
  riskTier: 'LOW' | 'MODERATE' | 'HIGH' | 'CRITICAL';
  presentation: string;
  symptoms: ReadonlyArray<{
    name: string;
    system: string;
    severity: 'MILD' | 'MODERATE' | 'SEVERE';
    onset: string;
    duration: string;
    progression: 'STABLE' | 'IMPROVING' | 'WORSENING' | 'INTERMITTENT';
  }>;
  workingContext: string;
}

const SYMPTOM_PROFILES: ReadonlyArray<SymptomProfile> = [
  {
    categoryCode: 'CARDIAC_EVENT',
    requiredCapability: 'CARDIAC_STABILIZATION',
    vehicleCategory: 'ALS',
    scenarioCode: 'acute_cardiac_deterioration',
    riskTier: 'CRITICAL',
    presentation: 'Substernal chest pressure radiating to left arm',
    symptoms: [
      { name: 'Crushing chest discomfort', system: 'Cardiovascular', severity: 'SEVERE', onset: 'Sudden', duration: '35 min', progression: 'WORSENING' },
      { name: 'Diaphoresis', system: 'General', severity: 'MODERATE', onset: 'Sudden', duration: '30 min', progression: 'WORSENING' },
      { name: 'Exertional dyspnoea', system: 'Respiratory', severity: 'SEVERE', onset: 'Acute', duration: '25 min', progression: 'WORSENING' },
    ],
    workingContext: 'Synthetic suspected acute coronary syndrome presentation for coordination demo',
  },
  {
    categoryCode: 'STROKE_CONCERN',
    requiredCapability: 'STROKE_IMAGING',
    vehicleCategory: 'ALS',
    scenarioCode: 'unstable_escalation',
    riskTier: 'CRITICAL',
    presentation: 'Acute facial droop, slurred speech, right arm weakness',
    symptoms: [
      { name: 'Unilateral facial droop', system: 'Neurological', severity: 'SEVERE', onset: 'Sudden', duration: '45 min', progression: 'WORSENING' },
      { name: 'Dysarthria (slurred speech)', system: 'Neurological', severity: 'SEVERE', onset: 'Sudden', duration: '45 min', progression: 'STABLE' },
      { name: 'Right upper limb weakness', system: 'Neurological', severity: 'SEVERE', onset: 'Sudden', duration: '40 min', progression: 'WORSENING' },
    ],
    workingContext: 'Synthetic FAST-positive neurological coordination alert (non-diagnostic)',
  },
  {
    categoryCode: 'ROAD_TRAUMA',
    requiredCapability: 'TRAUMA_CARE',
    vehicleCategory: 'ALS',
    scenarioCode: 'hypotension',
    riskTier: 'HIGH',
    presentation: 'Two-wheeler collision with blunt chest/femur trauma',
    symptoms: [
      { name: 'Severe right thigh pain and deformity', system: 'Musculoskeletal', severity: 'SEVERE', onset: 'Sudden', duration: '20 min', progression: 'STABLE' },
      { name: 'Chest wall tenderness', system: 'Respiratory', severity: 'MODERATE', onset: 'Sudden', duration: '20 min', progression: 'WORSENING' },
      { name: 'Dizziness on sitting', system: 'General', severity: 'MODERATE', onset: 'Acute', duration: '15 min', progression: 'WORSENING' },
    ],
    workingContext: 'Synthetic road-traffic polytrauma transfer scenario',
  },
  {
    categoryCode: 'MEDICAL_EMERGENCY',
    requiredCapability: 'OXYGEN_SUPPORT',
    vehicleCategory: 'ALS',
    scenarioCode: 'respiratory_distress',
    riskTier: 'HIGH',
    presentation: 'Acute bronchospasm and worsening hypoxia',
    symptoms: [
      { name: 'Shortness of breath at rest', system: 'Respiratory', severity: 'SEVERE', onset: 'Gradual', duration: '2 hours', progression: 'WORSENING' },
      { name: 'Audible expiratory wheeze', system: 'Respiratory', severity: 'MODERATE', onset: 'Gradual', duration: '3 hours', progression: 'WORSENING' },
      { name: 'Productive cough', system: 'Respiratory', severity: 'MODERATE', onset: 'Subacute', duration: '2 days', progression: 'STABLE' },
    ],
    workingContext: 'Synthetic acute respiratory exacerbation coordination scenario',
  },
  {
    categoryCode: 'MEDICAL_EMERGENCY',
    requiredCapability: 'GENERAL_EMERGENCY',
    vehicleCategory: 'BLS',
    scenarioCode: 'fever_deterioration',
    riskTier: 'MODERATE',
    presentation: 'High-grade fever, rigors, tachycardia and malaise',
    symptoms: [
      { name: 'Persistent high fever (39.2 C)', system: 'Infectious', severity: 'MODERATE', onset: 'Gradual', duration: '2 days', progression: 'WORSENING' },
      { name: 'Shaking chills and rigors', system: 'General', severity: 'MODERATE', onset: 'Intermittent', duration: '6 hours', progression: 'INTERMITTENT' },
      { name: 'Diffuse myalgia and headache', system: 'Musculoskeletal', severity: 'MILD', onset: 'Gradual', duration: '2 days', progression: 'STABLE' },
    ],
    workingContext: 'Synthetic febrile illness escalation for ED assessment',
  },
  {
    categoryCode: 'GENERAL_EMERGENCY',
    requiredCapability: 'GENERAL_EMERGENCY',
    vehicleCategory: 'BLS',
    scenarioCode: 'gradual_deterioration',
    riskTier: 'MODERATE',
    presentation: 'Persistent vomiting, abdominal pain, dehydration signs',
    symptoms: [
      { name: 'Epigastric and RUQ pain', system: 'Gastrointestinal', severity: 'MODERATE', onset: 'Gradual', duration: '10 hours', progression: 'WORSENING' },
      { name: 'Recurrent bilious vomiting', system: 'Gastrointestinal', severity: 'MODERATE', onset: 'Acute', duration: '6 hours', progression: 'STABLE' },
      { name: 'Mild postural light-headedness', system: 'General', severity: 'MILD', onset: 'Gradual', duration: '4 hours', progression: 'WORSENING' },
    ],
    workingContext: 'Synthetic acute abdominal & dehydration evaluation request',
  },
  {
    categoryCode: 'INJURY',
    requiredCapability: 'TRAUMA_CARE',
    vehicleCategory: 'BLS',
    scenarioCode: 'recovery_after_intervention',
    riskTier: 'MODERATE',
    presentation: 'Workplace fall with forearm laceration and ankle sprain',
    symptoms: [
      { name: 'Left ankle swelling and inability to bear weight', system: 'Musculoskeletal', severity: 'MODERATE', onset: 'Sudden', duration: '50 min', progression: 'STABLE' },
      { name: 'Forearm laceration (controlled bleeding)', system: 'Musculoskeletal', severity: 'MILD', onset: 'Sudden', duration: '50 min', progression: 'IMPROVING' },
    ],
    workingContext: 'Synthetic musculoskeletal injury stabilization and imaging referral',
  },
  {
    categoryCode: 'PEDIATRIC_URGENT',
    requiredCapability: 'GENERAL_EMERGENCY',
    vehicleCategory: 'ALS',
    scenarioCode: 'improving_spo2',
    riskTier: 'HIGH',
    presentation: 'Paediatric stridor and post-viral tachypnoea',
    symptoms: [
      { name: 'Barking cough and mild stridor', system: 'Respiratory', severity: 'MODERATE', onset: 'Acute', duration: '4 hours', progression: 'IMPROVING' },
      { name: 'Low-grade fever', system: 'Infectious', severity: 'MILD', onset: 'Gradual', duration: '1 day', progression: 'STABLE' },
      { name: 'Reduced oral fluid intake', system: 'Gastrointestinal', severity: 'MILD', onset: 'Gradual', duration: '8 hours', progression: 'IMPROVING' },
    ],
    workingContext: 'Synthetic paediatric respiratory urgent observation scenario',
  },
  {
    categoryCode: 'OTHER_EMERGENCY',
    requiredCapability: 'GENERAL_EMERGENCY',
    vehicleCategory: 'BLS',
    scenarioCode: 'stable',
    riskTier: 'LOW',
    presentation: 'Transient vasovagal syncope, currently alert and stable',
    symptoms: [
      { name: 'Brief episode of light-headedness', system: 'Neurological', severity: 'MILD', onset: 'Sudden', duration: '2 min', progression: 'IMPROVING' },
      { name: 'Mild fatigue', system: 'General', severity: 'MILD', onset: 'Acute', duration: '40 min', progression: 'IMPROVING' },
    ],
    workingContext: 'Synthetic low-risk observation / routine follow-up coordination',
  },
  {
    categoryCode: 'CARDIAC_EVENT',
    requiredCapability: 'CARDIAC_STABILIZATION',
    vehicleCategory: 'ICU',
    scenarioCode: 'acute_event_spike',
    riskTier: 'CRITICAL',
    presentation: 'Palpitations, near-syncope and sudden hypotension',
    symptoms: [
      { name: 'Rapid irregular palpitations', system: 'Cardiovascular', severity: 'SEVERE', onset: 'Sudden', duration: '18 min', progression: 'WORSENING' },
      { name: 'Presyncope and blurred vision', system: 'Neurological', severity: 'SEVERE', onset: 'Sudden', duration: '12 min', progression: 'WORSENING' },
      { name: 'Cold clammy extremities', system: 'Cardiovascular', severity: 'MODERATE', onset: 'Acute', duration: '15 min', progression: 'WORSENING' },
    ],
    workingContext: 'Synthetic high-acuity arrhythmia & hemodynamic escalation scenario',
  },
];

const LANDMARKS = [
  { city: 'Chandigarh', locality: 'Sector 17 Plaza Belt', landmark: 'Near Central Fountain Gate', lat: 30.7398, lng: 76.7827, zone: 'ZONE-CHANDIGARH', rural: false },
  { city: 'Chandigarh', locality: 'Sector 22 Market Road', landmark: 'Opposite Kiran Cinema Bus Bay', lat: 30.7322, lng: 76.7705, zone: 'ZONE-CHANDIGARH', rural: false },
  { city: 'Chandigarh', locality: 'Sector 35 Institutional Row', landmark: 'Beside Sector 35-C Park Crossing', lat: 30.7224, lng: 76.7591, zone: 'ZONE-CHANDIGARH', rural: false },
  { city: 'Chandigarh', locality: 'Manimajra Housing Complex', landmark: 'Near Old Ropar Road Culvert', lat: 30.7155, lng: 76.8404, zone: 'ZONE-CHANDIGARH', rural: false },
  { city: 'Mohali', locality: 'Phase 7 Industrial Corridor', landmark: 'Opposite YPS Chowk Signal', lat: 30.7069, lng: 76.7169, zone: 'ZONE-MOHALI', rural: false },
  { city: 'Mohali', locality: 'Sector 68 Residential Block', landmark: 'Near Community Water Tank', lat: 30.6911, lng: 76.7278, zone: 'ZONE-MOHALI', rural: false },
  { city: 'Mohali', locality: 'Kharar Highway Extension', landmark: 'Near NH-21 Flyover Ramp', lat: 30.7441, lng: 76.6472, zone: 'ZONE-MOHALI', rural: true },
  { city: 'Panchkula', locality: 'Sector 11 Inner Avenue', landmark: 'Opposite HAFED Chowk', lat: 30.6941, lng: 76.8442, zone: 'ZONE-PANCHKULA', rural: false },
  { city: 'Panchkula', locality: 'Sector 20 Housing Sector', landmark: 'Near Ghaggar Bridge Approach', lat: 30.6731, lng: 76.8634, zone: 'ZONE-PANCHKULA', rural: false },
  { city: 'Panchkula', locality: 'Pinjore Rural Link Road', landmark: 'Near Old Primary School Gate', lat: 30.7933, lng: 76.9182, zone: 'ZONE-PANCHKULA', rural: true },
];

const MISSION_STATES_POOL = [
  'CLOSED', 'MISSION_COMPLETED', 'FACILITY_ACCEPTED', 'EN_ROUTE_TO_HOSPITAL',
  'EN_ROUTE_TO_PICKUP', 'ASSIGNED', 'AWAITING_ALLOCATION', 'RECEIVED',
  'FACILITY_COORDINATION_PENDING', 'ESCALATED', 'CANCELLED',
] as const;

const REFERRAL_STATUSES_POOL = [
  'ACCEPTED', 'PENDING', 'DECLINED', 'NEEDS_CLARIFICATION',
  'CAPACITY_UNCONFIRMED', 'EXPIRED', 'CANCELLED', 'HANDOVER_ACKNOWLEDGED',
] as const;

function pickWeighted<T>(items: readonly T[], weights: readonly number[], r: number): T {
  let acc = 0;
  for (let i = 0; i < items.length; i++) {
    acc += weights[i]!;
    if (r <= acc) return items[i]!;
  }
  return items[items.length - 1]!;
}

/**
 * 10× Additive, Deterministic, Idempotent Synthetic Dataset Scale-Up.
 *
 * Preserves ALL existing records, schemas, constraints, and controlled vocabularies:
 *  - +180 patient profiles (20 -> 200, 10×) + users/roles + 270 emergency contacts
 *  - +162 clinicians (18 -> 180, 10× across 18 hospitals) + credentials + authorizations
 *  - +36 ambulances + 36 crews/members/shifts + 108 simulated GPS breadcrumbs
 *  - +99 fresh department facility_capacity_records (valid available <= total)
 *  - +360 emergency_requests, assessments, incident_locations, care_missions, notes, events, participants
 *  - +1,080 longitudinal patient_vitals_observations (incl. 40-sample ECG strips & quality anomalies)
 *  - +180 referral_requests, SHA-256 tokens, recipients, packets/versions (rich symptom JSON), authorships, reviews
 *  - +180 audit_events & +180 IN_APP notification_records (with read_at set whenever is_read=true)
 *
 * SAFETY: Strictly disabled when NODE_ENV=production. Zero deletes/truncates.
 */
export async function seedScale10xDataset(tx: DatabaseClient): Promise<Record<string, number>> {
  if (process.env['NODE_ENV'] === 'production') {
    throw new Error('SAFETY BLOCK: Refusing to seed synthetic 10x dataset in production.');
  }

  const startedAt = Date.now();
  const rand = rng(2026122701);
  const demoPasswordHash = await hashPassword(DEMO_PASSWORD);
  const counts: Record<string, number> = {};
  const bump = (k: string, n = 1) => {
    counts[k] = (counts[k] ?? 0) + n;
  };

  // Dynamic lookups so we respect existing IDs & vocabularies on every DB engine.
  const roles = await tx.query<{ id: string; code: string }>(`SELECT id, code FROM roles`);
  const roleIdByCode = new Map(roles.rows.map((r) => [r.code, r.id]));
  const patientRoleId = roleIdByCode.get('PATIENT')!;
  const clinicianRoleId = roleIdByCode.get('CLINICIAN')!;
  const crewRoleId = roleIdByCode.get('AMBULANCE_CREW')!;

  const cats = await tx.query<{ id: string; code: string }>(`SELECT id, code FROM incident_categories`);
  const catByCode = new Map(cats.rows.map((c) => [c.code, c.id]));
  const fallbackCatId = cats.rows[0]!.id;

  const zones = await tx.query<{ id: string; zone_code: string; jurisdiction_code: string }>(
    `SELECT id, zone_code, jurisdiction_code FROM ambulance_service_zones`
  );
  const zoneByCode = new Map(zones.rows.map((z) => [z.zone_code, z]));
  const fallbackZone = zones.rows[0]!;

  const hospitals = await tx.query<{
    id: string;
    facility_code: string;
    organization_id: string;
    jurisdiction_code: string;
  }>(`SELECT id, facility_code, organization_id, jurisdiction_code FROM hospitals ORDER BY facility_code ASC`);
  if (hospitals.rows.length === 0) {
    throw new Error('Expected hospitals to exist before running scale10x seed.');
  }

  const depts = await tx.query<{ id: string; hospital_id: string; display_name: string }>(
    `SELECT id, hospital_id, display_name FROM hospital_departments ORDER BY hospital_id, display_name`
  );
  const deptsByHospital = new Map<string, Array<{ id: string; display_name: string }>>();
  for (const d of depts.rows) {
    const arr = deptsByHospital.get(d.hospital_id) ?? [];
    arr.push(d);
    deptsByHospital.set(d.hospital_id, arr);
  }

  const ops = await tx.query<{ id: string; organization_id: string; authorization_status: string }>(
    `SELECT id, organization_id, authorization_status FROM ambulance_operators ORDER BY id ASC`
  );
  const authOps = ops.rows.filter((o) => o.authorization_status === 'AUTHORIZED');
  const usableOps = authOps.length > 0 ? authOps : ops.rows;

  const types = await tx.query<{ id: string; code: string }>(`SELECT id, code FROM ambulance_types`);
  const typeByCode = new Map(types.rows.map((t) => [t.code, t.id]));

  const dispatchers = await tx.query<{ id: string; organization_id: string | null }>(
    `SELECT u.id, ur.organization_id FROM users u
     JOIN user_roles ur ON ur.user_id = u.id
     JOIN roles r ON r.id = ur.role_id
     WHERE r.code = 'DISPATCHER' AND u.tenant_id = $1
     ORDER BY u.email ASC`,
    [SEED_IDS.tenantDemo]
  );
  const dispUsers = dispatchers.rows;

  const rejReasons = await tx.query<{ code: string }>(`SELECT code FROM referral_rejection_reasons`);
  const rejCodes = rejReasons.rows.map((r) => r.code);

  const hospStaffRes = await tx.query<{ hospital_id: string; user_id: string }>(
    `SELECT hospital_id, user_id FROM hospital_staff WHERE status = 'ACTIVE'`
  );
  const staffByHospital = new Map<string, string>();
  for (const s of hospStaffRes.rows) {
    if (!staffByHospital.has(s.hospital_id)) staffByHospital.set(s.hospital_id, s.user_id);
  }

  // ---------------------------------------------------------------------------
  // 1. +162 Clinicians (18 -> 180, 10× across the 18 hospitals = 9 per hospital)
  // ---------------------------------------------------------------------------
  const clinicianRows: Array<{ id: string; userId: string; hospitalId: string; orgId: string; specialty: string }> = [];
  for (let i = 1; i <= 162; i++) {
    const idxStr = String(i).padStart(3, '0');
    const hosp = hospitals.rows[(i - 1) % hospitals.rows.length]!;
    const isFemale = rand() > 0.48;
    const first = isFemale
      ? FIRST_NAMES_F[Math.floor(rand() * FIRST_NAMES_F.length)]!
      : FIRST_NAMES_M[Math.floor(rand() * FIRST_NAMES_M.length)]!;
    const last = LAST_NAMES[Math.floor(rand() * LAST_NAMES.length)]!;
    const specialty = SPECIALTIES[(i - 1) % SPECIALTIES.length]!;
    const displayName = `Dr. ${first} ${last} [DEMO-${idxStr}]`;
    const email = `clinician.s10x.${idxStr}@demo.lifeline.test`;
    const userId = deterministicUuid(`s10x:clin-user:${i}`);
    const clinicianId = deterministicUuid(`s10x:clin:${i}`);
    const credState = i % 15 === 0 ? 'STALE' : i % 8 === 0 ? 'REPORTED' : 'VERIFIED_CURRENT';

    await tx.query(
      `INSERT INTO users (id, tenant_id, email, phone_reference, display_name, password_hash, status, is_demo, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,'ACTIVE',TRUE,$7,$7)
       ON CONFLICT (email) DO NOTHING`,
      [userId, SEED_IDS.tenantDemo, email, `+91-98761${String(10000 + i)}`, displayName, demoPasswordHash, addMinutes(SIM_CLOCK, -20000 - i * 30)]
    );
    await tx.query(
      `INSERT INTO user_roles (user_id, role_id, organization_id)
       SELECT $1, $2, $3
       WHERE NOT EXISTS (SELECT 1 FROM user_roles WHERE user_id = $1 AND role_id = $2)`,
      [userId, clinicianRoleId, hosp.organization_id]
    );
    await tx.query(
      `INSERT INTO organization_memberships (organization_id, user_id, membership_status, job_title, joined_at, sub_role)
       SELECT $1, $2, 'ACTIVE', $3, $4, 'CLINICIAN'
       WHERE NOT EXISTS (SELECT 1 FROM organization_memberships WHERE organization_id = $1 AND user_id = $2)`,
      [hosp.organization_id, userId, `${specialty} Consultant`, addMinutes(SIM_CLOCK, -19000)]
    );
    await tx.query(
      `INSERT INTO clinician_profiles (id, tenant_id, user_id, organization_id, display_name, specialty_area, license_reference, status, is_demo, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,'ACTIVE',TRUE,$8)
       ON CONFLICT (user_id) DO NOTHING`,
      [clinicianId, SEED_IDS.tenantDemo, userId, hosp.organization_id, displayName, specialty, `MCI-DEMO-S10X-${idxStr}`, addMinutes(SIM_CLOCK, -19000)]
    );
    await tx.query(
      `INSERT INTO professional_credentials (id, clinician_id, credential_code, issuing_body, verification_state, issued_at, expires_at)
       VALUES ($1,$2,$3,'National Medical Commission [DEMO]',$4,'2022-04-01','2028-04-01')
       ON CONFLICT (id) DO NOTHING`,
      [deterministicUuid(`s10x:clin-cred:${i}`), clinicianId, `REG-S10X-${idxStr}`, credState]
    );
    await tx.query(
      `INSERT INTO clinical_authorizations (id, clinician_id, scope_code, granted_by_user_id, is_active, valid_from, valid_until)
       VALUES ($1,$2,'REVIEW_REFERRAL_PACKET',$3,TRUE,$4,$5)
       ON CONFLICT (id) DO NOTHING`,
      [
        deterministicUuid(`s10x:clin-auth:${i}`),
        clinicianId,
        SEED_IDS.userAdmin,
        addMinutes(SIM_CLOCK, -18000),
        addMinutes(SIM_CLOCK, 525600),
      ]
    );
    clinicianRows.push({ id: clinicianId, userId, hospitalId: hosp.id, orgId: hosp.organization_id, specialty });
    bump('clinicians');
  }

  // ---------------------------------------------------------------------------
  // 2. +36 Ambulances (36 -> 72) + Crews, Members, Shifts & 108 GPS breadcrumbs
  // ---------------------------------------------------------------------------
  const ambStatuses = ['AVAILABLE', 'AVAILABLE', 'AVAILABLE', 'ASSIGNED', 'EN_ROUTE_TO_PATIENT', 'TRANSPORTING', 'RETURNING', 'OUT_OF_SERVICE'] as const;
  const ambReadiness = ['VERIFIED_CURRENT', 'VERIFIED_CURRENT', 'VERIFIED_CURRENT', 'REPORTED', 'STALE'] as const;
  const ambIds: string[] = [];
  for (let i = 1; i <= 36; i++) {
    const idxStr = String(i).padStart(2, '0');
    const op = usableOps[(i - 1) % usableOps.length]!;
    const loc = LANDMARKS[(i - 1) % LANDMARKS.length]!;
    const zone = zoneByCode.get(loc.zone) ?? fallbackZone;
    const typeCode = i % 9 === 0 ? 'ICU' : i % 3 === 0 ? 'ALS' : 'BLS';
    const typeId = typeByCode.get(typeCode) ?? types.rows[0]!.id;
    const ambId = deterministicUuid(`s10x:amb:${i}`);
    const opStatus = ambStatuses[(i - 1) % ambStatuses.length]!;
    const readyState = opStatus === 'OUT_OF_SERVICE' ? 'STALE' : ambReadiness[(i - 1) % ambReadiness.length]!;
    const lat = Number((loc.lat + (rand() - 0.5) * 0.025).toFixed(6));
    const lng = Number((loc.lng + (rand() - 0.5) * 0.025).toFixed(6));

    await tx.query(
      `INSERT INTO ambulances (
         id, tenant_id, operator_id, ambulance_type_id, service_zone_id,
         vehicle_code, registration_reference, operational_status, readiness_state,
         current_latitude, current_longitude, current_heading_deg, location_source,
         last_location_at, last_verified_at, service_capabilities, is_demo, created_at, updated_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'SIMULATION',$13,$14,$15::text[],TRUE,$16,$13)
       ON CONFLICT (vehicle_code) DO NOTHING`,
      [
        ambId,
        SEED_IDS.tenantDemo,
        op.id,
        typeId,
        zone.id,
        `AMB-S10X-${idxStr}`,
        `CH-01-S10X-${1000 + i}`,
        opStatus,
        readyState,
        lat,
        lng,
        Math.round(rand() * 359),
        addMinutes(SIM_CLOCK, -Math.floor(rand() * 25)),
        addMinutes(SIM_CLOCK, -Math.floor(rand() * 180)),
        typeCode === 'ICU'
          ? ['OXYGEN_SUPPORT', 'CARDIAC_STABILIZATION', 'VENTILATOR_SUPPORT', 'TRAUMA_CARE']
          : typeCode === 'ALS'
            ? ['OXYGEN_SUPPORT', 'CARDIAC_STABILIZATION', 'TRAUMA_CARE']
            : ['OXYGEN_SUPPORT', 'GENERAL_EMERGENCY'],
        addMinutes(SIM_CLOCK, -10000),
      ]
    );
    ambIds.push(ambId);

    // Crew user + crew + member + shift
    const crewUserId = deterministicUuid(`s10x:crew-user:${i}`);
    const crewId = deterministicUuid(`s10x:crew:${i}`);
    const memberFirst = FIRST_NAMES_M[Math.floor(rand() * FIRST_NAMES_M.length)]!;
    const memberLast = LAST_NAMES[Math.floor(rand() * LAST_NAMES.length)]!;
    await tx.query(
      `INSERT INTO users (id, tenant_id, email, phone_reference, display_name, password_hash, status, is_demo, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,'ACTIVE',TRUE,$7,$7)
       ON CONFLICT (email) DO NOTHING`,
      [crewUserId, SEED_IDS.tenantDemo, `crew.s10x.${idxStr}@demo.lifeline.test`, `+91-98762${String(10000 + i)}`, `${memberFirst} ${memberLast} [CREW-${idxStr}]`, demoPasswordHash, addMinutes(SIM_CLOCK, -12000)]
    );
    await tx.query(
      `INSERT INTO user_roles (user_id, role_id, organization_id)
       SELECT $1, $2, $3
       WHERE NOT EXISTS (SELECT 1 FROM user_roles WHERE user_id = $1 AND role_id = $2)`,
      [crewUserId, crewRoleId, op.organization_id]
    );
    await tx.query(
      `INSERT INTO organization_memberships (organization_id, user_id, membership_status, job_title, joined_at, sub_role)
       SELECT $1, $2, 'ACTIVE', 'EMT / Paramedic', $3, 'PARAMEDIC'
       WHERE NOT EXISTS (SELECT 1 FROM organization_memberships WHERE organization_id = $1 AND user_id = $2)`,
      [op.organization_id, crewUserId, addMinutes(SIM_CLOCK, -12000)]
    );
    await tx.query(
      `INSERT INTO ambulance_crews (id, ambulance_id, crew_code, shift_label, is_active, created_at)
       VALUES ($1,$2,$3,$4,TRUE,$5)
       ON CONFLICT (crew_code) DO NOTHING`,
      [crewId, ambId, `CRW-S10X-${idxStr}`, i % 2 === 0 ? 'Day Shift A' : 'Night Shift B', addMinutes(SIM_CLOCK, -10000)]
    );
    await tx.query(
      `INSERT INTO crew_members (id, operator_id, user_id, crew_id, display_name, certification_role, credential_reference, status, is_demo, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,'ACTIVE',TRUE,$8)
       ON CONFLICT (id) DO NOTHING`,
      [
        deterministicUuid(`s10x:crew-mem:${i}`),
        op.id,
        crewUserId,
        crewId,
        `${memberFirst} ${memberLast} [DEMO]`,
        typeCode === 'BLS' ? 'DRIVER_EMT' : 'PARAMEDIC',
        `EMT-S10X-${idxStr}`,
        addMinutes(SIM_CLOCK, -10000),
      ]
    );
    await tx.query(
      `INSERT INTO crew_shift_records (
         id, crew_id, ambulance_id, duty_status, shift_start, shift_end,
         confirmed_by_user_id, confirmed_at, created_at, checkin_status, last_checkin_at, next_checkin_due, shift_status
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$5,$9,$8,$10,$11)
       ON CONFLICT (id) DO NOTHING`,
      [
        deterministicUuid(`s10x:shift:${i}`),
        crewId,
        ambId,
        opStatus === 'OUT_OF_SERVICE' ? 'OFF_DUTY' : 'ON_DUTY',
        addMinutes(SIM_CLOCK, -240),
        addMinutes(SIM_CLOCK, 240),
        crewUserId,
        addMinutes(SIM_CLOCK, -30),
        opStatus === 'OUT_OF_SERVICE' ? 'EXPIRED' : 'ACKNOWLEDGED',
        addMinutes(SIM_CLOCK, 180),
        opStatus === 'OUT_OF_SERVICE' ? 'EXPIRED' : 'ACTIVE',
      ]
    );

    // 3 simulated GPS breadcrumbs per new ambulance (BIGSERIAL id — guard by count for idempotency)
    const locCntRes = await tx.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM ambulance_location_history WHERE ambulance_id = $1 AND location_source = 'SIMULATION'`,
      [ambId]
    );
    if (Number(locCntRes.rows[0]?.cnt ?? 0) === 0) {
      for (let b = 0; b < 3; b++) {
        await tx.query(
          `INSERT INTO ambulance_location_history (
             ambulance_id, latitude, longitude, heading_deg, speed_kph, accuracy_meters,
             location_source, is_simulated, recorded_at, received_at
           ) VALUES ($1,$2,$3,$4,$5,8,'SIMULATION',TRUE,$6,$6)`,
          [
            ambId,
            Number((lat - (2 - b) * 0.002).toFixed(6)),
            Number((lng - (2 - b) * 0.002).toFixed(6)),
            Math.round(rand() * 359),
            opStatus === 'AVAILABLE' ? 0 : 38 + b * 6,
            addMinutes(SIM_CLOCK, -(2 - b) * 5),
          ]
        );
        bump('ambulance_location_history');
      }
    }
    bump('ambulances');
  }

  // ---------------------------------------------------------------------------
  // 3. Fresh department capacity snapshot for every hospital department (+99)
  // ---------------------------------------------------------------------------
  for (const h of hospitals.rows) {
    const hDepts = deptsByHospital.get(h.id) ?? [];
    for (const d of hDepts) {
      const capId = deterministicUuid(`s10x:cap:${d.id}`);
      const total = d.display_name.toLowerCase().includes('icu') ? 14 : 28 + Math.floor(rand() * 24);
      const avail = Math.min(total, Math.floor(rand() * (total * 0.6 + 1)));
      const crit = Math.min(avail, d.display_name.toLowerCase().includes('icu') ? avail : Math.floor(rand() * 4));
      const status = avail === 0 ? 'DIVERTING' : avail <= 3 ? 'CONSTRAINED' : 'OPEN';
      await tx.query(
        `INSERT INTO facility_capacity_records (
           id, hospital_id, department_id, total_beds, available_beds,
           critical_care_beds_available, capacity_status, verification_state,
           source, observed_at, expires_at
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,'VERIFIED_CURRENT','SYNTHETIC_SCALE10X',$8,$9)
         ON CONFLICT (id) DO NOTHING`,
        [capId, h.id, d.id, total, avail, crit, status, addMinutes(SIM_CLOCK, -15), addMinutes(SIM_CLOCK, 225)]
      );
      bump('facility_capacity_records');
    }
  }

  // ---------------------------------------------------------------------------
  // 4. +180 Patients (20 -> 200, 10×) + Contacts, 360 Emergencies/Missions/Assessments,
  //    1,080 Vitals/ECG Observations, 180 Rich Clinical Referral Packets, Audits & Notifs
  // ---------------------------------------------------------------------------
  for (let i = 1; i <= 180; i++) {
    const idxStr = String(i).padStart(3, '0');
    const isFemale = rand() > 0.49;
    const first = isFemale
      ? FIRST_NAMES_F[Math.floor(rand() * FIRST_NAMES_F.length)]!
      : FIRST_NAMES_M[Math.floor(rand() * FIRST_NAMES_M.length)]!;
    const last = LAST_NAMES[Math.floor(rand() * LAST_NAMES.length)]!;
    const age = i % 12 === 0 ? 4 + Math.floor(rand() * 12) : i % 3 === 0 ? 58 + Math.floor(rand() * 28) : 19 + Math.floor(rand() * 40);
    const dobYear = 2026 - age;
    const dobMonth = String(1 + Math.floor(rand() * 12)).padStart(2, '0');
    const dobDay = String(1 + Math.floor(rand() * 28)).padStart(2, '0');
    const bloodGroup = pickWeighted(BLOOD_GROUPS, BLOOD_WEIGHTS, rand());
    const lang = LANGUAGES[i % LANGUAGES.length]!;
    const afford = AFFORDABILITY[i % AFFORDABILITY.length]!;
    const allergy = ALLERGIES_POOL[Math.floor(rand() * ALLERGIES_POOL.length)]!;
    const chronicCount = age >= 55 ? 2 : age >= 35 ? 1 : rand() > 0.65 ? 1 : 0;
    const comorbidities: string[] = [];
    while (comorbidities.length < chronicCount) {
      const c = CHRONIC_CONDITIONS_POOL[Math.floor(rand() * CHRONIC_CONDITIONS_POOL.length)]!;
      if (!comorbidities.includes(c)) comorbidities.push(c);
    }

    const userId = deterministicUuid(`s10x:pat-user:${i}`);
    const patientId = deterministicUuid(`s10x:pat:${i}`);
    const displayName = `${first} ${last} [DEMO]`;
    const email = `patient.s10x.${idxStr}@demo.lifeline.test`;
    const coordSummary = `Synthetic profile | Age: ${age} (DOB: ${dobYear}-${dobMonth}-${dobDay}) | Sex: ${isFemale ? 'Female' : 'Male'} | Blood: ${bloodGroup} | Allergy: ${allergy} | Conditions: ${comorbidities.length ? comorbidities.join(', ') : 'None reported'}`;

    await tx.query(
      `INSERT INTO users (id, tenant_id, email, phone_reference, display_name, password_hash, status, is_demo, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,'ACTIVE',TRUE,$7,$7)
       ON CONFLICT (email) DO NOTHING`,
      [userId, SEED_IDS.tenantDemo, email, `+91-98763${String(10000 + i)}`, displayName, demoPasswordHash, addMinutes(SIM_CLOCK, -15000 - i * 10)]
    );
    await tx.query(
      `INSERT INTO user_roles (user_id, role_id, organization_id)
       SELECT $1, $2, NULL
       WHERE NOT EXISTS (SELECT 1 FROM user_roles WHERE user_id = $1 AND role_id = $2)`,
      [userId, patientRoleId]
    );
    await tx.query(
      `INSERT INTO patient_profiles (
         id, tenant_id, user_id, patient_ref_code, display_name, contact_reference,
         preferred_language, coordination_notes, affordability_preference, consent_version,
         is_demo, created_at, updated_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'v1-demo',TRUE,$10,$10)
       ON CONFLICT (patient_ref_code) DO NOTHING`,
      [
        patientId,
        SEED_IDS.tenantDemo,
        userId,
        `PAT-S10X-${idxStr}`,
        displayName,
        `+91-98763${String(10000 + i)}`,
        lang,
        coordSummary,
        afford,
        addMinutes(SIM_CLOCK, -15000 - i * 10),
      ]
    );
    bump('patients');

    // 1–2 emergency contacts per patient (total ~270)
    const contactCount = i % 2 === 0 ? 2 : 1;
    for (let c = 0; c < contactCount; c++) {
      const cName = `${FIRST_NAMES_F[(i + c * 5) % FIRST_NAMES_F.length]!} ${last} [DEMO]`;
      await tx.query(
        `INSERT INTO emergency_contacts (id, patient_profile_id, contact_name, relationship, contact_reference, preferred_language, is_primary, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
         ON CONFLICT (id) DO NOTHING`,
        [
          deterministicUuid(`s10x:pat-ec:${i}:${c}`),
          patientId,
          cName,
          c === 0 ? 'Spouse / Parent' : 'Sibling / Neighbour',
          `+91-98764${String(10000 + i * 2 + c)}`,
          lang,
          c === 0,
          addMinutes(SIM_CLOCK, -14000),
        ]
      );
      bump('emergency_contacts');
    }

    // 2 coherent emergency episodes / missions / assessments per patient (+360 total)
    let latestMissionId = '';
    const primaryProfile = SYMPTOM_PROFILES[(i - 1) % SYMPTOM_PROFILES.length]!;
    for (let e = 0; e < 2; e++) {
      const profile = e === 0 ? primaryProfile : SYMPTOM_PROFILES[(i + 3) % SYMPTOM_PROFILES.length]!;
      const loc = LANDMARKS[(i + e * 3) % LANDMARKS.length]!;
      const zone = zoneByCode.get(loc.zone) ?? fallbackZone;
      const catId = catByCode.get(profile.categoryCode) ?? fallbackCatId;
      const disp = dispUsers[(i + e) % dispUsers.length]!;
      const locId = deterministicUuid(`s10x:inc-loc:${i}:${e}`);
      const reqId = deterministicUuid(`s10x:req:${i}:${e}`);
      const missionId = deterministicUuid(`s10x:msn:${i}:${e}`);
      const assessId = deterministicUuid(`s10x:assess:${i}:${e}`);
      const ageMins = e === 0 ? 180 + i * 18 : 25 + (i % 120);
      const createdAt = addMinutes(SIM_CLOCK, -ageMins);
      const mState = e === 0 ? 'CLOSED' : MISSION_STATES_POOL[(i - 1) % MISSION_STATES_POOL.length]!;

      await tx.query(
        `INSERT INTO incident_location_records (
           id, tenant_id, location_label, village_or_locality, landmark_description, address_line,
           jurisdiction_code, latitude, longitude, coordinate_accuracy_meters,
           location_confidence, location_source, is_rural_area, captured_at
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,14,'HIGH','SIMULATION',$10,$11)
         ON CONFLICT (id) DO NOTHING`,
        [
          locId,
          SEED_IDS.tenantDemo,
          `${loc.city} — ${loc.locality}`,
          loc.locality,
          loc.landmark,
          `${loc.locality}, ${loc.city} [DEMO]`,
          zone.jurisdiction_code,
          Number((loc.lat + (rand() - 0.5) * 0.015).toFixed(6)),
          Number((loc.lng + (rand() - 0.5) * 0.015).toFixed(6)),
          loc.rural,
          createdAt,
        ]
      );

      await tx.query(
        `INSERT INTO emergency_requests (
           id, tenant_id, request_ref, requester_user_id, patient_profile_id, incident_category_id,
           location_record_id, request_source, reported_severity, severity_source, request_status,
           operational_notes, is_demo, data_origin, requested_at, created_at, privacy_notice_accepted, intake_submission_state
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,'PATIENT_PORTAL',$8,'CALLER_REPORTED','LINKED_TO_MISSION',$9,TRUE,'simulation',$10,$10,TRUE,'MISSION_CREATED')
         ON CONFLICT (request_ref) DO NOTHING`,
        [
          reqId,
          SEED_IDS.tenantDemo,
          `ER-S10X-${idxStr}-${e + 1}`,
          userId,
          patientId,
          catId,
          locId,
          profile.riskTier,
          `[SYNTHETIC] ${profile.presentation}. Symptoms: ${profile.symptoms.map((s) => `${s.name} (${s.severity}, ${s.duration})`).join('; ')}.`,
          createdAt,
        ]
      );

      await tx.query(
        `INSERT INTO emergency_assessments (
           id, emergency_request_id, recorded_by_user_id, source_authority, severity_classification,
           required_vehicle_category, required_capability_code, operational_summary, recorded_at
         ) VALUES ($1,$2,$3,'AUTHORIZED_DISPATCHER',$4,$5,$6,$7,$8)
         ON CONFLICT (id) DO NOTHING`,
        [
          assessId,
          reqId,
          disp.id,
          profile.riskTier,
          profile.vehicleCategory,
          profile.requiredCapability,
          `${profile.workingContext}. Comorbidities: ${comorbidities.join(', ') || 'None'}. Allergy: ${allergy}. Progression: ${profile.symptoms.map((s) => s.progression).join('/')}.`,
          addMinutes(createdAt, 2),
        ]
      );

      await tx.query(
        `INSERT INTO care_missions (
           id, tenant_id, mission_code, emergency_request_id, patient_profile_id, location_record_id,
           service_zone_id, source, jurisdiction_code, current_state, created_by_user_id,
           responsible_dispatcher_id, current_version_number, data_origin, is_demo, created_at, updated_at,
           latest_eta_min_seconds, latest_eta_max_seconds, latest_eta_source, latest_eta_is_simulated
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,'PATIENT_PORTAL',$8,$9,$10,$11,2,'simulation',TRUE,$12,$13,360,720,'SIMULATED_HAVERSINE_FALLBACK',TRUE)
         ON CONFLICT (mission_code) DO NOTHING`,
        [
          missionId,
          SEED_IDS.tenantDemo,
          `MSN-S10X-${idxStr}-${e + 1}`,
          reqId,
          patientId,
          locId,
          zone.id,
          zone.jurisdiction_code,
          mState,
          userId,
          disp.id,
          createdAt,
          addMinutes(createdAt, 15),
        ]
      );

      await tx.query(
        `INSERT INTO mission_notes (id, care_mission_id, author_user_id, visibility_scope, body, created_at)
         VALUES ($1,$2,$3,'CARE_TEAM',$4,$5)
         ON CONFLICT (id) DO NOTHING`,
        [
          deterministicUuid(`s10x:mnote:${i}:${e}`),
          missionId,
          disp.id,
          `[SYNTHETIC NOTE] ${profile.presentation}. Blood: ${bloodGroup}. Allergy: ${allergy}. Symptoms: ${profile.symptoms.map((s) => `${s.name} [${s.system}, ${s.onset}, ${s.duration}]`).join(' | ')}.`,
          addMinutes(createdAt, 4),
        ]
      );

      await tx.query(
        `INSERT INTO mission_participants (id, care_mission_id, organization_id, user_id, participant_role, access_scope, joined_at)
         VALUES ($1,$2,$3,$4,'DISPATCHER','DISPATCH_FULL',$5)
         ON CONFLICT (id) DO NOTHING`,
        [
          deterministicUuid(`s10x:mpart:${i}:${e}`),
          missionId,
          disp.organization_id ?? SEED_IDS.orgDispatch,
          disp.id,
          createdAt,
        ]
      );

      await tx.query(
        `INSERT INTO mission_events (
           id, care_mission_id, tenant_id, event_type, actor_user_id, actor_role,
           payload, source, schema_version, reason, visibility_scope, previous_state, new_state, event_occurred_at
         ) VALUES ($1,$2,$3,'intake_recorded',$4,'PATIENT',$5::jsonb,'SEED_SCALE10X',1,'Synthetic episode created','PATIENT_VISIBLE',NULL,'RECEIVED',$6),
                  ($7,$2,$3,'state_transition',$8,'DISPATCHER',$9::jsonb,'SEED_SCALE10X',1,'Lifecycle progress recorded','CARE_TEAM','RECEIVED',$10,$11)
         ON CONFLICT (id) DO NOTHING`,
        [
          deterministicUuid(`s10x:mev1:${i}:${e}`),
          missionId,
          SEED_IDS.tenantDemo,
          userId,
          JSON.stringify({ presentation: profile.presentation, riskTier: profile.riskTier }),
          createdAt,
          deterministicUuid(`s10x:mev2:${i}:${e}`),
          disp.id,
          JSON.stringify({ scenarioCode: profile.scenarioCode, symptomCount: profile.symptoms.length }),
          mState,
          addMinutes(createdAt, 10),
        ]
      );

      latestMissionId = missionId;
      bump('emergency_requests');
      bump('emergency_assessments');
      bump('care_missions');
      bump('mission_notes');
      bump('mission_events', 2);
    }

    // 6 longitudinal patient_vitals_observations per patient (1,080 total) — strictly synthetic
    // Idempotency guard: check if this patient's scale10x vitals already exist.
    const vitCheck = await tx.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM patient_vitals_observations WHERE device_id = $1`,
      [`SIM-S10X-${idxStr}`]
    );
    if (Number(vitCheck.rows[0]?.cnt ?? 0) === 0) {
      for (let t = 1; t <= 6; t++) {
        const sample = generateVitalSample({
          scenarioCode: i % 19 === 0 ? 'false_sensor_spike' : i % 17 === 0 ? 'delayed_transmission' : primaryProfile.scenarioCode,
          seed: 50000 + i,
          tickNumber: t * 3,
          maxTicks: 24,
          deviceId: `SIM-S10X-${idxStr}`,
        });
        await tx.query(
          `INSERT INTO patient_vitals_observations (
             tenant_id, patient_profile_id, care_mission_id, device_id, scenario_code, tick_number,
             heart_rate_bpm, spo2_pct, systolic_mmhg, diastolic_mmhg, respiratory_rate, temperature_c,
             blood_glucose_mgdl, pain_score, consciousness_code, ecg_rhythm, ecg_waveform,
             quality_status, alert_flag, alert_summary, is_simulated, recorded_at
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17::jsonb,$18,$19,$20,TRUE,$21)`,
          [
            SEED_IDS.tenantDemo,
            patientId,
            latestMissionId,
            sample.deviceId,
            primaryProfile.scenarioCode,
            t,
            sample.heartRateBpm,
            sample.spo2Pct,
            sample.systolicMmhg,
            sample.diastolicMmhg,
            sample.respiratoryRate,
            sample.temperatureC,
            sample.bloodGlucoseMgdl,
            sample.painScore,
            sample.consciousnessCode,
            sample.ecgRhythm,
            JSON.stringify(sample.ecgWaveform),
            sample.qualityStatus,
            sample.alertFlag,
            sample.alertSummary,
            addMinutes(SIM_CLOCK, -(6 - t) * 8 - (i % 15)),
          ]
        );
        bump('patient_vitals_observations');
      }
    }

    // 1 complete clinical referral + packet + token + recipient + authorship + review per patient (+180)
    const hosp = hospitals.rows[(i - 1) % hospitals.rows.length]!;
    const clin = clinicianRows[(i - 1) % clinicianRows.length]!;
    const refId = deterministicUuid(`s10x:ref:${i}`);
    const tokId = deterministicUuid(`s10x:rtok:${i}`);
    const pktId = deterministicUuid(`s10x:rpkt:${i}`);
    const pktVerId = deterministicUuid(`s10x:rpkt-v1:${i}`);
    const refStatus = REFERRAL_STATUSES_POOL[(i - 1) % REFERRAL_STATUSES_POOL.length]!;
    const disp = dispUsers[i % dispUsers.length]!;
    const refCreatedAt = addMinutes(SIM_CLOCK, -120 - (i % 90));
    const deciderId = staffByHospital.get(hosp.id) ?? clin.userId;

    await tx.query(
      `INSERT INTO referral_requests (
         id, care_mission_id, sending_organization_id, created_by_user_id,
         required_capability_code, clinical_priority_basis, affordability_note,
         attempt_sequence, status, current_packet_version, created_at, updated_at,
         is_re_referral, re_referral_reason_explained, receiving_hospital_id,
         assigned_ambulance_id, incident_category_code, required_setup_tags,
         eta_min_seconds, eta_max_seconds, eta_source, is_simulated_eta,
         capacity_confirmation_state, expires_at, version_number,
         accepted_by_user_id, accepted_at, declined_by_user_id, declined_at, decline_reason_code, arrival_status
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,1,$8,1,$9,$9,FALSE,FALSE,$10,$11,$12,$13::text[],420,780,'SIMULATED_HAVERSINE_FALLBACK',TRUE,$14,$15,1,$16,$17,$18,$19,$20,'NOT_DISPATCHED')
       ON CONFLICT (care_mission_id, attempt_sequence) DO NOTHING`,
      [
        refId,
        latestMissionId,
        disp.organization_id ?? SEED_IDS.orgDispatch,
        disp.id,
        primaryProfile.requiredCapability,
        `[SYNTHETIC] ${primaryProfile.riskTier} — ${primaryProfile.presentation}`,
        `Preference: ${afford}`,
        refStatus,
        refCreatedAt,
        hosp.id,
        ambIds[(i - 1) % ambIds.length]!,
        primaryProfile.categoryCode,
        [primaryProfile.requiredCapability, 'OXYGEN_SUPPORT'],
        refStatus === 'ACCEPTED' || refStatus === 'HANDOVER_ACKNOWLEDGED' ? 'CONFIRMED_AVAILABLE' : 'UNCONFIRMED',
        addMinutes(refCreatedAt, 60),
        refStatus === 'ACCEPTED' || refStatus === 'HANDOVER_ACKNOWLEDGED' ? deciderId : null,
        refStatus === 'ACCEPTED' || refStatus === 'HANDOVER_ACKNOWLEDGED' ? addMinutes(refCreatedAt, 6) : null,
        refStatus === 'DECLINED' ? deciderId : null,
        refStatus === 'DECLINED' ? addMinutes(refCreatedAt, 5) : null,
        refStatus === 'DECLINED' ? rejCodes[i % rejCodes.length] ?? 'NO_GENERAL_BED' : null,
      ]
    );
    await tx.query(
      `INSERT INTO referral_tokens (
         id, public_reference, token_hash, hash_algorithm, referral_request_id,
         care_mission_id, sending_organization_id, receiving_hospital_id,
         version_number, token_state, access_policy_scope, created_at, expires_at
       ) VALUES ($1,$2,$3,'SHA-256',$4,$5,$6,$7,1,$8,'{"scope":"SYNTHETIC_REFERRAL"}'::jsonb,$9,$10)
       ON CONFLICT (public_reference) DO NOTHING`,
      [
        tokId,
        `REF-S10X-${idxStr}`,
        hashReferralSecret(`s10x-token-secret-${i}`),
        refId,
        latestMissionId,
        disp.organization_id ?? SEED_IDS.orgDispatch,
        hosp.id,
        refStatus,
        refCreatedAt,
        addMinutes(refCreatedAt, 120),
      ]
    );
    await tx.query(
      `INSERT INTO referral_recipients (
         id, referral_request_id, referral_token_id, hospital_id, priority_rank,
         suitability_rationale, recipient_status, sent_at, responded_at
       ) VALUES ($1,$2,$3,$4,1,$5,$6,$7,$8)
       ON CONFLICT (referral_request_id, hospital_id) DO NOTHING`,
      [
        deterministicUuid(`s10x:rrec:${i}`),
        refId,
        tokId,
        hosp.id,
        `Matched capability ${primaryProfile.requiredCapability} [SYNTHETIC]`,
        refStatus,
        refCreatedAt,
        ['ACCEPTED', 'DECLINED', 'NEEDS_CLARIFICATION', 'HANDOVER_ACKNOWLEDGED'].includes(refStatus)
          ? addMinutes(refCreatedAt, 6)
          : null,
      ]
    );
    await tx.query(
      `INSERT INTO referral_packets (id, referral_request_id, care_mission_id, latest_version_number, created_at)
       VALUES ($1,$2,$3,1,$4)
       ON CONFLICT (referral_request_id) DO NOTHING`,
      [pktId, refId, latestMissionId, refCreatedAt]
    );
    await tx.query(
      `INSERT INTO referral_packet_versions (
         id, referral_packet_id, version_number, information_provenance, authored_by_user_id,
         summary_payload, change_reason, requires_reacknowledgement, created_at
       ) VALUES ($1,$2,1,'CLINICIAN_ENTERED',$3,$4::jsonb,'Initial synthetic clinical packet',FALSE,$5)
       ON CONFLICT (referral_packet_id, version_number) DO NOTHING`,
      [
        pktVerId,
        pktId,
        clin.userId,
        JSON.stringify({
          isSynthetic: true,
          disclaimer: 'Synthetic demonstration clinical packet — non-diagnostic.',
          patientRefCode: `PAT-S10X-${idxStr}`,
          age,
          sex: isFemale ? 'Female' : 'Male',
          bloodGroup,
          allergies: [allergy],
          medicalHistory: comorbidities,
          symptoms: primaryProfile.symptoms,
          workingContext: primaryProfile.workingContext,
          priorityTier: primaryProfile.riskTier,
          assignedSpecialty: clin.specialty,
        }),
        refCreatedAt,
      ]
    );
    await tx.query(
      `INSERT INTO referral_authorship_records (id, referral_packet_version_id, clinician_id, authorship_role, signed_at)
       VALUES ($1,$2,$3,'PRIMARY_AUTHOR',$4)
       ON CONFLICT (id) DO NOTHING`,
      [deterministicUuid(`s10x:rauth:${i}`), pktVerId, clin.id, addMinutes(refCreatedAt, 1)]
    );
    await tx.query(
      `INSERT INTO referral_review_records (id, referral_packet_version_id, reviewer_user_id, review_outcome, review_note, reviewed_at)
       VALUES ($1,$2,$3,$4,'Synthetic clinician review recorded',$5)
       ON CONFLICT (id) DO NOTHING`,
      [
        deterministicUuid(`s10x:rrev:${i}`),
        pktVerId,
        clin.userId,
        refStatus === 'NEEDS_CLARIFICATION' ? 'NEEDS_REVISION' : 'APPROVED',
        addMinutes(refCreatedAt, 4),
      ]
    );
    if (['ACCEPTED', 'DECLINED', 'NEEDS_CLARIFICATION'].includes(refStatus)) {
      await tx.query(
        `INSERT INTO referral_decisions (
           id, referral_request_id, referral_token_id, hospital_id, decided_by_user_id,
           acknowledged_version_number, decision, decline_reason_code, reason_detail, decided_at
         ) VALUES ($1,$2,$3,$4,$5,1,$6,$7,$8,$9)
         ON CONFLICT (id) DO NOTHING`,
        [
          deterministicUuid(`s10x:rdec:${i}`),
          refId,
          tokId,
          hosp.id,
          deciderId,
          refStatus,
          refStatus === 'DECLINED' ? rejCodes[i % rejCodes.length] ?? 'NO_GENERAL_BED' : null,
          `Synthetic ${refStatus.toLowerCase()} decision recorded`,
          addMinutes(refCreatedAt, 6),
        ]
      );
      bump('referral_decisions');
    }

    const isRead = i % 2 === 0;
    await tx.query(
      `INSERT INTO notification_records (
         id, tenant_id, recipient_user_id, care_mission_id, channel, event_type,
         title, body, is_read, read_at, created_at, idempotency_key
       ) VALUES ($1,$2,$3,$4,'IN_APP','REFERRAL_STATUS',$5,$6,$7,$8,$9,$10)
       ON CONFLICT (id) DO NOTHING`,
      [
        deterministicUuid(`s10x:notif:${i}`),
        SEED_IDS.tenantDemo,
        userId,
        latestMissionId,
        `Mission Update: MSN-S10X-${idxStr}-2`,
        `Synthetic referral ${refStatus} at ${hosp.facility_code}.`,
        isRead,
        isRead ? addMinutes(refCreatedAt, 8) : null,
        refCreatedAt,
        `s10x-notif-${idxStr}`,
      ]
    );
    await tx.query(
      `INSERT INTO audit_events (
         id, tenant_id, actor_user_id, actor_role, organization_id, action,
         entity_type, entity_id, reason, source, event_timestamp
       ) VALUES ($1,$2,$3,'CLINICIAN',$4,'SCALE10X_REFERRAL_PACKET_CREATED','referral_packets',$5,'Deterministic 10x synthetic dataset expansion','SEED_SCALE10X',$6)
       ON CONFLICT (id) DO NOTHING`,
      [
        deterministicUuid(`s10x:audit:${i}`),
        SEED_IDS.tenantDemo,
        clin.userId,
        clin.orgId,
        pktId,
        refCreatedAt,
      ]
    );

    bump('referrals');
    bump('referral_packets');
    bump('notification_records');
    bump('audit_events');
  }

  const durationMs = Date.now() - startedAt;
  logger.info({ counts, durationMs }, 'Scale 10x synthetic dataset expansion completed (idempotent)');
  return counts;
}
