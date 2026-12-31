import { useEffect, useRef, useState } from 'react';
import { Minus, Plus, RotateCcw } from 'lucide-react';
import * as THREE from 'three';
import { loadGltfCached } from './gltfLoader';
import { attachWebglLifecycleGuards } from '../shared/webglLifecycle';

interface CrewVehicle3DViewerProps {
  vehicleCode: string | null;
  status: string | null;
  crewCount: number;
}

const DEFAULT_YAW = 0.48;
const DEFAULT_DIST = 5.15;
const MIN_DIST = 2.9;
const MAX_DIST = 8.0;

function buildFallbackAmbulance(): THREE.Group {
  const root = new THREE.Group();
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.34, metalness: 0.14 });
  const redMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.4 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x0f2537, roughness: 0.12, metalness: 0.7 });
  const metalMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.48, metalness: 0.45 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.88 });

  const box = new THREE.Mesh(new THREE.BoxGeometry(2.35, 1.38, 1.32), whiteMat);
  box.position.set(-0.35, 0.98, 0);
  const cab = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.96, 1.26), whiteMat);
  cab.position.set(1.18, 0.78, 0);
  const windshield = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.44, 1.1), glassMat);
  windshield.position.set(1.6, 1.0, 0);
  windshield.rotation.z = 0.24;
  root.add(box, cab, windshield);

  for (const s of [-1, 1]) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.37, 0.14, 0.025), redMat);
    stripe.position.set(-0.35, 0.76, s * 0.66);
    root.add(stripe);
  }
  const bar = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.1, 0.88), metalMat);
  bar.position.set(0.58, 1.72, 0);
  root.add(bar);

  const wGeo = new THREE.CylinderGeometry(0.31, 0.31, 0.2, 24);
  for (const [wx, wz] of [[-0.98, 0.64], [-0.98, -0.64], [1.28, 0.63], [1.28, -0.63]] as const) {
    const tire = new THREE.Mesh(wGeo, tireMat);
    tire.rotation.x = Math.PI / 2;
    tire.position.set(wx, 0.31, wz);
    root.add(tire);
  }
  return root;
}

function buildCrewFigure(): THREE.Group {
  const fig = new THREE.Group();
  const suitMat = new THREE.MeshStandardMaterial({ color: 0x0f3b5c, roughness: 0.52 });
  const hiVisMat = new THREE.MeshStandardMaterial({
    color: 0x38bfc4,
    emissive: 0x0e7490,
    emissiveIntensity: 0.3,
    roughness: 0.38,
  });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xd6a584, roughness: 0.62 });
  const bootMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.85 });

  for (const s of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.05, 0.62, 14), suitMat);
    leg.position.set(s * 0.08, 0.35, 0);
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.06, 0.17), bootMat);
    boot.position.set(s * 0.08, 0.03, 0.03);
    fig.add(leg, boot);
  }
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.12, 0.48, 16), suitMat);
  torso.scale.set(1.04, 1, 0.68);
  torso.position.set(0, 0.88, 0);
  const vest = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.135, 0.075, 16), hiVisMat);
  vest.scale.set(1.04, 1, 0.7);
  vest.position.set(0, 0.86, 0);
  for (const s of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.036, 0.42, 12), suitMat);
    arm.position.set(s * 0.185, 0.86, 0);
    arm.rotation.z = s * 0.1;
    fig.add(arm);
  }
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.045, 0.09, 12), skinMat);
  neck.position.set(0, 1.16, 0);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.105, 20, 16), skinMat);
  head.position.set(0, 1.29, 0);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.108, 0.11, 0.065, 18), suitMat);
  cap.position.set(0, 1.35, 0);

  fig.add(torso, vest, neck, head, cap);
  return fig;
}

