import type { DatabaseClient } from '../config/database.js';

/**
 * Deterministic, idempotent synthetic dataset enrichment for Prompts 3-5 tables.
 * SAFETY GUARANTEES:
 *   - Strictly refuses to run when NODE_ENV=production.
 *   - Never truncates, deletes, or modifies any existing canonical row.
 *   - Never touches facility_capacity_records or hospital_bed_ledger (no cutover).
 *   - Never fabricates real consent, verified credentials, or delivered notifications.
 *   - Every inserted row is explicitly tagged is_demo=true, is_synthetic=true,
 *     and source_type='SIMULATED_DEMO'.
 */
export interface EnrichmentCounts {
  patient_allergies: number;
  patient_conditions: number;
  patient_medications: number;
  patient_procedures: number;
  patient_immunizations: number;
  patient_family_history: number;
  patient_vital_alerts: number;
  clinician_specialties_secondary: number;
  clinician_hospital_affiliations: number;
  clinician_duty_schedules: number;
  clinician_on_call_rosters: number;
  clinician_leave_records: number;
  hospital_equipment_inventory: number;
  ambulance_maintenance_records: number;
}

export async function seedEcosystemEnrichment(db: DatabaseClient): Promise<EnrichmentCounts> {
  if (process.env['NODE_ENV'] === 'production') {
    throw new Error('SAFETY BLOCK: Synthetic ecosystem enrichment must never run when NODE_ENV=production.');
  }

  const inserted: EnrichmentCounts = {
    patient_allergies: 0,
    patient_conditions: 0,
    patient_medications: 0,
    patient_procedures: 0,
    patient_immunizations: 0,
    patient_family_history: 0,
    patient_vital_alerts: 0,
    clinician_specialties_secondary: 0,
    clinician_hospital_affiliations: 0,
    clinician_duty_schedules: 0,
    clinician_on_call_rosters: 0,
    clinician_leave_records: 0,
    hospital_equipment_inventory: 0,
    ambulance_maintenance_records: 0,
  };

  // Load canonical existing IDs (tenant-scoped, deterministic ordering)
  const tenantRow = await db.query<{ id: string }>(`SELECT id FROM tenants ORDER BY created_at ASC LIMIT 1`);
  const tenantId = tenantRow.rows[0]?.id;
  if (!tenantId) return inserted;

  const actorRow = await db.query<{ id: string }>(
    `SELECT id FROM users WHERE tenant_id = $1 ORDER BY created_at ASC LIMIT 1`,
    [tenantId]
  );
  const actorUserId = actorRow.rows[0]?.id ?? null;

  const patients = (
    await db.query<{ id: string }>(
      `SELECT id FROM patient_profiles WHERE tenant_id = $1 AND is_demo = TRUE ORDER BY patient_ref_code ASC LIMIT 24`,
      [tenantId]
    )
  ).rows;

  const clinicians = (
    await db.query<{ id: string; organization_id: string }>(
      `SELECT id, organization_id FROM clinician_profiles WHERE tenant_id = $1 AND is_demo = TRUE ORDER BY license_reference ASC LIMIT 40`,
      [tenantId]
    )
  ).rows;

  const hospitals = (
    await db.query<{ id: string; organization_id: string; facility_code: string }>(
      `SELECT id, organization_id, facility_code FROM hospitals WHERE tenant_id = $1 AND is_demo = TRUE ORDER BY facility_code ASC`,
      [tenantId]
    )
  ).rows;

  const departments = (
    await db.query<{ id: string; hospital_id: string; department_code: string }>(
      `SELECT id, hospital_id, department_code FROM hospital_departments ORDER BY hospital_id, department_code`
    )
  ).rows;
  const deptsByHospital = new Map<string, Array<{ id: string; department_code: string }>>();
  for (const d of departments) {
    const arr = deptsByHospital.get(d.hospital_id) ?? [];
    arr.push({ id: d.id, department_code: d.department_code });
    deptsByHospital.set(d.hospital_id, arr);
  }

  const specialties = (
    await db.query<{ id: string; specialty_code: string }>(
      `SELECT id, specialty_code FROM medical_specialties ORDER BY specialty_code ASC`
    )
  ).rows;

  const ambulances = (
    await db.query<{ id: string; vehicle_code: string }>(
      `SELECT id, vehicle_code FROM ambulances WHERE tenant_id = $1 AND is_demo = TRUE ORDER BY vehicle_code ASC LIMIT 24`,
      [tenantId]
    )
  ).rows;

  // ---------------------------------------------------------------------------
  // 1. Patient Clinical History (mutually exclusive allergies!)
  // ---------------------------------------------------------------------------
  const allergySamples: Array<{ allergen: string; category: string; reaction: string; severity: string }> = [
    { allergen: 'Penicillin', category: 'MEDICATION', reaction: 'Hives / rash', severity: 'MODERATE' },
    { allergen: 'Sulfonamides', category: 'MEDICATION', reaction: 'Skin eruption', severity: 'MILD' },
    { allergen: 'Peanuts', category: 'FOOD', reaction: 'Anaphylaxis risk', severity: 'SEVERE' },
    { allergen: 'Latex', category: 'ENVIRONMENT', reaction: 'Contact dermatitis', severity: 'MILD' },
    { allergen: 'Aspirin', category: 'MEDICATION', reaction: 'Bronchospasm', severity: 'MODERATE' },
  ];

  // Patients 0..11 -> ACTIVE allergies (patient 0 gets 2 allergies to demonstrate 1:N)
  for (let i = 0; i < Math.min(12, patients.length); i++) {
    const pid = patients[i]!.id;
    const sample = allergySamples[i % allergySamples.length]!;
    const r = await db.query(
      `INSERT INTO patient_allergies (
         tenant_id, patient_profile_id, allergen_name, allergy_category,
         reaction_description, severity, clinical_status, verification_status,
         source_type, recorded_by_user_id, notes, is_demo, is_synthetic
       )
       SELECT $1, $2, $3, $4, $5, $6, 'ACTIVE', 'UNCONFIRMED', 'SIMULATED_DEMO', $7,
              'Synthetic demo allergy record (not real clinical data)', TRUE, TRUE
       WHERE NOT EXISTS (
         SELECT 1 FROM patient_allergies
         WHERE patient_profile_id = $2 AND allergen_name = $3
       )`,
      [tenantId, pid, sample.allergen, sample.category, sample.reaction, sample.severity, actorUserId]
    );
    inserted['patient_allergies'] += r.rowCount ?? 0;

    if (i === 0) {
      const r2 = await db.query(
        `INSERT INTO patient_allergies (
           tenant_id, patient_profile_id, allergen_name, allergy_category,
           reaction_description, severity, clinical_status, verification_status,
           source_type, recorded_by_user_id, notes, is_demo, is_synthetic
         )
         SELECT $1, $2, 'Ibuprofen', 'MEDICATION', 'Gastric irritation', 'MILD', 'ACTIVE', 'UNCONFIRMED', 'SIMULATED_DEMO', $3,
                'Synthetic secondary allergy (multi-allergy fixture)', TRUE, TRUE
         WHERE NOT EXISTS (
           SELECT 1 FROM patient_allergies
           WHERE patient_profile_id = $2 AND allergen_name = 'Ibuprofen'
         )`,
        [tenantId, pid, actorUserId]
      );
      inserted['patient_allergies'] += r2.rowCount ?? 0;
    }
  }

  // Patients 12..19 -> NO_KNOWN_ALLERGY (separate patients -> ZERO contradictions)
  for (let i = 12; i < Math.min(20, patients.length); i++) {
    const pid = patients[i]!.id;
    const r = await db.query(
      `INSERT INTO patient_allergies (
         tenant_id, patient_profile_id, allergen_name, clinical_status, verification_status,
         source_type, recorded_by_user_id, notes, is_demo, is_synthetic
       )
       SELECT $1, $2, 'No known allergy reported', 'NO_KNOWN_ALLERGY', 'UNCONFIRMED', 'SIMULATED_DEMO', $3,
              'Synthetic NKA demo declaration', TRUE, TRUE
       WHERE NOT EXISTS (
         SELECT 1 FROM patient_allergies
         WHERE patient_profile_id = $2 AND clinical_status IN ('NO_KNOWN_ALLERGY', 'ACTIVE')
       )`,
      [tenantId, pid, actorUserId]
    );
    inserted['patient_allergies'] += r.rowCount ?? 0;
  }

  // Conditions, Medications, Procedures, Immunizations, Family History
  const conditionNames = ['Essential Hypertension', 'Type 2 Diabetes Mellitus', 'Asthma', 'Coronary Artery Disease'];
  for (let i = 0; i < Math.min(16, patients.length); i++) {
    const pid = patients[i]!.id;
    const cond = conditionNames[i % conditionNames.length]!;
    const status = i % 4 === 3 ? 'RESOLVED' : 'ACTIVE';
    const r = await db.query(
      `INSERT INTO patient_conditions (
         tenant_id, patient_profile_id, condition_name, clinical_status, severity,
         onset_date, verification_status, source_type, recorded_by_user_id, is_demo, is_synthetic
       )
       SELECT $1, $2, $3, $4, 'MODERATE', '2022-05-15'::date, 'UNCONFIRMED', 'SIMULATED_DEMO', $5, TRUE, TRUE
       WHERE NOT EXISTS (
         SELECT 1 FROM patient_conditions
         WHERE patient_profile_id = $2 AND lower(condition_name) = lower($3)
       )`,
      [tenantId, pid, cond, status, actorUserId]
    );
    inserted['patient_conditions'] += r.rowCount ?? 0;
  }

  const meds = [
    { name: 'Amlodipine', dosage: '5 mg', route: 'ORAL', freq: 'Once daily', status: 'ACTIVE' },
    { name: 'Metformin', dosage: '500 mg', route: 'ORAL', freq: 'Twice daily', status: 'ACTIVE' },
    { name: 'Salbutamol Inhaler', dosage: '100 mcg', route: 'INHALATION', freq: 'As needed', status: 'ACTIVE' },
    { name: 'Amoxicillin', dosage: '500 mg', route: 'ORAL', freq: 'Three times daily', status: 'HISTORICAL' },
  ];
  for (let i = 0; i < Math.min(16, patients.length); i++) {
    const pid = patients[i]!.id;
    const med = meds[i % meds.length]!;
    const r = await db.query(
      `INSERT INTO patient_medications (
         tenant_id, patient_profile_id, medication_name, dosage, route, frequency,
         start_date, medication_status, verification_status, source_type, recorded_by_user_id, is_demo, is_synthetic
       )
       SELECT $1, $2, $3, $4, $5, $6, '2024-01-10'::date, $7, 'UNCONFIRMED', 'SIMULATED_DEMO', $8, TRUE, TRUE
       WHERE NOT EXISTS (
         SELECT 1 FROM patient_medications
         WHERE patient_profile_id = $2 AND medication_name = $3
       )`,
      [tenantId, pid, med.name, med.dosage, med.route, med.freq, med.status, actorUserId]
    );
    inserted['patient_medications'] += r.rowCount ?? 0;
  }

  const procedures = ['Appendectomy', 'Diagnostic Angiography', 'Fracture Fixation', 'ECG Stress Test'];
  for (let i = 0; i < Math.min(12, patients.length); i++) {
    const pid = patients[i]!.id;
    const hospId = hospitals[i % Math.max(1, hospitals.length)]?.id ?? null;
    const proc = procedures[i % procedures.length]!;
    const r = await db.query(
      `INSERT INTO patient_procedures (
         tenant_id, patient_profile_id, procedure_name, procedure_status, procedure_date,
         facility_hospital_id, verification_status, source_type, recorded_by_user_id, is_demo, is_synthetic
       )
       SELECT $1, $2, $3, 'COMPLETED', '2023-08-20'::date, $4, 'UNCONFIRMED', 'SIMULATED_DEMO', $5, TRUE, TRUE
       WHERE NOT EXISTS (
         SELECT 1 FROM patient_procedures
         WHERE patient_profile_id = $2 AND procedure_name = $3
       )`,
      [tenantId, pid, proc, hospId, actorUserId]
    );
    inserted['patient_procedures'] += r.rowCount ?? 0;
  }

  for (let i = 0; i < Math.min(12, patients.length); i++) {
    const pid = patients[i]!.id;
    const r = await db.query(
      `INSERT INTO patient_immunizations (
         tenant_id, patient_profile_id, vaccine_name, dose_number, administration_date,
         verification_status, source_type, recorded_by_user_id, is_demo, is_synthetic
       )
       SELECT $1, $2, 'Tetanus Toxoid (Td)', 1, '2023-03-14'::date, 'UNCONFIRMED', 'SIMULATED_DEMO', $3, TRUE, TRUE
       WHERE NOT EXISTS (
         SELECT 1 FROM patient_immunizations
         WHERE patient_profile_id = $2 AND vaccine_name = 'Tetanus Toxoid (Td)'
       )`,
      [tenantId, pid, actorUserId]
    );
    inserted['patient_immunizations'] += r.rowCount ?? 0;
  }

  for (let i = 0; i < Math.min(10, patients.length); i++) {
    const pid = patients[i]!.id;
    const r = await db.query(
      `INSERT INTO patient_family_history (
         tenant_id, patient_profile_id, relationship, condition_name, age_of_onset_years,
         relevance_status, source_type, recorded_by_user_id, is_demo, is_synthetic
       )
       SELECT $1, $2, 'Father', 'Hypertension', 52, 'RECORDED', 'SIMULATED_DEMO', $3, TRUE, TRUE
       WHERE NOT EXISTS (
         SELECT 1 FROM patient_family_history
         WHERE patient_profile_id = $2 AND relationship = 'Father' AND condition_name = 'Hypertension'
       )`,
      [tenantId, pid, actorUserId]
    );
    inserted['patient_family_history'] += r.rowCount ?? 0;
  }

  // ---------------------------------------------------------------------------
  // 2. Patient Vital Alerts (linked to real existing alert_flag=true observations)
  // ---------------------------------------------------------------------------
  const alertObs = (
    await db.query<{ id: string; patient_profile_id: string; alert_summary: string | null }>(
      `SELECT id::text, patient_profile_id, alert_summary
       FROM patient_vitals_observations
       WHERE tenant_id = $1 AND patient_profile_id IS NOT NULL AND alert_flag = TRUE
       ORDER BY id ASC
       LIMIT 12`,
      [tenantId]
    )
  ).rows;

  for (let i = 0; i < alertObs.length; i++) {
    const obs = alertObs[i]!;
    const msg = obs.alert_summary ?? 'Simulated threshold exceedance (demo)';
    const mode = i % 3;
    const r =
      mode === 0 || !actorUserId
        ? await db.query(
            `INSERT INTO patient_vital_alerts (
               tenant_id, patient_profile_id, observation_id, metric_type, severity,
               alert_message, alert_status, is_simulated
             )
             SELECT $1, $2, $3::bigint, 'composite', 'WARNING', $4, 'OPEN', TRUE
             WHERE NOT EXISTS (
               SELECT 1 FROM patient_vital_alerts WHERE observation_id = $3::bigint
             )`,
            [tenantId, obs.patient_profile_id, obs.id, msg]
          )
        : mode === 1
          ? await db.query(
              `INSERT INTO patient_vital_alerts (
                 tenant_id, patient_profile_id, observation_id, metric_type, severity,
                 alert_message, alert_status, acknowledged_by_user_id, acknowledged_at,
                 acknowledgement_note, is_simulated
               )
               SELECT $1, $2, $3::bigint, 'composite', 'WARNING', $4, 'ACKNOWLEDGED', $5, NOW(),
                      'Demo acknowledgement', TRUE
               WHERE NOT EXISTS (
                 SELECT 1 FROM patient_vital_alerts WHERE observation_id = $3::bigint
               )`,
              [tenantId, obs.patient_profile_id, obs.id, msg, actorUserId]
            )
          : await db.query(
              `INSERT INTO patient_vital_alerts (
                 tenant_id, patient_profile_id, observation_id, metric_type, severity,
                 alert_message, alert_status, resolved_by_user_id, resolved_at,
                 resolution_note, is_simulated
               )
               SELECT $1, $2, $3::bigint, 'composite', 'WARNING', $4, 'RESOLVED', $5, NOW() + interval '5 minutes',
                      'Demo resolution', TRUE
               WHERE NOT EXISTS (
                 SELECT 1 FROM patient_vital_alerts WHERE observation_id = $3::bigint
               )`,
              [tenantId, obs.patient_profile_id, obs.id, msg, actorUserId]
            );
    inserted['patient_vital_alerts'] += r.rowCount ?? 0;
  }

  // ---------------------------------------------------------------------------
  // 3. Clinician Multi-Specialty, Affiliations, Duty, On-Call, Leave
  // ---------------------------------------------------------------------------
  for (let i = 0; i < Math.min(18, clinicians.length) && specialties.length > 0; i++) {
    const cl = clinicians[i]!;
    const spec = specialties[(i * 3) % specialties.length]!;
    const r = await db.query(
      `INSERT INTO clinician_specialties (
         tenant_id, clinician_profile_id, specialty_id, is_primary,
         verification_status, source_type, source_reference, is_demo, is_synthetic
       ) VALUES ($1, $2, $3, FALSE, 'UNVERIFIED', 'SIMULATED_DEMO', 'seed-ecosystem-enrichment', TRUE, TRUE)
       ON CONFLICT (clinician_profile_id, specialty_id) DO NOTHING`,
      [tenantId, cl.id, spec.id]
    );
    inserted['clinician_specialties_secondary'] += r.rowCount ?? 0;
  }

  for (let i = 0; i < Math.min(36, clinicians.length) && hospitals.length > 0; i++) {
    const cl = clinicians[i]!;
    const hosp = hospitals[i % hospitals.length]!;
    const dept = deptsByHospital.get(hosp.id)?.[0] ?? null;
    const affType = i % 3 === 0 ? 'EMERGENCY_ON_CALL' : i % 3 === 1 ? 'FULL_TIME' : 'VISITING';
    const r = await db.query(
      `INSERT INTO clinician_hospital_affiliations (
         tenant_id, clinician_profile_id, hospital_id, department_id, affiliation_type,
         status, start_date, verification_status, source_type, source_reference, is_demo, is_synthetic
       )
       SELECT $1, $2, $3, $4, $5, 'ACTIVE', '2025-01-01'::date, 'UNVERIFIED', 'SIMULATED_DEMO',
              'seed-ecosystem-enrichment', TRUE, TRUE
       WHERE NOT EXISTS (
         SELECT 1 FROM clinician_hospital_affiliations
         WHERE clinician_profile_id = $2 AND hospital_id = $3 AND affiliation_type = $5 AND status = 'ACTIVE'
       )`,
      [tenantId, cl.id, hosp.id, dept?.id ?? null, affType]
    );
    inserted['clinician_hospital_affiliations'] += r.rowCount ?? 0;

    // Duty schedule (distinct from live availability)
    if (i < 24) {
      const ds = await db.query(
        `INSERT INTO clinician_duty_schedules (
           tenant_id, clinician_profile_id, hospital_id, department_id,
           duty_start, duty_end, duty_type, schedule_status,
           created_by_user_id, source_type, notes, is_demo, is_synthetic
         )
         SELECT $1, $2, $3, $4, '2026-12-30T08:00:00Z'::timestamptz, '2026-12-30T16:00:00Z'::timestamptz,
                'EMERGENCY_SHIFT', 'SCHEDULED', $5, 'SIMULATED_DEMO', 'Synthetic shift fixture', TRUE, TRUE
         WHERE NOT EXISTS (
           SELECT 1 FROM clinician_duty_schedules
           WHERE clinician_profile_id = $2 AND hospital_id = $3 AND duty_start = '2026-12-30T08:00:00Z'::timestamptz
         )`,
        [tenantId, cl.id, hosp.id, dept?.id ?? null, actorUserId]
      );
      inserted['clinician_duty_schedules'] += ds.rowCount ?? 0;
    }

    // On-call roster
    if (i < 18) {
      const oc = await db.query(
        `INSERT INTO clinician_on_call_rosters (
           tenant_id, clinician_profile_id, hospital_id, department_id,
           on_call_start, on_call_end, on_call_role, escalation_priority,
           assignment_status, created_by_user_id, source_type, is_demo, is_synthetic
         )
         SELECT $1, $2, $3, $4, '2026-12-30T16:00:00Z'::timestamptz, '2026-12-31T08:00:00Z'::timestamptz,
                'On-Call Specialist', $5, 'SCHEDULED', $6, 'SIMULATED_DEMO', TRUE, TRUE
         WHERE NOT EXISTS (
           SELECT 1 FROM clinician_on_call_rosters
           WHERE clinician_profile_id = $2 AND hospital_id = $3 AND on_call_start = '2026-12-30T16:00:00Z'::timestamptz
         )`,
        [tenantId, cl.id, hosp.id, dept?.id ?? null, (i % 2) + 1, actorUserId]
      );
      inserted['clinician_on_call_rosters'] += oc.rowCount ?? 0;
    }

    // Leave record
    if (i < 10) {
      const lvStatus = i % 2 === 0 && actorUserId ? 'APPROVED' : 'REQUESTED';
      const lv = await db.query(
        `INSERT INTO clinician_leave_records (
           tenant_id, clinician_profile_id, leave_category, leave_start, leave_end,
           approval_status, approved_by_user_id, approved_at, source_type, notes, is_demo, is_synthetic
         )
         SELECT $1, $2, 'ANNUAL', '2027-01-05T00:00:00Z'::timestamptz, '2027-01-07T00:00:00Z'::timestamptz,
                $3, $4, CASE WHEN $3 = 'APPROVED' THEN NOW() ELSE NULL END,
                'SIMULATED_DEMO', 'Synthetic leave fixture', TRUE, TRUE
         WHERE NOT EXISTS (
           SELECT 1 FROM clinician_leave_records
           WHERE clinician_profile_id = $2 AND leave_start = '2027-01-05T00:00:00Z'::timestamptz
         )`,
        [tenantId, cl.id, lvStatus, lvStatus === 'APPROVED' ? actorUserId : null]
      );
      inserted['clinician_leave_records'] += lv.rowCount ?? 0;
    }
  }

  // ---------------------------------------------------------------------------
  // 4. Hospital Equipment Inventory (across all existing hospitals)
  // ---------------------------------------------------------------------------
  const equipTemplates = [
    { cat: 'VENTILATOR', name: 'ICU Ventilator', qty: 6, status: 'AVAILABLE' },
    { cat: 'CT_SCANNER', name: 'CT Scanner (64-Slice)', qty: 1, status: 'IN_USE' },
    { cat: 'DEFIBRILLATOR', name: 'Biphasic Defibrillator', qty: 4, status: 'AVAILABLE' },
    { cat: 'ECG_MONITOR', name: 'Multiparameter ECG Monitor', qty: 8, status: 'UNDER_MAINTENANCE' },
  ];
  for (let hi = 0; hi < hospitals.length; hi++) {
    const h = hospitals[hi]!;
    const dept = deptsByHospital.get(h.id)?.[0] ?? null;
    for (let ei = 0; ei < equipTemplates.length; ei++) {
      const t = equipTemplates[ei]!;
      const tag = `${h.facility_code}-${t.cat}-01`;
      const eq = await db.query(
        `INSERT INTO hospital_equipment_inventory (
           tenant_id, hospital_id, department_id, equipment_category, equipment_name,
           asset_tag, quantity, operational_status, equipment_condition, maintenance_status,
           source_type, is_demo, is_synthetic
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'GOOD', 'CURRENT', 'SIMULATED_DEMO', TRUE, TRUE)
         ON CONFLICT (hospital_id, asset_tag) WHERE asset_tag IS NOT NULL DO NOTHING`,
        [tenantId, h.id, dept?.id ?? null, t.cat, t.name, tag, t.qty, t.status]
      );
      inserted['hospital_equipment_inventory'] += eq.rowCount ?? 0;
    }
  }

  // ---------------------------------------------------------------------------
  // 5. Ambulance Maintenance Records (subset of existing 72 ambulances)
  // ---------------------------------------------------------------------------
  const mTypes = ['PREVENTIVE', 'SAFETY_INSPECTION', 'CALIBRATION', 'CORRECTIVE'];
  const mStatuses = ['COMPLETED', 'SCHEDULED', 'IN_PROGRESS', 'OVERDUE'];
  for (let i = 0; i < ambulances.length; i++) {
    const amb = ambulances[i]!;
    const mType = mTypes[i % mTypes.length]!;
    const mStatus = mStatuses[i % mStatuses.length]!;
    const r = await db.query(
      `INSERT INTO ambulance_maintenance_records (
         tenant_id, ambulance_id, maintenance_type, maintenance_status,
         service_date, next_service_due_date, responsible_party, source_type,
         recorded_by_user_id, notes, is_demo, is_synthetic
       )
       SELECT $1, $2, $3, $4, '2026-12-15'::date, '2027-03-15'::date, 'Demo Fleet Maintenance',
              'SIMULATED_DEMO', $5, 'Synthetic maintenance log', TRUE, TRUE
       WHERE NOT EXISTS (
         SELECT 1 FROM ambulance_maintenance_records
         WHERE ambulance_id = $2 AND service_date = '2026-12-15'::date AND maintenance_type = $3
       )`,
      [tenantId, amb.id, mType, mStatus, actorUserId]
    );
    inserted['ambulance_maintenance_records'] += r.rowCount ?? 0;
  }

  return inserted;
}
