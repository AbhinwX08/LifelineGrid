import { z } from 'zod';
import { AppError } from '../../common/errors/app-error.js';
import type { AuthenticatedPrincipal } from '../../common/types/roles.js';
import type { DatabaseClient } from '../../config/database.js';
import { enqueueDomainEvent } from '../events/domain-outbox.service.js';

export const CreateDutyScheduleSchema = z
  .object({
    hospitalId: z.string().uuid(),
    departmentId: z.string().uuid().nullable().optional(),
    affiliationId: z.string().uuid().nullable().optional(),
    dutyStart: z.string().datetime({ offset: true }),
    dutyEnd: z.string().datetime({ offset: true }),
    dutyType: z
      .enum(['REGULAR', 'EMERGENCY_SHIFT', 'SURGERY', 'ROUNDING', 'CLINIC', 'TRAINING', 'OTHER'])
      .default('REGULAR'),
    notes: z.string().trim().max(400).nullable().optional(),
  })
  .refine((d) => new Date(d.dutyEnd).getTime() > new Date(d.dutyStart).getTime(), {
    message: 'dutyEnd must be strictly after dutyStart.',
  });

export const CreateOnCallRosterSchema = z
  .object({
    clinicianProfileId: z.string().uuid(),
    departmentId: z.string().uuid().nullable().optional(),
    onCallStart: z.string().datetime({ offset: true }),
    onCallEnd: z.string().datetime({ offset: true }),
    onCallRole: z.string().trim().min(2).max(120),
    escalationPriority: z.number().int().min(1).max(20).default(1),
    contactReference: z.string().trim().max(120).nullable().optional(),
  })
  .refine((d) => new Date(d.onCallEnd).getTime() > new Date(d.onCallStart).getTime(), {
    message: 'onCallEnd must be strictly after onCallStart.',
  });

export const CreateLeaveRecordSchema = z
  .object({
    leaveCategory: z.enum(['ANNUAL', 'SICK', 'EMERGENCY', 'ACADEMIC', 'PARENTAL', 'OTHER']),
    leaveStart: z.string().datetime({ offset: true }),
    leaveEnd: z.string().datetime({ offset: true }),
    notes: z.string().trim().max(400).nullable().optional(),
  })
  .refine((d) => new Date(d.leaveEnd).getTime() > new Date(d.leaveStart).getTime(), {
    message: 'leaveEnd must be strictly after leaveStart.',
  });

export async function resolveOwnClinicianProfile(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal
): Promise<{ id: string; display_name: string; specialty_area: string }> {
  const res = await db.query<{ id: string; display_name: string; specialty_area: string }>(
    `SELECT id, display_name, specialty_area
     FROM clinician_profiles
     WHERE tenant_id = $1 AND user_id = $2
     LIMIT 1`,
    [principal.tenantId, principal.userId]
  );
  const row = res.rows[0];
  if (!row) {
    throw new AppError({
      statusCode: 404,
      code: 'CLINICIAN_PROFILE_NOT_FOUND',
      message: 'No clinician profile is associated with this account.',
    });
  }
  return row;
}

export async function getClinicianSpecialties(
  db: DatabaseClient,
  tenantId: string,
  clinicianProfileId: string
) {
  const res = await db.query(
    `SELECT cs.id, cs.specialty_id, ms.specialty_code, ms.display_name AS specialty_name,
            ms.description, cs.is_primary, cs.verification_status, cs.verified_at,
            cs.source_type, cs.source_reference, cs.is_demo, cs.is_synthetic
     FROM clinician_specialties cs
     JOIN medical_specialties ms ON ms.id = cs.specialty_id
     WHERE cs.tenant_id = $1 AND cs.clinician_profile_id = $2
     ORDER BY cs.is_primary DESC, ms.display_name ASC`,
    [tenantId, clinicianProfileId]
  );
  return res.rows;
}

