import crypto from 'node:crypto';
import { Router, type Request } from 'express';
import {
  ClinicalHistoryCategorySchema,
  createClinicalHistoryEntry,
  getPatientClinicalHistory,
  getPatientClinicalSummary,
  updateClinicalHistoryEntry,
} from './patient-clinical-history.service.js';
import { resolveOwnPatientProfile } from './patient-vitals.service.js';
import { z } from 'zod';
import { AppError, Errors } from '../../common/errors/app-error.js';
import { sendSuccess } from '../../common/http/api-response.js';
import {
  getPrincipal,
  requireAuth,
} from '../../common/middleware/authenticate.js';
import { requireCsrf, requireRoles } from '../../common/middleware/authorize.js';
import { validateRequest, validateUuidParam } from '../../common/middleware/validate.js';
import { getDatabaseClient, type DatabaseClient } from '../../config/database.js';
import { getPatientMissionOverview } from '../../db/repositories/dashboard-read-models.js';
import { captureSnapshotWithCursor } from '../events/domain-outbox.service.js';
import {
  CONSENT_SCOPES,
  MAX_EMERGENCY_CONTACTS_PER_PATIENT,
  getContactConsentHistory,
  getOrInitNotificationPreferences,
  getPatientMissionTrackingView,
  issuePatientShareLink,
  revokePatientShareLink,
  setContactConsentScopes,
  upsertNotificationPreferences,
} from './patient-coordination.service.js';
import { getExternalNotificationProvider } from '../notifications/notification-provider.js';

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

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) * 10) / 10;
}

async function ensurePatientProfile(
  db: DatabaseClient,
  tenantId: string,
  userId: string,
  fallbackDisplayName: string
): Promise<{ id: string }> {
  const existing = await db.query<{ id: string }>(
    `SELECT id FROM patient_profiles WHERE user_id = $1 AND tenant_id = $2 LIMIT 1`,
    [userId, tenantId]
  );
  if (existing.rows[0]) {
    return existing.rows[0];
  }

  const refCode = `LG-${crypto.randomInt(100000, 999999)}`;
  const inserted = await db.query<{ id: string }>(
    `INSERT INTO patient_profiles (
       tenant_id, user_id, patient_ref_code, display_name, preferred_language, is_demo
     ) VALUES ($1, $2, $3, $4, 'en', FALSE)
     RETURNING id`,
    [tenantId, userId, refCode, fallbackDisplayName]
  );
  return inserted.rows[0]!;
}

const ProfilePatchSchema = z.object({
  displayName: z.string().trim().min(2).max(120).optional(),
  contactReference: z.string().trim().max(80).nullable().optional(),
  preferredLanguage: z.string().trim().min(2).max(16).optional(),
  coordinationNotes: z.string().trim().max(500).nullable().optional(),
  affordabilityPreference: z
    .enum(['PUBLIC', 'LOW_COST', 'INSURED', 'ANY'])
    .nullable()
    .optional(),
});

const ContactCreateSchema = z.object({
  contactName: z.string().trim().min(2).max(120),
  relationship: z.string().trim().min(2).max(60),
  contactReference: z.string().trim().min(4).max(80),
  preferredLanguage: z.string().trim().min(2).max(16).default('en'),
  isPrimary: z.boolean().default(false),
});

const ContactPatchSchema = z.object({
  contactName: z.string().trim().min(2).max(120).optional(),
  relationship: z.string().trim().min(2).max(60).optional(),
  contactReference: z.string().trim().min(4).max(80).optional(),
  preferredLanguage: z.string().trim().min(2).max(16).optional(),
  isPrimary: z.boolean().optional(),
});

const NearbyQuerySchema = z.object({
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
});

const ConsentUpdateSchema = z.object({
  scopes: z.array(z.enum(CONSENT_SCOPES)).min(1).max(7),
  status: z.enum(['GRANTED', 'REVOKED']),
});

const NotificationPrefsSchema = z.object({
  inAppEnabled: z.boolean().optional(),
  smsEnabled: z.boolean().optional(),
  emailEnabled: z.boolean().optional(),
  preferredLanguage: z.string().trim().min(2).max(16).optional(),
});

const ShareLinkCreateSchema = z.object({
  ttlHours: z.number().int().min(1).max(72).optional(),
});

