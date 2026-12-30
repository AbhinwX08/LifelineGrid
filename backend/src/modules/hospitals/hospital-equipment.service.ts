import { z } from 'zod';
import { AppError } from '../../common/errors/app-error.js';
import type { AuthenticatedPrincipal } from '../../common/types/roles.js';
import type { DatabaseClient } from '../../config/database.js';
import { enqueueDomainEvent } from '../events/domain-outbox.service.js';

export const EquipmentStatusSchema = z.enum([
  'AVAILABLE',
  'IN_USE',
  'UNDER_MAINTENANCE',
  'OUT_OF_SERVICE',
  'RESERVED',
  'UNKNOWN',
]);

export const EquipmentConditionSchema = z.enum([
  'EXCELLENT',
  'GOOD',
  'FAIR',
  'DEGRADED',
  'FAULTY',
  'UNKNOWN',
]);

export const EquipmentMaintenanceStatusSchema = z.enum([
  'CURRENT',
  'DUE_SOON',
  'OVERDUE',
  'IN_PROGRESS',
  'UNKNOWN',
]);

export const CreateHospitalEquipmentSchema = z.object({
  departmentId: z.string().uuid().nullable().optional(),
  equipmentCategory: z.string().trim().min(1).max(120),
  equipmentName: z.string().trim().min(1).max(180),
  assetTag: z.string().trim().min(1).max(80).nullable().optional(),
  quantity: z.number().int().positive().max(10_000).default(1),
  operationalStatus: EquipmentStatusSchema.default('UNKNOWN'),
  equipmentCondition: EquipmentConditionSchema.nullable().optional(),
  locationInHospital: z.string().trim().max(160).nullable().optional(),
  lastInspectedAt: z.string().datetime({ offset: true }).nullable().optional(),
  nextInspectionDueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  maintenanceStatus: EquipmentMaintenanceStatusSchema.default('UNKNOWN'),
});

export const UpdateHospitalEquipmentSchema = z
  .object({
    departmentId: z.string().uuid().nullable().optional(),
    quantity: z.number().int().positive().max(10_000).optional(),
    operationalStatus: EquipmentStatusSchema.optional(),
    equipmentCondition: EquipmentConditionSchema.nullable().optional(),
    locationInHospital: z.string().trim().max(160).nullable().optional(),
    lastInspectedAt: z.string().datetime({ offset: true }).nullable().optional(),
    nextInspectionDueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
    maintenanceStatus: EquipmentMaintenanceStatusSchema.optional(),
  })
  .refine((d) => Object.keys(d).length > 0, { message: 'Provide at least one field to update.' });

