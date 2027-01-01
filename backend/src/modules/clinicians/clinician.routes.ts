import { Router } from 'express';
import {
  createClinicianDutySchedule,
  createClinicianLeaveRecord,
  getClinicianAffiliations,
  getClinicianCredentialsSummary,
  getClinicianOnCallRosters,
  getClinicianSchedules,
  getClinicianSpecialties,
  getOwnClinicianLeaveRecords,
  resolveOwnClinicianProfile,
} from './clinician-intelligence.service.js';
import { z } from 'zod';
import { AppError } from '../../common/errors/app-error.js';
import {
  acquireIdempotencyLock,
  computeRequestFingerprint,
  lookupIdempotencyRecord,
  recordIdempotencyKey,
} from '../../common/idempotency/idempotency.js';
import { sendSuccess } from '../../common/http/api-response.js';
import { getPrincipal, requireAuth } from '../../common/middleware/authenticate.js';
import { requireCsrf, requireRoles } from '../../common/middleware/authorize.js';
import { validateRequest, validateUuidParam } from '../../common/middleware/validate.js';
import { getDatabaseClient, type DatabaseClient } from '../../config/database.js';
import { enqueueDomainEvent } from '../events/domain-outbox.service.js';

/**
 * Canonical referral review permission check (LG-004).
 */
function hasReviewPermission(permissions: readonly string[]): boolean {
  return permissions.includes('referral.review');
}

function hasAuthorPermission(permissions: readonly string[]): boolean {
  return (
    permissions.includes('referral:author') ||
    permissions.includes('referral.create') ||
    permissions.includes('referral.update.own')
  );
}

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

const AddClinicalNoteSchema = z.object({
  body: z.string().trim().min(3, 'Note must be at least 3 characters.').max(2000),
  idempotencyKey: z.string().trim().min(3).max(120).optional(),
});

const RequestClarificationSchema = z.object({
  question: z.string().trim().min(5, 'Clarification question must be at least 5 characters.').max(800),
});

const SubmitPacketReviewSchema = z.object({
  outcome: z.enum(['APPROVED', 'NEEDS_REVISION', 'AWAITING_REVIEW']),
  reviewNote: z.string().trim().min(3, 'Review note must be at least 3 characters.').max(1500),
  packetVersionNumber: z.number().int().min(1).optional(),
  expectedReferralVersion: z.number().int().min(1).optional(),
  idempotencyKey: z.string().trim().min(3).max(120).optional(),
});

interface ClinicianRow {
  id: string;
  organization_id: string;
  organization_name: string;
  display_name: string;
  specialty_area: string;
  license_reference: string;
  status: string;
  is_demo: boolean;
}

async function resolveClinicianContext(
  db: DatabaseClient,
  tenantId: string,
  userId: string,
  fallbackOrgIds: readonly string[],
  fallbackDisplayName: string
): Promise<{
  clinician: ClinicianRow | null;
  organizationIds: string[];
  primaryOrgId: string | null;
}> {
  const res = await db.query<ClinicianRow>(
    `SELECT cp.id, cp.organization_id, o.name AS organization_name,
            cp.display_name, cp.specialty_area, cp.license_reference, cp.status, cp.is_demo
     FROM clinician_profiles cp
     JOIN organizations o ON o.id = cp.organization_id
     WHERE cp.tenant_id = $1 AND cp.user_id = $2
     LIMIT 1`,
    [tenantId, userId]
  );

  const clinician = res.rows[0] ?? null;
  const orgSet = new Set<string>(fallbackOrgIds.filter(Boolean));
  if (clinician?.organization_id) orgSet.add(clinician.organization_id);
  const organizationIds = Array.from(orgSet);

  return {
    clinician: clinician
      ? clinician
      : fallbackDisplayName
        ? null
        : null,
    organizationIds,
    primaryOrgId: clinician?.organization_id ?? organizationIds[0] ?? null,
  };
}

/**
 * Authorization filter for referral packets accessible to this clinician:
 * - Same tenant (via care_missions.tenant_id)
 * - Created by clinician user, OR sent from clinician's org, OR received by clinician's org hospital,
 *   OR clinician is explicitly listed as a mission participant.
 */
async function verifyAuthorizedReferral(
  db: DatabaseClient,
  tenantId: string,
  userId: string,
  organizationIds: string[],
  referralId: string
): Promise<{
  id: string;
  care_mission_id: string;
  mission_code: string;
  status: string;
  version_number: number;
  current_packet_version: number;
  sending_organization_id: string;
  receiving_hospital_id: string | null;
}> {
  const res = await db.query<{
    id: string;
    care_mission_id: string;
    mission_code: string;
    status: string;
    version_number: number;
    current_packet_version: number;
    sending_organization_id: string;
    receiving_hospital_id: string | null;
  }>(
    `SELECT rr.id, rr.care_mission_id, cm.mission_code, rr.status,
            rr.version_number, rr.current_packet_version,
            rr.sending_organization_id, rr.receiving_hospital_id
     FROM referral_requests rr
     JOIN care_missions cm ON cm.id = rr.care_mission_id
     LEFT JOIN hospitals rh ON rh.id = rr.receiving_hospital_id
     WHERE rr.id = $1
       AND cm.tenant_id = $2
       AND (
         rr.created_by_user_id = $3
         OR rr.sending_organization_id = ANY($4::uuid[])
         OR rh.organization_id = ANY($4::uuid[])
         OR EXISTS (
           SELECT 1 FROM mission_participants mp
           WHERE mp.care_mission_id = cm.id
             AND (mp.user_id = $3 OR mp.organization_id = ANY($4::uuid[]))
         )
       )
     LIMIT 1`,
    [referralId, tenantId, userId, organizationIds]
  );

  const row = res.rows[0];
  if (!row) {
    throw new AppError({
      statusCode: 404,
      code: 'REFERRAL_NOT_FOUND',
      message: 'Referral packet not found within your authorized clinical scope.',
    });
  }
  return row;
}

function buildDeterministicRecordSummary(input: {
  packetStatus: string;
  currentVersion: number;
  latestProvenance: string | null;
  reviewOutcome: string | null;
  openClarifications: number;
  capacityState: string | null;
  isSimulatedEta: boolean | null;
  hasPatientProfile: boolean;
  hasDocument: boolean;
  noteCount: number;
}) {
  const verifiedItems: string[] = [];
  const missingItems: string[] = [];
  const alerts: string[] = [];

  if (input.hasPatientProfile) {
    verifiedItems.push('Minimal patient coordination profile linked (ref code, name, language).');
  } else {
    missingItems.push('No linked patient profile record on this mission.');
  }

  if (input.latestProvenance === 'CLINICIAN_ENTERED' || input.latestProvenance === 'AUTHORIZED_SOURCE') {
    verifiedItems.push(`Packet v${input.currentVersion} provenance recorded as ${input.latestProvenance}.`);
  } else {
    missingItems.push('Packet provenance awaits clinician review.');
  }

  if (input.reviewOutcome === 'APPROVED') {
    verifiedItems.push(`Clinician packet review recorded: APPROVED.`);
  } else {
    missingItems.push('Clinician packet review not yet approved.');
  }

  if (input.openClarifications > 0) {
    alerts.push(`${input.openClarifications} open clarification question(s) pending resolution.`);
  }

  if (input.capacityState === 'CONFIRMED_AVAILABLE') {
    verifiedItems.push('Receiving hospital capacity confirmed available.');
  } else if (input.capacityState) {
    alerts.push(`Receiving capacity state is ${input.capacityState}.`);
  } else {
    missingItems.push('Receiving hospital capacity state not recorded.');
  }

  if (!input.hasDocument) {
    missingItems.push('No diagnostic report or imaging attachments uploaded.');
  }

  missingItems.push('Live wearable/bedside vital signs stream not configured in this deployment.');

  if (input.isSimulatedEta) {
    alerts.push('ETA source is simulated (Haversine fallback); no live road routing connected.');
  }

  return {
    engineMode: 'DETERMINISTIC_RECORD_SUMMARY',
    aiProviderConfigured: false,
    disclaimer:
      'Non-AI deterministic record check. No LLM, autonomous diagnosis, treatment advice, or automated referral approval is performed.',
    packetStatus: input.packetStatus,
    noteCount: input.noteCount,
    verifiedItems,
    missingItems,
    alerts,
  };
}

