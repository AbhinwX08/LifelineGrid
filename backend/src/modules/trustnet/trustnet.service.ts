import { EventEmitter } from 'node:events';
import type { DatabaseClient } from '../../config/database.js';
import {
  publishTrustnetEventToBus,
  registerEventPubSubHandlers,
  type ValidatedTrustnetShiftEvent,
} from '../../config/redis-pubsub.js';
import { enqueueDomainEvent } from '../events/domain-outbox.service.js';
import { AppError, Errors } from '../../common/errors/app-error.js';
import type { AuthenticatedPrincipal } from '../../common/types/roles.js';
import {
  isSuspendedState,
  toOperationalReadinessState,
  toTrustnetTruthState,
  type TrustnetTruthState,
} from './trustnet.states.js';

export const DEFAULT_SHIFT_VALIDITY_MINUTES = Number(
  process.env['TRUSTNET_SHIFT_VALIDITY_MINUTES'] || 120
);

export const trustnetEventBus = new EventEmitter();
trustnetEventBus.setMaxListeners(100);

export function publishTrustnetShiftEvent(event: ValidatedTrustnetShiftEvent): void {
  // Legacy TRUSTNET EventEmitter + Redis channel only.
  // Replayable workspace SSE events with monotonic sequenceIds are enqueued
  // transactionally into `domain_outbox_events` via `enqueueDomainEvent(tx, ...)`.
  trustnetEventBus.emit('shift_updated', event);
  publishTrustnetEventToBus(event);
}

/**
 * Delivers a validated TRUSTNET event from Redis Pub/Sub locally without republishing.
 */
export function deliverRemoteTrustnetShiftEvent(event: ValidatedTrustnetShiftEvent): void {
  trustnetEventBus.emit('shift_updated', event);
}

registerEventPubSubHandlers({
  onTrustnetEvent: deliverRemoteTrustnetShiftEvent,
});

async function writeAudit(
  tx: DatabaseClient,
  input: {
    tenantId: string;
    actorUserId: string;
    actorRole: string;
    organizationId?: string;
    action: string;
    entityType: string;
    entityId: string;
    previousState?: unknown;
    newState?: unknown;
    reason?: string;
  }
) {
  await tx.query(
    `INSERT INTO audit_events (
       tenant_id, actor_user_id, actor_role, organization_id,
       action, entity_type, entity_id, previous_state_ref, new_state_ref,
       reason, source, event_timestamp
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9::jsonb,$10,'TRUSTNET_API',CURRENT_TIMESTAMP)`,
    [
      input.tenantId,
      input.actorUserId,
      input.actorRole,
      input.organizationId ?? null,
      input.action,
      input.entityType,
      input.entityId,
      input.previousState ? JSON.stringify(input.previousState) : null,
      input.newState ? JSON.stringify(input.newState) : null,
      input.reason ?? null,
    ]
  );
}

export async function listTrustnetResources(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  filters?: { resourceType?: string; status?: string }
) {
  const orgFilter =
    principal.role === 'AMBULANCE_CREW' || principal.role === 'HOSPITAL'
      ? principal.organizationId ?? null
      : null;

  const res = await db.query(
    `SELECT tp.id AS passport_id, tp.resource_id, tp.resource_code, tp.resource_type,
            tp.organization_id, o.name AS organization_name,
            tp.verification_status, tp.verification_category, tp.evidence_type,
            tp.evidence_reference, tp.verification_timestamp, tp.expiry_timestamp,
            tp.next_check_timestamp, tp.source_channel, tp.verification_method,
            tp.suspension_reason, tp.status_reason, tp.updated_at
     FROM trustnet_passports tp
     JOIN organizations o ON o.id = tp.organization_id
     WHERE tp.tenant_id = $1
       AND ($2::uuid IS NULL OR tp.organization_id = $2::uuid)
       AND ($3::text IS NULL OR tp.resource_type = $3)
       AND ($4::text IS NULL OR tp.verification_status = $4)
     ORDER BY tp.resource_type ASC, tp.resource_code ASC`,
    [principal.tenantId, orgFilter, filters?.resourceType ?? null, filters?.status ?? null]
  );
  return res.rows;
}

