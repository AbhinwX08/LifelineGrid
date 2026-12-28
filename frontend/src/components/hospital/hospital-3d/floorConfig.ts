import type { HospitalDepartmentCapacity } from '../../../services/hospital-ops.service';

export type HospitalFloorId = 'rooftop' | 'f3' | 'f2' | 'f1' | 'ground';

export interface HospitalRoomSpec {
  id: string;
  name: string;
  shortLabel: string;
  floorId: HospitalFloorId;
  /** Parent department code if operationally linked; null for shared/facility spaces. */
  departmentCode: string | null;
  type: string;
  description: string;
  /** Bounding footprint in local floor coords (metres-scaled architectural units). */
  bounds: { x: number; z: number; w: number; d: number };
  /** Camera focus offset hint when zooming into this room. */
  focusDistance?: number;
  /** Optional room-level badge accent color (hex). */
  accentHex?: number;
}

export interface FloorSpec {
  id: HospitalFloorId;
  levelIndex: number; // 0 = ground, 4 = rooftop
  label: string;
  shortLabel: string;
  subtitle: string;
  summary: string;
  departmentCodes: string[];
  accentHex: number;
  rooms: HospitalRoomSpec[];
  /** Approximate wing bounds for department-level focus camera targets. */
  departmentBounds: Record<string, { x: number; z: number; w: number; d: number }>;
}

/** Shared structural dimensions so exterior, floors, lifts, and stairs align perfectly. */
export const ARCH = {
  FLOOR_H: 1.08,
  SLAB_THK: 0.14,
  WALL_H: 0.88, // Interior partition height (leaves clean cutaway view from above)
  EXT_WALL_H: 0.94, // Exterior wall height inside each floor
  SPINE_W: 4.4, // x in [-2.2, 2.2]
  SPINE_D: 5.2, // z in [-2.6, 2.6]
  WING_W: 2.8, // West [-5.0, -2.2], East [2.2, 5.0]
  WING_D: 3.4, // z in [-1.6, 1.8] (center z = 0.1)
  WING_Z_CENTER: 0.1,
  CORE_W: 3.0, // North vertical core x in [-1.5, 1.5]
  CORE_D: 0.95, // z in [-3.55, -2.6]
  CORE_Z_CENTER: -3.075,
  WALL_THK: 0.08,
  INT_WALL_THK: 0.055,
} as const;

