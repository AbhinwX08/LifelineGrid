import crypto from 'node:crypto';
import type { DatabaseClient } from '../../config/database.js';
import { AppError, Errors } from '../../common/errors/app-error.js';
import type { AuthenticatedPrincipal } from '../../common/types/roles.js';
import { generateOpaqueToken, hashOpaqueToken } from '../auth/auth.tokens.js';
import { toCanonicalStage } from '../missions/mission.state-machine.js';
import { getExternalNotificationProvider } from '../notifications/notification-provider.js';

export const CONSENT_SCOPES = [
  'REQUEST_ACK',
  'MISSION_PROGRESS',
  'AMBULANCE_ASSIGNED',
  'AMBULANCE_LOCATION',
  'CONFIRMED_HOSPITAL',
  'COORDINATION_UPDATES',
  'MISSION_COMPLETED',
] as const;

export type ConsentScope = (typeof CONSENT_SCOPES)[number];

export type GpsFreshnessState =
  | 'LIVE'
  | 'RECENT'
  | 'AGING'
  | 'STALE'
  | 'UNAVAILABLE'
  | 'UNKNOWN';

export const PATIENT_LOCATION_FRESHNESS_SECONDS = {
  liveMax: 60,
  recentMax: 180,
  agingMax: 300,
} as const;

export const MAX_EMERGENCY_CONTACTS_PER_PATIENT = 10;

export function classifyPatientLocationFreshness(
  recordedAt: string | null,
  hasCoords: boolean,
  nowMs = Date.now()
): { state: GpsFreshnessState; ageSeconds: number | null; isLive: boolean } {
  if (!hasCoords) {
    return { state: 'UNAVAILABLE', ageSeconds: null, isLive: false };
  }
  if (!recordedAt) {
    return { state: 'UNKNOWN', ageSeconds: null, isLive: false };
  }
  const ts = new Date(recordedAt).getTime();
  if (Number.isNaN(ts)) {
    return { state: 'UNKNOWN', ageSeconds: null, isLive: false };
  }
  const ageSeconds = Math.max(0, Math.round((nowMs - ts) / 1000));
  if (ageSeconds <= PATIENT_LOCATION_FRESHNESS_SECONDS.liveMax) {
    return { state: 'LIVE', ageSeconds, isLive: true };
  }
  if (ageSeconds <= PATIENT_LOCATION_FRESHNESS_SECONDS.recentMax) {
    return { state: 'RECENT', ageSeconds, isLive: false };
  }
  if (ageSeconds <= PATIENT_LOCATION_FRESHNESS_SECONDS.agingMax) {
    return { state: 'AGING', ageSeconds, isLive: false };
  }
  return { state: 'STALE', ageSeconds, isLive: false };
}

export function translateMissionStateForPatient(state: string): string {
  switch (toCanonicalStage(state)) {
    case 'CREATED':
      return 'Request received';
    case 'ASSESSING':
      return 'Coordination in progress';
    case 'RECOMMENDATION_READY':
      return 'Ambulance search in progress';
    case 'RESOURCE_ASSIGNED':
    case 'CREW_ACKNOWLEDGED':
      return 'Ambulance assigned';
    case 'EN_ROUTE_TO_PATIENT':
      return 'Ambulance en route';
    case 'ON_SCENE':
    case 'PATIENT_CONTACT_CONFIRMED':
      return 'Ambulance arrived at pickup';
    case 'EN_ROUTE_TO_HOSPITAL':
      return 'On the way to receiving hospital';
    case 'ARRIVED_AT_HOSPITAL':
      return 'Ambulance arrived at hospital';
    case 'HANDOVER_IN_PROGRESS':
      return 'Patient handover in progress';
    case 'MISSION_COMPLETED':
      return 'Mission completed';
    case 'MISSION_CANCELLED':
      return 'Request cancelled';
    default:
      return 'Coordination in progress';
  }
}

export async function isConsentTablesAvailable(db: DatabaseClient): Promise<boolean> {
  try {
    const res = await db.query<{ present: boolean }>(
      `SELECT EXISTS (
         SELECT 1 FROM information_schema.tables
         WHERE table_schema = 'public' AND table_name = 'emergency_contact_consents'
       ) AS present`
    );
    return Boolean(res.rows[0]?.present);
  } catch {
    return false;
  }
}

