import * as THREE from 'three';
import { ARCH, type HospitalFloorId } from './floorConfig';
import { makeBox } from './furniture';
import type { HospitalMaterials } from './materials';

/**
 * Adds a realistic facade wall panel with recessed glazed curtain windows & aluminum mullions.
 * Oriented along X axis by default (rotate group for Z-facing walls).
 */
function createCurtainWallSegment(
  length: number,
  height: number,
  mats: HospitalMaterials,
  opts?: { bays?: number; solidRatio?: number }
): THREE.Group {
  const g = new THREE.Group();
  const bays = opts?.bays ?? Math.max(2, Math.round(length / 0.9));
  const bayW = length / bays;
  const spandrelH = 0.24;
  const headerH = 0.14;
  const winH = Math.max(0.28, height - spandrelH - headerH);

  // Solid architectural spandrel (lower wall) + upper lintel beam
  g.add(makeBox(length, spandrelH, ARCH.WALL_THK, mats.concrete, 0, 0, 0, true));
  g.add(makeBox(length, headerH, ARCH.WALL_THK, mats.concrete, 0, spandrelH + winH, 0, true));
  // Thin architectural drip sill trim
  g.add(makeBox(length + 0.02, 0.03, ARCH.WALL_THK + 0.04, mats.concreteTrim, 0, spandrelH - 0.015, 0));

  // Recessed tinted glass ribbon
  g.add(makeBox(length - 0.08, winH, 0.025, mats.glassFacade, 0, spandrelH, -0.01));

  // Vertical concrete pilasters & slim mullions between window bays
  for (let i = 0; i <= bays; i++) {
    const x = -length / 2 + i * bayW;
    const isEnd = i === 0 || i === bays;
    g.add(
      makeBox(
        isEnd ? 0.14 : 0.045,
        height,
        isEnd ? ARCH.WALL_THK + 0.03 : 0.06,
        isEnd ? mats.concrete : mats.darkFrame,
        x,
        0,
        0,
        isEnd
      )
    );
  }
  return g;
}

/**
 * Builds the coherent architectural exterior shell belonging to ONE floor level.
 * Placed inside that floor's Group so upper shells lift cleanly away during Floor Exploration.
 */
