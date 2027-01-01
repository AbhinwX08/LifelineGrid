import * as THREE from 'three';
import { makeBox } from '../furniture';
import type { HospitalMaterials } from '../materials';
import {
  createArchitecturalTree,
  createBollardLight,
  createHelipadPad,
  createParkedAmbulance,
  createRibbonFacade,
  createSignBoard,
  createSimpleMat,
  createSiteBase,
  type Facility3DBuildResult,
} from './archHelpers';

/**
 * HOSP-EAST-04 — Eastvale Trauma Institute
 * Bold contemporary trauma center defined by cantilevered upper clinical volume, angled
 * structural concrete exoskeleton ribs, elevated drive-through crimson ambulance bay,
 * and dedicated elevated H-helipad pedestal wing.
 */
export function buildEastvaleModel(mats: HospitalMaterials): Facility3DBuildResult {
  const group = new THREE.Group();
  group.name = 'arch-eastvale';

  const charcoal = createSimpleMat(0x2d3748, { roughness: 0.45, metalness: 0.38 });
  const rawConcrete = createSimpleMat(0xb8c0cc, { roughness: 0.65, metalness: 0.1 });
  const armorGlass = createSimpleMat(0x36647a, { roughness: 0.18, metalness: 0.55, transparent: true, opacity: 0.88 });
  const crimsonMat = createSimpleMat(0xb91c1c, { roughness: 0.35, metalness: 0.25 });
  const redBeacon = new THREE.MeshBasicMaterial({ color: 0xff4d61 });

  group.add(createSiteBase(mats, 15.6, 12.2, 0x1e3836));
  // Heavy-duty dual-lane ambulance express apron
  group.add(makeBox(14.8, 0.04, 2.4, mats.asphalt, 0, -0.005, 4.3));
  group.add(makeBox(12.2, 0.06, 8.2, mats.sidewalk, 0, 0.0, -0.2));

  // Core Vertical Trauma Block (dark sculptural charcoal + concrete)
  const core = createRibbonFacade(5.6, 4.0, 3.6, rawConcrete, armorGlass, charcoal, 4, 6);
  core.position.set(-1.3, 0.06, -0.9);
  group.add(core);

  // Dramatic Cantilevered Upper Trauma Wing projecting forward over the drop-off apron
  const cantilever = createRibbonFacade(7.8, 1.55, 2.9, charcoal, armorGlass, rawConcrete, 2, 8);
  cantilever.position.set(0.2, 2.55, 1.15);
  group.add(cantilever);
  group.add(makeBox(8.0, 0.14, 3.1, rawConcrete, 0.2, 4.1, 1.15, true));
  // High-contrast crimson stripe accent beneath cantilever
  group.add(makeBox(7.9, 0.11, 0.09, crimsonMat, 0.2, 2.52, 2.66));

  // Angled Structural Exoskeleton Buttress Ribs supporting the cantilever
  for (const rx of [-3.3, -1.2, 0.9, 3.0]) {
    const rib = makeBox(0.22, 2.95, 0.42, rawConcrete, rx, 0.0, 2.35, true);
    rib.rotation.x = -0.24;
    group.add(rib);
  }

  // Dedicated Elevated Trauma Helipad Pedestal Tower (East)
  group.add(makeBox(2.4, 3.85, 2.4, charcoal, 4.3, 0.06, -1.1, true));
  group.add(makeBox(2.75, 0.24, 2.75, rawConcrete, 4.3, 3.91, -1.1, true));
  const heli = createHelipadPad(mats, 1.25);
  heli.position.set(4.3, 4.15, -1.1);
  group.add(heli);
  // Subtle red perimeter safety beacons around helipad
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 8), redBeacon);
    beacon.position.set(4.3 + Math.cos(a) * 1.18, 4.28, -1.1 + Math.sin(a) * 1.18);
    group.add(beacon);
  }

  // Drive-through Ambulance Receiving Port-Cochere
  group.add(makeBox(4.0, 0.16, 2.0, crimsonMat, 1.2, 1.22, 3.15, true));
  group.add(makeBox(4.08, 0.04, 0.08, mats.equipWhite, 1.2, 1.38, 4.14));
  const edSign = createSignBoard(mats, 'TRAUMA · AMBULANCE', 3.1, 0.42, {
    bg: '#7f1d1d',
    fg: '#ffffff',
    accent: '#fca5a5',
    sub: 'PRIORITY RECEIVING BAY',
    fontSize: 36,
  });
  edSign.position.set(1.2, 1.44, 4.22);
  group.add(edSign);

  const amb = createParkedAmbulance(mats);
  amb.position.set(1.2, 0.02, 3.55);
  amb.rotation.y = Math.PI / 2;
  group.add(amb);

  // Bold cantilevered roof signage
  const heroSign = createSignBoard(mats, 'EASTVALE TRAUMA', 3.8, 0.54, {
    bg: '#1e293b',
    fg: '#f8fafc',
    accent: '#ff4d61',
    sub: 'INSTITUTE',
    fontSize: 40,
  });
  heroSign.position.set(0.2, 3.75, 2.74);
  group.add(heroSign);

  // Sparse angular cypress landscaping appropriate for high-acuity trauma campus
  for (const [tx, tz, sc] of [
    [-6.1, 2.2, 1.05],
    [-6.1, -1.6, 1.15],
    [6.1, 1.9, 0.95],
    [6.0, -2.5, 1.05],
  ] as const) {
    const t = createArchitecturalTree(mats, { style: 'cypress', scale: sc, foliageColor: 0x204d43 });
    t.position.set(tx, 0, tz);
    group.add(t);
  }
  for (const bx of [-2.4, -0.6, 2.8, 4.2]) {
    group.add(createBollardLight(mats, bx, 3.1));
  }

  return {
    group,
    cameraPosition: [12.8, 8.6, 14.2],
    cameraTarget: [0.3, 1.9, 0.2],
    thumbnailCameraPosition: [11.8, 7.6, 13.4],
    thumbnailCameraTarget: [0.3, 1.9, 0.2],
    architectureLabel: 'Cantilevered Trauma Institute & Elevated Helipad',
    disposeExtras: () => {
      charcoal.dispose();
      rawConcrete.dispose();
      armorGlass.dispose();
      crimsonMat.dispose();
      redBeacon.dispose();
    },
  };
}
