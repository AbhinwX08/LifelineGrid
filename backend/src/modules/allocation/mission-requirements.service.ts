import type { DatabaseClient } from '../../config/database.js';
import { Errors } from '../../common/errors/app-error.js';
import type { MissionRequirements } from './allocation.types.js';

/**
 * Configurable operational requirement profiles (non-diagnostic!).
 * Never infers a clinical diagnosis — derived from explicit category,
 * approved procedure, or dispatcher-confirmed assessment records.
 */
const CATEGORY_PROFILES: Record<
  string,
  {
    profile: MissionRequirements['operationalProfileCode'];
    minTierRank: number;
    vehicleCategory: string;
    capabilities: string[];
    equipment: string[];
  }
> = {
  CARDIAC_EVENT: {
    profile: 'PROFILE_B_ALS',
    minTierRank: 3,
    vehicleCategory: 'ALS',
    capabilities: ['CARDIAC_SUPPORT'],
    equipment: ['OXYGEN_CYLINDER', 'DEFIBRILLATOR'],
  },
  ROAD_TRAUMA: {
    profile: 'PROFILE_C_TRAUMA_STRETCHER',
    minTierRank: 2,
    vehicleCategory: 'BLS',
    capabilities: [],
    equipment: ['OXYGEN_CYLINDER'],
  },
  ROAD_INCIDENT: {
    profile: 'PROFILE_A_STANDARD',
    minTierRank: 2,
    vehicleCategory: 'BLS',
    capabilities: [],
    equipment: ['OXYGEN_CYLINDER'],
  },
  MEDICAL_EMERGENCY: {
    profile: 'PROFILE_A_STANDARD',
    minTierRank: 2,
    vehicleCategory: 'BLS',
    capabilities: [],
    equipment: ['OXYGEN_CYLINDER'],
  },
  INJURY: {
    profile: 'PROFILE_A_STANDARD',
    minTierRank: 2,
    vehicleCategory: 'BLS',
    capabilities: [],
    equipment: [],
  },
  STROKE_CONCERN: {
    profile: 'PROFILE_B_ALS',
    minTierRank: 3,
    vehicleCategory: 'ALS',
    capabilities: [],
    equipment: ['OXYGEN_CYLINDER'],
  },
  PEDIATRIC_URGENT: {
    profile: 'PROFILE_A_STANDARD',
    minTierRank: 2,
    vehicleCategory: 'BLS',
    capabilities: [],
    equipment: ['OXYGEN_CYLINDER'],
  },
  GENERAL_EMERGENCY: {
    profile: 'PROFILE_A_STANDARD',
    minTierRank: 2,
    vehicleCategory: 'BLS',
    capabilities: [],
    equipment: [],
  },
  OTHER_EMERGENCY: {
    profile: 'PROFILE_A_STANDARD',
    minTierRank: 2,
    vehicleCategory: 'BLS',
    capabilities: [],
    equipment: [],
  },
};

export async function extractMissionRequirements(
  db: DatabaseClient,
  tenantId: string,
  missionId: string,
  overrides?: {
    requiredVehicleCategory?: string;
    requiredCapabilities?: string[];
    requiredEquipmentCodes?: string[];
  }
): Promise<MissionRequirements> {
  const res = await db.query<{
    id: string;
    mission_code: string;
    tenant_id: string;
    jurisdiction_code: string;
    service_zone_id: string;
    category_code: string;
    location_label: string;
    latitude: number | null;
    longitude: number | null;
    location_confidence: string;
    location_source: string;
    is_rural_area: boolean;
    assessed_vehicle_category: string | null;
  }>(
    `SELECT cm.id, cm.mission_code, cm.tenant_id, cm.jurisdiction_code, cm.service_zone_id,
            ic.code AS category_code,
            loc.location_label, loc.latitude, loc.longitude,
            loc.location_confidence, loc.location_source, loc.is_rural_area,
            ea.required_vehicle_category AS assessed_vehicle_category
     FROM care_missions cm
     JOIN emergency_requests er ON er.id = cm.emergency_request_id
     JOIN incident_categories ic ON ic.id = er.incident_category_id
     JOIN incident_location_records loc ON loc.id = cm.location_record_id
     LEFT JOIN LATERAL (
       SELECT required_vehicle_category
       FROM emergency_assessments a
       WHERE a.emergency_request_id = er.id
       ORDER BY a.recorded_at DESC
       LIMIT 1
     ) ea ON TRUE
     WHERE cm.id = $1 AND cm.tenant_id = $2`,
    [missionId, tenantId]
  );

  const row = res.rows[0];
  if (!row) {
    throw Errors.notFound('Care Mission not found.');
  }

  const base = CATEGORY_PROFILES[row.category_code] ?? CATEGORY_PROFILES['GENERAL_EMERGENCY']!;
  const chosenCategory =
    overrides?.requiredVehicleCategory ?? row.assessed_vehicle_category ?? base.vehicleCategory;

  const tierMap: Record<string, number> = {
    FIRST_RESPONDER: 1,
    BLS: 2,
    ALS: 3,
    ICU: 4,
    NEONATAL: 4,
  };

  return {
    missionId: row.id,
    missionCode: row.mission_code,
    tenantId: row.tenant_id,
    jurisdictionCode: row.jurisdiction_code,
    serviceZoneId: row.service_zone_id,
    incidentCategoryCode: row.category_code,
    operationalProfileCode: base.profile,
    requiredMinTierRank: tierMap[chosenCategory] ?? base.minTierRank,
    requiredVehicleCategory: chosenCategory,
    requiredCapabilities: overrides?.requiredCapabilities ?? base.capabilities,
    requiredEquipmentCodes: overrides?.requiredEquipmentCodes ?? base.equipment,
    latitude: row.latitude,
    longitude: row.longitude,
    locationLabel: row.location_label,
    locationConfidence: row.location_confidence,
    locationSource: row.location_source,
    isRuralArea: row.is_rural_area,
  };
}
