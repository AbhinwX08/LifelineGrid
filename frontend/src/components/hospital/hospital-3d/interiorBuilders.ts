import * as THREE from 'three';
import {
  ARCH,
  HOSPITAL_FLOORS,
  type HospitalFloorId,
  type HospitalRoomSpec,
} from './floorConfig';
import {
  createCArmGantry,
  createConsultDesk,
  createCrashCart,
  createCtScanner,
  createHospitalBed,
  createHvacUnit,
  createNursingStation,
  createSurgicalBoomLight,
  createVentilatorUnit,
  createWaitingChairs,
  makeBox,
} from './furniture';
import type { HospitalMaterials } from './materials';

export interface FloorBuildResult {
  slabMaterials: THREE.MeshStandardMaterial[];
  roomPickMeshes: THREE.Mesh[];
  roomBorders: Map<string, THREE.LineSegments>;
  deptTrimBars: Array<{ departmentCode: string; mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial }>;
}

/** Builds the cross-shaped structural floor slab shared by every level. */
function addFloorSlab(
  group: THREE.Group,
  floorId: HospitalFloorId,
  slabMat: THREE.MeshStandardMaterial,
  mats: HospitalMaterials,
  floorPickTargets: THREE.Object3D[]
): void {
  const thk = ARCH.SLAB_THK;
  const spine = makeBox(ARCH.SPINE_W, thk, ARCH.SPINE_D, slabMat, 0, 0, 0, true);
  spine.userData = { floorId };
  group.add(spine);
  floorPickTargets.push(spine);

  for (const side of [-1, 1]) {
    const wx = side * (ARCH.SPINE_W / 2 + ARCH.WING_W / 2);
    const wing = makeBox(ARCH.WING_W, thk, ARCH.WING_D, slabMat, wx, 0, ARCH.WING_Z_CENTER, true);
    wing.userData = { floorId };
    group.add(wing);
    floorPickTargets.push(wing);
  }

  const core = makeBox(ARCH.CORE_W, thk, ARCH.CORE_D, mats.concreteTrim, 0, 0, ARCH.CORE_Z_CENTER, true);
  core.userData = { floorId };
  group.add(core);
  floorPickTargets.push(core);
}

/** Adds twin elevator shafts & fire stair flight inside the north core (identical on every floor). */
function addVerticalCore(group: THREE.Group, mats: HospitalMaterials, y0: number): void {
  // Floor plate inside lobby
  group.add(makeBox(2.9, 0.02, 1.3, mats.floorCorridor, 0, y0, -2.0));
  // Elevator doors (twin metallic shafts)
  for (const ex of [-0.45, 0.45]) {
    group.add(makeBox(0.68, 0.72, 0.56, mats.darkFrame, ex, y0, -3.08));
    group.add(makeBox(0.54, 0.64, 0.04, mats.metalSteel, ex, y0, -2.79));
    group.add(makeBox(0.02, 0.64, 0.05, mats.darkFrame, ex, y0, -2.77));
  }
  // Enclosed stair steps visible on west side of core
  for (let s = 0; s < 5; s++) {
    group.add(makeBox(0.52, 0.14 * (s + 1), 0.15, mats.concreteTrim, -1.16, y0, -2.65 - s * 0.15));
  }
  // East utility shaft
  group.add(makeBox(0.55, 0.72, 0.62, mats.concreteTrim, 1.15, y0, -3.08));
}

/** Helper to draw thin interior partition walls cleanly resting on slab. */
function wall(
  group: THREE.Group,
  mats: HospitalMaterials,
  x: number,
  y0: number,
  z: number,
  w: number,
  d: number,
  h = ARCH.WALL_H - 0.16,
  isGlass = false
): void {
  const mat = isGlass ? mats.glassPartition : mats.wallWhite;
  group.add(makeBox(w, h, d, mat, x, y0, z, !isGlass));
  if (isGlass) {
    // Slim top aluminum transom rail so glass reads crisp and intentional
    group.add(makeBox(w, 0.035, d + 0.01, mats.doorGlassFrame, x, y0 + h, z));
  }
}

