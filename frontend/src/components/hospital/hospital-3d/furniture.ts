import * as THREE from 'three';
import type { HospitalMaterials } from './materials';

/** Small geometric helper to place a box resting at base Y. */
export function makeBox(
  w: number,
  h: number,
  d: number,
  mat: THREE.Material,
  x: number,
  yBase: number,
  z: number,
  castShadow = false
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, yBase + h / 2, z);
  m.castShadow = castShadow;
  m.receiveShadow = true;
  return m;
}

/** Articulated hospital bed with headboard, mattress, pillow, blanket, and side rails. */
export function createHospitalBed(
  mats: HospitalMaterials,
  blanketMat: THREE.Material,
  withMonitor = false
): THREE.Group {
  const g = new THREE.Group();
  // Frame base & wheels
  g.add(makeBox(0.38, 0.04, 0.72, mats.bedFrame, 0, 0.06, 0, true));
  for (const lx of [-0.15, 0.15]) {
    for (const lz of [-0.28, 0.28]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.06, 8), mats.metalSteel);
      leg.position.set(lx, 0.03, lz);
      g.add(leg);
    }
  }
  // Headboard & footboard
  g.add(makeBox(0.4, 0.22, 0.035, mats.wallAccentTeal, 0, 0.08, -0.36));
  g.add(makeBox(0.38, 0.13, 0.025, mats.bedFrame, 0, 0.08, 0.36));
  // Mattress
  g.add(makeBox(0.35, 0.065, 0.68, mats.mattress, 0, 0.1, 0));
  // Pillow
  g.add(makeBox(0.24, 0.035, 0.14, mats.pillow, 0, 0.165, -0.23));
  // Blanket
  g.add(makeBox(0.355, 0.045, 0.42, blanketMat, 0, 0.155, 0.11));
  // Side rails
  g.add(makeBox(0.016, 0.06, 0.34, mats.metalSteel, -0.18, 0.15, -0.06));
  g.add(makeBox(0.016, 0.06, 0.34, mats.metalSteel, 0.18, 0.15, -0.06));

  if (withMonitor) {
    // Static bedside monitor stand (illustrative equipment, no fake live telemetry)
    const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.02, 0.44, 8), mats.metalSteel);
    stand.position.set(0.28, 0.22, -0.24);
    g.add(stand);
    g.add(makeBox(0.16, 0.12, 0.03, mats.equipDark, 0.28, 0.38, -0.24));
    g.add(makeBox(0.13, 0.085, 0.01, mats.screenGlow, 0.28, 0.398, -0.222));
    // IV pole
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.56, 6), mats.metalSteel);
    pole.position.set(-0.27, 0.28, -0.22);
    g.add(pole);
    g.add(makeBox(0.08, 0.015, 0.015, mats.metalSteel, -0.27, 0.55, -0.22));
  }
  return g;
}

/** Static ventilator tower beside ICU beds. */
export function createVentilatorUnit(mats: HospitalMaterials): THREE.Group {
  const g = new THREE.Group();
  g.add(makeBox(0.18, 0.04, 0.18, mats.equipDark, 0, 0, 0));
  g.add(makeBox(0.12, 0.3, 0.12, mats.equipWhite, 0, 0.04, 0));
  g.add(makeBox(0.14, 0.11, 0.04, mats.equipDark, 0, 0.34, 0.01));
  g.add(makeBox(0.11, 0.08, 0.01, mats.screenGlow, 0, 0.355, 0.032));
  return g;
}

/** Overhead surgical boom light pair for Trauma & Cath Lab. */
export function createSurgicalBoomLight(mats: HospitalMaterials): THREE.Group {
  const g = new THREE.Group();
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.22, 8), mats.metalSteel);
  stem.position.set(0, 0.68, 0);
  g.add(stem);
  const arm = makeBox(0.42, 0.025, 0.035, mats.equipWhite, 0, 0.58, 0);
  g.add(arm);
  for (const ax of [-0.18, 0.18]) {
    const head = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.04, 16), mats.surgicalLight);
    head.position.set(ax, 0.54, 0);
    g.add(head);
  }
  return g;
}

/** Recognizable CT Scanner gantry ring with motorized couch. */
export function createCtScanner(mats: HospitalMaterials): THREE.Group {
  const g = new THREE.Group();
  // Gantry plinth + outer torus-like ring
  g.add(makeBox(0.86, 0.18, 0.38, mats.equipWhite, 0, 0, -0.18, true));
  const gantry = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.14, 12, 28), mats.equipWhite);
  gantry.position.set(0, 0.42, -0.18);
  g.add(gantry);
  // Inner bore ring highlight
  const bore = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.02, 8, 24), mats.wallAccentTeal);
  bore.position.set(0, 0.42, -0.05);
  g.add(bore);
  // Patient couch sliding into gantry
  g.add(makeBox(0.24, 0.2, 0.46, mats.equipDark, 0, 0, 0.32));
  g.add(makeBox(0.26, 0.04, 0.72, mats.mattress, 0, 0.2, 0.18));
  return g;
}