export function buildFloorExteriorShell(
  floorId: HospitalFloorId,
  mats: HospitalMaterials
): THREE.Group {
  const g = new THREE.Group();
  g.name = `exterior-${floorId}`;
  const y0 = ARCH.SLAB_THK;
  const h = ARCH.EXT_WALL_H;

  if (floorId === 'rooftop') {
    // Low architectural concrete parapet perimeter around cross footprint
    const pH = 0.24;
    const pT = 0.11;
    // Spine N/S parapets
    g.add(makeBox(ARCH.SPINE_W, pH, pT, mats.parapet, 0, y0, ARCH.SPINE_D / 2 - pT / 2, true));
    g.add(makeBox(ARCH.SPINE_W, pH, pT, mats.parapet, 0, y0, -ARCH.SPINE_D / 2 + pT / 2, true));
    // Spine stub E/W parapets outside wings
    for (const side of [-1, 1]) {
      g.add(makeBox(pT, pH, 0.85, mats.parapet, side * (ARCH.SPINE_W / 2 - pT / 2), y0, 2.2, true));
      g.add(makeBox(pT, pH, 1.0, mats.parapet, side * (ARCH.SPINE_W / 2 - pT / 2), y0, -2.1, true));
    }
    // West & East wing parapets
    for (const side of [-1, 1]) {
      const wx = side * (ARCH.SPINE_W / 2 + ARCH.WING_W / 2);
      g.add(makeBox(ARCH.WING_W, pH, pT, mats.parapet, wx, y0, ARCH.WING_Z_CENTER + ARCH.WING_D / 2 - pT / 2, true));
      g.add(makeBox(ARCH.WING_W, pH, pT, mats.parapet, wx, y0, ARCH.WING_Z_CENTER - ARCH.WING_D / 2 + pT / 2, true));
      g.add(makeBox(pT, pH, ARCH.WING_D, mats.parapet, side * (ARCH.SPINE_W / 2 + ARCH.WING_W - pT / 2), y0, ARCH.WING_Z_CENTER, true));
    }
    // Aluminum coping cap along key faces
    g.add(makeBox(ARCH.SPINE_W + 0.04, 0.035, pT + 0.04, mats.metalSteel, 0, y0 + pH, ARCH.SPINE_D / 2 - pT / 2));
    return g;
  }

  // ---- Central Spine South facade (with grand glazed atrium on Ground & upper floors) ----
  const southAtrium = createCurtainWallSegment(ARCH.SPINE_W, h, mats, { bays: 5 });
  southAtrium.position.set(0, y0, ARCH.SPINE_D / 2 - ARCH.WALL_THK / 2);
  g.add(southAtrium);

  // Side stub returns of central spine (north & south of East/West wings)
  for (const side of [-1, 1]) {
    const segS = createCurtainWallSegment(0.84, h, mats, { bays: 1 });
    segS.rotation.y = Math.PI / 2;
    segS.position.set(side * (ARCH.SPINE_W / 2 - ARCH.WALL_THK / 2), y0, 2.2);
    g.add(segS);

    const segN = createCurtainWallSegment(1.02, h, mats, { bays: 1 });
    segN.rotation.y = Math.PI / 2;
    segN.position.set(side * (ARCH.SPINE_W / 2 - ARCH.WALL_THK / 2), y0, -2.1);
    g.add(segN);
  }

  // ---- West Wing & East Wing outer facades ----
  for (const side of [-1, 1]) {
    const wingCenterX = side * (ARCH.SPINE_W / 2 + ARCH.WING_W / 2);
    // South face of wing
    const wSouth = createCurtainWallSegment(ARCH.WING_W, h, mats, { bays: 3 });
    wSouth.position.set(wingCenterX, y0, ARCH.WING_Z_CENTER + ARCH.WING_D / 2 - ARCH.WALL_THK / 2);
    g.add(wSouth);

    // North face of wing
    const wNorth = createCurtainWallSegment(ARCH.WING_W, h, mats, { bays: 3 });
    wNorth.position.set(wingCenterX, y0, ARCH.WING_Z_CENTER - ARCH.WING_D / 2 + ARCH.WALL_THK / 2);
    g.add(wNorth);

    // Outer end wall of wing (East/West gable)
    const wEnd = createCurtainWallSegment(ARCH.WING_D, h, mats, { bays: 3 });
    wEnd.rotation.y = Math.PI / 2;
    wEnd.position.set(side * (ARCH.SPINE_W / 2 + ARCH.WING_W - ARCH.WALL_THK / 2), y0, ARCH.WING_Z_CENTER);
    g.add(wEnd);
  }

  // ---- North Lift & Stairwell Vertical Core Cladding ----
  g.add(makeBox(ARCH.CORE_W, h, ARCH.WALL_THK, mats.concrete, 0, y0, ARCH.CORE_Z_CENTER - ARCH.CORE_D / 2 + ARCH.WALL_THK / 2, true));
  for (const side of [-1, 1]) {
    g.add(makeBox(ARCH.WALL_THK, h, ARCH.CORE_D, mats.concrete, side * (ARCH.CORE_W / 2 - ARCH.WALL_THK / 2), y0, ARCH.CORE_Z_CENTER, true));
  }
  // Vertical smoked-glass stair ribbon on north elevation
  g.add(makeBox(0.55, h - 0.16, 0.04, mats.glassFacade, -0.85, y0 + 0.08, ARCH.CORE_Z_CENTER - ARCH.CORE_D / 2 - 0.01));

  // Flanking spine north walls outside core
  for (const side of [-1, 1]) {
    const flank = createCurtainWallSegment(0.72, h, mats, { bays: 1 });
    flank.position.set(side * 1.85, y0, -ARCH.SPINE_D / 2 + ARCH.WALL_THK / 2);
    g.add(flank);
  }

  // ---- Floor-Specific Architectural Canopies & Signage ----
  if (floorId === 'ground') {
    // 1. Main Entrance Portico Canopy (Central South)
    g.add(makeBox(2.9, 0.08, 1.15, mats.darkFrame, 0, y0 + 0.72, ARCH.SPINE_D / 2 + 0.56, true));
    g.add(makeBox(2.74, 0.03, 1.0, mats.skylightGlass, 0, y0 + 0.8, ARCH.SPINE_D / 2 + 0.56));
    g.add(makeBox(2.92, 0.055, 0.06, mats.canopyTeal, 0, y0 + 0.74, ARCH.SPINE_D / 2 + 1.14));
    for (const cx of [-1.25, 1.25]) {
      const col = new THREE.Mesh(
        new THREE.CylinderGeometry(0.05, 0.05, 0.72, 12),
        mats.metalSteel
      );
      col.position.set(cx, y0 + 0.36, ARCH.SPINE_D / 2 + 1.02);
      col.castShadow = true;
      g.add(col);
    }
    // Crisp "MAIN ENTRANCE" fascia sign
    const mainSign = new THREE.Mesh(
      new THREE.PlaneGeometry(1.85, 0.28),
      mats.createSignMaterial('MAIN ENTRANCE', {
        bg: '#08323e',
        fg: '#eaf9fc',
        accent: '#00d5a8',
        width: 512,
        height: 84,
        fontSize: 38,
      })
    );
    mainSign.position.set(0, y0 + 0.88, ARCH.SPINE_D / 2 + 1.14);
    g.add(mainSign);

    // 2. Dedicated Emergency Entrance Canopy (West Wing — EMERGENCY_ED)
    const ex = -3.6;
    g.add(makeBox(2.45, 0.1, 1.25, mats.canopyRed, ex, y0 + 0.68, ARCH.WING_Z_CENTER + ARCH.WING_D / 2 + 0.62, true));
    g.add(makeBox(2.5, 0.035, 0.08, mats.equipWhite, ex, y0 + 0.78, ARCH.WING_Z_CENTER + ARCH.WING_D / 2 + 1.22));
    for (const px of [-4.68, -2.52]) {
      const col = new THREE.Mesh(
        new THREE.CylinderGeometry(0.05, 0.05, 0.68, 12),
        mats.metalSteel
      );
      col.position.set(px, y0 + 0.34, ARCH.WING_Z_CENTER + ARCH.WING_D / 2 + 1.1);
      col.castShadow = true;
      g.add(col);
    }
    // Crisp "EMERGENCY · ED" fascia sign
    const edSign = new THREE.Mesh(
      new THREE.PlaneGeometry(2.0, 0.3),
      mats.createSignMaterial('EMERGENCY · ED', {
        bg: '#7d1624',
        fg: '#ffffff',
        accent: '#ff8a98',
        sub: 'AMBULANCE ENTRANCE',
        width: 512,
        height: 96,
        fontSize: 38,
      })
    );
    edSign.position.set(ex, y0 + 0.86, ARCH.WING_Z_CENTER + ARCH.WING_D / 2 + 1.26);
    g.add(edSign);

    // East Wing "ER MAIN" subtle facade plaque (keeps EMERGENCY visually distinct!)
    const erSign = new THREE.Mesh(
      new THREE.PlaneGeometry(1.55, 0.24),
      mats.createSignMaterial('ER MAIN', {
        bg: '#4e2711',
        fg: '#ffedd5',
        accent: '#ff964a',
        width: 384,
        height: 76,
        fontSize: 38,
      })
    );
    erSign.position.set(3.6, y0 + 0.86, ARCH.WING_Z_CENTER + ARCH.WING_D / 2 + 0.02);
    g.add(erSign);
  }

  // Main upper facade identity signage on 3rd floor south atrium
  if (floorId === 'f3') {
    const heroSign = new THREE.Mesh(
      new THREE.PlaneGeometry(2.85, 0.42),
      mats.createSignMaterial('NORTHGATE GENERAL', {
        bg: '#072235',
        fg: '#f1f9fc',
        accent: '#27e8f2',
        sub: 'REGIONAL MEDICAL CENTRE',
        width: 640,
        height: 112,
        fontSize: 40,
      })
    );
    heroSign.position.set(0, y0 + h + 0.16, ARCH.SPINE_D / 2 + 0.04);
    g.add(heroSign);
  }

  return g;
}
