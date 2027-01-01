import type { DatabaseClient } from '../../config/database.js';
import { AppError, Errors } from '../../common/errors/app-error.js';
import type { AuthenticatedPrincipal } from '../../common/types/roles.js';
import { enqueueDomainEvent } from '../events/domain-outbox.service.js';

export type BedCategory = 'GENERAL' | 'ED' | 'ICU' | 'HDU' | 'ISOLATION' | 'PEDIATRIC';
export type BedReservationStatus =
  | 'RESERVED'
  | 'ADMITTED'
  | 'DISCHARGED'
  | 'RELEASED'
  | 'EXPIRED'
  | 'CANCELLED';

export interface BedLedgerRow {
  id: string;
  tenant_id: string;
  hospital_id: string;
  department_id: string;
  bed_category: BedCategory;
  total_beds: number;
  reserved_beds: number;
  occupied_beds: number;
  available_beds: number;
  is_synthetic: boolean;
  version_number: number;
  updated_at: string | Date;
}

export interface BedReservationRow {
  id: string;
  tenant_id: string;
  ledger_id: string;
  hospital_id: string;
  department_id: string;
  care_mission_id: string | null;
  referral_request_id: string | null;
  bed_category: BedCategory;
  status: BedReservationStatus;
  idempotency_key: string | null;
  reserved_at: string | Date;
  expires_at: string | Date | null;
  admitted_at: string | Date | null;
  closed_at: string | Date | null;
  notes: string | null;
  mission_code?: string | null;
}

export interface ReserveBedInput {
  departmentId: string;
  bedCategory: BedCategory;
  careMissionId?: string | null;
  referralRequestId?: string | null;
  ttlMinutes?: number;
  idempotencyKey?: string | null;
  notes?: string | null;
}

function lockSuffix(tx: DatabaseClient): string {
  return tx.engine === 'postgres' ? ' FOR UPDATE' : '';
}

export async function isBedLedgerTableAvailable(db: DatabaseClient): Promise<boolean> {
  const check = await db.query<{ exists: boolean }>(
    `SELECT EXISTS (
       SELECT 1 FROM information_schema.tables
       WHERE table_schema = current_schema() AND table_name = 'hospital_bed_ledger'
     ) AS exists`
  );
  return Boolean(check.rows[0]?.exists);
}

