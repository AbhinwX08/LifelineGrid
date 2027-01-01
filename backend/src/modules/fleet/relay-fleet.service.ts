import { AppError, Errors } from '../../common/errors/app-error.js';
import type { DatabaseClient } from '../../config/database.js';
import { env } from '../../config/env.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface RelayCrewOptionDto {
  crewMemberId: string;
  userId: string;
  crewId: string;
  crewCode: string | null;
  displayName: string;
  certificationRole: string;
  memberStatus: string;
  accountStatus: string;
  /** Strictly non-secret synthetic @demo.lifeline.test email when NODE_ENV !== 'production'. */
  email: string | null;
  demoEligible: boolean;
  blockedReason: string | null;
  isAuthorizedForCurrentUser: boolean;
}

export interface RelayFleetVehicleDto {
  ambulanceId: string;
  vehicleCode: string;
  registrationReference: string | null;
  category: string;
  categoryDisplayName: string;
  operatorName: string;
  organizationId: string;
  organizationName: string;
  zoneName: string | null;
  operationalStatus: string;
  readinessState: string | null;
  trustnetStatus: string;
  passportExpiry: string | null;
  checkinStatus: string;
  nextCheckinDue: string | null;
  isCheckinExpired: boolean;
  hasBlockingMaintenance: boolean;
  hasActiveAssignment: boolean;
  activeAssignmentStatus: string | null;
  activeMissionCode: string | null;
  activeMissionState: string | null;
  isDemo: boolean;
  crewCount: number;
  crewOptions: RelayCrewOptionDto[];
  crewConfigured: boolean;
  crewCode: string | null;
  crewMemberName: string | null;
  crewRole: string | null;
  crewAccountStatus: string | null;
  crewDisplayEmail: string | null;
  crewMappingIssue: string | null;
  isAuthorizedForCurrentUser: boolean;
  eligibilitySummary:
    | 'READY_AVAILABLE'
    | 'ASSIGNED_ACTIVE'
    | 'SUSPENDED_OR_OOS'
    | 'READINESS_BLOCKED'
    | 'MAINTENANCE_BLOCKED'
    | 'CREW_UNCONFIGURED';
  updatedAt: string;
}

export interface RelayVehicleCrewIdentityDto {
  ambulanceId: string;
  vehicleCode: string;
  category: string;
  categoryDisplayName: string;
  operatorName: string;
  organizationId: string;
  organizationName: string;
  zoneName: string | null;
  operationalStatus: string;
  trustnetStatus: string;
  isDemo: boolean;
  crewCount: number;
  crewOptions: RelayCrewOptionDto[];
  selectedCrewMemberId: string | null;
  crewConfigured: boolean;
  crewCode: string | null;
  crewMemberName: string | null;
  crewRole: string | null;
  crewAccountStatus: string | null;
  crewDisplayEmail: string | null;
  blockedReason: string | null;
  demoModeEnabled: boolean;
  isAuthorizedForCurrentUser: boolean;
}

interface RawFleetRow {
  ambulance_id: string;
  vehicle_code: string;
  registration_reference: string | null;
  category: string | null;
  category_display_name: string | null;
  operational_status: string;
  readiness_state: string | null;
  is_demo: boolean;
  updated_at: string | Date;
  operator_name: string;
  organization_id: string;
  organization_name: string;
  zone_name: string | null;
  trustnet_status: string | null;
  passport_expiry: string | Date | null;
  checkin_status: string | null;
  next_checkin_due: string | Date | null;
  blocking_maint_count: string;
  active_assignment_status: string | null;
  active_mission_code: string | null;
  active_mission_state: string | null;
}

interface RawCrewOptionRow {
  ambulance_id: string;
  crew_id: string;
  crew_code: string | null;
  crew_member_id: string;
  user_id: string;
  display_name: string;
  certification_role: string;
  member_status: string;
  account_status: string;
  email: string;
}

function toIsoOrNull(v: string | Date | null | undefined): string | null {
  if (!v) return null;
  return v instanceof Date ? v.toISOString() : String(v);
}

