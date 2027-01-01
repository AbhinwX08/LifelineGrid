import crypto from 'node:crypto';
import type { DatabaseClient } from '../config/database.js';
import { addMinutes, deterministicUuid, hashReferralSecret, SEED_IDS, SIM_CLOCK } from './seed-ids.js';
import { isAutomatedTestEnvironment } from './seed-credentials.js';

/**
 * Deterministic Prompt 04 PRELOADED HISTORICAL synthetic Care Mission: CM-2026-DEMO-0001
 * Location: Rampur Village, Main Bus Stand Landmark (GPS unavailable, unconfirmed).
 * Reproduces the complete 15-step synthetic operational timeline under one Care Mission.
 *
 * NOTE: This mission is strictly a historical sample — do NOT treat it as a fresh active case.
 * Outside automated tests, its public status token is generated randomly via CSPRNG
 * (or read from explicit `DEMO_CM_PUBLIC_TOKEN`), hashed with SHA-256, and never hardcoded or logged.
 */
export const DEMO_CM_ID = deterministicUuid('mission:CM-2026-DEMO-0001');
export const DEMO_CM_PUBLIC_TOKEN_RAW: string | undefined = isAutomatedTestEnvironment()
  ? 'lg_pub_test_cm_2026_demo_0001_readonly'
  : undefined;

function resolveHistoricalPublicToken(): string {
  const configured = process.env['DEMO_CM_PUBLIC_TOKEN']?.trim();
  if (configured && configured.length >= 24) {
    return configured;
  }
  if (isAutomatedTestEnvironment() && DEMO_CM_PUBLIC_TOKEN_RAW) {
    return DEMO_CM_PUBLIC_TOKEN_RAW;
  }
  return `lg_pub_${crypto.randomBytes(24).toString('base64url')}`;
}