export const HOSPITAL_FLOORS: readonly FloorSpec[] = [
  {
    id: 'rooftop',
    levelIndex: 4,
    label: 'Rooftop',
    shortLabel: 'Roof',
    subtitle: 'Helipad & Mechanical Systems',
    summary:
      'Dedicated medical helipad deck, photovoltaic solar array, enclosed HVAC chiller plant, atrium skylights, and elevator machine room (illustrative only; no live sensor feed).',
    departmentCodes: [],
    accentHex: 0x38bdf8,
    departmentBounds: {},
    rooms: [
      {
        id: 'rf-helipad',
        name: 'Helipad Landing Deck',
        shortLabel: 'Helipad',
        floorId: 'rooftop',
        departmentCode: null,
        type: 'Aviation / Air Ambulance',
        description: 'Elevated helipad deck with perimeter safety apron, touchdown markings, and static approach lights (illustrative; no flight telemetry).',
        bounds: { x: 3.45, z: 0.1, w: 2.7, d: 3.0 },
        focusDistance: 6.2,
        accentHex: 0x38bdf8,
      },
      {
        id: 'rf-solar',
        name: 'Photovoltaic Solar Array',
        shortLabel: 'Solar Array',
        floorId: 'rooftop',
        departmentCode: null,
        type: 'Facility Energy',
        description: 'Tilted rooftop solar racks supplying supplemental daytime facility power (illustrative infrastructure).',
        bounds: { x: -3.55, z: 0.1, w: 2.5, d: 2.9 },
        focusDistance: 6.2,
        accentHex: 0x27e8f2,
      },
      {
        id: 'rf-hvac',
        name: 'HVAC Chiller Penthouse',
        shortLabel: 'HVAC Plant',
        floorId: 'rooftop',
        departmentCode: null,
        type: 'Mechanical / Air Handling',
        description: 'Louvered air-handling plant and dual chiller condensers serving hospital ventilation zones.',
        bounds: { x: -0.95, z: -1.45, w: 1.9, d: 1.75 },
        focusDistance: 5.8,
        accentHex: 0x94a3b8,
      },
      {
        id: 'rf-skylight',
        name: 'Atrium Skylight Ridge',
        shortLabel: 'Skylight',
        floorId: 'rooftop',
        departmentCode: null,
        type: 'Architectural Daylight',
        description: 'Double-glazed steel skylight ridge bringing natural daylight down into the 3rd-floor Cardiology atrium.',
        bounds: { x: 0.0, z: 1.1, w: 3.4, d: 1.3 },
        focusDistance: 6.0,
        accentHex: 0x7ef2f7,
      },
      {
        id: 'rf-lift-core',
        name: 'Elevator Machine Room',
        shortLabel: 'Lift Core',
        floorId: 'rooftop',
        departmentCode: null,
        type: 'Vertical Circulation',
        description: 'Penthouse housing traction lift motors and enclosed stair exit bulkhead.',
        bounds: { x: 0.0, z: -3.05, w: 2.8, d: 0.9 },
        focusDistance: 5.5,
        accentHex: 0x64748b,
      },
    ],
  },
  {
    id: 'f3',
    levelIndex: 3,
    label: '3rd Floor',
    shortLabel: '3F',
    subtitle: 'Cardiology & Cath Lab',
    summary:
      'Cardiac catheterisation suite, control observation room, step-down telemetry rooms, outpatient consultation/echo suites, and recovery lounge linked to CARDIOLOGY.',
    departmentCodes: ['CARDIOLOGY'],
    accentHex: 0x27e8f2,
    departmentBounds: {
      CARDIOLOGY: { x: 0.0, z: 0.1, w: 9.6, d: 4.8 },
    },
    rooms: [
      {
        id: 'f3-cath-lab',
        name: 'Cath Lab A',
        shortLabel: 'Cath Lab',
        floorId: 'f3',
        departmentCode: 'CARDIOLOGY',
        type: 'Interventional Cardiology',
        description: 'Illustrative cardiac catheterisation suite featuring C-arm angiography gantry, procedure table, and sterile boom lighting.',
        bounds: { x: -3.6, z: -0.65, w: 2.6, d: 1.75 },
        focusDistance: 5.2,
        accentHex: 0x27e8f2,
      },
      {
        id: 'f3-cath-control',
        name: 'Cath Control Room',
        shortLabel: 'Control Rm',
        floorId: 'f3',
        departmentCode: 'CARDIOLOGY',
        type: 'Imaging Control',
        description: 'Lead-glass observation booth with dual workstation consoles overlooking Cath Lab A.',
        bounds: { x: -3.6, z: 0.98, w: 2.6, d: 1.35 },
        focusDistance: 4.8,
        accentHex: 0x38bdf8,
      },
      {
        id: 'f3-telemetry',
        name: 'Cardiac Telemetry Ward',
        shortLabel: 'Telemetry',
        floorId: 'f3',
        departmentCode: 'CARDIOLOGY',
        type: 'Step-Down Inpatient Care',
        description: 'Four step-down cardiac beds with bedside seating and monitor alcoves (illustrative; operational counts live at department level).',
        bounds: { x: 3.6, z: -0.55, w: 2.6, d: 2.0 },
        focusDistance: 5.4,
        accentHex: 0x00c99a,
      },
      {
        id: 'f3-consult',
        name: 'Cardiology Consult & Echo',
        shortLabel: 'Echo / Consult',
        floorId: 'f3',
        departmentCode: 'CARDIOLOGY',
        type: 'Outpatient Diagnostics',
        description: 'Examination and consultation room for cardiac evaluations and non-invasive echocardiography.',
        bounds: { x: 3.6, z: 1.08, w: 2.6, d: 1.2 },
        focusDistance: 4.9,
        accentHex: 0x27e8f2,
      },
      {
        id: 'f3-recovery',
        name: 'Cardiac Recovery Lounge',
        shortLabel: 'Recovery',
        floorId: 'f3',
        departmentCode: 'CARDIOLOGY',
        type: 'Post-Procedure Lounge',
        description: 'Daylit post-procedure waiting and family lounge beneath the central atrium skylight.',
        bounds: { x: 0.0, z: 1.48, w: 3.8, d: 1.9 },
        focusDistance: 5.6,
        accentHex: 0x7ef2f7,
      },
      {
        id: 'f3-nursing',
        name: 'Cardiology Nursing Core',
        shortLabel: 'Nurse Core',
        floorId: 'f3',
        departmentCode: 'CARDIOLOGY',
        type: 'Clinical Workstation',
        description: 'Central charting station positioned with clear corridor sightlines between Cath Lab and Telemetry.',
        bounds: { x: 0.0, z: -0.65, w: 2.4, d: 1.6 },
        focusDistance: 5.0,
        accentHex: 0x00c99a,
      },
      {
        id: 'f3-core',
        name: '3F Lift Lobby & Stairwell',
        shortLabel: 'Lift / Stairs',
        floorId: 'f3',
        departmentCode: null,
        type: 'Vertical Circulation',
        description: 'Central twin-elevator core and enclosed egress staircase connecting all hospital levels.',
        bounds: { x: 0.0, z: -2.4, w: 3.0, d: 1.8 },
        focusDistance: 5.4,
        accentHex: 0x64748b,
      },
    ],
  },
  {
    id: 'f2',
    levelIndex: 2,
    label: '2nd Floor',
    shortLabel: '2F',
    subtitle: 'Intensive Care Unit (ICU)',
    summary:
      'Controlled-access critical care floor featuring two glass-partitioned ICU pods surrounding a central observation station, plus an isolation suite and clean utility room.',
    departmentCodes: ['ICU'],
    accentHex: 0x00c99a,
    departmentBounds: {
      ICU: { x: 0.0, z: 0.1, w: 9.6, d: 4.8 },
    },
    rooms: [
      {
        id: 'f2-pod-a',
        name: 'ICU Pod A (Beds 1–3)',
        shortLabel: 'ICU Pod A',
        floorId: 'f2',
        departmentCode: 'ICU',
        type: 'Critical Care Cubicles',
        description: 'Three glass-fronted ICU cubicles equipped with articulated beds, static ventilator towers, and IV poles.',
        bounds: { x: -3.6, z: 0.1, w: 2.65, d: 3.2 },
        focusDistance: 5.5,
        accentHex: 0x00c99a,
      },
      {
        id: 'f2-pod-b',
        name: 'ICU Pod B (Beds 4–6)',
        shortLabel: 'ICU Pod B',
        floorId: 'f2',
        departmentCode: 'ICU',
        type: 'Critical Care Cubicles',
        description: 'Symmetrical critical care wing with direct line-of-sight to the central glass-enclosed nursing desk.',
        bounds: { x: 3.6, z: 0.1, w: 2.65, d: 3.2 },
        focusDistance: 5.5,
        accentHex: 0x00c99a,
      },
      {
        id: 'f2-nursing',
        name: 'Central ICU Nursing Station',
        shortLabel: 'Central Desk',
        floorId: 'f2',
        departmentCode: 'ICU',
        type: 'Observation Hub',
        description: '360-degree glass observation hub with clinical charting desks and medication prep counter (static illustrative equipment).',
        bounds: { x: 0.0, z: 0.1, w: 2.4, d: 2.1 },
        focusDistance: 5.0,
        accentHex: 0x27e8f2,
      },
      {
        id: 'f2-isolation',
        name: 'Isolation Suite & Anteroom',
        shortLabel: 'Isolation',
        floorId: 'f2',
        departmentCode: 'ICU',
        type: 'Airborne Isolation',
        description: 'Single-bed negative-pressure suite separated by a sealed airlock anteroom.',
        bounds: { x: -1.15, z: 1.9, w: 1.85, d: 1.2 },
        focusDistance: 4.8,
        accentHex: 0xffb547,
      },
      {
        id: 'f2-utility',
        name: 'Clean Utility & Med Room',
        shortLabel: 'Med / Utility',
        floorId: 'f2',
        departmentCode: 'ICU',
        type: 'Clinical Support',
        description: 'Restricted medication dispensing room and sterile critical-care supply storage.',
        bounds: { x: 1.15, z: 1.9, w: 1.85, d: 1.2 },
        focusDistance: 4.8,
        accentHex: 0x94a3b8,
      },
      {
        id: 'f2-entry',
        name: 'Controlled ICU Entry & Lift Lobby',
        shortLabel: 'ICU Entry',
        floorId: 'f2',
        departmentCode: null,
        type: 'Access Control / Circulation',
        description: 'Double-door security vestibule separating public lift lobby from the sterile ICU floor.',
        bounds: { x: 0.0, z: -2.4, w: 3.0, d: 1.8 },
        focusDistance: 5.4,
        accentHex: 0x64748b,
      },
    ],
  },
  {
    id: 'f1',
    levelIndex: 1,
    label: '1st Floor',
    shortLabel: '1F',
    subtitle: 'Trauma & Diagnostic Imaging',
    summary:
      'Acute trauma resuscitation bays with overhead surgical lighting, CT/radiology imaging gantry, orthopedics casting room, and pre-op holding wing linked to TRAUMA.',
    departmentCodes: ['TRAUMA'],
    accentHex: 0xffb547,
    departmentBounds: {
      TRAUMA: { x: 0.0, z: 0.1, w: 9.6, d: 4.8 },
    },
    rooms: [
      {
        id: 'f1-trauma-a',
        name: 'Trauma Resuscitation Bay A',
        shortLabel: 'Trauma A',
        floorId: 'f1',
        departmentCode: 'TRAUMA',
        type: 'Acute Trauma Care',
        description: 'High-acuity trauma bay featuring dual overhead surgical boom lights, procedure stretcher, and instrument carts.',
        bounds: { x: 3.6, z: -0.68, w: 2.6, d: 1.72 },
        focusDistance: 5.0,
        accentHex: 0xffb547,
      },
      {
        id: 'f1-trauma-b',
        name: 'Trauma Resuscitation Bay B',
        shortLabel: 'Trauma B',
        floorId: 'f1',
        departmentCode: 'TRAUMA',
        type: 'Acute Trauma Care',
        description: 'Secondary trauma stabilization suite equipped for rapid surgical prep and airway management.',
        bounds: { x: 3.6, z: 0.98, w: 2.6, d: 1.38 },
        focusDistance: 5.0,
        accentHex: 0xffb547,
      },
      {
        id: 'f1-ct',
        name: 'CT & Diagnostic Imaging',
        shortLabel: 'CT Imaging',
        floorId: 'f1',
        departmentCode: 'TRAUMA',
        type: 'Diagnostic Radiology',
        description: 'Cross-sectional CT scanner bay featuring a gantry ring, motorised couch, and shielded control desk.',
        bounds: { x: -3.6, z: -0.62, w: 2.6, d: 1.85 },
        focusDistance: 5.2,
        accentHex: 0x38bdf8,
      },
      {
        id: 'f1-ortho',
        name: 'Orthopedics & Casting Bay',
        shortLabel: 'Orthopedics',
        floorId: 'f1',
        departmentCode: 'TRAUMA',
        type: 'Musculoskeletal Care',
        description: 'Fracture reduction, splinting, and orthopedic examination bay connected directly to CT imaging.',
        bounds: { x: -3.6, z: 1.0, w: 2.6, d: 1.32 },
        focusDistance: 4.9,
        accentHex: 0x00c99a,
      },
      {
        id: 'f1-preop',
        name: 'Pre-Op Holding Area',
        shortLabel: 'Pre-Op',
        floorId: 'f1',
        departmentCode: 'TRAUMA',
        type: 'Perioperative Care',
        description: 'Curtain-divided holding stretchers and staging desk for patients awaiting theatre transfer.',
        bounds: { x: 0.0, z: 1.55, w: 3.8, d: 1.78 },
        focusDistance: 5.6,
        accentHex: 0xffb547,
      },
      {
        id: 'f1-nursing',
        name: 'Trauma Nursing Core',
        shortLabel: 'Nurse Core',
        floorId: 'f1',
        departmentCode: 'TRAUMA',
        type: 'Clinical Command',
        description: 'Central coordination desk linking acute trauma bays with imaging and pre-op holding.',
        bounds: { x: 0.0, z: -0.55, w: 2.5, d: 1.5 },
        focusDistance: 5.0,
        accentHex: 0x27e8f2,
      },
      {
        id: 'f1-core',
        name: '1F Lift Lobby & Stairwell',
        shortLabel: 'Lift / Stairs',
        floorId: 'f1',
        departmentCode: null,
        type: 'Vertical Circulation',
        description: 'High-capacity trauma elevator bank aligned vertically with the Ground Floor ambulance entrance.',
        bounds: { x: 0.0, z: -2.4, w: 3.0, d: 1.8 },
        focusDistance: 5.4,
        accentHex: 0x64748b,
      },
    ],
  },
  {
    id: 'ground',
    levelIndex: 0,
    label: 'Ground Floor',
    shortLabel: 'GF',
    subtitle: 'Emergency Wings & Main Reception',
    summary:
      'Main hospital arrival lobby separated cleanly into two distinct emergency department records: EMERGENCY_ED (West ambulance bay & triage wing) and EMERGENCY (East main ER wing).',
    departmentCodes: ['EMERGENCY_ED', 'EMERGENCY'],
    accentHex: 0xff4d61,
    departmentBounds: {
      EMERGENCY_ED: { x: -3.55, z: 0.35, w: 3.1, d: 4.1 },
      EMERGENCY: { x: 3.55, z: 0.1, w: 2.9, d: 3.4 },
    },
    rooms: [
      // EMERGENCY_ED (West Wing — strictly separate from EMERGENCY!)
      {
        id: 'gf-amb-bay',
        name: 'Ambulance Drop-Off Bay',
        shortLabel: 'Amb Bay',
        floorId: 'ground',
        departmentCode: 'EMERGENCY_ED',
        type: 'Emergency Access',
        description: 'Sheltered drive-through ambulance canopy with direct automatic doors into ED triage.',
        bounds: { x: -3.65, z: 2.55, w: 2.6, d: 1.5 },
        focusDistance: 6.2,
        accentHex: 0xff4d61,
      },
      {
        id: 'gf-ed-triage',
        name: 'ED Triage & Check-In',
        shortLabel: 'ED Triage',
        floorId: 'ground',
        departmentCode: 'EMERGENCY_ED',
        type: 'Intake / Triage',
        description: 'Dedicated Emergency Department intake desk, waiting chairs, and acute triage alcove for EMERGENCY_ED.',
        bounds: { x: -3.6, z: 1.05, w: 2.6, d: 1.25 },
        focusDistance: 5.2,
        accentHex: 0xff4d61,
      },
      {
        id: 'gf-ed-bays',
        name: 'ED Treatment Bays 1–4',
        shortLabel: 'ED Bays',
        floorId: 'ground',
        departmentCode: 'EMERGENCY_ED',
        type: 'Emergency Treatment',
        description: 'Four acute treatment bays with stretchers, IV stands, and central ED nursing line-of-sight.',
        bounds: { x: -3.6, z: -0.62, w: 2.6, d: 1.9 },
        focusDistance: 5.4,
        accentHex: 0xff4d61,
      },
      // Shared Central Atrium & Main Entrance
      {
        id: 'gf-lobby',
        name: 'Main Entrance & Reception',
        shortLabel: 'Main Lobby',
        floorId: 'ground',
        departmentCode: null,
        type: 'Public Arrival / Reception',
        description: 'Glazed hospital arrival hall with curved reception desk, visitor seating, and wayfinding directory.',
        bounds: { x: 0.0, z: 1.48, w: 4.1, d: 2.05 },
        focusDistance: 5.8,
        accentHex: 0x27e8f2,
      },
      {
        id: 'gf-core',
        name: 'GF Lift Lobby & Stairwell',
        shortLabel: 'Lift / Stairs',
        floorId: 'ground',
        departmentCode: null,
        type: 'Vertical Circulation',
        description: 'Twin elevator bank and enclosed fire stairwell serving all five levels.',
        bounds: { x: 0.0, z: -2.4, w: 3.0, d: 1.8 },
        focusDistance: 5.4,
        accentHex: 0x64748b,
      },
      {
        id: 'gf-central-nurses',
        name: 'ED Operations & Equipment Alcove',
        shortLabel: 'ED Ops Desk',
        floorId: 'ground',
        departmentCode: 'EMERGENCY_ED',
        type: 'Emergency Support',
        description: 'Shared crash-cart bay and triage nursing desk supporting Emergency Dept (ED) workflow.',
        bounds: { x: -0.6, z: -0.45, w: 2.2, d: 1.45 },
        focusDistance: 5.0,
        accentHex: 0xff7888,
      },
      // EMERGENCY (East Wing — strictly separate department record!)
      {
        id: 'gf-er-resus',
        name: 'ER Main Resuscitation Room',
        shortLabel: 'ER Resus',
        floorId: 'ground',
        departmentCode: 'EMERGENCY',
        type: 'Acute Resuscitation',
        description: 'Separate EMERGENCY (Main) resuscitation room with overhead boom light, stretcher, and defibrillator cart.',
        bounds: { x: 3.6, z: 1.02, w: 2.6, d: 1.3 },
        focusDistance: 5.2,
        accentHex: 0xff8a3d,
      },
      {
        id: 'gf-er-bays',
        name: 'ER Main Observation Bays',
        shortLabel: 'ER Main Bays',
        floorId: 'ground',
        departmentCode: 'EMERGENCY',
        type: 'Acute Observation',
        description: 'Main ER wing acute observation beds and charting station belonging strictly to the EMERGENCY record.',
        bounds: { x: 3.6, z: -0.62, w: 2.6, d: 1.9 },
        focusDistance: 5.4,
        accentHex: 0xff8a3d,
      },
    ],
  },
] as const;

export function getFloorForDepartment(departmentCode: string): HospitalFloorId {
  const code = departmentCode.toUpperCase();
  const found = HOSPITAL_FLOORS.find((f) => f.departmentCodes.includes(code));
  return found?.id ?? 'ground';
}

export function getDepartmentsOnFloor(
  floorId: HospitalFloorId,
  departments: HospitalDepartmentCapacity[]
): HospitalDepartmentCapacity[] {
  const spec = HOSPITAL_FLOORS.find((f) => f.id === floorId);
  if (!spec) return [];
  return departments.filter((d) => spec.departmentCodes.includes(d.department_code.toUpperCase()));
}

export function findRoomById(roomId: string | null): HospitalRoomSpec | null {
  if (!roomId) return null;
  for (const floor of HOSPITAL_FLOORS) {
    const found = floor.rooms.find((r) => r.id === roomId);
    if (found) return found;
  }
  return null;
}

export function getOccupancyAccentHex(pct: number | null): number {
  if (pct === null) return 0x4b6b82;
  if (pct >= 85) return 0xff4d61;
  if (pct >= 65) return 0xffb547;
  return 0x00c99a;
}
