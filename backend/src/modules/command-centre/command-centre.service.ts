import type { DatabaseClient } from '../../config/database.js';
import { Errors } from '../../common/errors/app-error.js';
import type { AuthenticatedPrincipal } from '../../common/types/roles.js';
import {
  computeDistrictCoverage,
  type DistrictCoverageSummary,
} from '../allocation/coverage-guard.service.js';
import { isSuspendedState, toTrustnetTruthState } from '../trustnet/trustnet.states.js';
import { toCanonicalStage, type MissionState } from '../missions/mission.state-machine.js';

export interface CommandCentreOverviewDTO {
  dataOrigin: 'DATABASE_SYNTHETIC_DEMO';
  capturedAt: string;
  scopeJurisdictions: string[];
  kpis: {
    totalRegisteredAmbulances: number;
    operationallyAvailableAmbulances: number;
    verifiedReadyAmbulances: number;
    staleEvidenceAmbulances: number;
    suspendedOrOosAmbulances: number;
    activeMissions: number;
    pendingHospitalReferrals: number;
    acceptedHospitalReferrals: number;
    escalatedMissions: number;
    familySecondReferralRequests: number;
    districtCoverageWarnings: number;
    latestDataUpdateAt: string | null;
  };
  districts: DistrictCoverageSummary[];
}

export interface MapAmbulanceFeature {
  id: string;
  vehicleCode: string;
  operatorName: string;
  ambulanceTypeCode: string;
  zoneId: string;
  zoneCode: string;
  zoneName: string;
  operationalStatus: string;
  readinessState: string;
  trustnetState: string;
  isVerifiedReady: boolean;
  assignedMissionCode: string | null;
  capabilities: string[];
  latitude: number | null;
  longitude: number | null;
  locationProvenance: 'SIMULATED_LOCATION' | 'MISSING_COORDINATES';
  lastUpdatedAt: string | null;
}

export interface MapHospitalFeature {
  id: string;
  facilityCode: string;
  name: string;
  facilityType: string;
  zoneCode: string;
  zoneName: string;
  operatingStatus: string;
  trustnetState: string;
  verifiedCapabilities: string[];
  reportedCapabilities: string[];
  capacityConfirmationState: 'CONFIRMED_AVAILABLE' | 'CONSTRAINED' | 'DIVERTING' | 'UNCONFIRMED';
  activePendingReferrals: number;
  acceptedReferrals: number;
  latitude: number | null;
  longitude: number | null;
  locationProvenance: 'SIMULATED_LOCATION' | 'MISSING_COORDINATES';
  lastUpdatedAt: string | null;
}

export interface MapMissionFeature {
  id: string;
  missionCode: string;
  currentState: string;
  canonicalStage: string;
  zoneCode: string;
  zoneName: string;
  locationLabel: string;
  locationConfidence: string;
  assignedAmbulanceCode: string | null;
  receivingHospitalName: string | null;
  referralStatus: string | null;
  etaMinSeconds: number | null;
  etaMaxSeconds: number | null;
  etaSource: string | null;
  isSimulatedEta: boolean;
  hasActiveEscalation: boolean;
  latitude: number | null;
  longitude: number | null;
  locationProvenance: 'SIMULATED_LOCATION' | 'MISSING_COORDINATES';
  lastEventAt: string | null;
}

export interface CommandCentreMapDTO {
  dataOrigin: 'DATABASE_SYNTHETIC_DEMO';
  capturedAt: string;
  mapProvider: {
    mode: string;
    styleUrlConfigured: boolean;
    tilesNotice: string;
  };
  bounds: {
    minLat: number;
    maxLat: number;
    minLng: number;
    maxLng: number;
  };
  zones: Array<{
    zoneId: string;
    zoneCode: string;
    zoneName: string;
    guardSeverity: DistrictCoverageSummary['guardSeverity'];
    coverageStatus: DistrictCoverageSummary['coverageStatus'];
    verifiedEligibleCount: number;
    minReserveUnits: number;
  }>;
  ambulances: MapAmbulanceFeature[];
  hospitals: MapHospitalFeature[];
  missions: MapMissionFeature[];
}