export async function getPatientMissionTrackingView(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  missionId: string
) {
  const mRes = await db.query<{
    id: string;
    mission_code: string;
    current_state: string;
    latest_eta_min_seconds: number | null;
    latest_eta_max_seconds: number | null;
    latest_eta_source: string | null;
    latest_eta_is_simulated: boolean;
    updated_at: string;
    patient_user_id: string | null;
    ambulance_id: string | null;
    vehicle_code: string | null;
    amb_lat: number | null;
    amb_lng: number | null;
    amb_last_location_at: string | null;
    assignment_status: string | null;
    referral_status: string | null;
    accepted_hospital_name: string | null;
  }>(
    `SELECT cm.id, cm.mission_code, cm.current_state,
            cm.latest_eta_min_seconds, cm.latest_eta_max_seconds,
            cm.latest_eta_source, cm.latest_eta_is_simulated,
            cm.updated_at, pp.user_id AS patient_user_id,
            aa.ambulance_id, a.vehicle_code,
            a.current_latitude AS amb_lat, a.current_longitude AS amb_lng,
            a.last_location_at AS amb_last_location_at,
            aa.assignment_status,
            rr.status AS referral_status,
            CASE WHEN rr.status IN ('ACCEPTED','HANDOVER_ACKNOWLEDGED') THEN h.name ELSE NULL END AS accepted_hospital_name
     FROM care_missions cm
     LEFT JOIN patient_profiles pp ON pp.id = cm.patient_profile_id
     LEFT JOIN LATERAL (
       SELECT ambulance_id, assignment_status
       FROM ambulance_assignments
       WHERE care_mission_id = cm.id
         AND assignment_status NOT IN ('DECLINED', 'CANCELLED')
       ORDER BY assigned_at DESC
       LIMIT 1
     ) aa ON TRUE
     LEFT JOIN ambulances a ON a.id = aa.ambulance_id
     LEFT JOIN LATERAL (
       SELECT status, receiving_hospital_id
       FROM referral_requests
       WHERE care_mission_id = cm.id
       ORDER BY CASE WHEN status IN ('ACCEPTED','HANDOVER_ACKNOWLEDGED') THEN 0 ELSE 1 END, attempt_sequence DESC
       LIMIT 1
     ) rr ON TRUE
     LEFT JOIN hospitals h ON h.id = rr.receiving_hospital_id
     WHERE cm.id = $1 AND cm.tenant_id = $2
     LIMIT 1`,
    [missionId, principal.tenantId]
  );

  const m = mRes.rows[0];
  if (!m) throw Errors.notFound('Care Mission not found.');
  if (principal.role === 'PATIENT' && m.patient_user_id !== principal.userId) {
    throw Errors.forbidden('You may only track your own Care Mission.');
  }

  const hasCoords = m.amb_lat !== null && m.amb_lng !== null;
  const freshness = classifyPatientLocationFreshness(m.amb_last_location_at, hasCoords);

  const eventsRes = await db.query<{
    event_type: string;
    payload: Record<string, unknown>;
    event_occurred_at: string;
  }>(
    `SELECT event_type, payload, event_occurred_at
     FROM mission_events
     WHERE care_mission_id = $1
     ORDER BY event_occurred_at ASC
     LIMIT 30`,
    [missionId]
  );

  const tokensRes = await db.query<{
    id: string;
    scope: string;
    expires_at: string;
    revoked_at: string | null;
    created_at: string;
  }>(
    `SELECT id, scope, expires_at, revoked_at, created_at
     FROM mission_public_access_tokens
     WHERE care_mission_id = $1
     ORDER BY created_at DESC`,
    [missionId]
  );

  const etaReliable =
    m.latest_eta_min_seconds !== null &&
    m.latest_eta_max_seconds !== null &&
    freshness.state !== 'STALE' &&
    freshness.state !== 'UNAVAILABLE';

  return {
    missionId: m.id,
    missionCode: m.mission_code,
    statusLabel: translateMissionStateForPatient(m.current_state),
    ambulanceAssigned: Boolean(m.ambulance_id),
    ambulanceReference: m.vehicle_code,
    ambulanceAssignmentStatus: m.assignment_status,
    hospitalSelectionStatus: m.referral_status ?? 'PENDING_COORDINATION',
    confirmedReceivingHospital: m.accepted_hospital_name,
    location: {
      latitude: hasCoords ? m.amb_lat : null,
      longitude: hasCoords ? m.amb_lng : null,
      lastUpdatedAt: m.amb_last_location_at,
      freshness: freshness.state,
      ageSeconds: freshness.ageSeconds,
      isLive: freshness.isLive,
      explanation:
        freshness.state === 'UNAVAILABLE'
          ? 'Live location is currently unavailable. This does not mean the ambulance is inactive.'
          : freshness.state === 'STALE'
            ? 'Showing the last known position; no recent GPS update has arrived.'
            : freshness.state === 'LIVE'
              ? 'Recent position update received (prototype simulated telemetry).'
              : 'Delayed or aging position update.',
    },
    eta: {
      available: etaReliable,
      etaMinSeconds: etaReliable ? m.latest_eta_min_seconds : null,
      etaMaxSeconds: etaReliable ? m.latest_eta_max_seconds : null,
      isSimulated: m.latest_eta_is_simulated !== false,
      note: etaReliable
        ? 'Estimated arrival window only — arrival times are not guaranteed.'
        : 'Reliable arrival estimate is currently unavailable.',
    },
    timeline: eventsRes.rows.map((ev) => {
      const toState =
        typeof ev.payload?.['toState'] === 'string'
          ? ev.payload['toState']
          : typeof ev.payload?.['to_state'] === 'string'
            ? ev.payload['to_state']
            : null;
      return {
        label: toState ? translateMissionStateForPatient(toState) : ev.event_type.replace(/_/g, ' '),
        occurredAt: ev.event_occurred_at,
      };
    }),
    shareLinks: tokensRes.rows.map((t) => ({
      id: t.id,
      scope: t.scope,
      expiresAt: t.expires_at,
      revokedAt: t.revoked_at,
      active: t.revoked_at === null && new Date(t.expires_at).getTime() > Date.now(),
      createdAt: t.created_at,
    })),
    lastSyncedAt: m.updated_at,
    disclaimer:
      'For life-threatening emergencies, call 112 immediately. Clinical notes and internal staff details are intentionally excluded from this view.',
  };
}

