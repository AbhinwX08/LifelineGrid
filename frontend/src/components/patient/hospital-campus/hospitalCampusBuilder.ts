import * as THREE from 'three';

export type CampusZoneId =
  | 'main-hospital'
  | 'emergency-dept'
  | 'ambulance-entrance'
  | 'medical-wing'
  | 'main-entrance';

export interface CampusHotspotMeta {
  id: CampusZoneId;
  label: string;
  shortLabel: string;
  subtitle: string;
  description: string;
  anchor: [number, number, number];
  accent: string;
  note?: string;
}

export const CAMPUS_HOTSPOTS: readonly CampusHotspotMeta[] = [
  {
    id: 'main-hospital',
    label: 'Main Hospital',
    shortLabel: 'Main Hospital',
    subtitle: 'Central Care Tower',
    description:
      'Primary inpatient and diagnostics tower connected via glazed sky-bridges to surrounding specialist wings.',
    anchor: [0, 3.62, 0.2],
    accent: '#077d73',
    note: 'Architectural demo model — live capacity is verified separately in your hospital view.',
  },
  {
    id: 'medical-wing',
    label: 'Medical Wing',
    shortLabel: 'Medical Wing',
    subtitle: 'Connected Outpatient & Care Wing',
    description:
      'Harmonised multi-level wing featuring curved facades, glazed corridors, and a landscaped rooftop garden terrace.',
    anchor: [-2.7, 2.2, -0.05],
    accent: '#008e84',
    note: 'Use Find Nearby Hospitals to view seeded partner facilities.',
  },
  {
    id: 'emergency-dept',
    label: 'Emergency Department',
    shortLabel: 'Emergency Dept',
    subtitle: 'Dedicated Triage Pavilion',
    description:
      'Ground-level emergency pavilion with separate access driveway and sheltered arrival canopy for rapid intake.',
    anchor: [2.58, 1.8, 1.1],
    accent: '#d7263d',
    note: 'In a real emergency, call 112 or 108 immediately.',
  },
  {
    id: 'ambulance-entrance',
    label: 'Ambulance Entrance',
    shortLabel: 'Ambulance Bay',
    subtitle: 'Direct Fleet Access Point',
    description:
      'Dedicated ambulance arrival bay separated from pedestrian traffic to coordinate smooth handover workflows.',
    anchor: [1.85, 0.88, 2.15],
    accent: '#0a6c7a',
    note: 'Prototype coordination preview — not live GPS tracking.',
  },
  {
    id: 'main-entrance',
    label: 'Main Entrance',
    shortLabel: 'Main Entrance',
    subtitle: 'Glass Atrium & Drop-Off Plaza',
    description:
      'Sheltered curved colonnade overlooking a calm landscaped drop-off roundabout for visitors and patients.',
    anchor: [0.0, 1.24, 1.9],
    accent: '#077d73',
    note: 'Accessible entrance ramp and covered arrival canopy.',
  },
] as const;

export interface BuiltCampus {
  root: THREE.Group;
  baseGroup: THREE.Group;
  towerGroup: THREE.Group;
  wingsGroup: THREE.Group;
  emergencyGroup: THREE.Group;
  detailsGroup: THREE.Group;
  zoneGroups: Record<CampusZoneId, THREE.Group>;
  interactiveMeshes: THREE.Object3D[];
  dispose: () => void;
}

/** Strict vertical layer constants — zero coplanar overlap anywhere in the scene. */
const Y_LOWER_RIM_TOP = -0.18;
const Y_BASE_TOP = 0.0;
const Y_LAWN_TOP = 0.045;
const Y_ROAD_TOP = 0.072;
const Y_SIDE_ROAD_TOP = 0.066;
const Y_BAY_PAD_TOP = 0.082;
const Y_WALKWAY_TOP = 0.092;
const Y_CROSSWALK_Y = 0.076;
const Y_BUILDING_BASE = Y_LAWN_TOP;

/** Creates a crisp rounded-rectangle THREE.Shape centered at (0, 0). */
function roundedRectShape(w: number, d: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  const hw = w / 2;
  const hd = d / 2;
  const rad = Math.min(r, hw, hd);
  s.moveTo(-hw + rad, -hd);
  s.lineTo(hw - rad, -hd);
  s.quadraticCurveTo(hw, -hd, hw, -hd + rad);
  s.lineTo(hw, hd - rad);
  s.quadraticCurveTo(hw, hd, hw - rad, hd);
  s.lineTo(-hw + rad, hd);
  s.quadraticCurveTo(-hw, hd, -hw, hd - rad);
  s.lineTo(-hw, -hd + rad);
  s.quadraticCurveTo(-hw, -hd, -hw + rad, -hd);
  return s;
}

/** Creates a unified plus-sign cross shape (no overlapping boxes -> zero Z-fighting). */
function medicalCrossShape(armLength: number, armWidth: number): THREE.Shape {
  const h = armLength / 2;
  const t = armWidth / 2;
  const s = new THREE.Shape();
  s.moveTo(-t, -h);
  s.lineTo(t, -h);
  s.lineTo(t, -t);
  s.lineTo(h, -t);
  s.lineTo(h, t);
  s.lineTo(t, t);
  s.lineTo(t, h);
  s.lineTo(-t, h);
  s.lineTo(-t, t);
  s.lineTo(-h, t);
  s.lineTo(-h, -t);
  s.lineTo(-t, -t);
  s.closePath();
  return s;
}

