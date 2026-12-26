import crypto from 'node:crypto';
import type { DatabaseClient } from '../../config/database.js';
import { AppError, Errors } from '../../common/errors/app-error.js';
import type { AuthenticatedPrincipal } from '../../common/types/roles.js';
import { generateOpaqueToken, hashOpaqueToken } from '../auth/auth.tokens.js';
import { dispatchInAppNotifications } from '../referrals/referral-notification.service.js';
import { missionOutboxBus, type OutboxBroadcast } from './mission.outbox.js';
import { validateMissionTransition, type MissionState } from './mission.state-machine.js';

function generateMissionCode(): string {
  const year = new Date().getUTCFullYear();
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `CM-${year}-SYN-${suffix}`;
}

export interface MissionRow {
  id: string;
  tenant_id: string;
  mission_code: string;
  emergency_request_id: string;
  patient_profile_id: string | null;
  location_record_id: string;
  service_zone_id: string;
  source: string;
  jurisdiction_code: string;
  current_state: MissionState;
  created_by_user_id: string | null;
  responsible_dispatcher_id: string | null;
  current_version_number: number;
  callback_reference: string | null;
  duplicate_review_status: string;
  data_origin: string;
  created_at: string;
  updated_at: string;
}

function assertMissionReadAccess(
  principal: AuthenticatedPrincipal,
  mission: MissionRow & {
    requester_user_id?: string | null;
    has_participant?: boolean;
    has_clinician_referral_access?: boolean;
  }
): void {
  if (mission.tenant_id !== principal.tenantId) {
    throw Errors.forbidden('Mission belongs to a different tenant.');
  }

  if (principal.role === 'PATIENT') {
    if (mission.requester_user_id !== principal.userId) {
      throw Errors.forbidden('You can only access your own Care Missions.');
    }
    return;
  }

  if (principal.role === 'DISPATCHER') {
    if (
      principal.jurisdictionCodes.length > 0 &&
      !principal.jurisdictionCodes.includes(mission.jurisdiction_code)
    ) {
      throw Errors.forbidden('Mission is outside your authorized jurisdiction.');
    }
    return;
  }

  if (principal.role === 'ADMIN') {
    // Platform admin may inspect operational metadata; clinical referral content remains separately gated.
    return;
  }

  if (
    principal.role === 'CLINICIAN' &&
    (mission.has_participant || mission.has_clinician_referral_access)
  ) {
    return;
  }

  if (!mission.has_participant) {
    throw Errors.forbidden('You are not an authorized participant on this Care Mission.');
  }
}

async function loadMissionWithAccess(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  missionId: string
): Promise<
  MissionRow & {
    requester_user_id: string | null;
    has_participant: boolean;
    has_clinician_referral_access: boolean;
  }
> {
  const clinicianOrgIds =
    principal.role === 'CLINICIAN'
      ? Array.from(
          new Set(
            [
              principal.organizationId ?? null,
              ...principal.memberships
                .filter((m) => m.workspaceType === 'CLINICIAN')
                .map((m) => m.organizationId),
            ].filter((id): id is string => Boolean(id))
          )
        )
      : [];

  const res = await db.query<
    MissionRow & {
      requester_user_id: string | null;
      has_participant: boolean;
      has_clinician_referral_access: boolean;
    }
  >(
    `SELECT cm.*,
            er.requester_user_id,
            EXISTS (
              SELECT 1 FROM mission_participants mp
              WHERE mp.care_mission_id = cm.id
                AND (mp.user_id = $2 OR ($3::uuid IS NOT NULL AND mp.organization_id = $3::uuid))
            ) AS has_participant,
            EXISTS (
              SELECT 1 FROM referral_requests rr
              LEFT JOIN hospitals rh ON rh.id = rr.receiving_hospital_id
              WHERE rr.care_mission_id = cm.id
                AND cm.tenant_id = $4
                AND (
                  rr.created_by_user_id = $2
                  OR (cardinality($5::uuid[]) > 0 AND rr.sending_organization_id = ANY($5::uuid[]))
                  OR (cardinality($5::uuid[]) > 0 AND rh.organization_id = ANY($5::uuid[]))
                )
            ) AS has_clinician_referral_access
     FROM care_missions cm
     JOIN emergency_requests er ON er.id = cm.emergency_request_id
     WHERE cm.id = $1`,
    [missionId, principal.userId, principal.organizationId ?? null, principal.tenantId, clinicianOrgIds]
  );

  const mission = res.rows[0];
  if (!mission) {
    throw Errors.notFound('Care Mission not found.');
  }
  assertMissionReadAccess(principal, mission);
  return mission;
}