export async function issuePatientShareLink(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  missionId: string,
  ttlHours = 24
) {
  const mRes = await db.query<{ id: string; mission_code: string; patient_user_id: string | null }>(
    `SELECT cm.id, cm.mission_code, pp.user_id AS patient_user_id
     FROM care_missions cm
     LEFT JOIN patient_profiles pp ON pp.id = cm.patient_profile_id
     WHERE cm.id = $1 AND cm.tenant_id = $2
     LIMIT 1`,
    [missionId, principal.tenantId]
  );
  const m = mRes.rows[0];
  if (!m) throw Errors.notFound('Care Mission not found.');
  if (principal.role === 'PATIENT' && m.patient_user_id !== principal.userId) {
    throw Errors.forbidden('You may only create sharing links for your own Care Mission.');
  }

  const rawToken = `lg_fam_${generateOpaqueToken(24)}`;
  const tokenHash = hashOpaqueToken(rawToken);
  const boundedHours = Math.min(Math.max(ttlHours, 1), 72);
  const expiresAt = new Date(Date.now() + boundedHours * 3_600_000).toISOString();

  const ins = await db.query<{ id: string }>(
    `INSERT INTO mission_public_access_tokens (care_mission_id, token_hash, scope, expires_at)
     VALUES ($1,$2,'FAMILY_PORTAL_LIMITED',$3)
     RETURNING id`,
    [missionId, tokenHash, expiresAt]
  );

  await db.query(
    `INSERT INTO audit_events (tenant_id, actor_user_id, actor_role, action, entity_type, entity_id, reason, source, event_timestamp)
     VALUES ($1,$2,$3,'PATIENT_TRACKING_LINK_GRANTED','mission_public_access_tokens',$4,'Patient issued scoped revocable family tracking link.','PATIENT_API',CURRENT_TIMESTAMP)`,
    [principal.tenantId, principal.userId, principal.role, ins.rows[0]!.id]
  );

  return {
    tokenId: ins.rows[0]!.id,
    missionCode: m.mission_code,
    shareToken: rawToken, // Returned once only; SHA-256 hash stored in DB.
    scope: 'FAMILY_PORTAL_LIMITED',
    expiresAt,
  };
}