export async function getResourcePassport(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  resourceId: string
) {
  const res = await db.query<{
    id: string;
    tenant_id: string;
    organization_id: string;
    resource_id: string;
    resource_code: string;
    resource_type: string;
    verification_status: string;
    verification_category: string;
    evidence_reference: string | null;
    evidence_type: string | null;
    submitted_by_user_id: string | null;
    verified_by_user_id: string | null;
    verification_timestamp: string | null;
    expiry_timestamp: string | null;
    next_check_timestamp: string | null;
    last_reported_timestamp: string | null;
    source_channel: string;
    verification_method: string | null;
    suspension_reason: string | null;
    status_reason: string;
    organization_name: string;
  }>(
    `SELECT tp.*, o.name AS organization_name
     FROM trustnet_passports tp
     JOIN organizations o ON o.id = tp.organization_id
     WHERE tp.tenant_id = $1 AND tp.resource_id = $2
     LIMIT 1`,
    [principal.tenantId, resourceId]
  );

  const passport = res.rows[0];
  if (!passport) throw Errors.notFound('TRUSTNET Evidence Passport not found.');

  if (
    (principal.role === 'AMBULANCE_CREW' || principal.role === 'HOSPITAL') &&
    principal.organizationId &&
    passport.organization_id !== principal.organizationId
  ) {
    throw Errors.forbidden('Cannot inspect TRUSTNET passport belonging to another organization.');
  }

  const evidenceRes = await db.query(
    `SELECT re.id, et.code AS evidence_type_code, vs.source_name,
            re.assertion_summary, re.verification_state, re.review_decision,
            re.rejection_reason, re.verified_at, re.expires_at,
            re.audit_reference, re.corrects_evidence_id, re.created_at
     FROM resource_evidence re
     JOIN evidence_types et ON et.id = re.evidence_type_id
     JOIN verification_sources vs ON vs.id = re.verification_source_id
     WHERE re.tenant_id = $1 AND re.resource_id = $2
     ORDER BY re.created_at DESC`,
    [principal.tenantId, resourceId]
  );

  return {
    passport: {
      ...passport,
      operational_readiness_equivalent: toOperationalReadinessState(
        toTrustnetTruthState(passport.verification_status)
      ),
    },
    evidence: evidenceRes.rows,
  };
}

export async function submitTrustnetEvidence(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  input: {
    resourceId: string;
    resourceKind: 'AMBULANCE' | 'CREW' | 'HOSPITAL' | 'FACILITY_DEPARTMENT';
    organizationId: string;
    evidenceTypeCode: string;
    assertionSummary: string;
    correctsEvidenceId?: string;
  }
) {
  if (!['DISPATCHER', 'AMBULANCE_CREW', 'HOSPITAL', 'CLINICIAN', 'ADMIN'].includes(principal.role)) {
    throw Errors.forbidden('Your role is not authorized to submit TRUSTNET evidence.');
  }

  if (
    (principal.role === 'AMBULANCE_CREW' || principal.role === 'HOSPITAL') &&
    principal.organizationId &&
    input.organizationId !== principal.organizationId
  ) {
    throw Errors.forbidden('Cannot submit evidence for another organization.');
  }

  return db.withTransaction(async (tx) => {
    const orgRes = await tx.query<{ id: string }>(
      `SELECT id FROM organizations WHERE id = $1 AND tenant_id = $2`,
      [input.organizationId, principal.tenantId]
    );
    if (!orgRes.rows[0]) {
      throw Errors.notFound('Organization not found in your tenant.');
    }

    if (input.resourceKind === 'AMBULANCE') {
      const ambRes = await tx.query<{ organization_id: string }>(
        `SELECT ao.organization_id
         FROM ambulances a
         JOIN ambulance_operators ao ON ao.id = a.operator_id
         WHERE a.id = $1 AND a.tenant_id = $2`,
        [input.resourceId, principal.tenantId]
      );
      if (!ambRes.rows[0]) {
        throw Errors.notFound('Ambulance resource not found in your tenant.');
      }
      if (ambRes.rows[0].organization_id !== input.organizationId) {
        throw Errors.forbidden('Ambulance resource does not belong to the specified organization.');
      }
    } else if (input.resourceKind === 'HOSPITAL') {
      const hospRes = await tx.query<{ organization_id: string }>(
        `SELECT organization_id FROM hospitals WHERE id = $1 AND tenant_id = $2`,
        [input.resourceId, principal.tenantId]
      );
      if (!hospRes.rows[0]) {
        throw Errors.notFound('Hospital resource not found in your tenant.');
      }
      if (hospRes.rows[0].organization_id !== input.organizationId) {
        throw Errors.forbidden('Hospital resource does not belong to the specified organization.');
      }
    }

    if (input.correctsEvidenceId) {
      const prevRes = await tx.query<{ id: string }>(
        `SELECT id FROM resource_evidence WHERE id = $1 AND tenant_id = $2 AND resource_id = $3`,
        [input.correctsEvidenceId, principal.tenantId, input.resourceId]
      );
      if (!prevRes.rows[0]) {
        throw Errors.badRequest(
          'correctsEvidenceId does not reference an evidence record for this resource in your tenant.'
        );
      }
    }

    const etRes = await tx.query<{ id: string }>(
      `SELECT id FROM evidence_types WHERE code = $1`,
      [input.evidenceTypeCode]
    );
    if (!etRes.rows[0]) throw Errors.badRequest(`Unknown evidence type: ${input.evidenceTypeCode}`);

    const polRes = await tx.query<{ id: string }>(
      `SELECT id FROM verification_policies WHERE tenant_id = $1 AND evidence_type_id = $2 LIMIT 1`,
      [principal.tenantId, etRes.rows[0].id]
    );
    if (!polRes.rows[0]) throw Errors.badRequest('No active verification policy found for evidence type.');

    const srcRes = await tx.query<{ id: string }>(
      `SELECT id FROM verification_sources LIMIT 1`
    );
    if (!srcRes.rows[0]) throw Errors.internal('No verification source configured.');

    // A submitted claim NEVER automatically becomes VERIFIED_CURRENT — always starts as REPORTED!
    const created = await tx.query<{ id: string; verification_state: string; review_decision: string }>(
      `INSERT INTO resource_evidence (
         tenant_id, organization_id, resource_kind, resource_id, evidence_type_id,
         verification_source_id, policy_id, assertion_summary, verification_state,
         submitted_by_user_id, review_decision, corrects_evidence_id, audit_reference
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'REPORTED',$9,'PENDING',$10,$11)
       RETURNING id, verification_state, review_decision`,
      [
        principal.tenantId,
        input.organizationId,
        input.resourceKind,
        input.resourceId,
        etRes.rows[0].id,
        srcRes.rows[0].id,
        polRes.rows[0].id,
        input.assertionSummary,
        principal.userId,
        input.correctsEvidenceId ?? null,
        `EVID-CLAIM-${Date.now()}`,
      ]
    );

    await writeAudit(tx, {
      tenantId: principal.tenantId,
      actorUserId: principal.userId,
      actorRole: principal.role,
      organizationId: input.organizationId,
      action: 'TRUSTNET_EVIDENCE_SUBMITTED',
      entityType: 'resource_evidence',
      entityId: created.rows[0]!.id,
      reason: input.assertionSummary,
    });

    return created.rows[0]!;
  });
}

