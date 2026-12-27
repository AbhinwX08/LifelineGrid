import crypto from 'node:crypto';
import type { DatabaseClient } from '../../config/database.js';
import { env } from '../../config/env.js';
import { Errors } from '../../common/errors/app-error.js';
import type { AuthenticatedPrincipal } from '../../common/types/roles.js';
import {
  createOsrmRoutingProvider,
  detectRouteDeviation,
  getRoutingProvider,
  type EtaClassification,
  type RouteDeviationEvaluation,
  type RouteGeometryResult,
  type RoutingProviderResponse,
  type TrafficDataStatus,
} from '../allocation/routing-provider.js';
import { enqueueDomainEvent } from '../events/domain-outbox.service.js';

export const DEFAULT_DEVIATION_THRESHOLD_METERS = 500;
export const DEFAULT_MAX_GPS_AGE_SECONDS = 300;
export const DEFAULT_ROUTE_STALE_SECONDS = 900;

interface MissionRoutingContext {
  missionId: string;
  missionCode: string;
  missionState: string;
  jurisdictionCode: string;
  patientUserId: string | null;
  pickupLabel: string;
  pickupLat: number | null;
  pickupLng: number | null;
  assignmentId: string | null;
  ambulanceId: string | null;
  vehicleCode: string | null;
  ambLat: number | null;
  ambLng: number | null;
  ambLastLocationAt: string | null;
  hospitalId: string | null;
  hospitalName: string | null;
  hospitalLat: number | null;
  hospitalLng: number | null;
}

async function loadMissionRoutingContext(
  db: DatabaseClient,
  tenantId: string,
  missionId: string
): Promise<MissionRoutingContext> {
  const mRes = await db.query<{
    id: string;
    mission_code: string;
    current_state: string;
    jurisdiction_code: string;
    patient_user_id: string | null;
    location_label: string;
    latitude: number | null;
    longitude: number | null;
  }>(
    `SELECT cm.id, cm.mission_code, cm.current_state, cm.jurisdiction_code,
            pp.user_id AS patient_user_id,
            il.location_label, il.latitude, il.longitude
     FROM care_missions cm
     JOIN incident_location_records il ON il.id = cm.location_record_id
     LEFT JOIN patient_profiles pp ON pp.id = cm.patient_profile_id
     WHERE cm.id = $1 AND cm.tenant_id = $2
     LIMIT 1`,
    [missionId, tenantId]
  );
  const m = mRes.rows[0];
  if (!m) throw Errors.notFound('Care Mission not found.');

  const aRes = await db.query<{
    assignment_id: string;
    ambulance_id: string;
    vehicle_code: string;
    current_latitude: number | null;
    current_longitude: number | null;
    last_location_at: string | null;
  }>(
    `SELECT aa.id AS assignment_id, a.id AS ambulance_id, a.vehicle_code,
            a.current_latitude, a.current_longitude, a.last_location_at
     FROM ambulance_assignments aa
     JOIN ambulances a ON a.id = aa.ambulance_id
     WHERE aa.care_mission_id = $1
       AND aa.assignment_status NOT IN ('DECLINED', 'CANCELLED')
     ORDER BY aa.assigned_at DESC
     LIMIT 1`,
    [missionId]
  );
  const a = aRes.rows[0] ?? null;

  const hRes = await db.query<{
    hospital_id: string;
    name: string;
    latitude: number | null;
    longitude: number | null;
  }>(
    `SELECT h.id AS hospital_id, h.name, h.latitude, h.longitude
     FROM referral_requests rr
     JOIN hospitals h ON h.id = rr.receiving_hospital_id
     WHERE rr.care_mission_id = $1 AND rr.status = 'ACCEPTED'
     ORDER BY rr.updated_at DESC
     LIMIT 1`,
    [missionId]
  );
  const h = hRes.rows[0] ?? null;

  return {
    missionId: m.id,
    missionCode: m.mission_code,
    missionState: m.current_state,
    jurisdictionCode: m.jurisdiction_code,
    patientUserId: m.patient_user_id,
    pickupLabel: m.location_label,
    pickupLat: m.latitude,
    pickupLng: m.longitude,
    assignmentId: a?.assignment_id ?? null,
    ambulanceId: a?.ambulance_id ?? null,
    vehicleCode: a?.vehicle_code ?? null,
    ambLat: a?.current_latitude ?? null,
    ambLng: a?.current_longitude ?? null,
    ambLastLocationAt: a?.last_location_at ?? null,
    hospitalId: h?.hospital_id ?? null,
    hospitalName: h?.name ?? null,
    hospitalLat: h?.latitude ?? null,
    hospitalLng: h?.longitude ?? null,
  };
}

