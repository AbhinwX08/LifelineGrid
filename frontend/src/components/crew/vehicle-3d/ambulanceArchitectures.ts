import * as THREE from 'three';

export type AmbulanceVisualCategory = 'BLS' | 'ALS' | 'ICU' | 'NEONATAL' | 'FIRST_RESPONDER';

export interface AmbulanceCardTheme {
  category: AmbulanceVisualCategory;
  shortLabel: string;
  headline: string;
  architectureLabel: string;
  cardBg: string;
  borderColor: string;
  borderHover: string;
  pillBg: string;
  pillText: string;
  ctaBg: string;
  ctaHover: string;
  checkBg: string;
  checkText: string;
  accentHex: string;
}

export const AMBULANCE_CATEGORY_THEMES: Readonly<Record<AmbulanceVisualCategory, AmbulanceCardTheme>> = {
  ALS: {
    category: 'ALS',
    shortLabel: 'ALS Box',
    headline: 'Advanced Life Support',
    architectureLabel: 'Modular Heavy-Duty Box Ambulance',
    cardBg: 'linear-gradient(140deg, #fff4eb 0%, #fce4d1 100%)',
    borderColor: '#efd0b5',
    borderHover: '#d97706',
    pillBg: '#f9d8bc',
    pillText: '#8a3d06',
    ctaBg: '#a84e0a',
    ctaHover: '#8b3f07',
    checkBg: '#fbe0c7',
    checkText: '#a04d08',
    accentHex: '#dc2626',
  },
  BLS: {
    category: 'BLS',
    shortLabel: 'BLS Van',
    headline: 'Basic Life Support',
    architectureLabel: 'Compact High-Top Transit Van',
    cardBg: 'linear-gradient(140deg, #fef9f2 0%, #faebd9 100%)',
    borderColor: '#e9d3b8',
    borderHover: '#c26d1f',
    pillBg: '#f6dfbe',
    pillText: '#7c3f08',
    ctaBg: '#9a4d0c',
    ctaHover: '#7d3d08',
    checkBg: '#f7e4c9',
    checkText: '#8a440a',
    accentHex: '#ea580c',
  },
  ICU: {
    category: 'ICU',
    shortLabel: 'Mobile ICU',
    headline: 'Critical Care ICU',
    architectureLabel: 'Extended Dual-Axle Mobile ICU Rig',
    cardBg: 'linear-gradient(140deg, #eef6fd 0%, #d8eafa 100%)',
    borderColor: '#c4ddf5',
    borderHover: '#1d4ed8',
    pillBg: '#c9e1fb',
    pillText: '#173f8f',
    ctaBg: '#1c4d9c',
    ctaHover: '#153b79',
    checkBg: '#cfe4fb',
    checkText: '#17448f',
    accentHex: '#0284c7',
  },
  NEONATAL: {
    category: 'NEONATAL',
    shortLabel: 'Neonatal',
    headline: 'Neonatal Transport',
    architectureLabel: 'Skylight Specialist Incubator Coach',
    cardBg: 'linear-gradient(140deg, #f3effe 0%, #e5dcfb 100%)',
    borderColor: '#d7caf6',
    borderHover: '#6d4bc4',
    pillBg: '#ddd1fa',
    pillText: '#4c2f96',
    ctaBg: '#50359a',
    ctaHover: '#3e277a',
    checkBg: '#e1d7fa',
    checkText: '#50359a',
    accentHex: '#7c3aed',
  },
  FIRST_RESPONDER: {
    category: 'FIRST_RESPONDER',
    shortLabel: 'Rapid SUV',
    headline: 'First Responder Unit',
    architectureLabel: 'Agile Rapid-Response 4×4 SUV',
    cardBg: 'linear-gradient(140deg, #eaf6f3 0%, #d4ece6 100%)',
    borderColor: '#bdded6',
    borderHover: '#0f766e',
    pillBg: '#c7e8e0',
    pillText: '#0b534d',
    ctaBg: '#0f6a62',
    ctaHover: '#0b514a',
    checkBg: '#cdebe4',
    checkText: '#0b5e57',
    accentHex: '#0d9488',
  },
};

export function resolveAmbulanceCategory(raw: string | null | undefined): AmbulanceVisualCategory {
  const c = (raw ?? '').toUpperCase();
  if (c === 'ICU' || c === 'CRITICAL_CARE') return 'ICU';
  if (c === 'NEONATAL' || c === 'NICU') return 'NEONATAL';
  if (c === 'FIRST_RESPONDER' || c === 'SUV' || c === 'RAPID') return 'FIRST_RESPONDER';
  if (c === 'BLS' || c === 'BASIC') return 'BLS';
  return 'ALS';
}