/** Adds interactive clickable hit-floor tile & selection outline for each room spec. */
function addInteractiveRoomZones(
  group: THREE.Group,
  floorId: HospitalFloorId,
  y0: number,
  roomPickMeshes: THREE.Mesh[],
  roomBorders: Map<string, THREE.LineSegments>,
  mats: HospitalMaterials
): void {
  const floorSpec = HOSPITAL_FLOORS.find((f) => f.id === floorId);
  if (!floorSpec) return;

  for (const r of floorSpec.rooms) {
    const accent = r.accentHex ?? floorSpec.accentHex;
    // Nearly transparent raycast hit plane resting cleanly above floor finish
    const hitMat = new THREE.MeshBasicMaterial({
      color: accent,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    });
    const hit = new THREE.Mesh(
      new THREE.PlaneGeometry(r.bounds.w - 0.08, r.bounds.d - 0.08),
      hitMat
    );
    hit.rotation.x = -Math.PI / 2;
    hit.position.set(r.bounds.x, y0 + 0.035, r.bounds.z);
    hit.userData = {
      floorId,
      roomId: r.id,
      roomName: r.name,
      roomShort: r.shortLabel,
      roomType: r.type,
      departmentCode: r.departmentCode,
      baseAccent: accent,
    };
    group.add(hit);
    roomPickMeshes.push(hit);

    // Subtle crisp room perimeter selection frame
    const edgeGeo = new THREE.EdgesGeometry(
      new THREE.BoxGeometry(r.bounds.w - 0.04, 0.06, r.bounds.d - 0.04)
    );
    const edgeMat = new THREE.LineBasicMaterial({
      color: accent,
      transparent: true,
      opacity: 0.0,
    });
    const border = new THREE.LineSegments(edgeGeo, edgeMat);
    border.position.set(r.bounds.x, y0 + 0.04, r.bounds.z);
    group.add(border);
    roomBorders.set(r.id, border);

    // Subtle flat floor label plaque for major areas visible when inspecting the floor
    if (floorId !== 'rooftop') {
      const tag = new THREE.Mesh(
        new THREE.PlaneGeometry(Math.min(1.5, r.bounds.w * 0.72), 0.24),
        mats.createSignMaterial(r.shortLabel.toUpperCase(), {
          bg: 'rgba(6,24,39,0.9)',
          fg: '#eaf7fc',
          accent: `#${accent.toString(16).padStart(6, '0')}`,
          width: 320,
          height: 58,
          fontSize: 28,
        })
      );
      tag.rotation.x = -Math.PI / 2;
      tag.position.set(r.bounds.x, y0 + 0.038, r.bounds.z + r.bounds.d / 2 - 0.22);
      group.add(tag);
    }
  }
}

/** Subtle architectural department status edge strip along wing perimeter (never blocks rooms). */
function addDeptTrimStrip(
  group: THREE.Group,
  departmentCode: string,
  x: number,
  y: number,
  z: number,
  w: number,
  d: number,
  out: FloorBuildResult['deptTrimBars']
): void {
  const mat = new THREE.MeshBasicMaterial({
    color: 0x00c99a,
    transparent: true,
    opacity: 0.75,
  });
  const bar = new THREE.Mesh(new THREE.BoxGeometry(w, 0.045, d), mat);
  bar.position.set(x, y, z);
  group.add(bar);
  out.push({ departmentCode, mesh: bar, mat });
}

