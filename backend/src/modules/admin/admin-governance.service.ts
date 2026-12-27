import crypto from 'node:crypto';
import type { DatabaseClient } from '../../config/database.js';
import { AppError, Errors } from '../../common/errors/app-error.js';
import type { AuthenticatedPrincipal } from '../../common/types/roles.js';
import { getExternalNotificationProvider } from '../notifications/notification-provider.js';
import { getRoutingProvider } from '../allocation/routing-provider.js';
import { getEventDistributionHealth } from '../../config/redis-pubsub.js';

export const ORG_VERIFICATION_STATUSES = [
  'NOT_SUBMITTED',
  'SUBMITTED',
  'UNDER_REVIEW',
  'NEEDS_INFORMATION',
  'VERIFIED',
  'REJECTED',
  'SUSPENDED',
  'EXPIRED',
] as const;

export type OrgVerificationStatus = (typeof ORG_VERIFICATION_STATUSES)[number];

export async function getAdminOverview(db: DatabaseClient, tenantId: string) {
  const [orgsRes, ambRes, missionRes, refRes, famRes, escRes] = await Promise.all([
    db.query<{
      total: string;
      active: string;
      under_review: string;
      suspended: string;
    }>(
      `SELECT COUNT(*)::text AS total,
              COUNT(*) FILTER (WHERE status = 'ACTIVE')::text AS active,
              COUNT(*) FILTER (WHERE status = 'UNDER_REVIEW')::text AS under_review,
              COUNT(*) FILTER (WHERE status = 'SUSPENDED')::text AS suspended
       FROM organizations WHERE tenant_id = $1`,
      [tenantId]
    ),
    db.query<{
      registered: string;
      available: string;
      committed: string;
      suspended_or_oos: string;
    }>(
      `SELECT COUNT(*)::text AS registered,
              COUNT(*) FILTER (WHERE operational_status = 'AVAILABLE')::text AS available,
              COUNT(*) FILTER (WHERE operational_status IN ('ASSIGNED','EN_ROUTE_TO_PATIENT','AT_PICKUP_LOCATION','TRANSPORTING'))::text AS committed,
              COUNT(*) FILTER (WHERE operational_status IN ('OUT_OF_SERVICE','SUSPENDED'))::text AS suspended_or_oos
       FROM ambulances WHERE tenant_id = $1`,
      [tenantId]
    ),
    db.query<{
      total: string;
      active: string;
      awaiting_allocation: string;
      awaiting_hospital: string;
      awaiting_handover: string;
      completed: string;
    }>(
      `SELECT COUNT(*)::text AS total,
              COUNT(*) FILTER (WHERE current_state NOT IN ('CLOSED','CANCELLED','MISSION_COMPLETED','MISSION_CANCELLED'))::text AS active,
              COUNT(*) FILTER (WHERE current_state IN ('RECEIVED','CREATED','INTAKE_REVIEW','AWAITING_RESOURCE_RECOMMENDATION','AWAITING_ALLOCATION'))::text AS awaiting_allocation,
              COUNT(*) FILTER (WHERE current_state IN ('FACILITY_COORDINATION_PENDING','REFERRAL_PENDING'))::text AS awaiting_hospital,
              COUNT(*) FILTER (WHERE current_state IN ('ARRIVED_AT_HOSPITAL','ARRIVED_AT_FACILITY','HANDOVER_PENDING','HANDOVER_IN_PROGRESS'))::text AS awaiting_handover,
              COUNT(*) FILTER (WHERE current_state IN ('CLOSED','MISSION_COMPLETED'))::text AS completed
       FROM care_missions WHERE tenant_id = $1`,
      [tenantId]
    ),
    db.query<{
      total: string;
      pending: string;
      accepted: string;
      declined: string;
      expired: string;
    }>(
      `SELECT COUNT(*)::text AS total,
              COUNT(*) FILTER (WHERE rr.status IN ('PENDING','NEEDS_CLARIFICATION','CAPACITY_UNCONFIRMED'))::text AS pending,
              COUNT(*) FILTER (WHERE rr.status IN ('ACCEPTED','HANDOVER_ACKNOWLEDGED'))::text AS accepted,
              COUNT(*) FILTER (WHERE rr.status = 'DECLINED')::text AS declined,
              COUNT(*) FILTER (WHERE rr.status = 'EXPIRED')::text AS expired
       FROM referral_requests rr
       JOIN care_missions cm ON cm.id = rr.care_mission_id
       WHERE cm.tenant_id = $1`,
      [tenantId]
    ),
    db.query<{ active: string }>(
      `SELECT COUNT(*)::text AS active
       FROM family_referral_requests
       WHERE tenant_id = $1
         AND review_status IN ('SUBMITTED','UNDER_REVIEW','ACKNOWLEDGED','NEEDS_INFORMATION','SECOND_REFERRAL_INITIATED')`,
      [tenantId]
    ),
    db.query<{ unresolved: string }>(
      `SELECT COUNT(*)::text AS unresolved
       FROM care_missions
       WHERE tenant_id = $1 AND has_active_escalation = TRUE
         AND current_state NOT IN ('CLOSED','CANCELLED','MISSION_COMPLETED','MISSION_CANCELLED')`,
      [tenantId]
    ),
  ]);

  const o = orgsRes.rows[0]!;
  const a = ambRes.rows[0]!;
  const m = missionRes.rows[0]!;
  const r = refRes.rows[0]!;

  return {
    dataOrigin: 'DATABASE_LIVE_SYNTHETIC_SEED',
    capturedAt: new Date().toISOString(),
    organizations: {
      totalRegistered: Number(o.total),
      activeVerified: Number(o.active),
      awaitingVerification: Number(o.under_review),
      suspended: Number(o.suspended),
    },
    resources: {
      registered: Number(a.registered),
      operationallyAvailable: Number(a.available),
      committed: Number(a.committed),
      suspendedOrOutOfService: Number(a.suspended_or_oos),
    },
    missions: {
      total: Number(m.total),
      active: Number(m.active),
      awaitingAllocation: Number(m.awaiting_allocation),
      awaitingHospitalAcceptance: Number(m.awaiting_hospital),
      awaitingHandover: Number(m.awaiting_handover),
      completed: Number(m.completed),
    },
    referrals: {
      total: Number(r.total),
      pending: Number(r.pending),
      accepted: Number(r.accepted),
      declined: Number(r.declined),
      expired: Number(r.expired),
    },
    activeFamilySecondReferrals: Number(famRes.rows[0]!.active),
    unresolvedEscalations: Number(escRes.rows[0]!.unresolved),
  };
}