function assertCommandAccess(principal: AuthenticatedPrincipal): void {
  if (principal.role !== 'DISPATCHER' && principal.role !== 'ADMIN') {
    throw Errors.forbidden(
      'Only authorized dispatchers or administrators may access the Command Centre.'
    );
  }
}

export async function getCommandCentreOverview(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal
): Promise<CommandCentreOverviewDTO> {
  assertCommandAccess(principal);
  const nowMs = Date.now();
  const tenantId = principal.tenantId;

  const [districts, ambStatsRes, missionStatsRes, refStatsRes, famRes, latestRes] =
    await Promise.all([
      computeDistrictCoverage(db, tenantId, { now: new Date(nowMs) }),
      db.query<{
        registered: string;
        available: string;
        stale: string;
        suspended_or_oos: string;
      }>(
        `SELECT
           COUNT(*)::text AS registered,
           COUNT(*) FILTER (WHERE a.operational_status = 'AVAILABLE')::text AS available,
           COUNT(*) FILTER (
             WHERE COALESCE(tp.verification_status, a.readiness_state) = 'STALE'
                OR (COALESCE(tp.verification_status, a.readiness_state) = 'VERIFIED_CURRENT'
                    AND tp.expiry_timestamp IS NOT NULL
                    AND tp.expiry_timestamp <= $2)
           )::text AS stale,
           COUNT(*) FILTER (
             WHERE a.operational_status IN ('OUT_OF_SERVICE','SUSPENDED')
                OR a.readiness_state = 'SUSPENDED_OUT_OF_SERVICE'
                OR tp.verification_status = 'SUSPENDED'
           )::text AS suspended_or_oos
         FROM ambulances a
         LEFT JOIN trustnet_passports tp
           ON tp.tenant_id = a.tenant_id
          AND tp.resource_type = 'AMBULANCE'
          AND tp.resource_id = a.id
         WHERE a.tenant_id = $1`,
        [tenantId, new Date(nowMs).toISOString()]
      ),
      db.query<{ active: string; escalated: string }>(
        `SELECT
           COUNT(*) FILTER (
             WHERE current_state NOT IN ('CLOSED','CANCELLED','MISSION_COMPLETED','MISSION_CANCELLED')
           )::text AS active,
           COUNT(*) FILTER (
             WHERE has_active_escalation = TRUE
               AND current_state NOT IN ('CLOSED','CANCELLED','MISSION_COMPLETED','MISSION_CANCELLED')
           )::text AS escalated
         FROM care_missions
         WHERE tenant_id = $1`,
        [tenantId]
      ),
      db.query<{ pending: string; accepted: string }>(
        `SELECT
           COUNT(*) FILTER (
             WHERE rr.status IN ('PENDING','NEEDS_CLARIFICATION','CAPACITY_UNCONFIRMED','SUBMITTED')
           )::text AS pending,
           COUNT(*) FILTER (
             WHERE rr.status IN ('ACCEPTED','HANDOVER_ACKNOWLEDGED')
           )::text AS accepted
         FROM referral_requests rr
         JOIN care_missions cm ON cm.id = rr.care_mission_id
         WHERE cm.tenant_id = $1`,
        [tenantId]
      ),
      db.query<{ open_count: string }>(
        `SELECT COUNT(*)::text AS open_count
         FROM family_referral_requests
         WHERE tenant_id = $1
           AND review_status IN ('SUBMITTED','UNDER_REVIEW','ACKNOWLEDGED','NEEDS_INFORMATION','SECOND_REFERRAL_INITIATED')`,
        [tenantId]
      ),
      db.query<{ latest: string | null }>(
        `SELECT GREATEST(
           (SELECT MAX(updated_at) FROM care_missions WHERE tenant_id = $1),
           (SELECT MAX(updated_at) FROM ambulances WHERE tenant_id = $1),
           (SELECT MAX(last_updated_at) FROM hospitals WHERE tenant_id = $1),
           (SELECT MAX(event_occurred_at) FROM mission_events WHERE tenant_id = $1)
         )::text AS latest`,
        [tenantId]
      ),
    ]);

  const filteredDistricts =
    principal.role === 'DISPATCHER' && principal.jurisdictionCodes.length > 0
      ? districts.filter((d) => principal.jurisdictionCodes.includes(d.jurisdictionCode))
      : districts;

  const verifiedReadyFromDistricts = filteredDistricts.reduce(
    (sum, d) => sum + d.verifiedEligibleCount,
    0
  );
  const warningsCount = filteredDistricts.filter(
    (d) => d.guardSeverity === 'WARNING' || d.guardSeverity === 'CRITICAL_GAP'
  ).length;

  const a = ambStatsRes.rows[0]!;
  const m = missionStatsRes.rows[0]!;
  const r = refStatsRes.rows[0]!;

  return {
    dataOrigin: 'DATABASE_SYNTHETIC_DEMO',
    capturedAt: new Date(nowMs).toISOString(),
    scopeJurisdictions: principal.jurisdictionCodes,
    kpis: {
      totalRegisteredAmbulances: Number(a.registered),
      operationallyAvailableAmbulances: Number(a.available),
      verifiedReadyAmbulances: verifiedReadyFromDistricts,
      staleEvidenceAmbulances: Number(a.stale),
      suspendedOrOosAmbulances: Number(a.suspended_or_oos),
      activeMissions: Number(m.active),
      pendingHospitalReferrals: Number(r.pending),
      acceptedHospitalReferrals: Number(r.accepted),
      escalatedMissions: Number(m.escalated),
      familySecondReferralRequests: Number(famRes.rows[0]?.open_count ?? 0),
      districtCoverageWarnings: warningsCount,
      latestDataUpdateAt: latestRes.rows[0]?.latest ?? null,
    },
    districts: filteredDistricts,
  };
}