export function CrewVehicle3DViewer({ vehicleCode, status, crewCount }: CrewVehicle3DViewerProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const yawRef = useRef(DEFAULT_YAW);
  const distRef = useRef(DEFAULT_DIST);
  const [modelMode, setModelMode] = useState<'loading' | 'gltf' | 'fallback'>('loading');
  const [webglFailed, setWebglFailed] = useState(false);

  const visibleCrew = Math.max(0, Math.min(3, crewCount));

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
    const height = Math.max(185, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;
    container.replaceChildren(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, width / height, 0.08, 40);

    // Rich 3-point studio lighting so external GLB materials pop
    const hemi = new THREE.HemisphereLight(0xf0f9ff, 0x0b2234, 1.15);
    const key = new THREE.DirectionalLight(0xffffff, 2.2);
    key.position.set(4.5, 6.5, 5.0);
    const fill = new THREE.DirectionalLight(0x93c5fd, 1.0);
    fill.position.set(-4.0, 2.5, 3.0);
    const rim = new THREE.DirectionalLight(0x27e8f2, 1.1);
    rim.position.set(-3.5, 3.0, -4.5);
    scene.add(hemi, key, fill, rim);

    // Studio plinth sized generously under enlarged ambulance + standing crew
    const plinth = new THREE.Mesh(
      new THREE.CircleGeometry(2.65, 64),
      new THREE.MeshBasicMaterial({ color: 0x030d17, transparent: true, opacity: 0.72 })
    );
    plinth.rotation.x = -Math.PI / 2;
    plinth.position.y = 0.005;
    scene.add(plinth);

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(2.54, 2.63, 64),
      new THREE.MeshBasicMaterial({
        color: status === 'SUSPENDED' ? 0xef4444 : 0x27e8f2,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
      })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.01;
    scene.add(ring);

    const ambHolder = new THREE.Group();
    scene.add(ambHolder);

    let disposed = false;
    loadGltfCached('/models/ambulance/ambulance.glb')
      .then((gltf) => {
        if (disposed) return;
        const clone = gltf.scene.clone(true);
        // Normalize largest dimension to 3.45m so ambulance is prominent and fills frame cleanly
        const box = new THREE.Box3().setFromObject(clone);
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);
        const maxDim = Math.max(size.x, size.y, size.z) || 1;
        const scale = 3.4 / maxDim;
        clone.scale.setScalar(scale);
        clone.position.set(
          -center.x * scale - 0.52,
          -box.min.y * scale,
          -center.z * scale
        );
        ambHolder.add(clone);
        setModelMode('gltf');
      })
      .catch(() => {
        if (disposed) return;
        const fb = buildFallbackAmbulance();
        fb.scale.setScalar(1.06);
        fb.position.set(-0.52, 0, 0);
        ambHolder.add(fb);
        setModelMode('fallback');
      });

    // Place actual assigned crew member(s) naturally close beside the vehicle (zero clipping)
    for (let i = 0; i < visibleCrew; i++) {
      const fig = buildCrewFigure();
      fig.scale.setScalar(0.86);
      fig.position.set(1.56 + (i % 2) * 0.34, 0, 0.28 + i * 0.42);
      fig.rotation.y = -0.22;
      scene.add(fig);
    }

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;

    let dragging = false;
    let lastX = 0;
    const onDown = (e: PointerEvent) => {
      dragging = true;
      lastX = e.clientX;
      renderer.domElement.setPointerCapture?.(e.pointerId);
    };
    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      yawRef.current += (e.clientX - lastX) * 0.01;
      lastX = e.clientX;
    };
    const onUp = () => { dragging = false; };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      distRef.current = Math.max(MIN_DIST, Math.min(MAX_DIST, distRef.current + e.deltaY * 0.004));
    };

    const canvas = renderer.domElement;
    canvas.style.cursor = 'grab';
    canvas.style.touchAction = 'none';
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);

    const ro = new ResizeObserver(() => {
      const nw = Math.max(200, container.clientWidth);
      const nh = Math.max(185, container.clientHeight);
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
    });
    ro.observe(container);

    let rafId = 0;
    let prev = performance.now();
    const lifecycle = attachWebglLifecycleGuards(canvas, {
      onContextLost: () => setWebglFailed(true),
      onContextRestored: () => setWebglFailed(false),
    });
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - prev) / 1000);
      prev = now;
      if (!lifecycle.isPaused()) {
        if (!dragging && !reducedMotion) yawRef.current += dt * 0.08;
        const d = distRef.current;
        camera.position.set(
          Math.sin(yawRef.current) * d,
          1.52,
          Math.cos(yawRef.current) * d
        );
        camera.lookAt(0.08, 0.78, 0);
        renderer.render(scene, camera);
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      lifecycle.dispose();
      ro.disconnect();
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('wheel', onWheel);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      renderer.dispose();
    };
  }, [status, visibleCrew]);

  return (
    <div className="relative overflow-hidden rounded-xl border border-[#17445b] bg-[radial-gradient(circle_at_50%_46%,#123c56_0%,#071b2b_70%,#04111c_100%)]">
      <div className="pointer-events-none absolute top-2 left-2 right-2 z-10 flex items-center justify-between gap-2">
        <span className="rounded bg-[#041421]/85 px-2 py-0.5 font-mono text-[10px] font-bold text-[#eaf7fc]">
          {vehicleCode ?? 'UNIT'}{' '}
          <span className="text-[8.5px] font-normal text-[#7ef2f7]">
            {modelMode === 'gltf' ? '· 3D GLB' : ''}
          </span>
        </span>
        <span className="rounded-full border border-[#38bfc4]/40 bg-[#041421]/85 px-2 py-0.5 font-mono text-[9px] text-[#7ef2f7]">
          {visibleCrew} Crew
        </span>
      </div>

      {webglFailed ? (
        <div className="flex h-[196px] items-center justify-center p-2">
          <img
            src="/assets/dispatcher/ambulance-3d.webp"
            alt="Ambulance unit fallback"
            className="h-full w-full object-contain"
          />
        </div>
      ) : (
        <div
          ref={mountRef}
          role="img"
          aria-label={`Interactive 3D ambulance ${vehicleCode ?? 'unit'} with ${visibleCrew} assigned crew member(s).`}
          className="h-[196px] w-full sm:h-[210px]"
        />
      )}

      {!webglFailed ? (
        <div className="absolute right-2 bottom-2 z-10 flex gap-1">
          <button
            type="button"
            aria-label="Zoom in ambulance"
            onClick={() => { distRef.current = Math.max(MIN_DIST, distRef.current - 0.5); }}
            className="flex h-6 w-6 cursor-pointer items-center justify-center rounded border border-[#17445b] bg-[#041421]/85 text-[#9ec0d2] hover:border-[#38bfc4] hover:text-white"
          >
            <Plus className="h-3 w-3" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Zoom out ambulance"
            onClick={() => { distRef.current = Math.min(MAX_DIST, distRef.current + 0.5); }}
            className="flex h-6 w-6 cursor-pointer items-center justify-center rounded border border-[#17445b] bg-[#041421]/85 text-[#9ec0d2] hover:border-[#38bfc4] hover:text-white"
          >
            <Minus className="h-3 w-3" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Reset ambulance camera"
            onClick={() => { yawRef.current = DEFAULT_YAW; distRef.current = DEFAULT_DIST; }}
            className="flex h-6 w-6 cursor-pointer items-center justify-center rounded border border-[#17445b] bg-[#041421]/85 text-[#9ec0d2] hover:border-[#38bfc4] hover:text-white"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
          </button>
        </div>
      ) : null}
    </div>
  );
}