function mapCrewOption(
  row: RawCrewOptionRow,
  currentUserId?: string | null
): RelayCrewOptionDto {
  const demoModeEnabled = env.NODE_ENV !== 'production';
  const isDemoEmail = row.email.toLowerCase().endsWith('@demo.lifeline.test');
  let blockedReason: string | null = null;
  if (row.member_status !== 'ACTIVE') {
    blockedReason = `Crew member status is ${row.member_status}.`;
  } else if (row.account_status !== 'ACTIVE') {
    blockedReason = `Crew account status is ${row.account_status}.`;
  } else if (!demoModeEnabled && isDemoEmail) {
    blockedReason = 'Demo crew accounts are disabled in production mode.';
  } else if (demoModeEnabled && !isDemoEmail) {
    blockedReason = 'Crew account is not a synthetic demo account.';
  }

  return {
    crewMemberId: row.crew_member_id,
    userId: row.user_id,
    crewId: row.crew_id,
    crewCode: row.crew_code,
    displayName: row.display_name,
    certificationRole: row.certification_role,
    memberStatus: row.member_status,
    accountStatus: row.account_status,
    email: demoModeEnabled && isDemoEmail ? row.email : null,
    demoEligible: !blockedReason,
    blockedReason,
    isAuthorizedForCurrentUser: Boolean(currentUserId && row.user_id === currentUserId),
  };
}

function mapRawRowToVehicle(
  row: RawFleetRow,
  crewRows: RawCrewOptionRow[],
  currentUserId?: string | null
): RelayFleetVehicleDto {
  const crewOptions = crewRows.map((c) => mapCrewOption(c, currentUserId));
  const eligibleCrew = crewOptions.find((c) => c.demoEligible) ?? crewOptions[0] ?? null;

  const blockingMaint = Number(row.blocking_maint_count ?? 0) > 0;
  const activeAssignmentStatus = row.active_assignment_status ?? null;
  const hasActiveAssignment = Boolean(activeAssignmentStatus);
  const trustnetStatus = row.trustnet_status ?? 'UNKNOWN';
  const checkinStatus = row.checkin_status ?? 'UNCONFIRMED';
  const nextCheckinDue = toIsoOrNull(row.next_checkin_due);
  const isCheckinExpired =
    checkinStatus === 'EXPIRED' ||
    (nextCheckinDue ? new Date(nextCheckinDue).getTime() <= Date.now() : false);

  let crewMappingIssue: string | null = null;
  if (crewOptions.length === 0) {
    crewMappingIssue = `No active crew account is mapped to ${row.vehicle_code}. Contact an administrator to assign a crew.`;
  } else if (!crewOptions.some((c) => c.demoEligible)) {
    crewMappingIssue =
      crewOptions[0]?.blockedReason ??
      `No eligible synthetic demo crew is configured for ${row.vehicle_code}.`;
  }

  const crewConfigured = crewOptions.some((c) => c.demoEligible);

  let eligibilitySummary: RelayFleetVehicleDto['eligibilitySummary'] = 'READY_AVAILABLE';
  if (!crewConfigured) {
    eligibilitySummary = 'CREW_UNCONFIGURED';
  } else if (blockingMaint) {
    eligibilitySummary = 'MAINTENANCE_BLOCKED';
  } else if (
    row.operational_status === 'SUSPENDED' ||
    row.operational_status === 'OUT_OF_SERVICE' ||
    trustnetStatus === 'SUSPENDED'
  ) {
    eligibilitySummary = 'SUSPENDED_OR_OOS';
  } else if (
    hasActiveAssignment ||
    ['ASSIGNED', 'EN_ROUTE', 'TRANSPORTING', 'AT_RECEIVING_FACILITY'].includes(
      row.operational_status
    )
  ) {
    eligibilitySummary = 'ASSIGNED_ACTIVE';
  } else if (trustnetStatus !== 'VERIFIED_CURRENT' || isCheckinExpired) {
    eligibilitySummary = 'READINESS_BLOCKED';
  }

  return {
    ambulanceId: row.ambulance_id,
    vehicleCode: row.vehicle_code,
    registrationReference: row.registration_reference,
    category: row.category ?? 'UNKNOWN',
    categoryDisplayName: row.category_display_name ?? row.category ?? 'Ambulance',
    operatorName: row.operator_name,
    organizationId: row.organization_id,
    organizationName: row.organization_name,
    zoneName: row.zone_name,
    operationalStatus: row.operational_status,
    readinessState: row.readiness_state,
    trustnetStatus,
    passportExpiry: toIsoOrNull(row.passport_expiry),
    checkinStatus,
    nextCheckinDue,
    isCheckinExpired,
    hasBlockingMaintenance: blockingMaint,
    hasActiveAssignment,
    activeAssignmentStatus,
    activeMissionCode: row.active_mission_code ?? null,
    activeMissionState: row.active_mission_state ?? null,
    isDemo: Boolean(row.is_demo),
    crewCount: crewOptions.length,
    crewOptions,
    crewConfigured,
    crewCode: eligibleCrew?.crewCode ?? null,
    crewMemberName: eligibleCrew?.displayName ?? null,
    crewRole: eligibleCrew?.certificationRole ?? null,
    crewAccountStatus: eligibleCrew?.accountStatus ?? null,
    crewDisplayEmail: eligibleCrew?.email ?? null,
    crewMappingIssue,
    isAuthorizedForCurrentUser: crewOptions.some((c) => c.isAuthorizedForCurrentUser),
    eligibilitySummary,
    updatedAt: toIsoOrNull(row.updated_at) ?? new Date().toISOString(),
  };
}

