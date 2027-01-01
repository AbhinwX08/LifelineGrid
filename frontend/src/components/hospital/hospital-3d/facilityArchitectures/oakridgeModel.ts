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
 * HOSP-OAK-06 — Oakridge Urgent Care Clinic
 * Compact, refined single/split-level corner clinic with warm ivory stucco walls, dark bronze
 * panoramic glazing, asymmetrical swooping canopy, dedicated quick-access patient drop-off
 * loop, and tidy ornamental planters.
 */
export function buildOakridgeModel(mats: HospitalMaterials): Facility3DBuildResult {
  const group = new THREE.Group();
  group.name = 'arch-oakridge';

  const ivory = createSimpleMat(0xebe6dc, { roughness: 0.72, metalness: 0.04 });
  const bronze = createSimpleMat(0x4a3f35, { roughness: 0.42, metalness: 0.45 });
  const amberAccent = createSimpleMat(0xd97706, { roughness: 0.38, metalness: 0.2 });
  const clinicGlass = createSimpleMat(0x528f9f, { roughness: 0.14, metalness: 0.42, transparent: true, opacity: 0.85 });
  const warmBeacon = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });

  group.add(createSiteBase(mats, 13.8, 11.2, 0x285443));
  // Compact drop-off loop & parking strip
  group.add(makeBox(12.6, 0.04, 1.9, mats.asphalt, 0, -0.005, 4.1));
  group.add(makeBox(9.2, 0.055, 6.4, mats.sidewalk, 0, 0.0, -0.2));

  // Painted parking bay lines (2 quick-access spaces)
  for (let i = 0; i < 3; i++) {
    group.add(makeBox(0.06, 0.015, 1.2, mats.equipWhite, -3.4 + i * 1.15, 0.03, 3.05));
  }

  // Primary compact ground-level clinic volume
  const base = createRibbonFacade(6.8, 1.38, 3.9, ivory, clinicGlass, bronze, 1, 6);
  base.position.set(-0.35, 0.05, -0.6);
  group.add(base);
  group.add(makeBox(7.2, 0.14, 4.3, bronze, -0.35, 1.43, -0.6, true));

  // Split-level elevated diagnostic/triage clerestory box (right corner)
  const upperBox = createRibbonFacade(3.2, 0.95, 3.1, ivory, clinicGlass, bronze, 1, 3);
  upperBox.position.set(1.55, 1.57, -0.95);
  group.add(upperBox);
  group.add(makeBox(3.55, 0.12, 3.45, bronze, 1.55, 2.52, -0.95, true));
  group.add(makeBox(3.55, 0.05, 0.07, warmBeacon, 1.55, 2.55, 0.78));

  // Signature Asymmetrical Cantilevered Entrance Canopy (slightly tilted)
  const canopy = makeBox(3.4, 0.1, 1.7, bronze, -1.0, 1.18, 2.0, true);
  canopy.rotation.z = 0.04;
  group.add(canopy);
  group.add(makeBox(3.44, 0.045, 0.08, amberAccent, -1.0, 1.24, 2.86));
  const entryCol = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 1.18, 12), bronze);
  entryCol.position.set(-2.5, 0.62, 2.68);
  entryCol.castShadow = true;
  group.add(entryCol);

  // Clinic fascia signage (prominent warm amber/bronze identity)
  const mainSign = createSignBoard(mats, 'OAKRIDGE CLINIC', 2.8, 0.44, {
    bg: '#382a1e',
    fg: '#fffbeb',
    accent: '#fbbf24',
    sub: 'URGENT CARE',
    fontSize: 38,
  });
  mainSign.position.set(1.55, 2.1, 0.65);
  group.add(mainSign);

  // Side Urgent Care / Ambulance drop-off badge
  const edSign = createSignBoard(mats, 'URGENT CARE', 1.85, 0.28, {
    bg: '#7d1624',
    fg: '#ffffff',
    accent: '#fda4af',
    fontSize: 38,
  });
  edSign.position.set(-1.0, 1.38, 2.9);
  group.add(edSign);

  const amb = createParkedAmbulance(mats);
  amb.position.set(2.4, 0.02, 3.05);
  amb.rotation.y = Math.PI / 2;
  group.add(amb);

  // Tidy hedge planters framing entrance
  for (const [hx, hz, hw] of [
    [-3.7, 1.65, 1.4],
    [3.8, 1.4, 1.2],
  ] as const) {
    group.add(makeBox(hw, 0.22, 0.55, bronze, hx, 0.05, hz, true));
    group.add(makeBox(hw - 0.14, 0.2, 0.4, mats.foliageDark, hx, 0.24, hz, true));
  }

  // Surrounding oak-inspired wide trees
  for (const [tx, tz, sc] of [
    [-5.2, 1.8, 0.95],
    [-4.9, -2.5, 1.15],
    [4.9, -2.3, 1.05],
    [5.1, 1.2, 0.85],
  ] as const) {
    const t = createArchitecturalTree(mats, { style: 'wide', scale: sc, foliageColor: 0x2f6d4a });
    t.position.set(tx, 0, tz);
    group.add(t);
  }
  for (const bx of [-2.4, -0.2, 1.2]) {
    group.add(createBollardLight(mats, bx, 3.05));
  }

  return {
    group,
    cameraPosition: [10.4, 6.8, 11.4],
    cameraTarget: [0.0, 0.9, 0.0],
    thumbnailCameraPosition: [9.8, 6.2, 10.6],
    thumbnailCameraTarget: [0.0, 0.95, 0.0],
    architectureLabel: 'Compact Split-Level Urgent Care Clinic',
    disposeExtras: () => {
      ivory.dispose();
      bronze.dispose();
      amberAccent.dispose();
      clinicGlass.dispose();
      warmBeacon.dispose();
    },
  };
}