export async function decideTrustnetEvidence(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  evidenceId: string,
  decision: 'APPROVED' | 'REJECTED',
  reason: string
) {
  if (!['ADMIN', 'DISPATCHER'].includes(principal.role)) {
    throw Errors.forbidden('Only authorized supervisors or administrators may verify or reject evidence.');
  }

  return db.withTransaction(async (tx) => {
    const evRes = await tx.query<{
      id: string;
      tenant_id: string;
      organization_id: string;
      resource_id: string;
      resource_kind: string;
      verification_state: string;
      verification_source_id: string;
      policy_id: string;
      max_verified_age_minutes: number;
    }>(
      `SELECT re.id, re.tenant_id, re.organization_id, re.resource_id, re.resource_kind,
              re.verification_state, re.verification_source_id, re.policy_id,
              vp.max_verified_age_minutes
       FROM resource_evidence re
       JOIN verification_policies vp ON vp.id = re.policy_id
       WHERE re.id = $1 AND re.tenant_id = $2
       FOR UPDATE`,
      [evidenceId, principal.tenantId]
    );

    const ev = evRes.rows[0];
    if (!ev) throw Errors.notFound('Evidence record not found.');

    const now = new Date();
    const expiresAt = new Date(now.getTime() + ev.max_verified_age_minutes * 60_000).toISOString();
    const nextState: TrustnetTruthState = decision === 'APPROVED' ? 'VERIFIED_CURRENT' : 'UNKNOWN';
    const nextOperationalState = toOperationalReadinessState(nextState);

    await tx.query(
      `UPDATE resource_evidence
       SET verification_state = $1,
           review_decision = $2,
           verified_by_user_id = $3,
           verified_at = $4,
           expires_at = $5,
           rejection_reason = $6
       WHERE id = $7`,
      [
        nextOperationalState,
        decision,
        principal.userId,
        now.toISOString(),
        decision === 'APPROVED' ? expiresAt : null,
        decision === 'REJECTED' ? reason : null,
        evidenceId,
      ]
    );

    await tx.query(
      `INSERT INTO verification_records (evidence_id, verifier_user_id, source_id, previous_state, resulting_state, verification_notes)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [evidenceId, principal.userId, ev.verification_source_id, ev.verification_state, nextOperationalState, reason]
    );

    // Sync passport only if not currently SUSPENDED
    await tx.query(
      `UPDATE trustnet_passports
       SET verification_status = $1,
           verified_by_user_id = $2,
           verification_timestamp = $3,
           expiry_timestamp = $4,
           next_check_timestamp = $4,
           status_reason = $5,
           version_number = version_number + 1,
           updated_at = CURRENT_TIMESTAMP
       WHERE tenant_id = $6 AND resource_id = $7 AND verification_status <> 'SUSPENDED'`,
      [
        nextState,
        principal.userId,
        now.toISOString(),
        decision === 'APPROVED' ? expiresAt : null,
        reason,
        principal.tenantId,
        ev.resource_id,
      ]
    );

    await tx.query(
      `INSERT INTO resource_state_history (tenant_id, resource_kind, resource_id, previous_state, new_state, trigger_evidence_id, reason)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [principal.tenantId, ev.resource_kind, ev.resource_id, ev.verification_state, nextOperationalState, evidenceId, reason]
    );

    await writeAudit(tx, {
      tenantId: principal.tenantId,
      actorUserId: principal.userId,
      actorRole: principal.role,
      organizationId: ev.organization_id,
      action: decision === 'APPROVED' ? 'TRUSTNET_EVIDENCE_VERIFIED' : 'TRUSTNET_EVIDENCE_REJECTED',
      entityType: 'resource_evidence',
      entityId: evidenceId,
      previousState: { state: ev.verification_state },
      newState: { state: nextState, expiresAt: decision === 'APPROVED' ? expiresAt : null },
      reason,
    });

    return { evidenceId, decision, resultingState: nextState, expiresAt: decision === 'APPROVED' ? expiresAt : null };
  });
}