const BASE_FLEET_SELECT = `
  SELECT
    a.id AS ambulance_id,
    a.vehicle_code,
    a.registration_reference,
    at.code AS category,
    at.display_name AS category_display_name,
    a.operational_status,
    a.readiness_state,
    a.is_demo,
    a.updated_at,
    ao.operator_name,
    o.id AS organization_id,
    o.name AS organization_name,
    az.name AS zone_name,
    tp.verification_status AS trustnet_status,
    tp.expiry_timestamp AS passport_expiry,
    csr.checkin_status,
    csr.next_checkin_due,
    (
      SELECT count(*)::text
      FROM ambulance_maintenance_records amr
      WHERE amr.ambulance_id = a.id
        AND amr.maintenance_status = 'IN_PROGRESS'
        AND amr.is_demo = FALSE
    ) AS blocking_maint_count,
    (
      SELECT aa.assignment_status
      FROM ambulance_assignments aa
      WHERE aa.ambulance_id = a.id
        AND aa.assignment_status IN ('OFFERED','ACCEPTED','EN_ROUTE_TO_PICKUP','AT_PICKUP','TRANSPORTING','AT_HOSPITAL')
      ORDER BY aa.assigned_at DESC
      LIMIT 1
    ) AS active_assignment_status,
    (
      SELECT cm.mission_code
      FROM ambulance_assignments aa
      JOIN care_missions cm ON cm.id = aa.care_mission_id
      WHERE aa.ambulance_id = a.id
        AND aa.assignment_status IN ('OFFERED','ACCEPTED','EN_ROUTE_TO_PICKUP','AT_PICKUP','TRANSPORTING','AT_HOSPITAL')
      ORDER BY aa.assigned_at DESC
      LIMIT 1
    ) AS active_mission_code,
    (
      SELECT cm.current_state
      FROM ambulance_assignments aa
      JOIN care_missions cm ON cm.id = aa.care_mission_id
      WHERE aa.ambulance_id = a.id
        AND aa.assignment_status IN ('OFFERED','ACCEPTED','EN_ROUTE_TO_PICKUP','AT_PICKUP','TRANSPORTING','AT_HOSPITAL')
      ORDER BY aa.assigned_at DESC
      LIMIT 1
    ) AS active_mission_state
  FROM ambulances a
  JOIN tenants t ON t.id = a.tenant_id
  LEFT JOIN ambulance_types at ON at.id = a.ambulance_type_id
  JOIN ambulance_operators ao ON ao.id = a.operator_id
  JOIN organizations o ON o.id = ao.organization_id
  LEFT JOIN ambulance_service_zones az ON az.id = a.service_zone_id
  LEFT JOIN trustnet_passports tp
    ON tp.tenant_id = a.tenant_id
   AND tp.resource_type = 'AMBULANCE'
   AND tp.resource_id = a.id
  LEFT JOIN LATERAL (
    SELECT checkin_status, next_checkin_due
    FROM crew_shift_records
    WHERE ambulance_id = a.id AND shift_status = 'ACTIVE'
    ORDER BY shift_start DESC
    LIMIT 1
  ) csr ON TRUE
`;

