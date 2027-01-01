import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Bone,
  Brain,
  Droplets,
  Dumbbell,
  HeartPulse,
  Minus,
  Plus,
  RotateCcw,
  Wind,
} from 'lucide-react';
import * as THREE from 'three';
import { loadGltfCached } from '../crew/gltfLoader';
import { attachWebglLifecycleGuards } from '../shared/webglLifecycle';

export type BodySystemId =
  | 'cardiac'
  | 'respiratory'
  | 'digestive'
  | 'nervous'
  | 'skeletal'
  | 'muscular'
  | 'circulatory';

interface BodySystemDef {
  id: BodySystemId;
  label: string;
  icon: typeof HeartPulse;
  color: string;
  accentHex: number;
  emissiveHex: number;
  referenceTitle: string;
  referenceNote: string;
  targetY: number;
  dist: number;
}

const BODY_SYSTEMS: readonly BodySystemDef[] = [
  {
    id: 'cardiac',
    label: 'Cardiac',
    icon: HeartPulse,
    color: '#ff6b7a',
    accentHex: 0xff4d6d,
    emissiveHex: 0xbe123c,
    referenceTitle: 'Cardiovascular',
    referenceNote: 'Reference only. Monitored values do not establish a diagnosis.',
    targetY: 1.28,
    dist: 1.65,
  },
  {
    id: 'respiratory',
    label: 'Respiratory',
    icon: Wind,
    color: '#38e8ff',
    accentHex: 0x38e8ff,
    emissiveHex: 0x0e7490,
    referenceTitle: 'Pulmonary',
    referenceNote: 'Reference only. Confirm airway and breathing with the care team.',
    targetY: 1.3,
    dist: 1.75,
  },
  {
    id: 'digestive',
    label: 'Digestive',
    icon: Activity,
    color: '#f5b041',
    accentHex: 0xf5b041,
    emissiveHex: 0x92400e,
    referenceTitle: 'Gastrointestinal',
    referenceNote: 'Reference only. No abdominal lab or imaging results loaded.',
    targetY: 0.96,
    dist: 1.85,
  },
  {
    id: 'nervous',
    label: 'Nervous',
    icon: Brain,
    color: '#b794ff',
    accentHex: 0xa78bfa,
    emissiveHex: 0x5b21b6,
    referenceTitle: 'Neurological',
    referenceNote: 'Reference only. Check clinician notes for neuro exam.',
    targetY: 1.56,
    dist: 1.55,
  },
  {
    id: 'skeletal',
    label: 'Skeletal',
    icon: Bone,
    color: '#d8eef8',
    accentHex: 0xe5f3fa,
    emissiveHex: 0x38bdf8,
    referenceTitle: 'Musculoskeletal',
    referenceNote: 'Reference only. No X-ray or CT imaging loaded.',
    targetY: 0.92,
    dist: 2.95,
  },
  {
    id: 'muscular',
    label: 'Muscular',
    icon: Dumbbell,
    color: '#4de1b8',
    accentHex: 0x2dd4bf,
    emissiveHex: 0x0f766e,
    referenceTitle: 'Soft Tissue',
    referenceNote: 'Reference only. See referral notes for trauma details.',
    targetY: 0.94,
    dist: 2.95,
  },
  {
    id: 'circulatory',
    label: 'Circulatory',
    icon: Droplets,
    color: '#5ca9ff',
    accentHex: 0x5ca9ff,
    emissiveHex: 0x1d4ed8,
    referenceTitle: 'Vascular',
    referenceNote: 'Reference only. Monitored values do not establish a vascular diagnosis.',
    targetY: 1.0,
    dist: 2.65,
  },
];