export async function sweepExpiredPassports(db: DatabaseClient, tenantId: string, now: Date = new Date()) {
  return db.withTransaction(async (tx) => {
    const expired = await tx.query<{
      id: string;
      resource_id: string;
      resource_type: string;
      resource_code: string;
      verification_status: string;
    }>(
      `SELECT id, resource_id, resource_type, resource_code, verification_status
       FROM trustnet_passports
       WHERE tenant_id = $1
         AND verification_status = 'VERIFIED_CURRENT'
         AND expiry_timestamp IS NOT NULL
         AND expiry_timestamp < $2`,
      [tenantId, now.toISOString()]
    );

    for (const row of expired.rows) {
      await tx.query(
        `UPDATE trustnet_passports
         SET verification_status = 'STALE',
             status_reason = 'Verification validity window expired; re-verification required.',
             version_number = version_number + 1,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $1`,
        [row.id]
      );
      await tx.query(
        `INSERT INTO resource_state_history (tenant_id, resource_kind, resource_id, previous_state, new_state, reason)
         VALUES ($1,$2,$3,$4,'STALE','Automated freshness expiry sweep.')`,
        [tenantId, row.resource_type === 'AMBULANCE' ? 'AMBULANCE' : 'HOSPITAL', row.resource_id, row.verification_status]
      );
    }

    return { expiredCount: expired.rows.length, transitioned: expired.rows.map((r) => r.resource_code) };
  });
}

