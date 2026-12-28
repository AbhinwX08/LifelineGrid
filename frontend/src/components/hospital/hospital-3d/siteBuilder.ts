import * as THREE from 'three';
import { loadGltfCached } from '../../crew/gltfLoader';
import { makeBox } from './furniture';
import type { HospitalMaterials } from './materials';

/** Procedural stylized ambulance used instantly before GLB resolves (or as fallback). */
function createFallbackAmbulance(mats: HospitalMaterials): THREE.Group {
  const g = new THREE.Group();
  g.add(makeBox(0.56, 0.34, 1.18, mats.equipWhite, 0, 0.08, 0, true));
  g.add(makeBox(0.52, 0.24, 0.42, mats.equipWhite, 0, 0.08, 0.72, true));
  g.add(makeBox(0.58, 0.055, 1.2, mats.canopyRed, 0, 0.22, 0));
  g.add(makeBox(0.46, 0.14, 0.03, mats.glassFacade, 0, 0.22, 0.92));
  g.add(makeBox(0.24, 0.05, 0.12, mats.lightRed, 0, 0.42, 0.48));
  for (const wx of [-0.26, 0.26]) {
    for (const wz of [-0.36, 0.56]) {
      const wheel = new THREE.Mesh(
        new THREE.CylinderGeometry(0.09, 0.09, 0.06, 14),
        mats.equipDark
      );
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(wx, 0.09, wz);
      g.add(wheel);
    }
  }
  return g;
}

/** Stylized architectural multi-tier tree. */
function createTree(mats: HospitalMaterials, scale = 1): THREE.Group {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.075, 0.48, 8), mats.trunk);
  trunk.position.y = 0.24;
  trunk.castShadow = true;
  g.add(trunk);

  const c1 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.32, 0), mats.foliageDark);
  c1.position.set(0, 0.62, 0);
  c1.scale.set(1.05, 0.85, 1.05);
  c1.castShadow = true;
  g.add(c1);

  const c2 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24, 0), mats.foliageLight);
  c2.position.set(0.08, 0.86, 0.04);
  c2.castShadow = true;
  g.add(c2);

  g.scale.setScalar(scale);
  return g;
}

/** Subtle architectural bollard light along walkway. */
function createBollard(mats: HospitalMaterials, x: number, z: number): THREE.Group {
  const g = new THREE.Group();
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 0.28, 8), mats.darkFrame);
  post.position.set(x, 0.14, z);
  g.add(post);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.05, 8), mats.lightWarm);
  cap.position.set(x, 0.265, z);
  g.add(cap);
  return g;
}

export interface SiteHandle {
  group: THREE.Group;
  disposeExtras: () => void;
}