export async function createCareMission(
  db: DatabaseClient,
  input: {
    tenantId: string;
    actorUserId: string | null;
    actorRole: string;
    actorOrgId?: string | null;
    categoryCode: string;
    jurisdictionCode: string;
    source: string;
    callbackReference?: string;
    operationalNotes?: string;
    eventTime?: string;
    idempotencyKey?: string;
    location: {
      locationLabel: string;
      villageOrLocality?: string;
      landmarkDescription: string;
      addressLine?: string;
      latitude?: number | null;
      longitude?: number | null;
      coordinateAccuracyMeters?: number | null;
      locationConfidence?: 'HIGH' | 'MEDIUM' | 'LOW' | 'NONE';
      locationSource?: 'DEVICE_GPS' | 'CALLER_PIN' | 'LANDMARK_ONLY' | 'DISPATCHER_ENTRY' | 'SIMULATION';
      isRuralArea?: boolean;
    };
  }
) {
  const occurredAt = input.eventTime ?? new Date().toISOString();

  // Check tenant-wide idempotency key to prevent duplicate missions on retried intake
  if (input.idempotencyKey) {
    const existing = await db.query<{ result_entity_id: string | null }>(
      `SELECT result_entity_id FROM event_idempotency_records
       WHERE tenant_id = $1 AND idempotency_key = $2`,
      [input.tenantId, input.idempotencyKey]
    );
    if (existing.rows[0]?.result_entity_id) {
      const m = await db.query<MissionRow>(
        `SELECT * FROM care_missions WHERE id = $1`,
        [existing.rows[0].result_entity_id]
      );
      if (m.rows[0]) {
        return {
          deduplicated: true,
          mission: m.rows[0],
          duplicateSignals: [],
        };
      }
    }
  }

  const outboxToPublish: OutboxBroadcast[] = [];

  const created = await db.withTransaction(async (tx) => {
    const catRes = await tx.query<{ id: string }>(
      `SELECT id FROM incident_categories WHERE code = $1 AND is_active = TRUE`,
      [input.categoryCode]
    );
    if (!catRes.rows[0]) {
      throw Errors.badRequest(`Unknown incident category: ${input.categoryCode}`);
    }
    const categoryId = catRes.rows[0].id;

    // Resolve default service zone for tenant/jurisdiction
    const zoneRes = await tx.query<{ id: string }>(
      `SELECT id FROM ambulance_service_zones
       WHERE tenant_id = $1 AND jurisdiction_code = $2
       ORDER BY created_at ASC LIMIT 1`,
      [input.tenantId, input.jurisdictionCode]
    );
    if (!zoneRes.rows[0]) {
      throw Errors.badRequest(
        `No service zone configured for jurisdiction ${input.jurisdictionCode}.`
      );
    }
    const zoneId = zoneRes.rows[0].id;

    // Determine location confidence honestly (never invent GPS coordinates!)
    const hasCoords = input.location.latitude != null && input.location.longitude != null;
    const locConfidence = input.location.locationConfidence ?? (hasCoords ? 'MEDIUM' : 'NONE');
    const locSource = input.location.locationSource ?? (hasCoords ? 'CALLER_PIN' : 'LANDMARK_ONLY');

    const locRes = await tx.query<{ id: string }>(
      `INSERT INTO incident_location_records (
         tenant_id, location_label, village_or_locality, landmark_description,
         address_line, jurisdiction_code, latitude, longitude, coordinate_accuracy_meters,
         location_confidence, location_source, is_rural_area, captured_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
       RETURNING id`,
      [
        input.tenantId,
        input.location.locationLabel,
        input.location.villageOrLocality ?? null,
        input.location.landmarkDescription,
        input.location.addressLine ?? null,
        input.jurisdictionCode,
        input.location.latitude ?? null,
        input.location.longitude ?? null,
        input.location.coordinateAccuracyMeters ?? null,
        locConfidence,
        locSource,
        input.location.isRuralArea ?? !hasCoords,
        occurredAt,
      ]
    );
    const locationId = locRes.rows[0]!.id;

    // Optional link to patient_profiles if authenticated requester owns one
    let patientProfileId: string | null = null;
    if (input.actorUserId) {
      const pp = await tx.query<{ id: string }>(
        `SELECT id FROM patient_profiles WHERE user_id = $1 AND tenant_id = $2`,
        [input.actorUserId, input.tenantId]
      );
      patientProfileId = pp.rows[0]?.id ?? null;
    }

    const missionCode = generateMissionCode();
    const requestRef = `REQ-${missionCode}`;

    const reqRes = await tx.query<{ id: string }>(
      `INSERT INTO emergency_requests (
         tenant_id, request_ref, requester_user_id, patient_profile_id,
         incident_category_id, location_record_id, request_source,
         reported_severity, severity_source, request_status, callback_reference,
         operational_notes, is_demo, data_origin, requested_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,'UNSPECIFIED','CALLER_REPORTED','LINKED_TO_MISSION',$8,$9,TRUE,'simulation',$10)
       RETURNING id`,
      [
        input.tenantId,
        requestRef,
        input.actorUserId,
        patientProfileId,
        categoryId,
        locationId,
        input.source,
        input.callbackReference ?? null,
        input.operationalNotes ?? null,
        occurredAt,
      ]
    );
    const emergencyRequestId = reqRes.rows[0]!.id;

    const missionRes = await tx.query<MissionRow>(
      `INSERT INTO care_missions (
         tenant_id, mission_code, emergency_request_id, patient_profile_id,
         location_record_id, service_zone_id, source, jurisdiction_code,
         current_state, created_by_user_id, callback_reference,
         current_version_number, data_origin, is_demo, created_at, updated_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'RECEIVED',$9,$10,1,'simulation',TRUE,$11,$11)
       RETURNING *`,
      [
        input.tenantId,
        missionCode,
        emergencyRequestId,
        patientProfileId,
        locationId,
        zoneId,
        input.source,
        input.jurisdictionCode,
        input.actorUserId,
        input.callbackReference ?? null,
        occurredAt,
      ]
    );
    const mission = missionRes.rows[0]!;

    // Duplicate-signal detection (flag for human review — NEVER auto-merge or suppress!)
    const windowStart = new Date(new Date(occurredAt).getTime() - 30 * 60_000).toISOString();
    const candidateDupes = await tx.query<{
      id: string;
      mission_code: string;
      location_label: string;
      callback_reference: string | null;
      category_code: string;
    }>(
      `SELECT cm.id, cm.mission_code, loc.location_label, cm.callback_reference, ic.code AS category_code
       FROM care_missions cm
       JOIN incident_location_records loc ON loc.id = cm.location_record_id
       JOIN emergency_requests er ON er.id = cm.emergency_request_id
       JOIN incident_categories ic ON ic.id = er.incident_category_id
       WHERE cm.tenant_id = $1
         AND cm.id <> $2
         AND cm.created_at >= $3
         AND cm.current_state NOT IN ('CLOSED', 'CANCELLED')`,
      [input.tenantId, mission.id, windowStart]
    );

    const detectedSignals: Array<{ candidateMissionCode: string; matchedSignals: string[] }> = [];
    for (const cand of candidateDupes.rows) {
      const matched: string[] = [];
      if (
        input.callbackReference &&
        cand.callback_reference &&
        input.callbackReference === cand.callback_reference
      ) {
        matched.push('SAME_CALLBACK_REFERENCE');
      }
      if (
        cand.location_label.toLowerCase() === input.location.locationLabel.toLowerCase()
      ) {
        matched.push('SIMILAR_LOCATION');
      }
      if (cand.category_code === input.categoryCode && matched.length > 0) {
        matched.push('SIMILAR_CATEGORY');
      }

      if (matched.length > 0) {
        await tx.query(
          `INSERT INTO mission_duplicate_signals (
             tenant_id, care_mission_id, candidate_mission_id,
             matched_signals, detection_evidence
           ) VALUES ($1,$2,$3,$4,$5::jsonb)
           ON CONFLICT (care_mission_id, candidate_mission_id) DO NOTHING`,
          [
            input.tenantId,
            mission.id,
            cand.id,
            matched,
            JSON.stringify({ candidateMissionCode: cand.mission_code }),
          ]
        );
        detectedSignals.push({ candidateMissionCode: cand.mission_code, matchedSignals: matched });
      }
    }

    if (detectedSignals.length > 0) {
      await tx.query(
        `UPDATE care_missions SET duplicate_review_status = 'FLAGGED' WHERE id = $1`,
        [mission.id]
      );
      mission.duplicate_review_status = 'FLAGGED';
    }

    // Record incomplete-location exception honestly if GPS is absent
    if (!hasCoords) {
      await tx.query(
        `INSERT INTO mission_exceptions (
           care_mission_id, tenant_id, exception_type, severity, status,
           summary, detail, raised_by_user_id
         ) VALUES ($1,$2,'INCOMPLETE_LOCATION','WARNING','OPEN',
                   'GPS coordinates unavailable; relying on caller-provided landmark.',
                   $3::jsonb, $4)`,
        [
          mission.id,
          input.tenantId,
          JSON.stringify({ locationConfidence: locConfidence, locationSource: locSource }),
          input.actorUserId,
        ]
      );
    }

    // Append initial mission_created event & status history
    const evRes = await tx.query<{ id: string }>(
      `INSERT INTO mission_events (
         care_mission_id, tenant_id, event_type, actor_user_id, actor_role,
         organization_id, source, idempotency_key, schema_version, reason,
         visibility_scope, event_occurred_at
       ) VALUES ($1,$2,'mission_created',$3,$4,$5,$6,$7,1,'Initial emergency coordination intake received.','PUBLIC_STATUS',$8)
       RETURNING id`,
      [
        mission.id,
        input.tenantId,
        input.actorUserId,
        input.actorRole,
        input.actorOrgId ?? null,
        input.source,
        input.idempotencyKey ?? null,
        occurredAt,
      ]
    );
    const createdEventId = evRes.rows[0]!.id;

    await tx.query(
      `INSERT INTO mission_status_history (care_mission_id, previous_state, new_state, changed_by_user_id, reason, changed_at)
       VALUES ($1, NULL, 'RECEIVED', $2, 'Initial mission creation', $3)`,
      [mission.id, input.actorUserId, occurredAt]
    );

    // Transactional outbox record for SSE subscribers
    await tx.query(
      `INSERT INTO mission_outbox_events (tenant_id, care_mission_id, mission_event_id, event_type, visibility_scope, payload)
       VALUES ($1,$2,$3,'mission_created','PUBLIC_STATUS',$4::jsonb)`,
      [input.tenantId, mission.id, createdEventId, JSON.stringify({ missionCode: mission.mission_code })]
    );

    outboxToPublish.push({
      tenantId: input.tenantId,
      missionId: mission.id,
      eventId: createdEventId,
      eventType: 'mission_created',
      visibilityScope: 'PUBLIC_STATUS',
      occurredAt,
    });

    // Save tenant idempotency record
    if (input.idempotencyKey) {
      await tx.query(
        `INSERT INTO event_idempotency_records (tenant_id, idempotency_key, event_scope, result_entity_type, result_entity_id)
         VALUES ($1,$2,'CARE_MISSION_CREATE','care_mission',$3)`,
        [input.tenantId, input.idempotencyKey, mission.id]
      );
    }

    // Issue revocable, time-limited public status access token (hashed only!)
    const rawPublicToken = `lg_pub_${generateOpaqueToken(24)}`;
    const tokenHash = hashOpaqueToken(rawPublicToken);
    const tokenExpiresAt = new Date(Date.now() + 24 * 3_600_000).toISOString();
    await tx.query(
      `INSERT INTO mission_public_access_tokens (care_mission_id, token_hash, scope, expires_at)
       VALUES ($1,$2,'PUBLIC_STATUS_ONLY',$3)`,
      [mission.id, tokenHash, tokenExpiresAt]
    );

    // Notify active dispatchers in-app (no sensitive patient PII!)
    const dispRes = await tx.query<{ id: string }>(
      `SELECT DISTINCT u.id
       FROM users u
       JOIN user_roles ur ON ur.user_id = u.id
       JOIN roles r ON r.id = ur.role_id
       WHERE u.tenant_id = $1 AND u.status = 'ACTIVE' AND r.code = 'DISPATCHER'`,
      [input.tenantId]
    );
    if (dispRes.rows.length > 0) {
      await dispatchInAppNotifications(tx, {
        tenantId: input.tenantId,
        careMissionId: mission.id,
        recipientUserIds: dispRes.rows.map((r) => r.id),
        eventType: 'MISSION_INTAKE_RECEIVED',
        title: `New Emergency Intake ${mission.mission_code}`,
        body: `Category: ${input.categoryCode} · Source: ${input.source} · Landmark: ${input.location.locationLabel}`,
        idempotencyBaseKey: `intake:${mission.id}`,
      });
    }

    // Audit log
    await tx.query(
      `INSERT INTO audit_events (tenant_id, actor_user_id, actor_role, organization_id, action, entity_type, entity_id, reason, source, event_timestamp)
       VALUES ($1,$2,$3,$4,'CARE_MISSION_CREATED','care_missions',$5,'Zero-friction intake created mission.','MISSIONS_API',$6)`,
      [input.tenantId, input.actorUserId, input.actorRole, input.actorOrgId ?? null, mission.id, occurredAt]
    );

    return {
      deduplicated: false,
      mission,
      publicStatusToken: rawPublicToken,
      publicStatusExpiresAt: tokenExpiresAt,
      duplicateSignals: detectedSignals,
    };
  });

  for (const evt of outboxToPublish) {
    missionOutboxBus.publish(evt);
  }

  return created;
}