/** Creates a sculpted D-curved tower footprint (curved front facing +Z). */
function curvedTowerShape(w: number, d: number, frontCurve: number, backRadius: number): THREE.Shape {
  const s = new THREE.Shape();
  const hw = w / 2;
  const hd = d / 2;
  s.moveTo(-hw + backRadius, -hd);
  s.lineTo(hw - backRadius, -hd);
  s.quadraticCurveTo(hw, -hd, hw, -hd + backRadius);
  s.lineTo(hw, hd - frontCurve * 0.45);
  s.quadraticCurveTo(hw * 0.62, hd + frontCurve * 0.55, 0, hd + frontCurve * 0.62);
  s.quadraticCurveTo(-hw * 0.62, hd + frontCurve * 0.55, -hw, hd - frontCurve * 0.45);
  s.lineTo(-hw, -hd + backRadius);
  s.quadraticCurveTo(-hw, -hd, -hw + backRadius, -hd);
  return s;
}

/** Creates the sculpted organic rounded-squircle base platform. */
function organicBaseShape(rx: number, rz: number): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(-rx * 0.62, -rz * 0.92);
  s.bezierCurveTo(-rx * 0.1, -rz * 1.04, rx * 0.35, -rz * 0.98, rx * 0.72, -rz * 0.78);
  s.bezierCurveTo(rx * 1.06, -rz * 0.56, rx * 1.08, -rz * 0.04, rx * 0.96, rz * 0.38);
  s.bezierCurveTo(rx * 0.84, rz * 0.82, rx * 0.4, rz * 1.02, -rx * 0.04, rz * 1.0);
  s.bezierCurveTo(-rx * 0.52, rz * 0.98, -rx * 0.94, rz * 0.74, -rx * 1.02, rz * 0.24);
  s.bezierCurveTo(-rx * 1.08, -rz * 0.28, -rx * 0.96, -rz * 0.74, -rx * 0.62, -rz * 0.92);
  return s;
}

function makeCanvasTexture(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) draw(ctx, width, height);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 4;
  return tex;
}

function tagZone(obj: THREE.Object3D, zoneId: CampusZoneId, list: THREE.Object3D[]) {
  obj.traverse((child) => {
    child.userData.zoneId = zoneId;
    if ((child as THREE.Mesh).isMesh) {
      list.push(child);
    }
  });
}

/**
 * Extrudes a 2D shape vertically upward so its EXACT top face sits at `topY`
 * and its bottom sits cleanly below — zero guesswork about bevel offsets!
 */
function buildSlabWithTopY(
  shape: THREE.Shape,
  thickness: number,
  topY: number,
  material: THREE.Material,
  bevelSize = 0,
  bevelThickness = 0,
  castShadow = true,
  receiveShadow = true
): THREE.Mesh {
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.005, thickness - bevelThickness * 2),
    bevelEnabled: bevelSize > 0 && bevelThickness > 0,
    bevelThickness,
    bevelSize,
    bevelSegments: 2,
    curveSegments: 24,
  });
  geo.rotateX(-Math.PI / 2);
  geo.computeBoundingBox();
  const bbMaxY = geo.boundingBox?.max.y ?? thickness;
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.y = topY - bbMaxY;
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  return mesh;
}

/** Extrudes a vertical architectural block whose EXACT bottom sits at `baseY`. */
function buildBuildingFromBase(
  shape: THREE.Shape,
  height: number,
  baseY: number,
  material: THREE.Material,
  bevelSize = 0.035,
  bevelThickness = 0.035,
  castShadow = true,
  receiveShadow = true
): THREE.Mesh {
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.01, height - bevelThickness * 2),
    bevelEnabled: bevelSize > 0 && bevelThickness > 0,
    bevelThickness,
    bevelSize,
    bevelSegments: 3,
    curveSegments: 24,
  });
  geo.rotateX(-Math.PI / 2);
  geo.computeBoundingBox();
  const bbMinY = geo.boundingBox?.min.y ?? 0;
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.y = baseY - bbMinY;
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  return mesh;
}

function createTree(
  x: number,
  y: number,
  z: number,
  scale: number,
  trunkMat: THREE.Material,
  foliageA: THREE.Material,
  foliageB: THREE.Material,
  trunkGeo: THREE.BufferGeometry,
  crownGeo1: THREE.BufferGeometry,
  crownGeo2: THREE.BufferGeometry,
  crownGeo3: THREE.BufferGeometry
): THREE.Group {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(trunkGeo, trunkMat);
  trunk.position.y = 0.14;
  trunk.castShadow = true;
  g.add(trunk);

  const c1 = new THREE.Mesh(crownGeo1, foliageA);
  c1.position.set(0, 0.36, 0);
  c1.scale.set(1.06, 0.92, 1.02);
  c1.castShadow = true;
  c1.receiveShadow = true;
  g.add(c1);

  const c2 = new THREE.Mesh(crownGeo2, foliageB);
  c2.position.set(0.09, 0.45, 0.06);
  c2.castShadow = true;
  g.add(c2);

  const c3 = new THREE.Mesh(crownGeo3, foliageA);
  c3.position.set(-0.08, 0.42, -0.05);
  c3.castShadow = true;
  g.add(c3);

  g.position.set(x, y, z);
  g.scale.setScalar(scale);
  return g;
}

