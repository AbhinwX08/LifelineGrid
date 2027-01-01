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
 * HOSP-CITY-01 — City Central Medical Center
 * Metropolitan 8-storey twin-tier glass-and-steel tower perched on a wide civic podium
 * with diagonal steel structural fins, sky-cyan curtain wall, glowing atrium crown, and
 * dedicated Emergency Ambulance Bay wing.
 */
export function buildCityCentralModel(mats: HospitalMaterials): Facility3DBuildResult {
  const group = new THREE.Group();
  group.name = 'arch-city-central';

  const steelBlue = createSimpleMat(0x2a5473, { roughness: 0.25, metalness: 0.65 });
  const silverFrame = createSimpleMat(0xdce7f0, { roughness: 0.35, metalness: 0.45 });
  const deepGlass = createSimpleMat(0x3a92b8, { roughness: 0.12, metalness: 0.55, transparent: true, opacity: 0.88 });
  const warmLit = createSimpleMat(0xfef3c7, { roughness: 0.4, emissive: 0x38bdf8, emissiveIntensity: 0.35 });
  const podiumStone = createSimpleMat(0xcfd8e3, { roughness: 0.6, metalness: 0.12 });
  const cyanBeacon = new THREE.MeshBasicMaterial({ color: 0x22d3ee });

  group.add(createSiteBase(mats, 15.2, 12.2));
  // Civic plaza & front arterial road
  group.add(makeBox(14.4, 0.04, 2.0, mats.asphalt, 0, -0.005, 4.7));
  group.add(makeBox(11.6, 0.06, 8.6, mats.sidewalk, 0, 0.0, 0.0));
  // Subtle road lane dashes
  for (let i = -5; i <= 5; i++) {
    group.add(makeBox(0.55, 0.01, 0.08, mats.lightWarm, i * 1.15, 0.025, 4.7));
  }

  // Broad 2-storey civic podium base
  const podium = createRibbonFacade(9.6, 1.55, 5.2, podiumStone, deepGlass, silverFrame, 2, 10);
  podium.position.set(0, 0.06, -0.2);
  group.add(podium);
  group.add(makeBox(9.85, 0.14, 5.45, silverFrame, 0, 1.61, -0.2, true));

  // Primary sleek 8-storey metropolitan tower (tall vertical silhouette)
  const tower = createRibbonFacade(5.8, 5.9, 3.6, silverFrame, deepGlass, steelBlue, 6, 8);
  tower.position.set(-0.85, 1.75, -0.45);
  group.add(tower);

  // Curved glass prow accent cylinder on tower west corner
  const prow = new THREE.Mesh(
    new THREE.CylinderGeometry(1.15, 1.25, 5.7, 20, 1, false, 0, Math.PI),
    deepGlass
  );
  prow.rotation.y = -Math.PI / 2;
  prow.position.set(-3.55, 4.6, -0.45);
  prow.castShadow = true;
  group.add(prow);

  // Vertical architectural steel fins across tower south facade
  for (let i = 0; i < 6; i++) {
    group.add(makeBox(0.11, 6.2, 0.34, steelBlue, -3.1 + i * 0.92, 1.75, 1.44, true));
  }

  // Secondary offset upper setback wing (right) creating twin-tier skyline
  const eastTower = createRibbonFacade(2.9, 4.1, 3.1, podiumStone, deepGlass, steelBlue, 4, 4);
  eastTower.position.set(2.9, 1.75, -0.8);
  group.add(eastTower);

  // Illuminated rooftop crown & mechanical penthouse
  group.add(makeBox(4.2, 0.65, 2.3, steelBlue, -0.85, 7.65, -0.55, true));
  group.add(makeBox(5.96, 0.08, 3.76, cyanBeacon, -0.85, 7.63, -0.45));
  group.add(makeBox(0.1, 1.35, 0.1, silverFrame, -2.5, 8.3, -0.55));
  group.add(new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 10), mats.lightRed).translateX(-2.5).translateY(9.0).translateZ(-0.55));

  // Helipad on east setback roof
  const heli = createHelipadPad(mats, 1.0);
  heli.position.set(2.9, 5.85, -0.8);
  group.add(heli);

  // Grand double-height glazed central entrance canopy
  group.add(makeBox(3.4, 0.12, 1.9, steelBlue, -0.4, 1.32, 3.15, true));
  group.add(makeBox(3.1, 0.04, 1.65, mats.skylightGlass, -0.4, 1.44, 3.15));
  group.add(makeBox(3.44, 0.06, 0.08, cyanBeacon, -0.4, 1.34, 4.1));
  for (const px of [-1.9, 1.1]) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 1.28, 12), silverFrame);
    col.position.set(px, 0.68, 3.9);
    col.castShadow = true;
    group.add(col);
  }
  // Glowing glass lobby atrium box
  group.add(makeBox(2.9, 1.25, 0.3, warmLit, -0.4, 0.06, 2.38));

  // Dedicated Emergency Ambulance Bay on the right podium wing
  group.add(makeBox(2.9, 0.14, 1.85, mats.canopyRed, 3.1, 1.18, 3.05, true));
  group.add(makeBox(2.96, 0.045, 0.09, mats.equipWhite, 3.1, 1.32, 3.96));
  const edSign = createSignBoard(mats, 'EMERGENCY BAY', 2.25, 0.34, {
    bg: '#861522',
    fg: '#ffffff',
    accent: '#ff8a98',
    sub: '24×7 AMBULANCE ARRIVAL',
    fontSize: 38,
  });
  edSign.position.set(3.1, 1.38, 4.02);
  group.add(edSign);

  const amb = createParkedAmbulance(mats);
  amb.position.set(3.1, 0.02, 3.35);
  amb.rotation.y = Math.PI / 2;
  group.add(amb);

  // Skyline Identity Signage on upper tower crown (placed cleanly in front of vertical fins)
  const heroSign = createSignBoard(mats, 'CITY CENTRAL', 3.4, 0.56, {
    bg: '#08263d',
    fg: '#f0f9ff',
    accent: '#38bdf8',
    sub: 'MEDICAL CENTER',
    fontSize: 44,
  });
  heroSign.position.set(-0.85, 7.1, 1.68);
  group.add(heroSign);

  // Urban cypress trees & architectural plaza bollards
  const treeCoords: Array<[number, number, number]> = [
    [-6.2, 2.7, 1.1],
    [-5.4, 1.2, 0.95],
    [-6.0, -1.8, 1.15],
    [5.8, -1.6, 1.0],
    [6.1, 1.6, 0.9],
  ];
  for (const [tx, tz, sc] of treeCoords) {
    const tree = createArchitecturalTree(mats, { style: 'cypress', scale: sc, foliageColor: 0x1d6b57 });
    tree.position.set(tx, 0, tz);
    group.add(tree);
  }
  for (const bx of [-3.2, -2.0, 0.4, 1.4]) {
    group.add(createBollardLight(mats, bx, 4.15));
  }

  return {
    group,
    cameraPosition: [14.8, 10.6, 17.0],
    cameraTarget: [0.0, 3.8, -0.2],
    thumbnailCameraPosition: [14.2, 10.0, 16.4],
    thumbnailCameraTarget: [0.0, 3.8, -0.2],
    architectureLabel: '8-Storey Metropolitan Glass & Steel Tower',
    disposeExtras: () => {
      steelBlue.dispose();
      silverFrame.dispose();
      deepGlass.dispose();
      warmLit.dispose();
      podiumStone.dispose();
      cyanBeacon.dispose();
    },
  };
}
