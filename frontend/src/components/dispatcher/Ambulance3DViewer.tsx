import { useEffect, useRef, useState } from 'react';
import { Minus, Plus, RotateCcw } from 'lucide-react';
import * as THREE from 'three';
import { loadGltfCached } from '../crew/gltfLoader';
import { attachWebglLifecycleGuards } from '../shared/webglLifecycle';

export type AmbulanceVisualStatus =
  | 'AVAILABLE'
  | 'ASSIGNED'
  | 'EN_ROUTE'
  | 'UNAVAILABLE'
  | 'VERIFICATION_REQUIRED'
  | 'PREVIEW';

interface Ambulance3DViewerProps {
  vehicleCode: string | null;
  status: AmbulanceVisualStatus;
  label?: string;
  metadata?: {
    typeCode?: string | null;
    readiness?: string | null;
    zone?: string | null;
  } | null;
}

const STATUS_META: Record<
  AmbulanceVisualStatus,
  { badge: string; dot: string; tone: string; lightColor: number; dim: boolean }
> = {
  AVAILABLE: {
    badge: 'AVAILABLE',
    dot: 'bg-[#00c99a]',
    tone: 'border-[#00c99a]/50 bg-[#00c99a]/15 text-[#7ef2d4]',
    lightColor: 0x00e5a8,
    dim: false,
  },
  ASSIGNED: {
    badge: 'ASSIGNED',
    dot: 'bg-[#22d3ee]',
    tone: 'border-[#22d3ee]/50 bg-[#22d3ee]/15 text-[#a5f3fc]',
    lightColor: 0x22d3ee,
    dim: false,
  },
  EN_ROUTE: {
    badge: 'EN ROUTE',
    dot: 'bg-[#38bdf8]',
    tone: 'border-[#38bdf8]/55 bg-[#0ea5e9]/20 text-[#bae6fd]',
    lightColor: 0x38bdf8,
    dim: false,
  },
  VERIFICATION_REQUIRED: {
    badge: 'VERIFY REQ',
    dot: 'bg-[#f59e0b]',
    tone: 'border-[#f59e0b]/50 bg-[#f59e0b]/15 text-[#fde68a]',
    lightColor: 0xf59e0b,
    dim: false,
  },
  UNAVAILABLE: {
    badge: 'UNAVAILABLE',
    dot: 'bg-[#ef4444]',
    tone: 'border-[#ef4444]/50 bg-[#ef4444]/15 text-[#fecaca]',
    lightColor: 0xef4444,
    dim: true,
  },
  PREVIEW: {
    badge: 'PREVIEW',
    dot: 'bg-[#94a3b8]',
    tone: 'border-[#64748b]/50 bg-[#0f172a]/70 text-[#cbd5e1]',
    lightColor: 0x64748b,
    dim: false,
  },
};

