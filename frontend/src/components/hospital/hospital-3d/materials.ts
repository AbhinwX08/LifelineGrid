import * as THREE from 'three';

export interface HospitalMaterials {
  // Architectural exterior
  concrete: THREE.MeshStandardMaterial;
  concreteTrim: THREE.MeshStandardMaterial;
  darkFrame: THREE.MeshStandardMaterial;
  glassFacade: THREE.MeshPhysicalMaterial;
  glassPartition: THREE.MeshStandardMaterial;
  skylightGlass: THREE.MeshStandardMaterial;
  metalSteel: THREE.MeshStandardMaterial;
  canopyRed: THREE.MeshStandardMaterial;
  canopyTeal: THREE.MeshStandardMaterial;
  roofMembrane: THREE.MeshStandardMaterial;
  parapet: THREE.MeshStandardMaterial;

  // Interior architectural finishes
  wallWhite: THREE.MeshStandardMaterial;
  wallAccentTeal: THREE.MeshStandardMaterial;
  wallAccentWood: THREE.MeshStandardMaterial;
  floorTile: THREE.MeshStandardMaterial;
  floorCorridor: THREE.MeshStandardMaterial;
  floorClinical: THREE.MeshStandardMaterial;
  floorIcu: THREE.MeshStandardMaterial;
  floorTrauma: THREE.MeshStandardMaterial;
  floorEd: THREE.MeshStandardMaterial;
  floorErMain: THREE.MeshStandardMaterial;
  floorCardio: THREE.MeshStandardMaterial;
  doorWood: THREE.MeshStandardMaterial;
  doorGlassFrame: THREE.MeshStandardMaterial;

  // Furniture & clinical equipment
  bedFrame: THREE.MeshStandardMaterial;
  mattress: THREE.MeshStandardMaterial;
  pillow: THREE.MeshStandardMaterial;
  blanketBlue: THREE.MeshStandardMaterial;
  blanketTeal: THREE.MeshStandardMaterial;
  blanketAmber: THREE.MeshStandardMaterial;
  blanketRose: THREE.MeshStandardMaterial;
  equipDark: THREE.MeshStandardMaterial;
  equipWhite: THREE.MeshStandardMaterial;
  screenGlow: THREE.MeshStandardMaterial;
  chairFabric: THREE.MeshStandardMaterial;
  deskTop: THREE.MeshStandardMaterial;
  woodDesk: THREE.MeshStandardMaterial;
  crashCartRed: THREE.MeshStandardMaterial;
  surgicalLight: THREE.MeshStandardMaterial;

  // Site / landscape
  sitePlinth: THREE.MeshStandardMaterial;
  asphalt: THREE.MeshStandardMaterial;
  sidewalk: THREE.MeshStandardMaterial;
  grass: THREE.MeshStandardMaterial;
  foliageDark: THREE.MeshStandardMaterial;
  foliageLight: THREE.MeshStandardMaterial;
  trunk: THREE.MeshStandardMaterial;
  solarPanel: THREE.MeshStandardMaterial;
  hvacBody: THREE.MeshStandardMaterial;
  helipadSurface: THREE.MeshStandardMaterial;
  lightWarm: THREE.MeshBasicMaterial;
  lightCyan: THREE.MeshBasicMaterial;
  lightRed: THREE.MeshBasicMaterial;

  // Signage helper & cleanup
  createSignMaterial: (
    text: string,
    opts?: {
      bg?: string;
      fg?: string;
      accent?: string;
      sub?: string;
      width?: number;
      height?: number;
      fontSize?: number;
    }
  ) => THREE.MeshBasicMaterial;
  dispose: () => void;
}