export async function oneTapShiftCheckIn(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  shiftId: string,
  options?: { idempotencyKey?: string; validityMinutes?: number }
) {
  const validityMinutes = options?.validityMinutes ?? DEFAULT_SHIFT_VALIDITY_MINUTES;

  let postCommitShiftEvent: ValidatedTrustnetShiftEvent | null = null;
  const result = await db.withTransaction(async (tx) => {
    const shiftRes = await tx.query<{
      id: string;
      ambulance_id: string;
      vehicle_code: string;
      organization_id: string;
      shift_status: string;
      assigned_user_match: boolean;
      passport_status: string | null;
    }>(
      `SELECT csr.id, csr.ambulance_id, a.vehicle_code, ao.organization_id, csr.shift_status,
              EXISTS (
                SELECT 1 FROM crew_members cm
                WHERE cm.crew_id = csr.crew_id AND cm.user_id = $2 AND cm.status = 'ACTIVE'
              ) AS assigned_user_match,
              tp.verification_status AS passport_status
       FROM crew_shift_records csr
       JOIN ambulances a ON a.id = csr.ambulance_id
       JOIN ambulance_operators ao ON ao.id = a.operator_id
       LEFT JOIN trustnet_passports tp
         ON tp.resource_id = a.id AND tp.resource_type = 'AMBULANCE' AND tp.tenant_id = a.tenant_id
       WHERE csr.id = $1 AND a.tenant_id = $3
       FOR UPDATE OF csr`,
      [shiftId, principal.userId, principal.tenantId]
    );

    const shift = shiftRes.rows[0];
    if (!shift) throw Errors.notFound('Shift record not found.');
    if (!shift.assigned_user_match) {
      throw Errors.forbidden('You are not an active crew member assigned to this shift and ambulance.');
    }
    if (shift.shift_status !== 'ACTIVE') {
      throw new AppError({
        statusCode: 409,
        code: 'SHIFT_NOT_ACTIVE',
        message: `Shift is ${shift.shift_status}; a new active shift requires fresh acknowledgement.`,
      });
    }
    if (isSuspendedState(shift.passport_status)) {
      throw new AppError({
        statusCode: 409,
        code: 'RESOURCE_SUSPENDED',
        message: `${shift.vehicle_code} is SUSPENDED and cannot be self-refreshed via shift check-in.`,
      });
    }

    // Idempotent duplicate check-in handling
    if (options?.idempotencyKey) {
      const existing = await tx.query(
        `SELECT id, acknowledged_at, valid_until, disclaimer
         FROM shift_readiness_checks WHERE shift_id = $1 AND idempotency_key = $2`,
        [shiftId, options.idempotencyKey]
      );
      if (existing.rows[0]) {
        return { deduplicated: true, checkIn: existing.rows[0], vehicleCode: shift.vehicle_code };
      }
    }

    const now = new Date();
    const validUntil = new Date(now.getTime() + validityMinutes * 60_000).toISOString();

    const inserted = await tx.query(
      `INSERT INTO shift_readiness_checks (
         tenant_id, shift_id, ambulance_id, crew_member_user_id,
         response, validity_minutes, acknowledged_at, valid_until, idempotency_key
       ) VALUES ($1,$2,$3,$4,'YES_READY',$5,$6,$7,$8)
       RETURNING id, acknowledged_at, valid_until, validity_minutes, disclaimer`,
      [
        principal.tenantId,
        shiftId,
        shift.ambulance_id,
        principal.userId,
        validityMinutes,
        now.toISOString(),
        validUntil,
        options?.idempotencyKey ?? null,
      ]
    );

    await tx.query(
      `UPDATE crew_shift_records
       SET duty_status = 'ON_DUTY',
           checkin_status = CASE WHEN last_checkin_at IS NULL THEN 'ACKNOWLEDGED' ELSE 'RENEWED' END,
           last_checkin_at = $1,
           next_checkin_due = $2,
           confirmed_by_user_id = $3,
           confirmed_at = $1
       WHERE id = $4`,
      [now.toISOString(), validUntil, principal.userId, shiftId]
    );

    await tx.query(
      `UPDATE trustnet_passports
       SET verification_status = 'VERIFIED_CURRENT',
           verification_category = 'CREW_DUTY',
           evidence_type = 'CREW_DUTY',
           evidence_reference = $1,
           verified_by_user_id = $2,
           verification_timestamp = $3,
           expiry_timestamp = $4,
           next_check_timestamp = $4,
           last_reported_timestamp = $3,
           verification_method = 'ONE_TAP_SHIFT_ACKNOWLEDGEMENT',
           status_reason = 'Crew shift acknowledgement recorded (does not replace independent inspection).',
           version_number = version_number + 1,
           updated_at = CURRENT_TIMESTAMP
       WHERE tenant_id = $5 AND resource_type = 'AMBULANCE' AND resource_id = $6 AND verification_status <> 'SUSPENDED'`,
      [
        `SHIFT-CHECK:${inserted.rows[0]!['id']}`,
        principal.userId,
        now.toISOString(),
        validUntil,
        principal.tenantId,
        shift.ambulance_id,
      ]
    );

    await tx.query(
      `UPDATE ambulances SET readiness_state = 'VERIFIED_CURRENT', last_verified_at = $1, updated_at = $1 WHERE id = $2`,
      [now.toISOString(), shift.ambulance_id]
    );

    const previousOpState = shift.passport_status
      ? toOperationalReadinessState(toTrustnetTruthState(shift.passport_status))
      : null;

    await tx.query(
      `INSERT INTO resource_state_history (
         tenant_id, resource_kind, resource_id, previous_state, new_state, reason, changed_at
       ) VALUES ($1, 'AMBULANCE', $2, $3, 'VERIFIED_CURRENT', $4, $5)`,
      [
        principal.tenantId,
        shift.ambulance_id,
        previousOpState,
        `One-tap shift check-in (${shiftId}) by ${principal.userId} [SHIFT-CHECK:${inserted.rows[0]!['id']}].`,
        now.toISOString(),
      ]
    );

    await writeAudit(tx, {
      tenantId: principal.tenantId,
      actorUserId: principal.userId,
      actorRole: principal.role,
      organizationId: shift.organization_id,
      action: 'TRUSTNET_SHIFT_CHECKIN_YES',
      entityType: 'crew_shift_records',
      entityId: shiftId,
      previousState: { passportStatus: shift.passport_status },
      newState: {
        vehicleCode: shift.vehicle_code,
        readinessState: 'VERIFIED_CURRENT',
        validUntil,
        validityMinutes,
        shiftCheckId: inserted.rows[0]!['id'],
      },
      reason: 'One-tap crew readiness acknowledgement.',
    });

    await enqueueDomainEvent(tx, {
      tenantId: principal.tenantId,
      eventType: 'trustnet.shift.updated',
      channelScope: 'TENANT',
      visibilityScope: 'CARE_TEAM',
      payload: {
        ambulanceId: shift.ambulance_id,
        vehicleCode: shift.vehicle_code,
        status: 'VERIFIED_CURRENT',
        validUntil,
        shiftId,
      },
      isSimulated: false,
      occurredAt: now.toISOString(),
    });

    postCommitShiftEvent = {
      tenantId: principal.tenantId,
      ambulanceId: shift.ambulance_id,
      vehicleCode: shift.vehicle_code,
      status: 'VERIFIED_CURRENT',
      validUntil,
    };

    return {
      deduplicated: false,
      vehicleCode: shift.vehicle_code,
      readinessStatus: 'VERIFIED_CURRENT',
      checkIn: inserted.rows[0],
    };
  });

  // Publish legacy live event strictly AFTER commit so rollbacks never emit phantom events.
  if (postCommitShiftEvent) {
    publishTrustnetShiftEvent(postCommitShiftEvent);
  }
  return result;
}

