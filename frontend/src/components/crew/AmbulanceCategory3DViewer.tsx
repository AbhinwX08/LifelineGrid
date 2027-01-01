import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { Minus, Plus, RotateCcw } from 'lucide-react';
import {
  buildAmbulanceByCategory,
  disposeVehicleGroup,
  getAmbulanceCardTheme,
} from './vehicle-3d/ambulanceArchitectures';
import { attachWebglLifecycleGuards } from '../shared/webglLifecycle';

interface AmbulanceCategory3DViewerProps {
  vehicleCode: string;
  category: string;
  status?: string;
}

/**
 * Interactive Three.js 3D Ambulance Viewer modal/panel displaying the vehicle's
 * category-distinct procedural 3D silhouette (BLS, ALS, ICU, NEONATAL, FIRST_RESPONDER).
 * Supports drag to orbit, scroll to zoom, reset camera, loading state, and error fallback.
 */
export function AmbulanceCategory3DViewer({
  vehicleCode,
  category,
  status,
}: AmbulanceCategory3DViewerProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState(false);
  const [ready, setReady] = useState(false);
  const ctrlRef = useRef<{ zoom: (d: number) => void; reset: () => void } | null>(null);
  const theme = getAmbulanceCardTheme(category);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    setError(false);
    setReady(false);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      setError(true);
      return;
    }

    const w = Math.max(260, container.clientWidth);
    const h = Math.max(260, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.cursor = 'grab';
    renderer.domElement.style.touchAction = 'none';
    container.replaceChildren(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(32, w / h, 0.2, 40);

    scene.add(new THREE.HemisphereLight(0xf0f9ff, 0x102838, 1.35));
    const key = new THREE.DirectionalLight(0xffffff, 2.0);
    key.position.set(5, 8, 5);
    key.castShadow = true;
    scene.add(key);
    const fill = new THREE.DirectionalLight(0x93c5fd, 1.0);
    fill.position.set(-5, 3, -3);
    scene.add(fill);

    const plinth = new THREE.Mesh(
      new THREE.CircleGeometry(3.0, 48),
      new THREE.MeshStandardMaterial({ color: 0x0b1f33, roughness: 0.78 })
    );
    plinth.rotation.x = -Math.PI / 2;
    plinth.receiveShadow = true;
    scene.add(plinth);

    const vehicle = buildAmbulanceByCategory(category);
    scene.add(vehicle);

    const defTarget = new THREE.Vector3(0, 0.95, 0);
    const defPos = new THREE.Vector3(category === 'ICU' ? 6.2 : 5.2, 2.6, category === 'ICU' ? 5.6 : 4.6);
    const defaultSph = new THREE.Spherical().setFromVector3(defPos.clone().sub(defTarget));
    const sph = defaultSph.clone();
    const desiredSph = defaultSph.clone();

    let rafId: number | null = null;
    let disposed = false;

    const renderFrame = () => {
      rafId = null;
      if (disposed) return;
      sph.radius += (desiredSph.radius - sph.radius) * 0.16;
      sph.theta += (desiredSph.theta - sph.theta) * 0.16;
      sph.phi += (desiredSph.phi - sph.phi) * 0.16;
      camera.position.copy(defTarget).add(new THREE.Vector3().setFromSpherical(sph));
      camera.lookAt(defTarget);
      renderer.render(scene, camera);

      if (
        Math.abs(desiredSph.radius - sph.radius) > 0.001 ||
        Math.abs(desiredSph.theta - sph.theta) > 0.001 ||
        Math.abs(desiredSph.phi - sph.phi) > 0.001
      ) {
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };
    const schedule = () => {
      if (!disposed && rafId === null) rafId = window.requestAnimationFrame(renderFrame);
    };

    camera.position.copy(defPos);
    camera.lookAt(defTarget);
    renderer.render(scene, camera);
    setReady(true);

    let dragging = false;
    let lx = 0;
    let ly = 0;
    const onDown = (e: PointerEvent) => {
      dragging = true;
      lx = e.clientX;
      ly = e.clientY;
      renderer.domElement.style.cursor = 'grabbing';
      try {
        renderer.domElement.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    };
    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      desiredSph.theta -= (e.clientX - lx) * 0.01;
      desiredSph.phi = Math.max(0.25, Math.min(1.42, desiredSph.phi - (e.clientY - ly) * 0.008));
      lx = e.clientX;
      ly = e.clientY;
      schedule();
    };
    const onUp = () => {
      dragging = false;
      renderer.domElement.style.cursor = 'grab';
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      desiredSph.radius = Math.max(3.2, Math.min(11.5, desiredSph.radius + e.deltaY * 0.008));
      schedule();
    };

    renderer.domElement.addEventListener('pointerdown', onDown);
    renderer.domElement.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    renderer.domElement.addEventListener('wheel', onWheel, { passive: false });

    const ro = new ResizeObserver(() => {
      if (disposed || !container) return;
      const nw = Math.max(240, container.clientWidth);
      const nh = Math.max(220, container.clientHeight);
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh, false);
      schedule();
    });
    ro.observe(container);

    ctrlRef.current = {
      zoom: (d: number) => {
        desiredSph.radius = Math.max(3.2, Math.min(11.5, desiredSph.radius + d));
        schedule();
      },
      reset: () => {
        desiredSph.copy(defaultSph);
        schedule();
      },
    };

    const lifecycle = attachWebglLifecycleGuards(renderer.domElement, {
      onContextLost: () => setError(true),
      onContextRestored: () => {
        setError(false);
        schedule();
      },
    });

    return () => {
      disposed = true;
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      lifecycle.dispose();
      ro.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onDown);
      renderer.domElement.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      renderer.domElement.removeEventListener('wheel', onWheel);
      scene.remove(vehicle);
      disposeVehicleGroup(vehicle);
      plinth.geometry.dispose();
      (plinth.material as THREE.Material).dispose();
      renderer.dispose();
    };
  }, [category, attempt]);

  return (
    <div className="relative flex min-h-[420px] flex-col overflow-hidden rounded-2xl bg-[#041522] text-white">
      <div className="pointer-events-none absolute top-3 left-3 right-3 z-10 flex items-start justify-between gap-2">
        <div className="pointer-events-auto rounded-xl border border-white/15 bg-[#061b2c]/90 px-3 py-1.5 backdrop-blur-md">
          <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-cyan-300">
            {vehicleCode} · {category}
          </p>
          <p className="text-xs font-bold text-white">{theme.architectureLabel}</p>
          {status ? (
            <p className="font-mono text-[9.5px] text-[#9ebdce]">Status: {status.replaceAll('_', ' ')}</p>
          ) : null}
        </div>
        <div className="pointer-events-auto flex items-center gap-1 rounded-xl border border-white/15 bg-[#061b2c]/90 p-1 backdrop-blur-md">
          <button
            type="button"
            onClick={() => ctrlRef.current?.zoom(-1.1)}
            aria-label="Zoom in vehicle"
            className="cursor-pointer rounded-lg p-1.5 text-[#cfe3ef] hover:bg-white/10 hover:text-white"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => ctrlRef.current?.zoom(1.1)}
            aria-label="Zoom out vehicle"
            className="cursor-pointer rounded-lg p-1.5 text-[#cfe3ef] hover:bg-white/10 hover:text-white"
          >
            <Minus className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => ctrlRef.current?.reset()}
            aria-label="Reset vehicle camera"
            className="cursor-pointer rounded-lg p-1.5 text-[#cfe3ef] hover:bg-white/10 hover:text-white"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {error ? (
        <div className="flex flex-1 flex-col items-center justify-center p-6 text-center text-xs text-[#9ebdce]">
          <p className="font-bold text-white">3D WebGL unavailable on this device</p>
          <button
            type="button"
            onClick={() => setAttempt((a) => a + 1)}
            className="mt-3 cursor-pointer rounded-lg border border-cyan-400/45 bg-[#08263b] px-3 py-1.5 font-semibold text-cyan-200"
          >
            Retry 3D View
          </button>
        </div>
      ) : (
        <div className="relative flex-1">
          {!ready ? (
            <div className="absolute inset-0 flex items-center justify-center text-xs text-[#9ebdce]">
              Loading {theme.shortLabel} 3D model…
            </div>
          ) : null}
          <div
            ref={mountRef}
            className="h-full min-h-[420px] w-full flex-1"
            role="img"
            aria-label={`Interactive 3D model of ${vehicleCode} (${category})`}
          />
        </div>
      )}

      <div className="pointer-events-none absolute bottom-3 left-3 right-3 z-10 flex flex-wrap items-center justify-between gap-2 text-[10px]">
        <span className="rounded-lg border border-white/10 bg-[#041522]/85 px-2.5 py-1 text-[#9ec2d4]">
          Drag to rotate · Scroll to zoom
        </span>
        <span className="rounded-lg border border-amber-400/25 bg-[#041522]/85 px-2.5 py-1 font-mono text-[9.5px] text-amber-200/90">
          CATEGORY-DISTINCT 3D MODEL · SYNTHETIC PROTOTYPE
        </span>
      </div>
    </div>
  );
}
