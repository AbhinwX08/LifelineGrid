import { z } from 'zod';
import { AppError } from '../../common/errors/app-error.js';
import type { AuthenticatedPrincipal } from '../../common/types/roles.js';
import type { DatabaseClient } from '../../config/database.js';
import { enqueueDomainEvent } from '../events/domain-outbox.service.js';

export const CLINICAL_HISTORY_CATEGORIES = [
  'allergies',
  'conditions',
  'medications',
  'procedures',
  'immunizations',
  'family-history',
] as const;

export type ClinicalHistoryCategory = (typeof CLINICAL_HISTORY_CATEGORIES)[number];

export const ClinicalHistoryCategorySchema = z.enum(CLINICAL_HISTORY_CATEGORIES);

const SourceTypeSchema = z.enum([
  'REAL_DEVICE',
  'MANUAL_ENTRY',
  'CLINICAL_RECORD',
  'EXTERNAL_IMPORT',
  'PATIENT_REPORTED',
  'SIMULATED_DEMO',
]);

const BaseVerificationSchema = z.enum(['UNCONFIRMED', 'CONFIRMED', 'REFUTED', 'ENTERED_IN_ERROR']);

export const CreateAllergySchema = z.object({
  allergenName: z.string().trim().min(1).max(160),
  allergyCategory: z
    .enum(['MEDICATION', 'FOOD', 'ENVIRONMENT', 'BIOLOGIC', 'OTHER', 'UNKNOWN'])
    .nullable()
    .optional(),
  reactionDescription: z.string().trim().max(400).nullable().optional(),
  severity: z
    .enum(['MILD', 'MODERATE', 'SEVERE', 'LIFE_THREATENING', 'UNKNOWN'])
    .nullable()
    .optional(),
  clinicalStatus: z
    .enum(['ACTIVE', 'INACTIVE', 'RESOLVED', 'NO_KNOWN_ALLERGY', 'UNKNOWN', 'ENTERED_IN_ERROR'])
    .default('ACTIVE'),
  verificationStatus: BaseVerificationSchema.default('UNCONFIRMED'),
  sourceType: SourceTypeSchema.optional(),
  notes: z.string().trim().max(500).nullable().optional(),
});

export const UpdateAllergySchema = z
  .object({
    reactionDescription: z.string().trim().max(400).nullable().optional(),
    severity: z
      .enum(['MILD', 'MODERATE', 'SEVERE', 'LIFE_THREATENING', 'UNKNOWN'])
      .nullable()
      .optional(),
    clinicalStatus: z
      .enum(['ACTIVE', 'INACTIVE', 'RESOLVED', 'NO_KNOWN_ALLERGY', 'UNKNOWN', 'ENTERED_IN_ERROR'])
      .optional(),
    verificationStatus: BaseVerificationSchema.optional(),
    notes: z.string().trim().max(500).nullable().optional(),
  })
  .refine((d) => Object.keys(d).length > 0, { message: 'Provide at least one field to update.' });

export const CreateConditionSchema = z
  .object({
    conditionName: z.string().trim().min(1).max(200),
    codeSystem: z.string().trim().max(60).nullable().optional(),
    codeValue: z.string().trim().max(60).nullable().optional(),
    clinicalDescription: z.string().trim().max(500).nullable().optional(),
    clinicalStatus: z
      .enum([
        'ACTIVE',
        'RECURRENCE',
        'RELAPSE',
        'INACTIVE',
        'REMISSION',
        'RESOLVED',
        'UNKNOWN',
        'ENTERED_IN_ERROR',
      ])
      .default('ACTIVE'),
    severity: z.enum(['MILD', 'MODERATE', 'SEVERE', 'CRITICAL', 'UNKNOWN']).nullable().optional(),
    onsetDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
    resolutionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
    verificationStatus: z
      .enum(['UNCONFIRMED', 'PROVISIONAL', 'CONFIRMED', 'REFUTED', 'ENTERED_IN_ERROR'])
      .default('UNCONFIRMED'),
    sourceType: SourceTypeSchema.exclude(['REAL_DEVICE']).optional(),
    notes: z.string().trim().max(500).nullable().optional(),
  })
  .refine((d) => !d.onsetDate || !d.resolutionDate || d.resolutionDate >= d.onsetDate, {
    message: 'resolutionDate cannot be earlier than onsetDate.',
  });

