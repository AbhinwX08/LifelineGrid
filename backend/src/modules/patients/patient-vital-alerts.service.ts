import { z } from 'zod';
import { AppError } from '../../common/errors/app-error.js';
import type { AuthenticatedPrincipal } from '../../common/types/roles.js';
import type { DatabaseClient } from '../../config/database.js';
import { enqueueDomainEvent } from '../events/domain-outbox.service.js';
import { assertCanAccessPatientVitals } from './patient-vitals.service.js';

export const AlertStatusSchema = z.enum(['OPEN', 'ACKNOWLEDGED', 'RESOLVED', 'DISMISSED']);
export const AlertSeveritySchema = z.enum(['INFO', 'WARNING', 'CRITICAL']);

export const AlertNoteSchema = z.object({
  note: z.string().trim().max(500).optional(),
});

export const ResolveAlertSchema = z.object({
  status: z.enum(['RESOLVED', 'DISMISSED']).default('RESOLVED'),
  note: z.string().trim().max(500).optional(),
});

interface VitalAlertRow {
  id: string;
  tenant_id: string;
  patient_profile_id: string;
  observation_id: string;
  metric_type: string;
  severity: 'INFO' | 'WARNING' | 'CRITICAL';
  alert_message: string;
  alert_status: 'OPEN' | 'ACKNOWLEDGED' | 'RESOLVED' | 'DISMISSED';
  triggered_at: string | Date;
  acknowledged_by_user_id: string | null;
  acknowledged_at: string | Date | null;
  acknowledgement_note: string | null;
  resolved_by_user_id: string | null;
  resolved_at: string | Date | null;
  resolution_note: string | null;
  is_simulated: boolean;
  created_at: string | Date;
  updated_at: string | Date;
}

function toIso(val: string | Date | null): string | null {
  if (!val) return null;
  return val instanceof Date ? val.toISOString() : String(val);
}