export async function getHospitalBedLedgerSummary(
  db: DatabaseClient,
  tenantId: string,
  hospitalId: string
) {
  const available = await isBedLedgerTableAvailable(db);
  if (!available) {
    return {
      available: false,
      status: 'LEDGER_UNAVAILABLE' as const,
      isSynthetic: true,
      disclaimer:
        'Migration 0017_hospital_bed_ledger.sql is not applied in this DB environment. Capacity is not fabricated.',
      totals: {
        totalBeds: 0,
        occupiedBeds: 0,
        reservedBeds: 0,
        availableBeds: 0,
        expiredPendingCount: 0,
      },
      ledgers: [] as BedLedgerRow[],
      activeReservations: [] as BedReservationRow[],
    };
  }

  const [ledgerRes, reservationsRes, expiredRes] = await Promise.all([
    db.query<BedLedgerRow>(
      `SELECT id, tenant_id, hospital_id, department_id, bed_category,
              total_beds, reserved_beds, occupied_beds,
              (total_beds - reserved_beds - occupied_beds)::int AS available_beds,
              is_synthetic, version_number, updated_at
       FROM hospital_bed_ledger
       WHERE tenant_id = $1 AND hospital_id = $2
       ORDER BY bed_category ASC`,
      [tenantId, hospitalId]
    ),
    db.query<BedReservationRow>(
      `SELECT r.id, r.tenant_id, r.ledger_id, r.hospital_id, r.department_id,
              r.care_mission_id, r.referral_request_id, r.bed_category, r.status,
              r.idempotency_key, r.reserved_at, r.expires_at, r.admitted_at, r.closed_at, r.notes,
              cm.mission_code
       FROM hospital_bed_reservations r
       LEFT JOIN care_missions cm ON cm.id = r.care_mission_id
       WHERE r.tenant_id = $1 AND r.hospital_id = $2
         AND r.status IN ('RESERVED', 'ADMITTED')
       ORDER BY r.reserved_at DESC
       LIMIT 100`,
      [tenantId, hospitalId]
    ),
    db.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt
       FROM hospital_bed_reservations
       WHERE tenant_id = $1 AND hospital_id = $2
         AND status = 'RESERVED'
         AND expires_at IS NOT NULL
         AND expires_at <= CURRENT_TIMESTAMP`,
      [tenantId, hospitalId]
    ),
  ]);

  let totalBeds = 0;
  let occupiedBeds = 0;
  let reservedBeds = 0;
  let availableBeds = 0;
  for (const row of ledgerRes.rows) {
    totalBeds += row.total_beds;
    occupiedBeds += row.occupied_beds;
    reservedBeds += row.reserved_beds;
    availableBeds += row.available_beds;
  }

  return {
    available: true,
    status: ledgerRes.rows.length > 0 ? ('LEDGER_ACTIVE' as const) : ('NOT_CONFIGURED' as const),
    isSynthetic: true,
    disclaimer:
      'Synthetic demonstration bed ledger. Never represents real live hospital bed availability.',
    totals: {
      totalBeds,
      occupiedBeds,
      reservedBeds,
      availableBeds,
      expiredPendingCount: Number(expiredRes.rows[0]?.cnt ?? 0),
    },
    ledgers: ledgerRes.rows,
    activeReservations: reservationsRes.rows,
  };
}

export async function getHospitalBedLedgerEvents(
  db: DatabaseClient,
  tenantId: string,
  hospitalId: string,
  limit = 50
) {
  const available = await isBedLedgerTableAvailable(db);
  if (!available) {
    return { available: false, events: [] };
  }
  const safeLimit = Math.min(Math.max(1, limit), 200);
  const res = await db.query(
    `SELECT e.id::text, e.ledger_id, e.reservation_id, e.event_type,
            e.actor_user_id, e.delta_reserved, e.delta_occupied, e.reason, e.occurred_at,
            l.bed_category, l.department_id
     FROM hospital_bed_ledger_events e
     JOIN hospital_bed_ledger l ON l.id = e.ledger_id
     WHERE l.tenant_id = $1 AND l.hospital_id = $2
     ORDER BY e.id DESC
     LIMIT $3`,
    [tenantId, hospitalId, safeLimit]
  );
  return { available: true, events: res.rows };
}

export async function configureBedLedger(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  hospitalId: string,
  input: { departmentId: string; bedCategory: BedCategory; totalBeds: number; reason?: string }
): Promise<BedLedgerRow> {
  return db.withTransaction(async (tx) => {
    const deptCheck = await tx.query<{ id: string }>(
      `SELECT id FROM hospital_departments WHERE id = $1 AND hospital_id = $2 LIMIT 1`,
      [input.departmentId, hospitalId]
    );
    if (!deptCheck.rows[0]) {
      throw Errors.notFound('Department does not belong to your hospital.');
    }

    const existingRes = await tx.query<BedLedgerRow>(
      `SELECT id, tenant_id, hospital_id, department_id, bed_category,
              total_beds, reserved_beds, occupied_beds,
              (total_beds - reserved_beds - occupied_beds)::int AS available_beds,
              is_synthetic, version_number, updated_at
       FROM hospital_bed_ledger
       WHERE hospital_id = $1 AND department_id = $2 AND bed_category = $3${lockSuffix(tx)}`,
      [hospitalId, input.departmentId, input.bedCategory]
    );

    const existing = existingRes.rows[0];
    let row: BedLedgerRow;
    if (existing) {
      if (input.totalBeds < existing.reserved_beds + existing.occupied_beds) {
        throw new AppError({
          statusCode: 409,
          code: 'BED_CAPACITY_BELOW_ALLOCATED',
          message: `Cannot reduce total_beds below ${existing.reserved_beds + existing.occupied_beds} (reserved + occupied).`,
        });
      }
      const upd = await tx.query<BedLedgerRow>(
        `UPDATE hospital_bed_ledger
         SET total_beds = $1, version_number = version_number + 1, updated_at = CURRENT_TIMESTAMP
         WHERE id = $2
         RETURNING id, tenant_id, hospital_id, department_id, bed_category,
                   total_beds, reserved_beds, occupied_beds,
                   (total_beds - reserved_beds - occupied_beds)::int AS available_beds,
                   is_synthetic, version_number, updated_at`,
        [input.totalBeds, existing.id]
      );
      row = upd.rows[0]!;
    } else {
      const ins = await tx.query<BedLedgerRow>(
        `INSERT INTO hospital_bed_ledger (
           tenant_id, hospital_id, department_id, bed_category, total_beds, is_synthetic
         ) VALUES ($1,$2,$3,$4,$5,TRUE)
         RETURNING id, tenant_id, hospital_id, department_id, bed_category,
                   total_beds, reserved_beds, occupied_beds,
                   (total_beds - reserved_beds - occupied_beds)::int AS available_beds,
                   is_synthetic, version_number, updated_at`,
        [principal.tenantId, hospitalId, input.departmentId, input.bedCategory, input.totalBeds]
      );
      row = ins.rows[0]!;
    }

    await tx.query(
      `INSERT INTO hospital_bed_ledger_events (
         ledger_id, event_type, actor_user_id, delta_reserved, delta_occupied, reason
       ) VALUES ($1,'CONFIGURED',$2,0,0,$3)`,
      [row.id, principal.userId, input.reason ?? `Configured total_beds=${input.totalBeds}`]
    );

    const eventPayload = {
      hospitalId,
      departmentId: input.departmentId,
      bedCategory: input.bedCategory,
      totalBeds: row.total_beds,
      reservedBeds: row.reserved_beds,
      occupiedBeds: row.occupied_beds,
      availableBeds: row.available_beds,
    };

    await enqueueDomainEvent(tx, {
      tenantId: principal.tenantId,
      eventType: 'hospital.bed.inventory.updated',
      channelScope: 'ORG',
      visibilityScope: 'CARE_TEAM',
      targetOrgId: principal.organizationId ?? null,
      payload: eventPayload,
      isSimulated: true,
    });
    await enqueueDomainEvent(tx, {
      tenantId: principal.tenantId,
      eventType: 'hospital.capacity.updated',
      channelScope: 'ORG',
      visibilityScope: 'CARE_TEAM',
      targetOrgId: principal.organizationId ?? null,
      payload: eventPayload,
      isSimulated: true,
    });

    return row;
  });
}

export async function expireOverdueBedReservationsInTx(
  tx: DatabaseClient,
  tenantId: string,
  hospitalId: string,
  targetOrgId: string | null = null
): Promise<number> {
  const overdue = await tx.query<{
    id: string;
    ledger_id: string;
    department_id: string;
    bed_category: string;
    care_mission_id: string | null;
  }>(
    `SELECT id, ledger_id, department_id, bed_category, care_mission_id
     FROM hospital_bed_reservations
     WHERE tenant_id = $1 AND hospital_id = $2
       AND status = 'RESERVED'
       AND expires_at IS NOT NULL
       AND expires_at <= CURRENT_TIMESTAMP${lockSuffix(tx)}`,
    [tenantId, hospitalId]
  );

  let expiredCount = 0;
  for (const r of overdue.rows) {
    const upd = await tx.query<{ id: string }>(
      `UPDATE hospital_bed_reservations
       SET status = 'EXPIRED', closed_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
       WHERE id = $1 AND status = 'RESERVED'
       RETURNING id`,
      [r.id]
    );
    if (!upd.rows[0]) continue;
    expiredCount++;

    const ledUpd = await tx.query<{ available_beds: number }>(
      `UPDATE hospital_bed_ledger
       SET reserved_beds = GREATEST(0, reserved_beds - 1),
           version_number = version_number + 1,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $1
       RETURNING (total_beds - reserved_beds - occupied_beds)::int AS available_beds`,
      [r.ledger_id]
    );
    await tx.query(
      `INSERT INTO hospital_bed_ledger_events (ledger_id, reservation_id, event_type, delta_reserved, delta_occupied, reason)
       VALUES ($1,$2,'EXPIRED',-1,0,'Reservation TTL expired')`,
      [r.ledger_id, r.id]
    );

    await enqueueDomainEvent(tx, {
      tenantId,
      eventType: 'hospital.bed.reservation.expired',
      channelScope: 'ORG',
      visibilityScope: 'CARE_TEAM',
      careMissionId: r.care_mission_id,
      targetOrgId,
      payload: {
        hospitalId,
        departmentId: r.department_id,
        bedCategory: r.bed_category,
        reservationId: r.id,
        availableBeds: ledUpd.rows[0]?.available_beds ?? null,
      },
      isSimulated: true,
    });
  }
  return expiredCount;
}

export async function expireOverdueBedReservations(
  db: DatabaseClient,
  tenantId: string,
  hospitalId: string
): Promise<number> {
  return db.withTransaction((tx) => expireOverdueBedReservationsInTx(tx, tenantId, hospitalId));
}

/**
 * Canonical transactional bed reservation helper shared by BOTH `/hospitals/me/beds/reservations`
 * and referral acceptance (`acceptReferral`). Zero duplicate reservation engines!
 */
export async function reserveHospitalBedInTx(
  tx: DatabaseClient,
  principal: AuthenticatedPrincipal,
  hospitalId: string,
  input: ReserveBedInput
): Promise<{ deduplicated: boolean; reservation: BedReservationRow; ledger: BedLedgerRow }> {
  const available = await isBedLedgerTableAvailable(tx);
  if (!available) {
    throw new AppError({
      statusCode: 503,
      code: 'BED_LEDGER_UNAVAILABLE',
      message: 'Atomic bed reservation requires migration 0017_hospital_bed_ledger.sql.',
    });
  }

  if (input.idempotencyKey) {
    const existing = await tx.query<BedReservationRow>(
      `SELECT * FROM hospital_bed_reservations
       WHERE idempotency_key = $1 AND tenant_id = $2 AND hospital_id = $3
       LIMIT 1`,
      [input.idempotencyKey, principal.tenantId, hospitalId]
    );
    if (existing.rows[0]) {
      const led = await tx.query<BedLedgerRow>(
        `SELECT id, tenant_id, hospital_id, department_id, bed_category,
                total_beds, reserved_beds, occupied_beds,
                (total_beds - reserved_beds - occupied_beds)::int AS available_beds,
                is_synthetic, version_number, updated_at
         FROM hospital_bed_ledger WHERE id = $1`,
        [existing.rows[0].ledger_id]
      );
      return { deduplicated: true, reservation: existing.rows[0], ledger: led.rows[0]! };
    }
  }

  // Validate tenant boundary and mission <-> referral <-> hospital integrity before reserving
  if (input.careMissionId) {
    const mRes = await tx.query<{ id: string; tenant_id: string }>(
      `SELECT id, tenant_id FROM care_missions WHERE id = $1 LIMIT 1`,
      [input.careMissionId]
    );
    if (!mRes.rows[0] || mRes.rows[0].tenant_id !== principal.tenantId) {
      throw Errors.notFound('Care Mission not found in this tenant.');
    }
  }

  if (input.referralRequestId) {
    const rRes = await tx.query<{
      id: string;
      care_mission_id: string;
      receiving_hospital_id: string | null;
      tenant_id: string;
    }>(
      `SELECT rr.id, rr.care_mission_id, rr.receiving_hospital_id, cm.tenant_id
       FROM referral_requests rr
       JOIN care_missions cm ON cm.id = rr.care_mission_id
       WHERE rr.id = $1
       LIMIT 1`,
      [input.referralRequestId]
    );
    const ref = rRes.rows[0];
    if (!ref || ref.tenant_id !== principal.tenantId) {
      throw Errors.notFound('Referral not found in this tenant.');
    }
    if (ref.receiving_hospital_id !== hospitalId) {
      throw Errors.forbidden('Referral does not belong to your hospital.');
    }
    if (input.careMissionId && ref.care_mission_id !== input.careMissionId) {
      throw new AppError({
        statusCode: 409,
        code: 'REFERRAL_MISSION_MISMATCH',
        message: 'Provided referralRequestId does not belong to the specified careMissionId.',
      });
    }
  }

  if (input.careMissionId) {
    const dupRes = await tx.query<{ id: string; status: string }>(
      `SELECT id, status FROM hospital_bed_reservations
       WHERE tenant_id = $1 AND hospital_id = $2 AND care_mission_id = $3
         AND status IN ('RESERVED', 'ADMITTED')
       LIMIT 1`,
      [principal.tenantId, hospitalId, input.careMissionId]
    );
    if (dupRes.rows[0]) {
      throw new AppError({
        statusCode: 409,
        code: 'DUPLICATE_ACTIVE_RESERVATION',
        message: `This mission already has an active bed record (${dupRes.rows[0].status}) at your hospital.`,
      });
    }
  }

  const ledgerRes = await tx.query<BedLedgerRow>(
    `SELECT id, tenant_id, hospital_id, department_id, bed_category,
            total_beds, reserved_beds, occupied_beds,
            (total_beds - reserved_beds - occupied_beds)::int AS available_beds,
            is_synthetic, version_number, updated_at
     FROM hospital_bed_ledger
     WHERE tenant_id = $1 AND hospital_id = $2 AND department_id = $3 AND bed_category = $4${lockSuffix(tx)}`,
    [principal.tenantId, hospitalId, input.departmentId, input.bedCategory]
  );
  const ledger = ledgerRes.rows[0];
  if (!ledger) {
    throw Errors.notFound('Bed ledger not configured for this department and category.');
  }
  if (ledger.reserved_beds + ledger.occupied_beds >= ledger.total_beds) {
    throw new AppError({
      statusCode: 409,
      code: 'NO_AVAILABLE_BED',
      message: `No available ${input.bedCategory} beds in this department.`,
    });
  }

  const ttlMinutes = Math.min(Math.max(input.ttlMinutes ?? 30, 5), 240);
  const expiresAt = new Date(Date.now() + ttlMinutes * 60_000).toISOString();

  const updLedger = await tx.query<BedLedgerRow>(
    `UPDATE hospital_bed_ledger
     SET reserved_beds = reserved_beds + 1,
         version_number = version_number + 1,
         updated_at = CURRENT_TIMESTAMP
     WHERE id = $1 AND (reserved_beds + occupied_beds) < total_beds
     RETURNING id, tenant_id, hospital_id, department_id, bed_category,
               total_beds, reserved_beds, occupied_beds,
               (total_beds - reserved_beds - occupied_beds)::int AS available_beds,
               is_synthetic, version_number, updated_at`,
    [ledger.id]
  );
  if (!updLedger.rows[0]) {
    throw new AppError({
      statusCode: 409,
      code: 'NO_AVAILABLE_BED',
      message: 'Concurrent reservation exhausted the last available bed.',
    });
  }

  const resIns = await tx.query<BedReservationRow>(
    `INSERT INTO hospital_bed_reservations (
       tenant_id, ledger_id, hospital_id, department_id,
       care_mission_id, referral_request_id, bed_category, status,
       idempotency_key, reserved_by_user_id, expires_at, notes
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,'RESERVED',$8,$9,$10,$11)
     RETURNING *`,
    [
      principal.tenantId,
      ledger.id,
      hospitalId,
      input.departmentId,
      input.careMissionId ?? null,
      input.referralRequestId ?? null,
      input.bedCategory,
      input.idempotencyKey ?? null,
      principal.userId,
      expiresAt,
      input.notes ?? null,
    ]
  );
  const reservation = resIns.rows[0]!;

  await tx.query(
    `INSERT INTO hospital_bed_ledger_events (
       ledger_id, reservation_id, event_type, actor_user_id, delta_reserved, delta_occupied, reason
     ) VALUES ($1,$2,'RESERVED',$3,1,0,$4)`,
    [ledger.id, reservation.id, principal.userId, input.notes ?? 'Bed reserved']
  );

  const eventPayload = {
    hospitalId,
    departmentId: input.departmentId,
    bedCategory: input.bedCategory,
    reservationId: reservation.id,
    referralRequestId: input.referralRequestId ?? null,
    availableBeds: updLedger.rows[0].available_beds,
    reservedBeds: updLedger.rows[0].reserved_beds,
    occupiedBeds: updLedger.rows[0].occupied_beds,
  };

  await enqueueDomainEvent(tx, {
    tenantId: principal.tenantId,
    eventType: 'hospital.bed.reservation.created',
    channelScope: 'ORG',
    visibilityScope: 'CARE_TEAM',
    careMissionId: input.careMissionId ?? null,
    targetOrgId: principal.organizationId ?? null,
    payload: eventPayload,
    isSimulated: true,
  });
  await enqueueDomainEvent(tx, {
    tenantId: principal.tenantId,
    eventType: 'hospital.capacity.updated',
    channelScope: 'ORG',
    visibilityScope: 'CARE_TEAM',
    careMissionId: input.careMissionId ?? null,
    targetOrgId: principal.organizationId ?? null,
    payload: eventPayload,
    isSimulated: true,
  });

  return { deduplicated: false, reservation, ledger: updLedger.rows[0] };
}

export async function reserveHospitalBed(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  hospitalId: string,
  input: ReserveBedInput
): Promise<{ deduplicated: boolean; reservation: BedReservationRow; ledger: BedLedgerRow }> {
  await expireOverdueBedReservations(db, principal.tenantId, hospitalId);
  return db.withTransaction((tx) => reserveHospitalBedInTx(tx, principal, hospitalId, input));
}

export async function transitionBedReservation(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  hospitalId: string,
  reservationId: string,
  action: 'ADMIT' | 'DISCHARGE' | 'RELEASE' | 'CANCEL',
  reason?: string
): Promise<{ reservation: BedReservationRow; ledger: BedLedgerRow }> {
  return db.withTransaction(async (tx) => {
    const resLookup = await tx.query<BedReservationRow>(
      `SELECT * FROM hospital_bed_reservations
       WHERE id = $1 AND tenant_id = $2 AND hospital_id = $3${lockSuffix(tx)}`,
      [reservationId, principal.tenantId, hospitalId]
    );
    const reservation = resLookup.rows[0];
    if (!reservation) {
      throw Errors.notFound('Bed reservation not found for your hospital.');
    }

    let nextStatus: BedReservationStatus;
    let deltaReserved = 0;
    let deltaOccupied = 0;

    if (action === 'ADMIT') {
      if (reservation.status !== 'RESERVED') {
        throw new AppError({
          statusCode: 409,
          code: 'INVALID_RESERVATION_STATE',
          message: `Only RESERVED beds can be admitted (current=${reservation.status}).`,
        });
      }
      if (reservation.expires_at && new Date(reservation.expires_at).getTime() <= Date.now()) {
        throw new AppError({
          statusCode: 409,
          code: 'RESERVATION_EXPIRED',
          message: 'Reservation has expired and cannot be admitted without re-reservation.',
        });
      }
      nextStatus = 'ADMITTED';
      deltaReserved = -1;
      deltaOccupied = 1;
    } else if (action === 'DISCHARGE') {
      if (reservation.status !== 'ADMITTED') {
        throw new AppError({
          statusCode: 409,
          code: 'INVALID_RESERVATION_STATE',
          message: `Only ADMITTED beds can be discharged (current=${reservation.status}).`,
        });
      }
      nextStatus = 'DISCHARGED';
      deltaOccupied = -1;
    } else {
      if (reservation.status !== 'RESERVED') {
        throw new AppError({
          statusCode: 409,
          code: 'INVALID_RESERVATION_STATE',
          message: `Only RESERVED beds can be ${action.toLowerCase()}d (current=${reservation.status}).`,
        });
      }
      nextStatus = action === 'CANCEL' ? 'CANCELLED' : 'RELEASED';
      deltaReserved = -1;
    }

    const updRes = await tx.query<BedReservationRow>(
      `UPDATE hospital_bed_reservations
       SET status = $1,
           admitted_at = CASE WHEN $1 = 'ADMITTED' THEN CURRENT_TIMESTAMP ELSE admitted_at END,
           closed_at = CASE WHEN $1 IN ('DISCHARGED','RELEASED','CANCELLED') THEN CURRENT_TIMESTAMP ELSE closed_at END,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $2
       RETURNING *`,
      [nextStatus, reservation.id]
    );

    const updLedger = await tx.query<BedLedgerRow>(
      `UPDATE hospital_bed_ledger
       SET reserved_beds = GREATEST(0, reserved_beds + $1),
           occupied_beds = GREATEST(0, occupied_beds + $2),
           version_number = version_number + 1,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $3
       RETURNING id, tenant_id, hospital_id, department_id, bed_category,
                 total_beds, reserved_beds, occupied_beds,
                 (total_beds - reserved_beds - occupied_beds)::int AS available_beds,
                 is_synthetic, version_number, updated_at`,
      [deltaReserved, deltaOccupied, reservation.ledger_id]
    );

    await tx.query(
      `INSERT INTO hospital_bed_ledger_events (
         ledger_id, reservation_id, event_type, actor_user_id, delta_reserved, delta_occupied, reason
       ) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [
        reservation.ledger_id,
        reservation.id,
        nextStatus,
        principal.userId,
        deltaReserved,
        deltaOccupied,
        reason ?? `Transitioned reservation to ${nextStatus}`,
      ]
    );

    const domainEventType =
      action === 'ADMIT'
        ? 'hospital.bed.reservation.consumed'
        : action === 'RELEASE' || action === 'CANCEL'
          ? 'hospital.bed.reservation.released'
          : 'hospital.bed.availability.changed';

    const payload = {
      hospitalId,
      departmentId: reservation.department_id,
      bedCategory: reservation.bed_category,
      reservationId: reservation.id,
      status: nextStatus,
      availableBeds: updLedger.rows[0]!.available_beds,
      reservedBeds: updLedger.rows[0]!.reserved_beds,
      occupiedBeds: updLedger.rows[0]!.occupied_beds,
    };

    await enqueueDomainEvent(tx, {
      tenantId: principal.tenantId,
      eventType: domainEventType,
      channelScope: 'ORG',
      visibilityScope: 'CARE_TEAM',
      careMissionId: reservation.care_mission_id,
      targetOrgId: principal.organizationId ?? null,
      payload,
      isSimulated: true,
    });

    await enqueueDomainEvent(tx, {
      tenantId: principal.tenantId,
      eventType: action === 'ADMIT' ? 'hospital.admission.created' : 'hospital.capacity.updated',
      channelScope: 'ORG',
      visibilityScope: 'CARE_TEAM',
      careMissionId: reservation.care_mission_id,
      targetOrgId: principal.organizationId ?? null,
      payload,
      isSimulated: true,
    });

    return { reservation: updRes.rows[0]!, ledger: updLedger.rows[0]! };
  });
}