function createAmbulance(
  whiteMat: THREE.Material,
  glassMat: THREE.Material,
  tealMat: THREE.Material,
  redMat: THREE.Material,
  darkMat: THREE.Material
): THREE.Group {
  const amb = new THREE.Group();

  const body = buildBuildingFromBase(roundedRectShape(0.84, 0.44, 0.06), 0.42, 0.11, whiteMat, 0.02, 0.02);
  body.position.x = -0.14;
  amb.add(body);

  const cab = buildBuildingFromBase(roundedRectShape(0.36, 0.4, 0.06), 0.3, 0.11, whiteMat, 0.02, 0.02);
  cab.position.x = 0.36;
  amb.add(cab);

  const windshield = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.15, 0.32), glassMat);
  windshield.position.set(0.515, 0.3, 0);
  windshield.rotation.z = 0.2;
  amb.add(windshield);

  const tealStripe = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.044, 0.49), tealMat);
  tealStripe.position.set(-0.14, 0.24, 0);
  amb.add(tealStripe);

  const redStripe = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.024, 0.492), redMat);
  redStripe.position.set(-0.14, 0.295, 0);
  amb.add(redStripe);

  // Unified side medical cross (extruded slightly proud of body wall)
  const crossGeo = new THREE.ExtrudeGeometry(medicalCrossShape(0.11, 0.036), {
    depth: 0.502,
    bevelEnabled: false,
  });
  crossGeo.translate(0, 0, -0.251);
  const crossMesh = new THREE.Mesh(crossGeo, redMat);
  crossMesh.position.set(-0.14, 0.4, 0);
  amb.add(crossMesh);

  const bar = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.04, 0.24), redMat);
  bar.position.set(0.24, 0.55, 0);
  amb.add(bar);

  const wheelGeo = new THREE.CylinderGeometry(0.075, 0.075, 0.06, 14);
  wheelGeo.rotateX(Math.PI / 2);
  for (const [wx, wy, wz] of [
    [-0.36, 0.075, 0.22],
    [-0.36, 0.075, -0.22],
    [0.36, 0.075, 0.21],
    [0.36, 0.075, -0.21],
  ] as const) {
    const wheel = new THREE.Mesh(wheelGeo, darkMat);
    wheel.position.set(wx, wy, wz);
    wheel.castShadow = true;
    amb.add(wheel);
  }

  return amb;
}