const UuidSchema = z.string().uuid();
function parseUuid(raw: string, label: string): string {
  const parsed = UuidSchema.safeParse(raw);
  if (!parsed.success) throw Errors.badRequest(`Invalid ${label}.`);
  return parsed.data;
}

function param(req: Request, key: string): string {
  const val = req.params[key];
  return Array.isArray(val) ? String(val[0] ?? '') : String(val ?? '');
}

export const patientsRouter = Router();
patientsRouter.use(requireAuth);
patientsRouter.param('patientProfileId', validateUuidParam('patientProfileId'));
patientsRouter.param('entryId', validateUuidParam('entryId'));

// GET /api/v1/patients/me/profile
patientsRouter.get('/me/profile', requireRoles('PATIENT', 'ADMIN'), async (_req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const result = await db.query(
    `SELECT
       id, patient_ref_code, display_name, contact_reference,
       preferred_language, coordination_notes, affordability_preference,
       consent_version, is_demo, created_at, updated_at
     FROM patient_profiles
     WHERE user_id = $1 AND tenant_id = $2
     LIMIT 1`,
    [principal.userId, principal.tenantId]
  );
  sendSuccess(res, 200, { profile: result.rows[0] ?? null });
});

// PATCH /api/v1/patients/me/profile
patientsRouter.patch(
  '/me/profile',
  requireCsrf,
  requireRoles('PATIENT'),
  validateRequest({ body: ProfilePatchSchema }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const owned = await ensurePatientProfile(
      db,
      principal.tenantId,
      principal.userId,
      principal.displayName
    );
    const updated = await db.query(
      `UPDATE patient_profiles
       SET display_name = COALESCE($1, display_name),
           contact_reference = CASE WHEN $2::boolean THEN $3 ELSE contact_reference END,
           preferred_language = COALESCE($4, preferred_language),
           coordination_notes = CASE WHEN $5::boolean THEN $6 ELSE coordination_notes END,
           affordability_preference = CASE WHEN $7::boolean THEN $8 ELSE affordability_preference END,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $9 AND tenant_id = $10 AND user_id = $11
       RETURNING id, patient_ref_code, display_name, contact_reference,
                 preferred_language, coordination_notes, affordability_preference,
                 consent_version, is_demo, created_at, updated_at`,
      [
        req.body.displayName ?? null,
        Object.prototype.hasOwnProperty.call(req.body, 'contactReference'),
        req.body.contactReference ?? null,
        req.body.preferredLanguage ?? null,
        Object.prototype.hasOwnProperty.call(req.body, 'coordinationNotes'),
        req.body.coordinationNotes ?? null,
        Object.prototype.hasOwnProperty.call(req.body, 'affordabilityPreference'),
        req.body.affordabilityPreference ?? null,
        owned.id,
        principal.tenantId,
        principal.userId,
      ]
    );
    sendSuccess(res, 200, { profile: updated.rows[0] });
  }
);

// GET /api/v1/patients/me/missions
patientsRouter.get('/me/missions', requireRoles('PATIENT'), async (_req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const { data: missions, syncCursor } = await captureSnapshotWithCursor(
    db,
    principal.tenantId,
    (tx) => getPatientMissionOverview(tx, principal)
  );
  sendSuccess(res, 200, { missions, syncCursor });
});

// GET /api/v1/patients/me/contacts
patientsRouter.get('/me/contacts', requireRoles('PATIENT'), async (_req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const profile = await db.query<{ id: string }>(
    `SELECT id FROM patient_profiles WHERE user_id = $1 AND tenant_id = $2 LIMIT 1`,
    [principal.userId, principal.tenantId]
  );
  if (!profile.rows[0]) {
    sendSuccess(res, 200, { contacts: [] });
    return;
  }
  const contacts = await db.query(
    `SELECT id, contact_name, relationship, contact_reference, preferred_language, is_primary, created_at
     FROM emergency_contacts
     WHERE patient_profile_id = $1
     ORDER BY is_primary DESC, created_at ASC`,
    [profile.rows[0].id]
  );
  sendSuccess(res, 200, { contacts: contacts.rows });
});