/**
 * Reconciles expired reservations and checks ledger counter invariants
 * (`reserved_beds` vs active `RESERVED` rows; `occupied_beds` vs active `ADMITTED` rows).
 * Preserves consumed/admitted reservations strictly — never releases occupied capacity.
 */
export async function reconcileHospitalBedLedger(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  hospitalId: string
) {
  const available = await isBedLedgerTableAvailable(db);
  if (!available) {
    throw new AppError({
      statusCode: 503,
      code: 'BED_LEDGER_UNAVAILABLE',
      message: 'Bed ledger reconciliation requires migration 0017_hospital_bed_ledger.sql.',
    });
  }

  return db.withTransaction(async (tx) => {
    const expiredReleasedCount = await expireOverdueBedReservationsInTx(
      tx,
      principal.tenantId,
      hospitalId,
      principal.organizationId ?? null
    );

    const checkRes = await tx.query<{
      id: string;
      bed_category: string;
      total_beds: number;
      reserved_beds: number;
      occupied_beds: number;
      active_reserved_rows: string;
      active_admitted_rows: string;
    }>(
      `SELECT l.id, l.bed_category, l.total_beds, l.reserved_beds, l.occupied_beds,
              (SELECT COUNT(*)::text FROM hospital_bed_reservations r WHERE r.ledger_id = l.id AND r.status = 'RESERVED') AS active_reserved_rows,
              (SELECT COUNT(*)::text FROM hospital_bed_reservations r WHERE r.ledger_id = l.id AND r.status = 'ADMITTED') AS active_admitted_rows
       FROM hospital_bed_ledger l
       WHERE l.tenant_id = $1 AND l.hospital_id = $2`,
      [principal.tenantId, hospitalId]
    );

    const discrepancies = checkRes.rows
      .map((r) => {
        const resDiff = r.reserved_beds - Number(r.active_reserved_rows);
        const occDiff = r.occupied_beds - Number(r.active_admitted_rows);
        return {
          ledgerId: r.id,
          bedCategory: r.bed_category,
          reservedCounter: r.reserved_beds,
          reservedRows: Number(r.active_reserved_rows),
          occupiedCounter: r.occupied_beds,
          admittedRows: Number(r.active_admitted_rows),
          consistent: resDiff === 0 && occDiff === 0,
        };
      })
      .filter((d) => !d.consistent);

    const nowIso = new Date().toISOString();
    await tx.query(
      `INSERT INTO audit_events (
         tenant_id, actor_user_id, actor_role, organization_id,
         action, entity_type, entity_id, new_state_ref, reason, source, event_timestamp
       ) VALUES ($1,$2,$3,$4,'BED_LEDGER_RECONCILED','HOSPITAL',$5,$6::jsonb,$7,'BED_LEDGER',$8)`,
      [
        principal.tenantId,
        principal.userId,
        principal.role,
        principal.organizationId ?? null,
        hospitalId,
        JSON.stringify({
          expiredReleasedCount,
          checkedLedgers: checkRes.rows.length,
          discrepancyCount: discrepancies.length,
        }),
        `Reconciled bed ledger (${expiredReleasedCount} expired holds released).`,
        nowIso,
      ]
    );

    await enqueueDomainEvent(tx, {
      tenantId: principal.tenantId,
      eventType: 'hospital.bed.inventory.reconciled',
      channelScope: 'ORG',
      visibilityScope: 'CARE_TEAM',
      targetOrgId: principal.organizationId ?? null,
      payload: {
        hospitalId,
        expiredReleasedCount,
        checkedLedgers: checkRes.rows.length,
        discrepancyCount: discrepancies.length,
      },
      isSimulated: true,
      occurredAt: nowIso,
    });

    return {
      hospitalId,
      reconciledAt: nowIso,
      expiredReleasedCount,
      checkedLedgers: checkRes.rows.length,
      discrepancies,
      isConsistent: discrepancies.length === 0,
    };
  });
}