function makeCanvasTexture(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  if (repeatX > 1 || repeatY > 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  return tex;
}

export function createHospitalMaterials(): HospitalMaterials {
  const textures: THREE.Texture[] = [];
  const mats: THREE.Material[] = [];

  const trackTex = <T extends THREE.Texture>(t: T): T => {
    textures.push(t);
    return t;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };

  // Architectural precast concrete panel texture
  const concreteTex = trackTex(
    makeCanvasTexture(
      512,
      512,
      (ctx, w, h) => {
        ctx.fillStyle = '#d9e3e8';
        ctx.fillRect(0, 0, w, h);
        // Subtle architectural panel grid
        ctx.strokeStyle = 'rgba(110, 134, 148, 0.24)';
        ctx.lineWidth = 2;
        for (let i = 0; i <= 4; i++) {
          const p = (i * w) / 4;
          ctx.beginPath();
          ctx.moveTo(p, 0);
          ctx.lineTo(p, h);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(0, p);
          ctx.lineTo(w, p);
          ctx.stroke();
        }
        // Subtle mineral speckle
        for (let i = 0; i < 650; i++) {
          const x = (i * 73) % w;
          const y = (i * 139 + 19) % h;
          ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.12)' : 'rgba(92,115,130,0.06)';
          ctx.fillRect(x, y, 3, 3);
        }
      },
      2,
      1
    )
  );

  // Terrazzo / clinical floor tile texture
  const makeFloorTex = (base: string, line: string, fleck: string, rep = 4) =>
    trackTex(
      makeCanvasTexture(
        256,
        256,
        (ctx, w, h) => {
          ctx.fillStyle = base;
          ctx.fillRect(0, 0, w, h);
          ctx.strokeStyle = line;
          ctx.lineWidth = 2;
          for (let i = 0; i <= 4; i++) {
            const p = (i * w) / 4;
            ctx.beginPath();
            ctx.moveTo(p, 0);
            ctx.lineTo(p, h);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(0, p);
            ctx.lineTo(w, p);
            ctx.stroke();
          }
          ctx.fillStyle = fleck;
          for (let i = 0; i < 180; i++) {
            ctx.fillRect((i * 47) % w, (i * 89) % h, 2, 2);
          }
        },
        rep,
        rep
      )
    );

  // Helipad surface texture
  const helipadTex = trackTex(
    makeCanvasTexture(512, 512, (ctx, w, h) => {
      ctx.fillStyle = '#243a49';
      ctx.fillRect(0, 0, w, h);
      const cx = w / 2;
      const cy = h / 2;
      // Outer dashed safety ring
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 10;
      ctx.setLineDash([24, 16]);
      ctx.beginPath();
      ctx.arc(cx, cy, 210, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      // Inner yellow touchdown circle
      ctx.strokeStyle = '#f5c242';
      ctx.lineWidth = 18;
      ctx.beginPath();
      ctx.arc(cx, cy, 162, 0, Math.PI * 2);
      ctx.stroke();
      // Crisp white "H"
      ctx.fillStyle = '#f1f7fa';
      ctx.fillRect(cx - 72, cy - 92, 34, 184);
      ctx.fillRect(cx + 38, cy - 92, 34, 184);
      ctx.fillRect(cx - 42, cy - 18, 84, 36);
    })
  );

  // Acoustic wood slat texture
  const woodTex = trackTex(
    makeCanvasTexture(
      256,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = '#6f4e37';
        ctx.fillRect(0, 0, w, h);
        for (let x = 0; x < w; x += 16) {
          ctx.fillStyle = '#a47754';
          ctx.fillRect(x, 0, 10, h);
          ctx.fillStyle = '#4e3524';
          ctx.fillRect(x + 10, 0, 6, h);
        }
      },
      2,
      1
    )
  );

  // Solar panel grid texture
  const solarTex = trackTex(
    makeCanvasTexture(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#0c2d52';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#4fa3d9';
      ctx.lineWidth = 3;
      for (let i = 0; i <= 4; i++) {
        ctx.beginPath();
        ctx.moveTo((i * w) / 4, 0);
        ctx.lineTo((i * w) / 4, h);
        ctx.stroke();
      }
      for (let j = 0; j <= 6; j++) {
        ctx.beginPath();
        ctx.moveTo(0, (j * h) / 6);
        ctx.lineTo(w, (j * h) / 6);
        ctx.stroke();
      }
    })
  );

  // Asphalt subtle texture
  const asphaltTex = trackTex(
    makeCanvasTexture(
      512,
      512,
      (ctx, w, h) => {
        ctx.fillStyle = '#1d2b36';
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 1600; i++) {
          ctx.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.08)';
          ctx.fillRect((i * 97) % w, (i * 53 + 11) % h, 2, 2);
        }
      },
      4,
      4
    )
  );

  const concrete = trackMat(
    new THREE.MeshStandardMaterial({
      map: concreteTex,
      color: 0xe6eff3,
      roughness: 0.72,
      metalness: 0.05,
    })
  );
  const concreteTrim = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xb7c9d4, roughness: 0.62, metalness: 0.08 })
  );
  const darkFrame = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x1f3545, roughness: 0.42, metalness: 0.55 })
  );
  const glassFacade = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x2f7d99,
      roughness: 0.14,
      metalness: 0.25,
      transparent: true,
      opacity: 0.58,
      reflectivity: 0.85,
    })
  );
  const glassPartition = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x8ad7e8,
      roughness: 0.18,
      metalness: 0.12,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    })
  );
  const skylightGlass = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x5ab4cb,
      roughness: 0.12,
      metalness: 0.35,
      transparent: true,
      opacity: 0.52,
    })
  );
  const metalSteel = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x9ab0bd, roughness: 0.32, metalness: 0.72 })
  );
  const canopyRed = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xb92b3d, roughness: 0.42, metalness: 0.18 })
  );
  const canopyTeal = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x0d7c78, roughness: 0.4, metalness: 0.22 })
  );
  const roofMembrane = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x7c909c, roughness: 0.86, metalness: 0.04 })
  );
  const parapet = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xcbd8df, roughness: 0.68, metalness: 0.05 })
  );

  const wallWhite = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xeaf1f4, roughness: 0.78, metalness: 0.02 })
  );
  const wallAccentTeal = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x246b7a, roughness: 0.65, metalness: 0.08 })
  );
  const wallAccentWood = trackMat(
    new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.68, metalness: 0.04 })
  );
  const floorTile = trackMat(
    new THREE.MeshStandardMaterial({
      map: makeFloorTex('#dce6ea', 'rgba(130,152,164,0.28)', 'rgba(255,255,255,0.25)', 5),
      roughness: 0.55,
      metalness: 0.05,
    })
  );
  const floorCorridor = trackMat(
    new THREE.MeshStandardMaterial({
      map: makeFloorTex('#cbd8de', 'rgba(100,122,136,0.25)', 'rgba(255,255,255,0.16)', 4),
      roughness: 0.52,
      metalness: 0.05,
    })
  );
  const floorClinical = trackMat(
    new THREE.MeshStandardMaterial({
      map: makeFloorTex('#d2e4e6', 'rgba(92,136,144,0.25)', 'rgba(255,255,255,0.2)', 3),
      roughness: 0.48,
      metalness: 0.04,
    })
  );
  const floorIcu = trackMat(
    new THREE.MeshStandardMaterial({
      map: makeFloorTex('#cbe4df', 'rgba(65,130,118,0.28)', 'rgba(255,255,255,0.2)', 3),
      roughness: 0.48,
      metalness: 0.05,
    })
  );
  const floorTrauma = trackMat(
    new THREE.MeshStandardMaterial({
      map: makeFloorTex('#e3ddd0', 'rgba(155,132,96,0.28)', 'rgba(255,255,255,0.2)', 3),
      roughness: 0.5,
      metalness: 0.04,
    })
  );
  const floorEd = trackMat(
    new THREE.MeshStandardMaterial({
      map: makeFloorTex('#e6d4d6', 'rgba(166,94,104,0.26)', 'rgba(255,255,255,0.2)', 3),
      roughness: 0.5,
      metalness: 0.04,
    })
  );
  const floorErMain = trackMat(
    new THREE.MeshStandardMaterial({
      map: makeFloorTex('#e8dcd1', 'rgba(176,120,76,0.26)', 'rgba(255,255,255,0.2)', 3),
      roughness: 0.5,
      metalness: 0.04,
    })
  );
  const floorCardio = trackMat(
    new THREE.MeshStandardMaterial({
      map: makeFloorTex('#cfe2ea', 'rgba(72,132,158,0.28)', 'rgba(255,255,255,0.2)', 3),
      roughness: 0.48,
      metalness: 0.05,
    })
  );
  const doorWood = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x8f6b4e, roughness: 0.65, metalness: 0.05 })
  );
  const doorGlassFrame = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x3b596b, roughness: 0.42, metalness: 0.5 })
  );

  const bedFrame = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x455a66, roughness: 0.42, metalness: 0.55 })
  );
  const mattress = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xf4f7f8, roughness: 0.85, metalness: 0.0 })
  );
  const pillow = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0.0 })
  );
  const blanketBlue = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x2e7fa1, roughness: 0.88 })
  );
  const blanketTeal = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x1e8f80, roughness: 0.88 })
  );
  const blanketAmber = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xc28a3d, roughness: 0.88 })
  );
  const blanketRose = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xb64b5b, roughness: 0.88 })
  );
  const equipDark = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x22323d, roughness: 0.48, metalness: 0.45 })
  );
  const equipWhite = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xdce5e9, roughness: 0.4, metalness: 0.25 })
  );
  const screenGlow = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x143342,
      emissive: 0x27c8d6,
      emissiveIntensity: 0.65,
      roughness: 0.25,
    })
  );
  const chairFabric = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x29596d, roughness: 0.84 })
  );
  const deskTop = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xe6edf0, roughness: 0.45, metalness: 0.06 })
  );
  const woodDesk = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x9b704d, roughness: 0.62, metalness: 0.05 })
  );
  const crashCartRed = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xc03242, roughness: 0.38, metalness: 0.28 })
  );
  const surgicalLight = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xeaf6fa,
      emissive: 0xd8f5ff,
      emissiveIntensity: 0.42,
      roughness: 0.25,
      metalness: 0.35,
    })
  );

  const sitePlinth = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x102230, roughness: 0.88, metalness: 0.06 })
  );
  const asphalt = trackMat(
    new THREE.MeshStandardMaterial({ map: asphaltTex, roughness: 0.9, metalness: 0.04 })
  );
  const sidewalk = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x8d9ea8, roughness: 0.86, metalness: 0.02 })
  );
  const grass = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x2a5c4f, roughness: 0.94, metalness: 0.0 })
  );
  const foliageDark = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x235243, roughness: 0.92 })
  );
  const foliageLight = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x35735c, roughness: 0.9 })
  );
  const trunk = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x5c4635, roughness: 0.95 })
  );
  const solarPanel = trackMat(
    new THREE.MeshStandardMaterial({ map: solarTex, roughness: 0.22, metalness: 0.62 })
  );
  const hvacBody = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x5c717e, roughness: 0.55, metalness: 0.38 })
  );
  const helipadSurface = trackMat(
    new THREE.MeshStandardMaterial({ map: helipadTex, roughness: 0.78, metalness: 0.08 })
  );
  const lightWarm = trackMat(new THREE.MeshBasicMaterial({ color: 0xffe4b5 }));
  const lightCyan = trackMat(new THREE.MeshBasicMaterial({ color: 0x38e4f2 }));
  const lightRed = trackMat(new THREE.MeshBasicMaterial({ color: 0xff5468 }));

  const createSignMaterial: HospitalMaterials['createSignMaterial'] = (text, opts = {}) => {
    const {
      bg = '#072235',
      fg = '#f1f9fc',
      accent = '#27e8f2',
      sub,
      width = 512,
      height = 112,
      fontSize = 42,
    } = opts;
    const tex = trackTex(
      makeCanvasTexture(width, height, (ctx, w, h) => {
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = accent;
        ctx.fillRect(0, 0, 14, h);
        ctx.strokeStyle = 'rgba(255,255,255,0.22)';
        ctx.lineWidth = 4;
        ctx.strokeRect(2, 2, w - 4, h - 4);
        ctx.fillStyle = fg;
        ctx.font = `700 ${fontSize}px Inter, -apple-system, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, w / 2 + 4, sub ? h * 0.42 : h * 0.52);
        if (sub) {
          ctx.fillStyle = accent;
          ctx.font = `600 ${Math.round(fontSize * 0.48)}px Inter, -apple-system, sans-serif`;
          ctx.fillText(sub, w / 2 + 4, h * 0.76);
        }
      })
    );
    return trackMat(new THREE.MeshBasicMaterial({ map: tex }));
  };

  return {
    concrete,
    concreteTrim,
    darkFrame,
    glassFacade,
    glassPartition,
    skylightGlass,
    metalSteel,
    canopyRed,
    canopyTeal,
    roofMembrane,
    parapet,
    wallWhite,
    wallAccentTeal,
    wallAccentWood,
    floorTile,
    floorCorridor,
    floorClinical,
    floorIcu,
    floorTrauma,
    floorEd,
    floorErMain,
    floorCardio,
    doorWood,
    doorGlassFrame,
    bedFrame,
    mattress,
    pillow,
    blanketBlue,
    blanketTeal,
    blanketAmber,
    blanketRose,
    equipDark,
    equipWhite,
    screenGlow,
    chairFabric,
    deskTop,
    woodDesk,
    crashCartRed,
    surgicalLight,
    sitePlinth,
    asphalt,
    sidewalk,
    grass,
    foliageDark,
    foliageLight,
    trunk,
    solarPanel,
    hvacBody,
    helipadSurface,
    lightWarm,
    lightCyan,
    lightRed,
    createSignMaterial,
    dispose: () => {
      textures.forEach((t) => t.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}