export const cliniciansRouter = Router();
cliniciansRouter.use(requireAuth, requireRoles('CLINICIAN'));
cliniciansRouter.param('referralId', validateUuidParam('referralId'));

// GET /api/v1/clinicians/me/overview
cliniciansRouter.get('/me/overview', async (_req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const fallbackOrgIds = principal.memberships
    .filter((m) => m.workspaceType === 'CLINICIAN' && m.organizationId)
    .map((m) => m.organizationId as string);

  const ctx = await resolveClinicianContext(
    db,
    principal.tenantId,
    principal.userId,
    fallbackOrgIds,
    principal.displayName
  );

  const canReview = hasReviewPermission(principal.permissions);
  const canAuthor = hasAuthorPermission(principal.permissions);

  const [credRes, authRes, deptRes, packetsRes, hospRes] = await Promise.all([
    ctx.clinician
      ? db.query(
          `SELECT id, credential_code, issuing_body, verification_state, issued_at, expires_at
           FROM professional_credentials
           WHERE clinician_id = $1
           ORDER BY expires_at DESC NULLS LAST`,
          [ctx.clinician.id]
        )
      : Promise.resolve({ rows: [] as Record<string, unknown>[] }),
    ctx.clinician
      ? db.query(
          `SELECT id, scope_code, is_active, valid_from, valid_until
           FROM clinical_authorizations
           WHERE clinician_id = $1 AND is_active = TRUE
           ORDER BY scope_code ASC`,
          [ctx.clinician.id]
        )
      : Promise.resolve({ rows: [] as Record<string, unknown>[] }),
    ctx.primaryOrgId
      ? db.query(
          `SELECT
             d.id AS department_id,
             d.department_code,
             d.display_name,
             cap.total_beds,
             cap.available_beds,
             cap.critical_care_beds_available,
             cap.capacity_status,
             cap.verification_state,
             cap.observed_at
           FROM hospitals h
           JOIN hospital_departments d ON d.hospital_id = h.id
           LEFT JOIN LATERAL (
             SELECT total_beds, available_beds, critical_care_beds_available,
                    capacity_status, verification_state, observed_at
             FROM facility_capacity_records fcr
             WHERE fcr.hospital_id = h.id AND fcr.department_id = d.id
             ORDER BY fcr.observed_at DESC
             LIMIT 1
           ) cap ON TRUE
           WHERE h.tenant_id = $1 AND h.organization_id = $2
           ORDER BY d.display_name ASC`,
          [principal.tenantId, ctx.primaryOrgId]
        )
      : Promise.resolve({ rows: [] as Record<string, unknown>[] }),
    db.query<{
      id: string;
      care_mission_id: string;
      mission_code: string;
      mission_state: string;
      attempt_sequence: number;
      status: string;
      required_capability_code: string;
      clinical_priority_basis: string;
      affordability_note: string | null;
      current_packet_version: number;
      version_number: number;
      capacity_confirmation_state: string | null;
      arrival_status: string | null;
      eta_source: string | null;
      is_simulated_eta: boolean | null;
      created_at: string;
      updated_at: string;
      receiving_hospital_name: string | null;
      receiving_hospital_code: string | null;
      sending_org_name: string;
      patient_profile_id: string | null;
      patient_ref_code: string | null;
      patient_display_name: string | null;
      preferred_language: string | null;
      coordination_notes: string | null;
      zone_name: string | null;
      jurisdiction_code: string | null;
      incident_category_name: string | null;
      reported_severity: string | null;
      location_label: string | null;
      latest_provenance: string | null;
      latest_summary_payload: Record<string, unknown> | null;
      latest_change_reason: string | null;
      latest_review_outcome: string | null;
      latest_review_note: string | null;
      latest_reviewed_at: string | null;
      open_clarifications: string;
      public_token_reference: string | null;
      token_state: string | null;
    }>(
      `SELECT
         rr.id,
         rr.care_mission_id,
         cm.mission_code,
         cm.current_state AS mission_state,
         rr.attempt_sequence,
         rr.status,
         rr.required_capability_code,
         rr.clinical_priority_basis,
         rr.affordability_note,
         rr.current_packet_version,
         rr.version_number,
         rr.capacity_confirmation_state,
         rr.arrival_status,
         rr.eta_source,
         rr.is_simulated_eta,
         rr.created_at,
         rr.updated_at,
         rh.name AS receiving_hospital_name,
         rh.facility_code AS receiving_hospital_code,
         so.name AS sending_org_name,
         pp.id AS patient_profile_id,
         pp.patient_ref_code,
         pp.display_name AS patient_display_name,
         pp.preferred_language,
         pp.coordination_notes,
         az.name AS zone_name,
         cm.jurisdiction_code,
         ic.display_name AS incident_category_name,
         er.reported_severity,
         ilr.location_label,
         lpv.information_provenance AS latest_provenance,
         lpv.summary_payload AS latest_summary_payload,
         lpv.change_reason AS latest_change_reason,
         lrev.review_outcome AS latest_review_outcome,
         lrev.review_note AS latest_review_note,
         lrev.reviewed_at AS latest_reviewed_at,
         (
           SELECT COUNT(*)::text FROM referral_clarifications rc
           WHERE rc.referral_request_id = rr.id AND rc.status = 'OPEN'
         ) AS open_clarifications,
         ltok.public_reference AS public_token_reference,
         ltok.token_state
       FROM referral_requests rr
       JOIN care_missions cm ON cm.id = rr.care_mission_id
       JOIN organizations so ON so.id = rr.sending_organization_id
       LEFT JOIN hospitals rh ON rh.id = rr.receiving_hospital_id
       LEFT JOIN patient_profiles pp ON pp.id = cm.patient_profile_id
       LEFT JOIN ambulance_service_zones az ON az.id = cm.service_zone_id
       LEFT JOIN emergency_requests er ON er.id = cm.emergency_request_id
       LEFT JOIN incident_categories ic ON ic.id = er.incident_category_id
       LEFT JOIN incident_location_records ilr ON ilr.id = cm.location_record_id
       LEFT JOIN LATERAL (
         SELECT rpv.id, rpv.information_provenance, rpv.summary_payload, rpv.change_reason
         FROM referral_packets rp
         JOIN referral_packet_versions rpv ON rpv.referral_packet_id = rp.id
         WHERE rp.referral_request_id = rr.id
         ORDER BY rpv.version_number DESC
         LIMIT 1
       ) lpv ON TRUE
       LEFT JOIN LATERAL (
         SELECT rrr.review_outcome, rrr.review_note, rrr.reviewed_at
         FROM referral_review_records rrr
         WHERE rrr.referral_packet_version_id = lpv.id
         ORDER BY rrr.reviewed_at DESC
         LIMIT 1
       ) lrev ON TRUE
       LEFT JOIN LATERAL (
         SELECT rt.public_reference, rt.token_state
         FROM referral_tokens rt
         WHERE rt.referral_request_id = rr.id
         ORDER BY rt.created_at DESC
         LIMIT 1
       ) ltok ON TRUE
       WHERE cm.tenant_id = $1
         AND (
           rr.created_by_user_id = $2
           OR rr.sending_organization_id = ANY($3::uuid[])
           OR rh.organization_id = ANY($3::uuid[])
           OR EXISTS (
             SELECT 1 FROM mission_participants mp
             WHERE mp.care_mission_id = cm.id
               AND (mp.user_id = $2 OR mp.organization_id = ANY($3::uuid[]))
           )
         )
       ORDER BY rr.updated_at DESC
       LIMIT 40`,
      [principal.tenantId, principal.userId, ctx.organizationIds]
    ),
    ctx.primaryOrgId
      ? db.query(
          `SELECT id, facility_code, name, operating_status, address_line, jurisdiction_code
           FROM hospitals
           WHERE tenant_id = $1 AND organization_id = $2
           LIMIT 1`,
          [principal.tenantId, ctx.primaryOrgId]
        )
      : Promise.resolve({ rows: [] as Record<string, unknown>[] }),
  ]);

  const authorizedMissionIds = Array.from(
    new Set(packetsRes.rows.map((p) => p.care_mission_id))
  );

  // Also load missions where clinician is a direct participant even if no referral exists yet
  const missionsRes = await db.query<{
    id: string;
    mission_code: string;
    current_state: string;
    jurisdiction_code: string;
    updated_at: string;
    created_at: string;
    patient_profile_id: string | null;
    patient_ref_code: string | null;
    patient_display_name: string | null;
    preferred_language: string | null;
    affordability_preference: string | null;
    coordination_notes: string | null;
    zone_name: string | null;
    location_label: string | null;
    incident_category_name: string | null;
    reported_severity: string | null;
  }>(
    `SELECT
       cm.id, cm.mission_code, cm.current_state, cm.jurisdiction_code,
       cm.updated_at, cm.created_at,
       pp.id AS patient_profile_id, pp.patient_ref_code, pp.display_name AS patient_display_name,
       pp.preferred_language, pp.affordability_preference, pp.coordination_notes,
       az.name AS zone_name, ilr.location_label,
       ic.display_name AS incident_category_name, er.reported_severity
     FROM care_missions cm
     LEFT JOIN patient_profiles pp ON pp.id = cm.patient_profile_id
     LEFT JOIN ambulance_service_zones az ON az.id = cm.service_zone_id
     LEFT JOIN incident_location_records ilr ON ilr.id = cm.location_record_id
     LEFT JOIN emergency_requests er ON er.id = cm.emergency_request_id
     LEFT JOIN incident_categories ic ON ic.id = er.incident_category_id
     WHERE cm.tenant_id = $1
       AND (
         cm.id = ANY($2::uuid[])
         OR EXISTS (
           SELECT 1 FROM mission_participants mp
           WHERE mp.care_mission_id = cm.id
             AND (mp.user_id = $3 OR mp.organization_id = ANY($4::uuid[]))
         )
       )
     ORDER BY cm.updated_at DESC
     LIMIT 30`,
    [principal.tenantId, authorizedMissionIds, principal.userId, ctx.organizationIds]
  );

  const allMissionIds = Array.from(new Set(missionsRes.rows.map((m) => m.id)));

  const [timelineRes, notesRes, docsRes] =
    allMissionIds.length > 0
      ? await Promise.all([
          db.query(
            `SELECT me.id, me.care_mission_id, cm.mission_code, me.event_type,
                    me.actor_role, me.reason, me.previous_state, me.new_state,
                    me.event_occurred_at, me.visibility_scope
             FROM mission_events me
             JOIN care_missions cm ON cm.id = me.care_mission_id
             WHERE me.care_mission_id = ANY($1::uuid[])
               AND me.visibility_scope IN ('PUBLIC_STATUS', 'PATIENT_VISIBLE', 'CARE_TEAM')
             ORDER BY me.event_occurred_at DESC
             LIMIT 30`,
            [allMissionIds]
          ),
          db.query(
            `SELECT mn.id, mn.care_mission_id, cm.mission_code, mn.visibility_scope,
                    mn.body, mn.created_at, u.display_name AS author_name
             FROM mission_notes mn
             JOIN care_missions cm ON cm.id = mn.care_mission_id
             JOIN users u ON u.id = mn.author_user_id
             WHERE mn.care_mission_id = ANY($1::uuid[])
               AND mn.visibility_scope IN ('CARE_TEAM', 'PATIENT_VISIBLE')
             ORDER BY mn.created_at DESC
             LIMIT 30`,
            [allMissionIds]
          ),
          db.query(
            `SELECT md.id, md.care_mission_id, cm.mission_code, md.document_kind,
                    md.storage_key, md.visibility_scope, md.created_at
             FROM mission_documents md
             JOIN care_missions cm ON cm.id = md.care_mission_id
             WHERE md.care_mission_id = ANY($1::uuid[])
               AND md.visibility_scope IN ('CLINICIAN', 'HOSPITAL')
             ORDER BY md.created_at DESC
             LIMIT 25`,
            [allMissionIds]
          ),
        ])
      : [
          { rows: [] as Record<string, unknown>[] },
          { rows: [] as Record<string, unknown>[] },
          { rows: [] as Record<string, unknown>[] },
        ];

  const packets = packetsRes.rows.map((p) => ({
    ...p,
    open_clarifications: Number(p.open_clarifications),
  }));

  const pendingReviews = packets.filter(
    (p) =>
      p.latest_review_outcome !== 'APPROVED' &&
      !['DECLINED', 'CANCELLED', 'EXPIRED', 'WITHDRAWN', 'SUPERSEDED'].includes(p.status)
  ).length;

  const openClarifications = packets.reduce((sum, p) => sum + p.open_clarifications, 0);
  const emergencyCases = missionsRes.rows.filter(
    (m) =>
      !['CLOSED', 'CANCELLED', 'HANDOVER_COMPLETE'].includes(m.current_state)
  ).length;
  const handoverAcknowledged = packets.filter(
    (p) => p.status === 'HANDOVER_ACKNOWLEDGED'
  ).length;

  sendSuccess(res, 200, {
    capturedAt: new Date().toISOString(),
    clinician: ctx.clinician ?? {
      id: null,
      organization_id: ctx.primaryOrgId,
      organization_name:
        principal.memberships.find((m) => m.organizationId === ctx.primaryOrgId)
          ?.organizationName ?? 'Clinical Workspace',
      display_name: principal.displayName,
      specialty_area: 'Unassigned Specialty',
      license_reference: null,
      status: 'ACTIVE',
      is_demo: true,
    },
    hospital: hospRes.rows[0] ?? null,
    credentials: credRes.rows,
    authorizations: authRes.rows,
    permissionSummary: {
      canReview,
      canAuthor,
      matchedPermissionScheme: principal.permissions.some((p) => p.includes(':'))
        ? principal.permissions.some((p) => p.includes('.'))
          ? 'MIXED_COLON_AND_DOT'
          : 'COLON'
        : 'DOT',
    },
    counts: {
      patients: missionsRes.rows.filter((m) => Boolean(m.patient_profile_id)).length,
      missions: missionsRes.rows.length,
      emergencyCases,
      pendingReviews,
      openClarifications,
      totalPackets: packets.length,
      handoverAcknowledged,
      documents: docsRes.rows.length,
      notes: notesRes.rows.length,
    },
    departments: deptRes.rows,
    missions: missionsRes.rows,
    packets,
    timeline: timelineRes.rows,
    notes: notesRes.rows,
    documents: docsRes.rows,
    integrations: {
      vitalsTelemetryConfigured: false,
      diagnosticImagingConfigured: false,
      aiAssistantConfigured: false,
      liveRoutingConfigured: false,
      externalMessagingConfigured: false,
    },
  });
});