function applySystemStyling(root: THREE.Object3D, system: BodySystemDef) {
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const name = obj.name.toLowerCase();
    const parentName = obj.parent?.name?.toLowerCase() ?? '';
    const full = `${parentName}/${name}`;

    const isSkin = full.includes('skin');
    const isBone = full.includes('skeleton') || full.includes('spine') || full.includes('sternum');
    const isMuscle = full.includes('muscle') || full.includes('deltoid') || full.includes('trapezius');
    const isVessel =
      full.includes('arter') || full.includes('vein') || full.includes('aorta') || full.includes('vessel');
    const isNerve = full.includes('nerve') || full.includes('spinal_cord');
    const isBrain = name.includes('brain') || name.includes('cerebell');
    const isHeart = name.includes('heart') || name.includes('coronary');
    const isLung = name.includes('lung') || name.includes('trachea') || name.includes('bronch');
    const isDigestive =
      name.includes('liver') ||
      name.includes('stomach') ||
      name.includes('colon') ||
      name.includes('intestin') ||
      name.includes('gallbladder') ||
      name.includes('pancreas') ||
      name.includes('appendix');

    if (!obj.userData['origMatCloned']) {
      obj.material = new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        roughness: 0.36,
        metalness: 0.12,
        transparent: true,
        opacity: 0.35,
      });
      obj.userData['origMatCloned'] = true;
    }

    const mat = obj.material as THREE.MeshStandardMaterial;

    const isTarget =
      (system.id === 'cardiac' && (isHeart || name.includes('aorta'))) ||
      (system.id === 'respiratory' && isLung) ||
      (system.id === 'digestive' && isDigestive) ||
      (system.id === 'nervous' && (isBrain || isNerve)) ||
      (system.id === 'skeletal' && isBone) ||
      (system.id === 'muscular' && isMuscle) ||
      (system.id === 'circulatory' && (isVessel || isHeart));

    if (isTarget) {
      obj.visible = true;
      mat.color.setHex(system.accentHex);
      mat.emissive.setHex(system.emissiveHex);
      mat.emissiveIntensity = system.id === 'skeletal' || system.id === 'muscular' ? 0.36 : 0.72;
      mat.opacity = 0.96;
      mat.transparent = false;
      mat.depthWrite = true;
      return;
    }

    if (isSkin) {
      obj.visible = true;
      mat.color.setHex(0x38bdf8);
      mat.emissive.setHex(0x07364e);
      mat.emissiveIntensity = 0.22;
      mat.opacity = system.id === 'skeletal' || system.id === 'muscular' ? 0.09 : 0.14;
      mat.transparent = true;
      mat.depthWrite = false;
      return;
    }

    if (isBone) {
      obj.visible = true;
      mat.color.setHex(0x93c5fd);
      mat.emissive.setHex(0x0c4a6e);
      mat.emissiveIntensity = 0.14;
      mat.opacity = 0.24;
      mat.transparent = true;
      mat.depthWrite = false;
      return;
    }

    if (isMuscle) {
      obj.visible = false;
      return;
    }

    obj.visible = system.id !== 'skeletal' && system.id !== 'muscular';
    mat.color.setHex(0x38bdf8);
    mat.emissive.setHex(0x0c4a6e);
    mat.emissiveIntensity = 0.12;
    mat.opacity = 0.18;
    mat.transparent = true;
    mat.depthWrite = false;
  });
}

function buildProceduralFallback(): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0c4a6e,
    emissiveIntensity: 0.3,
    transparent: true,
    opacity: 0.5,
  });
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.11, 20, 16), mat);
  head.position.y = 1.68;
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.12, 16), mat);
  neck.position.y = 1.54;
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.14, 0.62, 20), mat);
  torso.scale.set(1.05, 1, 0.65);
  torso.position.y = 1.18;
  g.add(head, neck, torso);
  for (const s of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.045, 0.84, 14), mat);
    leg.position.set(s * 0.09, 0.42, 0);
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.032, 0.62, 14), mat);
    arm.position.set(s * 0.26, 1.14, 0);
    arm.rotation.z = s * 0.12;
    g.add(leg, arm);
  }
  return g;
}