// POST /api/v1/patients/me/contacts
patientsRouter.post(
  '/me/contacts',
  requireCsrf,
  requireRoles('PATIENT'),
  validateRequest({ body: ContactCreateSchema }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const contact = await db.withTransaction(async (tx) => {
      const owned = await ensurePatientProfile(
        tx,
        principal.tenantId,
        principal.userId,
        principal.displayName
      );
      const cntRes = await tx.query<{ cnt: string }>(
        `SELECT COUNT(*)::text AS cnt FROM emergency_contacts WHERE patient_profile_id = $1`,
        [owned.id]
      );
      if (Number(cntRes.rows[0]?.cnt ?? 0) >= MAX_EMERGENCY_CONTACTS_PER_PATIENT) {
        throw Errors.badRequest(
          `Maximum of ${MAX_EMERGENCY_CONTACTS_PER_PATIENT} emergency contacts reached.`
        );
      }
      if (req.body.isPrimary) {
        await tx.query(
          `UPDATE emergency_contacts SET is_primary = FALSE WHERE patient_profile_id = $1`,
          [owned.id]
        );
      }
      const inserted = await tx.query<{ id: string }>(
        `INSERT INTO emergency_contacts (
           patient_profile_id, contact_name, relationship, contact_reference,
           preferred_language, is_primary
         ) VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id, contact_name, relationship, contact_reference, preferred_language, is_primary, created_at`,
        [
          owned.id,
          req.body.contactName,
          req.body.relationship,
          req.body.contactReference,
          req.body.preferredLanguage,
          req.body.isPrimary,
        ]
      );
      await tx.query(
        `INSERT INTO audit_events (tenant_id, actor_user_id, actor_role, action, entity_type, entity_id, reason, source, event_timestamp)
         VALUES ($1,$2,$3,'EMERGENCY_CONTACT_CREATED','emergency_contacts',$4,'Contact added (no sharing consent implied).','PATIENT_API',CURRENT_TIMESTAMP)`,
        [principal.tenantId, principal.userId, principal.role, inserted.rows[0]!.id]
      );
      return {
        ...inserted.rows[0],
        verification_status: 'UNVERIFIED',
        consent_implied: false,
      };
    });
    sendSuccess(res, 201, { contact });
  }
);

// PATCH /api/v1/patients/me/contacts/:contactId
patientsRouter.patch(
  '/me/contacts/:contactId',
  requireCsrf,
  requireRoles('PATIENT'),
  validateRequest({ body: ContactPatchSchema }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const contactId = param(req, 'contactId');
    const updated = await db.withTransaction(async (tx) => {
      const ownerRes = await tx.query<{ id: string }>(
        `SELECT ec.id
         FROM emergency_contacts ec
         JOIN patient_profiles pp ON pp.id = ec.patient_profile_id
         WHERE ec.id = $1 AND pp.user_id = $2 AND pp.tenant_id = $3
         LIMIT 1`,
        [contactId, principal.userId, principal.tenantId]
      );
      if (!ownerRes.rows[0]) {
        throw Errors.notFound('Emergency contact not found.');
      }
      const profileRes = await tx.query<{ id: string }>(
        `SELECT id FROM patient_profiles WHERE user_id = $1 AND tenant_id = $2 LIMIT 1`,
        [principal.userId, principal.tenantId]
      );
      if (req.body.isPrimary === true && profileRes.rows[0]) {
        await tx.query(
          `UPDATE emergency_contacts SET is_primary = FALSE WHERE patient_profile_id = $1`,
          [profileRes.rows[0].id]
        );
      }
      const result = await tx.query(
        `UPDATE emergency_contacts
         SET contact_name = COALESCE($1, contact_name),
             relationship = COALESCE($2, relationship),
             contact_reference = COALESCE($3, contact_reference),
             preferred_language = COALESCE($4, preferred_language),
             is_primary = COALESCE($5, is_primary)
         WHERE id = $6
         RETURNING id, contact_name, relationship, contact_reference, preferred_language, is_primary, created_at`,
        [
          req.body.contactName ?? null,
          req.body.relationship ?? null,
          req.body.contactReference ?? null,
          req.body.preferredLanguage ?? null,
          typeof req.body.isPrimary === 'boolean' ? req.body.isPrimary : null,
          contactId,
        ]
      );
      return result.rows[0];
    });
    sendSuccess(res, 200, { contact: updated });
  }
);

