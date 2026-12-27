import crypto from 'node:crypto';
import type { DatabaseClient } from '../../config/database.js';
import { AppError, Errors } from '../../common/errors/app-error.js';
import type { AuthenticatedPrincipal } from '../../common/types/roles.js';
import { enqueueDomainEvent } from '../events/domain-outbox.service.js';
import {
  dispatchInAppNotifications,
  findHospitalStaffUserIds,
} from './referral-notification.service.js';

export type CareOfferStatus = 'DRAFT' | 'SUBMITTED' | 'ACKNOWLEDGED' | 'REVISED' | 'WITHDRAWN';
export type CareOfferPreparationStatus =
  | 'NOT_STARTED'
  | 'PREPARING'
  | 'READY'
  | 'CONSTRAINED'
  | 'UNKNOWN';
export type CareOfferReadinessState =
  | 'ESTIMATED'
  | 'CONFIRMED_OPERATIONAL'
  | 'PENDING_CONFIRMATION';

export interface CareOfferRecord {
  id: string;
  tenant_id: string;
  care_mission_id: string;
  referral_request_id: string;
  hospital_id: string;
  receiving_department_id: string | null;
  bed_reservation_id: string | null;
  version_number: number;
  previous_offer_id: string | null;
  status: CareOfferStatus;
  available_specialty: string | null;
  proposed_care_pathway: string;
  preparation_status: CareOfferPreparationStatus;
  readiness_state: CareOfferReadinessState;
  operational_instructions: string | null;
  arrival_coordination_note: string | null;
  responsible_team: string | null;
  is_clinical_order: false;
  authored_by_user_id: string;
  acknowledged_by_user_id: string | null;
  acknowledged_at: string | null;
  withdrawal_reason: string | null;
  created_at: string;
  updated_at: string;
}

function lockSuffix(tx: DatabaseClient): string {
  return tx.engine === 'postgres' ? ' FOR UPDATE' : '';
}

async function resolveHospitalForPrincipal(
  tx: DatabaseClient,
  principal: AuthenticatedPrincipal
): Promise<{ id: string; organization_id: string; name: string }> {
  if (principal.role !== 'HOSPITAL' || !principal.organizationId) {
    throw Errors.forbidden('Only authorized receiving hospital staff may author or manage care offers.');
  }
  const res = await tx.query<{ id: string; organization_id: string; name: string }>(
    `SELECT id, organization_id, name
     FROM hospitals
     WHERE tenant_id = $1 AND organization_id = $2
     LIMIT 1`,
    [principal.tenantId, principal.organizationId]
  );
  if (!res.rows[0]) {
    throw Errors.forbidden('No receiving hospital found for your organization.');
  }
  return res.rows[0];
}

async function ensureCareOffersTableAvailable(db: DatabaseClient): Promise<void> {
  const check = await db.query<{ exists: boolean }>(
    `SELECT EXISTS (
       SELECT 1 FROM information_schema.tables
       WHERE table_schema = current_schema() AND table_name = 'referral_care_offers'
     ) AS exists`
  );
  if (!check.rows[0]?.exists) {
    throw new AppError({
      statusCode: 503,
      code: 'CARE_OFFERS_MIGRATION_PENDING',
      message: 'Care offer table (migration 0018) is not applied in this database environment.',
    });
  }
}

