import { Router } from 'express';
import { getAmbulanceMaintenanceHistory } from './ambulance-maintenance.service.js';
import {
  assertCrewAuthorizedForAmbulance,
  getAuthorizedCrewAmbulanceCodes,
} from './relay-fleet.service.js';
import { z } from 'zod';
import { AppError } from '../../common/errors/app-error.js';
import { sendSuccess } from '../../common/http/api-response.js';
import { getPrincipal, requireAuth } from '../../common/middleware/authenticate.js';
import { requireCsrf, requireRoles } from '../../common/middleware/authorize.js';
import { validateRequest } from '../../common/middleware/validate.js';
import { getDatabaseClient, type DatabaseClient } from '../../config/database.js';
import { env } from '../../config/env.js';
import { toCanonicalStage } from '../missions/mission.state-machine.js';

async function requireDb(): Promise<DatabaseClient> {
  const db = await getDatabaseClient();
  if (!db) {
    throw new AppError({
      statusCode: 503,
      code: 'DATABASE_UNAVAILABLE',
      message: 'Database is not configured.',
    });
  }
  return db;
}

const CrewMissionNoteSchema = z.object({
  body: z.string().trim().min(3, 'Message must be at least 3 characters.').max(1500),
  kind: z.enum(['CONTROL_MESSAGE', 'SUPPORT_REQUEST', 'HANDOVER_NOTE']).default('CONTROL_MESSAGE'),
  ambulanceId: z.string().trim().min(1).max(64).optional(),
});

interface CrewContextRow {
  crew_member_id: string;
  display_name: string;
  certification_role: string;
  credential_reference: string;
  member_status: string;
  operator_id: string;
  operator_name: string;
  organization_id: string;
  organization_name: string | null;
  crew_id: string | null;
  crew_code: string | null;
  shift_label: string | null;
  ambulance_id: string | null;
  vehicle_code: string | null;
  registration_reference: string | null;
  operational_status: string | null;
  current_latitude: number | null;
  current_longitude: number | null;
  ambulance_type_code: string | null;
  ambulance_type_name: string | null;
  zone_name: string | null;
}

async function resolveCrewContext(
  db: DatabaseClient,
  tenantId: string,
  userId: string,
  targetAmbulanceId?: string
): Promise<CrewContextRow | null> {
  const params: unknown[] = [tenantId, userId];
  let ambulanceFilter = '';
  if (targetAmbulanceId) {
    params.push(targetAmbulanceId);
    ambulanceFilter = `AND ac.is_active = TRUE AND ac.ambulance_id = $3`;
  }
  const res = await db.query<CrewContextRow>(
    `SELECT
       cm.id AS crew_member_id,
       cm.display_name,
       cm.certification_role,
       cm.credential_reference,
       cm.status AS member_status,
       ao.id AS operator_id,
       ao.operator_name,
       ao.organization_id,
       o.name AS organization_name,
       ac.id AS crew_id,
       ac.crew_code,
       ac.shift_label,
       a.id AS ambulance_id,
       a.vehicle_code,
       a.registration_reference,
       a.operational_status,
       a.current_latitude,
       a.current_longitude,
       at.code AS ambulance_type_code,
       at.display_name AS ambulance_type_name,
       az.name AS zone_name
     FROM crew_members cm
     JOIN ambulance_operators ao ON ao.id = cm.operator_id
     LEFT JOIN organizations o ON o.id = ao.organization_id
     LEFT JOIN ambulance_crews ac ON ac.id = cm.crew_id
     LEFT JOIN ambulances a ON a.id = ac.ambulance_id AND a.tenant_id = $1
     LEFT JOIN ambulance_types at ON at.id = a.ambulance_type_id
     LEFT JOIN ambulance_service_zones az ON az.id = a.service_zone_id
     WHERE cm.user_id = $2
       AND ao.tenant_id = $1
       ${ambulanceFilter}
     ORDER BY ac.is_active DESC NULLS LAST, cm.created_at DESC
     LIMIT 1`,
    params
  );
  return res.rows[0] ?? null;
}

export const fleetCrewRouter = Router();
fleetCrewRouter.use(requireAuth, requireRoles('AMBULANCE_CREW'));