// GET /api/v1/clinicians/packets
cliniciansRouter.get('/packets', async (_req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const fallbackOrgIds = principal.memberships
    .filter((m) => m.workspaceType === 'CLINICIAN' && m.organizationId)
    .map((m) => m.organizationId as string);
  const ctx = await resolveClinicianContext(
    db,
    principal.tenantId,
    principal.userId,
    fallbackOrgIds,
    principal.displayName
  );

  const packetsRes = await db.query(
    `SELECT rr.id, rr.care_mission_id, cm.mission_code, rr.status,
            rr.required_capability_code, rr.attempt_sequence,
            rr.current_packet_version, rr.version_number,
            rr.capacity_confirmation_state, rr.updated_at,
            rh.name AS receiving_hospital_name,
            pp.patient_ref_code, pp.display_name AS patient_display_name
     FROM referral_requests rr
     JOIN care_missions cm ON cm.id = rr.care_mission_id
     LEFT JOIN hospitals rh ON rh.id = rr.receiving_hospital_id
     LEFT JOIN patient_profiles pp ON pp.id = cm.patient_profile_id
     WHERE cm.tenant_id = $1
       AND (
         rr.created_by_user_id = $2
         OR rr.sending_organization_id = ANY($3::uuid[])
         OR rh.organization_id = ANY($3::uuid[])
         OR EXISTS (
           SELECT 1 FROM mission_participants mp
           WHERE mp.care_mission_id = cm.id
             AND (mp.user_id = $2 OR mp.organization_id = ANY($3::uuid[]))
         )
       )
     ORDER BY rr.updated_at DESC
     LIMIT 50`,
    [principal.tenantId, principal.userId, ctx.organizationIds]
  );

  sendSuccess(res, 200, { packets: packetsRes.rows });
});

