import type { DatabaseClient } from '../../config/database.js';
import type { AuthenticatedPrincipal } from '../../common/types/roles.js';
import { Errors } from '../../common/errors/app-error.js';

/**
 * Role-scoped database read-model queries supporting all 6 distinct dashboards.
 * Every function enforces tenant & ownership scoping in SQL — never trusting frontend filters.
 * No raw unrestricted ORM/table records are returned.
 */

// 1. PATIENT / CALLER — strictly own missions only
export async function getPatientMissionOverview(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal
) {
  const result = await db.query(
    `SELECT
       cm.mission_code,
       cm.current_state,
       cm.is_demo,
       cm.data_origin,
       (cm.mission_code = 'CM-2026-DEMO-0001') AS is_historical_sample,
       er.request_ref,
       er.reported_severity,
       loc.location_label,
       loc.landmark_description,
       loc.location_confidence,
       amb.vehicle_code AS assigned_ambulance_code,
       aa.assignment_status,
       rr.status AS referral_status,
       h.name AS accepted_hospital_name,
       rt.public_reference AS referral_token_ref,
       cm.created_at
     FROM care_missions cm
     JOIN emergency_requests er ON er.id = cm.emergency_request_id
     JOIN incident_location_records loc ON loc.id = cm.location_record_id
     LEFT JOIN ambulance_assignments aa
       ON aa.care_mission_id = cm.id
      AND aa.assignment_status IN ('OFFERED','ACCEPTED','EN_ROUTE_TO_PICKUP','AT_PICKUP','TRANSPORTING','AT_HOSPITAL','COMPLETED')
     LEFT JOIN ambulances amb ON amb.id = aa.ambulance_id
     LEFT JOIN referral_requests rr
       ON rr.care_mission_id = cm.id
      AND rr.status IN ('ACCEPTED','HANDOVER_ACKNOWLEDGED','PENDING')
     LEFT JOIN referral_recipients rrec ON rrec.referral_request_id = rr.id AND rrec.recipient_status IN ('ACCEPTED','HANDOVER_ACKNOWLEDGED')
     LEFT JOIN hospitals h ON h.id = rrec.hospital_id
     LEFT JOIN referral_tokens rt ON rt.id = rrec.referral_token_id
     WHERE cm.tenant_id = $1
       AND er.requester_user_id = $2
     ORDER BY cm.created_at DESC`,
    [principal.tenantId, principal.userId]
  );
  return result.rows;
}

// 2. DISPATCHER — tenant mission queue + recommendation/exclusion visibility
export async function getDispatcherMissionQueue(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal
) {
  if (!['DISPATCHER', 'ADMIN'].includes(principal.role)) {
    throw Errors.forbidden('Dispatcher or Admin role required to view mission queue.');
  }

  const result = await db.query(
    `SELECT
       cm.id AS mission_id,
       cm.mission_code,
       cm.current_state,
       cm.is_demo,
       cm.data_origin,
       (cm.mission_code = 'CM-2026-DEMO-0001') AS is_historical_sample,
       z.name AS service_zone_name,
       er.reported_severity,
       loc.location_label,
       loc.location_confidence,
       loc.is_rural_area,
       rec.eligible_count,
       rec.excluded_count,
       rec.has_no_eligible_resource,
       rec.escalation_required,
       amb.vehicle_code AS active_ambulance_code,
       aa.assignment_status,
       aa.is_override,
       (SELECT COUNT(*)::int FROM referral_requests rr WHERE rr.care_mission_id = cm.id) AS referral_attempts,
       cm.created_at
     FROM care_missions cm
     JOIN emergency_requests er ON er.id = cm.emergency_request_id
     JOIN incident_location_records loc ON loc.id = cm.location_record_id
     JOIN ambulance_service_zones z ON z.id = cm.service_zone_id
     LEFT JOIN LATERAL (
       SELECT eligible_count, excluded_count, has_no_eligible_resource, escalation_required
       FROM ambulance_recommendations ar
       WHERE ar.care_mission_id = cm.id
       ORDER BY ar.evaluated_at DESC
       LIMIT 1
     ) rec ON TRUE
     LEFT JOIN LATERAL (
       SELECT ambulance_id, assignment_status, is_override
       FROM ambulance_assignments a
       WHERE a.care_mission_id = cm.id
       ORDER BY a.assigned_at DESC
       LIMIT 1
     ) aa ON TRUE
     LEFT JOIN ambulances amb ON amb.id = aa.ambulance_id
     WHERE cm.tenant_id = $1
     ORDER BY (cm.current_state = 'CLOSED') ASC,
              (cm.mission_code = 'CM-2026-DEMO-0001') ASC,
              cm.created_at DESC`,
    [principal.tenantId]
  );
  return result.rows;
}

// 3. AMBULANCE / CREW — strictly assignments belonging to crew member's ambulance
export async function getCrewActiveAssignments(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal
) {
  if (!['AMBULANCE_CREW', 'ADMIN'].includes(principal.role)) {
    throw Errors.forbidden('Ambulance Crew or Admin role required.');
  }

  const result = await db.query(
    `SELECT
       cm.mission_code,
       cm.is_demo,
       cm.data_origin,
       (cm.mission_code = 'CM-2026-DEMO-0001') AS is_historical_sample,
       amb.vehicle_code,
       amb.operational_status AS vehicle_status,
       amb.readiness_state,
       ao.operator_name,
       aa.assignment_status,
       aa.decline_reason_code,
       loc.location_label,
       loc.landmark_description,
       loc.location_confidence,
       aa.assigned_at
     FROM crew_members cm_user
     JOIN ambulance_crews ac ON ac.id = cm_user.crew_id
     JOIN ambulances amb ON amb.id = ac.ambulance_id
     JOIN ambulance_operators ao ON ao.id = amb.operator_id
     JOIN ambulance_assignments aa ON aa.ambulance_id = amb.id
     JOIN care_missions cm ON cm.id = aa.care_mission_id
     JOIN incident_location_records loc ON loc.id = cm.location_record_id
     WHERE cm.tenant_id = $1
       AND cm_user.user_id = $2
     ORDER BY aa.assigned_at DESC`,
    [principal.tenantId, principal.userId]
  );
  return result.rows;
}