async function buildCrewWorkspacePayload(
  db: DatabaseClient,
  principal: NonNullable<ReturnType<typeof getPrincipal>>,
  targetAmbulanceId?: string
) {
  const [ctx, authorizedVehicles] = await Promise.all([
    resolveCrewContext(db, principal.tenantId, principal.userId, targetAmbulanceId),
    getAuthorizedCrewAmbulanceCodes(db, principal.tenantId, principal.userId),
  ]);

  const [teamRes, shiftRes, passportRes, issuesRes, latestLocRes, missionsRes, notifRes] =
    await Promise.all([
      ctx?.crew_id
        ? db.query(
            `SELECT id, display_name, certification_role, status
             FROM crew_members
             WHERE crew_id = $1
             ORDER BY certification_role ASC, display_name ASC`,
            [ctx.crew_id]
          )
        : Promise.resolve({ rows: [] as Record<string, unknown>[] }),
      ctx?.ambulance_id
        ? db.query(
            `SELECT id AS shift_id, ambulance_id, checkin_status, last_checkin_at,
                    next_checkin_due, shift_status, duty_status, shift_start
             FROM crew_shift_records
             WHERE ambulance_id = $1 AND shift_status = 'ACTIVE'
             ORDER BY shift_start DESC
             LIMIT 1`,
            [ctx.ambulance_id]
          )
        : Promise.resolve({ rows: [] as Record<string, unknown>[] }),
      ctx?.ambulance_id
        ? db.query(
            `SELECT verification_status, verification_category, evidence_reference,
                    verification_timestamp, expiry_timestamp, suspension_reason, status_reason
             FROM trustnet_passports
             WHERE tenant_id = $1 AND resource_type = 'AMBULANCE' AND resource_id = $2
             LIMIT 1`,
            [principal.tenantId, ctx.ambulance_id]
          )
        : Promise.resolve({ rows: [] as Record<string, unknown>[] }),
      ctx?.ambulance_id
        ? db.query(
            `SELECT id, issue_category, severity, explanation, triggered_restriction,
                    resolution_status, reported_at
             FROM operational_issues
             WHERE tenant_id = $1 AND ambulance_id = $2
             ORDER BY reported_at DESC
             LIMIT 10`,
            [principal.tenantId, ctx.ambulance_id]
          )
        : Promise.resolve({ rows: [] as Record<string, unknown>[] }),
      ctx?.ambulance_id
        ? db.query(
            `SELECT latitude, longitude, heading_deg, speed_kph, accuracy_meters,
                    location_source, is_simulated, recorded_at
             FROM ambulance_location_history
             WHERE ambulance_id = $1
             ORDER BY recorded_at DESC
             LIMIT 1`,
            [ctx.ambulance_id]
          )
        : Promise.resolve({ rows: [] as Record<string, unknown>[] }),
      ctx?.ambulance_id
        ? db.query<{
            id: string;
            mission_code: string;
            current_state: string;
            version_number: number;
            jurisdiction_code: string;
            updated_at: string;
            created_at: string;
            assignment_status: string;
            decline_note: string | null;
            category_name: string | null;
            reported_severity: string | null;
            zone_name: string | null;
            location_label: string | null;
            landmark_description: string | null;
            pickup_lat: number | null;
            pickup_lng: number | null;
            location_source: string | null;
            location_confidence: string | null;
            patient_ref_code: string | null;
            patient_display_name: string | null;
            preferred_language: string | null;
            coordination_notes: string | null;
            receiving_hospital_name: string | null;
            receiving_hospital_code: string | null;
            receiving_hospital_address: string | null;
            hospital_lat: number | null;
            hospital_lng: number | null;
            referral_status: string | null;
            capacity_confirmation_state: string | null;
            arrival_status: string | null;
            eta_min_seconds: number | null;
            eta_max_seconds: number | null;
            eta_source: string | null;
            is_simulated_eta: boolean | null;
          }>(
            `SELECT
               cm.id,
               cm.mission_code,
               cm.current_state,
               cm.current_version_number AS version_number,
               cm.jurisdiction_code,
               cm.updated_at,
               cm.created_at,
               aa.assignment_status,
               aa.decline_note,
               ic.display_name AS category_name,
               er.reported_severity,
               az.name AS zone_name,
               ilr.location_label,
               ilr.landmark_description,
               ilr.latitude AS pickup_lat,
               ilr.longitude AS pickup_lng,
               ilr.location_source,
               ilr.location_confidence,
               pp.patient_ref_code,
               pp.display_name AS patient_display_name,
               pp.preferred_language,
               pp.coordination_notes,
               rh.name AS receiving_hospital_name,
               rh.facility_code AS receiving_hospital_code,
               rh.address_line AS receiving_hospital_address,
               rh.latitude AS hospital_lat,
               rh.longitude AS hospital_lng,
               ref.status AS referral_status,
               ref.capacity_confirmation_state,
               ref.arrival_status,
               ref.eta_min_seconds,
               ref.eta_max_seconds,
               ref.eta_source,
               ref.is_simulated_eta
             FROM ambulance_assignments aa
             JOIN care_missions cm ON cm.id = aa.care_mission_id
             LEFT JOIN emergency_requests er ON er.id = cm.emergency_request_id
             LEFT JOIN incident_categories ic ON ic.id = er.incident_category_id
             LEFT JOIN ambulance_service_zones az ON az.id = cm.service_zone_id
             LEFT JOIN incident_location_records ilr ON ilr.id = cm.location_record_id
             LEFT JOIN patient_profiles pp ON pp.id = cm.patient_profile_id
             LEFT JOIN LATERAL (
               SELECT rr.receiving_hospital_id, rr.status, rr.capacity_confirmation_state,
                      rr.arrival_status, rr.eta_min_seconds, rr.eta_max_seconds,
                      rr.eta_source, rr.is_simulated_eta
               FROM referral_requests rr
               WHERE rr.care_mission_id = cm.id
               ORDER BY
                 CASE WHEN rr.status IN ('ACCEPTED', 'HANDOVER_ACKNOWLEDGED') THEN 0
                      WHEN rr.status IN ('PENDING', 'NEEDS_CLARIFICATION') THEN 1
                      ELSE 2 END,
                 rr.updated_at DESC
               LIMIT 1
             ) ref ON TRUE
             LEFT JOIN hospitals rh ON rh.id = ref.receiving_hospital_id
             WHERE aa.ambulance_id = $1
               AND cm.tenant_id = $2
             ORDER BY
               CASE
                 WHEN aa.assignment_status IN ('OFFERED','ACCEPTED','EN_ROUTE_TO_PICKUP','AT_PICKUP','TRANSPORTING','AT_HOSPITAL')
                  AND cm.current_state NOT IN ('CLOSED','CANCELLED','MISSION_COMPLETED','MISSION_CANCELLED','ESCALATED_NO_ELIGIBLE_RESOURCE','NO_ELIGIBLE_RESOURCE')
                 THEN 0
                 ELSE 1
               END,
               cm.updated_at DESC
             LIMIT 10`,
            [ctx.ambulance_id, principal.tenantId]
          )
        : Promise.resolve({ rows: [] }),
      db.query(
        `SELECT id, care_mission_id, channel, event_type, title, body,
                is_read, created_at
         FROM notification_records
         WHERE tenant_id = $1 AND recipient_user_id = $2
         ORDER BY created_at DESC
         LIMIT 25`,
        [principal.tenantId, principal.userId]
      ),
    ]);

  const ACTIVE_ASSIGNMENT_STATUSES = new Set([
    'OFFERED',
    'ACCEPTED',
    'EN_ROUTE_TO_PICKUP',
    'AT_PICKUP',
    'TRANSPORTING',
    'AT_HOSPITAL',
  ]);
  const INACTIVE_MISSION_STATES = new Set([
    'CLOSED',
    'CANCELLED',
    'MISSION_COMPLETED',
    'MISSION_CANCELLED',
    'ESCALATED_NO_ELIGIBLE_RESOURCE',
    'NO_ELIGIBLE_RESOURCE',
  ]);
  const mappedMissions = missionsRes.rows.map((m) => ({
    ...m,
    canonicalStage: toCanonicalStage(m.current_state),
    isActive:
      ACTIVE_ASSIGNMENT_STATUSES.has(m.assignment_status) &&
      !INACTIVE_MISSION_STATES.has(m.current_state),
  }));

  const activeMission = mappedMissions.find((m) => m.isActive) ?? mappedMissions[0] ?? null;

  let timeline: Record<string, unknown>[] = [];
  let notes: Record<string, unknown>[] = [];
  let escalations: Record<string, unknown>[] = [];
  let handover: Record<string, unknown> | null = null;

  if (activeMission) {
    const [tlRes, ntRes, exRes, hoRes] = await Promise.all([
      db.query(
        `SELECT id, event_type, actor_role, reason, previous_state, new_state,
                event_occurred_at, visibility_scope
         FROM mission_events
         WHERE care_mission_id = $1
           AND visibility_scope IN ('PUBLIC_STATUS', 'PATIENT_VISIBLE', 'CARE_TEAM')
         ORDER BY event_occurred_at ASC
         LIMIT 50`,
        [activeMission.id]
      ),
      db.query(
        `SELECT mn.id, mn.visibility_scope, mn.body, mn.created_at, u.display_name AS author_name
         FROM mission_notes mn
         JOIN users u ON u.id = mn.author_user_id
         WHERE mn.care_mission_id = $1
           AND mn.visibility_scope IN ('CARE_TEAM', 'PATIENT_VISIBLE')
         ORDER BY mn.created_at DESC
         LIMIT 30`,
        [activeMission.id]
      ),
      db.query(
        `SELECT id, exception_type, severity, status, summary, raised_at, resolved_at
         FROM mission_exceptions
         WHERE care_mission_id = $1
         ORDER BY raised_at DESC
         LIMIT 10`,
        [activeMission.id]
      ),
      db.query(
        `SELECT id, handover_status, handover_notes, exception_reason, handed_over_at
         FROM referral_handover_records
         WHERE care_mission_id = $1
         ORDER BY handed_over_at DESC
         LIMIT 1`,
        [activeMission.id]
      ),
    ]);
    timeline = tlRes.rows;
    notes = ntRes.rows;
    escalations = exRes.rows;
    handover = hoRes.rows[0] ?? null;
  }

  return {
    capturedAt: new Date().toISOString(),
    authorizedVehicles,
    crew: ctx
      ? {
          crewMemberId: ctx.crew_member_id,
          displayName: ctx.display_name,
          email: principal.email,
          certificationRole: ctx.certification_role,
          credentialReference: ctx.credential_reference,
          memberStatus: ctx.member_status,
          operatorName: ctx.operator_name,
          organizationId: ctx.organization_id,
          organizationName: ctx.organization_name ?? ctx.operator_name,
          crewCode: ctx.crew_code,
          shiftLabel: ctx.shift_label,
        }
      : {
          crewMemberId: null,
          displayName: principal.displayName,
          email: principal.email,
          certificationRole: 'AMBULANCE_CREW',
          credentialReference: null,
          memberStatus: 'ACTIVE',
          operatorName: principal.memberships[0]?.organizationName ?? 'Ambulance Operator',
          organizationId: principal.organizationId ?? null,
          organizationName: principal.memberships[0]?.organizationName ?? 'Ambulance Operator',
          crewCode: null,
          shiftLabel: null,
        },
    vehicle: ctx?.ambulance_id
      ? {
          id: ctx.ambulance_id,
          vehicleCode: ctx.vehicle_code,
          registrationReference: ctx.registration_reference,
          operationalStatus: ctx.operational_status,
          typeCode: ctx.ambulance_type_code,
          typeName: ctx.ambulance_type_name,
          zoneName: ctx.zone_name,
          latitude: latestLocRes.rows[0]?.latitude ?? ctx.current_latitude,
          longitude: latestLocRes.rows[0]?.longitude ?? ctx.current_longitude,
          speedKph: latestLocRes.rows[0]?.speed_kph ?? null,
          headingDeg: latestLocRes.rows[0]?.heading_deg ?? null,
          locationSource: latestLocRes.rows[0]?.location_source ?? 'UNKNOWN',
          isSimulatedLocation: latestLocRes.rows[0]?.is_simulated ?? true,
          locationRecordedAt: latestLocRes.rows[0]?.recorded_at ?? null,
        }
      : null,
    trustnet: passportRes.rows[0] ?? {
      verification_status: 'UNKNOWN',
      verification_category: 'AMBULANCE',
      evidence_reference: null,
      verification_timestamp: null,
      expiry_timestamp: null,
      suspension_reason: null,
      status_reason: 'No TRUSTNET passport recorded for this unit.',
    },
    activeShift: shiftRes.rows[0] ?? null,
    teamMembers: teamRes.rows,
    openIssues: issuesRes.rows,
    activeMission: activeMission
      ? {
          id: activeMission.id,
          missionCode: activeMission.mission_code,
          currentState: activeMission.current_state,
          canonicalStage: activeMission.canonicalStage,
          isActive: activeMission.isActive,
          versionNumber: activeMission.version_number,
          assignmentStatus: activeMission.assignment_status,
          declineNote: activeMission.decline_note ?? null,
          jurisdictionCode: activeMission.jurisdiction_code,
          categoryName: activeMission.category_name,
          reportedSeverity: activeMission.reported_severity,
          zoneName: activeMission.zone_name,
          updatedAt: activeMission.updated_at,
          createdAt: activeMission.created_at,
          pickup: {
            locationLabel: activeMission.location_label,
            landmarkDescription: activeMission.landmark_description,
            latitude: activeMission.pickup_lat,
            longitude: activeMission.pickup_lng,
            locationSource: activeMission.location_source,
            locationConfidence: activeMission.location_confidence,
          },
          destination: activeMission.receiving_hospital_name
            ? {
                name: activeMission.receiving_hospital_name,
                facilityCode: activeMission.receiving_hospital_code,
                addressLine: activeMission.receiving_hospital_address,
                latitude: activeMission.hospital_lat,
                longitude: activeMission.hospital_lng,
                referralStatus: activeMission.referral_status,
                capacityConfirmationState: activeMission.capacity_confirmation_state,
                arrivalStatus: activeMission.arrival_status,
              }
            : null,
          eta: {
            minSeconds: activeMission.eta_min_seconds,
            maxSeconds: activeMission.eta_max_seconds,
            source: activeMission.eta_source ?? 'UNAVAILABLE',
            isSimulated: activeMission.is_simulated_eta ?? true,
          },
          patient: activeMission.patient_ref_code
            ? {
                refCode: activeMission.patient_ref_code,
                displayName: activeMission.patient_display_name,
                preferredLanguage: activeMission.preferred_language,
                coordinationNotes: activeMission.coordination_notes,
                age: null,
                bloodGroup: null,
                allergies: null,
                conditions: null,
                medicalHistory: null,
                verificationNote: 'Minimal coordination record only; clinical EHR not connected.',
              }
            : null,
          timeline,
          notes,
          escalations,
          handover,
        }
      : null,
    missionHistory: mappedMissions,
    notifications: notifRes.rows,
    integrations: {
      liveGpsConfigured: false,
      liveVitalsConfigured: false,
      liveRoutingConfigured: false,
      weatherProviderConfigured: env.OPEN_METEO_ENABLED,
      externalMessagingConfigured: false,
      map3dEnabled: false,
    },
  };
}