export async function listHospitalEquipment(
  db: DatabaseClient,
  tenantId: string,
  hospitalId: string,
  options: {
    departmentId?: string;
    operationalStatus?: string;
    maintenanceStatus?: string;
    category?: string;
    limit?: number;
    offset?: number;
  } = {}
) {
  const limit = Math.min(Math.max(options.limit ?? 50, 1), 100);
  const offset = Math.max(options.offset ?? 0, 0);

  const clauses = ['hei.tenant_id = $1', 'hei.hospital_id = $2'];
  const params: unknown[] = [tenantId, hospitalId];

  if (options.departmentId) {
    params.push(options.departmentId);
    clauses.push(`hei.department_id = $${params.length}`);
  }
  if (options.operationalStatus) {
    params.push(options.operationalStatus);
    clauses.push(`hei.operational_status = $${params.length}`);
  }
  if (options.maintenanceStatus) {
    params.push(options.maintenanceStatus);
    clauses.push(`hei.maintenance_status = $${params.length}`);
  }
  if (options.category) {
    params.push(options.category);
    clauses.push(`hei.equipment_category = $${params.length}`);
  }

  params.push(limit, offset);
  const res = await db.query(
    `SELECT hei.id, hei.hospital_id, hei.department_id,
            hd.display_name AS department_name,
            hei.equipment_category, hei.equipment_name, hei.asset_tag,
            hei.quantity, hei.operational_status, hei.equipment_condition,
            hei.location_in_hospital, hei.last_inspected_at, hei.next_inspection_due_date,
            hei.maintenance_status, hei.source_type, hei.is_demo, hei.is_synthetic,
            hei.created_at, hei.updated_at
     FROM hospital_equipment_inventory hei
     LEFT JOIN hospital_departments hd
       ON hd.id = hei.department_id AND hd.hospital_id = hei.hospital_id
     WHERE ${clauses.join(' AND ')}
     ORDER BY hei.equipment_category ASC, hei.equipment_name ASC
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );

  return {
    hospitalId,
    isRealTimeAvailabilityVerified: false,
    availabilityNote:
      'Equipment inventory reflects reported asset records, not live sensor-verified bedside availability.',
    pagination: { limit, offset, returned: res.rows.length },
    equipment: res.rows,
  };
}

export async function getHospitalEquipmentById(
  db: DatabaseClient,
  tenantId: string,
  hospitalId: string,
  equipmentId: string
) {
  const res = await db.query(
    `SELECT hei.id, hei.hospital_id, hei.department_id,
            hd.display_name AS department_name,
            hei.equipment_category, hei.equipment_name, hei.asset_tag,
            hei.quantity, hei.operational_status, hei.equipment_condition,
            hei.location_in_hospital, hei.last_inspected_at, hei.next_inspection_due_date,
            hei.maintenance_status, hei.source_type, hei.is_demo, hei.is_synthetic,
            hei.created_at, hei.updated_at
     FROM hospital_equipment_inventory hei
     LEFT JOIN hospital_departments hd
       ON hd.id = hei.department_id AND hd.hospital_id = hei.hospital_id
     WHERE hei.id = $1 AND hei.tenant_id = $2 AND hei.hospital_id = $3
     LIMIT 1`,
    [equipmentId, tenantId, hospitalId]
  );
  if (!res.rows[0]) {
    throw new AppError({
      statusCode: 404,
      code: 'EQUIPMENT_NOT_FOUND',
      message: 'Equipment record not found for your hospital.',
    });
  }
  return res.rows[0];
}

export async function createHospitalEquipment(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  hospitalId: string,
  rawBody: unknown
) {
  const parsed = CreateHospitalEquipmentSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new AppError({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'Invalid hospital equipment payload.',
      details: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    });
  }
  const d = parsed.data;

  try {
    return await db.withTransaction(async (tx) => {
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

      const res = await tx.query<Record<string, unknown>>(
        `INSERT INTO hospital_equipment_inventory (
           tenant_id, hospital_id, department_id, equipment_category, equipment_name,
           asset_tag, quantity, operational_status, equipment_condition,
           location_in_hospital, last_inspected_at, next_inspection_due_date,
           maintenance_status, source_type
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::timestamptz,$12::date,$13,'MANUAL_ENTRY')
         RETURNING *`,
        [
          principal.tenantId,
          hospitalId,
          d.departmentId ?? null,
          d.equipmentCategory,
          d.equipmentName,
          d.assetTag ?? null,
          d.quantity,
          d.operationalStatus,
          d.equipmentCondition ?? null,
          d.locationInHospital ?? null,
          d.lastInspectedAt ?? null,
          d.nextInspectionDueDate ?? null,
          d.maintenanceStatus,
        ]
      );
      const row = res.rows[0]!;

      await tx.query(
        `INSERT INTO audit_events (
           tenant_id, actor_user_id, actor_role, organization_id,
           action, entity_type, entity_id, reason, source, event_timestamp
         ) VALUES ($1,$2,$3,$4,'HOSPITAL_EQUIPMENT_CREATED','hospital_equipment_inventory',$5,$6,'API',CURRENT_TIMESTAMP)`,
        [
          principal.tenantId,
          principal.userId,
          principal.role,
          principal.organizationId ?? null,
          String(row['id']),
          `status=${d.operationalStatus}; category=${d.equipmentCategory}`,
        ]
      );

      await enqueueDomainEvent(tx, {
        tenantId: principal.tenantId,
        eventType: 'resource.availability.changed',
        channelScope: 'ORG',
        visibilityScope: 'CARE_TEAM',
        targetOrgId: principal.organizationId ?? null,
        payload: {
          resourceKind: 'HOSPITAL_EQUIPMENT',
          hospitalId,
          operationalStatus: d.operationalStatus,
        },
        isSimulated: false,
      });

      return row;
    });
  } catch (err) {
    if ((err as { code?: string })?.code === '23505') {
      throw new AppError({
        statusCode: 409,
        code: 'DUPLICATE_ASSET_TAG',
        message: 'An equipment item with that assetTag already exists at this hospital.',
      });
    }
    throw err;
  }
}

export async function updateHospitalEquipment(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  hospitalId: string,
  equipmentId: string,
  rawBody: unknown
) {
  const parsed = UpdateHospitalEquipmentSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new AppError({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'Invalid hospital equipment update payload.',
      details: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    });
  }
  const d = parsed.data;

  const colMap: Record<string, string> = {
    departmentId: 'department_id',
    quantity: 'quantity',
    operationalStatus: 'operational_status',
    equipmentCondition: 'equipment_condition',
    locationInHospital: 'location_in_hospital',
    lastInspectedAt: 'last_inspected_at',
    nextInspectionDueDate: 'next_inspection_due_date',
    maintenanceStatus: 'maintenance_status',
  };

  return db.withTransaction(async (tx) => {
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

    const sets: string[] = [];
    const params: unknown[] = [];
    for (const [k, v] of Object.entries(d)) {
      if (v === undefined) continue;
      const col = colMap[k];
      if (!col) continue;
      params.push(v);
      sets.push(`${col} = $${params.length}`);
    }

    params.push(equipmentId, principal.tenantId, hospitalId);
    const res = await tx.query<Record<string, unknown>>(
      `UPDATE hospital_equipment_inventory
       SET ${sets.join(', ')}, updated_at = CURRENT_TIMESTAMP
       WHERE id = $${params.length - 2}
         AND tenant_id = $${params.length - 1}
         AND hospital_id = $${params.length}
       RETURNING *`,
      params
    );

    const updated = res.rows[0];
    if (!updated) {
      throw new AppError({
        statusCode: 404,
        code: 'EQUIPMENT_NOT_FOUND',
        message: 'Equipment record not found for your hospital.',
      });
    }

    await tx.query(
      `INSERT INTO audit_events (
         tenant_id, actor_user_id, actor_role, organization_id,
         action, entity_type, entity_id, reason, source, event_timestamp
       ) VALUES ($1,$2,$3,$4,'HOSPITAL_EQUIPMENT_UPDATED','hospital_equipment_inventory',$5,$6,'API',CURRENT_TIMESTAMP)`,
      [
        principal.tenantId,
        principal.userId,
        principal.role,
        principal.organizationId ?? null,
        equipmentId,
        `status=${String(updated['operational_status'])}; maint=${String(updated['maintenance_status'])}`,
      ]
    );

    await enqueueDomainEvent(tx, {
      tenantId: principal.tenantId,
      eventType: 'resource.availability.changed',
      channelScope: 'ORG',
      visibilityScope: 'CARE_TEAM',
      targetOrgId: principal.organizationId ?? null,
      payload: {
        resourceKind: 'HOSPITAL_EQUIPMENT',
        hospitalId,
        operationalStatus: updated['operational_status'],
      },
      isSimulated: Boolean(updated['is_synthetic'] || updated['is_demo']),
    });

    return updated;
  });
}