async function loadCrewOptionsByAmbulanceIds(
  db: DatabaseClient,
  ambulanceIds: string[]
): Promise<Map<string, RawCrewOptionRow[]>> {
  const byAmb = new Map<string, RawCrewOptionRow[]>();
  if (ambulanceIds.length === 0) return byAmb;

  // Query ALL crew members associated with active ambulance_crews (never LIMIT 1!).
  const res = await db.query<RawCrewOptionRow>(
    `SELECT
       ac.ambulance_id,
       ac.id AS crew_id,
       ac.crew_code,
       cm.id AS crew_member_id,
       cm.user_id,
       cm.display_name,
       cm.certification_role,
       cm.status AS member_status,
       u.status AS account_status,
       u.email
     FROM ambulance_crews ac
     JOIN crew_members cm ON cm.crew_id = ac.id
     JOIN users u ON u.id = cm.user_id
     WHERE ac.is_active = TRUE
       AND ac.ambulance_id = ANY($1::uuid[])
     ORDER BY
       ac.ambulance_id ASC,
       CASE WHEN cm.status = 'ACTIVE' AND u.status = 'ACTIVE' THEN 0 ELSE 1 END,
       CASE cm.certification_role
         WHEN 'CREW_LEAD' THEN 0
         WHEN 'CRITICAL_CARE_NURSE' THEN 1
         WHEN 'PARAMEDIC' THEN 2
         WHEN 'EMT_BASIC' THEN 3
         ELSE 4
       END,
       cm.display_name ASC`,
    [ambulanceIds]
  );

  for (const row of res.rows) {
    const existing = byAmb.get(row.ambulance_id) ?? [];
    existing.push(row);
    byAmb.set(row.ambulance_id, existing);
  }
  return byAmb;
}

/**
 * Dynamically lists all configured synthetic demo ambulances and ALL associated crew options
 * from the shared database. Zero hardcoded fleet lists, zero fabricated crews, zero PII.
 */
export async function listRelayFleetVehicles(
  db: DatabaseClient,
  options: { tenantId?: string | null; currentUserId?: string | null } = {}
): Promise<RelayFleetVehicleDto[]> {
  if (env.NODE_ENV === 'production' && !options.tenantId) {
    throw Errors.unauthorized('Authentication is required to list fleet vehicles.');
  }

  const params: unknown[] = [];
  const clauses: string[] = [];

  if (options.tenantId) {
    params.push(options.tenantId);
    clauses.push(`a.tenant_id = $${params.length}`);
  } else {
    clauses.push(`t.is_demo = TRUE AND a.is_demo = TRUE`);
  }

  const res = await db.query<RawFleetRow>(
    `${BASE_FLEET_SELECT}
     WHERE ${clauses.join(' AND ')}
     ORDER BY a.vehicle_code ASC`,
    params
  );

  const crewMap = await loadCrewOptionsByAmbulanceIds(
    db,
    res.rows.map((r) => r.ambulance_id)
  );

  return res.rows.map((r) =>
    mapRawRowToVehicle(r, crewMap.get(r.ambulance_id) ?? [], options.currentUserId)
  );
}