// GET /api/v1/fleet/me/workspace — strictly scoped to logged-in crew member's unit & assigned mission
fleetCrewRouter.get('/me/workspace', async (_req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const payload = await buildCrewWorkspacePayload(db, principal);
  sendSuccess(res, 200, payload);
});

// GET /api/v1/fleet/ambulances/:ambulanceId/workspace — strict vehicle-bound crew workspace
fleetCrewRouter.get('/ambulances/:ambulanceId/workspace', async (req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const ambulanceParam = String(req.params['ambulanceId'] ?? '');
  const bound = await assertCrewAuthorizedForAmbulance(
    db,
    principal.tenantId,
    principal.userId,
    ambulanceParam
  );
  const payload = await buildCrewWorkspacePayload(db, principal, bound.ambulanceId);
  sendSuccess(res, 200, payload);
});

// POST /api/v1/fleet/me/missions/:missionId/notes — append-only care-team message / support request
fleetCrewRouter.post(
  '/me/missions/:missionId/notes',
  requireCsrf,
  validateRequest({ body: CrewMissionNoteSchema }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const missionId = String(req.params['missionId'] ?? '');

    if (req.body.ambulanceId) {
      await assertCrewAuthorizedForAmbulance(
        db,
        principal.tenantId,
        principal.userId,
        req.body.ambulanceId
      );
    }

    // Verify crew member is genuinely assigned to this mission in the same tenant
    const authCheck = await db.query<{ id: string }>(
      `SELECT aa.id
       FROM ambulance_assignments aa
       JOIN care_missions cm ON cm.id = aa.care_mission_id
       JOIN ambulance_crews ac ON ac.ambulance_id = aa.ambulance_id
       JOIN crew_members m ON m.crew_id = ac.id
       WHERE cm.id = $1
         AND cm.tenant_id = $2
         AND m.user_id = $3
       LIMIT 1`,
      [missionId, principal.tenantId, principal.userId]
    );
    if (!authCheck.rows[0]) {
      throw new AppError({
        statusCode: 403,
        code: 'CREW_NOT_ASSIGNED',
        message: 'You are not assigned to this Care Mission.',
      });
    }

    const prefix =
      req.body.kind === 'SUPPORT_REQUEST'
        ? '[SUPPORT REQUEST] '
        : req.body.kind === 'HANDOVER_NOTE'
          ? '[HANDOVER NOTE] '
          : '[CONTROL MSG] ';
    const fullBody = `${prefix}${req.body.body}`;
    const nowIso = new Date().toISOString();

    const inserted = await db.query<{
      id: string;
      care_mission_id: string;
      visibility_scope: string;
      body: string;
      created_at: string;
    }>(
      `INSERT INTO mission_notes (care_mission_id, author_user_id, visibility_scope, body, created_at)
       VALUES ($1, $2, 'CARE_TEAM', $3, $4)
       RETURNING id, care_mission_id, visibility_scope, body, created_at`,
      [missionId, principal.userId, fullBody, nowIso]
    );
    const noteRow = inserted.rows[0]!;

    await db.query(
      `INSERT INTO audit_events (
         tenant_id, actor_user_id, actor_role, action,
         entity_type, entity_id, new_state_ref, reason, source, event_timestamp
       ) VALUES ($1,$2,'AMBULANCE_CREW',$3,'mission_notes',$4,$5,$6,'API',$7)`,
      [
        principal.tenantId,
        principal.userId,
        req.body.kind === 'SUPPORT_REQUEST' ? 'CREW_SUPPORT_REQUESTED' : 'CREW_NOTE_ADDED',
        noteRow.id,
        JSON.stringify({ missionId, kind: req.body.kind }),
        'Ambulance crew appended in-app care-team message.',
        nowIso,
      ]
    );

    sendSuccess(res, 201, {
      note: { ...noteRow, author_name: principal.displayName },
      deliveryStatus: 'IN_APP_RECORDED',
      externalDelivery: 'UNAVAILABLE_NOT_CONFIGURED',
    });
  }
);