// DELETE /api/v1/patients/me/contacts/:contactId
patientsRouter.delete(
  '/me/contacts/:contactId',
  requireCsrf,
  requireRoles('PATIENT'),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const contactId = param(req, 'contactId');
    const deleted = await db.query(
      `DELETE FROM emergency_contacts ec
       USING patient_profiles pp
       WHERE ec.id = $1
         AND ec.patient_profile_id = pp.id
         AND pp.user_id = $2
         AND pp.tenant_id = $3
       RETURNING ec.id`,
      [contactId, principal.userId, principal.tenantId]
    );
    if (!deleted.rowCount) {
      throw Errors.notFound('Emergency contact not found.');
    }
    sendSuccess(res, 200, { deleted: true, contactId });
  }
);

// GET /api/v1/patients/me/missions/:missionId/tracking
patientsRouter.get(
  '/me/missions/:missionId/tracking',
  requireRoles('PATIENT', 'DISPATCHER', 'ADMIN'),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const missionId = parseUuid(param(req, 'missionId'), 'mission ID');
    const tracking = await getPatientMissionTrackingView(db, principal, missionId);
    sendSuccess(res, 200, tracking);
  }
);

// POST /api/v1/patients/me/missions/:missionId/share-link
patientsRouter.post(
  '/me/missions/:missionId/share-link',
  requireCsrf,
  requireRoles('PATIENT'),
  validateRequest({ body: ShareLinkCreateSchema.optional() }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const missionId = parseUuid(param(req, 'missionId'), 'mission ID');
    const out = await issuePatientShareLink(db, principal, missionId, req.body?.ttlHours);
    sendSuccess(res, 201, out);
  }
);

// POST /api/v1/patients/me/share-links/:tokenId/revoke
patientsRouter.post(
  '/me/share-links/:tokenId/revoke',
  requireCsrf,
  requireRoles('PATIENT', 'ADMIN'),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const tokenId = parseUuid(param(req, 'tokenId'), 'sharing link ID');
    const out = await revokePatientShareLink(db, principal, tokenId);
    sendSuccess(res, 200, out);
  }
);

// POST /api/v1/patients/me/contacts/:contactId/consent
patientsRouter.post(
  '/me/contacts/:contactId/consent',
  requireCsrf,
  requireRoles('PATIENT'),
  validateRequest({ body: ConsentUpdateSchema }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const contactId = parseUuid(param(req, 'contactId'), 'contact ID');
    const out = await setContactConsentScopes(db, principal, contactId, req.body);
    sendSuccess(res, 200, out);
  }
);

// GET /api/v1/patients/me/contacts/:contactId/consent-history
patientsRouter.get(
  '/me/contacts/:contactId/consent-history',
  requireRoles('PATIENT'),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const contactId = parseUuid(param(req, 'contactId'), 'contact ID');
    const out = await getContactConsentHistory(db, principal, contactId);
    sendSuccess(res, 200, out);
  }
);

// GET /api/v1/patients/me/notification-preferences
patientsRouter.get('/me/notification-preferences', requireRoles('PATIENT'), async (_req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const prefs = await getOrInitNotificationPreferences(db, principal.userId);
  const provider = getExternalNotificationProvider();
  sendSuccess(res, 200, {
    preferences: prefs,
    channels: {
      inApp: 'AVAILABLE',
      email: provider.isConfigured ? 'CONFIGURED' : 'UNAVAILABLE',
      sms: 'UNAVAILABLE',
      push: 'UNAVAILABLE',
    },
    note: provider.isConfigured
      ? 'IN_APP is active; external email webhook is configured. SMS/Push remain unavailable.'
      : 'Only IN_APP notifications are active. External SMS, email, and push channels are not configured.',
  });
});

// PATCH /api/v1/patients/me/notification-preferences
patientsRouter.patch(
  '/me/notification-preferences',
  requireCsrf,
  requireRoles('PATIENT'),
  validateRequest({ body: NotificationPrefsSchema }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const prefs = await upsertNotificationPreferences(db, principal.userId, req.body);
    sendSuccess(res, 200, { preferences: prefs });
  }
);