export async function seedCareMissionOrchestratorScenario(tx: DatabaseClient): Promise<void> {
  // 1. Configurable emergency fallback contacts (India 112 + 108 — does NOT claim live integration)
  const contacts = [
    ['IN-DEMO-01', '112', 'National Emergency Response (India)', 'Official primary emergency number. Contact directly for life-threatening emergencies.', 1],
    ['IN-DEMO-01', '108', 'State Ambulance Service (Where Available)', 'Existing public ambulance helpline where deployed.', 2],
  ] as const;

  for (const [jurisdiction, num, label, note, order] of contacts) {
    await tx.query(
      `INSERT INTO emergency_contact_configs (id, jurisdiction_code, service_number, service_label, availability_note, priority_order, is_active)
       VALUES ($1, $2, $3, $4, $5, $6, TRUE)
       ON CONFLICT (jurisdiction_code, service_number) DO NOTHING`,
      [deterministicUuid(`ecfg:${jurisdiction}:${num}`), jurisdiction, num, label, note, order]
    );
  }

  // 2. Zero-friction one-tap intake categories (non-diagnostic!)
  const intakeCategories = [
    ['ROAD_INCIDENT', 'Road incident', 'Non-diagnostic caller-reported road or traffic incident.', 'TRAUMA_CARE'],
    ['MEDICAL_EMERGENCY', 'Medical emergency', 'Non-diagnostic caller-reported urgent medical concern.', 'EMERGENCY_ED'],
    ['INJURY', 'Injury', 'Non-diagnostic caller-reported physical injury.', 'EMERGENCY_ED'],
    ['OTHER_EMERGENCY', 'Other emergency', 'Other urgent coordination request.', 'EMERGENCY_ED'],
  ] as const;

  for (const [code, label, desc, cap] of intakeCategories) {
    await tx.query(
      `INSERT INTO incident_categories (id, code, display_name, description, requires_capability_code, is_active)
       VALUES ($1, $2, $3, $4, $5, TRUE)
       ON CONFLICT (code) DO NOTHING`,
      [deterministicUuid(`inc-cat:${code}`), code, label, desc, cap]
    );
  }

  // 3. CM-2026-DEMO-0001 — Rampur Village synthetic end-to-end journey
  const locId = deterministicUuid('loc:CM-2026-DEMO-0001');
  const reqId = deterministicUuid('req:CM-2026-DEMO-0001');

  await tx.query(
    `INSERT INTO incident_location_records (
       id, tenant_id, location_label, village_or_locality, landmark_description,
       jurisdiction_code, latitude, longitude, coordinate_accuracy_meters,
       location_confidence, location_source, is_rural_area, captured_at
     ) VALUES ($1,$2,'Rampur Village, District Demonstration Zone [DEMO]','Rampur Village','Main Bus Stand Landmark','IN-DEMO-01',NULL,NULL,NULL,'NONE','LANDMARK_ONLY',TRUE,$3)
     ON CONFLICT (id) DO NOTHING`,
    [locId, SEED_IDS.tenantDemo, addMinutes(SIM_CLOCK, -36)]
  );

  await tx.query(
    `INSERT INTO emergency_requests (
       id, tenant_id, request_ref, requester_user_id, patient_profile_id,
       incident_category_id, location_record_id, request_source,
       reported_severity, severity_source, request_status, callback_reference,
       operational_notes, is_demo, data_origin, requested_at, created_at
     ) VALUES ($1,$2,'REQ-CM-2026-DEMO-0001',$3,$4,$5,$6,'PUBLIC_SYNTHETIC_INTAKE','UNSPECIFIED','CALLER_REPORTED','CLOSED','demo-cb-rampur-01','[PRELOADED HISTORICAL SAMPLE] Synthetic Rampur Village intake — GPS unavailable, landmark provided. Do not use as fresh active case.',TRUE,'simulation',$7,$7)
     ON CONFLICT (request_ref) DO UPDATE SET
       operational_notes = EXCLUDED.operational_notes
     WHERE emergency_requests.is_demo = TRUE`,
    [
      reqId,
      SEED_IDS.tenantDemo,
      SEED_IDS.userPatient2,
      SEED_IDS.patient2,
      deterministicUuid('inc-cat:ROAD_INCIDENT'),
      locId,
      addMinutes(SIM_CLOCK, -36),
    ]
  );

  await tx.query(
    `INSERT INTO care_missions (
       id, tenant_id, mission_code, emergency_request_id, patient_profile_id,
       location_record_id, service_zone_id, source, jurisdiction_code,
       current_state, created_by_user_id, responsible_dispatcher_id,
       callback_reference, current_version_number, data_origin, is_demo, created_at, updated_at
     ) VALUES ($1,$2,'CM-2026-DEMO-0001',$3,$4,$5,$6,'PUBLIC_SYNTHETIC_INTAKE','IN-DEMO-01','CLOSED',$7,$8,'demo-cb-rampur-01',15,'simulation',TRUE,$9,$10)
     ON CONFLICT (mission_code) DO NOTHING`,
    [
      DEMO_CM_ID,
      SEED_IDS.tenantDemo,
      reqId,
      SEED_IDS.patient2,
      locId,
      SEED_IDS.zoneRural,
      SEED_IDS.userPatient2,
      SEED_IDS.userDispatcher,
      addMinutes(SIM_CLOCK, -36),
      addMinutes(SIM_CLOCK, -4),
    ]
  );

  // Scoped revocable public status token (SHA-256 hash stored only; never hardcoded outside tests!)
  // Expiry anchored to max(SIM_CLOCK, now) + 24h so synthetic tests don't break once SIM_CLOCK passes,
  // while keeping real 24-hour token expiry enforcement untouched.
  const demoPublicTokenExpiresAt = new Date(
    Math.max(Date.parse(SIM_CLOCK), Date.now()) + 1440 * 60_000
  ).toISOString();
  const rawPublicToken = resolveHistoricalPublicToken();
  await tx.query(
    `INSERT INTO mission_public_access_tokens (id, care_mission_id, token_hash, scope, expires_at, created_at)
     VALUES ($1,$2,$3,'FAMILY_PORTAL_LIMITED',$4,$5)
     ON CONFLICT (id) DO UPDATE SET
       token_hash = EXCLUDED.token_hash,
       expires_at = EXCLUDED.expires_at,
       revoked_at = NULL`,
    [
      deterministicUuid('pubtok:CM-2026-DEMO-0001'),
      DEMO_CM_ID,
      hashReferralSecret(rawPublicToken),
      demoPublicTokenExpiresAt,
      addMinutes(SIM_CLOCK, -36),
    ]
  );

  // Participants
  const participants = [
    [deterministicUuid('mp:cm01:disp'), SEED_IDS.orgDispatch, SEED_IDS.userDispatcher, 'DISPATCHER', 'DISPATCH_FULL'],
    [deterministicUuid('mp:cm01:crew'), SEED_IDS.orgOpMetro, SEED_IDS.userCrewC3, 'AMBULANCE_CREW', 'ASSIGNED_CREW'],
    [deterministicUuid('mp:cm01:hosp'), SEED_IDS.orgHospRiverview, SEED_IDS.userHospRiverview, 'HOSPITAL', 'REFERRAL_SCOPED'],
    [deterministicUuid('mp:cm01:clin'), SEED_IDS.orgHospCity, SEED_IDS.userClinician1, 'CLINICIAN', 'CLINICAL_AUTHOR'],
  ] as const;
  for (const [id, orgId, userId, role, scope] of participants) {
    await tx.query(
      `INSERT INTO mission_participants (id, care_mission_id, organization_id, user_id, participant_role, access_scope, joined_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (id) DO NOTHING`,
      [id, DEMO_CM_ID, orgId, userId, role, scope, addMinutes(SIM_CLOCK, -34)]
    );
  }

  // Exception documenting rural landmark / missing GPS
  await tx.query(
    `INSERT INTO mission_exceptions (
       id, care_mission_id, tenant_id, exception_type, severity, status,
       summary, detail, raised_by_user_id, raised_at
     ) VALUES ($1,$2,$3,'INCOMPLETE_LOCATION','WARNING','RESOLVED','GPS unavailable; caller supplied Rampur Main Bus Stand landmark.','{"source":"LANDMARK_ONLY","confidence":"NONE"}'::jsonb,$4,$5)
     ON CONFLICT (id) DO NOTHING`,
    [deterministicUuid('mexc:cm01:loc'), DEMO_CM_ID, SEED_IDS.tenantDemo, SEED_IDS.userDispatcher, addMinutes(SIM_CLOCK, -35)]
  );

  // Complete 15-step synthetic operational timeline (immutable append-only mission_events)
  const timeline: ReadonlyArray<readonly [string, string, string | null, string, string | null, string, number, string]> = [
    ['ev:cm01:01', 'mission_created', SEED_IDS.userPatient2, 'PATIENT', null, 'PUBLIC_STATUS', -36, 'Emergency request received (Rampur Village landmark).'],
    ['ev:cm01:02', 'intake_validated', SEED_IDS.userDispatcher, 'DISPATCHER', SEED_IDS.orgDispatch, 'INTERNAL', -35, 'Minimal fields validated; GPS flagged unavailable (no invented coords).'],
    ['ev:cm01:03', 'mission_assigned_to_dispatcher', SEED_IDS.userDispatcher, 'DISPATCHER', SEED_IDS.orgDispatch, 'PATIENT_VISIBLE', -34, 'Dispatcher Maya Nair accepted mission ownership.'],
    ['ev:cm01:04', 'recommendation_requested', SEED_IDS.userDispatcher, 'DISPATCHER', SEED_IDS.orgDispatch, 'INTERNAL', -33, 'Eligibility-first evaluation requested (integration hook: Prompt 06).'],
    ['ev:cm01:05', 'recommendation_generated', SEED_IDS.userDispatcher, 'DISPATCHER', SEED_IDS.orgDispatch, 'INTERNAL', -32, 'Synthetic candidate list prepared for dispatcher review.'],
    ['ev:cm01:06', 'assignment_proposed', SEED_IDS.userDispatcher, 'DISPATCHER', SEED_IDS.orgDispatch, 'PATIENT_VISIBLE', -31, 'Human dispatcher selected synthetic unit AMB-C3.'],
    ['ev:cm01:07', 'assignment_accepted', SEED_IDS.userCrewC3, 'AMBULANCE_CREW', SEED_IDS.orgOpMetro, 'PUBLIC_STATUS', -30, 'Crew acknowledged mission assignment.'],
    ['ev:cm01:08', 'ambulance_en_route', SEED_IDS.userCrewC3, 'AMBULANCE_CREW', SEED_IDS.orgOpMetro, 'PUBLIC_STATUS', -29, 'Unit departed toward Rampur Village Main Bus Stand.'],
    ['ev:cm01:09', 'patient_pickup_recorded', SEED_IDS.userCrewC3, 'AMBULANCE_CREW', SEED_IDS.orgOpMetro, 'PUBLIC_STATUS', -22, 'Patient pickup recorded at landmark location.'],
    ['ev:cm01:10', 'facility_referral_created', SEED_IDS.userClinician1, 'CLINICIAN', SEED_IDS.orgHospCity, 'CARE_TEAM', -20, 'Receiving facility referral initiated (integration hook: Prompt 08).'],
    ['ev:cm01:11', 'facility_accepted', SEED_IDS.userHospRiverview, 'HOSPITAL', SEED_IDS.orgHospRiverview, 'PUBLIC_STATUS', -18, 'Riverview Tertiary Center acceptance recorded (synthetic).'],
    ['ev:cm01:12', 'route_updated', SEED_IDS.userDispatcher, 'DISPATCHER', SEED_IDS.orgDispatch, 'CARE_TEAM', -17, 'Leg 2 route directed toward accepted facility (hook: Prompt 07).'],
    ['ev:cm01:13', 'arrived_at_facility', SEED_IDS.userCrewC3, 'AMBULANCE_CREW', SEED_IDS.orgOpMetro, 'PUBLIC_STATUS', -9, 'Ambulance arrived at Riverview Tertiary Center.'],
    ['ev:cm01:14', 'handover_acknowledged', SEED_IDS.userHospRiverview, 'HOSPITAL', SEED_IDS.orgHospRiverview, 'PUBLIC_STATUS', -5, 'Handover acknowledged by authorized hospital staff.'],
    ['ev:cm01:15', 'mission_closed', SEED_IDS.userDispatcher, 'DISPATCHER', SEED_IDS.orgDispatch, 'PUBLIC_STATUS', -4, 'Care Mission closed with handover evidence.'],
  ];

  for (const [key, eventType, actorId, actorRole, orgId, vis, offsetMin, reason] of timeline) {
    await tx.query(
      `INSERT INTO mission_events (
         id, care_mission_id, tenant_id, event_type, actor_user_id, actor_role,
         organization_id, source, idempotency_key, schema_version, reason,
         visibility_scope, event_occurred_at, received_at, is_offline_origin
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,'SIMULATION',$8,1,$9,$10,$11,$11,FALSE)
       ON CONFLICT (id) DO NOTHING`,
      [
        deterministicUuid(key),
        DEMO_CM_ID,
        SEED_IDS.tenantDemo,
        eventType,
        actorId,
        actorRole,
        orgId,
        `idem-${key}`,
        reason,
        vis,
        addMinutes(SIM_CLOCK, offsetMin),
      ]
    );
  }

  await tx.query(
    `INSERT INTO mission_closures (
       id, care_mission_id, closure_type, closed_by_user_id,
       closure_evidence_ref, summary, closed_at
     ) VALUES ($1,$2,'HANDOVER_COMPLETED',$3,'HANDOVER:CM-2026-DEMO-0001','[PRELOADED HISTORICAL SAMPLE] Synthetic Rampur Village mission completed end-to-end. Do not select as fresh active case.',$4)
     ON CONFLICT (care_mission_id) DO UPDATE SET
       summary = EXCLUDED.summary`,
    [deterministicUuid('closure:CM-2026-DEMO-0001'), DEMO_CM_ID, SEED_IDS.userDispatcher, addMinutes(SIM_CLOCK, -4)]
  );
}