export function getAmbulanceCardTheme(raw: string | null | undefined): AmbulanceCardTheme {
  return AMBULANCE_CATEGORY_THEMES[resolveAmbulanceCategory(raw)];
}

function stdMat(
  color: number,
  opts?: { roughness?: number; metalness?: number; emissive?: number; emissiveIntensity?: number; transparent?: boolean; opacity?: number }
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: opts?.roughness ?? 0.36,
    metalness: opts?.metalness ?? 0.14,
    emissive: opts?.emissive ?? 0x000000,
    emissiveIntensity: opts?.emissiveIntensity ?? 0,
    transparent: opts?.transparent ?? false,
    opacity: opts?.opacity ?? 1,
  });
}

function addBox(
  parent: THREE.Group,
  w: number,
  h: number,
  d: number,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  cast = true
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = cast;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function addWheel(
  parent: THREE.Group,
  x: number,
  z: number,
  radius: number,
  width: number,
  tireMat: THREE.Material,
  rimMat: THREE.Material
): void {
  const wg = new THREE.Group();
  const tire = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 20), tireMat);
  tire.rotation.x = Math.PI / 2;
  tire.castShadow = true;
  wg.add(tire);
  const rim = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.56, radius * 0.56, width + 0.025, 12),
    rimMat
  );
  rim.rotation.x = Math.PI / 2;
  wg.add(rim);
  wg.position.set(x, radius, z);
  parent.add(wg);
}

function addMedicalCross(parent: THREE.Group, mat: THREE.Material, x: number, y: number, z: number, scale = 1, rotY = 0) {
  const g = new THREE.Group();
  const a = new THREE.Mesh(new THREE.BoxGeometry(0.32 * scale, 0.095 * scale, 0.028), mat);
  const b = new THREE.Mesh(new THREE.BoxGeometry(0.095 * scale, 0.32 * scale, 0.028), mat);
  g.add(a, b);
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  parent.add(g);
}

function addLightBar(parent: THREE.Group, x: number, y: number, width: number, frameMat: THREE.Material, leftColor: number, rightColor: number) {
  addBox(parent, 0.24, 0.085, width, frameMat, x, y, 0);
  const lMat = stdMat(leftColor, { emissive: leftColor, emissiveIntensity: 0.75, roughness: 0.2 });
  const rMat = stdMat(rightColor, { emissive: rightColor, emissiveIntensity: 0.75, roughness: 0.2 });
  addBox(parent, 0.26, 0.07, width * 0.38, lMat, x, y + 0.01, -width * 0.27, false);
  addBox(parent, 0.26, 0.07, width * 0.38, rMat, x, y + 0.01, width * 0.27, false);
}

/**
 * Builds five genuinely distinct procedural 3D ambulance vehicle silhouettes
 * aligned strictly to each real backend vehicle category (ALS, BLS, ICU, NEONATAL, FIRST_RESPONDER).
 * 100% original geometry — zero external URLs or licensing ambiguity.
 */