// 4. HOSPITAL — strictly referrals addressed to staff member's own hospital
export async function getHospitalIncomingReferrals(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal
) {
  if (!['HOSPITAL', 'ADMIN'].includes(principal.role)) {
    throw Errors.forbidden('Hospital or Admin role required.');
  }

  const result = await db.query(
    `SELECT
       h.facility_code,
       h.name AS hospital_name,
       cm.mission_code,
       cm.is_demo,
       cm.data_origin,
       (cm.mission_code = 'CM-2026-DEMO-0001') AS is_historical_sample,
       rr.attempt_sequence,
       rr.status AS referral_status,
       rr.current_packet_version,
       rr.required_capability_code,
       rt.public_reference AS token_reference,
       rt.version_number AS token_version,
       rt.expires_at AS token_expires_at,
       rrec.recipient_status,
       rd.decision AS latest_decision,
       rd.decline_reason_code,
       rd.acknowledged_version_number
     FROM hospital_staff hs
     JOIN hospitals h ON h.id = hs.hospital_id
     JOIN referral_recipients rrec ON rrec.hospital_id = h.id
     JOIN referral_requests rr ON rr.id = rrec.referral_request_id
     JOIN referral_tokens rt ON rt.id = rrec.referral_token_id
     JOIN care_missions cm ON cm.id = rr.care_mission_id
     LEFT JOIN LATERAL (
       SELECT decision, decline_reason_code, acknowledged_version_number
       FROM referral_decisions d
       WHERE d.referral_request_id = rr.id AND d.hospital_id = h.id
       ORDER BY d.decided_at DESC
       LIMIT 1
     ) rd ON TRUE
     WHERE h.tenant_id = $1
       AND hs.user_id = $2
     ORDER BY rr.created_at DESC`,
    [principal.tenantId, principal.userId]
  );
  return result.rows;
}

// 5. CLINICIAN / REFERRAL AUTHOR — strictly clinician's authored / reviewable packets
export async function getClinicianReferralWorkspace(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal
) {
  if (!['CLINICIAN', 'ADMIN'].includes(principal.role)) {
    throw Errors.forbidden('Clinician or Admin role required.');
  }

  const result = await db.query(
    `SELECT
       cm.mission_code,
       cm.is_demo,
       cm.data_origin,
       (cm.mission_code = 'CM-2026-DEMO-0001') AS is_historical_sample,
       rr.attempt_sequence,
       rr.status AS referral_status,
       rpv.version_number,
       rpv.information_provenance,
       rpv.change_reason,
       rpv.requires_reacknowledgement,
       rar.authorship_role,
       rrr.review_outcome,
       rpv.created_at
     FROM clinician_profiles cp
     JOIN referral_authorship_records rar ON rar.clinician_id = cp.id
     JOIN referral_packet_versions rpv ON rpv.id = rar.referral_packet_version_id
     JOIN referral_packets rp ON rp.id = rpv.referral_packet_id
     JOIN referral_requests rr ON rr.id = rp.referral_request_id
     JOIN care_missions cm ON cm.id = rr.care_mission_id
     LEFT JOIN LATERAL (
       SELECT review_outcome
       FROM referral_review_records rv
       WHERE rv.referral_packet_version_id = rpv.id
       ORDER BY rv.reviewed_at DESC
       LIMIT 1
     ) rrr ON TRUE
     WHERE cp.tenant_id = $1
       AND cp.user_id = $2
     ORDER BY rpv.created_at DESC`,
    [principal.tenantId, principal.userId]
  );
  return result.rows;
}

// 6. ADMINISTRATOR — tenant oversight summary
export async function getAdminOperationsOverview(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal
) {
  if (principal.role !== 'ADMIN') {
    throw Errors.forbidden('Administrator role required.');
  }

  const counts = await db.query<{
    organizations: string;
    ambulances: string;
    hospitals: string;
    missions: string;
    evidence_records: string;
    decline_flags: string;
    audit_events: string;
  }>(
    `SELECT
       (SELECT COUNT(*)::text FROM organizations WHERE tenant_id = $1) AS organizations,
       (SELECT COUNT(*)::text FROM ambulances WHERE tenant_id = $1) AS ambulances,
       (SELECT COUNT(*)::text FROM hospitals WHERE tenant_id = $1) AS hospitals,
       (SELECT COUNT(*)::text FROM care_missions WHERE tenant_id = $1) AS missions,
       (SELECT COUNT(*)::text FROM resource_evidence WHERE tenant_id = $1) AS evidence_records,
       (SELECT COUNT(*)::text FROM provider_decline_reviews WHERE tenant_id = $1 AND admin_review_state = 'FLAGGED_FOR_REVIEW') AS decline_flags,
       (SELECT COUNT(*)::text FROM audit_events WHERE tenant_id = $1) AS audit_events`,
    [principal.tenantId]
  );

  const row = counts.rows[0];
  return {
    organizations: Number(row?.organizations ?? 0),
    ambulances: Number(row?.ambulances ?? 0),
    hospitals: Number(row?.hospitals ?? 0),
    missions: Number(row?.missions ?? 0),
    evidenceRecords: Number(row?.evidence_records ?? 0),
    pendingDeclineFlags: Number(row?.decline_flags ?? 0),
    auditEvents: Number(row?.audit_events ?? 0),
  };
}
