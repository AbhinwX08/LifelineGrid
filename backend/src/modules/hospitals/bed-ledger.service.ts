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
}

function lockSuffix(tx: DatabaseClient): string {
  return tx.engine === 'postgres' ? ' FOR UPDATE' : '';
}

export async function getHospitalBedLedgerSummary(
  db: DatabaseClient,
  tenantId: string,
  hospitalId: string
) {
  const [ledgerRes, reservationsRes] = await Promise.all([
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
      `SELECT id, tenant_id, ledger_id, hospital_id, department_id,
              care_mission_id, referral_request_id, bed_category, status,
              idempotency_key, reserved_at, expires_at, admitted_at, closed_at, notes
       FROM hospital_bed_reservations
       WHERE tenant_id = $1 AND hospital_id = $2
         AND status IN ('RESERVED', 'ADMITTED')
       ORDER BY reserved_at DESC
       LIMIT 100`,
      [tenantId, hospitalId]
    ),
  ]);

  return {
    isSynthetic: true,
    disclaimer:
      'Synthetic demonstration bed ledger. Never represents real live hospital bed availability.',
    ledgers: ledgerRes.rows,
    activeReservations: reservationsRes.rows,
  };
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

    await enqueueDomainEvent(tx, {
      tenantId: principal.tenantId,
      eventType: 'hospital.capacity.updated',
      channelScope: 'ORG',
      visibilityScope: 'CARE_TEAM',
      targetOrgId: principal.organizationId ?? null,
      payload: {
        hospitalId,
        departmentId: input.departmentId,
        bedCategory: input.bedCategory,
        totalBeds: row.total_beds,
        reservedBeds: row.reserved_beds,
        occupiedBeds: row.occupied_beds,
        availableBeds: row.available_beds,
      },
      isSimulated: true,
    });

    return row;
  });
}

export async function expireOverdueBedReservations(
  db: DatabaseClient,
  tenantId: string,
  hospitalId: string
): Promise<number> {
  return db.withTransaction(async (tx) => {
    const overdue = await tx.query<{ id: string; ledger_id: string }>(
      `SELECT id, ledger_id FROM hospital_bed_reservations
       WHERE tenant_id = $1 AND hospital_id = $2
         AND status = 'RESERVED'
         AND expires_at IS NOT NULL
         AND expires_at <= CURRENT_TIMESTAMP${lockSuffix(tx)}`,
      [tenantId, hospitalId]
    );

    for (const r of overdue.rows) {
      const upd = await tx.query<{ id: string }>(
        `UPDATE hospital_bed_reservations
         SET status = 'EXPIRED', closed_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
         WHERE id = $1 AND status = 'RESERVED'
         RETURNING id`,
        [r.id]
      );
      if (!upd.rows[0]) continue;
      await tx.query(
        `UPDATE hospital_bed_ledger
         SET reserved_beds = GREATEST(0, reserved_beds - 1),
             version_number = version_number + 1,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $1`,
        [r.ledger_id]
      );
      await tx.query(
        `INSERT INTO hospital_bed_ledger_events (ledger_id, reservation_id, event_type, delta_reserved, delta_occupied, reason)
         VALUES ($1,$2,'EXPIRED',-1,0,'Reservation TTL expired')`,
        [r.ledger_id, r.id]
      );
    }
    return overdue.rows.length;
  });
}

export async function reserveHospitalBed(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  hospitalId: string,
  input: {
    departmentId: string;
    bedCategory: BedCategory;
    careMissionId?: string | null;
    referralRequestId?: string | null;
    ttlMinutes?: number;
    idempotencyKey?: string | null;
    notes?: string | null;
  }
): Promise<{ deduplicated: boolean; reservation: BedReservationRow; ledger: BedLedgerRow }> {
  await expireOverdueBedReservations(db, principal.tenantId, hospitalId);

  return db.withTransaction(async (tx) => {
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

    await enqueueDomainEvent(tx, {
      tenantId: principal.tenantId,
      eventType: 'hospital.capacity.updated',
      channelScope: 'ORG',
      visibilityScope: 'CARE_TEAM',
      careMissionId: input.careMissionId ?? null,
      targetOrgId: principal.organizationId ?? null,
      payload: {
        hospitalId,
        departmentId: input.departmentId,
        bedCategory: input.bedCategory,
        reservationId: reservation.id,
        availableBeds: updLedger.rows[0].available_beds,
        reservedBeds: updLedger.rows[0].reserved_beds,
        occupiedBeds: updLedger.rows[0].occupied_beds,
      },
      isSimulated: true,
    });

    return { deduplicated: false, reservation, ledger: updLedger.rows[0] };
  });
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

    await enqueueDomainEvent(tx, {
      tenantId: principal.tenantId,
      eventType: action === 'ADMIT' ? 'hospital.admission.created' : 'hospital.capacity.updated',
      channelScope: 'ORG',
      visibilityScope: 'CARE_TEAM',
      careMissionId: reservation.care_mission_id,
      targetOrgId: principal.organizationId ?? null,
      payload: {
        hospitalId,
        departmentId: reservation.department_id,
        bedCategory: reservation.bed_category,
        reservationId: reservation.id,
        status: nextStatus,
        availableBeds: updLedger.rows[0]!.available_beds,
      },
      isSimulated: true,
    });

    return { reservation: updRes.rows[0]!, ledger: updLedger.rows[0]! };
  });
}