export async function listReferralCareOffers(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  referralId: string
): Promise<{
  available: boolean;
  disclaimer: string;
  offers: CareOfferRecord[];
}> {
  const rRes = await db.query<{
    id: string;
    care_mission_id: string;
    receiving_hospital_id: string | null;
    tenant_id: string;
  }>(
    `SELECT rr.id, rr.care_mission_id, rr.receiving_hospital_id, cm.tenant_id
     FROM referral_requests rr
     JOIN care_missions cm ON cm.id = rr.care_mission_id
     WHERE rr.id = $1`,
    [referralId]
  );
  const ref = rRes.rows[0];
  if (!ref || ref.tenant_id !== principal.tenantId) {
    throw Errors.notFound('Referral not found.');
  }

  // Strict authorization: receiving hospital OR dispatcher/admin/clinician on tenant
  if (principal.role === 'HOSPITAL') {
    const h = await db.query<{ id: string }>(
      `SELECT id FROM hospitals WHERE tenant_id = $1 AND organization_id = $2 LIMIT 1`,
      [principal.tenantId, principal.organizationId]
    );
    if (!h.rows[0] || h.rows[0].id !== ref.receiving_hospital_id) {
      throw Errors.forbidden('You cannot view care offers for another hospital referral.');
    }
  } else if (principal.role === 'PATIENT') {
    throw Errors.forbidden('Internal care-offer drafts and versions are restricted to the care team.');
  }

  const tblCheck = await db.query<{ exists: boolean }>(
    `SELECT EXISTS (
       SELECT 1 FROM information_schema.tables
       WHERE table_schema = current_schema() AND table_name = 'referral_care_offers'
     ) AS exists`
  );
  if (!tblCheck.rows[0]?.exists) {
    return {
      available: false,
      disclaimer: 'Care offer migration (0018) is not applied in this environment.',
      offers: [],
    };
  }

  const rows = await db.query<CareOfferRecord>(
    `SELECT * FROM referral_care_offers
     WHERE tenant_id = $1 AND referral_request_id = $2
     ORDER BY version_number DESC`,
    [principal.tenantId, referralId]
  );
  return {
    available: true,
    disclaimer:
      'Preliminary operational care offers only — never final diagnoses, prescriptions, or authoritative clinical orders.',
    offers: rows.rows,
  };
}