export async function getClinicianAffiliations(
  db: DatabaseClient,
  tenantId: string,
  clinicianProfileId: string
) {
  const res = await db.query(
    `SELECT cha.id, cha.hospital_id, h.name AS hospital_name, h.facility_code,
            cha.department_id, hd.display_name AS department_name,
            cha.affiliation_type, cha.status, cha.start_date, cha.end_date,
            cha.verification_status, cha.source_type, cha.is_demo, cha.is_synthetic
     FROM clinician_hospital_affiliations cha
     JOIN hospitals h ON h.id = cha.hospital_id
     LEFT JOIN hospital_departments hd ON hd.id = cha.department_id AND hd.hospital_id = cha.hospital_id
     WHERE cha.tenant_id = $1 AND cha.clinician_profile_id = $2
     ORDER BY (CASE WHEN cha.status = 'ACTIVE' THEN 0 ELSE 1 END), h.name ASC`,
    [tenantId, clinicianProfileId]
  );
  return res.rows;
}

export async function getClinicianCredentialsSummary(
  db: DatabaseClient,
  tenantId: string,
  clinicianProfileId: string
) {
  const res = await db.query(
    `SELECT pc.id, pc.credential_code, pc.issuing_body, pc.qualification_title,
            pc.awarding_institution, pc.qualification_category,
            pc.specialty_id, ms.display_name AS specialty_name, pc.verification_state,
            pc.issued_at, pc.expires_at, pc.verified_at, pc.source_type, pc.revoked_at
     FROM professional_credentials pc
     JOIN clinician_profiles cp ON cp.id = pc.clinician_id
     LEFT JOIN medical_specialties ms ON ms.id = pc.specialty_id
     WHERE cp.tenant_id = $1 AND pc.clinician_id = $2
     ORDER BY pc.expires_at DESC NULLS LAST, pc.issued_at DESC`,
    [tenantId, clinicianProfileId]
  );
  return res.rows;
}

export async function getClinicianSchedules(
  db: DatabaseClient,
  tenantId: string,
  clinicianProfileId: string,
  options: { from?: string; to?: string; limit?: number; offset?: number } = {}
) {
  const limit = Math.min(Math.max(options.limit ?? 50, 1), 100);
  const offset = Math.max(options.offset ?? 0, 0);
  const clauses = ['cds.tenant_id = $1', 'cds.clinician_profile_id = $2'];
  const params: unknown[] = [tenantId, clinicianProfileId];

  if (options.from) {
    params.push(options.from);
    clauses.push(`cds.duty_end > $${params.length}::timestamptz`);
  }
  if (options.to) {
    params.push(options.to);
    clauses.push(`cds.duty_start < $${params.length}::timestamptz`);
  }
  params.push(limit, offset);

  const res = await db.query(
    `SELECT cds.id, cds.hospital_id, h.name AS hospital_name,
            cds.department_id, hd.display_name AS department_name,
            cds.affiliation_id, cds.duty_start, cds.duty_end, cds.duty_type,
            cds.schedule_status, cds.source_type, cds.notes, cds.is_demo, cds.is_synthetic
     FROM clinician_duty_schedules cds
     JOIN hospitals h ON h.id = cds.hospital_id
     LEFT JOIN hospital_departments hd ON hd.id = cds.department_id AND hd.hospital_id = cds.hospital_id
     WHERE ${clauses.join(' AND ')}
     ORDER BY cds.duty_start ASC
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );

  return {
    clinicianProfileId,
    isLivePresenceVerified: false,
    presenceNote: 'Duty schedules reflect planned rosters, not verified physical presence.',
    pagination: { limit, offset, returned: res.rows.length },
    schedules: res.rows,
  };
}

export async function getClinicianOnCallRosters(
  db: DatabaseClient,
  tenantId: string,
  clinicianProfileId: string,
  options: { from?: string; to?: string; limit?: number; offset?: number } = {}
) {
  const limit = Math.min(Math.max(options.limit ?? 50, 1), 100);
  const offset = Math.max(options.offset ?? 0, 0);
  const clauses = ['cor.tenant_id = $1', 'cor.clinician_profile_id = $2'];
  const params: unknown[] = [tenantId, clinicianProfileId];

  if (options.from) {
    params.push(options.from);
    clauses.push(`cor.on_call_end > $${params.length}::timestamptz`);
  }
  if (options.to) {
    params.push(options.to);
    clauses.push(`cor.on_call_start < $${params.length}::timestamptz`);
  }
  params.push(limit, offset);

  const res = await db.query(
    `SELECT cor.id, cor.hospital_id, h.name AS hospital_name,
            cor.department_id, hd.display_name AS department_name,
            cor.on_call_start, cor.on_call_end, cor.on_call_role,
            cor.escalation_priority, cor.assignment_status, cor.contact_reference,
            cor.source_type, cor.is_demo, cor.is_synthetic
     FROM clinician_on_call_rosters cor
     JOIN hospitals h ON h.id = cor.hospital_id
     LEFT JOIN hospital_departments hd ON hd.id = cor.department_id AND hd.hospital_id = cor.hospital_id
     WHERE ${clauses.join(' AND ')}
     ORDER BY cor.on_call_start ASC, cor.escalation_priority ASC
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );

  return {
    clinicianProfileId,
    isLivePresenceVerified: false,
    pagination: { limit, offset, returned: res.rows.length },
    onCallRosters: res.rows,
  };
}