function serializeAlert(row: VitalAlertRow) {
  return {
    id: row.id,
    patientProfileId: row.patient_profile_id,
    observationId: String(row.observation_id),
    metricType: row.metric_type,
    severity: row.severity,
    alertMessage: row.alert_message,
    alertStatus: row.alert_status,
    triggeredAt: toIso(row.triggered_at),
    acknowledgedByUserId: row.acknowledged_by_user_id,
    acknowledgedAt: toIso(row.acknowledged_at),
    acknowledgementNote: row.acknowledgement_note,
    resolvedByUserId: row.resolved_by_user_id,
    resolvedAt: toIso(row.resolved_at),
    resolutionNote: row.resolution_note,
    isSimulated: Boolean(row.is_simulated),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

export async function listPatientVitalAlerts(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  patientProfileId: string,
  options: {
    status?: 'OPEN' | 'ACKNOWLEDGED' | 'RESOLVED' | 'DISMISSED';
    severity?: 'INFO' | 'WARNING' | 'CRITICAL';
    limit?: number;
    offset?: number;
  } = {}
) {
  const access = await assertCanAccessPatientVitals(db, principal, patientProfileId);
  const limit = Math.min(Math.max(options.limit ?? 50, 1), 100);
  const offset = Math.max(options.offset ?? 0, 0);

  const clauses = ['tenant_id = $1', 'patient_profile_id = $2'];
  const params: unknown[] = [principal.tenantId, access.patientProfileId];

  if (options.status) {
    params.push(options.status);
    clauses.push(`alert_status = $${params.length}`);
  }
  if (options.severity) {
    params.push(options.severity);
    clauses.push(`severity = $${params.length}`);
  }

  params.push(limit, offset);
  const res = await db.query<VitalAlertRow>(
    `SELECT id, tenant_id, patient_profile_id, observation_id::text, metric_type, severity,
            alert_message, alert_status, triggered_at, acknowledged_by_user_id,
            acknowledged_at, acknowledgement_note, resolved_by_user_id, resolved_at,
            resolution_note, is_simulated, created_at, updated_at
     FROM patient_vital_alerts
     WHERE ${clauses.join(' AND ')}
     ORDER BY triggered_at DESC, id DESC
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );

  return {
    patientProfileId: access.patientProfileId,
    careMissionId: access.careMissionId,
    pagination: { limit, offset, returned: res.rows.length },
    alerts: res.rows.map(serializeAlert),
  };
}

export async function getPatientVitalAlertById(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  alertId: string
) {
  const res = await db.query<VitalAlertRow>(
    `SELECT id, tenant_id, patient_profile_id, observation_id::text, metric_type, severity,
            alert_message, alert_status, triggered_at, acknowledged_by_user_id,
            acknowledged_at, acknowledgement_note, resolved_by_user_id, resolved_at,
            resolution_note, is_simulated, created_at, updated_at
     FROM patient_vital_alerts
     WHERE id = $1 AND tenant_id = $2
     LIMIT 1`,
    [alertId, principal.tenantId]
  );
  const row = res.rows[0];
  if (!row) {
    throw new AppError({
      statusCode: 404,
      code: 'ALERT_NOT_FOUND',
      message: 'Vital alert not found in your authorized tenant scope.',
    });
  }
  await assertCanAccessPatientVitals(db, principal, row.patient_profile_id);
  return serializeAlert(row);
}

function assertCanTransitionAlert(principal: AuthenticatedPrincipal) {
  if (principal.role !== 'CLINICIAN' && principal.role !== 'HOSPITAL') {
    throw new AppError({
      statusCode: 403,
      code: 'FORBIDDEN_ALERT_TRANSITION',
      message: 'Only authorized clinicians or hospital care-team members may acknowledge or resolve vital alerts.',
    });
  }
}

export async function acknowledgeVitalAlert(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  alertId: string,
  note?: string
) {
  assertCanTransitionAlert(principal);

  return db.withTransaction(async (tx) => {
    const lockClause = tx.engine === 'postgres' ? ' FOR UPDATE' : '';
    const existingRes = await tx.query<VitalAlertRow>(
      `SELECT id, tenant_id, patient_profile_id, observation_id::text, metric_type, severity,
              alert_message, alert_status, triggered_at, acknowledged_by_user_id,
              acknowledged_at, acknowledgement_note, resolved_by_user_id, resolved_at,
              resolution_note, is_simulated, created_at, updated_at
       FROM patient_vital_alerts
       WHERE id = $1 AND tenant_id = $2${lockClause}`,
      [alertId, principal.tenantId]
    );
    const existing = existingRes.rows[0];
    if (!existing) {
      throw new AppError({
        statusCode: 404,
        code: 'ALERT_NOT_FOUND',
        message: 'Vital alert not found in your authorized tenant scope.',
      });
    }

    const access = await assertCanAccessPatientVitals(tx, principal, existing.patient_profile_id);

    // Idempotent if already ACKNOWLEDGED — preserves original attribution per migration 0024 trigger
    if (existing.alert_status === 'ACKNOWLEDGED') {
      return { deduplicated: true, alert: serializeAlert(existing) };
    }
    if (existing.alert_status === 'RESOLVED' || existing.alert_status === 'DISMISSED') {
      throw new AppError({
        statusCode: 409,
        code: 'INVALID_ALERT_TRANSITION',
        message: `Cannot acknowledge an alert in terminal status ${existing.alert_status}.`,
      });
    }

    const upd = await tx.query<VitalAlertRow>(
      `UPDATE patient_vital_alerts
       SET alert_status = 'ACKNOWLEDGED',
           acknowledged_by_user_id = $3,
           acknowledged_at = CURRENT_TIMESTAMP,
           acknowledgement_note = $4,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $1 AND tenant_id = $2 AND alert_status = 'OPEN'
       RETURNING id, tenant_id, patient_profile_id, observation_id::text, metric_type, severity,
                 alert_message, alert_status, triggered_at, acknowledged_by_user_id,
                 acknowledged_at, acknowledgement_note, resolved_by_user_id, resolved_at,
                 resolution_note, is_simulated, created_at, updated_at`,
      [alertId, principal.tenantId, principal.userId, note ?? null]
    );

    const updated = upd.rows[0];
    if (!updated) {
      throw new AppError({
        statusCode: 409,
        code: 'INVALID_ALERT_TRANSITION',
        message: 'Alert state changed concurrently; please refresh and retry.',
      });
    }

    await tx.query(
      `INSERT INTO audit_events (
         tenant_id, actor_user_id, actor_role, organization_id,
         action, entity_type, entity_id, reason, source, event_timestamp
       ) VALUES ($1,$2,$3,$4,'VITAL_ALERT_ACKNOWLEDGED','patient_vital_alerts',$5,$6,'API',CURRENT_TIMESTAMP)`,
      [
        principal.tenantId,
        principal.userId,
        principal.role,
        principal.organizationId ?? null,
        updated.id,
        `metric=${updated.metric_type}; severity=${updated.severity}`,
      ]
    );

    await enqueueDomainEvent(tx, {
      tenantId: principal.tenantId,
      eventType: 'alert.updated',
      channelScope: access.careMissionId ? 'MISSION' : 'TENANT',
      visibilityScope: 'CARE_TEAM',
      careMissionId: access.careMissionId,
      payload: {
        alertId: updated.id,
        metricType: updated.metric_type,
        severity: updated.severity,
        alertStatus: updated.alert_status,
      },
      isSimulated: updated.is_simulated,
    });

    return { deduplicated: false, alert: serializeAlert(updated) };
  });
}

export async function resolveVitalAlert(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  alertId: string,
  targetStatus: 'RESOLVED' | 'DISMISSED',
  note?: string
) {
  assertCanTransitionAlert(principal);

  return db.withTransaction(async (tx) => {
    const lockClause = tx.engine === 'postgres' ? ' FOR UPDATE' : '';
    const existingRes = await tx.query<VitalAlertRow>(
      `SELECT id, tenant_id, patient_profile_id, observation_id::text, metric_type, severity,
              alert_message, alert_status, triggered_at, acknowledged_by_user_id,
              acknowledged_at, acknowledgement_note, resolved_by_user_id, resolved_at,
              resolution_note, is_simulated, created_at, updated_at
       FROM patient_vital_alerts
       WHERE id = $1 AND tenant_id = $2${lockClause}`,
      [alertId, principal.tenantId]
    );
    const existing = existingRes.rows[0];
    if (!existing) {
      throw new AppError({
        statusCode: 404,
        code: 'ALERT_NOT_FOUND',
        message: 'Vital alert not found in your authorized tenant scope.',
      });
    }

    const access = await assertCanAccessPatientVitals(tx, principal, existing.patient_profile_id);

    if (existing.alert_status === targetStatus) {
      return { deduplicated: true, alert: serializeAlert(existing) };
    }
    if (existing.alert_status === 'RESOLVED' || existing.alert_status === 'DISMISSED') {
      throw new AppError({
        statusCode: 409,
        code: 'INVALID_ALERT_TRANSITION',
        message: `Cannot transition terminal alert status ${existing.alert_status} to ${targetStatus}.`,
      });
    }

    const upd = await tx.query<VitalAlertRow>(
      `UPDATE patient_vital_alerts
       SET alert_status = $3,
           resolved_by_user_id = $4,
           resolved_at = CURRENT_TIMESTAMP,
           resolution_note = $5,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $1 AND tenant_id = $2 AND alert_status IN ('OPEN', 'ACKNOWLEDGED')
       RETURNING id, tenant_id, patient_profile_id, observation_id::text, metric_type, severity,
                 alert_message, alert_status, triggered_at, acknowledged_by_user_id,
                 acknowledged_at, acknowledgement_note, resolved_by_user_id, resolved_at,
                 resolution_note, is_simulated, created_at, updated_at`,
      [alertId, principal.tenantId, targetStatus, principal.userId, note ?? null]
    );

    const updated = upd.rows[0];
    if (!updated) {
      throw new AppError({
        statusCode: 409,
        code: 'INVALID_ALERT_TRANSITION',
        message: 'Alert state changed concurrently; please refresh and retry.',
      });
    }

    await tx.query(
      `INSERT INTO audit_events (
         tenant_id, actor_user_id, actor_role, organization_id,
         action, entity_type, entity_id, reason, source, event_timestamp
       ) VALUES ($1,$2,$3,$4,$5,'patient_vital_alerts',$6,$7,'API',CURRENT_TIMESTAMP)`,
      [
        principal.tenantId,
        principal.userId,
        principal.role,
        principal.organizationId ?? null,
        targetStatus === 'RESOLVED' ? 'VITAL_ALERT_RESOLVED' : 'VITAL_ALERT_DISMISSED',
        updated.id,
        `metric=${updated.metric_type}; severity=${updated.severity}`,
      ]
    );

    await enqueueDomainEvent(tx, {
      tenantId: principal.tenantId,
      eventType: 'alert.updated',
      channelScope: access.careMissionId ? 'MISSION' : 'TENANT',
      visibilityScope: 'CARE_TEAM',
      careMissionId: access.careMissionId,
      payload: {
        alertId: updated.id,
        metricType: updated.metric_type,
        severity: updated.severity,
        alertStatus: updated.alert_status,
      },
      isSimulated: updated.is_simulated,
    });

    return { deduplicated: false, alert: serializeAlert(updated) };
  });
}
