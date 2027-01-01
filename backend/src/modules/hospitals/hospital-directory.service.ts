import { Errors } from '../../common/errors/app-error.js';
import type { DatabaseClient } from '../../config/database.js';
import { isDemoModeEnabled } from '../../config/env.js';

export interface HospitalDirectoryItemDto {
  id: string;
  facilityCode: string;
  name: string;
  facilityType: string;
  organizationId: string;
  orgCode: string;
  addressLine: string;
  jurisdictionCode: string;
  operatingStatus: string;
  affordabilityBand: string | null;
  infoSource: string | null;
  isDemo: boolean;
  lastUpdatedAt: string | null;
  trustnetStatus: string;
  trustnetExpiry: string | null;
  capabilities: Array<{
    code: string;
    name: string;
    verificationState: string;
  }>;
  edCapacity: {
    totalBeds: number | null;
    availableBeds: number | null;
    criticalCareBedsAvailable: number | null;
    capacityStatus: string | null;
    verificationState: string | null;
    observedAt: string | null;
    expiresAt: string | null;
    isStale: boolean;
    ledgerConfigured: boolean;
  };
  referralsSummary: {
    pending: number;
    needsClarification: number;
    accepted: number;
    declined: number;
    handoverAcknowledged: number;
    total: number;
  };
  hasActiveDemoAccount: boolean;
  /** Non-secret @demo.lifeline.test login email exposed strictly outside production. */
  demoEmail: string | null;
  demoCoordinatorName: string | null;
  isAuthorizedForCurrentUser: boolean;
}

const FACILITY_PREFERRED_EMAILS: Readonly<Record<string, string>> = {
  'HOSP-NORTH-02': 'ed.northgate@demo.lifeline.test',
  'HOSP-CITY-01': 'ed.citycentral@demo.lifeline.test',
  'HOSP-RIVER-03': 'ed.riverview@demo.lifeline.test',
  'HOSP-GREEN-05': 'ed.greenfield@demo.lifeline.test',
  'HOSP-EAST-04': 'ed.eastvale@demo.lifeline.test',
  'HOSP-OAK-06': 'ed.oakridge@demo.lifeline.test',
};

const FACILITY_ORDER: Readonly<Record<string, number>> = {
  'HOSP-NORTH-02': 1,
  'HOSP-CITY-01': 2,
  'HOSP-RIVER-03': 3,
  'HOSP-GREEN-05': 4,
  'HOSP-EAST-04': 5,
  'HOSP-OAK-06': 6,
};

/**
 * Dynamic database-backed multi-hospital directory service (mirrors relay-fleet.service.ts).
 * - Exposes only non-PII operational metadata & aggregate referral counts.
 * - Strictly requires authenticated tenant scope when NODE_ENV === 'production'.
 * - Never fabricates capacities or alters facility records.
 */
