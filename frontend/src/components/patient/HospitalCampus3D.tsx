import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  Ambulance,
  Building2,
  DoorOpen,
  Pause,
  Play,
  Siren,
  Stethoscope,
  X,
} from 'lucide-react';
import {
  buildHospitalCampus,
  CAMPUS_HOTSPOTS,
  type CampusHotspotMeta,
  type CampusZoneId,
} from './hospital-campus/hospitalCampusBuilder';

interface HospitalCampus3DProps {
  /** Compact rendering mode for narrow screens (fewer trees/shadows). */
  compact?: boolean;
  /** Optional class override on the outer container. */
  className?: string;
}

const HOTSPOT_ICONS: Record<CampusZoneId, typeof Building2> = {
  'main-hospital': Building2,
  'medical-wing': Stethoscope,
  'emergency-dept': Siren,
  'ambulance-entrance': Ambulance,
  'main-entrance': DoorOpen,
};

function canCreateWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return !!(
      window.WebGLRenderingContext &&
      (canvas.getContext('webgl2') || canvas.getContext('webgl'))
    );
  } catch {
    return false;
  }
}

export function HospitalCampus3D({ compact = false, className = '' }: HospitalCampus3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const hotspotRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const [webglFailed, setWebglFailed] = useState(false);
  const [hoveredZone, setHoveredZone] = useState<CampusHotspotMeta | null>(null);
  const [activeZone, setActiveZone] = useState<CampusHotspotMeta | null>(null);
  const [orbitPaused, setOrbitPaused] = useState(false);

  const activeZoneRef = useRef<CampusZoneId | null>(null);
  const hoveredZoneRef = useRef<CampusZoneId | null>(null);
  const orbitPausedRef = useRef(false);

  useEffect(() => {
    activeZoneRef.current = activeZone?.id ?? null;
  }, [activeZone]);

  useEffect(() => {
    hoveredZoneRef.current = hoveredZone?.id ?? null;
  }, [hoveredZone]);

  useEffect(() => {
    orbitPausedRef.current = orbitPaused;
  }, [orbitPaused]);

  // Close active popover on Escape
  useEffect(() => {
    if (!activeZone) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setActiveZone(null);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeZone]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    if (!canCreateWebGL()) {
      setWebglFailed(true);
      return;
    }

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
        logarithmicDepthBuffer: false,
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    const width = Math.max(container.clientWidth, 1);
    const height = Math.max(container.clientHeight, 1);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, compact ? 1.5 : 2));
    renderer.setSize(width, height, false);
    renderer.shadowMap.enabled = !compact;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.04;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.touchAction = 'pan-y';
    renderer.domElement.style.cursor = 'grab';
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglFailed(true);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

    // --- Scene & Tight Depth-Buffer Camera (near=1.5, far=36 eliminates Z-fighting!) ---
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(31, width / height, 1.5, 36);

    // --- Calm, Constant Architectural Daylight Lighting ---
    const hemiLight = new THREE.HemisphereLight(0xf6fcfc, 0xabd6d4, 1.32);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfffaf2, 1.75);
    keyLight.position.set(7.5, 11.5, 6.8);
    if (!compact) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 2;
      keyLight.shadow.camera.far = 26;
      keyLight.shadow.camera.left = -5.6;
      keyLight.shadow.camera.right = 5.6;
      keyLight.shadow.camera.top = 5.6;
      keyLight.shadow.camera.bottom = -5.6;
      keyLight.shadow.bias = -0.0002;
      keyLight.shadow.normalBias = 0.04;
    }
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xc2f0ec, 0.68);
    fillLight.position.set(-7, 5.5, -5);
    scene.add(fillLight);

    // --- Build Completely Stationary, Deterministic Hospital Campus ---
    const campus = buildHospitalCampus(compact);
    scene.add(campus.root);

    // Bake shadow map ONCE (zero shadow flickering/shimmer during camera orbit!)
    if (!compact) {
      renderer.shadowMap.needsUpdate = true;
    }

    // Orbit state (calm ~45s revolution, clamped pitch so never flips)
    let targetAzimuth = -0.34;
    let currentAzimuth = -0.34;
    let targetPolar = 1.05;
    let currentPolar = 1.05;
    let targetRadius = compact ? 15.0 : 13.8;
    let currentRadius = targetRadius;

    let dragging = false;
    let pointerDownX = 0;
    let pointerDownY = 0;
    let lastX = 0;
    let lastY = 0;
    let pointerMoved = false;

    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    const projVec = new THREE.Vector3();

    const hitTestZone = (clientX: number, clientY: number): CampusHotspotMeta | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return null;
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(campus.interactiveMeshes, false);
      if (hits.length > 0) {
        const zoneId = hits[0]?.object.userData.zoneId as CampusZoneId | undefined;
        if (zoneId) {
          return CAMPUS_HOTSPOTS.find((h) => h.id === zoneId) ?? null;
        }
      }
      return null;
    };

    const onPointerDown = (e: PointerEvent) => {
      dragging = true;
      pointerMoved = false;
      pointerDownX = e.clientX;
      pointerDownY = e.clientY;
      lastX = e.clientX;
      lastY = e.clientY;
      renderer.domElement.style.cursor = 'grabbing';
      renderer.domElement.setPointerCapture?.(e.pointerId);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (dragging) {
        const dx = e.clientX - lastX;
        const dy = e.clientY - lastY;
        lastX = e.clientX;
        lastY = e.clientY;
        if (Math.hypot(e.clientX - pointerDownX, e.clientY - pointerDownY) > 5) {
          pointerMoved = true;
        }
        targetAzimuth -= dx * 0.008;
        targetPolar = Math.min(1.2, Math.max(0.58, targetPolar - dy * 0.005));
      } else {
        const found = hitTestZone(e.clientX, e.clientY);
        setHoveredZone((prev) => (prev?.id === found?.id ? prev : found));
        renderer.domElement.style.cursor = found ? 'pointer' : 'grab';
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!dragging) return;
      dragging = false;
      renderer.domElement.style.cursor = 'grab';
      renderer.domElement.releasePointerCapture?.(e.pointerId);
      if (!pointerMoved) {
        const found = hitTestZone(e.clientX, e.clientY);
        setActiveZone(found);
      }
    };

    const onPointerLeave = () => {
      dragging = false;
      renderer.domElement.style.cursor = 'grab';
      setHoveredZone(null);
    };

    const onWheel = (e: WheelEvent) => {
      if (compact) return;
      e.preventDefault();
      targetRadius = Math.min(15.8, Math.max(9.6, targetRadius + e.deltaY * 0.0055));
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointerleave', onPointerLeave);
    renderer.domElement.addEventListener('wheel', onWheel, { passive: false });

    const resizeObserver = new ResizeObserver(() => {
      const w = Math.max(container.clientWidth, 1);
      const h = Math.max(container.clientHeight, 1);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    });
    resizeObserver.observe(container);

    let isVisible = true;
    let isTabVisible = document.visibilityState === 'visible';
    const io = new IntersectionObserver(
      (entries) => {
        isVisible = entries[0]?.isIntersecting ?? true;
      },
      { threshold: 0.05 }
    );
    io.observe(container);

    const onVisChange = () => {
      isTabVisible = document.visibilityState === 'visible';
    };
    document.addEventListener('visibilitychange', onVisChange);

    const projectHotspots = () => {
      const cw = container.clientWidth;
      const ch = container.clientHeight;
      campus.root.updateMatrixWorld(true);
      for (const h of CAMPUS_HOTSPOTS) {
        const el = hotspotRefs.current[h.id];
        if (!el) continue;
        projVec.set(h.anchor[0], h.anchor[1], h.anchor[2]);
        projVec.applyMatrix4(campus.root.matrixWorld);
        projVec.project(camera);
        const sx = (projVec.x * 0.5 + 0.5) * cw;
        const sy = (-projVec.y * 0.5 + 0.5) * ch;
        const visible = projVec.z < 1 && sx > 14 && sx < cw - 14 && sy > 14 && sy < ch - 14;
        el.style.transform = `translate3d(${sx}px, ${sy}px, 0) translate(-50%, -50%)`;
        el.style.opacity = visible ? '1' : '0';
        el.style.pointerEvents = visible ? 'auto' : 'none';
      }
    };

    let lastFrameTime = performance.now();
    let rafId = 0;

    const animate = (now: number) => {
      rafId = window.requestAnimationFrame(animate);
      if (!isVisible || !isTabVisible) {
        lastFrameTime = now;
        return;
      }

      const dt = Math.min((now - lastFrameTime) / 1000, 0.05);
      lastFrameTime = now;

      // Calm, slow continuous camera orbit ONLY (building, grass, and terrain stay 100% stationary!)
      if (
        !prefersReducedMotion &&
        !orbitPausedRef.current &&
        !dragging &&
        !hoveredZoneRef.current &&
        !activeZoneRef.current
      ) {
        targetAzimuth += dt * ((Math.PI * 2) / 45); // ~45s per revolution
      }

      currentAzimuth += (targetAzimuth - currentAzimuth) * 0.08;
      currentPolar += (targetPolar - currentPolar) * 0.08;
      currentRadius += (targetRadius - currentRadius) * 0.09;

      camera.position.set(
        Math.sin(currentPolar) * Math.sin(currentAzimuth) * currentRadius,
        Math.cos(currentPolar) * currentRadius + 0.92,
        Math.sin(currentPolar) * Math.cos(currentAzimuth) * currentRadius
      );
      camera.lookAt(0, 0.72, 0.08);

      renderer.render(scene, camera);
      projectHotspots();
    };

    // Draw first settled frame immediately with zero pop-in
    camera.position.set(
      Math.sin(currentPolar) * Math.sin(currentAzimuth) * currentRadius,
      Math.cos(currentPolar) * currentRadius + 0.92,
      Math.sin(currentPolar) * Math.cos(currentAzimuth) * currentRadius
    );
    camera.lookAt(0, 0.72, 0.08);
    renderer.render(scene, camera);
    projectHotspots();

    rafId = window.requestAnimationFrame(animate);

    return () => {
      window.cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      io.disconnect();
      document.removeEventListener('visibilitychange', onVisChange);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointerleave', onPointerLeave);
      renderer.domElement.removeEventListener('wheel', onWheel);
      campus.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [compact]);

  if (webglFailed) {
    return (
      <div className={`relative overflow-hidden ${className}`}>
        <img
          src="/assets/patient/hero-hospital.webp"
          alt="Connected hospital campus and emergency ambulance preview"
          className="h-full w-full object-cover object-center opacity-95"
        />
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      aria-label="Interactive 3D Lifeline Grid Hospital Campus miniature"
      className={`relative select-none ${className}`}
    >
      {/* Discreet projected 3D hotspot markers */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {CAMPUS_HOTSPOTS.map((spot) => {
          const Icon = HOTSPOT_ICONS[spot.id];
          const isActive = activeZone?.id === spot.id;
          const isHovered = hoveredZone?.id === spot.id;
          return (
            <button
              key={spot.id}
              ref={(el) => {
                hotspotRefs.current[spot.id] = el;
              }}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setActiveZone((prev) => (prev?.id === spot.id ? null : spot));
              }}
              onMouseEnter={() => setHoveredZone(spot)}
              onMouseLeave={() => setHoveredZone(null)}
              aria-label={`Inspect ${spot.label}`}
              aria-pressed={isActive}
              style={{
                opacity: 0,
                borderColor: isActive || isHovered ? spot.accent : 'rgba(255,255,255,0.9)',
              }}
              className="group absolute top-0 left-0 inline-flex cursor-pointer items-center gap-1 rounded-full border bg-white/85 px-1.5 py-0.5 text-[10px] font-semibold text-[#102533] shadow-[0_4px_14px_-5px_rgba(7,51,63,0.28)] backdrop-blur-md transition-[opacity,background-color,box-shadow] duration-200 hover:bg-white"
            >
              <span
                className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-white"
                style={{ backgroundColor: spot.accent }}
                aria-hidden="true"
              >
                <Icon className="h-2.5 w-2.5" />
              </span>
              <span className="hidden whitespace-nowrap sm:inline">{spot.shortLabel}</span>
            </button>
          );
        })}
      </div>

      {/* Subtle hover tooltip when not pinned open */}
      {hoveredZone && !activeZone ? (
        <div
          role="tooltip"
          className="pointer-events-none absolute bottom-3 left-3 z-20 max-w-[230px] rounded-xl border border-white/90 bg-white/94 px-3 py-2 text-left shadow-md backdrop-blur-md"
        >
          <p className="text-[11px] font-bold text-[#102533]">{hoveredZone.label}</p>
          <p className="text-[11px] text-[#4b616e]">{hoveredZone.subtitle}</p>
        </div>
      ) : null}

      {/* Clickable hotspot info popover */}
      {activeZone ? (
        <div
          role="region"
          aria-label={activeZone.label}
          className="absolute bottom-3 left-3 z-30 w-[264px] max-w-[calc(100%-1.5rem)] rounded-2xl border border-white/95 bg-white/96 p-3 text-left shadow-[0_14px_30px_-10px_rgba(7,51,63,0.32)] backdrop-blur-md"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <p
                className="text-[10px] font-bold tracking-wider uppercase"
                style={{ color: activeZone.accent }}
              >
                {activeZone.subtitle}
              </p>
              <h4 className="font-display text-sm font-bold text-[#102533]">{activeZone.label}</h4>
            </div>
            <button
              type="button"
              onClick={() => setActiveZone(null)}
              aria-label="Close building info"
              className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full border border-[#d6e4e4] text-[#4b616e] hover:bg-[#eef7f6] hover:text-[#102533]"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
          <p className="mt-1.5 text-[12px] leading-relaxed text-[#38525f]">
            {activeZone.description}
          </p>
          {activeZone.note ? (
            <p className="mt-2 rounded-lg bg-[#eef8f7] px-2.5 py-1.5 text-[11px] font-medium text-[#0c5f59]">
              {activeZone.note}
            </p>
          ) : null}
        </div>
      ) : null}

      {/* Discreet orbit pause toggle + interaction hint */}
      <div className="absolute right-3 bottom-2.5 z-20 flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => setOrbitPaused((p) => !p)}
          aria-label={orbitPaused ? 'Resume camera rotation' : 'Pause camera rotation'}
          title={orbitPaused ? 'Resume camera rotation' : 'Pause camera rotation'}
          className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full border border-white/85 bg-white/78 text-[#24444f] shadow-xs backdrop-blur-sm transition-colors hover:bg-white"
        >
          {orbitPaused ? (
            <Play className="h-3 w-3" aria-hidden="true" />
          ) : (
            <Pause className="h-3 w-3" aria-hidden="true" />
          )}
        </button>
        {!hoveredZone && !activeZone ? (
          <span className="pointer-events-none rounded-full border border-white/75 bg-white/70 px-2.5 py-0.5 text-[10px] font-medium text-[#3f5d68] backdrop-blur-sm">
            Drag to orbit · Click markers
          </span>
        ) : null}
      </div>
    </div>
  );
}

export default HospitalCampus3D;