export async function reportShiftIssue(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  shiftId: string,
  input: {
    issueCategory:
      | 'OXYGEN_READINESS'
      | 'STRETCHER_ISSUE'
      | 'EQUIPMENT_ISSUE'
      | 'VEHICLE_ISSUE'
      | 'CREW_AVAILABILITY'
      | 'OTHER';
    severity: 'MINOR' | 'MODERATE' | 'CRITICAL_SAFETY';
    explanation?: string;
  }
) {
  return db.withTransaction(async (tx) => {
    const shiftRes = await tx.query<{
      id: string;
      ambulance_id: string;
      vehicle_code: string;
      organization_id: string;
      assigned_user_match: boolean;
      passport_status: string | null;
    }>(
      `SELECT csr.id, csr.ambulance_id, a.vehicle_code, ao.organization_id,
              EXISTS (
                SELECT 1 FROM crew_members cm
                WHERE cm.crew_id = csr.crew_id AND cm.user_id = $2 AND cm.status = 'ACTIVE'
              ) AS assigned_user_match,
              tp.verification_status AS passport_status
       FROM crew_shift_records csr
       JOIN ambulances a ON a.id = csr.ambulance_id
       JOIN ambulance_operators ao ON ao.id = a.operator_id
       LEFT JOIN trustnet_passports tp
         ON tp.resource_id = a.id AND tp.resource_type = 'AMBULANCE' AND tp.tenant_id = a.tenant_id
       WHERE csr.id = $1 AND a.tenant_id = $3
       FOR UPDATE OF csr`,
      [shiftId, principal.userId, principal.tenantId]
    );

    const shift = shiftRes.rows[0];
    if (!shift) throw Errors.notFound('Shift record not found.');
    if (!shift.assigned_user_match) {
      throw Errors.forbidden('You are not authorized to report an issue for this shift.');
    }

    // Critical safety issues apply an immediate operational restriction; minor issues DO NOT auto-suspend!
    const triggersRestriction = input.severity === 'CRITICAL_SAFETY';
    const nextPassportStatus: TrustnetTruthState = triggersRestriction ? 'SUSPENDED' : 'REPORTED';
    const nextOperationalStatus = toOperationalReadinessState(nextPassportStatus);

    const issueRes = await tx.query(
      `INSERT INTO operational_issues (
         tenant_id, organization_id, ambulance_id, shift_id, reported_by_user_id,
         issue_category, severity, explanation, triggered_restriction
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       RETURNING id, issue_category, severity, triggered_restriction, resolution_status, reported_at`,
      [
        principal.tenantId,
        shift.organization_id,
        shift.ambulance_id,
        shiftId,
        principal.userId,
        input.issueCategory,
        input.severity,
        input.explanation ?? null,
        triggersRestriction,
      ]
    );

    await tx.query(
      `INSERT INTO shift_readiness_checks (
         tenant_id, shift_id, ambulance_id, crew_member_user_id, response, validity_minutes
       ) VALUES ($1,$2,$3,$4,'NO_ISSUE',120)`,
      [principal.tenantId, shiftId, shift.ambulance_id, principal.userId]
    );

    await tx.query(
      `UPDATE crew_shift_records SET checkin_status = 'ISSUE_REPORTED' WHERE id = $1`,
      [shiftId]
    );

    await tx.query(
      `UPDATE trustnet_passports
       SET verification_status = $1,
           suspension_reason = CASE WHEN $2 THEN $3 ELSE suspension_reason END,
           status_reason = $3,
           last_reported_timestamp = CURRENT_TIMESTAMP,
           version_number = version_number + 1,
           updated_at = CURRENT_TIMESTAMP
       WHERE tenant_id = $4 AND resource_type = 'AMBULANCE' AND resource_id = $5`,
      [
        nextPassportStatus,
        triggersRestriction,
        `Crew reported ${input.issueCategory} (${input.severity}).`,
        principal.tenantId,
        shift.ambulance_id,
      ]
    );

    if (triggersRestriction) {
      await tx.query(
        `UPDATE ambulances SET operational_status = 'SUSPENDED', readiness_state = 'SUSPENDED_OUT_OF_SERVICE', updated_at = CURRENT_TIMESTAMP WHERE id = $1`,
        [shift.ambulance_id]
      );
    }

    await tx.query(
      `INSERT INTO resource_state_history (
         tenant_id, resource_kind, resource_id, previous_state, new_state, reason
       ) VALUES ($1, 'AMBULANCE', $2, $3, $4, $5)`,
      [
        principal.tenantId,
        shift.ambulance_id,
        shift.passport_status
          ? toOperationalReadinessState(toTrustnetTruthState(shift.passport_status))
          : null,
        nextOperationalStatus,
        `Shift issue (${shiftId}) by ${principal.userId}: ${input.issueCategory} (${input.severity}).`,
      ]
    );

    await writeAudit(tx, {
      tenantId: principal.tenantId,
      actorUserId: principal.userId,
      actorRole: principal.role,
      organizationId: shift.organization_id,
      action: triggersRestriction ? 'TRUSTNET_ISSUE_CRITICAL_RESTRICTED' : 'TRUSTNET_ISSUE_REPORTED',
      entityType: 'operational_issues',
      entityId: String(issueRes.rows[0]!['id']),
      reason: input.explanation || input.issueCategory,
    });

    return {
      vehicleCode: shift.vehicle_code,
      resultingPassportStatus: nextPassportStatus,
      triggeredRestriction: triggersRestriction,
      issue: issueRes.rows[0],
    };
  });
}