export async function createOrReviseCareOffer(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  referralId: string,
  input: {
    status?: 'DRAFT' | 'SUBMITTED';
    receivingDepartmentId?: string | null;
    bedReservationId?: string | null;
    availableSpecialty?: string | null;
    proposedCarePathway: string;
    preparationStatus: CareOfferPreparationStatus;
    readinessState: CareOfferReadinessState;
    operationalInstructions?: string | null;
    arrivalCoordinationNote?: string | null;
    responsibleTeam?: string | null;
    idempotencyKey?: string | null;
  }
): Promise<{ deduplicated: boolean; offer: CareOfferRecord }> {
  await ensureCareOffersTableAvailable(db);
  const nowIso = new Date().toISOString();
  const targetStatus = input.status ?? 'SUBMITTED';

  return db.withTransaction(async (tx) => {
    const hospital = await resolveHospitalForPrincipal(tx, principal);
    const rRes = await tx.query<{
      id: string;
      care_mission_id: string;
      receiving_hospital_id: string | null;
      status: string;
      tenant_id: string;
      responsible_dispatcher_id: string | null;
      created_by_user_id: string;
    }>(
      `SELECT rr.id, rr.care_mission_id, rr.receiving_hospital_id, rr.status,
              cm.tenant_id, cm.responsible_dispatcher_id, rr.created_by_user_id
       FROM referral_requests rr
       JOIN care_missions cm ON cm.id = rr.care_mission_id
       WHERE rr.id = $1${lockSuffix(tx)}`,
      [referralId]
    );
    const ref = rRes.rows[0];
    if (!ref || ref.tenant_id !== principal.tenantId) {
      throw Errors.notFound('Referral not found.');
    }
    if (ref.receiving_hospital_id !== hospital.id) {
      throw Errors.forbidden('You cannot submit a care offer for another hospital referral.');
    }
    if (['DECLINED', 'CANCELLED', 'EXPIRED', 'SUPERSEDED', 'WITHDRAWN'].includes(ref.status)) {
      throw new AppError({
        statusCode: 409,
        code: 'INVALID_REFERRAL_STATE',
        message: `Cannot author a care offer when referral is ${ref.status}.`,
      });
    }

    if (input.idempotencyKey) {
      const existing = await tx.query<CareOfferRecord>(
        `SELECT * FROM referral_care_offers
         WHERE tenant_id = $1 AND referral_request_id = $2 AND idempotency_key = $3
         LIMIT 1`,
        [principal.tenantId, referralId, input.idempotencyKey]
      );
      if (existing.rows[0]) {
        return { deduplicated: true, offer: existing.rows[0] };
      }
    }

    if (input.receivingDepartmentId) {
      const dCheck = await tx.query<{ id: string }>(
        `SELECT id FROM hospital_departments WHERE id = $1 AND hospital_id = $2 LIMIT 1`,
        [input.receivingDepartmentId, hospital.id]
      );
      if (!dCheck.rows[0]) {
        throw Errors.notFound('Department does not belong to your hospital.');
      }
    }

    // Preserve previous version immutably by marking prior SUBMITTED/ACKNOWLEDGED as REVISED
    const prevRes = await tx.query<{ id: string; version_number: number; status: CareOfferStatus }>(
      `SELECT id, version_number, status
       FROM referral_care_offers
       WHERE tenant_id = $1 AND referral_request_id = $2
       ORDER BY version_number DESC
       LIMIT 1`,
      [principal.tenantId, referralId]
    );
    const prev = prevRes.rows[0];
    const nextVersion = prev ? prev.version_number + 1 : 1;
    const isRevision = Boolean(prev);

    if (prev && (prev.status === 'SUBMITTED' || prev.status === 'ACKNOWLEDGED' || prev.status === 'DRAFT')) {
      await tx.query(
        `UPDATE referral_care_offers SET status = 'REVISED', updated_at = $2 WHERE id = $1`,
        [prev.id, nowIso]
      );
    }

    const offerId = crypto.randomUUID();
    const ins = await tx.query<CareOfferRecord>(
      `INSERT INTO referral_care_offers (
         id, tenant_id, care_mission_id, referral_request_id, hospital_id,
         receiving_department_id, bed_reservation_id, version_number, previous_offer_id,
         status, available_specialty, proposed_care_pathway, preparation_status,
         readiness_state, operational_instructions, arrival_coordination_note,
         responsible_team, is_clinical_order, authored_by_user_id, idempotency_key,
         created_at, updated_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,FALSE,$18,$19,$20,$20)
       RETURNING *`,
      [
        offerId,
        principal.tenantId,
        ref.care_mission_id,
        referralId,
        hospital.id,
        input.receivingDepartmentId ?? null,
        input.bedReservationId ?? null,
        nextVersion,
        prev?.id ?? null,
        targetStatus,
        input.availableSpecialty?.trim() || null,
        input.proposedCarePathway.trim(),
        input.preparationStatus,
        input.readinessState,
        input.operationalInstructions?.trim() || null,
        input.arrivalCoordinationNote?.trim() || null,
        input.responsibleTeam?.trim() || null,
        principal.userId,
        input.idempotencyKey ?? null,
        nowIso,
      ]
    );
    const offer = ins.rows[0]!;

    await tx.query(
      `INSERT INTO audit_events (
         tenant_id, actor_user_id, actor_role, organization_id,
         action, entity_type, entity_id, previous_state_ref, new_state_ref,
         reason, source, event_timestamp
       ) VALUES ($1,$2,$3,$4,$5,'REFERRAL_CARE_OFFER',$6,$7::jsonb,$8::jsonb,$9,'HOSPITAL_PORTAL',$10)`,
      [
        principal.tenantId,
        principal.userId,
        principal.role,
        hospital.organization_id,
        isRevision ? 'CARE_OFFER_REVISED' : 'CARE_OFFER_CREATED',
        offer.id,
        prev ? JSON.stringify({ previousOfferId: prev.id, previousVersion: prev.version_number }) : null,
        JSON.stringify({
          referralId,
          versionNumber: nextVersion,
          status: targetStatus,
          preparationStatus: offer.preparation_status,
          readinessState: offer.readiness_state,
          isClinicalOrder: false,
        }),
        `Preliminary care offer v${nextVersion} (${targetStatus}) — operational plan only.`,
        nowIso,
      ]
    );

    if (targetStatus === 'SUBMITTED') {
      await enqueueDomainEvent(tx, {
        tenantId: principal.tenantId,
        eventType: isRevision ? 'referral.care_offer.revised' : 'referral.care_offer.submitted',
        channelScope: 'MISSION',
        visibilityScope: 'CARE_TEAM',
        careMissionId: ref.care_mission_id,
        payload: {
          referralId,
          offerId: offer.id,
          hospitalId: hospital.id,
          versionNumber: nextVersion,
          preparationStatus: offer.preparation_status,
          readinessState: offer.readiness_state,
          isClinicalOrder: false,
        },
        isSimulated: false,
        occurredAt: nowIso,
      });

      const recipients = [ref.responsible_dispatcher_id ?? '', ref.created_by_user_id].filter(Boolean);
      await dispatchInAppNotifications(tx, {
        tenantId: principal.tenantId,
        careMissionId: ref.care_mission_id,
        referralRequestId: referralId,
        recipientOrganizationId: hospital.organization_id,
        recipientUserIds: recipients,
        eventType: isRevision ? 'CARE_OFFER_REVISED' : 'CARE_OFFER_SUBMITTED',
        title: `${hospital.name}: Preliminary Care Offer v${nextVersion}`,
        body: `Preparation: ${offer.preparation_status}. Readiness: ${offer.readiness_state}. Operational coordination plan only (not a clinical order).`,
        idempotencyBaseKey: `care-offer:${offer.id}`,
      });
    }

    return { deduplicated: false, offer };
  });
}