export type DepartmentReconciliationState =
  | 'MATCHED'
  | 'LEGACY_ONLY'
  | 'LEDGER_ONLY'
  | 'MISMATCH'
  | 'UNVERIFIED';

export interface CapacityReconciliationDepartmentRow {
  hospitalId: string;
  departmentId: string;
  departmentName: string;
  sourceStatus: 'BOTH_PRESENT' | 'LEGACY_ONLY' | 'LEDGER_ONLY';
  reconciliationState: DepartmentReconciliationState;
  legacyTotalBeds: number | null;
  legacyAvailableBeds: number | null;
  legacyCapacityStatus: string | null;
  legacyVerificationState: string | null;
  legacyObservedAt: string | null;
  ledgerTotalBeds: number | null;
  ledgerAvailableBeds: number | null;
  ledgerReservedBeds: number | null;
  ledgerOccupiedBeds: number | null;
  ledgerUpdatedAt: string | null;
  availableBedsDelta: number | null;
}

/**
 * Read-only reconciliation comparing legacy `facility_capacity_records` against
 * `hospital_bed_ledger` via `v_hospital_capacity_reconciliation` (migration 0026).
 * NEVER overwrites either source and NEVER triggers an automatic cutover.
 */
export async function getHospitalCapacityReconciliation(
  db: DatabaseClient,
  tenantId: string,
  hospitalId: string
) {
  const viewCheck = await db.query<{ exists: boolean }>(
    `SELECT EXISTS (
       SELECT 1 FROM information_schema.views
       WHERE table_schema = current_schema() AND table_name = 'v_hospital_capacity_reconciliation'
     ) AS exists`
  );

  if (!viewCheck.rows[0]?.exists) {
    return {
      available: false,
      hospitalId,
      canonicalSource: 'LEGACY_FACILITY_CAPACITY' as const,
      cutoverGate: {
        canCutoverToBedLedger: false,
        blockingReasons: ['Reconciliation view v_hospital_capacity_reconciliation is not applied.'],
        totalDepartments: 0,
        matchedCount: 0,
        legacyOnlyCount: 0,
        ledgerOnlyCount: 0,
        mismatchCount: 0,
        unverifiedCount: 0,
      },
      departments: [] as CapacityReconciliationDepartmentRow[],
      disclaimer:
        'Legacy capacity remains active. Bed-ledger reconciliation view is unavailable in this environment.',
    };
  }

  const res = await db.query<{
    hospital_id: string;
    department_id: string;
    department_name: string;
    source_status: 'BOTH_PRESENT' | 'LEGACY_ONLY' | 'LEDGER_ONLY';
    legacy_total_beds: number | null;
    legacy_available_beds: number | null;
    legacy_capacity_status: string | null;
    legacy_verification_state: string | null;
    legacy_observed_at: string | Date | null;
    ledger_total_beds: number | null;
    ledger_available_beds: number | null;
    ledger_reserved_beds: number | null;
    ledger_occupied_beds: number | null;
    ledger_updated_at: string | Date | null;
    available_beds_delta: number | null;
  }>(
    `SELECT v.hospital_id,
            v.department_id,
            hd.display_name AS department_name,
            v.source_status,
            v.legacy_total_beds,
            v.legacy_available_beds,
            v.legacy_capacity_status,
            v.legacy_verification_state,
            v.legacy_observed_at,
            v.ledger_total_beds,
            v.ledger_available_beds,
            v.ledger_reserved_beds,
            v.ledger_occupied_beds,
            v.ledger_updated_at,
            v.available_beds_delta
     FROM v_hospital_capacity_reconciliation v
     JOIN hospitals h ON h.id = v.hospital_id
     JOIN hospital_departments hd ON hd.id = v.department_id AND hd.hospital_id = v.hospital_id
     WHERE h.tenant_id = $1 AND v.hospital_id = $2
     ORDER BY hd.display_name ASC`,
    [tenantId, hospitalId]
  );

  let matchedCount = 0;
  let legacyOnlyCount = 0;
  let ledgerOnlyCount = 0;
  let mismatchCount = 0;
  let unverifiedCount = 0;

  const toIso = (v: string | Date | null): string | null =>
    v ? (v instanceof Date ? v.toISOString() : String(v)) : null;

  const departments: CapacityReconciliationDepartmentRow[] = res.rows.map((r) => {
    let reconciliationState: DepartmentReconciliationState;
    if (r.source_status === 'LEGACY_ONLY') {
      reconciliationState = 'LEGACY_ONLY';
      legacyOnlyCount += 1;
    } else if (r.source_status === 'LEDGER_ONLY') {
      reconciliationState = 'LEDGER_ONLY';
      ledgerOnlyCount += 1;
    } else if (r.available_beds_delta !== null && r.available_beds_delta !== 0) {
      reconciliationState = 'MISMATCH';
      mismatchCount += 1;
    } else if (r.legacy_verification_state !== 'VERIFIED_CURRENT') {
      reconciliationState = 'UNVERIFIED';
      unverifiedCount += 1;
    } else {
      reconciliationState = 'MATCHED';
      matchedCount += 1;
    }

    return {
      hospitalId: r.hospital_id,
      departmentId: r.department_id,
      departmentName: r.department_name,
      sourceStatus: r.source_status,
      reconciliationState,
      legacyTotalBeds: r.legacy_total_beds,
      legacyAvailableBeds: r.legacy_available_beds,
      legacyCapacityStatus: r.legacy_capacity_status,
      legacyVerificationState: r.legacy_verification_state,
      legacyObservedAt: toIso(r.legacy_observed_at),
      ledgerTotalBeds: r.ledger_total_beds,
      ledgerAvailableBeds: r.ledger_available_beds,
      ledgerReservedBeds: r.ledger_reserved_beds,
      ledgerOccupiedBeds: r.ledger_occupied_beds,
      ledgerUpdatedAt: toIso(r.ledger_updated_at),
      availableBedsDelta: r.available_beds_delta,
    };
  });

  const blockingReasons: string[] = [];
  if (departments.length === 0) {
    blockingReasons.push('No department capacity records found for this hospital.');
  }
  if (legacyOnlyCount > 0) {
    blockingReasons.push(`${legacyOnlyCount} department(s) are LEGACY_ONLY (no bed ledger configured).`);
  }
  if (mismatchCount > 0) {
    blockingReasons.push(`${mismatchCount} department(s) have available-bed discrepancies between legacy and ledger.`);
  }
  if (unverifiedCount > 0) {
    blockingReasons.push(`${unverifiedCount} department(s) lack VERIFIED_CURRENT capacity confirmation.`);
  }

  // Note: Even if counts match, ledger rows default to is_synthetic = TRUE until verified real inventory exists.
  const synthCheck = await db.query<{ cnt: string }>(
    `SELECT COUNT(*)::text AS cnt FROM hospital_bed_ledger
     WHERE tenant_id = $1 AND hospital_id = $2 AND is_synthetic = TRUE`,
    [tenantId, hospitalId]
  );
  if (Number(synthCheck.rows[0]?.cnt ?? '0') > 0) {
    blockingReasons.push('Bed ledger contains synthetic/demo rows (is_synthetic = TRUE).');
  }

  return {
    available: true,
    hospitalId,
    canonicalSource: 'LEGACY_FACILITY_CAPACITY' as const,
    cutoverGate: {
      canCutoverToBedLedger: blockingReasons.length === 0,
      blockingReasons,
      totalDepartments: departments.length,
      matchedCount,
      legacyOnlyCount,
      ledgerOnlyCount,
      mismatchCount,
      unverifiedCount,
    },
    departments,
    disclaimer:
      'Legacy facility_capacity_records and hospital_bed_ledger are compared read-only. No automatic overwrite or cutover is performed.',
  };
}