export async function getShiftDetail(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  shiftId: string
) {
  if (!['AMBULANCE_CREW', 'DISPATCHER', 'ADMIN'].includes(principal.role)) {
    throw Errors.forbidden('Insufficient role permissions to view shift details.');
  }

  const res = await db.query<{
    id: string;
    ambulance_id: string;
    vehicle_code: string;
    organization_id: string;
    jurisdiction_code: string;
    duty_status: string;
    checkin_status: string;
    last_checkin_at: string | null;
    next_checkin_due: string | null;
    shift_status: string;
    shift_start: string;
    shift_end: string | null;
    is_assigned_crew: boolean;
    passport_status: string | null;
  }>(
    `SELECT csr.id, csr.ambulance_id, a.vehicle_code, ao.organization_id,
            z.jurisdiction_code, csr.duty_status, csr.checkin_status,
            csr.last_checkin_at, csr.next_checkin_due, csr.shift_status,
            csr.shift_start, csr.shift_end,
            EXISTS (
              SELECT 1 FROM crew_members cm
              WHERE cm.crew_id = csr.crew_id AND cm.user_id = $2 AND cm.status = 'ACTIVE'
            ) AS is_assigned_crew,
            tp.verification_status AS passport_status
     FROM crew_shift_records csr
     JOIN ambulances a ON a.id = csr.ambulance_id
     JOIN ambulance_operators ao ON ao.id = a.operator_id
     JOIN ambulance_service_zones z ON z.id = a.service_zone_id
     LEFT JOIN trustnet_passports tp
       ON tp.resource_id = a.id AND tp.resource_type = 'AMBULANCE' AND tp.tenant_id = a.tenant_id
     WHERE csr.id = $1 AND a.tenant_id = $3`,
    [shiftId, principal.userId, principal.tenantId]
  );

  const shift = res.rows[0];
  if (!shift) throw Errors.notFound('Shift not found.');

  if (principal.role === 'AMBULANCE_CREW') {
    const isOrgSupervisor =
      (principal.subRole === 'PROVIDER_ADMIN' || principal.subRole === 'FLEET_MANAGER') &&
      principal.organizationId === shift.organization_id;
    if (!shift.is_assigned_crew && !isOrgSupervisor) {
      throw Errors.forbidden('You are not authorized to access this ambulance shift.');
    }
  } else if (principal.role === 'DISPATCHER') {
    if (
      principal.jurisdictionCodes.length > 0 &&
      !principal.jurisdictionCodes.includes(shift.jurisdiction_code)
    ) {
      throw Errors.forbidden('Shift is outside your authorized jurisdiction.');
    }
  }

  return {
    id: shift.id,
    ambulance_id: shift.ambulance_id,
    vehicle_code: shift.vehicle_code,
    organization_id: shift.organization_id,
    jurisdiction_code: shift.jurisdiction_code,
    duty_status: shift.duty_status,
    checkin_status: shift.checkin_status,
    last_checkin_at: shift.last_checkin_at,
    next_checkin_due: shift.next_checkin_due,
    shift_status: shift.shift_status,
    shift_start: shift.shift_start,
    shift_end: shift.shift_end,
    passport_status: shift.passport_status,
    operational_readiness_equivalent: shift.passport_status
      ? toOperationalReadinessState(toTrustnetTruthState(shift.passport_status))
      : null,
  };
}

