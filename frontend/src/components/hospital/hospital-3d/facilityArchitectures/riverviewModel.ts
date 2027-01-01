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
 * HOSP-RIVER-03 — Riverview Tertiary Center
 * Expansive U-shaped institutional campus surrounding a reflective courtyard water basin
 * with an elevated glass skybridge linking the east & west tertiary pavilions, limestone
 * colonnade entrance, and slate-blue curtain glazing.
 */
export function buildRiverviewModel(mats: HospitalMaterials): Facility3DBuildResult {
  const group = new THREE.Group();
  group.name = 'arch-riverview';

  const limestone = createSimpleMat(0xd9d2c5, { roughness: 0.72, metalness: 0.06 });
  const slateTrim = createSimpleMat(0x284357, { roughness: 0.38, metalness: 0.42 });
  const riverGlass = createSimpleMat(0x317a9c, { roughness: 0.14, metalness: 0.48, transparent: true, opacity: 0.86 });
  const waterMat = createSimpleMat(0x0ea5e9, { roughness: 0.08, metalness: 0.7, transparent: true, opacity: 0.82, emissive: 0x0c4a6e, emissiveIntensity: 0.35 });
  const tealAccent = new THREE.MeshBasicMaterial({ color: 0x2dd4bf });

  group.add(createSiteBase(mats, 15.6, 12.6, 0x214a3e));
  // Front avenue
  group.add(makeBox(14.8, 0.04, 1.9, mats.asphalt, 0, -0.005, 5.0));
  group.add(makeBox(12.2, 0.06, 9.0, mats.sidewalk, 0, 0.0, 0.0));

  // North Main Tertiary Pavilion (spine of the U-shape)
  const northWing = createRibbonFacade(10.8, 3.3, 2.7, limestone, riverGlass, slateTrim, 4, 11);
  northWing.position.set(0, 0.06, -2.55);
  group.add(northWing);
  group.add(makeBox(11.0, 0.16, 2.9, slateTrim, 0, 3.36, -2.55, true));
  // Recessed penthouse mechanical gallery
  group.add(makeBox(5.2, 0.58, 1.65, slateTrim, 0, 3.52, -2.55, true));

  // West Wing Pavilion
  const westWing = createRibbonFacade(2.7, 2.65, 5.1, limestone, riverGlass, slateTrim, 3, 4);
  westWing.position.set(-4.05, 0.06, 1.1);
  group.add(westWing);
  group.add(makeBox(2.9, 0.14, 5.3, slateTrim, -4.05, 2.71, 1.1, true));

  // East Wing Pavilion
  const eastWing = createRibbonFacade(2.7, 2.65, 5.1, limestone, riverGlass, slateTrim, 3, 4);
  eastWing.position.set(4.05, 0.06, 1.1);
  group.add(eastWing);
  group.add(makeBox(2.9, 0.14, 5.3, slateTrim, 4.05, 2.71, 1.1, true));

  // Signature Elevated Glass Skybridge linking West & East wings over the courtyard
  group.add(makeBox(5.55, 0.12, 1.15, slateTrim, 0, 1.88, 1.65, true));
  group.add(makeBox(5.55, 0.72, 0.98, riverGlass, 0, 2.0, 1.65));
  group.add(makeBox(5.55, 0.12, 1.18, slateTrim, 0, 2.72, 1.65, true));
  group.add(makeBox(5.55, 0.05, 0.06, tealAccent, 0, 2.76, 2.24));

  // Reflective Courtyard Water Basin & Pedestrian Bridge
  group.add(makeBox(3.7, 0.1, 2.9, limestone, 0, 0.06, 0.55));
  group.add(makeBox(3.35, 0.08, 2.55, waterMat, 0, 0.09, 0.55));
  group.add(makeBox(0.95, 0.12, 2.75, mats.sidewalk, 0, 0.11, 0.55));

  // Grand Sweeping Limestone Colonnade Entrance (South facing West/East courtyard mouth)
  for (let i = -2; i <= 2; i++) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.095, 1.15, 12), limestone);
    col.position.set(i * 1.15, 0.62, 3.65);
    col.castShadow = true;
    group.add(col);
  }
  group.add(makeBox(5.8, 0.16, 0.72, slateTrim, 0, 1.18, 3.65, true));
  const mainSign = createSignBoard(mats, 'RIVERVIEW TERTIARY', 3.4, 0.48, {
    bg: '#0c2c3d',
    fg: '#f2f9fc',
    accent: '#2dd4bf',
    sub: 'INSTITUTIONAL HEALTHCARE COMPLEX',
    fontSize: 36,
  });
  mainSign.position.set(0, 1.38, 4.04);
  group.add(mainSign);

  // Rooftop hero sign on north pavilion
  const roofSign = createSignBoard(mats, 'RIVERVIEW', 3.3, 0.52, {
    bg: '#133144',
    fg: '#eaf7fc',
    accent: '#38bdf8',
    width: 640,
    fontSize: 48,
  } as never);
  roofSign.position.set(0, 4.08, -1.7);
  group.add(roofSign);

  // Dedicated Emergency Receiving Canopy (East Wing South Face)
  group.add(makeBox(2.4, 0.11, 1.3, mats.canopyRed, 4.05, 1.0, 4.18, true));
  const edSign = createSignBoard(mats, 'EMERGENCY', 1.85, 0.28, {
    bg: '#7d1624',
    fg: '#ffffff',
    accent: '#fda4af',
    fontSize: 38,
  });
  edSign.position.set(4.05, 1.18, 4.86);
  group.add(edSign);

  const amb = createParkedAmbulance(mats);
  amb.position.set(4.05, 0.02, 4.45);
  amb.rotation.y = Math.PI / 2;
  group.add(amb);

  // Landscaped wide-canopy courtyard & perimeter trees
  const trees: Array<[number, number, number]> = [
    [-6.1, -2.5, 1.05],
    [-6.0, 1.6, 0.92],
    [6.1, -2.3, 1.0],
    [6.0, 1.8, 0.95],
    [-2.1, 2.9, 0.65],
    [2.1, 2.9, 0.65],
  ];
  for (const [tx, tz, sc] of trees) {
    const t = createArchitecturalTree(mats, { style: 'wide', scale: sc, foliageColor: 0x226652 });
    t.position.set(tx, 0, tz);
    group.add(t);
  }
  for (const bx of [-2.4, -1.2, 1.2, 2.4]) {
    group.add(createBollardLight(mats, bx, 4.15));
  }

  return {
    group,
    cameraPosition: [12.5, 8.8, 13.8],
    cameraTarget: [0.0, 1.6, 0.2],
    thumbnailCameraPosition: [11.6, 8.0, 12.8],
    thumbnailCameraTarget: [0.0, 1.5, 0.2],
    architectureLabel: 'U-Shaped Tertiary Campus with Skybridge & Courtyard',
    disposeExtras: () => {
      limestone.dispose();
      slateTrim.dispose();
      riverGlass.dispose();
      waterMat.dispose();
      tealAccent.dispose();
    },
  };
}