export async function acknowledgeCareOffer(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  referralId: string,
  offerId: string
): Promise<CareOfferRecord> {
  await ensureCareOffersTableAvailable(db);
  if (principal.role !== 'DISPATCHER' && principal.role !== 'ADMIN' && principal.role !== 'CLINICIAN') {
    throw Errors.forbidden('Only referring dispatchers, clinicians, or admins may acknowledge a care offer.');
  }
  const nowIso = new Date().toISOString();

  return db.withTransaction(async (tx) => {
    const upd = await tx.query<CareOfferRecord>(
      `UPDATE referral_care_offers
       SET status = 'ACKNOWLEDGED',
           acknowledged_by_user_id = $3,
           acknowledged_at = $4,
           updated_at = $4
       WHERE id = $1 AND referral_request_id = $2 AND tenant_id = $5 AND status = 'SUBMITTED'
       RETURNING *`,
      [offerId, referralId, principal.userId, nowIso, principal.tenantId]
    );
    const offer = upd.rows[0];
    if (!offer) {
      throw new AppError({
        statusCode: 409,
        code: 'INVALID_CARE_OFFER_STATE',
        message: 'Care offer not found or not in SUBMITTED state.',
      });
    }

    await enqueueDomainEvent(tx, {
      tenantId: principal.tenantId,
      eventType: 'referral.care_offer.acknowledged',
      channelScope: 'MISSION',
      visibilityScope: 'CARE_TEAM',
      careMissionId: offer.care_mission_id,
      payload: { referralId, offerId: offer.id, versionNumber: offer.version_number },
      isSimulated: false,
      occurredAt: nowIso,
    });

    const hospOrgRes = await tx.query<{ organization_id: string }>(
      `SELECT organization_id FROM hospitals WHERE id = $1 LIMIT 1`,
      [offer.hospital_id]
    );
    const hospOrgId = hospOrgRes.rows[0]?.organization_id ?? '';
    const hospStaff = hospOrgId
      ? await findHospitalStaffUserIds(tx, offer.hospital_id, hospOrgId)
      : [];
    if (hospStaff.length > 0) {
      await dispatchInAppNotifications(tx, {
        tenantId: principal.tenantId,
        careMissionId: offer.care_mission_id,
        referralRequestId: referralId,
        recipientOrganizationId: principal.organizationId ?? undefined,
        recipientUserIds: hospStaff,
        eventType: 'CARE_OFFER_ACKNOWLEDGED',
        title: `Care Offer v${offer.version_number} Acknowledged`,
        body: 'Referring care team acknowledged your preliminary operational care offer.',
        idempotencyBaseKey: `care-offer-ack:${offer.id}`,
      });
    }

    return offer;
  });
}