// GET /api/v1/fleet/me/maintenance — read maintenance history for own assigned ambulance
fleetCrewRouter.get('/me/maintenance', async (req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const assignRes = await db.query<{ ambulance_id: string }>(
    `SELECT ac.ambulance_id
     FROM crew_members m
     JOIN ambulance_crews ac ON ac.id = m.crew_id
     WHERE m.user_id = $1 AND m.status = 'ACTIVE' AND ac.is_active = TRUE
     LIMIT 1`,
    [principal.userId]
  );
  const ambulanceId = assignRes.rows[0]?.ambulance_id;
  if (!ambulanceId) {
    throw new AppError({
      statusCode: 404,
      code: 'AMBULANCE_NOT_ASSIGNED',
      message: 'No active ambulance assignment found for your crew account.',
    });
  }
  const limit = Number(req.query['limit'] ?? 50);
  const offset = Number(req.query['offset'] ?? 0);
  const data = await getAmbulanceMaintenanceHistory(db, principal.tenantId, ambulanceId, {
    limit: Number.isFinite(limit) ? limit : 50,
    offset: Number.isFinite(offset) ? offset : 0,
  });
  sendSuccess(res, 200, data);
});

// GET /api/v1/fleet/ambulances/:ambulanceId/maintenance — strict vehicle-bound maintenance history
fleetCrewRouter.get('/ambulances/:ambulanceId/maintenance', async (req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const ambulanceParam = String(req.params['ambulanceId'] ?? '');
  const bound = await assertCrewAuthorizedForAmbulance(
    db,
    principal.tenantId,
    principal.userId,
    ambulanceParam
  );
  const limit = Number(req.query['limit'] ?? 50);
  const offset = Number(req.query['offset'] ?? 0);
  const data = await getAmbulanceMaintenanceHistory(db, principal.tenantId, bound.ambulanceId, {
    limit: Number.isFinite(limit) ? limit : 50,
    offset: Number.isFinite(offset) ? offset : 0,
  });
  sendSuccess(res, 200, data);
});