export const UpdateConditionSchema = z
  .object({
    clinicalDescription: z.string().trim().max(500).nullable().optional(),
    clinicalStatus: z
      .enum([
        'ACTIVE',
        'RECURRENCE',
        'RELAPSE',
        'INACTIVE',
        'REMISSION',
        'RESOLVED',
        'UNKNOWN',
        'ENTERED_IN_ERROR',
      ])
      .optional(),
    severity: z.enum(['MILD', 'MODERATE', 'SEVERE', 'CRITICAL', 'UNKNOWN']).nullable().optional(),
    resolutionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
    verificationStatus: z
      .enum(['UNCONFIRMED', 'PROVISIONAL', 'CONFIRMED', 'REFUTED', 'ENTERED_IN_ERROR'])
      .optional(),
    notes: z.string().trim().max(500).nullable().optional(),
  })
  .refine((d) => Object.keys(d).length > 0, { message: 'Provide at least one field to update.' });

export const CreateMedicationSchema = z
  .object({
    medicationName: z.string().trim().min(1).max(200),
    codeSystem: z.string().trim().max(60).nullable().optional(),
    codeValue: z.string().trim().max(60).nullable().optional(),
    dosage: z.string().trim().max(120).nullable().optional(),
    route: z.string().trim().max(80).nullable().optional(),
    frequency: z.string().trim().max(120).nullable().optional(),
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
    endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
    medicationStatus: z
      .enum(['ACTIVE', 'ON_HOLD', 'COMPLETED', 'STOPPED', 'HISTORICAL', 'UNKNOWN', 'ENTERED_IN_ERROR'])
      .default('UNKNOWN'),
    verificationStatus: BaseVerificationSchema.default('UNCONFIRMED'),
    sourceType: SourceTypeSchema.exclude(['REAL_DEVICE']).optional(),
    notes: z.string().trim().max(500).nullable().optional(),
  })
  .refine((d) => !d.startDate || !d.endDate || d.endDate >= d.startDate, {
    message: 'endDate cannot be earlier than startDate.',
  });

export const UpdateMedicationSchema = z
  .object({
    dosage: z.string().trim().max(120).nullable().optional(),
    route: z.string().trim().max(80).nullable().optional(),
    frequency: z.string().trim().max(120).nullable().optional(),
    endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
    medicationStatus: z
      .enum(['ACTIVE', 'ON_HOLD', 'COMPLETED', 'STOPPED', 'HISTORICAL', 'UNKNOWN', 'ENTERED_IN_ERROR'])
      .optional(),
    verificationStatus: BaseVerificationSchema.optional(),
    notes: z.string().trim().max(500).nullable().optional(),
  })
  .refine((d) => Object.keys(d).length > 0, { message: 'Provide at least one field to update.' });