function classifyGpsFreshness(lastLocationAt: string | null, nowMs = Date.now()) {
  if (!lastLocationAt) {
    return { status: 'UNKNOWN' as const, ageSeconds: null, isLive: false };
  }
  const ts = new Date(lastLocationAt).getTime();
  if (Number.isNaN(ts)) {
    return { status: 'UNKNOWN' as const, ageSeconds: null, isLive: false };
  }
  const ageSeconds = Math.max(0, Math.round((nowMs - ts) / 1000));
  if (ageSeconds <= DEFAULT_MAX_GPS_AGE_SECONDS) {
    return { status: 'FRESH' as const, ageSeconds, isLive: true };
  }
  return { status: 'STALE' as const, ageSeconds, isLive: false };
}

function mapProviderConfidence(conf: string): 'HIGH' | 'MEDIUM' | 'LOW' | 'UNKNOWN' {
  if (conf === 'HIGH' || conf === 'MEDIUM' || conf === 'LOW' || conf === 'UNKNOWN') return conf;
  return 'UNKNOWN';
}

function deriveTrafficStatusFromObservations(
  observations: Array<{ is_simulated: boolean; expires_at: string | null; source: string }>,
  providerTrafficStatus: TrafficDataStatus,
  nowMs = Date.now()
): TrafficDataStatus {
  if (providerTrafficStatus === 'LIVE_TRAFFIC') return 'LIVE_TRAFFIC';
  if (observations.length === 0) return providerTrafficStatus;
  const activeReal = observations.find(
    (o) => !o.is_simulated && (!o.expires_at || new Date(o.expires_at).getTime() > nowMs)
  );
  if (activeReal) return 'LIVE_TRAFFIC';
  const hasHistorical = observations.some((o) => !o.is_simulated);
  if (hasHistorical) return 'HISTORICAL_TRAFFIC';
  return 'NO_TRAFFIC_DATA';
}