// GET /api/v1/patients/nearby-hospitals — truthful tenant hospitals + TRUSTNET status
// Never fabricates distance, ratings, or bed capacity.
patientsRouter.get(
  '/nearby-hospitals',
  requireRoles('PATIENT', 'DISPATCHER', 'ADMIN'),
  validateRequest({ query: NearbyQuerySchema }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const userLat =
      typeof req.query['lat'] === 'string' && req.query['lat'].length > 0
        ? Number(req.query['lat'])
        : undefined;
    const userLng =
      typeof req.query['lng'] === 'string' && req.query['lng'].length > 0
        ? Number(req.query['lng'])
        : undefined;
    const hasCoords = Number.isFinite(userLat) && Number.isFinite(userLng);

    const hospRes = await db.query<{
      id: string;
      facility_code: string;
      name: string;
      facility_type: string;
      address_line: string;
      jurisdiction_code: string;
      latitude: number | null;
      longitude: number | null;
      operating_status: string;
      affordability_band: string | null;
      verification_status: string | null;
      verification_timestamp: string | null;
      status_reason: string | null;
    }>(
      `SELECT
         h.id, h.facility_code, h.name, h.facility_type, h.address_line,
         h.jurisdiction_code, h.latitude, h.longitude, h.operating_status,
         h.affordability_band,
         tp.verification_status,
         tp.verification_timestamp,
         tp.status_reason
       FROM hospitals h
       LEFT JOIN trustnet_passports tp
         ON tp.tenant_id = h.tenant_id
        AND tp.resource_type = 'HOSPITAL'
        AND tp.resource_id = h.id
       WHERE h.tenant_id = $1
       ORDER BY h.name ASC`,
      [principal.tenantId]
    );

    const capsRes = await db.query<{
      hospital_id: string;
      capability_code: string;
      capability_name: string;
      capability_category: string;
      verification_state: string;
      last_verified_at: string | null;
    }>(
      `SELECT fc.hospital_id, fc.capability_code, fc.capability_name,
              fc.capability_category, fc.verification_state, fc.last_verified_at
       FROM facility_capabilities fc
       JOIN hospitals h ON h.id = fc.hospital_id
       WHERE h.tenant_id = $1
       ORDER BY fc.capability_name ASC`,
      [principal.tenantId]
    );

    const capsByHospital = new Map<string, typeof capsRes.rows>();
    for (const cap of capsRes.rows) {
      const list = capsByHospital.get(cap.hospital_id) ?? [];
      list.push(cap);
      capsByHospital.set(cap.hospital_id, list);
    }

    const hospitals = hospRes.rows.map((h) => {
      const distanceKm =
        hasCoords && h.latitude !== null && h.longitude !== null
          ? haversineKm(userLat!, userLng!, h.latitude, h.longitude)
          : null;
      return {
        id: h.id,
        facilityCode: h.facility_code,
        name: h.name,
        facilityType: h.facility_type,
        addressLine: h.address_line,
        jurisdictionCode: h.jurisdiction_code,
        latitude: h.latitude,
        longitude: h.longitude,
        operatingStatus: h.operating_status,
        affordabilityBand: h.affordability_band,
        verificationStatus: h.verification_status ?? 'UNKNOWN',
        verificationTimestamp: h.verification_timestamp,
        statusReason: h.status_reason,
        distanceKm,
        distanceSource: distanceKm !== null ? 'HAVERSINE_STRAIGHT_LINE' : 'UNAVAILABLE',
        rating: null, // No verified patient rating source exists in database
        capabilities: (capsByHospital.get(h.id) ?? []).map((c) => ({
          code: c.capability_code,
          name: c.capability_name,
          category: c.capability_category,
          verificationState: c.verification_state,
          lastVerifiedAt: c.last_verified_at,
        })),
      };
    });

    if (hasCoords) {
      hospitals.sort((a, b) => (a.distanceKm ?? 999999) - (b.distanceKm ?? 999999));
    }

    sendSuccess(res, 200, {
      hospitals,
      locationProvided: hasCoords,
      routingNote: hasCoords
        ? 'Distances are straight-line Haversine estimates, not live road-network routes.'
        : 'Enable browser location (or enter coordinates) to sort by straight-line distance.',
    });
  }
);

// -----------------------------------------------------------------------------
// Workstream A — Patient Clinical History (all 6 normalized tables from 0022-0025)
// -----------------------------------------------------------------------------
patientsRouter.get('/me/clinical-summary', requireRoles('PATIENT'), async (_req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const own = await resolveOwnPatientProfile(db, principal);
  if (!own) throw Errors.notFound('No patient profile is associated with this account.');
  const summary = await getPatientClinicalSummary(db, principal, own.id);
  sendSuccess(res, 200, summary);
});