export async function getOwnClinicianLeaveRecords(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  clinicianProfileId: string,
  options: { limit?: number; offset?: number } = {}
) {
  const limit = Math.min(Math.max(options.limit ?? 50, 1), 100);
  const offset = Math.max(options.offset ?? 0, 0);
  const res = await db.query(
    `SELECT id, leave_category, leave_start, leave_end, approval_status,
            approved_at, source_type, notes, is_demo, is_synthetic, created_at
     FROM clinician_leave_records
     WHERE tenant_id = $1 AND clinician_profile_id = $2
     ORDER BY leave_start DESC
     LIMIT $3 OFFSET $4`,
    [principal.tenantId, clinicianProfileId, limit, offset]
  );
  return {
    clinicianProfileId,
    pagination: { limit, offset, returned: res.rows.length },
    leaveRecords: res.rows,
  };
}

export async function createClinicianDutySchedule(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  clinicianProfileId: string,
  rawBody: unknown
) {
  const parsed = CreateDutyScheduleSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new AppError({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'Invalid duty schedule payload.',
      details: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    });
  }
  const d = parsed.data;

  return db.withTransaction(async (tx) => {
    // Verify active affiliation at this hospital in the same tenant
    const affRes = await tx.query<{ id: string }>(
      `SELECT id FROM clinician_hospital_affiliations
       WHERE tenant_id = $1
         AND clinician_profile_id = $2
         AND hospital_id = $3
         AND status = 'ACTIVE'
       LIMIT 1`,
      [principal.tenantId, clinicianProfileId, d.hospitalId]
    );
    if (!affRes.rows[0]) {
      throw new AppError({
        statusCode: 403,
        code: 'NO_ACTIVE_AFFILIATION',
        message: 'Clinician does not have an active affiliation with the specified hospital.',
      });
    }

    if (d.departmentId) {
      const deptRes = await tx.query<{ id: string }>(
        `SELECT id FROM hospital_departments
         WHERE id = $1 AND hospital_id = $2
         LIMIT 1`,
        [d.departmentId, d.hospitalId]
      );
      if (!deptRes.rows[0]) {
        throw new AppError({
          statusCode: 400,
          code: 'INVALID_DEPARTMENT',
          message: 'Department does not belong to the specified hospital.',
        });
      }
    }

    // Check overlapping non-cancelled duty schedule
    const overlapDuty = await tx.query<{ id: string }>(
      `SELECT id FROM clinician_duty_schedules
       WHERE tenant_id = $1
         AND clinician_profile_id = $2
         AND schedule_status IN ('SCHEDULED', 'ACTIVE')
         AND duty_start < $4::timestamptz
         AND duty_end > $3::timestamptz
       LIMIT 1`,
      [principal.tenantId, clinicianProfileId, d.dutyStart, d.dutyEnd]
    );
    if (overlapDuty.rows[0]) {
      throw new AppError({
        statusCode: 409,
        code: 'SCHEDULE_OVERLAP_CONFLICT',
        message: 'Duty schedule overlaps an existing scheduled or active duty shift.',
      });
    }

    // Check approved leave conflict
    const leaveConflict = await tx.query<{ id: string }>(
      `SELECT id FROM clinician_leave_records
       WHERE tenant_id = $1
         AND clinician_profile_id = $2
         AND approval_status = 'APPROVED'
         AND leave_start < $4::timestamptz
         AND leave_end > $3::timestamptz
       LIMIT 1`,
      [principal.tenantId, clinicianProfileId, d.dutyStart, d.dutyEnd]
    );
    if (leaveConflict.rows[0]) {
      throw new AppError({
        statusCode: 409,
        code: 'LEAVE_CONFLICT',
        message: 'Duty schedule conflicts with an approved leave record.',
      });
    }

    const inserted = await tx.query<Record<string, unknown>>(
      `INSERT INTO clinician_duty_schedules (
         tenant_id, clinician_profile_id, affiliation_id, hospital_id, department_id,
         duty_start, duty_end, duty_type, schedule_status, created_by_user_id,
         source_type, notes
       ) VALUES ($1,$2,$3,$4,$5,$6::timestamptz,$7::timestamptz,$8,'SCHEDULED',$9,'MANUAL_ENTRY',$10)
       RETURNING *`,
      [
        principal.tenantId,
        clinicianProfileId,
        d.affiliationId ?? affRes.rows[0].id,
        d.hospitalId,
        d.departmentId ?? null,
        d.dutyStart,
        d.dutyEnd,
        d.dutyType,
        principal.userId,
        d.notes ?? null,
      ]
    );

    const row = inserted.rows[0]!;
    await tx.query(
      `INSERT INTO audit_events (
         tenant_id, actor_user_id, actor_role, organization_id,
         action, entity_type, entity_id, reason, source, event_timestamp
       ) VALUES ($1,$2,$3,$4,'CLINICIAN_DUTY_SCHEDULE_CREATED','clinician_duty_schedules',$5,$6,'API',CURRENT_TIMESTAMP)`,
      [
        principal.tenantId,
        principal.userId,
        principal.role,
        principal.organizationId ?? null,
        String(row['id']),
        `dutyType=${d.dutyType}`,
      ]
    );

    return row;
  });
}