export async function getAdminAlerts(db: DatabaseClient, tenantId: string) {
  const alerts: Array<{
    id: string;
    severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
    source: string;
    title: string;
    entityRef: string;
    status: 'OPEN';
    recommendedAction: string;
    createdAt: string;
  }> = [];

  const nowIso = new Date().toISOString();

  const [stalePassports, suspendedOrgs, openIssues, escMissions, notifFailures] = await Promise.all([
    db.query<{ resource_code: string; verification_status: string; updated_at: string }>(
      `SELECT resource_code, verification_status, updated_at
       FROM trustnet_passports
       WHERE tenant_id = $1 AND verification_status IN ('STALE','UNKNOWN','SUSPENDED')
       ORDER BY updated_at DESC LIMIT 50`,
      [tenantId]
    ),
    db.query<{ id: string; name: string; updated_at: string }>(
      `SELECT id, name, updated_at FROM organizations WHERE tenant_id = $1 AND status = 'SUSPENDED'`,
      [tenantId]
    ),
    db.query<{ id: string; issue_category: string; severity: string; reported_at: string }>(
      `SELECT id, issue_category, severity, reported_at
       FROM operational_issues
       WHERE tenant_id = $1 AND resolution_status = 'OPEN' LIMIT 50`,
      [tenantId]
    ),
    db.query<{ mission_code: string; active_escalation_category: string | null; active_escalation_at: string | null }>(
      `SELECT mission_code, active_escalation_category, active_escalation_at
       FROM care_missions
       WHERE tenant_id = $1 AND has_active_escalation = TRUE
         AND current_state NOT IN ('CLOSED','CANCELLED','MISSION_COMPLETED','MISSION_CANCELLED')
       LIMIT 50`,
      [tenantId]
    ),
    db.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt
       FROM event_delivery_records edr
       JOIN notification_records nr ON nr.id = edr.notification_id
       WHERE nr.tenant_id = $1 AND edr.delivery_status IN ('FAILED','UNAVAILABLE')`,
      [tenantId]
    ),
  ]);

  for (const p of stalePassports.rows) {
    alerts.push({
      id: `trust-${p.resource_code}`,
      severity: p.verification_status === 'SUSPENDED' ? 'HIGH' : 'MEDIUM',
      source: 'TRUSTNET',
      title: `Resource ${p.resource_code} truth state is ${p.verification_status}`,
      entityRef: p.resource_code,
      status: 'OPEN',
      recommendedAction: 'Review evidence provenance and require fresh verification before dispatch.',
      createdAt: p.updated_at,
    });
  }

  for (const o of suspendedOrgs.rows) {
    alerts.push({
      id: `org-susp-${o.id}`,
      severity: 'HIGH',
      source: 'GOVERNANCE',
      title: `Organization ${o.name} is SUSPENDED`,
      entityRef: o.id,
      status: 'OPEN',
      recommendedAction: 'Verify compliance status before reinstatement.',
      createdAt: o.updated_at,
    });
  }

  for (const i of openIssues.rows) {
    alerts.push({
      id: `issue-${i.id}`,
      severity: i.severity === 'CRITICAL_SAFETY' ? 'CRITICAL' : 'MEDIUM',
      source: 'FLEET_READINESS',
      title: `Open readiness issue: ${i.issue_category}`,
      entityRef: i.id,
      status: 'OPEN',
      recommendedAction: 'Assign supervisor review.',
      createdAt: i.reported_at,
    });
  }

  for (const m of escMissions.rows) {
    alerts.push({
      id: `esc-${m.mission_code}`,
      severity: 'HIGH',
      source: 'MISSION_LIFECYCLE',
      title: `Unresolved escalation on ${m.mission_code} (${m.active_escalation_category ?? 'ALERT'})`,
      entityRef: m.mission_code,
      status: 'OPEN',
      recommendedAction: 'Coordinate with assigned dispatcher and receiving hospital.',
      createdAt: m.active_escalation_at ?? nowIso,
    });
  }

  if (Number(notifFailures.rows[0]?.cnt ?? 0) > 0) {
    alerts.push({
      id: 'notif-failures',
      severity: 'MEDIUM',
      source: 'NOTIFICATIONS',
      title: `${notifFailures.rows[0]!.cnt} notification delivery failure(s) recorded`,
      entityRef: 'event_delivery_records',
      status: 'OPEN',
      recommendedAction: 'Inspect provider health; IN_APP fallback remains active.',
      createdAt: nowIso,
    });
  }

  // Honest integration boundary alerts
  if (!getExternalNotificationProvider().isConfigured) {
    alerts.push({
      id: 'ext-notif-unconfigured',
      severity: 'LOW',
      source: 'INTEGRATION',
      title: 'External SMS/Email/Push notification providers are NOT configured',
      entityRef: 'notification-provider',
      status: 'OPEN',
      recommendedAction: 'IN_APP delivery is active. Configure approved vendor credentials to enable external delivery.',
      createdAt: nowIso,
    });
  }
  if (!getRoutingProvider().isVerifiedExternal) {
    alerts.push({
      id: 'ext-routing-unconfigured',
      severity: 'LOW',
      source: 'INTEGRATION',
      title: 'Live road routing provider is NOT configured (using SIMULATED ETA fallback)',
      entityRef: 'routing-provider',
      status: 'OPEN',
      recommendedAction: 'Keep SIMULATED ETA labels visible until OSRM/Valhalla or commercial routing is connected.',
      createdAt: nowIso,
    });
  }

  return alerts;
}

export async function listAdminOrganizations(db: DatabaseClient, tenantId: string) {
  const res = await db.query(
    `SELECT o.id, o.org_code, o.name, o.organization_type, o.jurisdiction_code, o.status,
            o.updated_at,
            lv.verification_status AS latest_verification_status,
            lv.decision_reason AS latest_decision_reason,
            lv.reviewed_at AS latest_reviewed_at
     FROM organizations o
     LEFT JOIN LATERAL (
       SELECT verification_status, decision_reason, reviewed_at
       FROM organization_verifications ov
       WHERE ov.organization_id = o.id
       ORDER BY ov.created_at DESC LIMIT 1
     ) lv ON TRUE
     WHERE o.tenant_id = $1
     ORDER BY o.name ASC`,
    [tenantId]
  );
  return res.rows;
}

export async function listOrganizationVerifications(db: DatabaseClient, tenantId: string) {
  const res = await db.query(
    `SELECT ov.*, o.name AS organization_name, o.organization_type, o.org_code,
            u.display_name AS reviewed_by_name
     FROM organization_verifications ov
     JOIN organizations o ON o.id = ov.organization_id
     LEFT JOIN users u ON u.id = ov.reviewed_by_user_id
     WHERE ov.tenant_id = $1
     ORDER BY ov.created_at DESC
     LIMIT 100`,
    [tenantId]
  );
  return res.rows;
}

export async function decideOrganizationVerification(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  organizationId: string,
  input: {
    decision: OrgVerificationStatus;
    reason: string;
    evidenceReferences?: string[];
    expiresAt?: string;
  }
) {
  if (input.decision === 'VERIFIED' && (!input.evidenceReferences || input.evidenceReferences.length === 0)) {
    throw Errors.badRequest(
      'At least one supporting evidence reference is required to mark an organization VERIFIED.'
    );
  }
  const nowIso = new Date().toISOString();

  return db.withTransaction(async (tx) => {
    const orgRes = await tx.query<{ id: string; tenant_id: string; name: string; status: string }>(
      `SELECT id, tenant_id, name, status FROM organizations WHERE id = $1 FOR UPDATE`,
      [organizationId]
    );
    const org = orgRes.rows[0];
    if (!org || org.tenant_id !== principal.tenantId) {
      throw Errors.notFound('Organization not found.');
    }

    const verRes = await tx.query<{ id: string }>(
      `INSERT INTO organization_verifications (
         tenant_id, organization_id, verification_status, evidence_references,
         reviewed_by_user_id, decision_reason, expires_at, reviewed_at, created_at, updated_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$8,$8)
       RETURNING id`,
      [
        principal.tenantId,
        organizationId,
        input.decision,
        input.evidenceReferences ?? [],
        principal.userId,
        input.reason.trim(),
        input.expiresAt ?? null,
        nowIso,
      ]
    );

    const nextOrgStatus =
      input.decision === 'VERIFIED'
        ? 'ACTIVE'
        : input.decision === 'SUSPENDED'
          ? 'SUSPENDED'
          : input.decision === 'REJECTED'
            ? 'INACTIVE'
            : 'UNDER_REVIEW';

    await tx.query(
      `UPDATE organizations SET status = $2, updated_at = $3 WHERE id = $1`,
      [organizationId, nextOrgStatus, nowIso]
    );

    // If suspending an organization, flag operational alerts on any active missions — NEVER delete/reassign!
    if (input.decision === 'SUSPENDED') {
      const affected = await tx.query<{ care_mission_id: string }>(
        `SELECT DISTINCT care_mission_id
         FROM mission_participants mp
         JOIN care_missions cm ON cm.id = mp.care_mission_id
         WHERE mp.organization_id = $1
           AND cm.current_state NOT IN ('CLOSED','CANCELLED','MISSION_COMPLETED','MISSION_CANCELLED')`,
        [organizationId]
      );
      for (const row of affected.rows) {
        await tx.query(
          `INSERT INTO mission_exceptions (
             care_mission_id, tenant_id, exception_type, severity, status, summary, detail, raised_by_user_id
           ) VALUES ($1,$2,'OTHER','HIGH','OPEN',$3,$4::jsonb,$5)`,
          [
            row.care_mission_id,
            principal.tenantId,
            `Participating organization ${org.name} was SUSPENDED: ${input.reason.trim()}`,
            JSON.stringify({ organizationId, decision: input.decision }),
            principal.userId,
          ]
        );
      }
    }

    await tx.query(
      `INSERT INTO audit_events (
         tenant_id, actor_user_id, actor_role, organization_id,
         action, entity_type, entity_id, previous_state_ref, new_state_ref,
         reason, source, event_timestamp
       ) VALUES ($1,$2,$3,$4,'ORG_VERIFICATION_DECISION','organizations',$5,$6::jsonb,$7::jsonb,$8,'ADMIN_GOVERNANCE',$9)`,
      [
        principal.tenantId,
        principal.userId,
        principal.role,
        principal.organizationId ?? null,
        organizationId,
        JSON.stringify({ status: org.status }),
        JSON.stringify({ status: nextOrgStatus, verificationStatus: input.decision }),
        input.reason.trim(),
        nowIso,
      ]
    );

    return {
      verificationId: verRes.rows[0]!.id,
      organizationId,
      organizationName: org.name,
      previousStatus: org.status,
      newOrganizationStatus: nextOrgStatus,
      verificationStatus: input.decision,
      reviewedAt: nowIso,
    };
  });
}

export async function listTrustnetEvidenceOversight(db: DatabaseClient, tenantId: string) {
  const res = await db.query(
    `SELECT re.id, re.resource_kind, re.resource_id, re.verification_state,
            re.assertion_summary, re.verified_at, re.expires_at, re.review_decision,
            re.audit_reference,
            et.code AS evidence_type_code,
            vs.code AS source_code,
            o.name AS organization_name,
            u.display_name AS verified_by_name
     FROM resource_evidence re
     JOIN evidence_types et ON et.id = re.evidence_type_id
     JOIN verification_sources vs ON vs.id = re.verification_source_id
     JOIN organizations o ON o.id = re.organization_id
     LEFT JOIN users u ON u.id = re.verified_by_user_id
     WHERE re.tenant_id = $1
     ORDER BY re.created_at DESC
     LIMIT 100`,
    [tenantId]
  );
  return res.rows;
}

export async function searchAuditEvents(
  db: DatabaseClient,
  tenantId: string,
  filters: { entityId?: string; action?: string; limit?: number }
) {
  const limit = Math.min(Math.max(filters.limit ?? 50, 1), 200);
  const params: unknown[] = [tenantId];
  const where: string[] = ['ae.tenant_id = $1'];
  if (filters.entityId) {
    params.push(filters.entityId);
    where.push(`ae.entity_id = $${params.length}`);
  }
  if (filters.action) {
    params.push(`%${filters.action}%`);
    where.push(`ae.action ILIKE $${params.length}`);
  }
  params.push(limit);
  const res = await db.query(
    `SELECT ae.id, ae.action, ae.entity_type, ae.entity_id, ae.actor_role,
            o.name AS organization_name, ae.previous_state_ref, ae.new_state_ref,
            ae.reason, ae.source, ae.event_timestamp, ae.received_at
     FROM audit_events ae
     LEFT JOIN organizations o ON o.id = ae.organization_id
     WHERE ${where.join(' AND ')}
     ORDER BY ae.event_timestamp DESC
     LIMIT $${params.length}`,
    params
  );
  return res.rows;
}

export async function exportRedactedAuditCsv(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  filters: { entityId?: string; action?: string }
): Promise<string> {
  const rows = (await searchAuditEvents(db, principal.tenantId, {
    ...filters,
    limit: 200,
  })) as Array<Record<string, unknown>>;

  // Record who exported and when in append-only audit_events
  await db.query(
    `INSERT INTO audit_events (tenant_id, actor_user_id, actor_role, organization_id, action, entity_type, entity_id, reason, source, event_timestamp)
     VALUES ($1,$2,$3,$4,'AUDIT_CSV_EXPORTED','audit_events','export','Authorized redacted audit CSV export.','ADMIN_GOVERNANCE',CURRENT_TIMESTAMP)`,
    [principal.tenantId, principal.userId, principal.role, principal.organizationId ?? null]
  );

  const escape = (v: unknown) => {
    const s = String(v ?? '').replace(/"/g, '""');
    return `"${s}"`;
  };
  const header = ['id', 'event_timestamp', 'action', 'entity_type', 'entity_id', 'actor_role', 'organization_name', 'source', 'reason'].join(',');
  const lines = rows.map((r) =>
    [r['id'], r['event_timestamp'], r['action'], r['entity_type'], r['entity_id'], r['actor_role'], r['organization_name'], r['source'], r['reason']]
      .map(escape)
      .join(',')
  );
  return [header, ...lines].join('\n');
}

export async function getOperationalAnalytics(db: DatabaseClient, tenantId: string) {
  const [missionStats, referralStats, handoverStats, coverageStats] = await Promise.all([
    db.query<{
      total: string;
      avg_assign_minutes: string | null;
      avg_ack_minutes: string | null;
    }>(
      `SELECT COUNT(*)::text AS total,
              (SELECT ROUND(AVG(EXTRACT(EPOCH FROM (aa.assigned_at - cm2.created_at)) / 60)::numeric, 1)::text
               FROM ambulance_assignments aa
               JOIN care_missions cm2 ON cm2.id = aa.care_mission_id
               WHERE cm2.tenant_id = $1 AND aa.assigned_at >= cm2.created_at) AS avg_assign_minutes,
              (SELECT ROUND(AVG(EXTRACT(EPOCH FROM (aa.acknowledged_at - aa.assigned_at)) / 60)::numeric, 1)::text
               FROM ambulance_assignments aa
               JOIN care_missions cm2 ON cm2.id = aa.care_mission_id
               WHERE cm2.tenant_id = $1 AND aa.acknowledged_at IS NOT NULL AND aa.acknowledged_at >= aa.assigned_at) AS avg_ack_minutes
       FROM care_missions WHERE tenant_id = $1`,
      [tenantId]
    ),
    db.query<{
      total: string;
      accepted: string;
      declined: string;
      expired: string;
      pending: string;
      unconfirmed_capacity: string;
      family_requests: string;
    }>(
      `SELECT COUNT(*)::text AS total,
              COUNT(*) FILTER (WHERE rr.status IN ('ACCEPTED','HANDOVER_ACKNOWLEDGED'))::text AS accepted,
              COUNT(*) FILTER (WHERE rr.status = 'DECLINED')::text AS declined,
              COUNT(*) FILTER (WHERE rr.status = 'EXPIRED')::text AS expired,
              COUNT(*) FILTER (WHERE rr.status IN ('PENDING','NEEDS_CLARIFICATION'))::text AS pending,
              COUNT(*) FILTER (WHERE rr.capacity_confirmation_state = 'UNCONFIRMED')::text AS unconfirmed_capacity,
              (SELECT COUNT(*)::text FROM family_referral_requests fr WHERE fr.tenant_id = $1) AS family_requests
       FROM referral_requests rr
       JOIN care_missions cm ON cm.id = rr.care_mission_id
       WHERE cm.tenant_id = $1`,
      [tenantId]
    ),
    db.query<{
      initiated: string;
      completed: string;
      pending: string;
      avg_duration_minutes: string | null;
    }>(
      `SELECT COUNT(*)::text AS initiated,
              COUNT(*) FILTER (WHERE ho.handover_status IN ('HANDOVER_COMPLETED','ACKNOWLEDGED'))::text AS completed,
              COUNT(*) FILTER (WHERE ho.handover_status = 'HANDOVER_IN_PROGRESS')::text AS pending,
              ROUND(AVG(EXTRACT(EPOCH FROM (ho.completed_at - ho.initiated_at)) / 60)
                FILTER (WHERE ho.completed_at IS NOT NULL AND ho.initiated_at IS NOT NULL)::numeric, 1)::text AS avg_duration_minutes
       FROM referral_handover_records ho
       JOIN care_missions cm ON cm.id = ho.care_mission_id
       WHERE cm.tenant_id = $1`,
      [tenantId]
    ),
    db.query<{ excl_code: string; cnt: string }>(
      `SELECT code AS excl_code, COUNT(*)::text AS cnt
       FROM recommendation_candidates rc
       JOIN ambulance_recommendations ar ON ar.id = rc.recommendation_id
       JOIN care_missions cm ON cm.id = ar.care_mission_id,
       unnest(rc.exclusion_codes) AS code
       WHERE cm.tenant_id = $1
       GROUP BY code
       ORDER BY COUNT(*) DESC
       LIMIT 10`,
      [tenantId]
    ),
  ]);

  const ms = missionStats.rows[0]!;
  const rs = referralStats.rows[0]!;
  const hs = handoverStats.rows[0]!;

  return {
    source: 'DATABASE_PERSISTED_TIMESTAMPS',
    timezone: 'UTC',
    capturedAt: new Date().toISOString(),
    missions: {
      sampleSize: Number(ms.total),
      avgMinutesToAssignment: ms.avg_assign_minutes === null ? 'INSUFFICIENT DATA' : Number(ms.avg_assign_minutes),
      avgMinutesToCrewAck: ms.avg_ack_minutes === null ? 'INSUFFICIENT DATA' : Number(ms.avg_ack_minutes),
    },
    referrals: {
      sampleSize: Number(rs.total),
      accepted: Number(rs.accepted),
      declined: Number(rs.declined),
      expired: Number(rs.expired),
      pending: Number(rs.pending),
      unconfirmedCapacity: Number(rs.unconfirmed_capacity),
      familySecondReferralRequests: Number(rs.family_requests),
    },
    handovers: {
      initiated: Number(hs.initiated),
      completed: Number(hs.completed),
      pending: Number(hs.pending),
      avgDurationMinutes: hs.avg_duration_minutes === null ? 'INSUFFICIENT DATA' : Number(hs.avg_duration_minutes),
    },
    exclusionReasons: coverageStats.rows.map((r) => ({ code: r.excl_code, count: Number(r.cnt) })),
  };
}

export async function getServiceHealthReport(db: DatabaseClient) {
  let dbStatus: 'HEALTHY' | 'UNAVAILABLE' = 'UNAVAILABLE';
  let migrationCount = 0;
  try {
    const migRes = await db.query<{ cnt: string }>(`SELECT COUNT(*)::text AS cnt FROM schema_migrations`);
    migrationCount = Number(migRes.rows[0]?.cnt ?? 0);
    dbStatus = 'HEALTHY';
  } catch {
    dbStatus = 'UNAVAILABLE';
  }

  const notifProvider = getExternalNotificationProvider();
  const routingProvider = getRoutingProvider();
  const eventDist = getEventDistributionHealth();

  return {
    capturedAt: new Date().toISOString(),
    services: [
      { key: 'api', label: 'REST API', status: 'HEALTHY', detail: 'Express API responding.' },
      {
        key: 'database',
        label: 'Database & Migrations',
        status: dbStatus,
        detail: dbStatus === 'HEALTHY' ? `${db.engine} connected · ${migrationCount} migrations applied.` : 'Database unreachable.',
      },
      {
        key: 'notifications_in_app',
        label: 'In-App Notifications',
        status: 'HEALTHY',
        detail: 'Persisted IN_APP channel active.',
      },
      {
        key: 'notifications_external',
        label: 'External SMS/Email/Push',
        status: notifProvider.isConfigured ? 'HEALTHY' : 'NOT_CONFIGURED',
        detail: notifProvider.isConfigured
          ? `Provider: ${notifProvider.name}`
          : 'No approved vendor credentials configured; IN_APP fallback active.',
      },
      {
        key: 'routing_provider',
        label: 'Live Road Routing Provider',
        status: routingProvider.isVerifiedExternal ? 'HEALTHY' : 'NOT_CONFIGURED',
        detail: routingProvider.isVerifiedExternal
          ? `Provider: ${routingProvider.name}`
          : 'SIMULATED_HAVERSINE_FALLBACK active (not verified road routing).',
      },
      {
        key: 'sse_stream',
        label: 'SSE Event Stream',
        status: eventDist.mode === 'degraded' ? 'DEGRADED' : 'HEALTHY',
        detail: eventDist.message,
      },
      {
        key: 'background_sweeps',
        label: 'Scheduled Expiry Sweeps',
        status: 'UNKNOWN',
        detail: 'Triggered on-demand during reads; no standalone cron daemon configured.',
      },
    ],
  };
}

export async function listOperationalIncidents(db: DatabaseClient, tenantId: string) {
  const res = await db.query(
    `SELECT * FROM operational_incidents WHERE tenant_id = $1 ORDER BY created_at DESC LIMIT 50`,
    [tenantId]
  );
  return res.rows;
}

export async function createOperationalIncident(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  input: {
    severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
    sourceComponent: string;
    summary: string;
    relatedEntityType?: string;
    relatedEntityId?: string;
  }
) {
  const ref = `INC-${new Date().getUTCFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const res = await db.query(
    `INSERT INTO operational_incidents (
       tenant_id, incident_reference, severity, source_component, summary,
       related_entity_type, related_entity_id, owner_user_id
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
     RETURNING *`,
    [
      principal.tenantId,
      ref,
      input.severity,
      input.sourceComponent,
      input.summary.trim(),
      input.relatedEntityType ?? null,
      input.relatedEntityId ?? null,
      principal.userId,
    ]
  );
  return res.rows[0];
}

export async function updateOperationalIncident(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  incidentId: string,
  input: { status: 'ACKNOWLEDGED' | 'IN_PROGRESS' | 'RESOLVED'; note?: string }
) {
  const nowIso = new Date().toISOString();
  const upd = await db.query(
    `UPDATE operational_incidents
     SET incident_status = $2,
         owner_user_id = COALESCE(owner_user_id, $3),
         internal_note = CASE WHEN $2 <> 'RESOLVED' THEN COALESCE($4, internal_note) ELSE internal_note END,
         resolution_summary = CASE WHEN $2 = 'RESOLVED' THEN COALESCE($4, resolution_summary) ELSE resolution_summary END,
         resolved_at = CASE WHEN $2 = 'RESOLVED' THEN $5 ELSE resolved_at END,
         updated_at = $5
     WHERE id = $1 AND tenant_id = $6
     RETURNING *`,
    [incidentId, input.status, principal.userId, input.note?.trim() ?? null, nowIso, principal.tenantId]
  );
  if (!upd.rows[0]) {
    throw new AppError({ statusCode: 404, code: 'NOT_FOUND', message: 'Operational incident not found.' });
  }
  return upd.rows[0];
}