export async function revokePatientShareLink(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  tokenId: string
) {
  const upd = await db.query<{ id: string }>(
    `UPDATE mission_public_access_tokens t
     SET revoked_at = CURRENT_TIMESTAMP
     FROM care_missions cm
     LEFT JOIN patient_profiles pp ON pp.id = cm.patient_profile_id
     WHERE t.id = $1
       AND cm.id = t.care_mission_id
       AND cm.tenant_id = $2
       AND ($3 <> 'PATIENT' OR pp.user_id = $4)
     RETURNING t.id`,
    [tokenId, principal.tenantId, principal.role, principal.userId]
  );
  if (!upd.rows[0]) throw Errors.notFound('Sharing link not found.');

  await db.query(
    `INSERT INTO audit_events (tenant_id, actor_user_id, actor_role, action, entity_type, entity_id, reason, source, event_timestamp)
     VALUES ($1,$2,$3,'PATIENT_TRACKING_LINK_REVOKED','mission_public_access_tokens',$4,'Patient revoked family tracking link.','PATIENT_API',CURRENT_TIMESTAMP)`,
    [principal.tenantId, principal.userId, principal.role, tokenId]
  );

  return { tokenId, revoked: true };
}

export async function setContactConsentScopes(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  contactId: string,
  input: { scopes: ConsentScope[]; status: 'GRANTED' | 'REVOKED' }
) {
  const available = await isConsentTablesAvailable(db);
  if (!available) {
    throw new AppError({
      statusCode: 503,
      code: 'CONSENT_TABLES_UNAVAILABLE',
      message: 'Contact consent migration (0019) is not applied on this database.',
    });
  }

  return db.withTransaction(async (tx) => {
    const ownerRes = await tx.query<{ id: string; patient_profile_id: string }>(
      `SELECT ec.id, ec.patient_profile_id
       FROM emergency_contacts ec
       JOIN patient_profiles pp ON pp.id = ec.patient_profile_id
       WHERE ec.id = $1 AND pp.user_id = $2 AND pp.tenant_id = $3
       LIMIT 1`,
      [contactId, principal.userId, principal.tenantId]
    );
    const owned = ownerRes.rows[0];
    if (!owned) throw Errors.notFound('Emergency contact not found.');

    const nowIso = new Date().toISOString();
    const updated: Array<{ consent_scope: string; consent_status: string; updated_at: string }> = [];

    for (const scope of input.scopes) {
      const res = await tx.query<{
        consent_scope: string;
        consent_status: string;
        updated_at: string;
      }>(
        `INSERT INTO emergency_contact_consents (
           tenant_id, patient_profile_id, emergency_contact_id, consent_scope,
           consent_status, consent_source, granted_by_user_id, revoked_by_user_id,
           granted_at, revoked_at, updated_at
         ) VALUES ($1,$2,$3,$4,$5,'PATIENT_PORTAL',$6,$7,$8,$9,$8)
         ON CONFLICT (emergency_contact_id, consent_scope) DO UPDATE SET
           consent_status = EXCLUDED.consent_status,
           revoked_by_user_id = CASE WHEN EXCLUDED.consent_status = 'REVOKED' THEN EXCLUDED.revoked_by_user_id ELSE NULL END,
           revoked_at = CASE WHEN EXCLUDED.consent_status = 'REVOKED' THEN EXCLUDED.revoked_at ELSE NULL END,
           updated_at = EXCLUDED.updated_at
         RETURNING consent_scope, consent_status, updated_at`,
        [
          principal.tenantId,
          owned.patient_profile_id,
          contactId,
          scope,
          input.status,
          principal.userId,
          input.status === 'REVOKED' ? principal.userId : null,
          nowIso,
          input.status === 'REVOKED' ? nowIso : null,
        ]
      );
      if (res.rows[0]) updated.push(res.rows[0]);
    }

    await tx.query(
      `INSERT INTO audit_events (tenant_id, actor_user_id, actor_role, action, entity_type, entity_id, reason, source, event_timestamp)
       VALUES ($1,$2,$3,$4,'emergency_contact_consents',$5,$6,'PATIENT_API',CURRENT_TIMESTAMP)`,
      [
        principal.tenantId,
        principal.userId,
        principal.role,
        input.status === 'GRANTED' ? 'CONTACT_CONSENT_GRANTED' : 'CONTACT_CONSENT_REVOKED',
        contactId,
        `Scopes ${input.status}: ${input.scopes.join(', ')}`,
      ]
    );

    return { contactId, status: input.status, consents: updated };
  });
}