export async function listAccessibleMissions(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  options?: { limit?: number; offset?: number; state?: string }
) {
  const limit = Math.min(Math.max(options?.limit ?? 25, 1), 100);
  const offset = Math.max(options?.offset ?? 0, 0);

  if (principal.role === 'PATIENT') {
    const res = await db.query(
      `SELECT cm.id, cm.mission_code, cm.current_state, cm.jurisdiction_code,
              cm.current_version_number, loc.location_label, loc.landmark_description,
              loc.location_confidence, cm.created_at, cm.updated_at
       FROM care_missions cm
       JOIN emergency_requests er ON er.id = cm.emergency_request_id
       JOIN incident_location_records loc ON loc.id = cm.location_record_id
       WHERE cm.tenant_id = $1 AND er.requester_user_id = $2
         AND ($3::text IS NULL OR cm.current_state = $3)
       ORDER BY cm.created_at DESC
       LIMIT $4 OFFSET $5`,
      [principal.tenantId, principal.userId, options?.state ?? null, limit, offset]
    );
    return res.rows;
  }

  if (principal.role === 'DISPATCHER' || principal.role === 'ADMIN') {
    const res = await db.query(
      `SELECT cm.id, cm.mission_code, cm.current_state, cm.jurisdiction_code,
              cm.source, cm.duplicate_review_status, cm.current_version_number,
              loc.location_label, loc.location_confidence, loc.is_rural_area,
              cm.created_at, cm.updated_at
       FROM care_missions cm
       JOIN incident_location_records loc ON loc.id = cm.location_record_id
       WHERE cm.tenant_id = $1
         AND ($2::text IS NULL OR cm.current_state = $2)
         AND (cardinality($3::text[]) = 0 OR cm.jurisdiction_code = ANY($3::text[]))
       ORDER BY cm.created_at DESC
       LIMIT $4 OFFSET $5`,
      [
        principal.tenantId,
        options?.state ?? null,
        principal.role === 'DISPATCHER' ? principal.jurisdictionCodes : [],
        limit,
        offset,
      ]
    );
    return res.rows;
  }

  // Crew / Hospital / Clinician -> strictly participant missions
  const res = await db.query(
    `SELECT DISTINCT cm.id, cm.mission_code, cm.current_state, cm.jurisdiction_code,
            cm.current_version_number, loc.location_label, loc.location_confidence,
            cm.created_at, cm.updated_at
     FROM care_missions cm
     JOIN incident_location_records loc ON loc.id = cm.location_record_id
     JOIN mission_participants mp ON mp.care_mission_id = cm.id
     WHERE cm.tenant_id = $1
       AND (mp.user_id = $2 OR ($3::uuid IS NOT NULL AND mp.organization_id = $3::uuid))
       AND ($4::text IS NULL OR cm.current_state = $4)
     ORDER BY cm.created_at DESC
     LIMIT $5 OFFSET $6`,
    [
      principal.tenantId,
      principal.userId,
      principal.organizationId ?? null,
      options?.state ?? null,
      limit,
      offset,
    ]
  );
  return res.rows;
}