patientsRouter.get('/me/clinical-history', requireRoles('PATIENT'), async (req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const own = await resolveOwnPatientProfile(db, principal);
  if (!own) throw Errors.notFound('No patient profile is associated with this account.');
  const catParsed = ClinicalHistoryCategorySchema.safeParse(req.query['category']);
  const limit = Number(req.query['limit'] ?? 50);
  const offset = Number(req.query['offset'] ?? 0);
  const data = await getPatientClinicalHistory(db, principal, own.id, {
    category: catParsed.success ? catParsed.data : undefined,
    limit: Number.isFinite(limit) ? limit : 50,
    offset: Number.isFinite(offset) ? offset : 0,
  });
  sendSuccess(res, 200, data);
});

patientsRouter.post(
  '/me/clinical-history/:category',
  requireRoles('PATIENT'),
  requireCsrf,
  async (req, res) => {
    const catParsed = ClinicalHistoryCategorySchema.safeParse(req.params['category']);
    if (!catParsed.success) throw Errors.badRequest('Unsupported clinical history category.');
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const own = await resolveOwnPatientProfile(db, principal);
    if (!own) throw Errors.notFound('No patient profile is associated with this account.');
    const entry = await createClinicalHistoryEntry(db, principal, own.id, catParsed.data, req.body);
    sendSuccess(res, 201, { category: catParsed.data, entry });
  }
);

patientsRouter.patch(
  '/me/clinical-history/:category/:entryId',
  requireRoles('PATIENT'),
  requireCsrf,
  async (req, res) => {
    const catParsed = ClinicalHistoryCategorySchema.safeParse(req.params['category']);
    if (!catParsed.success) throw Errors.badRequest('Unsupported clinical history category.');
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const own = await resolveOwnPatientProfile(db, principal);
    if (!own) throw Errors.notFound('No patient profile is associated with this account.');
    const entry = await updateClinicalHistoryEntry(
      db,
      principal,
      own.id,
      catParsed.data,
      String(req.params['entryId']),
      req.body
    );
    sendSuccess(res, 200, { category: catParsed.data, entry });
  }
);

patientsRouter.get(
  '/:patientProfileId/clinical-summary',
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const summary = await getPatientClinicalSummary(
      db,
      principal,
      String(req.params['patientProfileId'])
    );
    sendSuccess(res, 200, summary);
  }
);

patientsRouter.get(
  '/:patientProfileId/clinical-history',
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const catParsed = ClinicalHistoryCategorySchema.safeParse(req.query['category']);
    const limit = Number(req.query['limit'] ?? 50);
    const offset = Number(req.query['offset'] ?? 0);
    const data = await getPatientClinicalHistory(
      db,
      principal,
      String(req.params['patientProfileId']),
      {
        category: catParsed.success ? catParsed.data : undefined,
        limit: Number.isFinite(limit) ? limit : 50,
        offset: Number.isFinite(offset) ? offset : 0,
      }
    );
    sendSuccess(res, 200, data);
  }
);

patientsRouter.post(
  '/:patientProfileId/clinical-history/:category',
  requireCsrf,
  async (req, res) => {
    const catParsed = ClinicalHistoryCategorySchema.safeParse(req.params['category']);
    if (!catParsed.success) throw Errors.badRequest('Unsupported clinical history category.');
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const entry = await createClinicalHistoryEntry(
      db,
      principal,
      String(req.params['patientProfileId']),
      catParsed.data,
      req.body
    );
    sendSuccess(res, 201, { category: catParsed.data, entry });
  }
);

patientsRouter.patch(
  '/:patientProfileId/clinical-history/:category/:entryId',
  requireCsrf,
  async (req, res) => {
    const catParsed = ClinicalHistoryCategorySchema.safeParse(req.params['category']);
    if (!catParsed.success) throw Errors.badRequest('Unsupported clinical history category.');
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const entry = await updateClinicalHistoryEntry(
      db,
      principal,
      String(req.params['patientProfileId']),
      catParsed.data,
      String(req.params['entryId']),
      req.body
    );
    sendSuccess(res, 200, { category: catParsed.data, entry });
  }
);