export async function suspendOrReinstateResource(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  resourceId: string,
  action: 'SUSPEND' | 'REINSTATE',
  reason: string
) {
  if (principal.role !== 'ADMIN') {
    throw Errors.forbidden('Only authorized administrators may suspend or reinstate resources.');
  }

  return db.withTransaction(async (tx) => {
    const tpRes = await tx.query<{
      id: string;
      organization_id: string;
      resource_type: string;
      resource_code: string;
      verification_status: string;
    }>(
      `SELECT id, organization_id, resource_type, resource_code, verification_status
       FROM trustnet_passports
       WHERE tenant_id = $1 AND resource_id = $2
       FOR UPDATE`,
      [principal.tenantId, resourceId]
    );
    const tp = tpRes.rows[0];
    if (!tp) throw Errors.notFound('TRUSTNET resource passport not found.');

    const nextStatus: TrustnetTruthState = action === 'SUSPEND' ? 'SUSPENDED' : 'UNKNOWN';
    const nextOpStatus = toOperationalReadinessState(nextStatus);

    await tx.query(
      `UPDATE trustnet_passports
       SET verification_status = $1,
           suspension_reason = $2,
           status_reason = $3,
           version_number = version_number + 1,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $4`,
      [
        nextStatus,
        action === 'SUSPEND' ? reason : null,
        action === 'SUSPEND'
          ? `Suspended: ${reason}`
          : `Reinstated pending fresh verification: ${reason}`,
        tp.id,
      ]
    );

    if (tp.resource_type === 'AMBULANCE') {
      await tx.query(
        `UPDATE ambulances
         SET operational_status = $1,
             readiness_state = $2,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $3`,
        [
          action === 'SUSPEND' ? 'SUSPENDED' : 'AVAILABLE',
          nextOpStatus,
          resourceId,
        ]
      );
    }

    await tx.query(
      `INSERT INTO resource_state_history (
         tenant_id, resource_kind, resource_id, previous_state, new_state, reason
       ) VALUES ($1,$2,$3,$4,$5,$6)`,
      [
        principal.tenantId,
        tp.resource_type === 'AMBULANCE' ? 'AMBULANCE' : 'HOSPITAL',
        resourceId,
        toOperationalReadinessState(toTrustnetTruthState(tp.verification_status)),
        nextOpStatus,
        `${action === 'SUSPEND' ? 'Suspended' : 'Reinstated'} by ${principal.userId}: ${reason}`,
      ]
    );

    await writeAudit(tx, {
      tenantId: principal.tenantId,
      actorUserId: principal.userId,
      actorRole: principal.role,
      organizationId: tp.organization_id,
      action: action === 'SUSPEND' ? 'TRUSTNET_RESOURCE_SUSPENDED' : 'TRUSTNET_RESOURCE_REINSTATED',
      entityType: 'trustnet_passports',
      entityId: tp.id,
      previousState: { status: tp.verification_status },
      newState: { status: nextStatus },
      reason,
    });

    return { resourceCode: tp.resource_code, previousStatus: tp.verification_status, currentStatus: nextStatus };
  });
}

export async function getHospitalTrustHistory(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  hospitalId: string
) {
  const hospRes = await db.query<{ id: string; facility_code: string; name: string; organization_id: string }>(
    `SELECT id, facility_code, name, organization_id
     FROM hospitals WHERE id = $1 AND tenant_id = $2`,
    [hospitalId, principal.tenantId]
  );
  const hospital = hospRes.rows[0];
  if (!hospital) throw Errors.notFound('Hospital not found.');

  if (principal.role === 'HOSPITAL' && principal.organizationId !== hospital.organization_id) {
    throw Errors.forbidden('Hospitals may only view their own Trust History metrics.');
  }

  const handoverRes = await db.query<{ total: string; matched: string }>(
    `SELECT COUNT(*)::text AS total,
            COUNT(*) FILTER (WHERE referral_match_verified = TRUE)::text AS matched
     FROM referral_handover_records
     WHERE receiving_hospital_id = $1 AND handover_status = 'ACKNOWLEDGED'`,
    [hospitalId]
  );

  const reRefRes = await db.query<{ total_rereferrals: string; unexplained: string }>(
    `SELECT COUNT(*)::text AS total_rereferrals,
            COUNT(*) FILTER (WHERE rr.re_referral_reason_explained = FALSE)::text AS unexplained
     FROM referral_requests rr
     JOIN referral_recipients rrec ON rrec.referral_request_id = rr.id
     WHERE rrec.hospital_id = $1 AND rr.is_re_referral = TRUE`,
    [hospitalId]
  );

  const totalHandovers = Number(handoverRes.rows[0]?.total ?? 0);
  const matchedHandovers = Number(handoverRes.rows[0]?.matched ?? 0);
  const unexplainedReReferrals = Number(reRefRes.rows[0]?.unexplained ?? 0);
  const totalReReferrals = Number(reRefRes.rows[0]?.total_rereferrals ?? 0);

  return {
    hospitalId: hospital.id,
    facilityCode: hospital.facility_code,
    hospitalName: hospital.name,
    status: totalHandovers === 0 ? 'INSUFFICIENT_HISTORY' : 'FACTUAL_RECORD_AVAILABLE',
    handoverMatch:
      totalHandovers === 0
        ? { percentage: null, numerator: 0, denominator: 0, label: 'INSUFFICIENT HISTORY' }
        : {
            percentage: Math.round((matchedHandovers / totalHandovers) * 100),
            numerator: matchedHandovers,
            denominator: totalHandovers,
            label: `${Math.round((matchedHandovers / totalHandovers) * 100)}% Handover Match`,
          },
    reReferrals: {
      total: totalReReferrals,
      unexplainedCount: unexplainedReReferrals,
      flagged: unexplainedReReferrals > 0,
    },
    calculationMethod: 'raw_counts_over_acknowledged_handovers_and_referral_requests_no_ai_score',
    calculatedAt: new Date().toISOString(),
  };
}