export async function createClinicianLeaveRecord(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  clinicianProfileId: string,
  rawBody: unknown
) {
  const parsed = CreateLeaveRecordSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new AppError({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'Invalid leave record payload.',
      details: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    });
  }
  const d = parsed.data;

  return db.withTransaction(async (tx) => {
    const overlapLeave = await tx.query<{ id: string }>(
      `SELECT id FROM clinician_leave_records
       WHERE tenant_id = $1
         AND clinician_profile_id = $2
         AND approval_status IN ('REQUESTED', 'APPROVED')
         AND leave_start < $4::timestamptz
         AND leave_end > $3::timestamptz
       LIMIT 1`,
      [principal.tenantId, clinicianProfileId, d.leaveStart, d.leaveEnd]
    );
    if (overlapLeave.rows[0]) {
      throw new AppError({
        statusCode: 409,
        code: 'LEAVE_OVERLAP_CONFLICT',
        message: 'Leave request overlaps an existing requested or approved leave period.',
      });
    }

    const inserted = await tx.query<Record<string, unknown>>(
      `INSERT INTO clinician_leave_records (
         tenant_id, clinician_profile_id, leave_category, leave_start, leave_end,
         approval_status, source_type, notes
       ) VALUES ($1,$2,$3,$4::timestamptz,$5::timestamptz,'REQUESTED','MANUAL_ENTRY',$6)
       RETURNING id, leave_category, leave_start, leave_end, approval_status, source_type, created_at`,
      [
        principal.tenantId,
        clinicianProfileId,
        d.leaveCategory,
        d.leaveStart,
        d.leaveEnd,
        d.notes ?? null,
      ]
    );

    const row = inserted.rows[0]!;
    await tx.query(
      `INSERT INTO audit_events (
         tenant_id, actor_user_id, actor_role, organization_id,
         action, entity_type, entity_id, reason, source, event_timestamp
       ) VALUES ($1,$2,$3,$4,'CLINICIAN_LEAVE_REQUESTED','clinician_leave_records',$5,'leave requested','API',CURRENT_TIMESTAMP)`,
      [
        principal.tenantId,
        principal.userId,
        principal.role,
        principal.organizationId ?? null,
        String(row['id']),
      ]
    );

    return row;
  });
}