export async function listHospitalDirectory(
  db: DatabaseClient,
  opts: {
    tenantId: string | null;
    currentOrganizationId: string | null;
    currentRole: string | null;
  }
): Promise<HospitalDirectoryItemDto[]> {
  const demoMode = isDemoModeEnabled();
  if (!demoMode && !opts.tenantId) {
    throw Errors.unauthorized('Authentication is required to view the hospital directory.');
  }

  const params: unknown[] = [];
  let tenantClause = 'h.is_demo = TRUE';
  if (opts.tenantId) {
    params.push(opts.tenantId);
    tenantClause = 'h.tenant_id = $1';
  }

  const [hospRes, capRes, deptCapRes, refRes, staffUserRes, ledgerRes] = await Promise.all([
    db.query<{
      id: string;
      facility_code: string;
      name: string;
      facility_type: string;
      organization_id: string;
      org_code: string;
      address_line: string;
      jurisdiction_code: string;
      operating_status: string;
      affordability_band: string | null;
      info_source: string | null;
      is_demo: boolean;
      last_updated_at: string | Date | null;
      trustnet_status: string | null;
      trustnet_expiry: string | Date | null;
    }>(
      `SELECT h.id, h.facility_code, h.name, h.facility_type, h.organization_id,
              o.org_code, h.address_line, h.jurisdiction_code, h.operating_status,
              h.affordability_band, h.info_source, h.is_demo, h.last_updated_at,
              tp.verification_status AS trustnet_status,
              tp.expiry_timestamp AS trustnet_expiry
         FROM hospitals h
         JOIN organizations o ON o.id = h.organization_id
         LEFT JOIN trustnet_passports tp
           ON tp.tenant_id = h.tenant_id
          AND tp.resource_type = 'HOSPITAL'
          AND tp.resource_id = h.id
        WHERE ${tenantClause}
        ORDER BY h.facility_code ASC`,
      params
    ),
    db.query<{
      hospital_id: string;
      capability_code: string;
      capability_name: string;
      verification_state: string;
    }>(
      `SELECT fc.hospital_id, fc.capability_code, fc.capability_name, fc.verification_state
         FROM facility_capabilities fc
         JOIN hospitals h ON h.id = fc.hospital_id
        WHERE ${tenantClause}
        ORDER BY fc.capability_name ASC`,
      params
    ),
    db.query<{
      hospital_id: string;
      total_beds: number | null;
      available_beds: number | null;
      critical_care_beds_available: number | null;
      capacity_status: string | null;
      verification_state: string | null;
      observed_at: string | Date | null;
      expires_at: string | Date | null;
    }>(
      `SELECT h.id AS hospital_id,
              fcr.total_beds,
              fcr.available_beds,
              fcr.critical_care_beds_available,
              fcr.capacity_status,
              fcr.verification_state,
              fcr.observed_at,
              fcr.expires_at
         FROM hospitals h
         LEFT JOIN hospital_departments d
           ON d.hospital_id = h.id AND d.department_code = 'EMERGENCY_ED'
         LEFT JOIN LATERAL (
           SELECT total_beds, available_beds, critical_care_beds_available,
                  capacity_status, verification_state, observed_at, expires_at
             FROM facility_capacity_records x
            WHERE x.hospital_id = h.id
              AND (d.id IS NULL OR x.department_id = d.id)
            ORDER BY x.observed_at DESC
            LIMIT 1
         ) fcr ON TRUE
        WHERE ${tenantClause}`,
      params
    ),
    db.query<{
      hospital_id: string;
      status: string;
      cnt: string;
    }>(
      `SELECT rrec.hospital_id, rr.status, COUNT(*)::text AS cnt
         FROM referral_recipients rrec
         JOIN referral_requests rr ON rr.id = rrec.referral_request_id
         JOIN hospitals h ON h.id = rrec.hospital_id
        WHERE ${tenantClause}
        GROUP BY rrec.hospital_id, rr.status`,
      params
    ),
    db.query<{
      hospital_id: string;
      email: string;
      display_name: string;
      is_demo: boolean;
    }>(
      `SELECT h.id AS hospital_id, u.email, u.display_name, u.is_demo
         FROM hospitals h
         JOIN organization_memberships m
           ON m.organization_id = h.organization_id AND m.membership_status = 'ACTIVE'
         JOIN users u
           ON u.id = m.user_id AND u.status = 'ACTIVE'
         JOIN user_roles ur
           ON ur.user_id = u.id
         JOIN roles r
           ON r.id = ur.role_id AND r.code = 'HOSPITAL'
        WHERE ${tenantClause}
        ORDER BY u.email ASC`,
      params
    ),
    db.query<{ hospital_id: string; cnt: string }>(
      `SELECT bl.hospital_id, COUNT(*)::text AS cnt
         FROM hospital_bed_ledger bl
         JOIN hospitals h ON h.id = bl.hospital_id
        WHERE ${tenantClause}
        GROUP BY bl.hospital_id`,
      params
    ),
  ]);

  const capsByHosp = new Map<string, HospitalDirectoryItemDto['capabilities']>();
  for (const r of capRes.rows) {
    const list = capsByHosp.get(r.hospital_id) ?? [];
    list.push({
      code: r.capability_code,
      name: r.capability_name,
      verificationState: r.verification_state,
    });
    capsByHosp.set(r.hospital_id, list);
  }

  const edCapByHosp = new Map(deptCapRes.rows.map((r) => [r.hospital_id, r]));
  const ledgerByHosp = new Map(ledgerRes.rows.map((r) => [r.hospital_id, Number(r.cnt)]));

  const refsByHosp = new Map<string, Record<string, number>>();
  for (const r of refRes.rows) {
    const bucket = refsByHosp.get(r.hospital_id) ?? {};
    bucket[r.status] = (bucket[r.status] ?? 0) + Number(r.cnt);
    refsByHosp.set(r.hospital_id, bucket);
  }

  const accountsByHosp = new Map<string, Array<{ email: string; displayName: string; isDemo: boolean }>>();
  for (const r of staffUserRes.rows) {
    const list = accountsByHosp.get(r.hospital_id) ?? [];
    list.push({ email: r.email, displayName: r.display_name, isDemo: r.is_demo });
    accountsByHosp.set(r.hospital_id, list);
  }

  const nowMs = Date.now();
  const items: HospitalDirectoryItemDto[] = hospRes.rows.map((h) => {
    const ed = edCapByHosp.get(h.id);
    const expiresAtIso = ed?.expires_at ? new Date(ed.expires_at).toISOString() : null;
    const isStale = expiresAtIso ? new Date(expiresAtIso).getTime() < nowMs : true;

    const rBucket = refsByHosp.get(h.id) ?? {};
    const pending = (rBucket['PENDING'] ?? 0) + (rBucket['SUBMITTED'] ?? 0);
    const needsClarification = rBucket['NEEDS_CLARIFICATION'] ?? 0;
    const accepted = rBucket['ACCEPTED'] ?? 0;
    const declined = rBucket['DECLINED'] ?? 0;
    const handoverAcknowledged = rBucket['HANDOVER_ACKNOWLEDGED'] ?? 0;
    const total = Object.values(rBucket).reduce((s, n) => s + n, 0);

    const hospAccounts = accountsByHosp.get(h.id) ?? [];
    const preferredEmail = FACILITY_PREFERRED_EMAILS[h.facility_code];
    const primaryAcct =
      hospAccounts.find((a) => a.email.toLowerCase() === preferredEmail) ??
      hospAccounts[0] ??
      null;

    return {
      id: h.id,
      facilityCode: h.facility_code,
      name: h.name,
      facilityType: h.facility_type,
      organizationId: h.organization_id,
      orgCode: h.org_code,
      addressLine: h.address_line,
      jurisdictionCode: h.jurisdiction_code,
      operatingStatus: h.operating_status,
      affordabilityBand: h.affordability_band,
      infoSource: h.info_source,
      isDemo: h.is_demo,
      lastUpdatedAt: h.last_updated_at ? new Date(h.last_updated_at).toISOString() : null,
      trustnetStatus: h.trustnet_status ?? 'UNKNOWN',
      trustnetExpiry: h.trustnet_expiry ? new Date(h.trustnet_expiry).toISOString() : null,
      capabilities: capsByHosp.get(h.id) ?? [],
      edCapacity: {
        totalBeds: ed?.total_beds === null || ed?.total_beds === undefined ? null : Number(ed.total_beds),
        availableBeds:
          ed?.available_beds === null || ed?.available_beds === undefined
            ? null
            : Number(ed.available_beds),
        criticalCareBedsAvailable:
          ed?.critical_care_beds_available === null ||
          ed?.critical_care_beds_available === undefined
            ? null
            : Number(ed.critical_care_beds_available),
        capacityStatus: ed?.capacity_status ?? null,
        verificationState: ed?.verification_state ?? null,
        observedAt: ed?.observed_at ? new Date(ed.observed_at).toISOString() : null,
        expiresAt: expiresAtIso,
        isStale,
        ledgerConfigured: (ledgerByHosp.get(h.id) ?? 0) > 0,
      },
      referralsSummary: {
        pending,
        needsClarification,
        accepted,
        declined,
        handoverAcknowledged,
        total,
      },
      hasActiveDemoAccount: Boolean(primaryAcct && primaryAcct.isDemo),
      demoEmail: demoMode && primaryAcct?.isDemo ? primaryAcct.email : null,
      demoCoordinatorName: demoMode && primaryAcct?.isDemo ? primaryAcct.displayName : null,
      isAuthorizedForCurrentUser:
        opts.currentRole === 'HOSPITAL' && opts.currentOrganizationId === h.organization_id,
    };
  });

  items.sort((a, b) => {
    const ao = FACILITY_ORDER[a.facilityCode] ?? 99;
    const bo = FACILITY_ORDER[b.facilityCode] ?? 99;
    return ao - bo || a.facilityCode.localeCompare(b.facilityCode);
  });

  return items;
}

export async function getHospitalDirectoryByFacilityCode(
  db: DatabaseClient,
  facilityCodeOrId: string,
  opts: {
    tenantId: string | null;
    currentOrganizationId: string | null;
    currentRole: string | null;
  }
): Promise<HospitalDirectoryItemDto> {
  const key = facilityCodeOrId.trim();
  const list = await listHospitalDirectory(db, opts);
  const found = list.find(
    (h) => h.facilityCode.toUpperCase() === key.toUpperCase() || h.id.toLowerCase() === key.toLowerCase()
  );
  if (!found) {
    throw Errors.notFound(`Hospital facility "${key}" was not found.`);
  }
  return found;
}