/** Builds the grounded campus landscape, roads, parking, plazas, trees, and parked ambulance. */
export function buildHospitalSite(mats: HospitalMaterials): SiteHandle {
  const group = new THREE.Group();
  group.name = 'hospital-site';
  let disposed = false;

  // Base dark architectural plinth pad (harmonizes seamlessly into Lifeline Grid navy canvas)
  const plinth = new THREE.Mesh(
    new THREE.BoxGeometry(14.8, 0.24, 11.4),
    mats.sitePlinth
  );
  plinth.position.set(0, -0.24, 0.2);
  plinth.receiveShadow = true;
  group.add(plinth);

  // Subtle rounded-feeling architectural grass lawn island
  const lawn = makeBox(13.8, 0.08, 10.4, mats.grass, 0, -0.12, 0.2);
  group.add(lawn);

  // Perimeter concrete apron & asphalt drive loop
  group.add(makeBox(13.1, 0.04, 1.35, mats.asphalt, 0, -0.04, 4.35)); // South approach avenue
  group.add(makeBox(1.5, 0.04, 8.6, mats.asphalt, -5.85, -0.04, 0.25)); // West ambulance lane
  group.add(makeBox(1.5, 0.04, 8.6, mats.asphalt, 5.85, -0.04, 0.25)); // East parking access lane
  group.add(makeBox(13.1, 0.04, 1.0, mats.asphalt, 0, -0.04, -4.1)); // North service lane

  // Dashed lane markings on south avenue
  const dashMat = new THREE.MeshBasicMaterial({ color: 0xe2eef2, transparent: true, opacity: 0.45 });
  for (let i = -5; i <= 5; i++) {
    const dash = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.01, 0.06), dashMat);
    dash.position.set(i * 1.15, 0.006, 4.35);
    group.add(dash);
  }

  // Red ambulance lane stripe leading into West Emergency Bay
  const ambStripeMat = new THREE.MeshBasicMaterial({ color: 0xd9384a, transparent: true, opacity: 0.78 });
  const ambPad = new THREE.Mesh(new THREE.BoxGeometry(2.55, 0.012, 1.65), mats.asphalt);
  ambPad.position.set(-3.62, 0.004, 2.75);
  group.add(ambPad);
  for (const bx of [-4.86, -2.38]) {
    const s = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.015, 1.6), ambStripeMat);
    s.position.set(bx, 0.008, 2.75);
    group.add(s);
  }

  // Main building concrete foundation sidewalk skirt
  group.add(makeBox(10.8, 0.08, 6.8, mats.sidewalk, 0, -0.06, -0.25));
  // South Main Entrance Plaza walkway connecting road to glazed portico
  group.add(makeBox(4.0, 0.05, 1.85, mats.sidewalk, 0, -0.03, 3.05));

  // East parking stalls (painted white lines)
  for (let s = 0; s < 4; s++) {
    const stallLine = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.012, 0.045), dashMat);
    stallLine.position.set(5.85, 0.006, -1.6 + s * 1.1);
    group.add(stallLine);
  }

  // Bollards flanking Main Entrance plaza
  for (const bx of [-1.75, -0.95, 0.95, 1.75]) {
    group.add(createBollard(mats, bx, 3.68));
  }

  // Benches flanking main entrance
  for (const bx of [-1.35, 1.35]) {
    group.add(makeBox(0.7, 0.12, 0.22, mats.woodDesk, bx, 0.04, 3.1));
    group.add(makeBox(0.68, 0.04, 0.06, mats.darkFrame, bx, 0.0, 3.1));
  }

  // Stylized campus trees placed carefully around perimeter (never blocking building sightlines!)
  const treeCoords: Array<[number, number, number]> = [
    [-6.55, 3.45, 0.95],
    [-6.55, -2.5, 1.1],
    [-5.8, -4.55, 0.9],
    [-2.4, -4.85, 1.05],
    [2.6, -4.85, 0.92],
    [6.55, -2.75, 1.08],
    [6.55, 2.95, 0.96],
    [3.8, 3.25, 0.72],
    [-1.95, 3.25, 0.58],
  ];
  treeCoords.forEach(([x, z, sc]) => {
    const t = createTree(mats, sc);
    t.position.set(x, -0.04, z);
    group.add(t);
  });

  // Low architectural hedge beds bordering the main entrance plaza
  for (const hx of [-2.05, 2.05]) {
    group.add(makeBox(0.35, 0.22, 1.3, mats.foliageDark, hx, 0.02, 2.95, true));
  }

  // Subtle perimeter campus accent trim ring (anchors plinth cleanly to dark command canvas)
  const trimPts = [
    new THREE.Vector3(-7.4, -0.12, -5.5),
    new THREE.Vector3(7.4, -0.12, -5.5),
    new THREE.Vector3(7.4, -0.12, 5.9),
    new THREE.Vector3(-7.4, -0.12, 5.9),
    new THREE.Vector3(-7.4, -0.12, -5.5),
  ];
  const trimLine = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(trimPts),
    new THREE.LineBasicMaterial({ color: 0x27e8f2, transparent: true, opacity: 0.25 })
  );
  group.add(trimLine);

  // Parked Ambulance at the Ground Floor West Wing Emergency Bay
  const ambAnchor = new THREE.Group();
  ambAnchor.name = 'parked-ambulance';
  ambAnchor.position.set(-3.62, 0.01, 2.85);
  ambAnchor.rotation.y = Math.PI; // Facing outward toward south exit lane
  const fallback = createFallbackAmbulance(mats);
  ambAnchor.add(fallback);
  group.add(ambAnchor);

  // Upgrade to existing local CC BY 4.0 ambulance.glb if available
  const loadedMaterials: THREE.Material[] = [];
  loadGltfCached('/models/ambulance/ambulance.glb')
    .then((gltf) => {
      if (disposed) return;
      const clone = gltf.scene.clone(true);
      const box = new THREE.Box3().setFromObject(clone);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);
      const maxDim = Math.max(size.x, size.y, size.z) || 1;
      const targetLen = 1.48;
      const scale = targetLen / maxDim;
      clone.scale.setScalar(scale);
      clone.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
      clone.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.castShadow = true;
          child.receiveShadow = true;
          if (child.material && !Array.isArray(child.material)) {
            loadedMaterials.push(child.material);
          }
        }
      });
      ambAnchor.remove(fallback);
      fallback.traverse((o) => {
        if (o instanceof THREE.Mesh) o.geometry.dispose();
      });
      ambAnchor.add(clone);
    })
    .catch(() => {
      // Keep clean procedural fallback ambulance
    });

  return {
    group,
    disposeExtras: () => {
      disposed = true;
      dashMat.dispose();
      ambStripeMat.dispose();
      loadedMaterials.forEach((m) => m.dispose());
    },
  };
}