export async function getMissionDetail(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  missionId: string
) {
  const mission = await loadMissionWithAccess(db, principal, missionId);

  const locRes = await db.query(
    `SELECT location_label, village_or_locality, landmark_description,
            address_line, latitude, longitude, coordinate_accuracy_meters,
            location_confidence, location_source, is_rural_area, captured_at
     FROM incident_location_records WHERE id = $1`,
    [mission.location_record_id]
  );

  // Explicit field minimization for patients (no internal duplicate/audit/scoring exposure!)
  if (principal.role === 'PATIENT') {
    return {
      id: mission.id,
      missionCode: mission.mission_code,
      currentState: mission.current_state,
      location: locRes.rows[0] ?? null,
      createdAt: mission.created_at,
      updatedAt: mission.updated_at,
    };
  }

  const [exceptionsRes, assignmentsRes, referralsRes, duplicatesRes] = await Promise.all([
    db.query(
      `SELECT id, exception_type, severity, status, summary, raised_at
       FROM mission_exceptions WHERE care_mission_id = $1 ORDER BY raised_at DESC`,
      [missionId]
    ),
    db.query(
      `SELECT id, ambulance_id, assignment_status, is_override, decline_reason_code, assigned_at
       FROM ambulance_assignments WHERE care_mission_id = $1 ORDER BY assigned_at DESC`,
      [missionId]
    ),
    db.query(
      `SELECT id, attempt_sequence, status, current_packet_version, required_capability_code, created_at
       FROM referral_requests WHERE care_mission_id = $1 ORDER BY attempt_sequence ASC`,
      [missionId]
    ),
    db.query(
      `SELECT id, candidate_mission_id, matched_signals, review_status, detected_at
       FROM mission_duplicate_signals WHERE care_mission_id = $1 ORDER BY detected_at DESC`,
      [missionId]
    ),
  ]);

  return {
    id: mission.id,
    missionCode: mission.mission_code,
    currentState: mission.current_state,
    versionNumber: mission.current_version_number,
    jurisdictionCode: mission.jurisdiction_code,
    source: mission.source,
    duplicateReviewStatus: mission.duplicate_review_status,
    location: locRes.rows[0] ?? null,
    assignments: assignmentsRes.rows,
    referrals: referralsRes.rows,
    exceptions: exceptionsRes.rows,
    duplicateSignals: duplicatesRes.rows,
    createdAt: mission.created_at,
    updatedAt: mission.updated_at,
  };
}

