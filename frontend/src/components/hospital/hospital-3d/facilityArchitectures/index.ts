import * as THREE from 'three';
import { buildFloorExteriorShell } from '../exteriorBuilder';
import { ARCH, HOSPITAL_FLOORS } from '../floorConfig';
import { buildFloorInterior, type FloorBuildResult } from '../interiorBuilders';
import type { HospitalMaterials } from '../materials';
import { buildHospitalSite } from '../siteBuilder';
import { disposeLocalMaterials, type Facility3DBuildResult } from './archHelpers';
import { buildCityCentralModel } from './cityCentralModel';
import { buildEastvaleModel } from './eastvaleModel';
import { buildGreenfieldModel } from './greenfieldModel';
import { buildOakridgeModel } from './oakridgeModel';
import { buildRiverviewModel } from './riverviewModel';

export type { Facility3DBuildResult, HospitalArchId } from './archHelpers';

export interface FacilityArchMeta {
  facilityCode: string;
  shortTitle: string;
  architectureLabel: string;
  accentHex: string;
  categoryLabel: string;
}

export const FACILITY_ARCH_META: Readonly<Record<string, FacilityArchMeta>> = {
  'HOSP-NORTH-02': {
    facilityCode: 'HOSP-NORTH-02',
    shortTitle: 'Northgate General',
    architectureLabel: '5-Floor Cross-Plan Cutaway Hospital Campus',
    accentHex: '#27e8f2',
    categoryLabel: 'Flagship General Hospital',
  },
  'HOSP-CITY-01': {
    facilityCode: 'HOSP-CITY-01',
    shortTitle: 'City Central',
    architectureLabel: '8-Storey Metropolitan Glass & Steel Tower',
    accentHex: '#38bdf8',
    categoryLabel: 'Metropolitan Tertiary Center',
  },
  'HOSP-RIVER-03': {
    facilityCode: 'HOSP-RIVER-03',
    shortTitle: 'Riverview Tertiary',
    architectureLabel: 'U-Shaped Tertiary Campus with Skybridge & Courtyard',
    accentHex: '#2dd4bf',
    categoryLabel: 'Tertiary Healthcare Complex',
  },
  'HOSP-GREEN-05': {
    facilityCode: 'HOSP-GREEN-05',
    shortTitle: 'Greenfield CHC',
    architectureLabel: '2-Storey Timber & Green-Roof Community Pavilion',
    accentHex: '#34d399',
    categoryLabel: 'Community Health Center',
  },
  'HOSP-EAST-04': {
    facilityCode: 'HOSP-EAST-04',
    shortTitle: 'Eastvale Trauma',
    architectureLabel: 'Cantilevered Trauma Institute & Elevated Helipad',
    accentHex: '#f87171',
    categoryLabel: 'Specialized Trauma Institute',
  },
  'HOSP-OAK-06': {
    facilityCode: 'HOSP-OAK-06',
    shortTitle: 'Oakridge Clinic',
    architectureLabel: 'Compact Split-Level Urgent Care Clinic',
    accentHex: '#fbbf24',
    categoryLabel: 'Urgent Care Clinic',
  },
};

export function getFacilityArchMeta(facilityCode: string | null | undefined): FacilityArchMeta {
  const key = (facilityCode ?? '').toUpperCase();
  return (
    FACILITY_ARCH_META[key] ?? {
      facilityCode: key || 'HOSP-UNKNOWN',
      shortTitle: key || 'Hospital Facility',
      architectureLabel: 'Registered Healthcare Facility Exterior',
      accentHex: '#38bdf8',
      categoryLabel: 'Hospital Facility',
    }
  );
}

/**
 * Builds Northgate's preserved 5-floor cross-plan architecture for thumbnail / exterior previews.
 * On Northgate's live dashboard (/hospital/HOSP-NORTH-02), the original full interactive
 * cutaway Hospital3DScene remains mounted directly so zero existing capability is lost.
 */
function buildNorthgateExteriorSnapshot(mats: HospitalMaterials): Facility3DBuildResult {
  const group = new THREE.Group();
  group.name = 'arch-northgate-preserved';
  const site = buildHospitalSite(mats);
  group.add(site.group);

  const pickDummy: THREE.Object3D[] = [];
  const buildDummy: FloorBuildResult = {
    slabMaterials: [],
    roomPickMeshes: [],
    roomBorders: new Map(),
    deptTrimBars: [],
  };
  const ordered = [...HOSPITAL_FLOORS].sort((a, b) => a.levelIndex - b.levelIndex);
  for (const spec of ordered) {
    const fg = new THREE.Group();
    buildFloorInterior(spec.id, fg, mats, pickDummy, buildDummy);
    fg.add(buildFloorExteriorShell(spec.id, mats));
    fg.position.y = spec.levelIndex * ARCH.FLOOR_H;
    group.add(fg);
  }

  return {
    group,
    cameraPosition: [12.4, 8.8, 13.6],
    cameraTarget: [0, 1.8, 0.2],
    thumbnailCameraPosition: [12.2, 8.5, 13.2],
    thumbnailCameraTarget: [0, 1.8, 0.2],
    architectureLabel: '5-Floor Cross-Plan Cutaway Hospital Campus',
    disposeExtras: () => {
      site.disposeExtras();
    },
  };
}

/**
 * Central dispatcher returning a genuinely distinct Three.js architectural campus per facility code.
 */
export function buildFacilityArchitecture(
  facilityCode: string,
  mats: HospitalMaterials
): Facility3DBuildResult {
  switch (facilityCode.toUpperCase()) {
    case 'HOSP-CITY-01':
      return buildCityCentralModel(mats);
    case 'HOSP-RIVER-03':
      return buildRiverviewModel(mats);
    case 'HOSP-GREEN-05':
      return buildGreenfieldModel(mats);
    case 'HOSP-EAST-04':
      return buildEastvaleModel(mats);
    case 'HOSP-OAK-06':
      return buildOakridgeModel(mats);
    case 'HOSP-NORTH-02':
    default:
      return buildNorthgateExteriorSnapshot(mats);
  }
}

export { disposeLocalMaterials };