export async function calculateAndPersistMissionRoute(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  missionId: string,
  options: {
    changeReason?: string;
    alternatives?: boolean;
    usePublicOsrmDemo?: boolean;
    transportMode?: 'driving' | 'emergency_advisory';
  }
) {
  const ctx = await loadMissionRoutingContext(db, principal.tenantId, missionId);
  const provider =
    !env.ROUTING_BASE_URL && options.usePublicOsrmDemo
      ? createOsrmRoutingProvider('https://router.project-osrm.org')
      : getRoutingProvider();

  const leg1Result: RoutingProviderResponse = await provider.calculate({
    originLat: ctx.ambLat,
    originLng: ctx.ambLng,
    destLat: ctx.pickupLat,
    destLng: ctx.pickupLng,
    alternatives: options.alternatives ?? true,
    transportMode: options.transportMode ?? 'driving',
    missionRef: ctx.missionCode,
  });

  let leg2Result: RoutingProviderResponse | null = null;
  if (ctx.hospitalId && ctx.hospitalLat !== null && ctx.hospitalLng !== null) {
    leg2Result = await provider.calculate({
      originLat: ctx.pickupLat,
      originLng: ctx.pickupLng,
      destLat: ctx.hospitalLat,
      destLng: ctx.hospitalLng,
      alternatives: options.alternatives ?? true,
      transportMode: options.transportMode ?? 'driving',
      missionRef: ctx.missionCode,
    });
  }

  const nowIso = new Date().toISOString();
  const reason =
    options.changeReason?.trim() || 'Authorized route calculation requested.';

  const saved = await db.withTransaction(async (tx) => {
    const existingPlan = await tx.query<{ id: string; active_version_number: number }>(
      `SELECT id, active_version_number FROM route_plans WHERE care_mission_id = $1 LIMIT 1`,
      [ctx.missionId]
    );

    let planId: string;
    let nextVersion: number;
    let isReroute = false;

    if (existingPlan.rows[0]) {
      planId = existingPlan.rows[0].id;
      nextVersion = existingPlan.rows[0].active_version_number + 1;
      isReroute = true;
      await tx.query(
        `UPDATE route_plans
         SET active_version_number = $2,
             ambulance_assignment_id = COALESCE($3, ambulance_assignment_id),
             updated_at = $4
         WHERE id = $1`,
        [planId, nextVersion, ctx.assignmentId, nowIso]
      );
    } else {
      planId = crypto.randomUUID();
      nextVersion = 1;
      await tx.query(
        `INSERT INTO route_plans (
           id, care_mission_id, ambulance_assignment_id, plan_code, active_version_number, created_at, updated_at
         ) VALUES ($1,$2,$3,$4,1,$5,$5)`,
        [
          planId,
          ctx.missionId,
          ctx.assignmentId,
          `RPLAN-${ctx.missionCode}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
          nowIso,
        ]
      );
    }

    const versionId = crypto.randomUUID();
    const overallConf = mapProviderConfidence(leg1Result.routeConfidence);
    const dataSource = leg1Result.isSimulated ? 'SIMULATED_FALLBACK' : 'EXTERNAL_GEOGRAPHICAL';

    await tx.query(
      `INSERT INTO route_versions (
         id, route_plan_id, version_number, routing_provider, data_source,
         confidence, is_simulated, change_reason, calculated_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [
        versionId,
        planId,
        nextVersion,
        leg1Result.providerName,
        dataSource,
        overallConf,
        leg1Result.isSimulated,
        reason,
        nowIso,
      ]
    );

    const leg1Id = crypto.randomUUID();
    await tx.query(
      `INSERT INTO route_legs (
         id, route_version_id, leg_sequence, leg_type,
         origin_label, origin_lat, origin_lng,
         destination_label, destination_lat, destination_lng,
         destination_hospital_id, geometry_geojson,
         distance_meters, estimated_duration_seconds,
         eta_min_seconds, eta_max_seconds, confidence, is_simulated
       ) VALUES ($1,$2,1,'AMBULANCE_TO_PICKUP',$3,$4,$5,$6,$7,$8,NULL,$9::jsonb,$10,$11,$12,$13,$14,$15)`,
      [
        leg1Id,
        versionId,
        ctx.vehicleCode ?? 'Assigned Ambulance',
        ctx.ambLat,
        ctx.ambLng,
        ctx.pickupLabel,
        ctx.pickupLat,
        ctx.pickupLng,
        leg1Result.geometry ? JSON.stringify(leg1Result.geometry) : null,
        leg1Result.distanceMeters,
        leg1Result.durationSeconds,
        leg1Result.etaMinSeconds,
        leg1Result.etaMaxSeconds,
        mapProviderConfidence(leg1Result.routeConfidence),
        leg1Result.isSimulated,
      ]
    );

    for (const alt of leg1Result.alternatives) {
      await tx.query(
        `INSERT INTO route_alternatives (
           id, route_leg_id, alternative_label, geometry_geojson,
           distance_meters, estimated_duration_seconds, traffic_delay_seconds,
           is_selected, comparison_note
         ) VALUES ($1,$2,$3,$4::jsonb,$5,$6,0,FALSE,$7)`,
        [
          crypto.randomUUID(),
          leg1Id,
          alt.label,
          alt.geometry ? JSON.stringify(alt.geometry) : null,
          alt.distanceMeters,
          alt.durationSeconds,
          alt.selectionReason,
        ]
      );
    }

    if (leg2Result && ctx.hospitalId && ctx.hospitalName) {
      const leg2Id = crypto.randomUUID();
      await tx.query(
        `INSERT INTO route_legs (
           id, route_version_id, leg_sequence, leg_type,
           origin_label, origin_lat, origin_lng,
           destination_label, destination_lat, destination_lng,
           destination_hospital_id, geometry_geojson,
           distance_meters, estimated_duration_seconds,
           eta_min_seconds, eta_max_seconds, confidence, is_simulated
         ) VALUES ($1,$2,2,'PICKUP_TO_HOSPITAL',$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11,$12,$13,$14,$15,$16)`,
        [
          leg2Id,
          versionId,
          ctx.pickupLabel,
          ctx.pickupLat,
          ctx.pickupLng,
          ctx.hospitalName,
          ctx.hospitalLat,
          ctx.hospitalLng,
          ctx.hospitalId,
          leg2Result.geometry ? JSON.stringify(leg2Result.geometry) : null,
          leg2Result.distanceMeters,
          leg2Result.durationSeconds,
          leg2Result.etaMinSeconds,
          leg2Result.etaMaxSeconds,
          mapProviderConfidence(leg2Result.routeConfidence),
          leg2Result.isSimulated,
        ]
      );
      for (const alt of leg2Result.alternatives) {
        await tx.query(
          `INSERT INTO route_alternatives (
             id, route_leg_id, alternative_label, geometry_geojson,
             distance_meters, estimated_duration_seconds, traffic_delay_seconds,
             is_selected, comparison_note
           ) VALUES ($1,$2,$3,$4::jsonb,$5,$6,0,FALSE,$7)`,
          [
            crypto.randomUUID(),
            leg2Id,
            alt.label,
            alt.geometry ? JSON.stringify(alt.geometry) : null,
            alt.distanceMeters,
            alt.durationSeconds,
            alt.selectionReason,
          ]
        );
      }
    }

    await tx.query(
      `INSERT INTO route_events (route_plan_id, route_version_id, event_type, detail, occurred_at)
       VALUES ($1,$2,$3,$4,$5)`,
      [
        planId,
        versionId,
        isReroute ? 'REROUTED' : 'CALCULATED',
        `${reason} (by ${principal.role}; provider=${leg1Result.providerName}; traffic=${leg1Result.trafficStatus})`,
        nowIso,
      ]
    );

    await enqueueDomainEvent(tx, {
      tenantId: principal.tenantId,
      eventType: isReroute ? 'mission.route.changed' : 'mission.route.calculated',
      channelScope: 'MISSION',
      visibilityScope: 'CARE_TEAM',
      careMissionId: ctx.missionId,
      payload: {
        routePlanId: planId,
        versionNumber: nextVersion,
        provider: leg1Result.providerName,
        trafficStatus: leg1Result.trafficStatus,
        distanceMeters: leg1Result.distanceMeters,
        durationSeconds: leg1Result.durationSeconds,
        alternativeCount: leg1Result.alternativeCount + (leg2Result?.alternativeCount ?? 0),
        reason,
        initiatedByRole: principal.role,
      },
      isSimulated: leg1Result.isSimulated,
      occurredAt: nowIso,
    });

    if (leg1Result.alternatives.length > 0 || (leg2Result?.alternatives.length ?? 0) > 0) {
      await enqueueDomainEvent(tx, {
        tenantId: principal.tenantId,
        eventType: 'mission.route.alternative.available',
        channelScope: 'MISSION',
        visibilityScope: 'CARE_TEAM',
        careMissionId: ctx.missionId,
        payload: {
          routePlanId: planId,
          versionNumber: nextVersion,
          alternativeCount: leg1Result.alternativeCount + (leg2Result?.alternativeCount ?? 0),
        },
        isSimulated: leg1Result.isSimulated,
        occurredAt: nowIso,
      });
    }

    return { planId, versionId, versionNumber: nextVersion, isReroute };
  });

  return {
    ...saved,
    missionId: ctx.missionId,
    missionCode: ctx.missionCode,
    leg1: leg1Result,
    leg2: leg2Result,
    disclaimer:
      'Route estimates never guarantee arrival time or priority passage; live traffic is not incorporated unless explicitly reported by a verified provider.',
  };
}

export async function getMissionRouteIntelligence(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  missionId: string
) {
  const ctx = await loadMissionRoutingContext(db, principal.tenantId, missionId);

  if (principal.role === 'PATIENT' && ctx.patientUserId !== principal.userId) {
    throw Errors.forbidden('Patients may only view route status for their own Care Mission.');
  }

  const planRes = await db.query<{
    id: string;
    plan_code: string;
    active_version_number: number;
    updated_at: string;
  }>(
    `SELECT id, plan_code, active_version_number, updated_at
     FROM route_plans WHERE care_mission_id = $1 LIMIT 1`,
    [missionId]
  );
  const plan = planRes.rows[0] ?? null;

  let activeVersion: Record<string, unknown> | null = null;
  let versionCount = 0;
  let legs: Array<Record<string, unknown>> = [];
  let alternatives: Array<Record<string, unknown>> = [];
  let leg1Geometry: RouteGeometryResult | null = null;
  let activeCalculatedAt: string | null = null;
  let activeIsSimulated = true;
  let activeEtaMin: number | null = null;
  let activeEtaMax: number | null = null;

  if (plan) {
    const cntRes = await db.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM route_versions WHERE route_plan_id = $1`,
      [plan.id]
    );
    versionCount = Number(cntRes.rows[0]?.cnt ?? 0);

    const vRes = await db.query<{
      id: string;
      version_number: number;
      routing_provider: string;
      data_source: string;
      confidence: string;
      is_simulated: boolean;
      change_reason: string | null;
      calculated_at: string;
    }>(
      `SELECT id, version_number, routing_provider, data_source, confidence,
              is_simulated, change_reason, calculated_at
       FROM route_versions
       WHERE route_plan_id = $1 AND version_number = $2
       LIMIT 1`,
      [plan.id, plan.active_version_number]
    );
    const ver = vRes.rows[0] ?? null;
    if (ver) {
      activeVersion = ver;
      activeCalculatedAt = ver.calculated_at;
      activeIsSimulated = ver.is_simulated;

      const lRes = await db.query<{
        id: string;
        leg_sequence: number;
        leg_type: string;
        origin_label: string;
        origin_lat: number | null;
        origin_lng: number | null;
        destination_label: string;
        destination_lat: number | null;
        destination_lng: number | null;
        destination_hospital_id: string | null;
        geometry_geojson: RouteGeometryResult | null;
        distance_meters: number | null;
        estimated_duration_seconds: number | null;
        eta_min_seconds: number | null;
        eta_max_seconds: number | null;
        confidence: string;
        is_simulated: boolean;
      }>(
        `SELECT id, leg_sequence, leg_type, origin_label, origin_lat, origin_lng,
                destination_label, destination_lat, destination_lng, destination_hospital_id,
                geometry_geojson, distance_meters, estimated_duration_seconds,
                eta_min_seconds, eta_max_seconds, confidence, is_simulated
         FROM route_legs
         WHERE route_version_id = $1
         ORDER BY leg_sequence ASC`,
        [ver.id]
      );
      legs = lRes.rows;
      const leg1 = lRes.rows.find((l) => l.leg_sequence === 1);
      if (leg1) {
        leg1Geometry = leg1.geometry_geojson;
        activeEtaMin = leg1.eta_min_seconds;
        activeEtaMax = leg1.eta_max_seconds;
      }

      if (lRes.rows.length > 0) {
        const legIds = lRes.rows.map((l) => l.id);
        const altRes = await db.query(
          `SELECT id, route_leg_id, alternative_label, geometry_geojson,
                  distance_meters, estimated_duration_seconds, traffic_delay_seconds,
                  is_selected, comparison_note
           FROM route_alternatives
           WHERE route_leg_id = ANY($1::uuid[])
           ORDER BY estimated_duration_seconds ASC`,
          [legIds]
        );
        alternatives = altRes.rows;
      }
    }
  }

  const gpsFreshness = classifyGpsFreshness(ctx.ambLastLocationAt);
  const isRouteStale = activeCalculatedAt
    ? (Date.now() - new Date(activeCalculatedAt).getTime()) / 1000 > DEFAULT_ROUTE_STALE_SECONDS
    : false;

  const etaClassification: EtaClassification =
    activeEtaMin === null || activeEtaMax === null
      ? 'UNAVAILABLE'
      : isRouteStale || gpsFreshness.status === 'STALE'
        ? 'STALE_ESTIMATE'
        : activeIsSimulated
          ? 'APPLICATION_CALCULATED'
          : 'PROVIDER_REPORTED';

  // Patient-safe minimal projection (no provider internals, no raw route IDs, no operational notes)
  if (principal.role === 'PATIENT') {
    return {
      missionCode: ctx.missionCode,
      missionState: ctx.missionState,
      assignedAmbulanceStatus: ctx.ambulanceId ? 'ASSIGNED' : 'AWAITING_ASSIGNMENT',
      confirmedDestinationHospital: ctx.hospitalName,
      location:
        ctx.ambLat !== null && ctx.ambLng !== null
          ? {
              latitude: ctx.ambLat,
              longitude: ctx.ambLng,
              lastUpdatedAt: ctx.ambLastLocationAt,
              freshness: gpsFreshness.status,
              isLive: gpsFreshness.isLive,
            }
          : null,
      eta: {
        available: etaClassification !== 'UNAVAILABLE',
        etaMinSeconds: activeEtaMin,
        etaMaxSeconds: activeEtaMax,
        classification: etaClassification,
        calculatedAt: activeCalculatedAt,
        note:
          etaClassification === 'UNAVAILABLE'
            ? 'Live tracking or arrival estimate is not currently available.'
            : etaClassification === 'STALE_ESTIMATE'
              ? 'Estimate is based on older information and may not reflect current location.'
              : 'Estimated window only — arrival times are not guaranteed.',
      },
    };
  }

  const obsRes = await db.query<{
    id: string;
    corridor_label: string;
    congestion_level: string;
    delay_multiplier: string;
    source: string;
    is_simulated: boolean;
    observed_at: string;
    expires_at: string | null;
  }>(
    `SELECT id, corridor_label, congestion_level, delay_multiplier::text,
            source, is_simulated, observed_at, expires_at
     FROM traffic_observations
     WHERE jurisdiction_code = $1
     ORDER BY observed_at DESC
     LIMIT 10`,
    [ctx.jurisdictionCode]
  );

  const trafficStatus = deriveTrafficStatusFromObservations(
    obsRes.rows,
    env.TRAFFIC_PROVIDER_MODE === 'external' ? 'PROVIDER_ESTIMATE' : 'NO_TRAFFIC_DATA'
  );

  const deviation: RouteDeviationEvaluation = detectRouteDeviation({
    latitude: ctx.ambLat,
    longitude: ctx.ambLng,
    recordedAt: ctx.ambLastLocationAt,
    geometry: leg1Geometry,
    thresholdMeters: DEFAULT_DEVIATION_THRESHOLD_METERS,
    maxGpsAgeSeconds: DEFAULT_MAX_GPS_AGE_SECONDS,
  });

  const eventsRes = plan
    ? await db.query(
        `SELECT id::text, route_version_id, event_type, detail, occurred_at
         FROM route_events
         WHERE route_plan_id = $1
         ORDER BY occurred_at DESC
         LIMIT 25`,
        [plan.id]
      )
    : { rows: [] };

  const trafficRequests = await listTrafficAssistanceRequests(db, principal.tenantId, missionId);

  return {
    missionId: ctx.missionId,
    missionCode: ctx.missionCode,
    missionState: ctx.missionState,
    ambulance: ctx.ambulanceId
      ? {
          id: ctx.ambulanceId,
          vehicleCode: ctx.vehicleCode,
          latitude: ctx.ambLat,
          longitude: ctx.ambLng,
          lastLocationAt: ctx.ambLastLocationAt,
          gpsFreshness: gpsFreshness.status,
          gpsAgeSeconds: gpsFreshness.ageSeconds,
          isLiveLocation: gpsFreshness.isLive,
        }
      : null,
    destinationHospital: ctx.hospitalId
      ? { id: ctx.hospitalId, name: ctx.hospitalName, latitude: ctx.hospitalLat, longitude: ctx.hospitalLng }
      : null,
    routePlan: plan
      ? { ...plan, versionCount, isRouteStale, activeVersion }
      : null,
    legs,
    alternatives,
    alternativesNote:
      alternatives.length > 0
        ? `${alternatives.length} stored alternative route(s) available for comparison.`
        : 'No alternative routes available for the current route version.',
    eta: {
      classification: etaClassification,
      etaMinSeconds: activeEtaMin,
      etaMaxSeconds: activeEtaMax,
      calculatedAt: activeCalculatedAt,
      originLocationTimestamp: ctx.ambLastLocationAt,
      trafficStatus,
    },
    traffic: {
      providerMode: env.TRAFFIC_PROVIDER_MODE,
      trafficStatus,
      observations: obsRes.rows,
      note:
        trafficStatus === 'NO_TRAFFIC_DATA'
          ? 'No live traffic provider configured; congestion adjustments are not applied.'
          : 'Traffic observations are displayed with explicit source and expiry metadata.',
    },
    deviation,
    routeHistoryEvents: eventsRes.rows,
    trafficAssistanceRequests: trafficRequests,
  };
}

export async function evaluateAndRecordRouteDeviation(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  missionId: string,
  options?: { thresholdMeters?: number; accuracyMeters?: number | null }
) {
  const ctx = await loadMissionRoutingContext(db, principal.tenantId, missionId);
  const planRes = await db.query<{ id: string; active_version_number: number }>(
    `SELECT id, active_version_number FROM route_plans WHERE care_mission_id = $1 LIMIT 1`,
    [missionId]
  );
  const plan = planRes.rows[0] ?? null;

  let geometry: RouteGeometryResult | null = null;
  let versionId: string | null = null;
  if (plan) {
    const legRes = await db.query<{ route_version_id: string; geometry_geojson: RouteGeometryResult | null }>(
      `SELECT rl.route_version_id, rl.geometry_geojson
       FROM route_legs rl
       JOIN route_versions rv ON rv.id = rl.route_version_id
       WHERE rv.route_plan_id = $1 AND rv.version_number = $2 AND rl.leg_sequence = 1
       LIMIT 1`,
      [plan.id, plan.active_version_number]
    );
    versionId = legRes.rows[0]?.route_version_id ?? null;
    geometry = legRes.rows[0]?.geometry_geojson ?? null;
  }

  const evaluation = detectRouteDeviation({
    latitude: ctx.ambLat,
    longitude: ctx.ambLng,
    recordedAt: ctx.ambLastLocationAt,
    accuracyMeters: options?.accuracyMeters ?? null,
    geometry,
    thresholdMeters: options?.thresholdMeters ?? DEFAULT_DEVIATION_THRESHOLD_METERS,
    maxGpsAgeSeconds: DEFAULT_MAX_GPS_AGE_SECONDS,
  });

  if (evaluation.status === 'DEVIATED' && plan) {
    const nowIso = new Date().toISOString();
    await db.withTransaction(async (tx) => {
      await tx.query(
        `INSERT INTO route_events (route_plan_id, route_version_id, event_type, detail, occurred_at)
         VALUES ($1,$2,'TRAFFIC_DELAY_DETECTED',$3,$4)`,
        [plan.id, versionId, `ROUTE_DEVIATION: ${evaluation.explanation}`, nowIso]
      );
      await enqueueDomainEvent(tx, {
        tenantId: principal.tenantId,
        eventType: 'mission.route.deviation.detected',
        channelScope: 'MISSION',
        visibilityScope: 'CARE_TEAM',
        careMissionId: missionId,
        payload: {
          routePlanId: plan.id,
          distanceOffRouteMeters: evaluation.distanceOffRouteMeters,
          thresholdMeters: evaluation.thresholdMeters,
          gpsAgeSeconds: evaluation.gpsAgeSeconds,
          shouldRecalculate: evaluation.shouldRecalculate,
        },
        isSimulated: true,
        occurredAt: nowIso,
      });
    });
  }

  return evaluation;
}

export async function selectMissionRouteAlternative(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  missionId: string,
  alternativeId: string,
  reason: string
) {
  const nowIso = new Date().toISOString();
  return db.withTransaction(async (tx) => {
    const check = await tx.query<{
      alt_id: string;
      route_leg_id: string;
      route_plan_id: string;
      route_version_id: string;
      alternative_label: string;
      distance_meters: number;
      estimated_duration_seconds: number;
    }>(
      `SELECT ra.id AS alt_id, ra.route_leg_id, rv.route_plan_id, rv.id AS route_version_id,
              ra.alternative_label, ra.distance_meters, ra.estimated_duration_seconds
       FROM route_alternatives ra
       JOIN route_legs rl ON rl.id = ra.route_leg_id
       JOIN route_versions rv ON rv.id = rl.route_version_id
       JOIN route_plans rp ON rp.id = rv.route_plan_id
       JOIN care_missions cm ON cm.id = rp.care_mission_id
       WHERE ra.id = $1 AND cm.id = $2 AND cm.tenant_id = $3
       LIMIT 1`,
      [alternativeId, missionId, principal.tenantId]
    );
    const row = check.rows[0];
    if (!row) throw Errors.notFound('Route alternative not found for this Care Mission.');

    await tx.query(`UPDATE route_alternatives SET is_selected = FALSE WHERE route_leg_id = $1`, [
      row.route_leg_id,
    ]);
    await tx.query(`UPDATE route_alternatives SET is_selected = TRUE WHERE id = $1`, [row.alt_id]);
    await tx.query(
      `INSERT INTO route_events (route_plan_id, route_version_id, event_type, detail, occurred_at)
       VALUES ($1,$2,'REROUTED',$3,$4)`,
      [
        row.route_plan_id,
        row.route_version_id,
        `Alternative selected: "${row.alternative_label}". Reason: ${reason} (by ${principal.role}).`,
        nowIso,
      ]
    );
    await enqueueDomainEvent(tx, {
      tenantId: principal.tenantId,
      eventType: 'mission.route.changed',
      channelScope: 'MISSION',
      visibilityScope: 'CARE_TEAM',
      careMissionId: missionId,
      payload: {
        routePlanId: row.route_plan_id,
        alternativeId: row.alt_id,
        alternativeLabel: row.alternative_label,
        distanceMeters: row.distance_meters,
        estimatedDurationSeconds: row.estimated_duration_seconds,
        reason,
        initiatedByRole: principal.role,
      },
      isSimulated: false,
      occurredAt: nowIso,
    });

    return {
      selectedAlternativeId: row.alt_id,
      label: row.alternative_label,
      distanceMeters: row.distance_meters,
      estimatedDurationSeconds: row.estimated_duration_seconds,
      reason,
    };
  });
}

export async function listTrafficAssistanceRequests(
  db: DatabaseClient,
  tenantId: string,
  missionId: string
) {
  const reqRes = await db.query<{
    id: string;
    care_mission_id: string;
    route_leg_id: string | null;
    intended_recipient_authority: string;
    reference_identifier: string;
    corridor_summary: string;
    reason: string;
    approval_state: string;
    requested_at: string;
  }>(
    `SELECT tpr.id, tpr.care_mission_id, tpr.route_leg_id,
            tpr.intended_recipient_authority, tpr.reference_identifier,
            tpr.corridor_summary, tpr.reason, tpr.approval_state, tpr.requested_at
     FROM traffic_priority_requests tpr
     JOIN care_missions cm ON cm.id = tpr.care_mission_id
     WHERE tpr.care_mission_id = $1 AND cm.tenant_id = $2
     ORDER BY tpr.requested_at DESC`,
    [missionId, tenantId]
  );

  if (reqRes.rows.length === 0) return [];
  const ids = reqRes.rows.map((r) => r.id);
  const respRes = await db.query<{
    id: string;
    priority_request_id: string;
    responding_authority: string;
    response_state: string;
    reason: string | null;
    reference_identifier: string | null;
    responded_at: string;
  }>(
    `SELECT id, priority_request_id, responding_authority, response_state,
            reason, reference_identifier, responded_at
     FROM traffic_priority_responses
     WHERE priority_request_id = ANY($1::uuid[])
     ORDER BY responded_at DESC`,
    [ids]
  );

  return reqRes.rows.map((req) => ({
    ...req,
    externalIntegrationStatus: 'MANUAL_COORDINATION_ONLY' as const,
    responses: respRes.rows.filter((rs) => rs.priority_request_id === req.id),
  }));
}

export async function createTrafficAssistanceRequest(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  missionId: string,
  input: {
    routeLegId?: string | null;
    intendedRecipientAuthority: string;
    corridorSummary: string;
    reason: string;
    communicationMethod?: string;
  }
) {
  await loadMissionRoutingContext(db, principal.tenantId, missionId);
  const nowIso = new Date().toISOString();
  const id = crypto.randomUUID();
  const referenceIdentifier = `TPR-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const fullReason = input.communicationMethod
    ? `[Method: ${input.communicationMethod}] ${input.reason}`
    : input.reason;

  await db.withTransaction(async (tx) => {
    await tx.query(
      `INSERT INTO traffic_priority_requests (
         id, care_mission_id, route_leg_id, requesting_user_id,
         intended_recipient_authority, reference_identifier, corridor_summary,
         reason, approval_state, requested_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'REQUESTED',$9)`,
      [
        id,
        missionId,
        input.routeLegId ?? null,
        principal.userId,
        input.intendedRecipientAuthority,
        referenceIdentifier,
        input.corridorSummary,
        fullReason,
        nowIso,
      ]
    );
    await enqueueDomainEvent(tx, {
      tenantId: principal.tenantId,
      eventType: 'mission.traffic_assistance.requested',
      channelScope: 'MISSION',
      visibilityScope: 'CARE_TEAM',
      careMissionId: missionId,
      payload: {
        requestId: id,
        referenceIdentifier,
        intendedRecipientAuthority: input.intendedRecipientAuthority,
        corridorSummary: input.corridorSummary,
        communicationMethod: input.communicationMethod ?? 'MANUAL_LOG',
        externalIntegrationStatus: 'MANUAL_COORDINATION_ONLY',
      },
      isSimulated: false,
      occurredAt: nowIso,
    });
  });

  return {
    id,
    careMissionId: missionId,
    referenceIdentifier,
    approvalState: 'REQUESTED',
    externalIntegrationStatus: 'MANUAL_COORDINATION_ONLY',
    note: 'Manual coordination record created. No external traffic authority was contacted and no traffic signal was altered.',
    requestedAt: nowIso,
  };
}

export async function recordTrafficAssistanceResponse(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  requestId: string,
  input: {
    respondingAuthority: string;
    responseState: 'ACKNOWLEDGED' | 'APPROVED' | 'DENIED' | 'NO_RESPONSE';
    reason?: string;
    referenceIdentifier?: string;
  }
) {
  const nowIso = new Date().toISOString();
  const nextApprovalState =
    input.responseState === 'NO_RESPONSE' ? 'EXPIRED' : input.responseState;

  return db.withTransaction(async (tx) => {
    const reqCheck = await tx.query<{ id: string; care_mission_id: string }>(
      `SELECT tpr.id, tpr.care_mission_id
       FROM traffic_priority_requests tpr
       JOIN care_missions cm ON cm.id = tpr.care_mission_id
       WHERE tpr.id = $1 AND cm.tenant_id = $2
       LIMIT 1`,
      [requestId, principal.tenantId]
    );
    const reqRow = reqCheck.rows[0];
    if (!reqRow) throw Errors.notFound('Traffic assistance request not found.');

    const responseId = crypto.randomUUID();
    await tx.query(
      `INSERT INTO traffic_priority_responses (
         id, priority_request_id, responding_authority, response_state,
         reason, reference_identifier, responded_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [
        responseId,
        requestId,
        input.respondingAuthority,
        input.responseState,
        input.reason ?? null,
        input.referenceIdentifier ?? null,
        nowIso,
      ]
    );
    await tx.query(
      `UPDATE traffic_priority_requests SET approval_state = $2 WHERE id = $1`,
      [requestId, nextApprovalState]
    );

    const eventType =
      input.responseState === 'ACKNOWLEDGED'
        ? 'mission.traffic_assistance.acknowledged'
        : 'mission.traffic_assistance.resolved';

    await enqueueDomainEvent(tx, {
      tenantId: principal.tenantId,
      eventType,
      channelScope: 'MISSION',
      visibilityScope: 'CARE_TEAM',
      careMissionId: reqRow.care_mission_id,
      payload: {
        requestId,
        responseId,
        respondingAuthority: input.respondingAuthority,
        responseState: input.responseState,
        approvalState: nextApprovalState,
        externalIntegrationStatus: 'MANUAL_COORDINATION_ONLY',
      },
      isSimulated: false,
      occurredAt: nowIso,
    });

    return {
      responseId,
      requestId,
      approvalState: nextApprovalState,
      responseState: input.responseState,
      externalIntegrationStatus: 'MANUAL_COORDINATION_ONLY',
      respondedAt: nowIso,
    };
  });
}