export function buildAmbulanceByCategory(rawCategory: string | null | undefined): THREE.Group {
  const cat = resolveAmbulanceCategory(rawCategory);
  const root = new THREE.Group();
  root.name = `vehicle-${cat}`;

  const white = stdMat(0xf8fafc, { roughness: 0.28, metalness: 0.14 });
  const glass = stdMat(0x132b40, { roughness: 0.1, metalness: 0.78 });
  const darkMetal = stdMat(0x1e293b, { roughness: 0.5, metalness: 0.5 });
  const rim = stdMat(0xcbd5e1, { roughness: 0.3, metalness: 0.75 });
  const tire = stdMat(0x0f172a, { roughness: 0.88, metalness: 0.06 });
  const headLight = stdMat(0xfef9c3, { emissive: 0xfde68a, emissiveIntensity: 0.8 });
  const tailLight = stdMat(0xef4444, { emissive: 0xdc2626, emissiveIntensity: 0.65 });

  if (cat === 'ALS') {
    // Classic Heavy-Duty Modular Box Ambulance (bold red livery)
    const red = stdMat(0xdc2626, { roughness: 0.32, metalness: 0.16 });
    const stripeSilver = stdMat(0xe2e8f0, { roughness: 0.3, metalness: 0.45 });

    // Lower chassis skirt
    addBox(root, 3.65, 0.26, 1.48, darkMetal, 0.05, 0.38, 0);
    // Wide modular patient box
    addBox(root, 2.52, 1.56, 1.58, white, -0.45, 1.24, 0);
    // Rounded chamfer roof cap
    addBox(root, 2.44, 0.14, 1.5, white, -0.45, 2.08, 0);
    // Separate cab + sloped hood
    addBox(root, 0.96, 1.12, 1.42, white, 1.32, 1.0, 0);
    addBox(root, 0.5, 0.64, 1.36, white, 1.9, 0.74, 0);
    addBox(root, 0.16, 0.24, 1.44, darkMetal, 2.15, 0.45, 0);
    // Windshield & side cab windows
    const ws = addBox(root, 0.08, 0.5, 1.22, glass, 1.78, 1.26, 0, false);
    ws.rotation.z = 0.28;
    for (const s of [-1, 1]) {
      addBox(root, 0.62, 0.42, 0.04, glass, 1.26, 1.22, s * 0.71, false);
      // Red emergency stripes + cross
      addBox(root, 2.55, 0.2, 0.025, red, -0.45, 0.88, s * 0.79, false);
      addBox(root, 2.55, 0.07, 0.028, stripeSilver, -0.45, 1.04, s * 0.79, false);
      addBox(root, 0.98, 0.12, 0.025, red, 1.32, 0.74, s * 0.71, false);
      addMedicalCross(root, red, -0.45, 1.46, s * 0.8, 1.15);
      // Equipment compartment seam + flush front headlights
      addBox(root, 0.58, 0.68, 0.02, stripeSilver, -1.25, 0.84, s * 0.792, false);
      addBox(root, 0.06, 0.16, 0.24, headLight, 2.15, 0.74, s * 0.52, false);
    }
    // Rear double doors + step bumper
    addBox(root, 0.04, 1.25, 1.12, stripeSilver, -1.72, 1.18, 0, false);
    addBox(root, 0.05, 0.42, 0.44, glass, -1.73, 1.44, -0.28, false);
    addBox(root, 0.05, 0.42, 0.44, glass, -1.73, 1.44, 0.28, false);
    addBox(root, 0.05, 0.14, 0.22, tailLight, -1.73, 0.64, -0.62, false);
    addBox(root, 0.05, 0.14, 0.22, tailLight, -1.73, 0.64, 0.62, false);
    // Front grille + roof AC + lightbar
    addBox(root, 0.05, 0.3, 0.82, darkMetal, 2.15, 0.7, 0, false);
    addBox(root, 0.72, 0.18, 0.88, white, -0.82, 2.2, 0);
    addLightBar(root, 0.72, 2.12, 1.22, darkMetal, 0xef4444, 0x3b82f6);
    addWheel(root, -1.02, 0.74, 0.34, 0.24, tire, rim);
    addWheel(root, -1.02, -0.74, 0.34, 0.24, tire, rim);
    addWheel(root, 1.44, 0.72, 0.34, 0.24, tire, rim);
    addWheel(root, 1.44, -0.72, 0.34, 0.24, tire, rim);
  } else if (cat === 'BLS') {
    // Sleek Compact High-Top Transit Van (warm orange/red stripe)
    const orange = stdMat(0xea580c, { roughness: 0.32, metalness: 0.16 });
    const red = stdMat(0xdc2626, { roughness: 0.36 });

    addBox(root, 3.4, 0.22, 1.36, darkMetal, 0.0, 0.34, 0);
    // Unified van body (smooth transit silhouette)
    addBox(root, 3.15, 1.28, 1.38, white, -0.1, 1.08, 0);
    // Tapered high-top roof fairing
    addBox(root, 2.55, 0.3, 1.24, white, -0.35, 1.84, 0);
    addBox(root, 0.52, 0.56, 1.32, white, 1.62, 0.7, 0);
    const ws = addBox(root, 0.09, 0.62, 1.22, glass, 1.5, 1.34, 0, false);
    ws.rotation.z = 0.48;
    for (const s of [-1, 1]) {
      addBox(root, 0.66, 0.42, 0.03, glass, 0.98, 1.26, s * 0.695, false);
      addBox(root, 1.2, 0.36, 0.03, glass, -0.68, 1.28, s * 0.695, false);
      addBox(root, 3.18, 0.16, 0.025, orange, -0.1, 0.78, s * 0.695, false);
      addMedicalCross(root, red, -0.7, 1.28, s * 0.71, 0.9);
      addBox(root, 0.08, 0.14, 0.26, headLight, 1.87, 0.68, s * 0.46, false);
    }
    addBox(root, 0.05, 0.24, 0.74, darkMetal, 1.88, 0.62, 0, false);
    addBox(root, 0.05, 0.14, 0.2, tailLight, -1.68, 0.64, -0.54, false);
    addBox(root, 0.05, 0.14, 0.2, tailLight, -1.68, 0.64, 0.54, false);
    addLightBar(root, 0.66, 2.04, 1.08, darkMetal, 0xf97316, 0xef4444);
    addWheel(root, -1.04, 0.68, 0.31, 0.21, tire, rim);
    addWheel(root, -1.04, -0.68, 0.31, 0.21, tire, rim);
    addWheel(root, 1.22, 0.68, 0.31, 0.21, tire, rim);
    addWheel(root, 1.22, -0.68, 0.31, 0.21, tire, rim);
  } else if (cat === 'ICU') {
    // Extended Dual-Axle Mobile Intensive Care Unit (blue/cyan/navy clinical rig)
    const navy = stdMat(0x0f3b66, { roughness: 0.34, metalness: 0.28 });
    const cyan = stdMat(0x0ea5e9, { roughness: 0.28, metalness: 0.25 });

    addBox(root, 4.4, 0.28, 1.56, darkMetal, -0.05, 0.42, 0);
    // Extra-long high-roof ICU module
    addBox(root, 3.3, 1.78, 1.66, white, -0.55, 1.38, 0);
    addBox(root, 3.24, 0.14, 1.58, navy, -0.55, 2.32, 0);
    // Heavy-duty raised cab
    addBox(root, 1.04, 1.28, 1.48, white, 1.62, 1.1, 0);
    addBox(root, 0.54, 0.72, 1.42, white, 2.24, 0.8, 0);
    const ws = addBox(root, 0.08, 0.56, 1.28, glass, 2.1, 1.4, 0, false);
    ws.rotation.z = 0.26;
    for (const s of [-1, 1]) {
      addBox(root, 0.66, 0.48, 0.04, glass, 1.56, 1.36, s * 0.74, false);
      addBox(root, 3.34, 0.22, 0.025, navy, -0.55, 0.88, s * 0.835, false);
      addBox(root, 3.34, 0.09, 0.03, cyan, -0.55, 1.06, s * 0.838, false);
      addMedicalCross(root, cyan, -0.55, 1.62, s * 0.84, 1.3);
      addBox(root, 0.08, 0.16, 0.28, headLight, 2.5, 0.72, s * 0.5, false);
    }
    // Dual rooftop HVAC & telemetry pods
    addBox(root, 0.85, 0.24, 0.96, white, -1.35, 2.48, 0);
    addBox(root, 0.65, 0.18, 0.82, cyan, -0.15, 2.45, 0);
    addBox(root, 0.05, 0.34, 0.9, darkMetal, 2.52, 0.74, 0, false);
    addBox(root, 0.05, 0.16, 0.24, tailLight, -2.21, 0.7, -0.64, false);
    addBox(root, 0.05, 0.16, 0.24, tailLight, -2.21, 0.7, 0.64, false);
    addLightBar(root, 1.02, 2.44, 1.32, darkMetal, 0x0284c7, 0xef4444);
    // Heavy-duty DUAL rear axle + front axle
    addWheel(root, -1.62, 0.78, 0.36, 0.25, tire, rim);
    addWheel(root, -1.62, -0.78, 0.36, 0.25, tire, rim);
    addWheel(root, -0.78, 0.78, 0.36, 0.25, tire, rim);
    addWheel(root, -0.78, -0.78, 0.36, 0.25, tire, rim);
    addWheel(root, 1.72, 0.76, 0.36, 0.25, tire, rim);
    addWheel(root, 1.72, -0.76, 0.36, 0.25, tire, rim);
  } else if (cat === 'NEONATAL') {
    // Smooth Specialist Neonatal Coach (violet/teal + glowing incubator skylight dome!)
    const violet = stdMat(0x6d28d9, { roughness: 0.32, metalness: 0.2 });
    const teal = stdMat(0x14b8a6, { roughness: 0.28, metalness: 0.18 });
    const domeGlass = stdMat(0x67e8f9, {
      roughness: 0.08,
      metalness: 0.35,
      transparent: true,
      opacity: 0.78,
      emissive: 0x06b6d4,
      emissiveIntensity: 0.22,
    });

    addBox(root, 3.55, 0.22, 1.42, darkMetal, 0.0, 0.34, 0);
    // Smooth rounded-proportion specialist module
    addBox(root, 2.45, 1.48, 1.48, white, -0.42, 1.18, 0);
    // Signature glowing skylight incubator dome
    const dome = new THREE.Mesh(
      new THREE.CylinderGeometry(0.46, 0.56, 0.28, 20),
      domeGlass
    );
    dome.position.set(-0.48, 2.04, 0);
    root.add(dome);
    // Rounded aero cab nose
    addBox(root, 0.94, 1.08, 1.38, white, 1.24, 0.98, 0);
    addBox(root, 0.48, 0.58, 1.32, white, 1.78, 0.7, 0);
    const ws = addBox(root, 0.08, 0.54, 1.22, glass, 1.66, 1.24, 0, false);
    ws.rotation.z = 0.36;
    for (const s of [-1, 1]) {
      addBox(root, 0.62, 0.42, 0.03, glass, 1.2, 1.2, s * 0.695, false);
      addBox(root, 2.48, 0.18, 0.025, violet, -0.42, 0.84, s * 0.745, false);
      addBox(root, 2.48, 0.08, 0.028, teal, -0.42, 1.02, s * 0.748, false);
      addMedicalCross(root, violet, -0.42, 1.44, s * 0.75, 1.0);
      addBox(root, 0.08, 0.14, 0.26, headLight, 2.01, 0.66, s * 0.46, false);
    }
    addBox(root, 0.05, 0.14, 0.22, tailLight, -1.66, 0.64, -0.58, false);
    addBox(root, 0.05, 0.14, 0.22, tailLight, -1.66, 0.64, 0.58, false);
    addLightBar(root, 0.72, 1.98, 1.18, darkMetal, 0x8b5cf6, 0x14b8a6);
    addWheel(root, -0.96, 0.72, 0.32, 0.22, tire, rim);
    addWheel(root, -0.96, -0.72, 0.32, 0.22, tire, rim);
    addWheel(root, 1.32, 0.7, 0.32, 0.22, tire, rim);
    addWheel(root, 1.32, -0.7, 0.32, 0.22, tire, rim);
  } else {
    // FIRST_RESPONDER — Agile Rapid-Response 4×4 Emergency SUV
    const teal = stdMat(0x0f766e, { roughness: 0.34, metalness: 0.22 });
    const lime = stdMat(0xf59e0b, { roughness: 0.3, emissive: 0xd97706, emissiveIntensity: 0.12 });

    addBox(root, 3.05, 0.24, 1.34, darkMetal, 0.0, 0.4, 0);
    // Lower SUV body
    addBox(root, 2.95, 0.68, 1.4, white, -0.05, 0.84, 0);
    // Sculpted SUV cabin greenhouse
    addBox(root, 2.02, 0.58, 1.28, white, -0.28, 1.46, 0);
    const ws = addBox(root, 0.08, 0.56, 1.18, glass, 0.75, 1.46, 0, false);
    ws.rotation.z = 0.44;
    // Matte tactical bull bar
    addBox(root, 0.18, 0.42, 1.18, darkMetal, 1.54, 0.68, 0);
    // Roof rack & medical jump-kit box
    addBox(root, 1.45, 0.08, 1.06, darkMetal, -0.45, 1.8, 0);
    addBox(root, 0.62, 0.22, 0.72, teal, -0.78, 1.94, 0);
    for (const s of [-1, 1]) {
      addBox(root, 1.72, 0.38, 0.03, glass, -0.26, 1.44, s * 0.645, false);
      addBox(root, 2.98, 0.16, 0.025, teal, -0.05, 0.78, s * 0.705, false);
      addBox(root, 2.98, 0.06, 0.028, lime, -0.05, 0.91, s * 0.708, false);
      addMedicalCross(root, teal, -0.78, 0.98, s * 0.71, 0.68);
      addBox(root, 0.08, 0.14, 0.26, headLight, 1.43, 0.88, s * 0.46, false);
    }
    addBox(root, 0.05, 0.14, 0.22, tailLight, -1.53, 0.9, -0.52, false);
    addBox(root, 0.05, 0.14, 0.22, tailLight, -1.53, 0.9, 0.52, false);
    addLightBar(root, 0.14, 1.88, 1.04, darkMetal, 0xf59e0b, 0x0d9488);
    // Larger rugged 4×4 wheels
    addWheel(root, -0.96, 0.7, 0.37, 0.26, tire, rim);
    addWheel(root, -0.96, -0.7, 0.37, 0.26, tire, rim);
    addWheel(root, 0.98, 0.7, 0.37, 0.26, tire, rim);
    addWheel(root, 0.98, -0.7, 0.37, 0.26, tire, rim);
  }

  return root;
}

export function disposeVehicleGroup(group: THREE.Group): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  group.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) geometries.add(mesh.geometry);
    if (Array.isArray(mesh.material)) mesh.material.forEach((m) => materials.add(m));
    else if (mesh.material) materials.add(mesh.material);
  });
  geometries.forEach((g) => g.dispose());
  materials.forEach((m) => m.dispose());
}
