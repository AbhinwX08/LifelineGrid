import type { DatabaseClient } from '../../../config/database.js';
import type { AuthenticatedPrincipal } from '../../../common/types/roles.js';
import type { AssistantId } from '../identities/identity.types.js';

export interface LiveDataSnapshot {
  sourceLabel: string;
  capturedAt: string;
  summaryText: string;
  facts: Record<string, string | number | boolean | null>;
  isSyntheticEnv: true;
}

const LIVE_QUERY_PATTERNS = [
  /\b(?:my\s+(?:current|latest|active|assigned)\s+(?:care\s+)?(?:mission|assignment|ambulance|unit)|status\s+of\s+my\s+(?:mission|request|assignment))\b/i,
  /\b(?:how\s+many|current\s+(?:count|number|total)|right\s+now|currently|live\s+(?:count|status|snapshot|db|database))\b.{0,40}\b(?:missions?|ambulances?|hospitals?|organizations?|orgs?|referrals?|beds?|users?|migrations?|verified|tables?|active|dlq|dead[\s-]letter|outbox)\b/i,
  /\b(?:what\s+is\s+(?:my|our)\s+(?:current|active)\s+(?:shift|unit|referral|bed|capacity|mission|assignment))\b/i,
  /\b(?:our\s+incoming\s+referrals?|how\s+many\s+pending\s+referrals?)\b/i,
  /\b(?:current\s+database\s+status|database\s+snapshot|system\s+snapshot|live\s+counts?|outbox\s+health)\b/i,
];

export function isLiveDataQuery(message: string): boolean {
  return LIVE_QUERY_PATTERNS.some((re) => re.test(message.trim()));
}

/**
 * Strictly read-only, role-scoped, tenant-isolated live database grounding helper.
 * - Never writes to any table.
 * - Never returns other patients' records, raw PII, credentials, or secrets.
 * - Returns honest synthetic-environment provenance & capture timestamp.
 */