export async function getRelayVehicleCrewIdentity(
  db: DatabaseClient,
  idOrCode: string,
  options: {
    tenantId?: string | null;
    currentUserId?: string | null;
    crewMemberId?: string | null;
    crewEmail?: string | null;
  } = {}
): Promise<RelayVehicleCrewIdentityDto> {
  const normalized = idOrCode.trim();
  if (!normalized || normalized.length > 64) {
    throw new AppError({
      statusCode: 400,
      code: 'INVALID_AMBULANCE_IDENTIFIER',
      message: 'Provide a valid ambulance ID or vehicle code.',
    });
  }

  const isUuid = UUID_REGEX.test(normalized);
  const params: unknown[] = [isUuid ? normalized : normalized.toUpperCase()];
  const matchClause = isUuid ? `a.id = $1::uuid` : `UPPER(a.vehicle_code) = $1`;

  let scopeClause = `t.is_demo = TRUE AND a.is_demo = TRUE`;
  if (options.tenantId) {
    params.push(options.tenantId);
    scopeClause = `a.tenant_id = $2`;
  } else if (env.NODE_ENV === 'production') {
    throw Errors.unauthorized('Authentication is required to inspect vehicle crew identity.');
  }

  const res = await db.query<RawFleetRow>(
    `${BASE_FLEET_SELECT}
     WHERE ${matchClause} AND ${scopeClause}
     LIMIT 1`,
    params
  );

  const row = res.rows[0];
  if (!row) {
    throw new AppError({
      statusCode: 404,
      code: 'AMBULANCE_NOT_FOUND',
      message: `Ambulance "${normalized}" was not found in the configured fleet.`,
    });
  }

  const crewMap = await loadCrewOptionsByAmbulanceIds(db, [row.ambulance_id]);
  const mapped = mapRawRowToVehicle(
    row,
    crewMap.get(row.ambulance_id) ?? [],
    options.currentUserId
  );

  let selectedCrew = mapped.crewOptions.find((c) => c.demoEligible) ?? mapped.crewOptions[0] ?? null;

  if (options.crewMemberId) {
    const found = mapped.crewOptions.find((c) => c.crewMemberId === options.crewMemberId);
    if (!found) {
      throw new AppError({
        statusCode: 403,
        code: 'CREW_AMBULANCE_MISMATCH',
        message: `Selected crew member is not associated with ambulance ${mapped.vehicleCode}.`,
      });
    }
    selectedCrew = found;
  } else if (options.crewEmail) {
    const targetEmail = options.crewEmail.trim().toLowerCase();
    const found = mapped.crewOptions.find(
      (c) => (c.email ?? '').toLowerCase() === targetEmail
    );
    if (!found) {
      throw new AppError({
        statusCode: 403,
        code: 'CREW_AMBULANCE_MISMATCH',
        message: `Crew email "${options.crewEmail}" is not associated with ambulance ${mapped.vehicleCode}.`,
      });
    }
    selectedCrew = found;
  }

  const crewConfigured = Boolean(selectedCrew && selectedCrew.demoEligible);
  const blockedReason = !selectedCrew
    ? mapped.crewMappingIssue
    : selectedCrew.blockedReason;

  return {
    ambulanceId: mapped.ambulanceId,
    vehicleCode: mapped.vehicleCode,
    category: mapped.category,
    categoryDisplayName: mapped.categoryDisplayName,
    operatorName: mapped.operatorName,
    organizationId: mapped.organizationId,
    organizationName: mapped.organizationName,
    zoneName: mapped.zoneName,
    operationalStatus: mapped.operationalStatus,
    trustnetStatus: mapped.trustnetStatus,
    isDemo: mapped.isDemo,
    crewCount: mapped.crewCount,
    crewOptions: mapped.crewOptions,
    selectedCrewMemberId: selectedCrew?.crewMemberId ?? null,
    crewConfigured,
    crewCode: selectedCrew?.crewCode ?? null,
    crewMemberName: selectedCrew?.displayName ?? null,
    crewRole: selectedCrew?.certificationRole ?? null,
    crewAccountStatus: selectedCrew?.accountStatus ?? null,
    crewDisplayEmail: selectedCrew?.email ?? null,
    blockedReason,
    demoModeEnabled: env.NODE_ENV !== 'production',
    isAuthorizedForCurrentUser: Boolean(selectedCrew?.isAuthorizedForCurrentUser),
  };
}