export async function transitionMission(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  missionId: string,
  input: {
    nextState: MissionState;
    expectedVersion: number;
    reason?: string;
    closureEvidenceRef?: string;
    authorizedExceptionReason?: string;
    eventTime?: string;
    idempotencyKey?: string;
  }
) {
  await loadMissionWithAccess(db, principal, missionId);
  const occurredAt = input.eventTime ?? new Date().toISOString();
  let publishedEvent: OutboxBroadcast | null = null;

  // Idempotency shortcut for retried transition requests
  if (input.idempotencyKey) {
    const existing = await db.query<{
      id: string;
      care_mission_id: string;
      previous_state: string | null;
      new_state: string | null;
    }>(
      `SELECT id, care_mission_id, previous_state, new_state
       FROM mission_events
       WHERE care_mission_id = $1 AND idempotency_key = $2`,
      [missionId, input.idempotencyKey]
    );
    if (existing.rows[0]) {
      const mNow = await db.query<MissionRow>(`SELECT * FROM care_missions WHERE id = $1`, [missionId]);
      return {
        deduplicated: true,
        missionId,
        missionCode: mNow.rows[0]?.mission_code ?? '',
        previousState: existing.rows[0].previous_state,
        currentState: mNow.rows[0]?.current_state ?? input.nextState,
        versionNumber: mNow.rows[0]?.current_version_number ?? input.expectedVersion,
        eventId: existing.rows[0].id,
      };
    }
  }

  // Additional resource ownership checks for AMBULANCE_CREW & HOSPITAL roles
  if (principal.role === 'AMBULANCE_CREW') {
    const crewCheck = await db.query(
      `SELECT 1 FROM ambulance_assignments aa
       JOIN ambulance_crews ac ON ac.ambulance_id = aa.ambulance_id AND ac.is_active = TRUE
       JOIN crew_members cm ON cm.crew_id = ac.id AND cm.user_id = $2
       WHERE aa.care_mission_id = $1
         AND aa.assignment_status IN ('OFFERED','ACCEPTED','EN_ROUTE_TO_PICKUP','AT_PICKUP','TRANSPORTING','AT_HOSPITAL')`,
      [missionId, principal.userId]
    );
    if (!crewCheck.rows[0]) {
      throw Errors.forbidden('You can only transition missions assigned to your active ambulance.');
    }
  } else if (principal.role === 'HOSPITAL') {
    const hospCheck = await db.query(
      `SELECT 1 FROM referral_requests rr
       JOIN hospitals h ON h.id = rr.receiving_hospital_id
       WHERE rr.care_mission_id = $1 AND h.organization_id = $2`,
      [missionId, principal.organizationId ?? null]
    );
    if (!hospCheck.rows[0]) {
      throw Errors.forbidden('You can only transition missions referred to your own hospital.');
    }
  }

  const updated = await db.withTransaction(async (tx) => {
    const locked = await tx.query<MissionRow>(
      `SELECT * FROM care_missions WHERE id = $1 FOR UPDATE`,
      [missionId]
    );
    const mission = locked.rows[0];
    if (!mission) throw Errors.notFound('Care Mission not found.');

    if (mission.current_version_number !== input.expectedVersion) {
      throw new AppError({
        statusCode: 409,
        code: 'CONCURRENT_MODIFICATION',
        message: `Version conflict: expected ${input.expectedVersion}, current version is ${mission.current_version_number}.`,
      });
    }

    const validation = validateMissionTransition({
      currentState: mission.current_state,
      nextState: input.nextState,
      actorRole: principal.role,
      reason: input.reason,
      closureEvidenceRef: input.closureEvidenceRef,
      authorizedExceptionReason: input.authorizedExceptionReason,
    });

    if (!validation.ok) {
      const statusCode =
        validation.code === 'FORBIDDEN_TRANSITION'
          ? 403
          : validation.code === 'TERMINAL_STATE'
            ? 409
            : 400;
      throw new AppError({
        statusCode,
        code: validation.code,
        message: validation.message,
      });
    }

    const nextVersion = mission.current_version_number + 1;
    await tx.query(
      `UPDATE care_missions
       SET current_state = $1, current_version_number = $2, updated_at = CURRENT_TIMESTAMP
       WHERE id = $3`,
      [input.nextState, nextVersion, missionId]
    );

    if (input.nextState === 'CLOSED' || input.nextState === 'MISSION_COMPLETED') {
      await tx.query(
        `INSERT INTO mission_closures (
           care_mission_id, closure_type, closed_by_user_id,
           closure_evidence_ref, authorized_exception_reason, summary, closed_at
         ) VALUES ($1,$2,$3,$4,$5,$6,$7)
         ON CONFLICT (care_mission_id) DO NOTHING`,
        [
          missionId,
          input.closureEvidenceRef ? 'HANDOVER_COMPLETED' : 'EXCEPTION_CLOSED',
          principal.userId,
          input.closureEvidenceRef ?? null,
          input.authorizedExceptionReason ?? null,
          input.reason || 'Mission closed through validated lifecycle transition.',
          occurredAt,
        ]
      );
    }

    await tx.query(
      `INSERT INTO mission_status_history (care_mission_id, previous_state, new_state, changed_by_user_id, reason, changed_at)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [missionId, mission.current_state, input.nextState, principal.userId, input.reason ?? null, occurredAt]
    );

    const eventType = `state_${input.nextState.toLowerCase()}`;
    const evRes = await tx.query<{ id: string }>(
      `INSERT INTO mission_events (
         care_mission_id, tenant_id, event_type, actor_user_id, actor_role,
         organization_id, source, idempotency_key, schema_version, reason,
         previous_state, new_state, evidence_reference,
         visibility_scope, payload, event_occurred_at
       ) VALUES ($1,$2,$3,$4,$5,$6,'API',$7,1,$8,$9,$10,$11,'CARE_TEAM',$12::jsonb,$13)
       RETURNING id`,
      [
        missionId,
        mission.tenant_id,
        eventType,
        principal.userId,
        principal.role,
        principal.organizationId ?? null,
        input.idempotencyKey ?? null,
        input.reason ?? null,
        mission.current_state,
        input.nextState,
        input.closureEvidenceRef ?? null,
        JSON.stringify({ previousState: mission.current_state, nextState: input.nextState, version: nextVersion }),
        occurredAt,
      ]
    );
    const eventId = evRes.rows[0]!.id;

    await tx.query(
      `INSERT INTO mission_outbox_events (tenant_id, care_mission_id, mission_event_id, event_type, visibility_scope, payload)
       VALUES ($1,$2,$3,$4,'CARE_TEAM',$5::jsonb)`,
      [mission.tenant_id, missionId, eventId, eventType, JSON.stringify({ nextState: input.nextState })]
    );

    publishedEvent = {
      tenantId: mission.tenant_id,
      missionId,
      eventId,
      eventType,
      visibilityScope: 'CARE_TEAM',
      occurredAt,
    };

    await tx.query(
      `INSERT INTO audit_events (tenant_id, actor_user_id, actor_role, organization_id, action, entity_type, entity_id, previous_state_ref, new_state_ref, reason, source, event_timestamp)
       VALUES ($1,$2,$3,$4,'MISSION_STATE_TRANSITION','care_missions',$5,$6::jsonb,$7::jsonb,$8,'MISSIONS_API',$9)`,
      [
        mission.tenant_id,
        principal.userId,
        principal.role,
        principal.organizationId ?? null,
        missionId,
        JSON.stringify({ state: mission.current_state, version: mission.current_version_number }),
        JSON.stringify({ state: input.nextState, version: nextVersion }),
        input.reason ?? null,
        occurredAt,
      ]
    );

    return {
      missionId,
      missionCode: mission.mission_code,
      previousState: mission.current_state,
      currentState: input.nextState,
      versionNumber: nextVersion,
      eventId,
    };
  });

  if (publishedEvent) {
    missionOutboxBus.publish(publishedEvent);
  }
  return updated;
}

export async function appendMissionEvent(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  missionId: string,
  input: {
    eventType: string;
    reason?: string;
    correctsEventId?: string;
    visibilityScope: 'PUBLIC_STATUS' | 'PATIENT_VISIBLE' | 'CARE_TEAM' | 'INTERNAL';
    payload: Record<string, unknown>;
    eventTime?: string;
    idempotencyKey?: string;
    isOfflineOrigin: boolean;
  }
) {
  const mission = await loadMissionWithAccess(db, principal, missionId);
  const occurredAt = input.eventTime ?? new Date().toISOString();

  // Idempotency guard: return original event without duplicating operational records
  if (input.idempotencyKey) {
    const existing = await db.query(
      `SELECT id, event_type, actor_role, event_occurred_at, received_at, is_offline_origin, reason
       FROM mission_events
       WHERE care_mission_id = $1 AND idempotency_key = $2`,
      [missionId, input.idempotencyKey]
    );
    if (existing.rows[0]) {
      return { deduplicated: true, event: existing.rows[0] };
    }
  }

  if (input.correctsEventId) {
    const orig = await db.query(
      `SELECT id FROM mission_events WHERE id = $1 AND care_mission_id = $2`,
      [input.correctsEventId, missionId]
    );
    if (!orig.rows[0]) {
      throw Errors.badRequest('correctsEventId does not reference an event on this mission.');
    }
  }

  const inserted = await db.query<{
    id: string;
    event_type: string;
    event_occurred_at: string;
    received_at: string;
    corrects_event_id: string | null;
  }>(
    `INSERT INTO mission_events (
       care_mission_id, tenant_id, event_type, actor_user_id, actor_role,
       organization_id, payload, source, idempotency_key, schema_version,
       reason, corrects_event_id, visibility_scope, event_occurred_at, is_offline_origin
     ) VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,1,$10,$11,$12,$13,$14)
     RETURNING id, event_type, event_occurred_at, received_at, corrects_event_id`,
    [
      missionId,
      mission.tenant_id,
      input.eventType,
      principal.userId,
      principal.role,
      principal.organizationId ?? null,
      JSON.stringify(input.payload),
      input.isOfflineOrigin ? 'OFFLINE_SYNC' : 'API',
      input.idempotencyKey ?? null,
      input.reason ?? null,
      input.correctsEventId ?? null,
      input.visibilityScope,
      occurredAt,
      input.isOfflineOrigin,
    ]
  );

  const event = inserted.rows[0]!;
  // pg / PGlite return JS Date instances for TIMESTAMPTZ columns at runtime.
  const rawOccurredAt: unknown = event.event_occurred_at;
  const occurredAtIso =
    rawOccurredAt instanceof Date ? rawOccurredAt.toISOString() : String(rawOccurredAt);

  missionOutboxBus.publish({
    tenantId: mission.tenant_id,
    missionId,
    eventId: event.id,
    eventType: event.event_type,
    visibilityScope: input.visibilityScope,
    occurredAt: occurredAtIso,
  });

  return { deduplicated: false, event };
}

export async function getMissionTimeline(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  missionId: string,
  options?: { limit?: number; offset?: number }
) {
  await loadMissionWithAccess(db, principal, missionId);
  const limit = Math.min(Math.max(options?.limit ?? 50, 1), 200);
  const offset = Math.max(options?.offset ?? 0, 0);

  const allowedScopes =
    principal.role === 'PATIENT'
      ? ['PUBLIC_STATUS', 'PATIENT_VISIBLE']
      : ['PUBLIC_STATUS', 'PATIENT_VISIBLE', 'CARE_TEAM', 'INTERNAL'];

  const res = await db.query(
    `SELECT me.id, me.event_type, me.actor_role, o.name AS organization_name,
            me.source, me.reason, me.previous_state, me.new_state, me.evidence_reference,
            me.corrects_event_id, me.visibility_scope, me.idempotency_key,
            me.schema_version, me.event_occurred_at, me.received_at, me.is_offline_origin
     FROM mission_events me
     LEFT JOIN organizations o ON o.id = me.organization_id
     WHERE me.care_mission_id = $1
       AND me.visibility_scope = ANY($2::text[])
     ORDER BY me.event_occurred_at ASC, me.received_at ASC
     LIMIT $3 OFFSET $4`,
    [missionId, allowedScopes, limit, offset]
  );

  return res.rows;
}

export async function getPublicMissionStatus(
  db: DatabaseClient,
  rawPublicToken: string
) {
  const tokenHash = hashOpaqueToken(rawPublicToken);
  const tokenRes = await db.query<{
    care_mission_id: string;
    scope: string;
    expires_at: string;
    revoked_at: string | null;
  }>(
    `SELECT care_mission_id, scope, expires_at, revoked_at
     FROM mission_public_access_tokens WHERE token_hash = $1`,
    [tokenHash]
  );

  const token = tokenRes.rows[0];
  if (!token) throw Errors.unauthorized('Invalid mission status token.');
  if (token.revoked_at !== null) throw Errors.unauthorized('Mission status token has been revoked.');
  if (new Date(token.expires_at).getTime() <= Date.now()) {
    throw Errors.unauthorized('Mission status token has expired.');
  }

  // Strictly non-sensitive status fields (NO clinical notes, NO precise live GPS!)
  const missionRes = await db.query(
    `SELECT cm.mission_code, cm.current_state, cm.updated_at,
            loc.village_or_locality, loc.location_confidence
     FROM care_missions cm
     JOIN incident_location_records loc ON loc.id = cm.location_record_id
     WHERE cm.id = $1`,
    [token.care_mission_id]
  );

  const eventsRes = await db.query(
    `SELECT event_type, reason, event_occurred_at
     FROM mission_events
     WHERE care_mission_id = $1 AND visibility_scope = 'PUBLIC_STATUS'
     ORDER BY event_occurred_at ASC`,
    [token.care_mission_id]
  );

  return {
    scope: token.scope,
    mission: missionRes.rows[0] ?? null,
    statusUpdates: eventsRes.rows,
  };
}