// GET /api/v1/clinicians/packets/:referralId
cliniciansRouter.get('/packets/:referralId', async (req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const referralId = String(req.params['referralId'] ?? '');
  const fallbackOrgIds = principal.memberships
    .filter((m) => m.workspaceType === 'CLINICIAN' && m.organizationId)
    .map((m) => m.organizationId as string);
  const ctx = await resolveClinicianContext(
    db,
    principal.tenantId,
    principal.userId,
    fallbackOrgIds,
    principal.displayName
  );

  const authRef = await verifyAuthorizedReferral(
    db,
    principal.tenantId,
    principal.userId,
    ctx.organizationIds,
    referralId
  );

  const [
    detailRes,
    versionsRes,
    reviewsRes,
    clarificationsRes,
    decisionsRes,
    notesRes,
    docsRes,
    eventsRes,
    tokensRes,
  ] = await Promise.all([
    db.query<{
      id: string;
      status: string;
      current_packet_version: number;
      version_number: number;
      required_capability_code: string;
      clinical_priority_basis: string;
      affordability_note: string | null;
      capacity_confirmation_state: string | null;
      capacity_confirmation_source: string | null;
      receiving_instructions: string | null;
      arrival_status: string | null;
      eta_source: string | null;
      is_simulated_eta: boolean | null;
      created_at: string;
      updated_at: string;
      mission_code: string;
      mission_state: string;
      receiving_hospital_name: string | null;
      sending_org_name: string;
      patient_ref_code: string | null;
      patient_display_name: string | null;
      preferred_language: string | null;
      coordination_notes: string | null;
      incident_category_name: string | null;
      reported_severity: string | null;
      zone_name: string | null;
      location_label: string | null;
    }>(
      `SELECT rr.id, rr.status, rr.current_packet_version, rr.version_number,
              rr.required_capability_code, rr.clinical_priority_basis, rr.affordability_note,
              rr.capacity_confirmation_state, rr.capacity_confirmation_source,
              rr.receiving_instructions, rr.arrival_status, rr.eta_source, rr.is_simulated_eta,
              rr.created_at, rr.updated_at,
              cm.mission_code, cm.current_state AS mission_state,
              rh.name AS receiving_hospital_name, so.name AS sending_org_name,
              pp.patient_ref_code, pp.display_name AS patient_display_name,
              pp.preferred_language, pp.coordination_notes,
              ic.display_name AS incident_category_name, er.reported_severity,
              az.name AS zone_name, ilr.location_label
       FROM referral_requests rr
       JOIN care_missions cm ON cm.id = rr.care_mission_id
       JOIN organizations so ON so.id = rr.sending_organization_id
       LEFT JOIN hospitals rh ON rh.id = rr.receiving_hospital_id
       LEFT JOIN patient_profiles pp ON pp.id = cm.patient_profile_id
       LEFT JOIN emergency_requests er ON er.id = cm.emergency_request_id
       LEFT JOIN incident_categories ic ON ic.id = er.incident_category_id
       LEFT JOIN ambulance_service_zones az ON az.id = cm.service_zone_id
       LEFT JOIN incident_location_records ilr ON ilr.id = cm.location_record_id
       WHERE rr.id = $1
       LIMIT 1`,
      [referralId]
    ),
    db.query<{
      id: string;
      version_number: number;
      information_provenance: string;
      summary_payload: Record<string, unknown>;
      change_reason: string;
      requires_reacknowledgement: boolean;
      created_at: string;
      author_name: string | null;
    }>(
      `SELECT rpv.id, rpv.version_number, rpv.information_provenance,
              rpv.summary_payload, rpv.change_reason, rpv.requires_reacknowledgement,
              rpv.created_at, u.display_name AS author_name
       FROM referral_packets rp
       JOIN referral_packet_versions rpv ON rpv.referral_packet_id = rp.id
       LEFT JOIN users u ON u.id = rpv.authored_by_user_id
       WHERE rp.referral_request_id = $1
       ORDER BY rpv.version_number DESC`,
      [referralId]
    ),
    db.query<{
      id: string;
      referral_packet_version_id: string;
      version_number: number;
      review_outcome: string;
      review_note: string | null;
      reviewed_at: string;
      reviewer_name: string;
    }>(
      `SELECT rrr.id, rrr.referral_packet_version_id, rpv.version_number,
              rrr.review_outcome, rrr.review_note, rrr.reviewed_at,
              u.display_name AS reviewer_name
       FROM referral_review_records rrr
       JOIN referral_packet_versions rpv ON rpv.id = rrr.referral_packet_version_id
       JOIN referral_packets rp ON rp.id = rpv.referral_packet_id
       JOIN users u ON u.id = rrr.reviewer_user_id
       WHERE rp.referral_request_id = $1
       ORDER BY rrr.reviewed_at DESC`,
      [referralId]
    ),
    db.query<{
      id: string;
      question: string;
      response_text: string | null;
      status: string;
      requested_at: string;
      responded_at: string | null;
      requester_name: string;
    }>(
      `SELECT rc.id, rc.question, rc.response_text, rc.status,
              rc.requested_at, rc.responded_at, u.display_name AS requester_name
       FROM referral_clarifications rc
       JOIN users u ON u.id = rc.requested_by_user_id
       WHERE rc.referral_request_id = $1
       ORDER BY rc.requested_at DESC`,
      [referralId]
    ),
    db.query(
      `SELECT rd.id, rd.decision, rd.decline_reason_code, rd.reason_detail,
              rd.conditions_note, rd.acknowledged_version_number, rd.decided_at,
              h.name AS hospital_name, u.display_name AS decided_by_name
       FROM referral_decisions rd
       JOIN hospitals h ON h.id = rd.hospital_id
       JOIN users u ON u.id = rd.decided_by_user_id
       WHERE rd.referral_request_id = $1
       ORDER BY rd.decided_at DESC`,
      [referralId]
    ),
    db.query(
      `SELECT mn.id, mn.visibility_scope, mn.body, mn.created_at,
              u.display_name AS author_name
       FROM mission_notes mn
       JOIN users u ON u.id = mn.author_user_id
       WHERE mn.care_mission_id = $1
         AND mn.visibility_scope IN ('CARE_TEAM', 'PATIENT_VISIBLE')
       ORDER BY mn.created_at DESC`,
      [authRef.care_mission_id]
    ),
    db.query(
      `SELECT id, document_kind, storage_key, visibility_scope, created_at
       FROM mission_documents
       WHERE care_mission_id = $1
         AND visibility_scope IN ('CLINICIAN', 'HOSPITAL')
       ORDER BY created_at DESC`,
      [authRef.care_mission_id]
    ),
    db.query(
      `SELECT id, event_type, actor_role, reason, previous_state, new_state,
              event_occurred_at, visibility_scope
       FROM mission_events
       WHERE care_mission_id = $1
         AND visibility_scope IN ('PUBLIC_STATUS', 'PATIENT_VISIBLE', 'CARE_TEAM')
       ORDER BY event_occurred_at DESC
       LIMIT 25`,
      [authRef.care_mission_id]
    ),
    db.query(
      `SELECT public_reference, token_state, version_number, created_at, expires_at
       FROM referral_tokens
       WHERE referral_request_id = $1
       ORDER BY created_at DESC`,
      [referralId]
    ),
  ]);

  const detail = detailRes.rows[0]!;
  const latestVersion = versionsRes.rows[0];
  const latestReview = reviewsRes.rows[0];
  const openClarCount = clarificationsRes.rows.filter((c) => c.status === 'OPEN').length;

  sendSuccess(res, 200, {
    packet: detail,
    versions: versionsRes.rows,
    reviews: reviewsRes.rows,
    clarifications: clarificationsRes.rows,
    decisions: decisionsRes.rows,
    notes: notesRes.rows,
    documents: docsRes.rows,
    events: eventsRes.rows,
    tokens: tokensRes.rows,
    deterministicSummary: buildDeterministicRecordSummary({
      packetStatus: detail.status,
      currentVersion: detail.current_packet_version,
      latestProvenance: latestVersion?.information_provenance ?? null,
      reviewOutcome: latestReview?.review_outcome ?? null,
      openClarifications: openClarCount,
      capacityState: detail.capacity_confirmation_state,
      isSimulatedEta: detail.is_simulated_eta,
      hasPatientProfile: Boolean(detail.patient_ref_code),
      hasDocument: docsRes.rows.length > 0,
      noteCount: notesRes.rows.length,
    }),
  });
});