/**
 * Hospital-scoped roster view — NEVER exposes private leave category or notes.
 * Returns only a boolean `hasApprovedLeaveOverlap` flag alongside schedules & on-call slots.
 */
export async function getHospitalClinicianRosters(
  db: DatabaseClient,
  tenantId: string,
  hospitalId: string,
  options: { limit?: number; offset?: number } = {}
) {
  const limit = Math.min(Math.max(options.limit ?? 50, 1), 100);
  const offset = Math.max(options.offset ?? 0, 0);

  const res = await db.query(
    `SELECT cp.id AS clinician_profile_id,
            cp.display_name,
            cp.specialty_area,
            cha.department_id,
            hd.display_name AS department_name,
            cha.affiliation_type,
            cha.status AS affiliation_status,
            EXISTS (
              SELECT 1 FROM clinician_leave_records clr
              WHERE clr.tenant_id = $1
                AND clr.clinician_profile_id = cp.id
                AND clr.approval_status = 'APPROVED'
                AND clr.leave_start <= CURRENT_TIMESTAMP
                AND clr.leave_end >= CURRENT_TIMESTAMP
            ) AS has_approved_leave_now,
            (
              SELECT COUNT(*)::int FROM clinician_on_call_rosters cor
              WHERE cor.tenant_id = $1
                AND cor.clinician_profile_id = cp.id
                AND cor.hospital_id = $2
                AND cor.assignment_status IN ('SCHEDULED', 'ACTIVE')
                AND cor.on_call_end >= CURRENT_TIMESTAMP
            ) AS upcoming_on_call_count
     FROM clinician_hospital_affiliations cha
     JOIN clinician_profiles cp ON cp.id = cha.clinician_profile_id
     LEFT JOIN hospital_departments hd ON hd.id = cha.department_id AND hd.hospital_id = cha.hospital_id
     WHERE cha.tenant_id = $1
       AND cha.hospital_id = $2
       AND cha.status = 'ACTIVE'
     ORDER BY cp.display_name ASC
     LIMIT $3 OFFSET $4`,
    [tenantId, hospitalId, limit, offset]
  );

  return {
    hospitalId,
    isLivePresenceVerified: false,
    presenceNote: 'Roster reflects scheduled affiliations only; private leave details are withheld.',
    pagination: { limit, offset, returned: res.rows.length },
    clinicians: res.rows,
  };
}

