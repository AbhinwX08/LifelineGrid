import * as THREE from 'three';
import { makeBox } from '../furniture';
import type { HospitalMaterials } from '../materials';
import {
  createArchitecturalTree,
  createBollardLight,
  createParkedAmbulance,
  createRibbonFacade,
  createSignBoard,
  createSimpleMat,
  createSiteBase,
  type Facility3DBuildResult,
} from './archHelpers';

/**
 * HOSP-GREEN-05 — Greenfield Community Health Center
 * Warm, welcoming 2-storey low-rise community healthcare pavilion featuring cedar timber
 * vertical louvres, pitched overhanging green-roof eaves, central clerestory skylight monitor,
 * lush landscaped garden courtyard with benches, and clear Emergency Drop-Off porch.
 */
export function buildGreenfieldModel(mats: HospitalMaterials): Facility3DBuildResult {
  const group = new THREE.Group();
  group.name = 'arch-greenfield';

  const sandstone = createSimpleMat(0xe7ddcc, { roughness: 0.78, metalness: 0.04 });
  const cedar = createSimpleMat(0x9a643b, { roughness: 0.68, metalness: 0.06 });
  const roofGreen = createSimpleMat(0x2f6f52, { roughness: 0.82, metalness: 0.05 });
  const roofFascia = createSimpleMat(0x274036, { roughness: 0.45, metalness: 0.25 });
  const warmGlass = createSimpleMat(0x63a9b8, { roughness: 0.16, metalness: 0.35, transparent: true, opacity: 0.82 });
  const emeraldGlow = new THREE.MeshBasicMaterial({ color: 0x34d399 });

  group.add(createSiteBase(mats, 15.2, 12.2, 0x2a5f42));
  // Gentle curved-style community road & pedestrian walkways
  group.add(makeBox(14.4, 0.04, 1.85, mats.asphalt, 0, -0.005, 4.9));
  group.add(makeBox(10.6, 0.05, 7.6, mats.sidewalk, 0, 0.0, 0.1));
  // Lush inner lawn islands
  group.add(makeBox(2.4, 0.06, 2.2, createSimpleMat(0x3a7f56, { roughness: 0.9 }), -3.8, 0.02, 2.7));
  group.add(makeBox(2.6, 0.06, 1.8, createSimpleMat(0x3a7f56, { roughness: 0.9 }), 3.6, 0.02, -2.5));

  // Main low-rise 2-storey central pavilion
  const mainBody = createRibbonFacade(7.4, 1.85, 3.8, sandstone, warmGlass, cedar, 2, 7);
  mainBody.position.set(-0.6, 0.05, -0.5);
  group.add(mainBody);

  // Welcoming pitched hip-style overhanging green-roof slab
  group.add(makeBox(8.4, 0.18, 4.8, roofFascia, -0.6, 1.9, -0.5, true));
  group.add(makeBox(7.8, 0.22, 4.2, roofGreen, -0.6, 2.08, -0.5, true));
  // Central glowing clerestory skylight monitor
  group.add(makeBox(3.4, 0.48, 1.45, warmGlass, -0.6, 2.3, -0.5));
  group.add(makeBox(3.85, 0.11, 1.85, roofFascia, -0.6, 2.78, -0.5, true));

  // Vertical cedar timber louvre sunshades along south facade
  for (let i = 0; i < 10; i++) {
    group.add(makeBox(0.06, 1.68, 0.22, cedar, -3.7 + i * 0.68, 0.12, 1.5));
  }

  // Single-storey Emergency & Triage East Wing (clearly articulated)
  const eastWing = createRibbonFacade(3.2, 1.25, 3.2, sandstone, warmGlass, roofFascia, 1, 3);
  eastWing.position.set(4.15, 0.05, 0.25);
  group.add(eastWing);
  group.add(makeBox(3.6, 0.15, 3.6, roofFascia, 4.15, 1.3, 0.25, true));
  group.add(makeBox(3.15, 0.12, 3.15, roofGreen, 4.15, 1.45, 0.25, true));

  // Welcoming Timber Main Entrance Porch
  group.add(makeBox(2.9, 0.11, 1.55, cedar, -0.6, 1.15, 2.15, true));
  group.add(makeBox(2.96, 0.05, 0.06, emeraldGlow, -0.6, 1.2, 2.94));
  for (const px of [-1.9, 0.7]) {
    group.add(makeBox(0.11, 1.12, 0.11, cedar, px, 0.04, 2.8, true));
  }
  const mainSign = createSignBoard(mats, 'GREENFIELD CHC', 2.8, 0.44, {
    bg: '#133d2e',
    fg: '#ecfdf5',
    accent: '#34d399',
    sub: 'COMMUNITY HEALTH CENTER',
    fontSize: 38,
  });
  mainSign.position.set(-0.6, 2.28, 2.04);
  group.add(mainSign);

  // Clear Emergency Drop-Off Porch & Parked Ambulance
  group.add(makeBox(2.4, 0.1, 1.35, mats.canopyRed, 4.15, 1.0, 2.5, true));
  const edSign = createSignBoard(mats, 'EMERGENCY', 1.85, 0.28, {
    bg: '#7d1624',
    fg: '#ffffff',
    accent: '#fca5a5',
    fontSize: 38,
  });
  edSign.position.set(4.15, 1.18, 3.22);
  group.add(edSign);

  const amb = createParkedAmbulance(mats);
  amb.position.set(4.15, 0.02, 2.8);
  amb.rotation.y = Math.PI / 2;
  group.add(amb);

  // Garden benches
  for (const bx of [-3.4, -2.5]) {
    group.add(makeBox(0.55, 0.1, 0.22, cedar, bx, 0.18, 2.9, true));
  }

  // Abundant varied community park trees (signature welcoming feel)
  const trees: Array<[number, number, number, 'round' | 'wide', number]> = [
    [-5.9, 2.8, 1.1, 'wide', 0x2f7d4c],
    [-5.8, -0.5, 1.2, 'round', 0x3a8c57],
    [-5.1, -3.1, 1.0, 'wide', 0x296b41],
    [-2.4, -3.5, 0.95, 'round', 0x3d8f59],
    [1.8, -3.4, 1.05, 'wide', 0x2b7548],
    [6.1, -2.2, 1.1, 'round', 0x388551],
    [6.2, 2.1, 0.85, 'round', 0x2e784a],
    [-3.9, 2.8, 0.65, 'round', 0x4ca366],
  ];
  for (const [tx, tz, sc, style, col] of trees) {
    const t = createArchitecturalTree(mats, { style, scale: sc, foliageColor: col });
    t.position.set(tx, 0, tz);
    group.add(t);
  }
  for (const bx of [-2.0, -0.6, 0.8, 2.6]) {
    group.add(createBollardLight(mats, bx, 3.85));
  }

  return {
    group,
    cameraPosition: [11.2, 7.6, 12.6],
    cameraTarget: [0.2, 1.1, 0.2],
    thumbnailCameraPosition: [10.4, 6.8, 11.6],
    thumbnailCameraTarget: [0.2, 1.1, 0.2],
    architectureLabel: '2-Storey Timber & Green-Roof Community Pavilion',
    disposeExtras: () => {
      sandstone.dispose();
      cedar.dispose();
      roofGreen.dispose();
      roofFascia.dispose();
      warmGlass.dispose();
      emeraldGlow.dispose();
    },
  };
}
