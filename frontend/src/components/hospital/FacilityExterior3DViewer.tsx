import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { Maximize2, Minimize2, Minus, Plus, RotateCcw } from 'lucide-react';
import {
  buildFacilityArchitecture,
  disposeLocalMaterials,
  getFacilityArchMeta,
} from './hospital-3d/facilityArchitectures';
import { createHospitalMaterials } from './hospital-3d/materials';
import { attachWebglLifecycleGuards } from '../shared/webglLifecycle';

interface FacilityExterior3DViewerProps {
  facilityCode: string;
  facilityName: string;
  operatingStatus?: string;
  compact?: boolean;
  className?: string;
}

/**
 * Interactive Three.js exterior architectural viewer for any registered hospital facility.
 * - Supports drag to orbit, wheel/pinch to zoom, Shift+drag / right-drag to pan, Reset Camera,
 *   and Fullscreen toggle.
 * - Renders on demand (zero wasted idle CPU/GPU spin) and disposes cleanly on unmount.
 * - Provides explicit loading state, WebGL error fallback, and Retry recovery.
 */
export function FacilityExterior3DViewer({
  facilityCode,
  facilityName,
  operatingStatus,
  compact = false,
  className = '',
}: FacilityExterior3DViewerProps) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [webglError, setWebglError] = useState(false);
  const [ready, setReady] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const ctrlRef = useRef<{ zoom: (d: number) => void; reset: () => void } | null>(null);

  const meta = getFacilityArchMeta(facilityCode);

  useEffect(() => {
    const onFs = () => {
      setIsFullscreen(Boolean(document.fullscreenElement === wrapperRef.current));
    };
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    setWebglError(false);
    setReady(false);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError(true);
      return;
    }

    const width = Math.max(260, container.clientWidth);
    const height = Math.max(260, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.cursor = 'grab';
    renderer.domElement.style.touchAction = 'none';
    container.replaceChildren(renderer.domElement);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x041522, 0.017);

    const camera = new THREE.PerspectiveCamera(34, width / height, 0.4, 90);

    // Dusk architectural lighting
    scene.add(new THREE.HemisphereLight(0xdaf3ff, 0x102838, 1.2));
    const keyLight = new THREE.DirectionalLight(0xfff5e6, 1.9);
    keyLight.position.set(12, 18, 13);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 48;
    keyLight.shadow.camera.left = -10.5;
    keyLight.shadow.camera.right = 10.5;
    keyLight.shadow.camera.top = 10.5;
    keyLight.shadow.camera.bottom = -10.5;
    keyLight.shadow.bias = -0.0004;
    keyLight.shadow.normalBias = 0.03;
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0x7fd8f0, 0.78);
    fillLight.position.set(-11, 8, -9);
    scene.add(fillLight);

    const mats = createHospitalMaterials();
    const built = buildFacilityArchitecture(facilityCode, mats);
    scene.add(built.group);

    // Spherical orbit camera state with smooth damped transitions
    const defaultTarget = new THREE.Vector3(...built.cameraTarget);
    const defaultPos = new THREE.Vector3(...built.cameraPosition);
    const offset = defaultPos.clone().sub(defaultTarget);
    const defaultSph = new THREE.Spherical().setFromVector3(offset);

    const target = defaultTarget.clone();
    const desiredTarget = defaultTarget.clone();
    const sph = defaultSph.clone();
    const desiredSph = defaultSph.clone();

    let rafId: number | null = null;
    let disposed = false;

    const applyAndRender = () => {
      rafId = null;
      if (disposed) return;

      const eps = 0.0008;
      sph.radius += (desiredSph.radius - sph.radius) * 0.16;
      sph.theta += (desiredSph.theta - sph.theta) * 0.16;
      sph.phi += (desiredSph.phi - sph.phi) * 0.16;
      target.lerp(desiredTarget, 0.16);

      camera.position.copy(target).add(new THREE.Vector3().setFromSpherical(sph));
      camera.lookAt(target);
      renderer.render(scene, camera);

      const stillMoving =
        Math.abs(desiredSph.radius - sph.radius) > eps ||
        Math.abs(desiredSph.theta - sph.theta) > eps ||
        Math.abs(desiredSph.phi - sph.phi) > eps ||
        target.distanceTo(desiredTarget) > eps;
      if (stillMoving) {
        rafId = window.requestAnimationFrame(applyAndRender);
      }
    };

    const scheduleRender = () => {
      if (disposed || rafId !== null) return;
      rafId = window.requestAnimationFrame(applyAndRender);
    };

    // Initial synchronous frame
    camera.position.copy(defaultPos);
    camera.lookAt(defaultTarget);
    renderer.render(scene, camera);
    setReady(true);

    // Pointer interaction (orbit + Shift/right-click pan)
    let dragging = false;
    let panMode = false;
    let lastX = 0;
    let lastY = 0;

    const onPointerDown = (e: PointerEvent) => {
      dragging = true;
      panMode = e.button === 2 || e.shiftKey;
      lastX = e.clientX;
      lastY = e.clientY;
      renderer.domElement.style.cursor = 'grabbing';
      try {
        renderer.domElement.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;

      if (panMode) {
        const panScale = sph.radius * 0.0014;
        const right = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 0);
        const up = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 1);
        desiredTarget.addScaledVector(right, -dx * panScale);
        desiredTarget.addScaledVector(up, dy * panScale);
        desiredTarget.x = Math.max(-6, Math.min(6, desiredTarget.x));
        desiredTarget.z = Math.max(-6, Math.min(6, desiredTarget.z));
        desiredTarget.y = Math.max(0, Math.min(6, desiredTarget.y));
      } else {
        desiredSph.theta -= dx * 0.0075;
        desiredSph.phi = Math.max(0.28, Math.min(1.42, desiredSph.phi - dy * 0.0065));
      }
      scheduleRender();
    };
    const onPointerUp = () => {
      dragging = false;
      renderer.domElement.style.cursor = 'grab';
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      desiredSph.radius = Math.max(7.5, Math.min(30, desiredSph.radius + e.deltaY * 0.012));
      scheduleRender();
    };
    const onContextMenu = (e: MouseEvent) => e.preventDefault();

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('wheel', onWheel, { passive: false });
    renderer.domElement.addEventListener('contextmenu', onContextMenu);

    const ro = new ResizeObserver(() => {
      if (disposed || !container) return;
      const w = Math.max(240, container.clientWidth);
      const h = Math.max(220, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
      scheduleRender();
    });
    ro.observe(container);

    ctrlRef.current = {
      zoom: (delta: number) => {
        desiredSph.radius = Math.max(7.5, Math.min(30, desiredSph.radius + delta));
        scheduleRender();
      },
      reset: () => {
        desiredSph.copy(defaultSph);
        desiredTarget.copy(defaultTarget);
        scheduleRender();
      },
    };

    const lifecycle = attachWebglLifecycleGuards(renderer.domElement, {
      onContextLost: () => setWebglError(true),
      onContextRestored: () => {
        setWebglError(false);
        scheduleRender();
      },
    });

    return () => {
      disposed = true;
      ctrlRef.current = null;
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      lifecycle.dispose();
      ro.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('wheel', onWheel);
      renderer.domElement.removeEventListener('contextmenu', onContextMenu);
      scene.remove(built.group);
      built.disposeExtras();
      disposeLocalMaterials(built.group);
      mats.dispose();
      renderer.dispose();
    };
  }, [facilityCode, attempt]);

  const toggleFullscreen = () => {
    const el = wrapperRef.current;
    if (!el) return;
    if (document.fullscreenElement === el) {
      void document.exitFullscreen?.();
    } else {
      void el.requestFullscreen?.();
    }
  };

  return (
    <div
      ref={wrapperRef}
      className={`lg-hosp-panel-glow relative flex flex-col overflow-hidden rounded-2xl bg-[#03111d] ${
        compact ? 'min-h-[360px]' : 'min-h-[480px] sm:min-h-[520px] lg:min-h-[540px]'
      } ${className}`}
    >
      {/* Top Info Pill */}
      <div className="pointer-events-none absolute top-3 left-3 right-3 z-10 flex flex-wrap items-start justify-between gap-2">
        <div className="pointer-events-auto rounded-xl border border-[#17445b] bg-[#061a2b]/90 px-3 py-1.5 backdrop-blur-md">
          <p className="font-mono text-[10px] font-bold tracking-wider uppercase" style={{ color: meta.accentHex }}>
            {facilityCode} · 3D Architecture
          </p>
          <p className="text-xs font-bold text-[#eaf7fc]">
            {facilityName.replace(/\s*\[DEMO\]/i, '')}
          </p>
          <p className="text-[10px] text-[#96b3c4]">{meta.architectureLabel}</p>
        </div>

        <div className="pointer-events-auto flex items-center gap-1 rounded-xl border border-[#17445b] bg-[#061a2b]/90 p-1 backdrop-blur-md">
          {operatingStatus ? (
            <span className="hidden rounded-lg border border-white/10 bg-[#041524] px-2 py-1 font-mono text-[9.5px] font-bold text-[#cbe3f0] sm:inline">
              {operatingStatus.replace(/_/g, ' ')}
            </span>
          ) : null}
          <button
            type="button"
            onClick={() => ctrlRef.current?.zoom(-2.4)}
            aria-label="Zoom in 3D model"
            title="Zoom in"
            className="cursor-pointer rounded-lg p-1.5 text-[#cfe3ef] hover:bg-[#17445b]/60 hover:text-white"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => ctrlRef.current?.zoom(2.4)}
            aria-label="Zoom out 3D model"
            title="Zoom out"
            className="cursor-pointer rounded-lg p-1.5 text-[#cfe3ef] hover:bg-[#17445b]/60 hover:text-white"
          >
            <Minus className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => ctrlRef.current?.reset()}
            aria-label="Reset 3D camera"
            title="Reset camera"
            className="cursor-pointer rounded-lg p-1.5 text-[#cfe3ef] hover:bg-[#17445b]/60 hover:text-white"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={toggleFullscreen}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'View 3D model fullscreen'}
            title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
            className="cursor-pointer rounded-lg p-1.5 text-[#cfe3ef] hover:bg-[#17445b]/60 hover:text-white"
          >
            {isFullscreen ? (
              <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {/* WebGL Canvas or Honest Fallback */}
      {webglError ? (
        <div className="flex flex-1 flex-col items-center justify-center p-6 text-center text-xs text-[#96b3c4]">
          <p className="font-bold text-[#eaf7fc]">Interactive 3D view unavailable on this device</p>
          <p className="mt-1 max-w-sm">
            WebGL could not initialize for {facilityName.replace(/\s*\[DEMO\]/i, '')}. All hospital referral, capacity, and handover workflows remain fully operational.
          </p>
          <button
            type="button"
            onClick={() => setAttempt((a) => a + 1)}
            className="mt-3 cursor-pointer rounded-lg border border-[#27e8f2]/45 bg-[#08263b] px-3 py-1.5 text-[11px] font-semibold text-[#7ef2f7] hover:bg-[#0d3552]"
          >
            Retry 3D Model
          </button>
        </div>
      ) : (
        <div className="relative flex-1">
          {!ready ? (
            <div className="absolute inset-0 flex items-center justify-center text-xs text-[#96b3c4]">
              Loading {meta.shortTitle} 3D architecture…
            </div>
          ) : null}
          <div
            ref={mountRef}
            className="h-full min-h-[360px] w-full flex-1"
            role="img"
            aria-label={`Interactive 3D exterior architectural model of ${facilityName}`}
          />
        </div>
      )}

      {/* Bottom Controls Hint */}
      <div className="pointer-events-none absolute bottom-3 left-3 right-3 z-10 flex flex-wrap items-center justify-between gap-2 text-[10px]">
        <span className="rounded-lg border border-white/10 bg-[#041524]/85 px-2.5 py-1 text-[#9ec2d4] backdrop-blur-sm">
          Drag to rotate · Scroll to zoom · Shift+Drag to pan
        </span>
        <span className="rounded-lg border border-amber-400/25 bg-[#041524]/85 px-2.5 py-1 font-mono text-[9.5px] text-amber-200/90 backdrop-blur-sm">
          ILLUSTRATIVE 3D EXTERIOR · SYNTHETIC PROTOTYPE
        </span>
      </div>
    </div>
  );
}