export async function fetchAuthorizedLiveSnapshot(
  db: DatabaseClient | null,
  principal: AuthenticatedPrincipal,
  assistantId: AssistantId
): Promise<LiveDataSnapshot | null> {
  if (!db) {
    return null;
  }

  const capturedAt = new Date().toISOString();

  try {
    if (assistantId === 'AST_PATIENT') {
      const res = await db.query<{
        mission_code: string;
        current_state: string;
        canonical_stage: string | null;
        is_terminal: boolean | null;
        updated_at: Date | string;
      }>(
        `SELECT cm.mission_code,
                cm.current_state,
                vc.canonical_stage,
                vc.is_terminal,
                cm.updated_at
           FROM care_missions cm
      LEFT JOIN v_care_missions_canonical vc ON vc.id = cm.id
          WHERE cm.tenant_id = $1
            AND cm.created_by_user_id = $2
          ORDER BY cm.updated_at DESC
          LIMIT 1`,
        [principal.tenantId, principal.userId]
      );
      const row = res.rows[0];
      if (!row) {
        return {
          sourceLabel: 'care_missions (caller-scoped, synthetic DB)',
          capturedAt,
          isSyntheticEnv: true,
          facts: { hasMission: false },
          summaryText:
            'No Care Mission created by your signed-in account was found in the current database. (Synthetic demo environment — call 112 or 108 for real emergencies.)',
        };
      }
      return {
        sourceLabel: 'care_missions + v_care_missions_canonical (synthetic DB)',
        capturedAt,
        isSyntheticEnv: true,
        facts: {
          missionCode: row.mission_code,
          canonicalStage: row.canonical_stage ?? row.current_state,
          rawState: row.current_state,
          isTerminal: Boolean(row.is_terminal),
        },
        summaryText: `Your latest recorded Care Mission is **${row.mission_code}** — stage \`${row.canonical_stage ?? row.current_state}\` (raw state \`${row.current_state}\`, last updated ${new Date(row.updated_at).toISOString().slice(0, 16).replace('T', ' ')} UTC). *Source: live synthetic database.*`,
      };
    }

    if (assistantId === 'AST_DISPATCHER') {
      const res = await db.query<{
        total_missions: number;
        active_missions: number;
        total_ambulances: number;
        total_hospitals: number;
        verified_hospitals: number;
        pending_referrals: number;
      }>(
        `SELECT
           (SELECT COUNT(*)::int FROM care_missions WHERE tenant_id = $1) AS total_missions,
           (SELECT COUNT(*)::int FROM v_care_missions_canonical WHERE tenant_id = $1 AND is_terminal = FALSE) AS active_missions,
           (SELECT COUNT(*)::int FROM ambulances WHERE tenant_id = $1) AS total_ambulances,
           (SELECT COUNT(*)::int FROM hospitals WHERE tenant_id = $1) AS total_hospitals,
           (SELECT COUNT(*)::int FROM trustnet_passports WHERE tenant_id = $1 AND resource_type = 'HOSPITAL' AND verification_status = 'VERIFIED_CURRENT') AS verified_hospitals,
           (SELECT COUNT(*)::int FROM referral_requests rr JOIN care_missions cm ON cm.id = rr.care_mission_id WHERE cm.tenant_id = $1 AND rr.status IN ('PENDING', 'REQUESTED', 'SENT', 'AWAITING_RESPONSE')) AS pending_referrals`,
        [principal.tenantId]
      );
      const r = res.rows[0]!;
      return {
        sourceLabel: 'care_missions / v_care_missions_canonical / trustnet_passports / referral_requests',
        capturedAt,
        isSyntheticEnv: true,
        facts: { ...r },
        summaryText: `**Current tenant snapshot (synthetic DB):** ${r.active_missions} active Care Missions (${r.total_missions} total), ${r.total_ambulances} registered ambulances, ${r.verified_hospitals}/${r.total_hospitals} hospitals with \`VERIFIED_CURRENT\` TRUSTNET passport, and ${r.pending_referrals} pending referrals. *No patient PII included; live dispatch not active.*`,
      };
    }

    if (assistantId === 'AST_AMBULANCE') {
      const res = await db.query<{
        total_units: number;
        available_units: number;
      }>(
        `SELECT COUNT(*)::int AS total_units,
                COUNT(*) FILTER (WHERE operational_status IN ('AVAILABLE', 'READY', 'STANDBY'))::int AS available_units
           FROM ambulances
          WHERE tenant_id = $1`,
        [principal.tenantId]
      );
      const r = res.rows[0]!;
      return {
        sourceLabel: 'ambulances (aggregate tenant scope, synthetic DB)',
        capturedAt,
        isSyntheticEnv: true,
        facts: { ...r },
        summaryText: `**Current fleet snapshot (synthetic DB):** ${r.available_units} of ${r.total_units} tenant ambulances show \`AVAILABLE/READY/STANDBY\` status. Check your own Shift Check-In panel to confirm active unit assignment and +2h readiness validity.`,
      };
    }

    if (assistantId === 'AST_HOSPITAL') {
      if (!principal.organizationId) {
        return {
          sourceLabel: 'referral_requests (org-scoped)',
          capturedAt,
          isSyntheticEnv: true,
          facts: { organizationLinked: false },
          summaryText:
            'Your account is not linked to a specific hospital organization ID, so I cannot read facility-specific referral counts. Ask an administrator to verify your organization membership.',
        };
      }
      const hospRes = await db.query<{ id: string; facility_code: string; name: string }>(
        `SELECT id, facility_code, name
           FROM hospitals
          WHERE tenant_id = $1 AND organization_id = $2
          LIMIT 1`,
        [principal.tenantId, principal.organizationId]
      );
      const hosp = hospRes.rows[0];
      if (!hosp) {
        return {
          sourceLabel: 'hospitals (org-scoped, synthetic DB)',
          capturedAt,
          isSyntheticEnv: true,
          facts: { hospitalLinked: false },
          summaryText:
            'No hospital facility record is linked to your organization yet, so referral and bed-ledger counts remain unconfirmed.',
        };
      }

      const stats = await db.query<{
        pending_refs: number;
        accepted_refs: number;
        declined_refs: number;
        bed_rows: number;
      }>(
        `SELECT
           (SELECT COUNT(*)::int FROM referral_requests WHERE receiving_hospital_id = $1 AND status IN ('PENDING','REQUESTED','SENT','AWAITING_RESPONSE')) AS pending_refs,
           (SELECT COUNT(*)::int FROM referral_requests WHERE receiving_hospital_id = $1 AND status IN ('ACCEPTED','FACILITY_ACCEPTED')) AS accepted_refs,
           (SELECT COUNT(*)::int FROM referral_requests WHERE receiving_hospital_id = $1 AND status IN ('DECLINED','REJECTED','FACILITY_DECLINED')) AS declined_refs,
           (SELECT COUNT(*)::int FROM hospital_bed_ledger WHERE hospital_id = $1) AS bed_rows`,
        [hosp.id]
      );
      const s = stats.rows[0]!;
      const bedNote =
        s.bed_rows === 0
          ? 'Bed ledger has `0` rows — capacity must be treated as **UNCONFIRMED**.'
          : `Bed ledger contains ${s.bed_rows} row(s) — verify timestamp freshness before confirming availability.`;
      return {
        sourceLabel: 'hospitals / referral_requests / hospital_bed_ledger (org-scoped, synthetic DB)',
        capturedAt,
        isSyntheticEnv: true,
        facts: { facilityCode: hosp.facility_code, ...s },
        summaryText: `**${hosp.name} (\`${hosp.facility_code}\`, synthetic DB):** ${s.pending_refs} pending, ${s.accepted_refs} accepted, and ${s.declined_refs} declined referrals. ${bedNote}`,
      };
    }

    if (assistantId === 'AST_CLINICIAN') {
      const res = await db.query<{
        total_missions: number;
        legacy_missions: number;
        total_referrals: number;
      }>(
        `SELECT
           (SELECT COUNT(*)::int FROM care_missions WHERE tenant_id = $1) AS total_missions,
           (SELECT COUNT(*)::int FROM v_care_missions_canonical WHERE tenant_id = $1 AND is_legacy_state = TRUE) AS legacy_missions,
           (SELECT COUNT(*)::int FROM referral_requests rr JOIN care_missions cm ON cm.id = rr.care_mission_id WHERE cm.tenant_id = $1) AS total_referrals`,
        [principal.tenantId]
      );
      const r = res.rows[0]!;
      return {
        sourceLabel: 'v_care_missions_canonical / referral_requests (aggregate, synthetic DB)',
        capturedAt,
        isSyntheticEnv: true,
        facts: { ...r },
        summaryText: `**Tenant record provenance snapshot (synthetic DB):** ${r.total_missions} Care Missions (${r.legacy_missions} legacy-state rows mapped via \`v_care_missions_canonical\`) and ${r.total_referrals} referral records. All demo vitals remain labeled \`DEMO DATA\` / \`Outdated\` and are not clinical advice.`,
      };
    }

    if (assistantId === 'AST_ADMIN') {
      const res = await db.query<{
        migrations: number;
        total_missions: number;
        active_missions: number;
        total_orgs: number;
        total_hospitals: number;
        total_ambulances: number;
        total_referrals: number;
        total_conversations: number;
        dlq_events: number;
        pending_outbox: number;
      }>(
        `SELECT
           (SELECT COUNT(*)::int FROM schema_migrations) AS migrations,
           (SELECT COUNT(*)::int FROM care_missions WHERE tenant_id = $1) AS total_missions,
           (SELECT COUNT(*)::int FROM v_care_missions_canonical WHERE tenant_id = $1 AND is_terminal = FALSE) AS active_missions,
           (SELECT COUNT(*)::int FROM organizations WHERE tenant_id = $1) AS total_orgs,
           (SELECT COUNT(*)::int FROM hospitals WHERE tenant_id = $1) AS total_hospitals,
           (SELECT COUNT(*)::int FROM ambulances WHERE tenant_id = $1) AS total_ambulances,
           (SELECT COUNT(*)::int FROM referral_requests rr JOIN care_missions cm ON cm.id = rr.care_mission_id WHERE cm.tenant_id = $1) AS total_referrals,
           (SELECT COUNT(*)::int FROM chatbot_conversations WHERE tenant_id = $1) AS total_conversations,
           (SELECT COUNT(*)::int FROM domain_outbox_events WHERE tenant_id = $1 AND published_at IS NULL AND attempts >= 5) AS dlq_events,
           (SELECT COUNT(*)::int FROM domain_outbox_events WHERE tenant_id = $1 AND published_at IS NULL AND attempts < 5) AS pending_outbox`,
        [principal.tenantId]
      );
      const r = res.rows[0]!;
      return {
        sourceLabel: 'schema_migrations / core ecosystem aggregates / domain_outbox_events (synthetic DB)',
        capturedAt,
        isSyntheticEnv: true,
        facts: { ...r },
        summaryText: `**Live ecosystem snapshot (synthetic DB):** ${r.migrations} schema migrations applied, ${r.active_missions} active Care Missions (${r.total_missions} total), ${r.total_orgs} organizations (${r.total_hospitals} hospitals), ${r.total_ambulances} ambulances, ${r.total_referrals} referrals, ${r.pending_outbox} pending outbox events (${r.dlq_events} dead-letter), and ${r.total_conversations} persisted chatbot threads.`,
      };
    }

    return null;
  } catch {
    // Never invent numbers if live DB query fails
    return null;
  }
}