/** C-Arm Angiography Gantry for Cardiology Cath Lab. */
export function createCArmGantry(mats: HospitalMaterials): THREE.Group {
  const g = new THREE.Group();
  // Pedestal base
  g.add(makeBox(0.36, 0.08, 0.42, mats.equipWhite, -0.32, 0, -0.1));
  g.add(makeBox(0.14, 0.54, 0.16, mats.equipWhite, -0.38, 0.08, -0.1));
  // Curved C-arm arc
  const arc = new THREE.Mesh(
    new THREE.TorusGeometry(0.36, 0.045, 10, 24, Math.PI * 1.15),
    mats.equipWhite
  );
  arc.position.set(-0.04, 0.42, -0.1);
  arc.rotation.z = -Math.PI * 0.55;
  g.add(arc);
  // Detector head
  g.add(makeBox(0.18, 0.06, 0.18, mats.equipDark, -0.04, 0.7, -0.1));
  // Procedure table
  g.add(makeBox(0.22, 0.22, 0.34, mats.equipDark, 0.08, 0, 0.1));
  g.add(makeBox(0.28, 0.045, 0.85, mats.mattress, 0.08, 0.22, 0.1));
  // Dual hanging monitor rack
  g.add(makeBox(0.32, 0.14, 0.03, mats.equipDark, 0.38, 0.48, -0.25));
  g.add(makeBox(0.28, 0.1, 0.01, mats.screenGlow, 0.38, 0.5, -0.232));
  return g;
}

/** Curved or L-shaped nursing station / reception counter with static monitor screens. */
export function createNursingStation(
  mats: HospitalMaterials,
  w = 1.4,
  d = 0.7,
  accentMat?: THREE.Material
): THREE.Group {
  const g = new THREE.Group();
  const frontMat = accentMat ?? mats.wallAccentTeal;
  // Counter base
  g.add(makeBox(w, 0.26, 0.14, frontMat, 0, 0, d / 2 - 0.07, true));
  g.add(makeBox(w, 0.04, 0.24, mats.deskTop, 0, 0.26, d / 2 - 0.12));
  // Side returns
  g.add(makeBox(0.14, 0.26, d - 0.14, frontMat, -w / 2 + 0.07, 0, -0.07, true));
  g.add(makeBox(0.14, 0.26, d - 0.14, frontMat, w / 2 - 0.07, 0, -0.07, true));
  g.add(makeBox(0.22, 0.04, d - 0.12, mats.deskTop, -w / 2 + 0.11, 0.26, -0.06));
  g.add(makeBox(0.22, 0.04, d - 0.12, mats.deskTop, w / 2 - 0.11, 0.26, -0.06));
  // Static workstation monitors
  const count = w > 1.2 ? 3 : 2;
  for (let i = 0; i < count; i++) {
    const mx = ((i - (count - 1) / 2) * w) / (count + 0.6);
    g.add(makeBox(0.16, 0.11, 0.025, mats.equipDark, mx, 0.3, d / 2 - 0.12));
    g.add(makeBox(0.135, 0.08, 0.01, mats.screenGlow, mx, 0.315, d / 2 - 0.105));
    // Clinician stool
    const stool = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.03, 12), mats.chairFabric);
    stool.position.set(mx, 0.16, -0.05);
    g.add(stool);
  }
  return g;
}

/** Waiting room row of chairs. */
export function createWaitingChairs(mats: HospitalMaterials, count = 4): THREE.Group {
  const g = new THREE.Group();
  const spacing = 0.24;
  const totalW = (count - 1) * spacing;
  // Support rail
  g.add(makeBox(totalW + 0.14, 0.03, 0.04, mats.metalSteel, 0, 0.09, 0));
  for (let i = 0; i < count; i++) {
    const cx = -totalW / 2 + i * spacing;
    g.add(makeBox(0.18, 0.04, 0.18, mats.chairFabric, cx, 0.11, 0));
    g.add(makeBox(0.18, 0.14, 0.035, mats.chairFabric, cx, 0.14, -0.08));
  }
  return g;
}

/** Clinical exam desk with chair & monitor. */
export function createConsultDesk(mats: HospitalMaterials): THREE.Group {
  const g = new THREE.Group();
  g.add(makeBox(0.68, 0.24, 0.36, mats.woodDesk, 0, 0, 0));
  g.add(makeBox(0.72, 0.03, 0.4, mats.deskTop, 0, 0.24, 0));
  g.add(makeBox(0.16, 0.11, 0.02, mats.equipDark, -0.1, 0.27, -0.05));
  g.add(makeBox(0.13, 0.08, 0.01, mats.screenGlow, -0.1, 0.285, -0.035));
  g.add(makeBox(0.18, 0.16, 0.18, mats.chairFabric, 0, 0, -0.28));
  return g;
}

/** Red emergency crash cart / procedure trolley. */
export function createCrashCart(mats: HospitalMaterials): THREE.Group {
  const g = new THREE.Group();
  g.add(makeBox(0.24, 0.26, 0.18, mats.crashCartRed, 0, 0.03, 0));
  g.add(makeBox(0.25, 0.025, 0.19, mats.equipWhite, 0, 0.29, 0));
  g.add(makeBox(0.12, 0.09, 0.08, mats.equipDark, 0, 0.315, 0));
  return g;
}

/** Small rooftop HVAC chiller box with spinning-style fan grilles (static for clean accuracy). */
export function createHvacUnit(mats: HospitalMaterials, w = 0.85, h = 0.42, d = 0.65): THREE.Group {
  const g = new THREE.Group();
  g.add(makeBox(w, h, d, mats.hvacBody, 0, 0, 0, true));
  const fanCount = w > 0.7 ? 2 : 1;
  for (let i = 0; i < fanCount; i++) {
    const fx = fanCount === 2 ? (i === 0 ? -w * 0.23 : w * 0.23) : 0;
    const shroud = new THREE.Mesh(
      new THREE.CylinderGeometry(0.15, 0.16, 0.06, 16),
      mats.darkFrame
    );
    shroud.position.set(fx, h + 0.03, 0);
    g.add(shroud);
    const fanDisc = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.12, 0.02, 12),
      mats.equipDark
    );
    fanDisc.position.set(fx, h + 0.06, 0);
    g.add(fanDisc);
  }
  return g;
}