export function buildFloorInterior(
  floorId: HospitalFloorId,
  group: THREE.Group,
  mats: HospitalMaterials,
  floorPickTargets: THREE.Object3D[],
  out: FloorBuildResult
): void {
  const slabMat = mats.concreteTrim.clone();
  out.slabMaterials.push(slabMat);
  addFloorSlab(group, floorId, slabMat, mats, floorPickTargets);

  const y0 = ARCH.SLAB_THK;

  // ============================= ROOFTOP =============================
  if (floorId === 'rooftop') {
    // Waterproof roof membrane deck
    group.add(makeBox(ARCH.SPINE_W - 0.22, 0.025, ARCH.SPINE_D - 0.22, mats.roofMembrane, 0, y0, 0));
    for (const side of [-1, 1]) {
      group.add(
        makeBox(
          ARCH.WING_W - 0.14,
          0.025,
          ARCH.WING_D - 0.22,
          mats.roofMembrane,
          side * (ARCH.SPINE_W / 2 + ARCH.WING_W / 2),
          y0,
          ARCH.WING_Z_CENTER
        )
      );
    }

    // East Wing: Precision Medical Helipad Deck
    const padBase = new THREE.Mesh(
      new THREE.CylinderGeometry(1.32, 1.38, 0.09, 40),
      mats.darkFrame
    );
    padBase.position.set(3.52, y0 + 0.045, ARCH.WING_Z_CENTER);
    padBase.receiveShadow = true;
    group.add(padBase);
    const padTop = new THREE.Mesh(
      new THREE.CylinderGeometry(1.22, 1.22, 0.02, 40),
      mats.helipadSurface
    );
    padTop.position.set(3.52, y0 + 0.095, ARCH.WING_Z_CENTER);
    group.add(padTop);
    // Static perimeter helipad beacon lights (8 around ring)
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), mats.lightCyan);
      b.position.set(3.52 + Math.cos(a) * 1.25, y0 + 0.12, ARCH.WING_Z_CENTER + Math.sin(a) * 1.25);
      group.add(b);
    }

    // West Wing: Tilted Photovoltaic Solar Array (2 rows × 3 racks)
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 3; c++) {
        const px = -4.4 + c * 0.82;
        const pz = -0.62 + r * 1.42;
        const rack = new THREE.Group();
        rack.add(makeBox(0.68, 0.04, 1.02, mats.solarPanel, 0, 0.14, 0, true));
        rack.add(makeBox(0.64, 0.14, 0.05, mats.metalSteel, 0, 0, -0.35));
        rack.add(makeBox(0.64, 0.06, 0.05, mats.metalSteel, 0, 0, 0.35));
        rack.rotation.x = 0.24;
        rack.position.set(px, y0 + 0.02, pz);
        group.add(rack);
      }
    }

    // Central Glazed Atrium Skylight Ridge (open perimeter curb + crisp pitched glass roof)
    const skyW = 3.35;
    const skyD = 1.32;
    const skyZ = 1.15;
    const curbH = 0.16;
    const curbT = 0.08;
    // Hollow perimeter curb (front, back, left, right)
    group.add(makeBox(skyW, curbH, curbT, mats.darkFrame, 0, y0, skyZ + skyD / 2 - curbT / 2, true));
    group.add(makeBox(skyW, curbH, curbT, mats.darkFrame, 0, y0, skyZ - skyD / 2 + curbT / 2, true));
    group.add(makeBox(curbT, curbH, skyD, mats.darkFrame, -skyW / 2 + curbT / 2, y0, skyZ, true));
    group.add(makeBox(curbT, curbH, skyD, mats.darkFrame, skyW / 2 - curbT / 2, y0, skyZ, true));
    // Soft glowing interior atrium well floor
    group.add(makeBox(skyW - 0.18, 0.02, skyD - 0.18, mats.screenGlow, 0, y0 + 0.025, skyZ));
    // Slanted pitched glass roof panes meeting at aluminum ridge beam
    const leftPane = makeBox(skyW - 0.12, 0.028, 0.72, mats.skylightGlass, 0, y0 + 0.25, skyZ - 0.31);
    leftPane.rotation.x = -0.34;
    group.add(leftPane);
    const rightPane = makeBox(skyW - 0.12, 0.028, 0.72, mats.skylightGlass, 0, y0 + 0.25, skyZ + 0.31);
    rightPane.rotation.x = 0.34;
    group.add(rightPane);
    // Crisp top ridge cap & slim structural glazing ribs
    group.add(makeBox(skyW - 0.04, 0.04, 0.055, mats.metalSteel, 0, y0 + 0.365, skyZ));
    for (let s = -1.2; s <= 1.21; s += 0.6) {
      const ribL = makeBox(0.032, 0.04, 0.74, mats.metalSteel, s, y0 + 0.255, skyZ - 0.31);
      ribL.rotation.x = -0.34;
      group.add(ribL);
      const ribR = makeBox(0.032, 0.04, 0.74, mats.metalSteel, s, y0 + 0.255, skyZ + 0.31);
      ribR.rotation.x = 0.34;
      group.add(ribR);
    }

    // HVAC Chiller Penthouse (North-West of central roof)
    const hvacA = createHvacUnit(mats, 0.95, 0.44, 0.7);
    hvacA.position.set(-0.98, y0 + 0.02, -1.35);
    group.add(hvacA);
    const hvacB = createHvacUnit(mats, 0.72, 0.36, 0.56);
    hvacB.position.set(0.35, y0 + 0.02, -1.42);
    group.add(hvacB);
    // Rooftop ductwork run
    group.add(makeBox(0.95, 0.14, 0.16, mats.metalSteel, -0.18, y0 + 0.06, -0.95));

    // Elevator Machine Room Penthouse (over North Core)
    group.add(makeBox(2.85, 0.74, 0.92, mats.concrete, 0, y0, ARCH.CORE_Z_CENTER, true));
    group.add(makeBox(2.92, 0.08, 0.98, mats.darkFrame, 0, y0 + 0.74, ARCH.CORE_Z_CENTER));
    group.add(makeBox(0.34, 0.56, 0.04, mats.doorWood, 1.0, y0, ARCH.CORE_Z_CENTER + 0.48));
    // Red aviation obstruction beacon on penthouse roof
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), mats.lightRed);
    beacon.position.set(1.22, y0 + 0.86, ARCH.CORE_Z_CENTER);
    group.add(beacon);

    addInteractiveRoomZones(group, floorId, y0, roomPickTargetsOrFallback(out), out.roomBorders, mats);
    return;
  }

  // Shared vertical circulation core for Ground–3F
  addVerticalCore(group, mats, y0);

  // ============================= GROUND FLOOR =============================
  if (floorId === 'ground') {
    // Wing-specific floor finishes (immediately communicates separate ED vs ER Main vs Lobby!)
    group.add(makeBox(ARCH.SPINE_W - 0.18, 0.02, ARCH.SPINE_D - 0.18, mats.floorTile, 0, y0, 0));
    group.add(makeBox(ARCH.WING_W - 0.08, 0.022, ARCH.WING_D - 0.18, mats.floorEd, -3.6, y0, ARCH.WING_Z_CENTER));
    group.add(makeBox(ARCH.WING_W - 0.08, 0.022, ARCH.WING_D - 0.18, mats.floorErMain, 3.6, y0, ARCH.WING_Z_CENTER));

    // Main Lobby Reception (Central South)
    const lobbyDesk = createNursingStation(mats, 1.65, 0.72, mats.wallAccentWood);
    lobbyDesk.position.set(0, y0 + 0.02, 0.92);
    group.add(lobbyDesk);
    const waitL = createWaitingChairs(mats, 4);
    waitL.position.set(-1.18, y0 + 0.02, 1.92);
    group.add(waitL);
    const waitR = createWaitingChairs(mats, 4);
    waitR.position.set(1.18, y0 + 0.02, 1.92);
    group.add(waitR);

    // Central ED Operations & Crash Cart Alcove
    const edOps = createNursingStation(mats, 1.15, 0.56, mats.canopyRed);
    edOps.position.set(-0.65, y0 + 0.02, -0.58);
    group.add(edOps);
    const cartG = createCrashCart(mats);
    cartG.position.set(0.32, y0 + 0.02, -0.62);
    group.add(cartG);

    // West Wing — EMERGENCY_ED (Ambulance entry + Triage + 4 Treatment Bays)
    wall(group, mats, -2.2, y0, -0.65, ARCH.INT_WALL_THK, 1.9, undefined, true); // Glass corridor entry
    wall(group, mats, -3.6, y0, 0.42, 2.55, ARCH.INT_WALL_THK, 0.52, true); // Triage divider
    // Triage desk + chairs
    const triageDesk = createConsultDesk(mats);
    triageDesk.position.set(-2.98, y0 + 0.02, 1.12);
    group.add(triageDesk);
    const triageWait = createWaitingChairs(mats, 3);
    triageWait.position.set(-4.18, y0 + 0.02, 1.18);
    group.add(triageWait);
    // 4 ED treatment bays (stretchers separated by low privacy dividers)
    for (let i = 0; i < 3; i++) {
      const bx = -4.45 + i * 0.85;
      const bed = createHospitalBed(mats, mats.blanketRose, i === 0);
      bed.position.set(bx, y0 + 0.02, -0.92);
      group.add(bed);
      if (i < 2) wall(group, mats, bx + 0.42, y0, -0.82, 0.035, 1.0, 0.48, true);
    }
    const edCart = createCrashCart(mats);
    edCart.position.set(-2.62, y0 + 0.02, -0.35);
    group.add(edCart);

    // East Wing — EMERGENCY (Main ER — strictly separate!)
    wall(group, mats, 2.2, y0, -0.65, ARCH.INT_WALL_THK, 1.9, undefined, true);
    wall(group, mats, 3.6, y0, 0.42, 2.55, ARCH.INT_WALL_THK, 0.52, false);
    // ER Main Resuscitation Room (South-East)
    const resusBed = createHospitalBed(mats, mats.blanketAmber, true);
    resusBed.position.set(3.25, y0 + 0.02, 1.05);
    group.add(resusBed);
    const resusBoom = createSurgicalBoomLight(mats);
    resusBoom.position.set(3.25, y0 + 0.02, 1.05);
    group.add(resusBoom);
    const resusCart = createCrashCart(mats);
    resusCart.position.set(4.15, y0 + 0.02, 1.15);
    group.add(resusCart);
    // 3 ER Main Acute Observation Bays (North-East)
    for (let i = 0; i < 3; i++) {
      const bx = 2.8 + i * 0.84;
      const bed = createHospitalBed(mats, mats.blanketAmber, i === 2);
      bed.position.set(bx, y0 + 0.02, -0.9);
      group.add(bed);
      if (i < 2) wall(group, mats, bx + 0.42, y0, -0.82, 0.035, 1.0, 0.48, true);
    }

    // Subtle status edge strips per separate department
    addDeptTrimStrip(group, 'EMERGENCY_ED', -3.6, y0 + ARCH.EXT_WALL_H + 0.04, 1.76, 2.7, 0.08, out.deptTrimBars);
    addDeptTrimStrip(group, 'EMERGENCY', 3.6, y0 + ARCH.EXT_WALL_H + 0.04, 1.76, 2.7, 0.08, out.deptTrimBars);
  }

  // ============================= 1ST FLOOR: TRAUMA =============================
  if (floorId === 'f1') {
    group.add(makeBox(ARCH.SPINE_W - 0.18, 0.02, ARCH.SPINE_D - 0.18, mats.floorCorridor, 0, y0, 0));
    group.add(makeBox(ARCH.WING_W - 0.08, 0.022, ARCH.WING_D - 0.18, mats.floorClinical, -3.6, y0, ARCH.WING_Z_CENTER));
    group.add(makeBox(ARCH.WING_W - 0.08, 0.022, ARCH.WING_D - 0.18, mats.floorTrauma, 3.6, y0, ARCH.WING_Z_CENTER));

    // Trauma Nursing Core (Central)
    const tDesk = createNursingStation(mats, 1.38, 0.62, mats.wallAccentTeal);
    tDesk.position.set(0, y0 + 0.02, -0.58);
    group.add(tDesk);

    // Pre-Op Holding Area (Central South — 3 holding stretchers)
    wall(group, mats, 0, y0, 0.68, 3.4, ARCH.INT_WALL_THK, 0.42, true);
    for (let i = 0; i < 3; i++) {
      const bed = createHospitalBed(mats, mats.blanketAmber, i === 1);
      bed.position.set(-1.18 + i * 1.18, y0 + 0.02, 1.55);
      group.add(bed);
    }

    // West Wing: CT & Diagnostic Imaging Suite + Orthopedics Casting Bay
    wall(group, mats, -3.6, y0, 0.34, 2.6, ARCH.INT_WALL_THK, 0.65, false);
    const ct = createCtScanner(mats);
    ct.position.set(-3.68, y0 + 0.02, -0.72);
    group.add(ct);
    const ctControl = createConsultDesk(mats);
    ctControl.position.set(-2.72, y0 + 0.02, -0.35);
    group.add(ctControl);

    // Orthopedics Bay (South-West)
    const orthoBed = createHospitalBed(mats, mats.blanketTeal, false);
    orthoBed.position.set(-3.9, y0 + 0.02, 1.05);
    group.add(orthoBed);
    const orthoDesk = createConsultDesk(mats);
    orthoDesk.position.set(-2.85, y0 + 0.02, 1.08);
    group.add(orthoDesk);

    // East Wing: Trauma Resuscitation Bay A & B (dual surgical boom lights + carts)
    wall(group, mats, 3.6, y0, 0.28, 2.6, ARCH.INT_WALL_THK, 0.6, true);
    const traumaBedA = createHospitalBed(mats, mats.blanketAmber, true);
    traumaBedA.position.set(3.55, y0 + 0.02, -0.74);
    group.add(traumaBedA);
    const boomA = createSurgicalBoomLight(mats);
    boomA.position.set(3.55, y0 + 0.02, -0.74);
    group.add(boomA);
    const cartA = createCrashCart(mats);
    cartA.position.set(4.42, y0 + 0.02, -0.78);
    group.add(cartA);

    const traumaBedB = createHospitalBed(mats, mats.blanketAmber, true);
    traumaBedB.position.set(3.55, y0 + 0.02, 1.02);
    group.add(traumaBedB);
    const boomB = createSurgicalBoomLight(mats);
    boomB.position.set(3.55, y0 + 0.02, 1.02);
    group.add(boomB);

    addDeptTrimStrip(group, 'TRAUMA', 0, y0 + ARCH.EXT_WALL_H + 0.04, 2.56, 4.2, 0.08, out.deptTrimBars);
  }

  // ============================= 2ND FLOOR: ICU =============================
  if (floorId === 'f2') {
    group.add(makeBox(ARCH.SPINE_W - 0.18, 0.02, ARCH.SPINE_D - 0.18, mats.floorCorridor, 0, y0, 0));
    group.add(makeBox(ARCH.WING_W - 0.08, 0.022, ARCH.WING_D - 0.18, mats.floorIcu, -3.6, y0, ARCH.WING_Z_CENTER));
    group.add(makeBox(ARCH.WING_W - 0.08, 0.022, ARCH.WING_D - 0.18, mats.floorIcu, 3.6, y0, ARCH.WING_Z_CENTER));

    // Central 360-degree glass-enclosed ICU Nursing Station (iconic critical care layout!)
    const icuHub = createNursingStation(mats, 1.75, 1.0, mats.wallAccentTeal);
    icuHub.position.set(0, y0 + 0.02, 0.12);
    group.add(icuHub);
    wall(group, mats, 0, y0, -0.68, 2.15, 0.04, 0.56, true);
    wall(group, mats, -1.08, y0, 0.12, 0.04, 1.6, 0.56, true);
    wall(group, mats, 1.08, y0, 0.12, 0.04, 1.6, 0.56, true);

    // Controlled-access entry glass barrier near lift lobby
    wall(group, mats, -0.78, y0, -1.45, 1.25, 0.05, 0.72, true);
    wall(group, mats, 0.78, y0, -1.45, 1.25, 0.05, 0.72, true);

    // ICU Pod A (West — 3 glass-partitioned cubicles w/ bed, ventilator & monitor)
    for (let i = 0; i < 3; i++) {
      const pz = -0.95 + i * 1.05;
      const bed = createHospitalBed(mats, mats.blanketTeal, true);
      bed.rotation.y = Math.PI / 2;
      bed.position.set(-4.08, y0 + 0.02, pz);
      group.add(bed);
      const vent = createVentilatorUnit(mats);
      vent.position.set(-4.22, y0 + 0.02, pz + 0.34);
      group.add(vent);
      if (i < 2) wall(group, mats, -3.72, y0, pz + 0.52, 2.25, 0.04, 0.56, true);
    }

    // ICU Pod B (East — symmetrical 3 glass cubicles)
    for (let i = 0; i < 3; i++) {
      const pz = -0.95 + i * 1.05;
      const bed = createHospitalBed(mats, mats.blanketTeal, true);
      bed.rotation.y = -Math.PI / 2;
      bed.position.set(4.08, y0 + 0.02, pz);
      group.add(bed);
      const vent = createVentilatorUnit(mats);
      vent.position.set(4.22, y0 + 0.02, pz + 0.34);
      group.add(vent);
      if (i < 2) wall(group, mats, 3.72, y0, pz + 0.52, 2.25, 0.04, 0.56, true);
    }

    // Negative-pressure Isolation Suite + Anteroom (South-West spine)
    wall(group, mats, -0.05, y0, 1.85, 0.06, 1.25, 0.65, false);
    wall(group, mats, -1.08, y0, 1.22, 2.0, 0.05, 0.65, true);
    const isoBed = createHospitalBed(mats, mats.blanketAmber, true);
    isoBed.position.set(-1.35, y0 + 0.02, 1.85);
    group.add(isoBed);
    // Clean Utility & Med Room (South-East spine)
    wall(group, mats, 1.08, y0, 1.22, 2.0, 0.05, 0.65, false);
    group.add(makeBox(1.25, 0.42, 0.28, mats.equipWhite, 1.2, y0 + 0.02, 2.22));
    const icuCart = createCrashCart(mats);
    icuCart.position.set(0.55, y0 + 0.02, 1.78);
    group.add(icuCart);

    addDeptTrimStrip(group, 'ICU', 0, y0 + ARCH.EXT_WALL_H + 0.04, 2.56, 4.2, 0.08, out.deptTrimBars);
  }

  // ============================= 3RD FLOOR: CARDIOLOGY =============================
  if (floorId === 'f3') {
    group.add(makeBox(ARCH.SPINE_W - 0.18, 0.02, ARCH.SPINE_D - 0.18, mats.floorTile, 0, y0, 0));
    group.add(makeBox(ARCH.WING_W - 0.08, 0.022, ARCH.WING_D - 0.18, mats.floorCardio, -3.6, y0, ARCH.WING_Z_CENTER));
    group.add(makeBox(ARCH.WING_W - 0.08, 0.022, ARCH.WING_D - 0.18, mats.floorCardio, 3.6, y0, ARCH.WING_Z_CENTER));

    // Central Nursing Core
    const cDesk = createNursingStation(mats, 1.38, 0.62, mats.wallAccentTeal);
    cDesk.position.set(0, y0 + 0.02, -0.62);
    group.add(cDesk);

    // Acoustic Wood Slat Feature Wall + Daylit Recovery Lounge (under Rooftop Skylight!)
    wall(group, mats, 0, y0, 0.56, 2.2, 0.08, 0.58, false);
    group.add(makeBox(2.2, 0.56, 0.1, mats.wallAccentWood, 0, y0 + 0.02, 0.62));
    const recA = createWaitingChairs(mats, 4);
    recA.position.set(-0.98, y0 + 0.02, 1.62);
    group.add(recA);
    const recB = createWaitingChairs(mats, 4);
    recB.position.set(0.98, y0 + 0.02, 1.62);
    group.add(recB);

    // West Wing: Cath Lab A (C-arm angiography gantry!) + Lead-Glass Control Room
    wall(group, mats, -3.6, y0, 0.34, 2.6, ARCH.INT_WALL_THK, 0.62, true);
    const cArm = createCArmGantry(mats);
    cArm.position.set(-3.62, y0 + 0.02, -0.68);
    group.add(cArm);
    const cBoom = createSurgicalBoomLight(mats);
    cBoom.position.set(-3.55, y0 + 0.02, -0.55);
    group.add(cBoom);

    // Control Room consoles facing glass wall into Cath Lab
    const ctrlDesk = createNursingStation(mats, 1.45, 0.55, mats.darkFrame);
    ctrlDesk.position.set(-3.62, y0 + 0.02, 0.96);
    group.add(ctrlDesk);

    // East Wing: Cardiac Telemetry Step-Down (3 beds) + Echo / Consult Room
    wall(group, mats, 3.6, y0, 0.48, 2.6, ARCH.INT_WALL_THK, 0.58, false);
    for (let i = 0; i < 3; i++) {
      const bx = 2.78 + i * 0.84;
      const bed = createHospitalBed(mats, mats.blanketBlue, i === 0);
      bed.position.set(bx, y0 + 0.02, -0.78);
      group.add(bed);
      if (i < 2) wall(group, mats, bx + 0.42, y0, -0.72, 0.035, 0.96, 0.48, true);
    }
    const echoDesk = createConsultDesk(mats);
    echoDesk.position.set(2.95, y0 + 0.02, 1.12);
    group.add(echoDesk);
    const echoBed = createHospitalBed(mats, mats.blanketBlue, false);
    echoBed.rotation.y = Math.PI / 2;
    echoBed.position.set(4.15, y0 + 0.02, 1.1);
    group.add(echoBed);

    addDeptTrimStrip(group, 'CARDIOLOGY', 0, y0 + ARCH.EXT_WALL_H + 0.04, 2.56, 4.2, 0.08, out.deptTrimBars);
  }

  addInteractiveRoomZones(group, floorId, y0, out.roomPickMeshes, out.roomBorders, mats);
}

function roomPickTargetsOrFallback(out: FloorBuildResult): THREE.Mesh[] {
  return out.roomPickMeshes;
}

export function getRoomSpecPosition(room: HospitalRoomSpec, floorY: number): THREE.Vector3 {
  return new THREE.Vector3(room.bounds.x, floorY + ARCH.SLAB_THK + 0.25, room.bounds.z);
}