export async function withdrawCareOffer(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  referralId: string,
  offerId: string,
  reason: string
): Promise<CareOfferRecord> {
  await ensureCareOffersTableAvailable(db);
  const nowIso = new Date().toISOString();

  return db.withTransaction(async (tx) => {
    const hospital = await resolveHospitalForPrincipal(tx, principal);
    const upd = await tx.query<CareOfferRecord>(
      `UPDATE referral_care_offers
       SET status = 'WITHDRAWN',
           withdrawal_reason = $4,
           updated_at = $5
       WHERE id = $1 AND referral_request_id = $2 AND tenant_id = $3 AND hospital_id = $6
         AND status IN ('DRAFT', 'SUBMITTED', 'ACKNOWLEDGED')
       RETURNING *`,
      [offerId, referralId, principal.tenantId, reason.trim(), nowIso, hospital.id]
    );
    const offer = upd.rows[0];
    if (!offer) {
      throw new AppError({
        statusCode: 409,
        code: 'INVALID_CARE_OFFER_STATE',
        message: 'Care offer not found for your hospital or already closed/revised.',
      });
    }

    await tx.query(
      `INSERT INTO audit_events (
         tenant_id, actor_user_id, actor_role, organization_id,
         action, entity_type, entity_id, new_state_ref, reason, source, event_timestamp
       ) VALUES ($1,$2,$3,$4,'CARE_OFFER_WITHDRAWN','REFERRAL_CARE_OFFER',$5,$6::jsonb,$7,'HOSPITAL_PORTAL',$8)`,
      [
        principal.tenantId,
        principal.userId,
        principal.role,
        hospital.organization_id,
        offer.id,
        JSON.stringify({ referralId, versionNumber: offer.version_number, status: 'WITHDRAWN' }),
        reason.trim(),
        nowIso,
      ]
    );

    await enqueueDomainEvent(tx, {
      tenantId: principal.tenantId,
      eventType: 'referral.care_offer.withdrawn',
      channelScope: 'MISSION',
      visibilityScope: 'CARE_TEAM',
      careMissionId: offer.care_mission_id,
      payload: {
        referralId,
        offerId: offer.id,
        hospitalId: hospital.id,
        versionNumber: offer.version_number,
        reason: reason.trim(),
      },
      isSimulated: false,
      occurredAt: nowIso,
    });

    return offer;
  });
}

/**
 * Privacy-safe accepted hospital summary for authorized mission participants.
 * Patients see ONLY confirmed accepted hospital name, status, and transport coordination
 * (never internal clinician-to-clinician notes, drafts, or non-accepted rejections).
 */