// POST /api/v1/clinicians/packets/:referralId/notes
cliniciansRouter.post(
  '/packets/:referralId/notes',
  requireCsrf,
  validateRequest({ body: AddClinicalNoteSchema }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const referralId = String(req.params['referralId'] ?? '');
    const fallbackOrgIds = principal.memberships
      .filter((m) => m.workspaceType === 'CLINICIAN' && m.organizationId)
      .map((m) => m.organizationId as string);
    const ctx = await resolveClinicianContext(
      db,
      principal.tenantId,
      principal.userId,
      fallbackOrgIds,
      principal.displayName
    );

    const authRef = await verifyAuthorizedReferral(
      db,
      principal.tenantId,
      principal.userId,
      ctx.organizationIds,
      referralId
    );

    const nowIso = new Date().toISOString();
    const idemKey: string | undefined = req.body.idempotencyKey;
    const requestHash = idemKey
      ? computeRequestFingerprint({
          referralId,
          careMissionId: authRef.care_mission_id,
          body: req.body.body,
        })
      : '';

    const noteResult = await db.withTransaction(async (tx) => {
      if (idemKey) {
        await acquireIdempotencyLock(tx, principal.tenantId, idemKey);
        const idem = await lookupIdempotencyRecord(tx, {
          tenantId: principal.tenantId,
          key: idemKey,
          expectedScope: 'CLINICIAN_NOTE',
          actorUserId: principal.userId,
          requestHash,
        });
        if (idem.hit && idem.resultEntityId) {
          const existing = await tx.query<{
            id: string;
            care_mission_id: string;
            visibility_scope: string;
            body: string;
            created_at: string;
          }>(
            `SELECT id, care_mission_id, visibility_scope, body, created_at FROM mission_notes WHERE id = $1`,
            [idem.resultEntityId]
          );
          if (existing.rows[0]) {
            return { deduplicated: true, noteRow: existing.rows[0] };
          }
        }
      }

      const inserted = await tx.query<{
        id: string;
        care_mission_id: string;
        visibility_scope: string;
        body: string;
        created_at: string;
      }>(
        `INSERT INTO mission_notes (care_mission_id, author_user_id, visibility_scope, body, created_at)
         VALUES ($1, $2, 'CARE_TEAM', $3, $4)
         RETURNING id, care_mission_id, visibility_scope, body, created_at`,
        [authRef.care_mission_id, principal.userId, req.body.body, nowIso]
      );
      const noteRow = inserted.rows[0]!;

      await tx.query(
        `INSERT INTO audit_events (
           tenant_id, actor_user_id, actor_role, organization_id, action,
           entity_type, entity_id, new_state_ref, reason, source, event_timestamp
         ) VALUES ($1,$2,'CLINICIAN',$3,'CLINICIAN_NOTE_ADDED','mission_notes',$4,$5,$6,'API',$7)`,
        [
          principal.tenantId,
          principal.userId,
          ctx.primaryOrgId,
          noteRow.id,
          JSON.stringify({ referralId, careMissionId: authRef.care_mission_id, visibility: 'CARE_TEAM' }),
          'Clinician care-team coordination note appended.',
          nowIso,
        ]
      );

      await enqueueDomainEvent(tx, {
        tenantId: principal.tenantId,
        eventType: 'clinical.note.added',
        channelScope: 'MISSION',
        visibilityScope: 'CARE_TEAM',
        careMissionId: authRef.care_mission_id,
        targetOrgId: ctx.primaryOrgId ?? null,
        payload: {
          referralId,
          noteId: noteRow.id,
          careMissionId: authRef.care_mission_id,
        },
        isSimulated: false,
        occurredAt: nowIso,
      });

      if (idemKey) {
        await recordIdempotencyKey(tx, {
          tenantId: principal.tenantId,
          key: idemKey,
          eventScope: 'CLINICIAN_NOTE',
          actorUserId: principal.userId,
          requestHash,
          resultEntityType: 'mission_note',
          resultEntityId: noteRow.id,
        });
      }

      return { deduplicated: false, noteRow };
    });

    sendSuccess(res, noteResult.deduplicated ? 200 : 201, {
      deduplicated: noteResult.deduplicated,
      note: {
        ...noteResult.noteRow,
        author_name: principal.displayName,
      },
    });
  }
);

// POST /api/v1/clinicians/packets/:referralId/clarification
cliniciansRouter.post(
  '/packets/:referralId/clarification',
  requireCsrf,
  validateRequest({ body: RequestClarificationSchema }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    if (!hasReviewPermission(principal.permissions) && !hasAuthorPermission(principal.permissions)) {
      throw new AppError({
        statusCode: 403,
        code: 'CLINICIAN_PERMISSION_DENIED',
        message: 'You do not have referral review or authoring permission.',
      });
    }

    const referralId = String(req.params['referralId'] ?? '');
    const fallbackOrgIds = principal.memberships
      .filter((m) => m.workspaceType === 'CLINICIAN' && m.organizationId)
      .map((m) => m.organizationId as string);
    const ctx = await resolveClinicianContext(
      db,
      principal.tenantId,
      principal.userId,
      fallbackOrgIds,
      principal.displayName
    );

    const authRef = await verifyAuthorizedReferral(
      db,
      principal.tenantId,
      principal.userId,
      ctx.organizationIds,
      referralId
    );

    const nowIso = new Date().toISOString();
    const inserted = await db.query<{
      id: string;
      referral_request_id: string;
      question: string;
      status: string;
      requested_at: string;
    }>(
      `INSERT INTO referral_clarifications (
         referral_request_id, requested_by_user_id, question, status, requested_at
       ) VALUES ($1, $2, $3, 'OPEN', $4)
       RETURNING id, referral_request_id, question, status, requested_at`,
      [referralId, principal.userId, req.body.question, nowIso]
    );
    const clarRow = inserted.rows[0]!;

    // Move referral to NEEDS_CLARIFICATION only if still in early pre-decision state
    if (['DRAFT', 'SUBMITTED', 'PENDING'].includes(authRef.status)) {
      await db.query(
        `UPDATE referral_requests
         SET status = 'NEEDS_CLARIFICATION',
             version_number = version_number + 1,
             updated_at = $2
         WHERE id = $1 AND status IN ('DRAFT', 'SUBMITTED', 'PENDING')`,
        [referralId, nowIso]
      );
    }

    await db.query(
      `INSERT INTO audit_events (
         tenant_id, actor_user_id, actor_role, organization_id, action,
         entity_type, entity_id, new_state_ref, reason, source, event_timestamp
       ) VALUES ($1,$2,'CLINICIAN',$3,'REFERRAL_CLARIFICATION_REQUESTED','referral_clarifications',$4,$5,$6,'API',$7)`,
      [
        principal.tenantId,
        principal.userId,
        ctx.primaryOrgId,
        clarRow.id,
        JSON.stringify({ referralId, status: 'OPEN' }),
        'Clinician requested clarification on referral packet.',
        nowIso,
      ]
    );

    sendSuccess(res, 201, {
      clarification: {
        ...clarRow,
        requester_name: principal.displayName,
      },
    });
  }
);

