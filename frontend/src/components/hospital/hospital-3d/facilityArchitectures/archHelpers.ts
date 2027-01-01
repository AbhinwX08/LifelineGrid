import * as THREE from 'three';
import { makeBox } from '../furniture';
import type { HospitalMaterials } from '../materials';

export type HospitalArchId =
  | 'HOSP-NORTH-02'
  | 'HOSP-CITY-01'
  | 'HOSP-RIVER-03'
  | 'HOSP-GREEN-05'
  | 'HOSP-EAST-04'
  | 'HOSP-OAK-06';

export interface Facility3DBuildResult {
  group: THREE.Group;
  cameraPosition: [number, number, number];
  cameraTarget: [number, number, number];
  thumbnailCameraPosition: [number, number, number];
  thumbnailCameraTarget: [number, number, number];
  architectureLabel: string;
  disposeExtras: () => void;
}

export function createSimpleMat(
  color: number,
  opts?: { roughness?: number; metalness?: number; emissive?: number; emissiveIntensity?: number; transparent?: boolean; opacity?: number }
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: opts?.roughness ?? 0.65,
    metalness: opts?.metalness ?? 0.12,
    emissive: opts?.emissive ?? 0x000000,
    emissiveIntensity: opts?.emissiveIntensity ?? 0,
    transparent: opts?.transparent ?? false,
    opacity: opts?.opacity ?? 1,
  });
}

export function createArchitecturalTree(
  mats: HospitalMaterials,
  opts?: { scale?: number; foliageColor?: number; style?: 'round' | 'cypress' | 'wide' }
): THREE.Group {
  const g = new THREE.Group();
  const scale = opts?.scale ?? 1;
  const style = opts?.style ?? 'round';
  const foliageMat = opts?.foliageColor ? createSimpleMat(opts.foliageColor, { roughness: 0.85 }) : mats.foliageDark;

  if (style === 'cypress') {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.45, 7), mats.trunk);
    trunk.position.y = 0.22;
    trunk.castShadow = true;
    g.add(trunk);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.28, 1.35, 8), foliageMat);
    cone.position.y = 0.98;
    cone.castShadow = true;
    g.add(cone);
  } else if (style === 'wide') {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 0.55, 8), mats.trunk);
    trunk.position.y = 0.27;
    trunk.castShadow = true;
    g.add(trunk);
    const c1 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.46, 0), foliageMat);
    c1.scale.set(1.3, 0.62, 1.2);
    c1.position.set(0, 0.72, 0);
    c1.castShadow = true;
    g.add(c1);
    const c2 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.32, 0), mats.foliageLight);
    c2.scale.set(1.2, 0.65, 1.1);
    c2.position.set(0.24, 0.88, 0.1);
    c2.castShadow = true;
    g.add(c2);
  } else {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.075, 0.48, 8), mats.trunk);
    trunk.position.y = 0.24;
    trunk.castShadow = true;
    g.add(trunk);
    const c1 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.34, 0), foliageMat);
    c1.position.set(0, 0.64, 0);
    c1.scale.set(1.05, 0.88, 1.05);
    c1.castShadow = true;
    g.add(c1);
    const c2 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24, 0), mats.foliageLight);
    c2.position.set(0.1, 0.88, 0.04);
    c2.castShadow = true;
    g.add(c2);
  }

  g.scale.setScalar(scale);
  return g;
}

export function createParkedAmbulance(mats: HospitalMaterials): THREE.Group {
  const g = new THREE.Group();
  g.add(makeBox(0.56, 0.34, 1.18, mats.equipWhite, 0, 0.08, 0, true));
  g.add(makeBox(0.52, 0.24, 0.42, mats.equipWhite, 0, 0.08, 0.72, true));
  g.add(makeBox(0.58, 0.055, 1.2, mats.canopyRed, 0, 0.22, 0));
  g.add(makeBox(0.46, 0.14, 0.03, mats.glassFacade, 0, 0.22, 0.92));
  g.add(makeBox(0.24, 0.05, 0.12, mats.lightRed, 0, 0.42, 0.48));
  for (const wx of [-0.26, 0.26]) {
    for (const wz of [-0.36, 0.56]) {
      const wheel = new THREE.Mesh(
        new THREE.CylinderGeometry(0.09, 0.09, 0.06, 12),
        mats.equipDark
      );
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(wx, 0.09, wz);
      g.add(wheel);
    }
  }
  return g;
}