export async function getCommandCentreMapData(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  filters?: { zoneCode?: string }
): Promise<CommandCentreMapDTO> {
  assertCommandAccess(principal);
  const nowMs = Date.now();
  const tenantId = principal.tenantId;
  const zoneFilter = filters?.zoneCode?.trim() || null;

  const districts = await computeDistrictCoverage(db, tenantId, { now: new Date(nowMs) });
  const visibleDistricts =
    principal.role === 'DISPATCHER' && principal.jurisdictionCodes.length > 0
      ? districts.filter((d) => principal.jurisdictionCodes.includes(d.jurisdictionCode))
      : districts;

  const ambParams: unknown[] = [tenantId];
  let ambZoneWhere = '';
  if (zoneFilter) {
    ambParams.push(zoneFilter);
    ambZoneWhere = ` AND asz.zone_code = $${ambParams.length}`;
  }

  const hospParams: unknown[] = [tenantId];
  let hospZoneWhere = '';
  if (zoneFilter) {
    hospParams.push(zoneFilter);
    hospZoneWhere = ` AND hsz.zone_code = $${hospParams.length}`;
  }

  const missionParams: unknown[] = [tenantId];
  let missionZoneWhere = '';
  if (zoneFilter) {
    missionParams.push(zoneFilter);
    missionZoneWhere = ` AND asz.zone_code = $${missionParams.length}`;
  }

  const [ambRes, hospRes, missionRes] = await Promise.all([
    db.query<{
      id: string;
      vehicle_code: string;
      operator_name: string;
      ambulance_type_code: string;
      zone_id: string;
      zone_code: string;
      zone_name: string;
      operational_status: string;
      readiness_state: string;
      passport_status: string | null;
      passport_expiry: string | null;
      assigned_mission_code: string | null;
      service_capabilities: string[] | null;
      current_latitude: number | null;
      current_longitude: number | null;
      updated_at: string | null;
    }>(
      `SELECT
         a.id,
         a.vehicle_code,
         ao.operator_name,
         at.code AS ambulance_type_code,
         asz.id AS zone_id,
         asz.zone_code,
         asz.name AS zone_name,
         a.operational_status,
         a.readiness_state,
         tp.verification_status AS passport_status,
         tp.expiry_timestamp AS passport_expiry,
         cm.mission_code AS assigned_mission_code,
         a.service_capabilities,
         a.current_latitude,
         a.current_longitude,
         a.updated_at::text
       FROM ambulances a
       JOIN ambulance_operators ao ON ao.id = a.operator_id
       JOIN ambulance_types at ON at.id = a.ambulance_type_id
       JOIN ambulance_service_zones asz ON asz.id = a.service_zone_id
       LEFT JOIN trustnet_passports tp
         ON tp.tenant_id = a.tenant_id
        AND tp.resource_type = 'AMBULANCE'
        AND tp.resource_id = a.id
       LEFT JOIN LATERAL (
         SELECT m.mission_code
         FROM ambulance_assignments aa
         JOIN care_missions m ON m.id = aa.care_mission_id
         WHERE aa.ambulance_id = a.id
           AND aa.assignment_status IN ('OFFERED','ACCEPTED','EN_ROUTE_TO_PICKUP','AT_PICKUP','TRANSPORTING','AT_HOSPITAL')
         ORDER BY aa.assigned_at DESC
         LIMIT 1
       ) cm ON TRUE
       WHERE a.tenant_id = $1${ambZoneWhere}
       ORDER BY a.vehicle_code ASC
       LIMIT 150`,
      ambParams
    ),
    db.query<{
      id: string;
      facility_code: string;
      name: string;
      facility_type: string;
      zone_code: string;
      zone_name: string;
      operating_status: string;
      passport_status: string | null;
      verified_caps: string[] | null;
      reported_caps: string[] | null;
      capacity_state: string | null;
      pending_refs: string;
      accepted_refs: string;
      latitude: number | null;
      longitude: number | null;
      last_updated_at: string | null;
    }>(
      `SELECT
         h.id,
         h.facility_code,
         h.name,
         h.facility_type,
         hsz.zone_code,
         hsz.name AS zone_name,
         h.operating_status,
         tp.verification_status AS passport_status,
         fc_agg.verified_caps,
         fc_agg.reported_caps,
         rr_latest.capacity_confirmation_state AS capacity_state,
         COALESCE(rr_agg.pending_refs, '0') AS pending_refs,
         COALESCE(rr_agg.accepted_refs, '0') AS accepted_refs,
         h.latitude,
         h.longitude,
         h.last_updated_at::text
       FROM hospitals h
       JOIN hospital_service_zones hsz ON hsz.id = h.service_zone_id
       LEFT JOIN trustnet_passports tp
         ON tp.tenant_id = h.tenant_id
        AND tp.resource_type = 'HOSPITAL'
        AND tp.resource_id = h.id
       LEFT JOIN (
         SELECT
           hospital_id,
           ARRAY_AGG(capability_code ORDER BY capability_code)
             FILTER (WHERE verification_state = 'VERIFIED_CURRENT') AS verified_caps,
           ARRAY_AGG(capability_code ORDER BY capability_code)
             FILTER (WHERE verification_state IN ('REPORTED','STALE','UNKNOWN')) AS reported_caps
         FROM facility_capabilities
         GROUP BY hospital_id
       ) fc_agg ON fc_agg.hospital_id = h.id
       LEFT JOIN (
         SELECT
           receiving_hospital_id,
           COUNT(*) FILTER (
             WHERE status IN ('PENDING','NEEDS_CLARIFICATION','CAPACITY_UNCONFIRMED','SUBMITTED')
           )::text AS pending_refs,
           COUNT(*) FILTER (
             WHERE status IN ('ACCEPTED','HANDOVER_ACKNOWLEDGED')
           )::text AS accepted_refs
         FROM referral_requests
         GROUP BY receiving_hospital_id
       ) rr_agg ON rr_agg.receiving_hospital_id = h.id
       LEFT JOIN LATERAL (
         SELECT rr.capacity_confirmation_state
         FROM referral_requests rr
         WHERE rr.receiving_hospital_id = h.id
         ORDER BY rr.updated_at DESC
         LIMIT 1
       ) rr_latest ON TRUE
       WHERE h.tenant_id = $1${hospZoneWhere}
       ORDER BY h.facility_code ASC
       LIMIT 100`,
      hospParams
    ),
    db.query<{
      id: string;
      mission_code: string;
      current_state: string;
      zone_code: string;
      zone_name: string;
      location_label: string;
      location_confidence: string;
      assigned_ambulance_code: string | null;
      receiving_hospital_name: string | null;
      referral_status: string | null;
      latest_eta_min_seconds: number | null;
      latest_eta_max_seconds: number | null;
      latest_eta_source: string | null;
      latest_eta_is_simulated: boolean;
      has_active_escalation: boolean;
      latitude: number | null;
      longitude: number | null;
      last_event_at: string | null;
    }>(
      `SELECT
         cm.id,
         cm.mission_code,
         cm.current_state,
         asz.zone_code,
         asz.name AS zone_name,
         loc.location_label,
         loc.location_confidence,
         amb.vehicle_code AS assigned_ambulance_code,
         h.name AS receiving_hospital_name,
         rr.status AS referral_status,
         cm.latest_eta_min_seconds,
         cm.latest_eta_max_seconds,
         cm.latest_eta_source,
         COALESCE(cm.latest_eta_is_simulated, TRUE) AS latest_eta_is_simulated,
         COALESCE(cm.has_active_escalation, FALSE) AS has_active_escalation,
         loc.latitude,
         loc.longitude,
         me_agg.last_event_at
       FROM care_missions cm
       JOIN ambulance_service_zones asz ON asz.id = cm.service_zone_id
       JOIN incident_location_records loc ON loc.id = cm.location_record_id
       LEFT JOIN (
         SELECT care_mission_id, MAX(event_occurred_at)::text AS last_event_at
         FROM mission_events
         WHERE tenant_id = $1
         GROUP BY care_mission_id
       ) me_agg ON me_agg.care_mission_id = cm.id
       LEFT JOIN LATERAL (
         SELECT a.vehicle_code
         FROM ambulance_assignments aa
         JOIN ambulances a ON a.id = aa.ambulance_id
         WHERE aa.care_mission_id = cm.id
           AND aa.assignment_status IN ('OFFERED','ACCEPTED','EN_ROUTE_TO_PICKUP','AT_PICKUP','TRANSPORTING','AT_HOSPITAL')
         ORDER BY aa.assigned_at DESC
         LIMIT 1
       ) amb ON TRUE
       LEFT JOIN LATERAL (
         SELECT r.receiving_hospital_id, r.status
         FROM referral_requests r
         WHERE r.care_mission_id = cm.id
         ORDER BY r.attempt_sequence DESC
         LIMIT 1
       ) rr ON TRUE
       LEFT JOIN hospitals h ON h.id = rr.receiving_hospital_id
       WHERE cm.tenant_id = $1${missionZoneWhere}
         AND cm.current_state NOT IN ('CLOSED','CANCELLED','MISSION_COMPLETED','MISSION_CANCELLED')
       ORDER BY cm.has_active_escalation DESC, cm.created_at DESC
       LIMIT 150`,
      missionParams
    ),
  ]);

  const ambulances: MapAmbulanceFeature[] = ambRes.rows.map((r) => {
    const baseTruth = toTrustnetTruthState(r.passport_status ?? r.readiness_state);
    const expired =
      baseTruth === 'VERIFIED_CURRENT' &&
      r.passport_expiry !== null &&
      new Date(r.passport_expiry).getTime() <= nowMs;
    const trustnetState = expired ? 'STALE' : baseTruth;
    const isVerifiedReady =
      r.operational_status === 'AVAILABLE' &&
      !r.assigned_mission_code &&
      !isSuspendedState(r.readiness_state) &&
      trustnetState === 'VERIFIED_CURRENT';

    const hasCoords = r.current_latitude !== null && r.current_longitude !== null;
    return {
      id: r.id,
      vehicleCode: r.vehicle_code,
      operatorName: r.operator_name,
      ambulanceTypeCode: r.ambulance_type_code,
      zoneId: r.zone_id,
      zoneCode: r.zone_code,
      zoneName: r.zone_name,
      operationalStatus: r.operational_status,
      readinessState: r.readiness_state,
      trustnetState,
      isVerifiedReady,
      assignedMissionCode: r.assigned_mission_code,
      capabilities: Array.isArray(r.service_capabilities) ? r.service_capabilities : [],
      latitude: r.current_latitude,
      longitude: r.current_longitude,
      locationProvenance: hasCoords ? 'SIMULATED_LOCATION' : 'MISSING_COORDINATES',
      lastUpdatedAt: r.updated_at,
    };
  });

  const hospitals: MapHospitalFeature[] = hospRes.rows.map((r) => {
    const hasCoords = r.latitude !== null && r.longitude !== null;
    const capState =
      r.capacity_state === 'CONFIRMED_AVAILABLE' ||
      r.capacity_state === 'CONSTRAINED' ||
      r.capacity_state === 'DIVERTING'
        ? r.capacity_state
        : 'UNCONFIRMED';
    return {
      id: r.id,
      facilityCode: r.facility_code,
      name: r.name,
      facilityType: r.facility_type,
      zoneCode: r.zone_code,
      zoneName: r.zone_name,
      operatingStatus: r.operating_status,
      trustnetState: toTrustnetTruthState(r.passport_status ?? 'UNKNOWN'),
      verifiedCapabilities: Array.isArray(r.verified_caps) ? r.verified_caps : [],
      reportedCapabilities: Array.isArray(r.reported_caps) ? r.reported_caps : [],
      capacityConfirmationState: capState,
      activePendingReferrals: Number(r.pending_refs),
      acceptedReferrals: Number(r.accepted_refs),
      latitude: r.latitude,
      longitude: r.longitude,
      locationProvenance: hasCoords ? 'SIMULATED_LOCATION' : 'MISSING_COORDINATES',
      lastUpdatedAt: r.last_updated_at,
    };
  });

  const missions: MapMissionFeature[] = missionRes.rows.map((r) => {
    const hasCoords = r.latitude !== null && r.longitude !== null;
    return {
      id: r.id,
      missionCode: r.mission_code,
      currentState: r.current_state,
      canonicalStage: toCanonicalStage(r.current_state as MissionState),
      zoneCode: r.zone_code,
      zoneName: r.zone_name,
      locationLabel: r.location_label,
      locationConfidence: r.location_confidence,
      assignedAmbulanceCode: r.assigned_ambulance_code,
      receivingHospitalName: r.receiving_hospital_name,
      referralStatus: r.referral_status,
      etaMinSeconds: r.latest_eta_min_seconds,
      etaMaxSeconds: r.latest_eta_max_seconds,
      etaSource: r.latest_eta_source ?? 'SIMULATED_HAVERSINE_FALLBACK',
      isSimulatedEta: Boolean(r.latest_eta_is_simulated),
      hasActiveEscalation: Boolean(r.has_active_escalation),
      latitude: r.latitude,
      longitude: r.longitude,
      locationProvenance: hasCoords ? 'SIMULATED_LOCATION' : 'MISSING_COORDINATES',
      lastEventAt: r.last_event_at,
    };
  });

  const allLats = [
    ...ambulances.map((a) => a.latitude),
    ...hospitals.map((h) => h.latitude),
    ...missions.map((m) => m.latitude),
  ].filter((v): v is number => typeof v === 'number' && Number.isFinite(v));

  const allLngs = [
    ...ambulances.map((a) => a.longitude),
    ...hospitals.map((h) => h.longitude),
    ...missions.map((m) => m.longitude),
  ].filter((v): v is number => typeof v === 'number' && Number.isFinite(v));

  const mapMode = process.env['MAP_PROVIDER_MODE'] || 'unconfigured';
  const styleUrl =
    process.env['MAP_STYLE_URL'] || 'https://tiles.openfreemap.org/styles/liberty';

  return {
    dataOrigin: 'DATABASE_SYNTHETIC_DEMO',
    capturedAt: new Date(nowMs).toISOString(),
    mapProvider: {
      mode: mapMode,
      styleUrlConfigured: Boolean(styleUrl),
      tilesNotice: styleUrl
        ? 'Configured external MapLibre style URL. Operational markers remain database-backed synthetic records.'
        : 'External map tile provider not configured — displaying truthful local coordinate canvas with accessible list view. Synthetic markers only (not live GPS).',
    },
    bounds: {
      minLat: allLats.length ? Math.min(...allLats) : 30.65,
      maxLat: allLats.length ? Math.max(...allLats) : 30.78,
      minLng: allLngs.length ? Math.min(...allLngs) : 76.68,
      maxLng: allLngs.length ? Math.max(...allLngs) : 76.88,
    },
    zones: visibleDistricts.map((d) => ({
      zoneId: d.zoneId,
      zoneCode: d.zoneCode,
      zoneName: d.zoneName,
      guardSeverity: d.guardSeverity,
      coverageStatus: d.coverageStatus,
      verifiedEligibleCount: d.verifiedEligibleCount,
      minReserveUnits: d.minReserveUnits,
    })),
    ambulances,
    hospitals,
    missions,
  };
}