// POST /api/v1/clinicians/packets/:referralId/review
cliniciansRouter.post(
  '/packets/:referralId/review',
  requireCsrf,
  validateRequest({ body: SubmitPacketReviewSchema }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    if (!hasReviewPermission(principal.permissions)) {
      throw new AppError({
        statusCode: 403,
        code: 'CLINICIAN_REVIEW_PERMISSION_DENIED',
        message: 'Requires referral.review permission.',
      });
    }

    const referralId = String(req.params['referralId'] ?? '');
    const fallbackOrgIds = principal.memberships
      .filter((m) => m.workspaceType === 'CLINICIAN' && m.organizationId)
      .map((m) => m.organizationId as string);
    const ctx = await resolveClinicianContext(
      db,
      principal.tenantId,
      principal.userId,
      fallbackOrgIds,
      principal.displayName
    );

    const authRef = await verifyAuthorizedReferral(
      db,
      principal.tenantId,
      principal.userId,
      ctx.organizationIds,
      referralId
    );

    if (
      typeof req.body.expectedReferralVersion === 'number' &&
      req.body.expectedReferralVersion !== authRef.version_number
    ) {
      throw new AppError({
        statusCode: 409,
        code: 'VERSION_CONFLICT',
        message: `Referral packet was updated (expected v${req.body.expectedReferralVersion}, current v${authRef.version_number}). Refresh before submitting review.`,
      });
    }

    const targetVersionNum = req.body.packetVersionNumber ?? authRef.current_packet_version;
    const versionRes = await db.query<{ id: string; version_number: number }>(
      `SELECT rpv.id, rpv.version_number
       FROM referral_packets rp
       JOIN referral_packet_versions rpv ON rpv.referral_packet_id = rp.id
       WHERE rp.referral_request_id = $1 AND rpv.version_number = $2
       LIMIT 1`,
      [referralId, targetVersionNum]
    );

    const targetVersion = versionRes.rows[0];
    if (!targetVersion) {
      throw new AppError({
        statusCode: 404,
        code: 'PACKET_VERSION_NOT_FOUND',
        message: `Referral packet version v${targetVersionNum} does not exist.`,
      });
    }

    const nowIso = new Date().toISOString();
    const idemKey: string | undefined = req.body.idempotencyKey;
    const requestHash = idemKey
      ? computeRequestFingerprint({
          referralId,
          packetVersionId: targetVersion.id,
          outcome: req.body.outcome,
          reviewNote: req.body.reviewNote,
        })
      : '';

    const reviewResult = await db.withTransaction(async (tx) => {
      if (idemKey) {
        await acquireIdempotencyLock(tx, principal.tenantId, idemKey);
        const idem = await lookupIdempotencyRecord(tx, {
          tenantId: principal.tenantId,
          key: idemKey,
          expectedScope: 'CLINICIAN_REVIEW',
          actorUserId: principal.userId,
          requestHash,
        });
        if (idem.hit && idem.resultEntityId) {
          const existing = await tx.query<{
            id: string;
            referral_packet_version_id: string;
            review_outcome: string;
            review_note: string | null;
            reviewed_at: string;
          }>(
            `SELECT id, referral_packet_version_id, review_outcome, review_note, reviewed_at
             FROM referral_review_records WHERE id = $1`,
            [idem.resultEntityId]
          );
          if (existing.rows[0]) {
            return { deduplicated: true, reviewRow: existing.rows[0] };
          }
        }
      }

      const inserted = await tx.query<{
        id: string;
        referral_packet_version_id: string;
        review_outcome: string;
        review_note: string | null;
        reviewed_at: string;
      }>(
        `INSERT INTO referral_review_records (
           referral_packet_version_id, reviewer_user_id, review_outcome, review_note, reviewed_at
         ) VALUES ($1, $2, $3, $4, $5)
         RETURNING id, referral_packet_version_id, review_outcome, review_note, reviewed_at`,
        [targetVersion.id, principal.userId, req.body.outcome, req.body.reviewNote, nowIso]
      );
      const reviewRow = inserted.rows[0]!;

      await tx.query(
        `INSERT INTO audit_events (
           tenant_id, actor_user_id, actor_role, organization_id, action,
           entity_type, entity_id, new_state_ref, reason, source, event_timestamp
         ) VALUES ($1,$2,'CLINICIAN',$3,'REFERRAL_PACKET_REVIEWED','referral_review_records',$4,$5,$6,'API',$7)`,
        [
          principal.tenantId,
          principal.userId,
          ctx.primaryOrgId,
          reviewRow.id,
          JSON.stringify({
            referralId,
            packetVersionNumber: targetVersion.version_number,
            reviewOutcome: req.body.outcome,
            doesNotAutoAcceptHospitalReferral: true,
          }),
          'Clinician packet review recorded; receiving hospital acceptance remains explicit.',
          nowIso,
        ]
      );

      await enqueueDomainEvent(tx, {
        tenantId: principal.tenantId,
        eventType: 'referral.review.started',
        channelScope: 'MISSION',
        visibilityScope: 'CARE_TEAM',
        careMissionId: authRef.care_mission_id,
        targetOrgId: ctx.primaryOrgId ?? null,
        payload: {
          referralId,
          reviewId: reviewRow.id,
          packetVersionNumber: targetVersion.version_number,
          reviewOutcome: req.body.outcome,
        },
        isSimulated: false,
        occurredAt: nowIso,
      });

      if (idemKey) {
        await recordIdempotencyKey(tx, {
          tenantId: principal.tenantId,
          key: idemKey,
          eventScope: 'CLINICIAN_REVIEW',
          actorUserId: principal.userId,
          requestHash,
          resultEntityType: 'referral_review',
          resultEntityId: reviewRow.id,
        });
      }

      return { deduplicated: false, reviewRow };
    });

    sendSuccess(res, reviewResult.deduplicated ? 200 : 201, {
      deduplicated: reviewResult.deduplicated,
      review: {
        ...reviewResult.reviewRow,
        version_number: targetVersion.version_number,
        reviewer_name: principal.displayName,
      },
      notice:
        'Packet review recorded. This does not automatically accept or decline the receiving hospital referral.',
    });
  }
);

const RecordHandoverSchema = z
  .object({
    handoverStatus: z.enum(['ACKNOWLEDGED', 'EXCEPTION_HANDOVER']),
    handoverNotes: z.string().trim().max(1500).optional(),
    exceptionReason: z.string().trim().max(800).optional(),
  })
  .refine(
    (d) =>
      d.handoverStatus !== 'EXCEPTION_HANDOVER' ||
      (d.exceptionReason && d.exceptionReason.trim().length >= 5),
    {
      message: 'exceptionReason (min 5 characters) is required for EXCEPTION_HANDOVER.',
      path: ['exceptionReason'],
    }
  );