export function createBollardLight(mats: HospitalMaterials, x: number, z: number): THREE.Group {
  const g = new THREE.Group();
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.036, 0.28, 7), mats.darkFrame);
  post.position.set(x, 0.14, z);
  g.add(post);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.05, 7), mats.lightWarm);
  cap.position.set(x, 0.265, z);
  g.add(cap);
  return g;
}

export function createRibbonFacade(
  length: number,
  height: number,
  depth: number,
  wallMat: THREE.Material,
  glassMat: THREE.Material,
  mullionMat: THREE.Material,
  floors: number,
  bays: number
): THREE.Group {
  const g = new THREE.Group();
  const body = makeBox(length, height, depth, wallMat, 0, 0, 0, true);
  g.add(body);

  const floorH = height / floors;
  const winH = floorH * 0.56;
  const bayW = length / bays;
  // Front & back window ribbons
  for (const side of [-1, 1]) {
    const z = side * (depth / 2 + 0.015);
    for (let f = 0; f < floors; f++) {
      const wy = f * floorH + floorH * 0.24;
      g.add(makeBox(length - 0.16, winH, 0.025, glassMat, 0, wy, z));
    }
    for (let i = 0; i <= bays; i++) {
      const mx = -length / 2 + i * bayW;
      g.add(makeBox(0.05, height - 0.04, 0.04, mullionMat, mx, 0.02, z + side * 0.01));
    }
  }
  return g;
}

export function createSignBoard(
  mats: HospitalMaterials,
  text: string,
  w: number,
  h: number,
  opts: { bg: string; fg: string; accent: string; sub?: string; fontSize?: number }
): THREE.Mesh {
  const mat = mats.createSignMaterial(text, {
    ...opts,
    width: 640,
    height: opts.sub ? 120 : 88,
  });
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
}

export function createHelipadPad(mats: HospitalMaterials, radius = 1.05): THREE.Group {
  const g = new THREE.Group();
  const deck = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius * 1.04, 0.08, 24),
    mats.helipadSurface
  );
  deck.position.y = 0.04;
  deck.receiveShadow = true;
  g.add(deck);
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(radius * 0.72, radius * 0.8, 24),
    mats.lightWarm
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.085;
  g.add(ring);
  const hMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
  g.add(makeBox(0.11, 0.015, radius * 0.76, hMat, -radius * 0.24, 0.082, 0));
  g.add(makeBox(0.11, 0.015, radius * 0.76, hMat, radius * 0.24, 0.082, 0));
  g.add(makeBox(radius * 0.48, 0.015, 0.11, hMat, 0, 0.082, 0));
  return g;
}

export function createSiteBase(mats: HospitalMaterials, w: number, d: number, grassColor?: number): THREE.Group {
  const g = new THREE.Group();
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(w, 0.26, d), mats.sitePlinth);
  plinth.position.set(0, -0.26, 0.2);
  plinth.receiveShadow = true;
  g.add(plinth);
  const lawn = grassColor
    ? createSimpleMat(grassColor, { roughness: 0.9 })
    : mats.grass;
  const pad = makeBox(w - 0.6, 0.03, d - 0.6, lawn, 0, -0.02, 0.2);
  pad.receiveShadow = true;
  g.add(pad);
  return g;
}

export function disposeLocalMaterials(group: THREE.Group): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  group.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) geometries.add(mesh.geometry);
    if (Array.isArray(mesh.material)) mesh.material.forEach((m) => materials.add(m));
    else if (mesh.material) materials.add(mesh.material);
  });
  // Only dispose geometries created inside the bespoke scene builder; caller disposes shared mats
  geometries.forEach((g) => g.dispose());
  materials.forEach((m) => {
    if (m.userData?.['bespokeDisposable']) m.dispose();
  });
}
