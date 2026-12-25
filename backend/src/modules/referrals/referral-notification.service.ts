import type { DatabaseClient } from '../../config/database.js';

export interface NotificationDispatchInput {
  tenantId: string;
  careMissionId: string;
  referralRequestId?: string;
  recipientOrganizationId?: string;
  recipientUserIds: string[];
  eventType: string;
  title: string;
  body: string;
  idempotencyBaseKey: string;
}

/**
 * Reuses existing `notification_records`, `event_delivery_records`, and
 * `referral_notifications` tables for idempotent IN_APP closed-loop notifications.
 *
 * Explicitly does NOT claim external SMS/email/push delivery — external channels
 * are not connected in this prototype.
 */
export async function dispatchInAppNotifications(
  tx: DatabaseClient,
  input: NotificationDispatchInput
): Promise<{ createdCount: number; deduplicatedCount: number }> {
  const uniqueRecipients = Array.from(new Set(input.recipientUserIds.filter(Boolean)));
  let createdCount = 0;
  let deduplicatedCount = 0;

  if (input.referralRequestId && input.recipientOrganizationId) {
    await tx.query(
      `INSERT INTO referral_notifications (
         referral_request_id, recipient_organization_id, event_kind, message
       ) VALUES ($1,$2,$3,$4)`,
      [input.referralRequestId, input.recipientOrganizationId, input.eventType, input.title]
    );
  }

  for (const userId of uniqueRecipients) {
    const idemKey = `${input.idempotencyBaseKey}:${userId}`;
    const ins = await tx.query<{ id: string }>(
      `INSERT INTO notification_records (
         tenant_id, recipient_user_id, care_mission_id,
         channel, event_type, title, body, is_read, idempotency_key
       ) VALUES ($1,$2,$3,'IN_APP',$4,$5,$6,FALSE,$7)
       ON CONFLICT (tenant_id, recipient_user_id, idempotency_key)
         WHERE idempotency_key IS NOT NULL
         DO NOTHING
       RETURNING id`,
      [
        input.tenantId,
        userId,
        input.careMissionId,
        input.eventType,
        input.title,
        input.body,
        idemKey,
      ]
    );

    if (ins.rows[0]?.id) {
      createdCount += 1;
      await tx.query(
        `INSERT INTO event_delivery_records (
           notification_id, delivery_channel, delivery_status, attempt_count
         ) VALUES ($1,'IN_APP','DELIVERED',1)`,
        [ins.rows[0].id]
      );
    } else {
      deduplicatedCount += 1;
    }
  }

  return { createdCount, deduplicatedCount };
}

export async function findHospitalStaffUserIds(
  tx: DatabaseClient,
  hospitalId: string,
  organizationId: string
): Promise<string[]> {
  const res = await tx.query<{ user_id: string }>(
    `SELECT DISTINCT u.id AS user_id
     FROM users u
     LEFT JOIN hospital_staff hs ON hs.user_id = u.id AND hs.hospital_id = $1 AND hs.status = 'ACTIVE'
     LEFT JOIN organization_memberships om ON om.user_id = u.id AND om.organization_id = $2 AND om.membership_status = 'ACTIVE'
     WHERE u.status = 'ACTIVE'
       AND (hs.user_id IS NOT NULL OR om.user_id IS NOT NULL)`,
    [hospitalId, organizationId]
  );
  return res.rows.map((r) => r.user_id);
}

export async function findAssignedAmbulanceCrewUserIds(
  tx: DatabaseClient,
  careMissionId: string
): Promise<string[]> {
  const res = await tx.query<{ user_id: string }>(
    `SELECT DISTINCT cm.user_id
     FROM ambulance_assignments aa
     JOIN ambulance_crews ac ON ac.ambulance_id = aa.ambulance_id AND ac.is_active = TRUE
     JOIN crew_members cm ON cm.crew_id = ac.id AND cm.status = 'ACTIVE'
     WHERE aa.care_mission_id = $1
       AND aa.assignment_status IN ('OFFERED', 'ACCEPTED', 'EN_ROUTE_TO_PICKUP', 'AT_PICKUP', 'TRANSPORTING', 'AT_HOSPITAL')
       AND cm.user_id IS NOT NULL`,
    [careMissionId]
  );
  return res.rows.map((r) => r.user_id);
}