// GET /api/v1/clinicians/packets/:referralId/handover-summary
// Evidence-grounded summary strictly from recorded DB rows — never fabricates missing clinical values!
cliniciansRouter.get('/packets/:referralId/handover-summary', async (req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const referralId = String(req.params['referralId'] ?? '');
  const fallbackOrgIds = principal.memberships
    .filter((m) => m.workspaceType === 'CLINICIAN' && m.organizationId)
    .map((m) => m.organizationId as string);
  const ctx = await resolveClinicianContext(
    db,
    principal.tenantId,
    principal.userId,
    fallbackOrgIds,
    principal.displayName
  );
  const authRef = await verifyAuthorizedReferral(
    db,
    principal.tenantId,
    principal.userId,
    ctx.organizationIds,
    referralId
  );

  const [missionRes, assessmentRes, notesRes, clarRes, handoversRes, ambRes] = await Promise.all([
    db.query<{
      id: string;
      mission_code: string;
      current_state: string;
      jurisdiction_code: string;
      reported_severity: string | null;
      incident_category: string | null;
      location_label: string | null;
      patient_ref_code: string | null;
      patient_display_name: string | null;
      coordination_notes: string | null;
      receiving_hospital_id: string | null;
      receiving_hospital_name: string | null;
      referral_status: string;
      arrival_status: string | null;
      capacity_confirmation_state: string | null;
      required_capability_code: string;
      clinical_priority_basis: string;
      eta_min_seconds: number | null;
      eta_max_seconds: number | null;
      eta_source: string | null;
      is_simulated_eta: boolean | null;
      accepted_at: string | null;
      updated_at: string;
    }>(
      `SELECT cm.id, cm.mission_code, cm.current_state, cm.jurisdiction_code,
              er.reported_severity, ic.display_name AS incident_category,
              loc.location_label, pp.patient_ref_code, pp.display_name AS patient_display_name,
              pp.coordination_notes,
              rr.receiving_hospital_id, h.name AS receiving_hospital_name,
              rr.status AS referral_status, rr.arrival_status,
              rr.capacity_confirmation_state, rr.required_capability_code,
              rr.clinical_priority_basis, rr.eta_min_seconds, rr.eta_max_seconds,
              rr.eta_source, rr.is_simulated_eta, rr.accepted_at, rr.updated_at
       FROM referral_requests rr
       JOIN care_missions cm ON cm.id = rr.care_mission_id
       JOIN emergency_requests er ON er.id = cm.emergency_request_id
       LEFT JOIN incident_categories ic ON ic.id = er.incident_category_id
       LEFT JOIN incident_location_records loc ON loc.id = cm.location_record_id
       LEFT JOIN patient_profiles pp ON pp.id = cm.patient_profile_id
       LEFT JOIN hospitals h ON h.id = rr.receiving_hospital_id
       WHERE rr.id = $1 AND cm.tenant_id = $2
       LIMIT 1`,
      [referralId, principal.tenantId]
    ),
    db.query(
      `SELECT ea.id, ea.required_capability_code, ea.required_vehicle_category,
              ea.severity_classification, ea.operational_summary AS assessment_summary, ea.recorded_at
       FROM emergency_assessments ea
       JOIN care_missions cm ON cm.emergency_request_id = ea.emergency_request_id
       WHERE cm.id = $1
       ORDER BY ea.recorded_at DESC
       LIMIT 3`,
      [authRef.care_mission_id]
    ),
    db.query(
      `SELECT mn.id, mn.body AS note_body, mn.created_at, u.display_name AS author_name
       FROM mission_notes mn
       LEFT JOIN users u ON u.id = mn.author_user_id
       WHERE mn.care_mission_id = $1
       ORDER BY mn.created_at DESC
       LIMIT 10`,
      [authRef.care_mission_id]
    ),
    db.query(
      `SELECT id, question, response_text, status, requested_at, responded_at
       FROM referral_clarifications
       WHERE referral_request_id = $1
       ORDER BY requested_at DESC
       LIMIT 10`,
      [referralId]
    ),
    db.query(
      `SELECT id, handover_status, exception_reason, handover_notes, handed_over_at
       FROM referral_handover_records
       WHERE care_mission_id = $1
       ORDER BY handed_over_at DESC
       LIMIT 10`,
      [authRef.care_mission_id]
    ),
    db.query(
      `SELECT a.vehicle_code, aa.assignment_status, a.current_latitude, a.current_longitude, a.last_location_at
       FROM ambulance_assignments aa
       JOIN ambulances a ON a.id = aa.ambulance_id
       WHERE aa.care_mission_id = $1
       ORDER BY aa.assigned_at DESC
       LIMIT 1`,
      [authRef.care_mission_id]
    ),
  ]);

  const m = missionRes.rows[0];
  if (!m) {
    throw new AppError({
      statusCode: 404,
      code: 'REFERRAL_NOT_FOUND',
      message: 'Referral not found.',
    });
  }

  // Optional preliminary care offer lookup (safe if migration 0018 is unapplied)
  let latestCareOffer: Record<string, unknown> | null = null;
  try {
    const tblCheck = await db.query<{ exists: boolean }>(
      `SELECT EXISTS (
         SELECT 1 FROM information_schema.tables
         WHERE table_schema = current_schema() AND table_name = 'referral_care_offers'
       ) AS exists`
    );
    if (tblCheck.rows[0]?.exists) {
      const oRes = await db.query(
        `SELECT id, version_number, status, available_specialty, proposed_care_pathway,
                preparation_status, readiness_state, responsible_team, is_clinical_order, updated_at
         FROM referral_care_offers
         WHERE referral_request_id = $1 AND status IN ('SUBMITTED', 'ACKNOWLEDGED')
         ORDER BY version_number DESC
         LIMIT 1`,
        [referralId]
      );
      latestCareOffer = oRes.rows[0] ?? null;
    }
  } catch {
    latestCareOffer = null;
  }

  // Check if an actual bed admission (ADMITTED) exists in 0017 ledger
  let admissionRecorded = false;
  try {
    const tblCheck = await db.query<{ exists: boolean }>(
      `SELECT EXISTS (
         SELECT 1 FROM information_schema.tables
         WHERE table_schema = current_schema() AND table_name = 'hospital_bed_reservations'
       ) AS exists`
    );
    if (tblCheck.rows[0]?.exists) {
      const admRes = await db.query<{ cnt: string }>(
        `SELECT COUNT(*)::text AS cnt FROM hospital_bed_reservations
         WHERE care_mission_id = $1 AND status = 'ADMITTED'`,
        [authRef.care_mission_id]
      );
      admissionRecorded = Number(admRes.rows[0]?.cnt ?? 0) > 0;
    }
  } catch {
    admissionRecorded = false;
  }

  const amb = ambRes.rows[0] ?? null;
  const referralAccepted = m.referral_status === 'ACCEPTED' || m.referral_status === 'HANDOVER_ACKNOWLEDGED';
  const ambulanceArrived =
    m.arrival_status === 'ARRIVED' ||
    m.arrival_status === 'HANDOVER_INITIATED' ||
    m.arrival_status === 'HANDOVER_COMPLETED';
  const handoverRecorded = handoversRes.rows.length > 0;

  sendSuccess(res, 200, {
    generatedAt: new Date().toISOString(),
    disclaimer:
      'Operational handover summary built strictly from recorded facts. Missing fields are labeled UNKNOWN/NOT_RECORDED — never inferred.',
    missionId: m.id,
    missionCode: m.mission_code,
    missionState: m.current_state,
    referralId,
    referralStatus: m.referral_status,
    receivingHospital: m.receiving_hospital_name
      ? { id: m.receiving_hospital_id, name: m.receiving_hospital_name }
      : null,
    milestones: {
      referralAccepted,
      ambulanceArrived,
      handoverRecorded,
      admissionRecorded,
    },
    clinicalFacts: {
      patientReference: m.patient_ref_code ?? 'NOT_RECORDED',
      patientDisplayName: m.patient_display_name ?? 'NOT_RECORDED',
      incidentCategory: m.incident_category ?? 'UNKNOWN',
      reportedSeverity: m.reported_severity ?? 'UNKNOWN',
      allergies: 'UNKNOWN',
      medicationHistory: 'NOT_RECORDED',
      requiredCapabilityCode: m.required_capability_code,
      clinicalPriorityBasis: m.clinical_priority_basis,
      coordinationNotes: m.coordination_notes ?? 'NOT_RECORDED',
      locationLabel: m.location_label ?? 'UNKNOWN',
    },
    assessments: assessmentRes.rows,
    recentNotes: notesRes.rows,
    clarifications: clarRes.rows,
    transport: amb
      ? {
          vehicleCode: amb.vehicle_code,
          assignmentStatus: amb.assignment_status,
          hasGpsLocation: amb.current_latitude !== null && amb.current_longitude !== null,
          lastLocationAt: amb.last_location_at ?? 'UNAVAILABLE',
          etaMinSeconds: m.eta_min_seconds,
          etaMaxSeconds: m.eta_max_seconds,
          etaSource: m.eta_source ?? 'UNAVAILABLE',
          isSimulatedEta: Boolean(m.is_simulated_eta),
        }
      : null,
    preliminaryCareOffer: latestCareOffer,
    handoverRecords: handoversRes.rows,
  });
});

// GET /api/v1/clinicians/packets/:referralId/handovers
cliniciansRouter.get('/packets/:referralId/handovers', async (req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const referralId = String(req.params['referralId'] ?? '');
  const fallbackOrgIds = principal.memberships
    .filter((m) => m.workspaceType === 'CLINICIAN' && m.organizationId)
    .map((m) => m.organizationId as string);
  const ctx = await resolveClinicianContext(
    db,
    principal.tenantId,
    principal.userId,
    fallbackOrgIds,
    principal.displayName
  );
  const authRef = await verifyAuthorizedReferral(
    db,
    principal.tenantId,
    principal.userId,
    ctx.organizationIds,
    referralId
  );

  const rows = await db.query(
    `SELECT rh.id, rh.care_mission_id, rh.referral_request_id, rh.receiving_hospital_id,
            h.name AS receiving_hospital_name, rh.handover_status, rh.exception_reason,
            rh.handover_notes, rh.handed_over_at,
            u1.display_name AS acknowledged_by_name, u2.display_name AS handed_over_by_name
     FROM referral_handover_records rh
     JOIN hospitals h ON h.id = rh.receiving_hospital_id
     LEFT JOIN users u1 ON u1.id = rh.acknowledged_by_user_id
     LEFT JOIN users u2 ON u2.id = rh.handed_over_by_user_id
     WHERE rh.care_mission_id = $1
     ORDER BY rh.handed_over_at DESC
     LIMIT 50`,
    [authRef.care_mission_id]
  );
  sendSuccess(res, 200, { handovers: rows.rows });
});