function buildAmbulanceMesh(dimmed: boolean): THREE.Group {
  const root = new THREE.Group();

  const bodyColor = dimmed ? 0x94a3b8 : 0xf1f5f9;
  const stripeColor = dimmed ? 0x64748b : 0xdc2626;
  const glassColor = 0x162b3d;
  const darkMetal = 0x1e293b;
  const tireColor = 0x0f172a;
  const rimColor = 0xcbd5e1;

  const whiteMat = new THREE.MeshStandardMaterial({
    color: bodyColor,
    roughness: 0.36,
    metalness: 0.12,
  });
  const redMat = new THREE.MeshStandardMaterial({
    color: stripeColor,
    roughness: 0.42,
    metalness: 0.08,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: glassColor,
    roughness: 0.15,
    metalness: 0.65,
  });
  const metalMat = new THREE.MeshStandardMaterial({
    color: darkMetal,
    roughness: 0.5,
    metalness: 0.4,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: tireColor,
    roughness: 0.88,
    metalness: 0.05,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: rimColor,
    roughness: 0.3,
    metalness: 0.72,
  });

  // Main medical box body (rear compartment)
  const box = new THREE.Mesh(new THREE.BoxGeometry(2.35, 1.38, 1.34), whiteMat);
  box.position.set(-0.32, 1.0, 0);
  box.castShadow = true;
  box.receiveShadow = true;
  root.add(box);

  // Subtle top bevel roof cap
  const roofCap = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.12, 1.24), whiteMat);
  roofCap.position.set(-0.32, 1.72, 0);
  root.add(roofCap);

  // Side emergency red stripe bands
  for (const side of [-1, 1]) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.37, 0.14, 0.02), redMat);
    stripe.position.set(-0.32, 0.78, side * 0.67);
    root.add(stripe);

    // Side medical cross
    const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.13, 0.025), redMat);
    crossH.position.set(-0.32, 1.24, side * 0.675);
    const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.42, 0.025), redMat);
    crossV.position.set(-0.32, 1.24, side * 0.675);
    root.add(crossH, crossV);
  }

  // Front cab section
  const cab = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.98, 1.28), whiteMat);
  cab.position.set(1.22, 0.8, 0);
  cab.castShadow = true;
  root.add(cab);

  // Hood slope
  const hood = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.56, 1.24), whiteMat);
  hood.position.set(1.74, 0.62, 0);
  hood.rotation.z = -0.16;
  root.add(hood);

  // Windshield
  const windshield = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.44, 1.12), glassMat);
  windshield.position.set(1.66, 1.02, 0);
  windshield.rotation.z = 0.24;
  root.add(windshield);

  // Cab side windows
  for (const side of [-1, 1]) {
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.36, 0.03), glassMat);
    win.position.set(1.26, 1.04, side * 0.64);
    root.add(win);
  }

  // Front grille & bumper
  const bumper = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, 1.32), metalMat);
  bumper.position.set(1.98, 0.36, 0);
  root.add(bumper);

  const grille = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.2, 0.72), metalMat);
  grille.position.set(1.98, 0.56, 0);
  root.add(grille);

  // Headlights
  const headMat = new THREE.MeshStandardMaterial({
    color: 0xe0f2fe,
    emissive: dimmed ? 0x1e293b : 0xbae6fd,
    emissiveIntensity: dimmed ? 0.1 : 0.75,
  });
  for (const side of [-1, 1]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.13, 0.22), headMat);
    hl.position.set(1.98, 0.56, side * 0.48);
    root.add(hl);
  }

  // Roof emergency lightbar (blue + red lenses)
  const barBase = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.08, 0.9), metalMat);
  barBase.position.set(0.64, 1.79, 0);
  root.add(barBase);

  const blueLensMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: dimmed ? 0x0f172a : 0x0ea5e9,
    emissiveIntensity: dimmed ? 0.1 : 0.85,
  });
  const redLensMat = new THREE.MeshStandardMaterial({
    color: 0xf87171,
    emissive: dimmed ? 0x0f172a : 0xef4444,
    emissiveIntensity: dimmed ? 0.1 : 0.85,
  });
  const blueLens = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.11, 0.38), blueLensMat);
  blueLens.position.set(0.64, 1.85, -0.22);
  const redLens = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.11, 0.38), redLensMat);
  redLens.position.set(0.64, 1.85, 0.22);
  root.add(blueLens, redLens);

  // Rear doors seam + taillights
  const doorSeam = new THREE.Mesh(new THREE.BoxGeometry(0.02, 1.08, 0.02), metalMat);
  doorSeam.position.set(-1.5, 0.98, 0);
  root.add(doorSeam);

  for (const side of [-1, 1]) {
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.22, 0.12), redMat);
    tail.position.set(-1.5, 0.68, side * 0.54);
    root.add(tail);
  }

  // Lower chassis rail
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(3.26, 0.16, 1.18), metalMat);
  chassis.position.set(0.18, 0.32, 0);
  root.add(chassis);

  // 4 detailed wheels
  const wheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.22, 24);
  const rimGeo = new THREE.CylinderGeometry(0.17, 0.17, 0.24, 16);
  const wheelPositions: Array<[number, number]> = [
    [-0.95, 0.65],
    [-0.95, -0.65],
    [1.36, 0.64],
    [1.36, -0.64],
  ];
  for (const [wx, wz] of wheelPositions) {
    const tire = new THREE.Mesh(wheelGeo, tireMat);
    tire.rotation.x = Math.PI / 2;
    tire.position.set(wx, 0.32, wz);
    const rim = new THREE.Mesh(rimGeo, rimMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.set(wx, 0.32, wz);
    root.add(tire, rim);
  }

  return root;
}

const DEFAULT_YAW = 0.72;
const DEFAULT_PITCH = 0.24;
const DEFAULT_DIST = 4.35;
const MIN_DIST = 3.0;
const MAX_DIST = 7.4;