export function buildHospitalCampus(simplified = false): BuiltCampus {
  const root = new THREE.Group();
  const baseGroup = new THREE.Group();
  const towerGroup = new THREE.Group();
  const wingsGroup = new THREE.Group();
  const emergencyGroup = new THREE.Group();
  const detailsGroup = new THREE.Group();

  const mainHospitalZone = new THREE.Group();
  const medicalWingZone = new THREE.Group();
  const emergencyZone = new THREE.Group();
  const ambulanceZone = new THREE.Group();
  const mainEntranceZone = new THREE.Group();

  const interactiveMeshes: THREE.Object3D[] = [];
  const textures: THREE.Texture[] = [];
  const materials = new Set<THREE.Material>();
  const geometries = new Set<THREE.BufferGeometry>();

  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.add(m);
    return m;
  };
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.add(g);
    return g;
  };

  // --- Deterministic Architectural Materials (LifelineGrid Mint/Aqua/Teal) ---
  const whiteArch = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xf6f9f9, roughness: 0.74, metalness: 0.02 })
  );
  const warmWhite = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xe9f1f0, roughness: 0.78, metalness: 0.02 })
  );
  const trimSlate = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xc5d6d7, roughness: 0.64, metalness: 0.06 })
  );
  const baseRimMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xf7fbfb, roughness: 0.72, metalness: 0.02 })
  );
  const baseUnderMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xd0e2e2, roughness: 0.86, metalness: 0.02 })
  );
  const grassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x8ec899,
      roughness: 0.94,
      metalness: 0.0,
    })
  );
  const foliageA = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x5ea575, roughness: 0.88, metalness: 0.0 })
  );
  const foliageB = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x79bd8a, roughness: 0.86, metalness: 0.0 })
  );
  const trunkMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x7c8a85, roughness: 0.92, metalness: 0.0 })
  );
  const roadMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x5d727a,
      roughness: 0.9,
      metalness: 0.03,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  const sideRoadMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x62777f,
      roughness: 0.9,
      metalness: 0.03,
    })
  );
  const roadLightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xdde7e7,
      roughness: 0.82,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );
  // Crisp, stable solid-feel architectural glass (opaque-ish low alpha prevents depth sorting pop)
  const aquaGlass = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x6ccbc5,
      roughness: 0.22,
      metalness: 0.14,
      clearcoat: 0.55,
      clearcoatRoughness: 0.22,
    })
  );
  const bridgeGlass = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x92ded9,
      roughness: 0.2,
      metalness: 0.1,
      transparent: true,
      opacity: 0.72,
      depthWrite: true,
    })
  );
  const tealAccent = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x0b8a80, roughness: 0.48, metalness: 0.1 })
  );
  const mintCross = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x24c6b7,
      emissive: 0x0f8a81,
      emissiveIntensity: 0.28,
      roughness: 0.36,
      metalness: 0.08,
    })
  );
  const coralAccent = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd94554,
      emissive: 0x731d27,
      emissiveIntensity: 0.15,
      roughness: 0.44,
      metalness: 0.06,
    })
  );
  const solarMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x2d5a67, roughness: 0.28, metalness: 0.46 })
  );
  const darkWheelMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x27363d, roughness: 0.84, metalness: 0.08 })
  );
  const waterMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x57c5c2,
      roughness: 0.14,
      metalness: 0.05,
      clearcoat: 0.85,
    })
  );

  // Subtle deterministic lawn texture (gentle tonal variation, zero noise/shimmer)
  const lawnTex = makeCanvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#92cc9c';
    ctx.fillRect(0, 0, w, h);
    const grad = ctx.createRadialGradient(w * 0.5, h * 0.48, 12, w * 0.5, h * 0.5, w * 0.62);
    grad.addColorStop(0, 'rgba(255, 255, 255, 0.08)');
    grad.addColorStop(1, 'rgba(54, 118, 78, 0.12)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  });
  textures.push(lawnTex);
  grassMat.map = lawnTex;

  const helipadTex = makeCanvasTexture(256, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#d3e2e3';
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 114, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#0b8a80';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 92, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(88, 68, 22, 120);
    ctx.fillRect(146, 68, 22, 120);
    ctx.fillRect(88, 117, 80, 22);
  });
  textures.push(helipadTex);

  const hospitalSignTex = makeCanvasTexture(512, 96, (ctx, w, h) => {
    ctx.fillStyle = '#0b7b73';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 44px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('HOSPITAL', w / 2, h / 2 + 2);
  });
  textures.push(hospitalSignTex);

  const emergencySignTex = makeCanvasTexture(512, 96, (ctx, w, h) => {
    ctx.fillStyle = '#d43c4b';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 42px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('EMERGENCY', w / 2, h / 2 + 2);
  });
  textures.push(emergencySignTex);

  const shadowTex = makeCanvasTexture(256, 256, (ctx, w, h) => {
    const grad = ctx.createRadialGradient(w / 2, h / 2, 22, w / 2, h / 2, 124);
    grad.addColorStop(0, 'rgba(7, 51, 63, 0.2)');
    grad.addColorStop(0.6, 'rgba(7, 51, 63, 0.06)');
    grad.addColorStop(1, 'rgba(7, 51, 63, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  });
  textures.push(shadowTex);

  // Shared tree geometries (low draw-call / memory footprint, zero regeneration)
  const treeTrunkGeo = trackGeo(new THREE.CylinderGeometry(0.036, 0.052, 0.28, 8));
  const treeCrown1Geo = trackGeo(new THREE.SphereGeometry(0.2, 12, 10));
  const treeCrown2Geo = trackGeo(new THREE.SphereGeometry(0.14, 10, 8));
  const treeCrown3Geo = trackGeo(new THREE.SphereGeometry(0.12, 10, 8));

  // =========================================================================
  // 1. SCULPTED FLOATING ARCHITECTURAL BASE — STRICT NON-OVERLAPPING STACK
  // =========================================================================
  const lowerRim = buildSlabWithTopY(
    organicBaseShape(4.22, 2.94),
    0.16,
    Y_LOWER_RIM_TOP,
    baseUnderMat,
    0.04,
    0.03,
    false,
    true
  );
  baseGroup.add(lowerRim);

  const outerBase = buildSlabWithTopY(
    organicBaseShape(4.45, 3.15),
    0.22,
    Y_BASE_TOP,
    baseRimMat,
    0.08,
    0.05,
    false,
    true
  );
  baseGroup.add(outerBase);

  // Lawn sits strictly +0.045 units ABOVE white base plinth (zero Z-fighting!)
  const lawn = buildSlabWithTopY(
    organicBaseShape(4.06, 2.8),
    Y_LAWN_TOP,
    Y_LAWN_TOP,
    grassMat,
    0.025,
    0.01,
    false,
    true
  );
  baseGroup.add(lawn);

  // Soft static ground shadow well underneath the plinth
  const shadowDiscMat = trackMat(
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })
  );
  const shadowDisc = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(10.6, 7.6)), shadowDiscMat);
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = -0.64;
  baseGroup.add(shadowDisc);

  // Side access roads (strictly below main roundabout plaza -> zero coplanar overlap)
  const sideRoadL = buildSlabWithTopY(
    roundedRectShape(2.45, 0.44, 0.2),
    0.022,
    Y_SIDE_ROAD_TOP,
    sideRoadMat,
    0,
    0,
    false,
    true
  );
  sideRoadL.position.set(-1.72, sideRoadL.position.y, 1.56);
  sideRoadL.rotation.y = -0.18;
  baseGroup.add(sideRoadL);

  const sideRoadR = buildSlabWithTopY(
    roundedRectShape(2.55, 0.46, 0.2),
    0.022,
    Y_SIDE_ROAD_TOP,
    sideRoadMat,
    0,
    0,
    false,
    true
  );
  sideRoadR.position.set(1.82, sideRoadR.position.y, 1.62);
  sideRoadR.rotation.y = 0.22;
  baseGroup.add(sideRoadR);

  // Main roundabout asphalt plaza (strictly above side roads & lawn)
  const mainPlazaShape = new THREE.Shape();
  mainPlazaShape.absellipse(0, 1.55, 2.42, 0.9, 0, Math.PI * 2, false, 0);
  const plaza = buildSlabWithTopY(mainPlazaShape, 0.026, Y_ROAD_TOP, roadMat, 0, 0, false, true);
  baseGroup.add(plaza);

  // Light walkway linking main entrance to plaza (strictly above plaza)
  const walkway = buildSlabWithTopY(
    roundedRectShape(2.18, 0.72, 0.14),
    0.028,
    Y_WALKWAY_TOP,
    roadLightMat,
    0,
    0,
    false,
    true
  );
  walkway.position.set(0, walkway.position.y, 0.96);
  baseGroup.add(walkway);

  // Pedestrian crosswalk stripes (clearly above plaza, outside walkway)
  const stripeGeo = trackGeo(new THREE.BoxGeometry(0.08, 0.008, 0.3));
  for (let i = -2; i <= 2; i++) {
    const stripe = new THREE.Mesh(stripeGeo, roadLightMat);
    stripe.position.set(i * 0.16, Y_CROSSWALK_Y, 1.98);
    stripe.receiveShadow = true;
    baseGroup.add(stripe);
  }

  // Roundabout landscaped island + calm static fountain basin
  const islandOuter = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.56, 0.6, 0.065, 28)),
    roadLightMat
  );
  islandOuter.position.set(0, Y_ROAD_TOP + 0.032, 1.98);
  islandOuter.receiveShadow = true;
  baseGroup.add(islandOuter);

  const islandLawn = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.46, 0.46, 0.035, 28)),
    grassMat
  );
  islandLawn.position.set(0, Y_ROAD_TOP + 0.072, 1.98);
  islandLawn.receiveShadow = true;
  baseGroup.add(islandLawn);

  const fountainBasin = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.26, 0.22, 0.09, 24)),
    whiteArch
  );
  fountainBasin.position.set(0, Y_ROAD_TOP + 0.125, 1.98);
  fountainBasin.castShadow = true;
  fountainBasin.receiveShadow = true;
  baseGroup.add(fountainBasin);

  const fountainWater = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.215, 0.215, 0.02, 24)),
    waterMat
  );
  fountainWater.position.set(0, Y_ROAD_TOP + 0.168, 1.98);
  baseGroup.add(fountainWater);

  // =========================================================================
  // 2. CENTRAL MEDICAL TOWER (Hero Focal Point)
  // =========================================================================
  const towerGlassCore = buildBuildingFromBase(
    curvedTowerShape(2.08, 1.64, 0.54, 0.26),
    2.74,
    Y_BUILDING_BASE,
    aquaGlass,
    0.015,
    0.015
  );
  towerGlassCore.position.z = -0.05;
  mainHospitalZone.add(towerGlassCore);

  // Horizontal architectural floor slabs wrapping the curved glass cleanly
  for (let fl = 0; fl <= 6; fl++) {
    const slab = buildBuildingFromBase(
      curvedTowerShape(2.18, 1.72, 0.6, 0.28),
      0.065,
      Y_BUILDING_BASE + 0.08 + fl * 0.42,
      fl === 6 ? whiteArch : warmWhite,
      0.015,
      0.012
    );
    slab.position.z = -0.05;
    mainHospitalZone.add(slab);
  }

  // Sculptural white side fins
  for (const side of [-1, 1]) {
    const fin = buildBuildingFromBase(
      roundedRectShape(0.32, 1.56, 0.1),
      2.88,
      Y_BUILDING_BASE,
      whiteArch,
      0.035,
      0.035
    );
    fin.position.set(side * 1.16, fin.position.y, -0.18);
    mainHospitalZone.add(fin);
  }

  const backCore = buildBuildingFromBase(
    roundedRectShape(1.92, 0.34, 0.1),
    2.84,
    Y_BUILDING_BASE,
    whiteArch,
    0.03,
    0.03
  );
  backCore.position.z = -0.84;
  mainHospitalZone.add(backCore);

  // Subtle vertical mullion ribs on front curve (strictly proud of glass)
  const ribGeo = trackGeo(new THREE.BoxGeometry(0.032, 2.58, 0.06));
  for (const mx of [-0.62, -0.31, 0, 0.31, 0.62]) {
    const rib = new THREE.Mesh(ribGeo, trimSlate);
    const curveZ = 0.8 + (1 - Math.pow(mx / 1.05, 2)) * 0.34;
    rib.position.set(mx, Y_BUILDING_BASE + 1.38, curveZ);
    mainHospitalZone.add(rib);
  }

  // Crown parapet + rooftop helipad
  const crownTopY = Y_BUILDING_BASE + 3.06;
  const crown = buildSlabWithTopY(
    curvedTowerShape(2.38, 1.88, 0.64, 0.3),
    0.18,
    crownTopY,
    whiteArch,
    0.035,
    0.03
  );
  crown.position.z = -0.08;
  mainHospitalZone.add(crown);

  const helipadMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: helipadTex,
      roughness: 0.8,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  const helipadMesh = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.66, 36)), helipadMat);
  helipadMesh.rotation.x = -Math.PI / 2;
  helipadMesh.position.set(0, crownTopY + 0.025, -0.06);
  helipadMesh.receiveShadow = true;
  mainHospitalZone.add(helipadMesh);

  const mech = buildBuildingFromBase(
    roundedRectShape(0.66, 0.38, 0.06),
    0.22,
    crownTopY,
    trimSlate,
    0.02,
    0.02
  );
  mech.position.set(-0.55, mech.position.y, -0.78);
  mainHospitalZone.add(mech);

  const roofGarden = buildSlabWithTopY(
    roundedRectShape(1.48, 0.24, 0.08),
    0.035,
    crownTopY + 0.035,
    grassMat,
    0.01,
    0.008,
    false,
    true
  );
  roofGarden.position.set(0.08, roofGarden.position.y, 0.7);
  mainHospitalZone.add(roofGarden);

  // Unified 3D medical cross on curved glass façade (zero overlapping boxes)
  const facadeCrossGeo = trackGeo(
    new THREE.ExtrudeGeometry(medicalCrossShape(0.54, 0.175), {
      depth: 0.09,
      bevelEnabled: true,
      bevelSize: 0.012,
      bevelThickness: 0.012,
      bevelSegments: 2,
    })
  );
  const facadeCross = new THREE.Mesh(facadeCrossGeo, mintCross);
  facadeCross.position.set(0, Y_BUILDING_BASE + 2.02, 1.12);
  mainHospitalZone.add(facadeCross);

  towerGroup.add(mainHospitalZone);
  tagZone(mainHospitalZone, 'main-hospital', interactiveMeshes);

  // =========================================================================
  // 3. MAIN ENTRANCE COLONNADE CANOPY
  // =========================================================================
  const lobbyBase = buildBuildingFromBase(
    roundedRectShape(1.55, 0.6, 0.14),
    0.58,
    Y_BUILDING_BASE,
    aquaGlass,
    0.02,
    0.02
  );
  lobbyBase.position.z = 0.96;
  mainEntranceZone.add(lobbyBase);

  const canopy = buildBuildingFromBase(
    roundedRectShape(2.14, 0.92, 0.22),
    0.11,
    Y_BUILDING_BASE + 0.6,
    whiteArch,
    0.03,
    0.025
  );
  canopy.position.z = 1.18;
  mainEntranceZone.add(canopy);

  const canopyTrim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.75, 0.042, 0.06)), tealAccent);
  canopyTrim.position.set(0, Y_BUILDING_BASE + 0.68, 1.66);
  mainEntranceZone.add(canopyTrim);

  const hospitalSignMat = trackMat(
    new THREE.MeshStandardMaterial({ map: hospitalSignTex, roughness: 0.44, metalness: 0.04 })
  );
  const hospitalSign = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.96, 0.18, 0.05)), hospitalSignMat);
  hospitalSign.position.set(0, Y_BUILDING_BASE + 0.82, 1.56);
  mainEntranceZone.add(hospitalSign);

  const colGeo = trackGeo(new THREE.CylinderGeometry(0.036, 0.042, 0.62, 10));
  for (const cx of [-0.88, -0.44, 0.44, 0.88]) {
    const col = new THREE.Mesh(colGeo, whiteArch);
    col.position.set(cx, Y_BUILDING_BASE + 0.31, 1.48);
    col.castShadow = true;
    mainEntranceZone.add(col);
  }

  towerGroup.add(mainEntranceZone);
  tagZone(mainEntranceZone, 'main-entrance', interactiveMeshes);

  // =========================================================================
  // 4. LEFT CONNECTED MEDICAL WING + SKY-BRIDGE
  // =========================================================================
  const leftWingBody = buildBuildingFromBase(
    roundedRectShape(1.9, 1.38, 0.18),
    1.5,
    Y_BUILDING_BASE,
    whiteArch,
    0.035,
    0.035
  );
  leftWingBody.position.set(-2.65, leftWingBody.position.y, -0.05);
  medicalWingZone.add(leftWingBody);

  // Protruding glass window bands (strictly proud of leftWingBody bevel!)
  const leftBandGeo = trackGeo(new THREE.BoxGeometry(1.68, 0.23, 1.52));
  for (let f = 0; f < 3; f++) {
    const band = new THREE.Mesh(leftBandGeo, aquaGlass);
    band.position.set(-2.65, Y_BUILDING_BASE + 0.32 + f * 0.44, -0.05);
    medicalWingZone.add(band);
  }

  // Vertical mullions strictly proud of glass bands
  const leftRibGeo = trackGeo(new THREE.BoxGeometry(0.08, 1.44, 1.56));
  for (const rx of [-3.22, -2.65, -2.08]) {
    const rib = new THREE.Mesh(leftRibGeo, warmWhite);
    rib.position.set(rx, Y_BUILDING_BASE + 0.75, -0.05);
    medicalWingZone.add(rib);
  }

  const leftRoofTopY = Y_BUILDING_BASE + 1.62;
  const leftRoof = buildSlabWithTopY(
    roundedRectShape(1.98, 1.46, 0.2),
    0.12,
    leftRoofTopY,
    warmWhite,
    0.03,
    0.025
  );
  leftRoof.position.set(-2.65, leftRoof.position.y, -0.05);
  medicalWingZone.add(leftRoof);

  const leftGarden = buildSlabWithTopY(
    roundedRectShape(1.48, 0.96, 0.14),
    0.04,
    leftRoofTopY + 0.04,
    grassMat,
    0.012,
    0.008,
    false,
    true
  );
  leftGarden.position.set(-2.7, leftGarden.position.y, -0.05);
  medicalWingZone.add(leftGarden);

  // Elevated glazed sky-bridge Left Wing -> Central Tower
  const bridgeL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.68, 0.32, 0.54)), bridgeGlass);
  bridgeL.position.set(-1.5, Y_BUILDING_BASE + 1.06, -0.1);
  medicalWingZone.add(bridgeL);
  const bridgeLRoof = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.7, 0.055, 0.6)), whiteArch);
  bridgeLRoof.position.set(-1.5, Y_BUILDING_BASE + 1.245, -0.1);
  medicalWingZone.add(bridgeLRoof);
  const bridgeLFloor = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.7, 0.06, 0.6)), trimSlate);
  bridgeLFloor.position.set(-1.5, Y_BUILDING_BASE + 0.87, -0.1);
  medicalWingZone.add(bridgeLFloor);

  medicalWingZone.add(
    createTree(-3.04, leftRoofTopY + 0.04, -0.22, 0.44, trunkMat, foliageA, foliageB, treeTrunkGeo, treeCrown1Geo, treeCrown2Geo, treeCrown3Geo)
  );
  medicalWingZone.add(
    createTree(-2.44, leftRoofTopY + 0.04, 0.12, 0.38, trunkMat, foliageB, foliageA, treeTrunkGeo, treeCrown1Geo, treeCrown2Geo, treeCrown3Geo)
  );

  wingsGroup.add(medicalWingZone);
  tagZone(medicalWingZone, 'medical-wing', interactiveMeshes);

  // =========================================================================
  // 5. RIGHT ANNEX WING + CYLINDRICAL GLASS STAIR TOWER
  // =========================================================================
  const rightWing = buildBuildingFromBase(
    roundedRectShape(1.75, 1.24, 0.18),
    1.62,
    Y_BUILDING_BASE,
    whiteArch,
    0.035,
    0.035
  );
  rightWing.position.set(2.38, rightWing.position.y, -0.46);
  wingsGroup.add(rightWing);

  const rightBandGeo = trackGeo(new THREE.BoxGeometry(1.54, 0.23, 1.38));
  for (let f = 0; f < 3; f++) {
    const band = new THREE.Mesh(rightBandGeo, aquaGlass);
    band.position.set(2.38, Y_BUILDING_BASE + 0.34 + f * 0.46, -0.46);
    wingsGroup.add(band);
  }

  const rightRoofTopY = Y_BUILDING_BASE + 1.73;
  const rightRoof = buildSlabWithTopY(
    roundedRectShape(1.82, 1.32, 0.18),
    0.11,
    rightRoofTopY,
    warmWhite,
    0.03,
    0.025
  );
  rightRoof.position.set(2.38, rightRoof.position.y, -0.46);
  wingsGroup.add(rightRoof);

  const rightGarden = buildSlabWithTopY(
    roundedRectShape(1.36, 0.72, 0.1),
    0.038,
    rightRoofTopY + 0.038,
    grassMat,
    0.01,
    0.008,
    false,
    true
  );
  rightGarden.position.set(2.38, rightGarden.position.y, -0.46);
  wingsGroup.add(rightGarden);

  wingsGroup.add(
    createTree(2.05, rightRoofTopY + 0.038, -0.48, 0.42, trunkMat, foliageA, foliageB, treeTrunkGeo, treeCrown1Geo, treeCrown2Geo, treeCrown3Geo)
  );

  const bridgeR = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.62, 0.32, 0.5)), bridgeGlass);
  bridgeR.position.set(1.38, Y_BUILDING_BASE + 1.14, -0.35);
  wingsGroup.add(bridgeR);
  const bridgeRRoof = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.64, 0.055, 0.56)), whiteArch);
  bridgeRRoof.position.set(1.38, Y_BUILDING_BASE + 1.325, -0.35);
  wingsGroup.add(bridgeRRoof);

  const cylGlass = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.36, 0.36, 2.75, 24)), aquaGlass);
  cylGlass.position.set(1.98, Y_BUILDING_BASE + 1.375, -1.52);
  cylGlass.castShadow = true;
  wingsGroup.add(cylGlass);

  const ringGeo = trackGeo(new THREE.CylinderGeometry(0.39, 0.39, 0.055, 24));
  for (let i = 0; i < 6; i++) {
    const ring = new THREE.Mesh(ringGeo, whiteArch);
    ring.position.set(1.98, Y_BUILDING_BASE + 0.28 + i * 0.48, -1.52);
    wingsGroup.add(ring);
  }
  const cylCap = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.41, 0.41, 0.12, 24)), whiteArch);
  cylCap.position.set(1.98, Y_BUILDING_BASE + 2.8, -1.52);
  wingsGroup.add(cylCap);

  // =========================================================================
  // 6. EMERGENCY DEPARTMENT PAVILION + AMBULANCE BAY
  // =========================================================================
  const edBody = buildBuildingFromBase(
    roundedRectShape(1.58, 1.22, 0.16),
    1.04,
    Y_BUILDING_BASE,
    whiteArch,
    0.032,
    0.032
  );
  edBody.position.set(2.58, edBody.position.y, 0.88);
  emergencyZone.add(edBody);

  const edGlass = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.46, 0.42, 1.36)), aquaGlass);
  edGlass.position.set(2.58, Y_BUILDING_BASE + 0.46, 0.88);
  emergencyZone.add(edGlass);

  const panelGeo = trackGeo(new THREE.BoxGeometry(0.36, 0.04, 0.62));
  for (let s = 0; s < 3; s++) {
    const panel = new THREE.Mesh(panelGeo, solarMat);
    panel.position.set(2.2 + s * 0.4, Y_BUILDING_BASE + 1.15, 0.78);
    panel.rotation.x = 0.22;
    panel.castShadow = true;
    emergencyZone.add(panel);
  }

  const edCanopy = buildBuildingFromBase(
    roundedRectShape(1.22, 0.72, 0.12),
    0.1,
    Y_BUILDING_BASE + 0.68,
    whiteArch,
    0.025,
    0.02
  );
  edCanopy.position.set(2.54, edCanopy.position.y, 1.62);
  emergencyZone.add(edCanopy);

  const edCoralBar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.26, 0.055, 0.75)), coralAccent);
  edCoralBar.position.set(2.54, Y_BUILDING_BASE + 0.8, 1.62);
  emergencyZone.add(edCoralBar);

  const edSignMat = trackMat(
    new THREE.MeshStandardMaterial({ map: emergencySignTex, roughness: 0.44, metalness: 0.04 })
  );
  const edSign = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.92, 0.18, 0.05)), edSignMat);
  edSign.position.set(2.54, Y_BUILDING_BASE + 0.93, 1.98);
  emergencyZone.add(edSign);

  const edColGeo = trackGeo(new THREE.CylinderGeometry(0.032, 0.038, 0.7, 10));
  for (const cx of [2.04, 3.04]) {
    const col = new THREE.Mesh(edColGeo, trimSlate);
    col.position.set(cx, Y_BUILDING_BASE + 0.35, 1.88);
    col.castShadow = true;
    emergencyZone.add(col);
  }

  emergencyGroup.add(emergencyZone);
  tagZone(emergencyZone, 'emergency-dept', interactiveMeshes);

  // Ambulance Bay Pad (strictly above side road -> zero flicker)
  const bayPad = buildSlabWithTopY(
    roundedRectShape(1.22, 0.66, 0.08),
    0.026,
    Y_BAY_PAD_TOP,
    roadLightMat,
    0,
    0,
    false,
    true
  );
  bayPad.position.set(1.9, bayPad.position.y, 2.02);
  bayPad.rotation.y = 0.22;
  ambulanceZone.add(bayPad);

  const ambulance = createAmbulance(whiteArch, aquaGlass, tealAccent, coralAccent, darkWheelMat);
  ambulance.position.set(1.88, Y_BAY_PAD_TOP, 2.0);
  ambulance.rotation.y = -0.34;
  ambulance.scale.setScalar(0.88);
  ambulanceZone.add(ambulance);

  emergencyGroup.add(ambulanceZone);
  tagZone(ambulanceZone, 'ambulance-entrance', interactiveMeshes);

  // =========================================================================
  // 7. DETERMINISTIC TREES & OUTDOOR SEATING
  // =========================================================================
  const treeCoords: [number, number, number, number][] = simplified
    ? [
        [-3.7, Y_LAWN_TOP, 1.15, 0.95],
        [-3.55, Y_LAWN_TOP, -1.1, 1.05],
        [-1.35, Y_LAWN_TOP, -1.65, 0.88],
        [3.65, Y_LAWN_TOP, 0.35, 0.92],
        [3.42, Y_LAWN_TOP, -1.2, 1.0],
        [-1.38, Y_LAWN_TOP, 2.38, 0.62],
      ]
    : [
        [-3.75, Y_LAWN_TOP, 1.12, 0.98],
        [-3.68, Y_LAWN_TOP, -0.95, 1.08],
        [-3.15, Y_LAWN_TOP, -1.55, 0.86],
        [-1.42, Y_LAWN_TOP, -1.78, 0.92],
        [0.45, Y_LAWN_TOP, -1.92, 0.82],
        [2.95, Y_LAWN_TOP, -1.65, 0.95],
        [3.62, Y_LAWN_TOP, -0.78, 1.04],
        [3.76, Y_LAWN_TOP, 0.38, 0.92],
        [3.65, Y_LAWN_TOP, 1.55, 0.78],
        [-1.52, Y_LAWN_TOP, 2.36, 0.62],
        [-2.85, Y_LAWN_TOP, 2.15, 0.66],
        [0.95, Y_LAWN_TOP, 2.52, 0.56],
      ];

  for (const [tx, ty, tz, ts] of treeCoords) {
    detailsGroup.add(
      createTree(tx, ty, tz, ts, trunkMat, foliageA, foliageB, treeTrunkGeo, treeCrown1Geo, treeCrown2Geo, treeCrown3Geo)
    );
  }

  if (!simplified) {
    const benchGeo = trackGeo(new THREE.BoxGeometry(0.24, 0.05, 0.09));
    for (const [bx, by, bz] of [
      [-1.18, Y_LAWN_TOP + 0.025, 1.38],
      [-1.42, Y_LAWN_TOP + 0.025, 1.08],
      [1.12, Y_LAWN_TOP + 0.025, 1.16],
    ] as const) {
      const bench = new THREE.Mesh(benchGeo, trimSlate);
      bench.position.set(bx, by, bz);
      bench.castShadow = true;
      bench.receiveShadow = true;
      detailsGroup.add(bench);
    }
  }

  // Subtle architectural glass halo arc behind the skyline
  const arcMat = trackMat(
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.4, depthWrite: false })
  );
  const backArc = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(4.15, 0.02, 8, 64, Math.PI * 0.92)), arcMat);
  backArc.position.set(0, 0.48, -1.05);
  backArc.rotation.z = Math.PI * 0.04;
  detailsGroup.add(backArc);

  root.add(baseGroup);
  root.add(towerGroup);
  root.add(wingsGroup);
  root.add(emergencyGroup);
  root.add(detailsGroup);

  const zoneGroups: Record<CampusZoneId, THREE.Group> = {
    'main-hospital': mainHospitalZone,
    'medical-wing': medicalWingZone,
    'emergency-dept': emergencyZone,
    'ambulance-entrance': ambulanceZone,
    'main-entrance': mainEntranceZone,
  };

  function dispose() {
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) geometries.add(mesh.geometry);
    });
    for (const g of geometries) g.dispose();
    for (const m of materials) m.dispose();
    for (const tex of textures) tex.dispose();
  }

  return {
    root,
    baseGroup,
    towerGroup,
    wingsGroup,
    emergencyGroup,
    detailsGroup,
    zoneGroups,
    interactiveMeshes,
    dispose,
  };
}