export async function getContactConsentHistory(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  contactId: string
) {
  const ownerRes = await db.query<{ id: string }>(
    `SELECT ec.id
     FROM emergency_contacts ec
     JOIN patient_profiles pp ON pp.id = ec.patient_profile_id
     WHERE ec.id = $1 AND pp.user_id = $2 AND pp.tenant_id = $3
     LIMIT 1`,
    [contactId, principal.userId, principal.tenantId]
  );
  if (!ownerRes.rows[0]) throw Errors.notFound('Emergency contact not found.');

  const available = await isConsentTablesAvailable(db);
  if (!available) {
    return {
      contactId,
      verificationStatus: 'UNVERIFIED' as const,
      verificationNote: 'SMS/email contact verification provider is not configured.',
      consents: [],
      notifications: [],
      migrationAvailable: false,
    };
  }

  const cons = await db.query(
    `SELECT consent_scope, consent_status, consent_source, granted_at, revoked_at, updated_at
     FROM emergency_contact_consents
     WHERE emergency_contact_id = $1 AND tenant_id = $2
     ORDER BY consent_scope ASC`,
    [contactId, principal.tenantId]
  );
  const notifs = await db.query(
    `SELECT id, care_mission_id, event_type, consent_scope, channel, delivery_status,
            safe_title, safe_body, provider_name, created_at
     FROM emergency_contact_notifications
     WHERE emergency_contact_id = $1 AND tenant_id = $2
     ORDER BY created_at DESC
     LIMIT 25`,
    [contactId, principal.tenantId]
  );

  return {
    contactId,
    verificationStatus: 'UNVERIFIED' as const,
    verificationNote: 'No SMS/email verification provider configured; contacts remain honestly UNVERIFIED.',
    consents: cons.rows,
    notifications: notifs.rows,
    migrationAvailable: true,
  };
}

/**
 * Generates deduplicated, privacy-safe notifications strictly for contacts with
 * ACTIVE GRANTED consent for the requested scope at generation time.
 * Never includes clinical notes, passwords, tokens, or secrets.
 * Never blocks or fails core emergency coordination.
 */