export async function getAcceptedHospitalForMission(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  missionId: string
) {
  const mRes = await db.query<{
    id: string;
    mission_code: string;
    current_state: string;
    tenant_id: string;
    patient_user_id: string | null;
  }>(
    `SELECT cm.id, cm.mission_code, cm.current_state, cm.tenant_id, pp.user_id AS patient_user_id
     FROM care_missions cm
     LEFT JOIN patient_profiles pp ON pp.id = cm.patient_profile_id
     WHERE cm.id = $1`,
    [missionId]
  );
  const mission = mRes.rows[0];
  if (!mission || mission.tenant_id !== principal.tenantId) {
    throw Errors.notFound('Care Mission not found.');
  }
  if (principal.role === 'PATIENT' && mission.patient_user_id !== principal.userId) {
    throw Errors.forbidden('You may only view referral status for your own Care Mission.');
  }

  const accRes = await db.query<{
    referral_id: string;
    public_reference: string | null;
    status: string;
    hospital_id: string;
    hospital_name: string;
    facility_code: string;
    address_line: string;
    accepted_at: string;
    capacity_confirmation_state: string;
    arrival_status: string;
    receiving_instructions: string | null;
  }>(
    `SELECT rr.id AS referral_id, tok.public_reference, rr.status,
            h.id AS hospital_id, h.name AS hospital_name, h.facility_code, h.address_line,
            rr.accepted_at, rr.capacity_confirmation_state, rr.arrival_status,
            rr.receiving_instructions
     FROM referral_requests rr
     JOIN hospitals h ON h.id = rr.receiving_hospital_id
     LEFT JOIN LATERAL (
       SELECT public_reference FROM referral_tokens rt
       WHERE rt.referral_request_id = rr.id
       ORDER BY rt.created_at DESC
       LIMIT 1
     ) tok ON TRUE
     WHERE rr.care_mission_id = $1 AND rr.status IN ('ACCEPTED', 'HANDOVER_ACKNOWLEDGED')
     ORDER BY rr.accepted_at DESC
     LIMIT 1`,
    [missionId]
  );

  const accepted = accRes.rows[0] ?? null;
  if (!accepted) {
    return {
      missionId: mission.id,
      missionCode: mission.mission_code,
      missionState: mission.current_state,
      hasAcceptedHospital: false,
      acceptedHospital: null,
      note: 'No receiving hospital has explicitly accepted this referral yet.',
    };
  }

  let latestSubmittedOffer: Partial<CareOfferRecord> | null = null;
  const tblCheck = await db.query<{ exists: boolean }>(
    `SELECT EXISTS (
       SELECT 1 FROM information_schema.tables
       WHERE table_schema = current_schema() AND table_name = 'referral_care_offers'
     ) AS exists`
  );
  if (tblCheck.rows[0]?.exists) {
    const oRes = await db.query<CareOfferRecord>(
      `SELECT id, version_number, status, available_specialty, preparation_status,
              readiness_state, arrival_coordination_note, responsible_team, updated_at
       FROM referral_care_offers
       WHERE referral_request_id = $1 AND status IN ('SUBMITTED', 'ACKNOWLEDGED')
       ORDER BY version_number DESC
       LIMIT 1`,
      [accepted.referral_id]
    );
    latestSubmittedOffer = oRes.rows[0] ?? null;
  }

  if (principal.role === 'PATIENT') {
    return {
      missionId: mission.id,
      missionCode: mission.mission_code,
      missionState: mission.current_state,
      hasAcceptedHospital: true,
      acceptedHospital: {
        hospitalName: accepted.hospital_name,
        addressLine: accepted.address_line,
        referralStatus: accepted.status,
        acceptedAt: accepted.accepted_at,
        arrivalStatus: accepted.arrival_status,
        capacityStatus:
          accepted.capacity_confirmation_state === 'CONFIRMED_AVAILABLE'
            ? 'CONFIRMED'
            : 'PENDING_CONFIRMATION',
      },
      note: 'Hospital acceptance confirmed. Preliminary operational notes are restricted to the care team.',
    };
  }

  return {
    missionId: mission.id,
    missionCode: mission.mission_code,
    missionState: mission.current_state,
    hasAcceptedHospital: true,
    acceptedHospital: {
      referralId: accepted.referral_id,
      publicReference: accepted.public_reference,
      hospitalId: accepted.hospital_id,
      hospitalName: accepted.hospital_name,
      facilityCode: accepted.facility_code,
      addressLine: accepted.address_line,
      referralStatus: accepted.status,
      acceptedAt: accepted.accepted_at,
      capacityConfirmationState: accepted.capacity_confirmation_state,
      arrivalStatus: accepted.arrival_status,
      receivingInstructions: accepted.receiving_instructions,
      preliminaryCareOffer: latestSubmittedOffer,
    },
  };
}