// POST /api/v1/clinicians/packets/:referralId/handover
// Records an immutable clinical handover entry — NEVER accepts referrals or admits beds automatically!
cliniciansRouter.post(
  '/packets/:referralId/handover',
  requireCsrf,
  validateRequest({ body: RecordHandoverSchema }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const referralId = String(req.params['referralId'] ?? '');
    const fallbackOrgIds = principal.memberships
      .filter((m) => m.workspaceType === 'CLINICIAN' && m.organizationId)
      .map((m) => m.organizationId as string);
    const ctx = await resolveClinicianContext(
      db,
      principal.tenantId,
      principal.userId,
      fallbackOrgIds,
      principal.displayName
    );
    const authRef = await verifyAuthorizedReferral(
      db,
      principal.tenantId,
      principal.userId,
      ctx.organizationIds,
      referralId
    );
    if (!authRef.receiving_hospital_id) {
      throw new AppError({
        statusCode: 409,
        code: 'NO_RECEIVING_HOSPITAL',
        message: 'Referral has no designated receiving hospital for handover.',
      });
    }

    const tokRes = await db.query<{ id: string }>(
      `SELECT id FROM referral_tokens WHERE referral_request_id = $1 ORDER BY created_at DESC LIMIT 1`,
      [referralId]
    );
    const tokenId = tokRes.rows[0]?.id ?? null;
    if (req.body.handoverStatus === 'ACKNOWLEDGED' && !tokenId) {
      throw new AppError({
        statusCode: 409,
        code: 'REFERRAL_TOKEN_MISSING',
        message: 'ACKNOWLEDGED handover requires a valid referral token; use EXCEPTION_HANDOVER otherwise.',
      });
    }

    const nowIso = new Date().toISOString();
    const handover = await db.withTransaction(async (tx) => {
      const ins = await tx.query<{
        id: string;
        handover_status: string;
        handover_notes: string | null;
        exception_reason: string | null;
        handed_over_at: string;
      }>(
        `INSERT INTO referral_handover_records (
           care_mission_id, referral_request_id, referral_token_id,
           receiving_hospital_id, acknowledged_by_user_id, handed_over_by_user_id,
           handover_status, exception_reason, handover_notes, handed_over_at
         ) VALUES ($1,$2,$3,$4,$5,$5,$6,$7,$8,$9)
         RETURNING id, handover_status, handover_notes, exception_reason, handed_over_at`,
        [
          authRef.care_mission_id,
          referralId,
          tokenId,
          authRef.receiving_hospital_id,
          principal.userId,
          req.body.handoverStatus,
          req.body.exceptionReason?.trim() || null,
          req.body.handoverNotes?.trim() || null,
          nowIso,
        ]
      );
      const row = ins.rows[0]!;

      await tx.query(
        `INSERT INTO audit_events (
           tenant_id, actor_user_id, actor_role, organization_id, action,
           entity_type, entity_id, new_state_ref, reason, source, event_timestamp
         ) VALUES ($1,$2,'CLINICIAN',$3,'CLINICAL_HANDOVER_RECORDED','referral_handover_records',$4,$5::jsonb,$6,'API',$7)`,
        [
          principal.tenantId,
          principal.userId,
          ctx.primaryOrgId,
          row.id,
          JSON.stringify({
            referralId,
            careMissionId: authRef.care_mission_id,
            handoverStatus: row.handover_status,
            doesNotRecordAdmission: true,
          }),
          'Explicit clinician handover recorded (distinct from referral acceptance, arrival, and inpatient admission).',
          nowIso,
        ]
      );

      await enqueueDomainEvent(tx, {
        tenantId: principal.tenantId,
        eventType: 'clinical.handover.created',
        channelScope: 'MISSION',
        visibilityScope: 'CARE_TEAM',
        careMissionId: authRef.care_mission_id,
        targetOrgId: ctx.primaryOrgId ?? null,
        payload: {
          referralId,
          handoverId: row.id,
          receivingHospitalId: authRef.receiving_hospital_id,
          handoverStatus: row.handover_status,
        },
        isSimulated: false,
        occurredAt: nowIso,
      });

      if (row.handover_status === 'ACKNOWLEDGED') {
        await enqueueDomainEvent(tx, {
          tenantId: principal.tenantId,
          eventType: 'clinical.handover.acknowledged',
          channelScope: 'MISSION',
          visibilityScope: 'CARE_TEAM',
          careMissionId: authRef.care_mission_id,
          targetOrgId: ctx.primaryOrgId ?? null,
          payload: { referralId, handoverId: row.id },
          isSimulated: false,
          occurredAt: nowIso,
        });
      }

      return row;
    });

    sendSuccess(res, 201, {
      handover,
      notice:
        'Clinical handover recorded separately from hospital admission, ambulance arrival, and referral acceptance.',
    });
  }
);

// -----------------------------------------------------------------------------
// Workstream C — Clinician Specialties, Affiliations, Schedules, On-Call & Leave
// (cliniciansRouter is strictly CLINICIAN-only via router-level middleware)
// -----------------------------------------------------------------------------
cliniciansRouter.get('/me/specialties', async (_req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const profile = await resolveOwnClinicianProfile(db, principal);
  const specialties = await getClinicianSpecialties(db, principal.tenantId, profile.id);
  sendSuccess(res, 200, { clinicianProfileId: profile.id, specialties });
});

cliniciansRouter.get('/me/credentials', async (_req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const profile = await resolveOwnClinicianProfile(db, principal);
  const credentials = await getClinicianCredentialsSummary(db, principal.tenantId, profile.id);
  sendSuccess(res, 200, { clinicianProfileId: profile.id, credentials });
});

cliniciansRouter.get('/me/affiliations', async (_req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const profile = await resolveOwnClinicianProfile(db, principal);
  const affiliations = await getClinicianAffiliations(db, principal.tenantId, profile.id);
  sendSuccess(res, 200, { clinicianProfileId: profile.id, affiliations });
});

cliniciansRouter.get('/me/schedules', async (req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const profile = await resolveOwnClinicianProfile(db, principal);
  const limit = Number(req.query['limit'] ?? 50);
  const offset = Number(req.query['offset'] ?? 0);
  const from = typeof req.query['from'] === 'string' ? req.query['from'] : undefined;
  const to = typeof req.query['to'] === 'string' ? req.query['to'] : undefined;
  const data = await getClinicianSchedules(db, principal.tenantId, profile.id, {
    from,
    to,
    limit: Number.isFinite(limit) ? limit : 50,
    offset: Number.isFinite(offset) ? offset : 0,
  });
  sendSuccess(res, 200, data);
});

cliniciansRouter.post('/me/schedules', requireCsrf, async (req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const profile = await resolveOwnClinicianProfile(db, principal);
  const schedule = await createClinicianDutySchedule(db, principal, profile.id, req.body);
  sendSuccess(res, 201, { schedule });
});

cliniciansRouter.get('/me/on-call', async (req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const profile = await resolveOwnClinicianProfile(db, principal);
  const limit = Number(req.query['limit'] ?? 50);
  const offset = Number(req.query['offset'] ?? 0);
  const from = typeof req.query['from'] === 'string' ? req.query['from'] : undefined;
  const to = typeof req.query['to'] === 'string' ? req.query['to'] : undefined;
  const data = await getClinicianOnCallRosters(db, principal.tenantId, profile.id, {
    from,
    to,
    limit: Number.isFinite(limit) ? limit : 50,
    offset: Number.isFinite(offset) ? offset : 0,
  });
  sendSuccess(res, 200, data);
});

cliniciansRouter.get('/me/leave', async (req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const profile = await resolveOwnClinicianProfile(db, principal);
  const limit = Number(req.query['limit'] ?? 50);
  const offset = Number(req.query['offset'] ?? 0);
  const data = await getOwnClinicianLeaveRecords(db, principal, profile.id, {
    limit: Number.isFinite(limit) ? limit : 50,
    offset: Number.isFinite(offset) ? offset : 0,
  });
  sendSuccess(res, 200, data);
});

cliniciansRouter.post('/me/leave', requireCsrf, async (req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const profile = await resolveOwnClinicianProfile(db, principal);
  const leaveRecord = await createClinicianLeaveRecord(db, principal, profile.id, req.body);
  sendSuccess(res, 201, { leaveRecord });
});