export function ClinicianBodySystemVisual({
  viewportHeightClass = 'min-h-[280px]',
  panelClassName = 'lg-clin-panel',
}: {
  viewportHeightClass?: string;
  panelClassName?: string;
} = {}) {
  const [selected, setSelected] = useState<BodySystemId>('cardiac');
  const [modelStatus, setModelStatus] = useState<'loading' | 'gltf' | 'fallback'>('loading');
  const [webglFailed, setWebglFailed] = useState(false);

  const mountRef = useRef<HTMLDivElement | null>(null);
  const activeRootRef = useRef<THREE.Object3D | null>(null);
  const activeSystemRef = useRef<BodySystemDef>(BODY_SYSTEMS[0]!);
  const yawRef = useRef(0.18);
  const distRef = useRef(BODY_SYSTEMS[0]!.dist);
  const targetYRef = useRef(BODY_SYSTEMS[0]!.targetY);

  const activeDef = BODY_SYSTEMS.find((s) => s.id === selected) ?? BODY_SYSTEMS[0]!;

  useEffect(() => {
    activeSystemRef.current = activeDef;
    distRef.current = activeDef.dist;
    targetYRef.current = activeDef.targetY;
    if (activeRootRef.current) {
      applySystemStyling(activeRootRef.current, activeDef);
    }
  }, [activeDef]);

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
    const height = Math.max(260, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    container.replaceChildren(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, width / height, 0.05, 30);

    const hemi = new THREE.HemisphereLight(0xa5f3fc, 0x041421, 1.0);
    const key = new THREE.DirectionalLight(0xe0f2fe, 1.85);
    key.position.set(2.5, 4.0, 3.5);
    const rim = new THREE.DirectionalLight(0x27e8f2, 1.35);
    rim.position.set(-2.5, 2.0, -3.0);
    scene.add(hemi, key, rim);

    const ringOuter = new THREE.Mesh(
      new THREE.RingGeometry(0.42, 0.45, 56),
      new THREE.MeshBasicMaterial({
        color: 0x27e8f2,
        transparent: true,
        opacity: 0.5,
        side: THREE.DoubleSide,
      })
    );
    ringOuter.rotation.x = -Math.PI / 2;
    ringOuter.position.y = 0.005;
    scene.add(ringOuter);

    const ringInner = new THREE.Mesh(
      new THREE.CircleGeometry(0.39, 56),
      new THREE.MeshBasicMaterial({
        color: 0x00d5e8,
        transparent: true,
        opacity: 0.14,
      })
    );
    ringInner.rotation.x = -Math.PI / 2;
    scene.add(ringInner);

    let disposed = false;
    const holder = new THREE.Group();
    scene.add(holder);

    loadGltfCached('/models/anatomy/anatomy-male.glb')
      .then((gltf) => {
        if (disposed) return;
        const clone = gltf.scene.clone(true);
        const box = new THREE.Box3().setFromObject(clone);
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);
        const scale = size.y > 0 ? 1.8 / size.y : 1;
        clone.scale.setScalar(scale);
        clone.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
        applySystemStyling(clone, activeSystemRef.current);
        holder.add(clone);
        activeRootRef.current = clone;
        setModelStatus('gltf');
      })
      .catch(() => {
        if (disposed) return;
        const fb = buildProceduralFallback();
        holder.add(fb);
        activeRootRef.current = fb;
        setModelStatus('fallback');
      });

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
      yawRef.current += (e.clientX - lastX) * 0.012;
      lastX = e.clientX;
    };
    const onUp = () => {
      dragging = false;
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      distRef.current = Math.max(0.9, Math.min(4.6, distRef.current + e.deltaY * 0.0025));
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
      const nh = Math.max(260, container.clientHeight);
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
    const renderLoop = (now: number) => {
      const dt = Math.min(0.05, (now - prev) / 1000);
      prev = now;
      if (!lifecycle.isPaused()) {
        if (!dragging && !reducedMotion) yawRef.current += dt * 0.14;
        const dist = distRef.current;
        const ty = targetYRef.current;
        camera.position.set(
          Math.sin(yawRef.current) * dist,
          ty + 0.12,
          Math.cos(yawRef.current) * dist
        );
        camera.lookAt(0, ty, 0);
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
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('wheel', onWheel);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      renderer.dispose();
    };
  }, []);

  const handleResetView = () => {
    yawRef.current = 0.18;
    distRef.current = activeDef.dist;
    targetYRef.current = activeDef.targetY;
  };

  const handleZoom = (delta: number) => {
    distRef.current = Math.max(0.9, Math.min(4.6, distRef.current + delta));
  };

  return (
    <section className={`${panelClassName} relative flex min-w-0 flex-col justify-between overflow-hidden p-4 xl:h-full`}>
      {/* Header */}
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="font-display text-xs font-bold text-[#eaf7fc]">
            Interactive 3D Anatomy
          </span>
          <span className="rounded-full border border-[#27e8f2]/35 bg-[#0d2b40] px-2 py-0.5 font-mono text-[9px] font-bold text-[#7ef2f7]">
            {modelStatus === 'gltf'
              ? '3D · GLB'
              : modelStatus === 'loading'
                ? 'Loading 3D…'
                : '3D Fallback'}
          </span>
        </div>
        <span className="rounded-full border border-[#ffb547]/45 bg-[#ffb547]/15 px-2.5 py-0.5 text-[10px] font-bold text-[#ffd38f]">
          Reference Only · Not Diagnostic
        </span>
      </div>

      {/* Main row: accessible system selector pills + interactive Three.js 3D canvas */}
      <div className="relative grid min-w-0 flex-1 items-stretch gap-3 sm:grid-cols-[126px_minmax(0,1fr)]">
        {/* System selector pills (keyboard & screen-reader accessible alternative) */}
        <div
          className="flex flex-wrap gap-1.5 sm:flex-col"
          role="tablist"
          aria-label="Anatomical system selector"
        >
          {BODY_SYSTEMS.map(({ id, label, icon: Icon, color }) => {
            const active = selected === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSelected(id)}
                className={`flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5 text-left text-[11px] font-semibold transition-all ${
                  active
                    ? 'border-[#27e8f2]/80 bg-[#0d354d] text-[#eaf7fc] shadow-[0_0_14px_rgba(39,232,242,0.18)]'
                    : 'border-[#17445b] bg-[#061c2c]/80 text-[#9cb8c9] hover:border-[#27e8f2]/40 hover:text-[#eaf7fc]'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" style={{ color }} aria-hidden="true" />
                <span className="truncate">{label}</span>
              </button>
            );
          })}
        </div>

        {/* Interactive 3D Viewport */}
        <div
          className={`relative flex ${viewportHeightClass} flex-1 items-center justify-center overflow-hidden rounded-xl border border-[#17445b]/80 bg-[radial-gradient(circle_at_50%_40%,#0e334a_0%,#061826_72%,#04111c_100%)]`}
        >
          {webglFailed ? (
            <div className="p-4 text-center text-xs text-[#96b3c4]">
              WebGL is unavailable in this browser. Use the system buttons to inspect clinical context.
            </div>
          ) : (
            <div
              ref={mountRef}
              className={`h-full ${viewportHeightClass} w-full`}
              role="img"
              aria-label={`Interactive 3D anatomical model highlighting ${activeDef.label}`}
            />
          )}

          {/* Non-overlapping bottom bar: attribution left + viewport controls right */}
          <div className="pointer-events-none absolute inset-x-2.5 bottom-2.5 flex items-end justify-between gap-2">
            <p className="rounded-md bg-[#051828]/70 px-2 py-0.5 font-mono text-[9.5px] text-[#9eb8c7] backdrop-blur-xs">
              BodyParts3D (CC BY 4.0) · Drag to rotate
            </p>
            <div className="pointer-events-auto flex shrink-0 items-center gap-1 rounded-lg border border-[#17445b] bg-[#051828]/90 p-1 backdrop-blur-xs">
              <button
                type="button"
                onClick={() => handleZoom(-0.35)}
                aria-label="Zoom in"
                className="flex h-6 w-6 cursor-pointer items-center justify-center rounded text-[#a9c2d0] hover:bg-white/10 hover:text-white"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => handleZoom(0.35)}
                aria-label="Zoom out"
                className="flex h-6 w-6 cursor-pointer items-center justify-center rounded text-[#a9c2d0] hover:bg-white/10 hover:text-white"
              >
                <Minus className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={handleResetView}
                aria-label="Reset 3D view"
                className="flex h-6 w-6 cursor-pointer items-center justify-center rounded text-[#a9c2d0] hover:bg-white/10 hover:text-white"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Selected System Description (no duplicate vitals) */}
      <div className="mt-3 rounded-xl border border-[#17445b]/80 bg-[#061c2c]/85 px-3 py-2.5">
        <div className="flex items-center gap-2">
          <span
            className="h-2.5 w-2.5 shrink-0 rounded-full"
            style={{ backgroundColor: activeDef.color }}
            aria-hidden="true"
          />
          <span className="font-display text-xs font-bold text-[#eaf7fc]">
            {activeDef.label}
          </span>
          <span className="text-[11px] font-semibold text-[#7ef2d4]">
            {activeDef.referenceTitle}
          </span>
        </div>
        <p className="mt-1 text-[11px] text-[#c6dce8]">{activeDef.referenceNote}</p>
      </div>
    </section>
  );
}