export async function dispatchConsentedFamilyNotifications(
  db: DatabaseClient,
  input: {
    tenantId: string;
    careMissionId: string;
    missionCode: string;
    eventType: string;
    requiredScope: ConsentScope;
    safeTitle: string;
    safeBody: string;
    confirmedHospitalName?: string | null;
  }
) {
  const available = await isConsentTablesAvailable(db);
  if (!available) return { dispatched: 0, skipped: 0, reason: 'CONSENT_TABLES_UNAVAILABLE' };

  const provider = getExternalNotificationProvider();
  const consRes = await db.query<{
    emergency_contact_id: string;
    contact_reference: string;
    contact_name: string;
  }>(
    `SELECT c.emergency_contact_id, ec.contact_reference, ec.contact_name
     FROM emergency_contact_consents c
     JOIN emergency_contacts ec ON ec.id = c.emergency_contact_id
     JOIN care_missions cm ON cm.patient_profile_id = c.patient_profile_id
     WHERE cm.id = $1
       AND cm.tenant_id = $2
       AND c.tenant_id = $2
       AND c.consent_scope = $3
       AND c.consent_status = 'GRANTED'`,
    [input.careMissionId, input.tenantId, input.requiredScope]
  );

  let dispatched = 0;
  let skipped = 0;

  for (const row of consRes.rows) {
    const idempotencyKey = `famnotif:${input.careMissionId}:${row.emergency_contact_id}:${input.eventType}`;
    const safeHospitalPart =
      input.requiredScope === 'CONFIRMED_HOSPITAL' && input.confirmedHospitalName
        ? ` Confirmed hospital: ${input.confirmedHospitalName}.`
        : '';
    const finalBody = `${input.safeBody}${safeHospitalPart} Ref: ${input.missionCode}.`.slice(0, 400);

    const deliveryStatus = provider.isConfigured ? 'QUEUED' : 'UNAVAILABLE';
    const ins = await db.query<{ id: string }>(
      `INSERT INTO emergency_contact_notifications (
         tenant_id, care_mission_id, emergency_contact_id, event_type, consent_scope,
         channel, delivery_status, safe_title, safe_body, idempotency_key, provider_name
       ) VALUES ($1,$2,$3,$4,$5,'SMS',$6,$7,$8,$9,$10)
       ON CONFLICT (idempotency_key) DO NOTHING
       RETURNING id`,
      [
        input.tenantId,
        input.careMissionId,
        row.emergency_contact_id,
        input.eventType,
        input.requiredScope,
        deliveryStatus,
        input.safeTitle.slice(0, 120),
        finalBody,
        idempotencyKey,
        provider.name,
      ]
    );
    if (!ins.rows[0]) {
      skipped++;
      continue;
    }

    // Re-check provider honestly (do NOT claim DELIVERED without provider callback!)
    if (!provider.isConfigured) {
      dispatched++;
      continue;
    }

    const res = await provider.send({
      recipientRef: crypto.createHash('sha256').update(row.contact_reference).digest('hex').slice(0, 16),
      channel: 'SMS',
      title: input.safeTitle,
      body: finalBody,
      idempotencyKey,
    });
    await db.query(
      `UPDATE emergency_contact_notifications
       SET delivery_status = $2, provider_message_ref = $3, last_error = $4, updated_at = CURRENT_TIMESTAMP
       WHERE id = $1`,
      [ins.rows[0].id, res.status, res.providerMessageRef ?? null, res.error ?? null]
    );
    dispatched++;
  }

  return { dispatched, skipped, externalProviderConfigured: provider.isConfigured };
}

export async function getOrInitNotificationPreferences(
  db: DatabaseClient,
  userId: string
) {
  const existing = await db.query(
    `SELECT in_app_enabled, sms_enabled, email_enabled, preferred_language, updated_at
     FROM notification_preferences
     WHERE user_id = $1
     LIMIT 1`,
    [userId]
  );
  if (existing.rows[0]) return existing.rows[0];
  return {
    in_app_enabled: true,
    sms_enabled: false,
    email_enabled: false,
    preferred_language: 'en',
    updated_at: null,
  };
}

export async function upsertNotificationPreferences(
  db: DatabaseClient,
  userId: string,
  input: {
    inAppEnabled?: boolean;
    smsEnabled?: boolean;
    emailEnabled?: boolean;
    preferredLanguage?: string;
  }
) {
  const res = await db.query(
    `INSERT INTO notification_preferences (
       user_id, in_app_enabled, sms_enabled, email_enabled, preferred_language, updated_at
     ) VALUES ($1, COALESCE($2, TRUE), COALESCE($3, FALSE), COALESCE($4, FALSE), COALESCE($5, 'en'), CURRENT_TIMESTAMP)
     ON CONFLICT (user_id) DO UPDATE SET
       in_app_enabled = COALESCE($2, notification_preferences.in_app_enabled),
       sms_enabled = COALESCE($3, notification_preferences.sms_enabled),
       email_enabled = COALESCE($4, notification_preferences.email_enabled),
       preferred_language = COALESCE($5, notification_preferences.preferred_language),
       updated_at = CURRENT_TIMESTAMP
     RETURNING in_app_enabled, sms_enabled, email_enabled, preferred_language, updated_at`,
    [
      userId,
      input.inAppEnabled ?? null,
      input.smsEnabled ?? null,
      input.emailEnabled ?? null,
      input.preferredLanguage ?? null,
    ]
  );
  return res.rows[0];
}