/**
 * Authoritative vehicle-level authorization check:
 * verifies authenticated_user -> ACTIVE crew_member -> active ambulance_crew -> exact target ambulance.
 * Optionally enforces exact expectedCrewMemberId when supplied during login.
 * Throws 404 if vehicle does not exist in tenant; 403 VEHICLE_ACCESS_DENIED on mismatch.
 */
export async function assertCrewAuthorizedForAmbulance(
  db: DatabaseClient,
  tenantId: string,
  userId: string,
  idOrCode: string,
  expectedCrewMemberId?: string
): Promise<{ ambulanceId: string; vehicleCode: string; crewMemberId: string }> {
  const normalized = idOrCode.trim();
  if (!normalized || normalized.length > 64) {
    throw new AppError({
      statusCode: 400,
      code: 'INVALID_AMBULANCE_IDENTIFIER',
      message: 'Provide a valid ambulance ID or vehicle code.',
    });
  }

  const isUuid = UUID_REGEX.test(normalized);
  const ambRes = await db.query<{ id: string; vehicle_code: string }>(
    `SELECT id, vehicle_code
     FROM ambulances
     WHERE tenant_id = $1
       AND ${isUuid ? 'id = $2::uuid' : 'UPPER(vehicle_code) = $2'}
     LIMIT 1`,
    [tenantId, isUuid ? normalized : normalized.toUpperCase()]
  );

  const ambulance = ambRes.rows[0];
  if (!ambulance) {
    throw new AppError({
      statusCode: 404,
      code: 'AMBULANCE_NOT_FOUND',
      message: `Ambulance "${normalized}" does not exist in your tenant.`,
    });
  }

  const params: unknown[] = [userId, tenantId, ambulance.id];
  let crewClause = '';
  if (expectedCrewMemberId) {
    if (!UUID_REGEX.test(expectedCrewMemberId)) {
      throw new AppError({
        statusCode: 400,
        code: 'INVALID_CREW_IDENTIFIER',
        message: 'Provide a valid crewMemberId UUID.',
      });
    }
    params.push(expectedCrewMemberId);
    crewClause = `AND cm.id = $4::uuid`;
  }

  const authRes = await db.query<{ ambulance_id: string; crew_member_id: string }>(
    `SELECT ac.ambulance_id, cm.id AS crew_member_id
     FROM crew_members cm
     JOIN ambulance_operators ao ON ao.id = cm.operator_id
     JOIN ambulance_crews ac ON ac.id = cm.crew_id
     WHERE cm.user_id = $1
       AND cm.status = 'ACTIVE'
       AND ao.tenant_id = $2
       AND ac.is_active = TRUE
       AND ac.ambulance_id = $3
       ${crewClause}
     LIMIT 1`,
    params
  );

  const matched = authRes.rows[0];
  if (!matched) {
    throw new AppError({
      statusCode: 403,
      code: 'VEHICLE_ACCESS_DENIED',
      message: `Your crew account is not authorized to access vehicle ${ambulance.vehicle_code}.`,
    });
  }

  return {
    ambulanceId: ambulance.id,
    vehicleCode: ambulance.vehicle_code,
    crewMemberId: matched.crew_member_id,
  };
}

export async function getAuthorizedCrewAmbulanceCodes(
  db: DatabaseClient,
  tenantId: string,
  userId: string
): Promise<Array<{ ambulanceId: string; vehicleCode: string }>> {
  const res = await db.query<{ ambulance_id: string; vehicle_code: string }>(
    `SELECT DISTINCT a.id AS ambulance_id, a.vehicle_code
     FROM crew_members cm
     JOIN ambulance_operators ao ON ao.id = cm.operator_id
     JOIN ambulance_crews ac ON ac.id = cm.crew_id
     JOIN ambulances a ON a.id = ac.ambulance_id
     WHERE cm.user_id = $1
       AND cm.status = 'ACTIVE'
       AND ao.tenant_id = $2
       AND a.tenant_id = $2
       AND ac.is_active = TRUE
     ORDER BY a.vehicle_code ASC`,
    [userId, tenantId]
  );
  return res.rows.map((r) => ({ ambulanceId: r.ambulance_id, vehicleCode: r.vehicle_code }));
}