export function Ambulance3DViewer({
  vehicleCode,
  status,
  label,
  metadata,
}: Ambulance3DViewerProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const yawRef = useRef(DEFAULT_YAW);
  const pitchRef = useRef(DEFAULT_PITCH);
  const distRef = useRef(DEFAULT_DIST);
  const [webglFailed, setWebglFailed] = useState(false);

  const meta = STATUS_META[status];

  const resetView = () => {
    yawRef.current = DEFAULT_YAW;
    pitchRef.current = DEFAULT_PITCH;
    distRef.current = DEFAULT_DIST;
  };

  const adjustZoom = (delta: number) => {
    distRef.current = Math.max(MIN_DIST, Math.min(MAX_DIST, distRef.current + delta));
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      setWebglFailed(true);
      return;
    }

    const width = Math.max(200, container.clientWidth);
    const height = Math.max(130, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 50);

    // Restrained studio 3-point + hemisphere lighting
    const hemi = new THREE.HemisphereLight(0xe0f2fe, 0x0b1f2e, 0.65);
    const ambient = new THREE.AmbientLight(0xdbeafe, 0.85);
    const key = new THREE.DirectionalLight(0xffffff, 1.9);
    key.position.set(4.5, 6.5, 4.5);
    const rim = new THREE.DirectionalLight(0x22d3ee, 0.95);
    rim.position.set(-4.5, 2.5, -4);
    scene.add(hemi, ambient, key, rim);

    // Soft circular dark studio contact base
    const shadowGeo = new THREE.CircleGeometry(2.35, 48);
    const shadowMat = new THREE.MeshBasicMaterial({
      color: 0x030d17,
      transparent: true,
      opacity: 0.66,
    });
    const plinth = new THREE.Mesh(shadowGeo, shadowMat);
    plinth.rotation.x = -Math.PI / 2;
    plinth.position.y = 0.01;
    scene.add(plinth);

    // Subtle status ring on plinth
    const ringGeo = new THREE.RingGeometry(2.22, 2.31, 64);
    const ringMat = new THREE.MeshBasicMaterial({
      color: meta.lightColor,
      transparent: true,
      opacity: 0.5,
      side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.015;
    scene.add(ring);

    const ambHolder = new THREE.Group();
    scene.add(ambHolder);

    let disposed = false;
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
        const scale = 3.35 / maxDim;
        clone.scale.setScalar(scale);
        clone.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
        if (meta.dim) {
          clone.traverse((o) => {
            if (o instanceof THREE.Mesh && o.material instanceof THREE.MeshStandardMaterial) {
              o.material = o.material.clone();
              o.material.opacity = 0.72;
              o.material.transparent = true;
            }
          });
        }
        ambHolder.add(clone);
      })
      .catch(() => {
        if (disposed) return;
        ambHolder.add(buildAmbulanceMesh(meta.dim));
      });

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;

    let dragging = false;
    let lastX = 0;
    let lastY = 0;
    let pinchDist: number | null = null;
    const activePointers = new Map<number, { x: number; y: number }>();

    const onPointerDown = (e: PointerEvent) => {
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activePointers.size === 1) {
        dragging = true;
        lastX = e.clientX;
        lastY = e.clientY;
        renderer.domElement.setPointerCapture?.(e.pointerId);
      } else if (activePointers.size === 2) {
        dragging = false;
        const [p0, p1] = Array.from(activePointers.values());
        if (p0 && p1) {
          pinchDist = Math.hypot(p1.x - p0.x, p1.y - p0.y);
        }
      }
    };
    const onPointerMove = (e: PointerEvent) => {
      if (activePointers.has(e.pointerId)) {
        activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      }
      if (activePointers.size === 2 && pinchDist !== null) {
        const [p0, p1] = Array.from(activePointers.values());
        if (p0 && p1) {
          const nextDist = Math.hypot(p1.x - p0.x, p1.y - p0.y);
          const diff = pinchDist - nextDist;
          pinchDist = nextDist;
          distRef.current = Math.max(MIN_DIST, Math.min(MAX_DIST, distRef.current + diff * 0.02));
        }
        return;
      }
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      yawRef.current += dx * 0.009;
      pitchRef.current = Math.max(0.08, Math.min(0.68, pitchRef.current + dy * 0.006));
    };
    const onPointerUp = (e: PointerEvent) => {
      activePointers.delete(e.pointerId);
      if (activePointers.size < 2) pinchDist = null;
      if (activePointers.size === 0) dragging = false;
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      distRef.current = Math.max(
        MIN_DIST,
        Math.min(MAX_DIST, distRef.current + e.deltaY * 0.0045)
      );
    };

    const canvas = renderer.domElement;
    canvas.style.cursor = 'grab';
    canvas.style.touchAction = 'none';
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);

    const ro = new ResizeObserver(() => {
      const nw = Math.max(200, container.clientWidth);
      const nh = Math.max(130, container.clientHeight);
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
    });
    ro.observe(container);

    let rafId = 0;
    let prev = performance.now();
    const targetY = 0.92;

    const lifecycle = attachWebglLifecycleGuards(canvas, {
      onContextLost: () => setWebglFailed(true),
      onContextRestored: () => setWebglFailed(false),
    });
    const renderLoop = (now: number) => {
      const dt = Math.min(0.05, (now - prev) / 1000);
      prev = now;
      if (!lifecycle.isPaused()) {
        if (!dragging && !reducedMotion && activePointers.size === 0) {
          yawRef.current += dt * 0.2; // subtle idle rotation
        }
        const dist = distRef.current;
        const y = targetY + Math.sin(pitchRef.current) * dist * 0.72;
        const r = Math.cos(pitchRef.current) * dist;
        camera.position.set(Math.sin(yawRef.current) * r, y, Math.cos(yawRef.current) * r);
        camera.lookAt(0, targetY, 0);
        renderer.render(scene, camera);
      }
      rafId = requestAnimationFrame(renderLoop);
    };
    rafId = requestAnimationFrame(renderLoop);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      lifecycle.dispose();
      ro.disconnect();
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('wheel', onWheel);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material.dispose();
        }
      });
      renderer.dispose();
    };
  }, [meta.dim, meta.lightColor]);

  const hasMeta = Boolean(metadata && (metadata.typeCode || metadata.readiness || metadata.zone));

  return (
    <div className="relative overflow-hidden rounded-xl border border-[#17445b] bg-[radial-gradient(circle_at_50%_40%,#10334a_0%,#061826_72%,#04111c_100%)]">
      {/* Status + Identity overlay */}
      <div className="pointer-events-none absolute top-2 left-2 right-2 z-10 flex items-center justify-between gap-2">
        <span className="truncate rounded-md bg-[#041421]/80 px-2 py-0.5 font-mono text-[10px] font-bold text-[#eaf7fc] backdrop-blur-sm">
          {vehicleCode ?? label ?? 'UNIT PREVIEW'}
        </span>
        <span
          className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[9px] font-bold backdrop-blur-sm ${meta.tone}`}
        >
          <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} aria-hidden="true" />
          {meta.badge}
        </span>
      </div>

      {webglFailed ? (
        <div className="flex h-[176px] w-full items-center justify-center p-3">
          <img
            src="/assets/dispatcher/ambulance-3d.webp"
            alt="Ambulance unit preview fallback"
            className="h-full w-full scale-x-[-1] object-contain opacity-90"
          />
        </div>
      ) : (
        <div
          ref={mountRef}
          role="img"
          aria-label={`Interactive 3D ambulance model for ${vehicleCode ?? 'fleet preview'}, status ${meta.badge}. Drag to rotate, scroll or pinch to zoom.`}
          className="h-[176px] w-full"
        />
      )}

      {!webglFailed ? (
        <div className="absolute right-2 bottom-2 z-10 flex items-center gap-1">
          <button
            type="button"
            onClick={() => adjustZoom(-0.7)}
            aria-label="Zoom in 3D ambulance"
            title="Zoom in"
            className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-md border border-[#17445b] bg-[#041421]/85 text-[#9ec0d2] hover:border-[#27e8f2] hover:text-white"
          >
            <Plus className="h-3 w-3" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => adjustZoom(0.7)}
            aria-label="Zoom out 3D ambulance"
            title="Zoom out"
            className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-md border border-[#17445b] bg-[#041421]/85 text-[#9ec0d2] hover:border-[#27e8f2] hover:text-white"
          >
            <Minus className="h-3 w-3" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={resetView}
            aria-label="Reset 3D camera angle"
            title="Reset camera"
            className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-md border border-[#17445b] bg-[#041421]/85 text-[#9ec0d2] hover:border-[#27e8f2] hover:text-white"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      <p className="pointer-events-none absolute bottom-2 left-2 z-10 rounded bg-[#041421]/75 px-1.5 py-0.5 font-mono text-[8.5px] text-[#9ec0d2] backdrop-blur-sm">
        Drag · Scroll/pinch
      </p>

      {hasMeta ? (
        <div className="flex flex-wrap items-center justify-between gap-1 border-t border-[#17445b]/80 bg-[#041421]/90 px-2.5 py-1 font-mono text-[9px] text-[#9eb8c7]">
          {metadata?.typeCode ? <span>Type: {metadata.typeCode}</span> : null}
          {metadata?.readiness ? <span className="truncate">{metadata.readiness}</span> : null}
          {metadata?.zone ? <span className="truncate">{metadata.zone}</span> : null}
        </div>
      ) : null}
    </div>
  );
}