export const CreateProcedureSchema = z.object({
  procedureName: z.string().trim().min(1).max(200),
  procedureCategory: z.string().trim().max(80).nullable().optional(),
  procedureStatus: z
    .enum(['PLANNED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'HISTORICAL', 'UNKNOWN', 'ENTERED_IN_ERROR'])
    .default('HISTORICAL'),
  procedureDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  outcomeNotes: z.string().trim().max(500).nullable().optional(),
  verificationStatus: BaseVerificationSchema.default('UNCONFIRMED'),
  sourceType: SourceTypeSchema.exclude(['REAL_DEVICE']).optional(),
});

export const UpdateProcedureSchema = z
  .object({
    procedureStatus: z
      .enum(['PLANNED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'HISTORICAL', 'UNKNOWN', 'ENTERED_IN_ERROR'])
      .optional(),
    procedureDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
    outcomeNotes: z.string().trim().max(500).nullable().optional(),
    verificationStatus: BaseVerificationSchema.optional(),
  })
  .refine((d) => Object.keys(d).length > 0, { message: 'Provide at least one field to update.' });

export const CreateImmunizationSchema = z.object({
  vaccineName: z.string().trim().min(1).max(200),
  doseNumber: z.number().int().positive().max(20).nullable().optional(),
  administrationDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  manufacturer: z.string().trim().max(120).nullable().optional(),
  lotNumber: z.string().trim().max(80).nullable().optional(),
  administeringProvider: z.string().trim().max(160).nullable().optional(),
  verificationStatus: BaseVerificationSchema.default('UNCONFIRMED'),
  sourceType: SourceTypeSchema.exclude(['REAL_DEVICE']).optional(),
  notes: z.string().trim().max(500).nullable().optional(),
});

export const UpdateImmunizationSchema = z
  .object({
    administrationDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
    verificationStatus: BaseVerificationSchema.optional(),
    notes: z.string().trim().max(500).nullable().optional(),
  })
  .refine((d) => Object.keys(d).length > 0, { message: 'Provide at least one field to update.' });

export const CreateFamilyHistorySchema = z.object({
  relationship: z.string().trim().min(1).max(80),
  conditionName: z.string().trim().min(1).max(200),
  ageOfOnsetYears: z.number().int().min(0).max(130).nullable().optional(),
  relevanceStatus: z
    .enum(['RECORDED', 'HIGH_RELEVANCE', 'RESOLVED', 'UNKNOWN', 'ENTERED_IN_ERROR'])
    .default('RECORDED'),
  sourceType: SourceTypeSchema.exclude(['REAL_DEVICE']).optional(),
  notes: z.string().trim().max(500).nullable().optional(),
});

export const UpdateFamilyHistorySchema = z
  .object({
    ageOfOnsetYears: z.number().int().min(0).max(130).nullable().optional(),
    relevanceStatus: z
      .enum(['RECORDED', 'HIGH_RELEVANCE', 'RESOLVED', 'UNKNOWN', 'ENTERED_IN_ERROR'])
      .optional(),
    notes: z.string().trim().max(500).nullable().optional(),
  })
  .refine((d) => Object.keys(d).length > 0, { message: 'Provide at least one field to update.' });

const CATEGORY_TABLE_MAP: Record<ClinicalHistoryCategory, string> = {
  allergies: 'patient_allergies',
  conditions: 'patient_conditions',
  medications: 'patient_medications',
  procedures: 'patient_procedures',
  immunizations: 'patient_immunizations',
  'family-history': 'patient_family_history',
};

function extractOrgIds(principal: AuthenticatedPrincipal): string[] {
  return Array.from(
    new Set(
      principal.memberships
        .map((m) => m.organizationId)
        .filter((id): id is string => Boolean(id))
    )
  );
}

/**
 * Strict server-side clinical history authorization guard.
 * - PATIENT: own record only
 * - CLINICIAN / HOSPITAL: only with verified care-mission/referral relationship (read);
 *   only CLINICIAN (with relationship) or PATIENT (own) may write.
 * - DISPATCHER / AMBULANCE_CREW / ADMIN: explicitly denied unrestricted clinical history access.
 */
export async function assertCanAccessClinicalHistory(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  patientProfileId: string,
  mode: 'read' | 'write'
): Promise<{
  patientProfileId: string;
  patientRefCode: string | null;
  careMissionId: string | null;
}> {
  const patientRes = await db.query<{
    id: string;
    tenant_id: string;
    user_id: string | null;
    patient_ref_code: string | null;
  }>(
    `SELECT id, tenant_id, user_id, patient_ref_code
     FROM patient_profiles
     WHERE id = $1
     LIMIT 1`,
    [patientProfileId]
  );
  const patient = patientRes.rows[0];
  if (!patient || patient.tenant_id !== principal.tenantId) {
    throw new AppError({
      statusCode: 404,
      code: 'PATIENT_NOT_FOUND',
      message: 'Patient record not found in your authorized tenant scope.',
    });
  }

  if (principal.role === 'PATIENT') {
    if (patient.user_id !== principal.userId) {
      throw new AppError({
        statusCode: 403,
        code: 'FORBIDDEN_PATIENT_DATA',
        message: 'Patients may only access their own clinical history.',
      });
    }
    const mRes = await db.query<{ id: string }>(
      `SELECT id FROM care_missions
       WHERE tenant_id = $1 AND patient_profile_id = $2
       ORDER BY (CASE WHEN current_state IN ('CLOSED','CANCELLED','MISSION_COMPLETED','MISSION_CANCELLED') THEN 1 ELSE 0 END), created_at DESC
       LIMIT 1`,
      [principal.tenantId, patient.id]
    );
    return {
      patientProfileId: patient.id,
      patientRefCode: patient.patient_ref_code,
      careMissionId: mRes.rows[0]?.id ?? null,
    };
  }

  if (
    principal.role === 'DISPATCHER' ||
    principal.role === 'AMBULANCE_CREW' ||
    principal.role === 'ADMIN'
  ) {
    throw new AppError({
      statusCode: 403,
      code: 'FORBIDDEN_CLINICAL_HISTORY_ACCESS',
      message:
        'Full clinical history access is restricted to the patient and authorized care-team clinicians.',
    });
  }

  if (mode === 'write' && principal.role !== 'CLINICIAN') {
    throw new AppError({
      statusCode: 403,
      code: 'FORBIDDEN_CLINICAL_HISTORY_WRITE',
      message: 'Only the patient or an authorized clinician may modify clinical history records.',
    });
  }

  const orgIds = extractOrgIds(principal);
  const linkRes = await db.query<{ id: string }>(
    `SELECT DISTINCT cm.id
     FROM care_missions cm
     LEFT JOIN mission_participants mp ON mp.care_mission_id = cm.id
     LEFT JOIN referral_requests rr ON rr.care_mission_id = cm.id
     LEFT JOIN hospitals rh ON rh.id = rr.receiving_hospital_id
     WHERE cm.tenant_id = $1
       AND cm.patient_profile_id = $2
       AND (
         mp.user_id = $3
         OR (cardinality($4::uuid[]) > 0 AND (
           mp.organization_id = ANY($4::uuid[])
           OR rr.sending_organization_id = ANY($4::uuid[])
           OR rh.organization_id = ANY($4::uuid[])
         ))
       )
     ORDER BY cm.id
     LIMIT 1`,
    [principal.tenantId, patient.id, principal.userId, orgIds]
  );

  if (!linkRes.rows[0]) {
    throw new AppError({
      statusCode: 403,
      code: 'FORBIDDEN_NO_CARE_RELATIONSHIP',
      message: 'You do not have an authorized care relationship with this patient.',
    });
  }

  return {
    patientProfileId: patient.id,
    patientRefCode: patient.patient_ref_code,
    careMissionId: linkRes.rows[0].id,
  };
}

function mapPgConstraintError(err: unknown): never {
  const e = err as { code?: string; message?: string };
  if (e?.code === '23514') {
    throw new AppError({
      statusCode: 409,
      code: 'CLINICAL_STATE_CONFLICT',
      message: e.message?.includes('NO_KNOWN_ALLERGY')
        ? 'Conflicting allergy state: NO_KNOWN_ALLERGY cannot coexist with an ACTIVE allergy.'
        : 'Record violates a clinical data integrity constraint.',
    });
  }
  if (e?.code === '23505') {
    throw new AppError({
      statusCode: 409,
      code: 'DUPLICATE_CLINICAL_RECORD',
      message: 'A conflicting active record already exists for this patient.',
    });
  }
  throw err;
}

export async function getPatientClinicalSummary(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  patientProfileId: string
) {
  const access = await assertCanAccessClinicalHistory(db, principal, patientProfileId, 'read');

  const [allergies, conditions, medications, procedures, immunizations, family] =
    await Promise.all([
      db.query<{
        id: string;
        allergen_name: string;
        severity: string | null;
        clinical_status: string;
        verification_status: string;
        is_demo: boolean;
        is_synthetic: boolean;
      }>(
        `SELECT id, allergen_name, severity, clinical_status, verification_status, is_demo, is_synthetic
         FROM patient_allergies
         WHERE tenant_id = $1 AND patient_profile_id = $2
           AND clinical_status IN ('ACTIVE', 'NO_KNOWN_ALLERGY')
         ORDER BY clinical_status ASC, allergen_name ASC
         LIMIT 50`,
        [principal.tenantId, access.patientProfileId]
      ),
      db.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count
         FROM patient_conditions
         WHERE tenant_id = $1 AND patient_profile_id = $2 AND clinical_status = 'ACTIVE'`,
        [principal.tenantId, access.patientProfileId]
      ),
      db.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count
         FROM patient_medications
         WHERE tenant_id = $1 AND patient_profile_id = $2 AND medication_status = 'ACTIVE'`,
        [principal.tenantId, access.patientProfileId]
      ),
      db.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count
         FROM patient_procedures
         WHERE tenant_id = $1 AND patient_profile_id = $2 AND procedure_status <> 'ENTERED_IN_ERROR'`,
        [principal.tenantId, access.patientProfileId]
      ),
      db.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count
         FROM patient_immunizations
         WHERE tenant_id = $1 AND patient_profile_id = $2 AND verification_status <> 'ENTERED_IN_ERROR'`,
        [principal.tenantId, access.patientProfileId]
      ),
      db.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count
         FROM patient_family_history
         WHERE tenant_id = $1 AND patient_profile_id = $2 AND relevance_status <> 'ENTERED_IN_ERROR'`,
        [principal.tenantId, access.patientProfileId]
      ),
    ]);

  const noKnownAllergy = allergies.rows.some((r) => r.clinical_status === 'NO_KNOWN_ALLERGY');
  const activeAllergies = allergies.rows
    .filter((r) => r.clinical_status === 'ACTIVE')
    .map((r) => ({
      id: r.id,
      allergenName: r.allergen_name,
      severity: r.severity,
      verificationStatus: r.verification_status,
      isDemo: r.is_demo,
      isSynthetic: r.is_synthetic,
    }));

  return {
    patientProfileId: access.patientProfileId,
    patientRefCode: access.patientRefCode,
    careMissionId: access.careMissionId,
    noKnownAllergy,
    activeAllergies,
    counts: {
      activeAllergies: activeAllergies.length,
      activeConditions: Number(conditions.rows[0]?.count ?? '0'),
      activeMedications: Number(medications.rows[0]?.count ?? '0'),
      procedures: Number(procedures.rows[0]?.count ?? '0'),
      immunizations: Number(immunizations.rows[0]?.count ?? '0'),
      familyHistory: Number(family.rows[0]?.count ?? '0'),
    },
    socialHistoryAvailable: false,
    socialHistoryNote: 'No patient_social_history table exists in the current database schema.',
    disclaimer:
      'Recorded clinical history only. Unconfirmed, synthetic, or demo records do not establish a clinical diagnosis.',
  };
}

export async function getPatientClinicalHistory(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  patientProfileId: string,
  options: { category?: ClinicalHistoryCategory; limit?: number; offset?: number } = {}
) {
  const access = await assertCanAccessClinicalHistory(db, principal, patientProfileId, 'read');
  const limit = Math.min(Math.max(options.limit ?? 50, 1), 100);
  const offset = Math.max(options.offset ?? 0, 0);

  const fetchAllergies = async () => {
    const res = await db.query(
      `SELECT id, allergen_name, allergy_category, reaction_description, severity,
              clinical_status, verification_status, source_type, recorded_by_user_id,
              recorded_at, notes, is_demo, is_synthetic, created_at, updated_at
       FROM patient_allergies
       WHERE tenant_id = $1 AND patient_profile_id = $2
       ORDER BY recorded_at DESC
       LIMIT $3 OFFSET $4`,
      [principal.tenantId, access.patientProfileId, limit, offset]
    );
    return res.rows;
  };
  const fetchConditions = async () => {
    const res = await db.query(
      `SELECT id, condition_name, code_system, code_value, clinical_description,
              clinical_status, severity, onset_date, resolution_date, verification_status,
              source_type, recorded_by_user_id, recorded_at, notes, is_demo, is_synthetic,
              created_at, updated_at
       FROM patient_conditions
       WHERE tenant_id = $1 AND patient_profile_id = $2
       ORDER BY recorded_at DESC
       LIMIT $3 OFFSET $4`,
      [principal.tenantId, access.patientProfileId, limit, offset]
    );
    return res.rows;
  };
  const fetchMedications = async () => {
    const res = await db.query(
      `SELECT id, medication_name, code_system, code_value, dosage, route, frequency,
              start_date, end_date, medication_status, prescribing_clinician_id,
              verification_status, source_type, recorded_by_user_id, recorded_at,
              notes, is_demo, is_synthetic, created_at, updated_at
       FROM patient_medications
       WHERE tenant_id = $1 AND patient_profile_id = $2
       ORDER BY recorded_at DESC
       LIMIT $3 OFFSET $4`,
      [principal.tenantId, access.patientProfileId, limit, offset]
    );
    return res.rows;
  };
  const fetchProcedures = async () => {
    const res = await db.query(
      `SELECT id, procedure_name, procedure_category, procedure_status, procedure_date,
              facility_hospital_id, performing_clinician_id, outcome_notes,
              verification_status, source_type, recorded_by_user_id, recorded_at,
              is_demo, is_synthetic, created_at, updated_at
       FROM patient_procedures
       WHERE tenant_id = $1 AND patient_profile_id = $2
       ORDER BY recorded_at DESC
       LIMIT $3 OFFSET $4`,
      [principal.tenantId, access.patientProfileId, limit, offset]
    );
    return res.rows;
  };
  const fetchImmunizations = async () => {
    const res = await db.query(
      `SELECT id, vaccine_name, dose_number, administration_date, manufacturer,
              lot_number, administering_provider, verification_status, source_type,
              recorded_by_user_id, recorded_at, notes, is_demo, is_synthetic,
              created_at, updated_at
       FROM patient_immunizations
       WHERE tenant_id = $1 AND patient_profile_id = $2
       ORDER BY COALESCE(administration_date, DATE '1900-01-01') DESC, recorded_at DESC
       LIMIT $3 OFFSET $4`,
      [principal.tenantId, access.patientProfileId, limit, offset]
    );
    return res.rows;
  };
  const fetchFamily = async () => {
    const res = await db.query(
      `SELECT id, relationship, condition_name, age_of_onset_years, relevance_status,
              source_type, recorded_by_user_id, recorded_at, notes, is_demo, is_synthetic,
              created_at, updated_at
       FROM patient_family_history
       WHERE tenant_id = $1 AND patient_profile_id = $2
       ORDER BY recorded_at DESC
       LIMIT $3 OFFSET $4`,
      [principal.tenantId, access.patientProfileId, limit, offset]
    );
    return res.rows;
  };

  if (options.category) {
    const loaderMap: Record<ClinicalHistoryCategory, () => Promise<unknown[]>> = {
      allergies: fetchAllergies,
      conditions: fetchConditions,
      medications: fetchMedications,
      procedures: fetchProcedures,
      immunizations: fetchImmunizations,
      'family-history': fetchFamily,
    };
    const items = await loaderMap[options.category]();
    return {
      patientProfileId: access.patientProfileId,
      category: options.category,
      pagination: { limit, offset, returned: items.length },
      items,
      socialHistoryAvailable: false,
    };
  }

  const [allergies, conditions, medications, procedures, immunizations, familyHistory] =
    await Promise.all([
      fetchAllergies(),
      fetchConditions(),
      fetchMedications(),
      fetchProcedures(),
      fetchImmunizations(),
      fetchFamily(),
    ]);

  return {
    patientProfileId: access.patientProfileId,
    pagination: { limit, offset },
    allergies,
    conditions,
    medications,
    procedures,
    immunizations,
    familyHistory,
    socialHistoryAvailable: false,
    socialHistoryNote: 'No patient_social_history table exists in the current database schema.',
  };
}

async function recordClinicalAuditAndEvent(
  tx: DatabaseClient,
  principal: AuthenticatedPrincipal,
  patientProfileId: string,
  careMissionId: string | null,
  category: ClinicalHistoryCategory,
  entryId: string,
  action: 'CLINICAL_HISTORY_CREATED' | 'CLINICAL_HISTORY_UPDATED',
  isSimulated: boolean
) {
  // Never log raw clinical payloads, allergen names, or notes into audit_events or outbox events!
  await tx.query(
    `INSERT INTO audit_events (
       tenant_id, actor_user_id, actor_role, organization_id,
       action, entity_type, entity_id, reason, source, event_timestamp
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'API',CURRENT_TIMESTAMP)`,
    [
      principal.tenantId,
      principal.userId,
      principal.role,
      principal.organizationId ?? null,
      action,
      CATEGORY_TABLE_MAP[category],
      entryId,
      `category=${category}`,
    ]
  );

  await enqueueDomainEvent(tx, {
    tenantId: principal.tenantId,
    eventType: 'patient.status.changed',
    channelScope: careMissionId ? 'MISSION' : 'USER',
    visibilityScope: 'PATIENT_VISIBLE',
    careMissionId,
    targetUserId: careMissionId ? null : principal.userId,
    payload: {
      category,
      changeType: action === 'CLINICAL_HISTORY_CREATED' ? 'CREATED' : 'UPDATED',
    },
    isSimulated,
  });
}

export async function createClinicalHistoryEntry(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  patientProfileId: string,
  category: ClinicalHistoryCategory,
  rawBody: unknown
) {
  const access = await assertCanAccessClinicalHistory(db, principal, patientProfileId, 'write');
  const isPatient = principal.role === 'PATIENT';

  const forceProvenance = <T extends { sourceType?: string; verificationStatus?: string }>(parsed: T) => ({
    sourceType: isPatient ? 'PATIENT_REPORTED' : (parsed.sourceType ?? 'CLINICAL_RECORD'),
    verificationStatus: isPatient ? 'UNCONFIRMED' : (parsed.verificationStatus ?? 'UNCONFIRMED'),
    isSimulated: !isPatient && parsed.sourceType === 'SIMULATED_DEMO',
  });

  try {
    return await db.withTransaction(async (tx) => {
      let row: Record<string, unknown>;
      let isSimulated = false;

      if (category === 'allergies') {
        const d = CreateAllergySchema.parse(rawBody);
        const prov = forceProvenance(d);
        isSimulated = prov.isSimulated;
        const res = await tx.query<Record<string, unknown>>(
          `INSERT INTO patient_allergies (
             tenant_id, patient_profile_id, allergen_name, allergy_category,
             reaction_description, severity, clinical_status, verification_status,
             source_type, recorded_by_user_id, notes, is_demo, is_synthetic
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$12)
           RETURNING *`,
          [
            principal.tenantId,
            access.patientProfileId,
            d.allergenName,
            d.allergyCategory ?? null,
            d.reactionDescription ?? null,
            d.severity ?? null,
            d.clinicalStatus,
            prov.verificationStatus,
            prov.sourceType,
            principal.userId,
            d.notes ?? null,
            isSimulated,
          ]
        );
        row = res.rows[0]!;
      } else if (category === 'conditions') {
        const d = CreateConditionSchema.parse(rawBody);
        const prov = forceProvenance(d);
        isSimulated = prov.isSimulated;
        const res = await tx.query<Record<string, unknown>>(
          `INSERT INTO patient_conditions (
             tenant_id, patient_profile_id, condition_name, code_system, code_value,
             clinical_description, clinical_status, severity, onset_date, resolution_date,
             verification_status, source_type, recorded_by_user_id, notes, is_demo, is_synthetic
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$15)
           RETURNING *`,
          [
            principal.tenantId,
            access.patientProfileId,
            d.conditionName,
            d.codeSystem ?? null,
            d.codeValue ?? null,
            d.clinicalDescription ?? null,
            d.clinicalStatus,
            d.severity ?? null,
            d.onsetDate ?? null,
            d.resolutionDate ?? null,
            prov.verificationStatus,
            prov.sourceType,
            principal.userId,
            d.notes ?? null,
            isSimulated,
          ]
        );
        row = res.rows[0]!;
      } else if (category === 'medications') {
        const d = CreateMedicationSchema.parse(rawBody);
        const prov = forceProvenance(d);
        isSimulated = prov.isSimulated;
        const res = await tx.query<Record<string, unknown>>(
          `INSERT INTO patient_medications (
             tenant_id, patient_profile_id, medication_name, code_system, code_value,
             dosage, route, frequency, start_date, end_date, medication_status,
             verification_status, source_type, recorded_by_user_id, notes, is_demo, is_synthetic
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$16)
           RETURNING *`,
          [
            principal.tenantId,
            access.patientProfileId,
            d.medicationName,
            d.codeSystem ?? null,
            d.codeValue ?? null,
            d.dosage ?? null,
            d.route ?? null,
            d.frequency ?? null,
            d.startDate ?? null,
            d.endDate ?? null,
            d.medicationStatus,
            prov.verificationStatus,
            prov.sourceType,
            principal.userId,
            d.notes ?? null,
            isSimulated,
          ]
        );
        row = res.rows[0]!;
      } else if (category === 'procedures') {
        const d = CreateProcedureSchema.parse(rawBody);
        const prov = forceProvenance(d);
        isSimulated = prov.isSimulated;
        const res = await tx.query<Record<string, unknown>>(
          `INSERT INTO patient_procedures (
             tenant_id, patient_profile_id, procedure_name, procedure_category,
             procedure_status, procedure_date, outcome_notes, verification_status,
             source_type, recorded_by_user_id, is_demo, is_synthetic
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$11)
           RETURNING *`,
          [
            principal.tenantId,
            access.patientProfileId,
            d.procedureName,
            d.procedureCategory ?? null,
            d.procedureStatus,
            d.procedureDate ?? null,
            d.outcomeNotes ?? null,
            prov.verificationStatus,
            prov.sourceType,
            principal.userId,
            isSimulated,
          ]
        );
        row = res.rows[0]!;
      } else if (category === 'immunizations') {
        const d = CreateImmunizationSchema.parse(rawBody);
        const prov = forceProvenance(d);
        isSimulated = prov.isSimulated;
        const res = await tx.query<Record<string, unknown>>(
          `INSERT INTO patient_immunizations (
             tenant_id, patient_profile_id, vaccine_name, dose_number, administration_date,
             manufacturer, lot_number, administering_provider, verification_status,
             source_type, recorded_by_user_id, notes, is_demo, is_synthetic
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$13)
           RETURNING *`,
          [
            principal.tenantId,
            access.patientProfileId,
            d.vaccineName,
            d.doseNumber ?? null,
            d.administrationDate ?? null,
            d.manufacturer ?? null,
            d.lotNumber ?? null,
            d.administeringProvider ?? null,
            prov.verificationStatus,
            prov.sourceType,
            principal.userId,
            d.notes ?? null,
            isSimulated,
          ]
        );
        row = res.rows[0]!;
      } else {
        const d = CreateFamilyHistorySchema.parse(rawBody);
        const prov = forceProvenance(d);
        isSimulated = prov.isSimulated;
        const res = await tx.query<Record<string, unknown>>(
          `INSERT INTO patient_family_history (
             tenant_id, patient_profile_id, relationship, condition_name,
             age_of_onset_years, relevance_status, source_type,
             recorded_by_user_id, notes, is_demo, is_synthetic
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$10)
           RETURNING *`,
          [
            principal.tenantId,
            access.patientProfileId,
            d.relationship,
            d.conditionName,
            d.ageOfOnsetYears ?? null,
            d.relevanceStatus,
            prov.sourceType,
            principal.userId,
            d.notes ?? null,
            isSimulated,
          ]
        );
        row = res.rows[0]!;
      }

      await recordClinicalAuditAndEvent(
        tx,
        principal,
        access.patientProfileId,
        access.careMissionId,
        category,
        String(row['id']),
        'CLINICAL_HISTORY_CREATED',
        isSimulated
      );
      return row;
    });
  } catch (err) {
    if (err instanceof z.ZodError) {
      throw new AppError({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: 'Invalid clinical history payload.',
        details: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      });
    }
    mapPgConstraintError(err);
  }
}

export async function updateClinicalHistoryEntry(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  patientProfileId: string,
  category: ClinicalHistoryCategory,
  entryId: string,
  rawBody: unknown
) {
  const access = await assertCanAccessClinicalHistory(db, principal, patientProfileId, 'write');
  const isPatient = principal.role === 'PATIENT';

  const mapColumn = (colMap: Record<string, string>, input: Record<string, unknown>) => {
    const sets: string[] = [];
    const params: unknown[] = [];
    for (const [key, value] of Object.entries(input)) {
      if (value === undefined) continue;
      if (isPatient && key === 'verificationStatus') continue; // Patients cannot self-confirm records
      const dbCol = colMap[key];
      if (!dbCol) continue;
      params.push(value);
      sets.push(`${dbCol} = $${params.length}`);
    }
    return { sets, params };
  };

  try {
    return await db.withTransaction(async (tx) => {
      let colMap: Record<string, string>;
      let parsed: Record<string, unknown>;

      if (category === 'allergies') {
        parsed = UpdateAllergySchema.parse(rawBody);
        colMap = {
          reactionDescription: 'reaction_description',
          severity: 'severity',
          clinicalStatus: 'clinical_status',
          verificationStatus: 'verification_status',
          notes: 'notes',
        };
      } else if (category === 'conditions') {
        parsed = UpdateConditionSchema.parse(rawBody);
        colMap = {
          clinicalDescription: 'clinical_description',
          clinicalStatus: 'clinical_status',
          severity: 'severity',
          resolutionDate: 'resolution_date',
          verificationStatus: 'verification_status',
          notes: 'notes',
        };
      } else if (category === 'medications') {
        parsed = UpdateMedicationSchema.parse(rawBody);
        colMap = {
          dosage: 'dosage',
          route: 'route',
          frequency: 'frequency',
          endDate: 'end_date',
          medicationStatus: 'medication_status',
          verificationStatus: 'verification_status',
          notes: 'notes',
        };
      } else if (category === 'procedures') {
        parsed = UpdateProcedureSchema.parse(rawBody);
        colMap = {
          procedureStatus: 'procedure_status',
          procedureDate: 'procedure_date',
          outcomeNotes: 'outcome_notes',
          verificationStatus: 'verification_status',
        };
      } else if (category === 'immunizations') {
        parsed = UpdateImmunizationSchema.parse(rawBody);
        colMap = {
          administrationDate: 'administration_date',
          verificationStatus: 'verification_status',
          notes: 'notes',
        };
      } else {
        parsed = UpdateFamilyHistorySchema.parse(rawBody);
        colMap = {
          ageOfOnsetYears: 'age_of_onset_years',
          relevanceStatus: 'relevance_status',
          notes: 'notes',
        };
      }

      const { sets, params } = mapColumn(colMap, parsed);
      if (sets.length === 0) {
        throw new AppError({
          statusCode: 400,
          code: 'VALIDATION_ERROR',
          message: 'No permitted updatable fields provided.',
        });
      }

      const table = CATEGORY_TABLE_MAP[category];
      params.push(entryId, principal.tenantId, access.patientProfileId);
      const res = await tx.query<Record<string, unknown>>(
        `UPDATE ${table}
         SET ${sets.join(', ')}, updated_at = CURRENT_TIMESTAMP
         WHERE id = $${params.length - 2}
           AND tenant_id = $${params.length - 1}
           AND patient_profile_id = $${params.length}
         RETURNING *`,
        params
      );

      const updated = res.rows[0];
      if (!updated) {
        throw new AppError({
          statusCode: 404,
          code: 'CLINICAL_RECORD_NOT_FOUND',
          message: 'Clinical history entry not found for this patient.',
        });
      }

      await recordClinicalAuditAndEvent(
        tx,
        principal,
        access.patientProfileId,
        access.careMissionId,
        category,
        entryId,
        'CLINICAL_HISTORY_UPDATED',
        Boolean(updated['is_simulated'] || updated['is_demo'])
      );
      return updated;
    });
  } catch (err) {
    if (err instanceof z.ZodError) {
      throw new AppError({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: 'Invalid clinical history update payload.',
        details: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      });
    }
    mapPgConstraintError(err);
  }
}