export async function createHospitalOnCallRoster(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  hospitalId: string,
  rawBody: unknown
) {
  const parsed = CreateOnCallRosterSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new AppError({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'Invalid on-call roster payload.',
      details: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    });
  }
  const d = parsed.data;

  return db.withTransaction(async (tx) => {
    const affRes = await tx.query<{ id: string }>(
      `SELECT id FROM clinician_hospital_affiliations
       WHERE tenant_id = $1 AND clinician_profile_id = $2 AND hospital_id = $3 AND status = 'ACTIVE'
       LIMIT 1`,
      [principal.tenantId, d.clinicianProfileId, hospitalId]
    );
    if (!affRes.rows[0]) {
      throw new AppError({
        statusCode: 403,
        code: 'CLINICIAN_NOT_AFFILIATED',
        message: 'Clinician does not have an active affiliation with your hospital.',
      });
    }

    if (d.departmentId) {
      const deptRes = await tx.query<{ id: string }>(
        `SELECT id FROM hospital_departments WHERE id = $1 AND hospital_id = $2 LIMIT 1`,
        [d.departmentId, hospitalId]
      );
      if (!deptRes.rows[0]) {
        throw new AppError({
          statusCode: 400,
          code: 'INVALID_DEPARTMENT',
          message: 'Department does not belong to your hospital.',
        });
      }
    }

    const leaveConflict = await tx.query<{ id: string }>(
      `SELECT id FROM clinician_leave_records
       WHERE tenant_id = $1
         AND clinician_profile_id = $2
         AND approval_status = 'APPROVED'
         AND leave_start < $4::timestamptz
         AND leave_end > $3::timestamptz
       LIMIT 1`,
      [principal.tenantId, d.clinicianProfileId, d.onCallStart, d.onCallEnd]
    );
    if (leaveConflict.rows[0]) {
      throw new AppError({
        statusCode: 409,
        code: 'LEAVE_CONFLICT',
        message: 'On-call assignment conflicts with an approved leave period.',
      });
    }

    const overlap = await tx.query<{ id: string }>(
      `SELECT id FROM clinician_on_call_rosters
       WHERE tenant_id = $1
         AND clinician_profile_id = $2
         AND hospital_id = $3
         AND assignment_status IN ('SCHEDULED', 'ACTIVE')
         AND on_call_start < $5::timestamptz
         AND on_call_end > $4::timestamptz
       LIMIT 1`,
      [principal.tenantId, d.clinicianProfileId, hospitalId, d.onCallStart, d.onCallEnd]
    );
    if (overlap.rows[0]) {
      throw new AppError({
        statusCode: 409,
        code: 'ON_CALL_OVERLAP_CONFLICT',
        message: 'Clinician already has an overlapping on-call assignment at this hospital.',
      });
    }

    const inserted = await tx.query<Record<string, unknown>>(
      `INSERT INTO clinician_on_call_rosters (
         tenant_id, clinician_profile_id, hospital_id, department_id,
         on_call_start, on_call_end, on_call_role, escalation_priority,
         assignment_status, contact_reference, created_by_user_id, source_type
       ) VALUES ($1,$2,$3,$4,$5::timestamptz,$6::timestamptz,$7,$8,'SCHEDULED',$9,$10,'MANUAL_ENTRY')
       RETURNING *`,
      [
        principal.tenantId,
        d.clinicianProfileId,
        hospitalId,
        d.departmentId ?? null,
        d.onCallStart,
        d.onCallEnd,
        d.onCallRole,
        d.escalationPriority,
        d.contactReference ?? null,
        principal.userId,
      ]
    );

    const row = inserted.rows[0]!;
    await tx.query(
      `INSERT INTO audit_events (
         tenant_id, actor_user_id, actor_role, organization_id,
         action, entity_type, entity_id, reason, source, event_timestamp
       ) VALUES ($1,$2,$3,$4,'HOSPITAL_ON_CALL_CREATED','clinician_on_call_rosters',$5,$6,'API',CURRENT_TIMESTAMP)`,
      [
        principal.tenantId,
        principal.userId,
        principal.role,
        principal.organizationId ?? null,
        String(row['id']),
        `role=${d.onCallRole}`,
      ]
    );

    await enqueueDomainEvent(tx, {
      tenantId: principal.tenantId,
      eventType: 'resource.availability.changed',
      channelScope: 'ORG',
      visibilityScope: 'CARE_TEAM',
      targetOrgId: principal.organizationId ?? null,
      payload: {
        resourceKind: 'ON_CALL_ROSTER',
        hospitalId,
      },
      isSimulated: false,
    });

    return row;
  });
}
