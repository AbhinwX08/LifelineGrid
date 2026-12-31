import { useEffect, useRef, useState } from 'react';
import { Bone, Brain, Heart, Minus, Plus, RotateCcw, User, Wind } from 'lucide-react';
import * as THREE from 'three';
import { loadGltfCached } from './gltfLoader';
import { attachWebglLifecycleGuards } from '../shared/webglLifecycle';

export type AnatomyLayer = 'external' | 'muscular' | 'skeletal' | 'organs';
export type BodyRegionKey =
  | 'full'
  | 'head'
  | 'chest'
  | 'abdomen'
  | 'left_arm'
  | 'right_arm'
  | 'left_leg'
  | 'right_leg';

const REGION_INFO: Record<
  BodyRegionKey,
  { label: string; note: string; targetY: number; dist: number }
> = {
  full: {
    label: 'Full Body Reference',
    note: 'BodyParts3D (CC BY 4.0) · Educational anatomy only.',
    targetY: 0.92,
    dist: 2.95,
  },
  head: {
    label: 'Head & Brain',
    note: 'Cranium, brain & cervical spine reference region.',
    targetY: 1.66,
    dist: 0.95,
  },
  chest: {
    label: 'Thorax / Chest',
    note: 'Rib cage, heart & bilateral lungs reference region.',
    targetY: 1.28,
    dist: 1.2,
  },
  abdomen: {
    label: 'Abdomen & Pelvis',
    note: 'Abdominal organs & pelvic cavity reference region.',
    targetY: 0.94,
    dist: 1.35,
  },
  left_arm: {
    label: 'Left Upper Limb',
    note: 'Shoulder, humerus, forearm & hand reference region.',
    targetY: 1.16,
    dist: 1.5,
  },
  right_arm: {
    label: 'Right Upper Limb',
    note: 'Shoulder, humerus, forearm & hand reference region.',
    targetY: 1.16,
    dist: 1.5,
  },
  left_leg: {
    label: 'Left Lower Limb',
    note: 'Hip, femur, tibia & foot reference region.',
    targetY: 0.45,
    dist: 1.65,
  },
  right_leg: {
    label: 'Right Lower Limb',
    note: 'Hip, femur, tibia & foot reference region.',
    targetY: 0.45,
    dist: 1.65,
  },
};

function applyAnatomyStyling(
  root: THREE.Object3D,
  layer: AnatomyLayer,
  region: BodyRegionKey
) {
  const isOrganHighlight = (name: string) => {
    const n = name.toLowerCase();
    if (region === 'head') return n.includes('brain') || n.includes('cerebell') || n.includes('cranial');
    if (region === 'chest') return n.includes('heart') || n.includes('lung') || n.includes('coronary') || n.includes('aorta') || n.includes('sternum');
    if (region === 'abdomen') return n.includes('liver') || n.includes('colon') || n.includes('gallbladder') || n.includes('appendix') || n.includes('abdomen');
    return false;
  };

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const name = obj.name.toLowerCase();
    const parentName = obj.parent?.name?.toLowerCase() ?? '';
    const full = `${parentName}/${name}`;

    const isSkin = full.includes('skin');
    const isBone = full.includes('skeleton') || full.includes('spine') || full.includes('sternum');
    const isMuscle = full.includes('muscle') || full.includes('deltoid') || full.includes('trapezius');
    const isVessel = full.includes('arter') || full.includes('vein') || full.includes('aorta') || full.includes('vessel');
    const isNerve = full.includes('nerve') || full.includes('spinal_cord');
    const isBrain = name.includes('brain') || name.includes('cerebell');
    const isHeart = name.includes('heart') || name.includes('coronary');
    const isLung = name.includes('lung');

    // Create clean holographic educational materials per mesh once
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
    const hl = isOrganHighlight(name);

    if (hl) {
      obj.visible = true;
      mat.color.setHex(isHeart ? 0xff4d6d : isBrain ? 0x7dd3fc : isLung ? 0x38e8ff : 0x2dd4bf);
      mat.emissive.setHex(isHeart ? 0xbe123c : isBrain ? 0x0284c7 : 0x0e7490);
      mat.emissiveIntensity = 0.72;
      mat.opacity = 0.96;
      mat.transparent = false;
      mat.depthWrite = true;
      return;
    }

    if (isSkin) {
      obj.visible = true;
      mat.color.setHex(0x38bdf8);
      mat.emissive.setHex(0x07364e);
      mat.emissiveIntensity = 0.25;
      mat.opacity = layer === 'external' ? 0.3 : 0.1;
      mat.transparent = true;
      mat.depthWrite = false;
      return;
    }

    if (isBone) {
      obj.visible = layer === 'skeletal' || layer === 'external' || layer === 'organs';
      mat.color.setHex(layer === 'skeletal' ? 0xe5f3fa : 0x93c5fd);
      mat.emissive.setHex(layer === 'skeletal' ? 0x38bdf8 : 0x0c4a6e);
      mat.emissiveIntensity = layer === 'skeletal' ? 0.38 : 0.18;
      mat.opacity = layer === 'skeletal' ? 0.96 : 0.32;
      mat.transparent = layer !== 'skeletal';
      mat.depthWrite = layer === 'skeletal';
      return;
    }

    if (isMuscle) {
      obj.visible = layer === 'muscular' || layer === 'external';
      mat.color.setHex(0x14b8a6);
      mat.emissive.setHex(0x0f766e);
      mat.emissiveIntensity = layer === 'muscular' ? 0.35 : 0.12;
      mat.opacity = layer === 'muscular' ? 0.85 : 0.16;
      mat.transparent = true;
      mat.depthWrite = layer === 'muscular';
      return;
    }

    if (isVessel || isNerve) {
      obj.visible = layer === 'organs';
      mat.color.setHex(isVessel ? 0xf43f5e : 0x67e8f9);
      mat.emissive.setHex(isVessel ? 0x881337 : 0x0891b2);
      mat.emissiveIntensity = 0.3;
      mat.opacity = 0.5;
      mat.transparent = true;
      mat.depthWrite = false;
      return;
    }

    // Internal organs
    obj.visible = layer === 'organs' || layer === 'external';
    mat.color.setHex(isHeart ? 0xf43f5e : isLung ? 0x38bdf8 : isBrain ? 0x7dd3fc : 0x2dd4bf);
    mat.emissive.setHex(isHeart ? 0x9f1239 : 0x0c4a6e);
    mat.emissiveIntensity = layer === 'organs' ? 0.45 : 0.18;
    mat.opacity = layer === 'organs' ? 0.88 : 0.28;
    mat.transparent = true;
    mat.depthWrite = layer === 'organs';
  });
}

function buildProceduralFallback(): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0c4a6e,
    emissiveIntensity: 0.3,
    transparent: true,
    opacity: 0.48,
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

export function PatientAnatomy3DViewer() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [layer, setLayer] = useState<AnatomyLayer>('organs');
  const [region, setRegion] = useState<BodyRegionKey>('full');
  const [modelStatus, setModelStatus] = useState<'loading' | 'gltf' | 'fallback'>('loading');
  const [webglFailed, setWebglFailed] = useState(false);

  const yawRef = useRef(0.18);
  const distRef = useRef(REGION_INFO.full.dist);
  const targetYRef = useRef(REGION_INFO.full.targetY);
  const activeRootRef = useRef<THREE.Object3D | null>(null);

  useEffect(() => {
    const info = REGION_INFO[region];
    distRef.current = info.dist;
    targetYRef.current = info.targetY;
    if (activeRootRef.current) {
      applyAnatomyStyling(activeRootRef.current, layer, region);
    }
  }, [layer, region]);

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

    const width = Math.max(170, container.clientWidth);
    const height = Math.max(250, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    container.replaceChildren(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, width / height, 0.05, 30);

    const hemi = new THREE.HemisphereLight(0xa5f3fc, 0x041421, 1.0);
    const key = new THREE.DirectionalLight(0xe0f2fe, 1.8);
    key.position.set(2.5, 4.0, 3.5);
    const rim = new THREE.DirectionalLight(0x27e8f2, 1.3);
    rim.position.set(-2.5, 2.0, -3.0);
    scene.add(hemi, key, rim);

    // Holographic base rings
    const ringOuter = new THREE.Mesh(
      new THREE.RingGeometry(0.42, 0.46, 56),
      new THREE.MeshBasicMaterial({
        color: 0x27e8f2,
        transparent: true,
        opacity: 0.6,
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
        opacity: 0.16,
      })
    );
    ringInner.rotation.x = -Math.PI / 2;
    scene.add(ringInner);

    let disposed = false;
    const holder = new THREE.Group();
    scene.add(holder);

    // Load real external BodyParts3D GLB (CC BY 4.0)
    loadGltfCached('/models/anatomy/anatomy-male.glb')
      .then((gltf) => {
        if (disposed) return;
        const clone = gltf.scene.clone(true);
        // Normalize height to 1.80m centered on X/Z, feet at Y=0
        const box = new THREE.Box3().setFromObject(clone);
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);
        const scale = size.y > 0 ? 1.8 / size.y : 1;
        clone.scale.setScalar(scale);
        clone.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
        applyAnatomyStyling(clone, layer, region);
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
    const onUp = () => { dragging = false; };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      distRef.current = Math.max(0.85, Math.min(4.8, distRef.current + e.deltaY * 0.0025));
    };

    const canvas = renderer.domElement;
    canvas.style.cursor = 'grab';
    canvas.style.touchAction = 'none';
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);

    const ro = new ResizeObserver(() => {
      const nw = Math.max(170, container.clientWidth);
      const nh = Math.max(250, container.clientHeight);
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
        if (!dragging && !reducedMotion) yawRef.current += dt * 0.16;
        const dist = distRef.current;
        const ty = targetYRef.current;
        camera.position.set(
          Math.sin(yawRef.current) * dist,
          ty + 0.14,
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const info = REGION_INFO[region];

  return (
    <div className="flex h-full min-w-0 flex-col justify-between">
      <div className="flex items-center justify-between gap-2">
        <span className="rounded-full border border-[#38bfc4]/40 bg-[#0d2b40] px-2 py-0.5 font-mono text-[9px] font-bold text-[#7ef2f7]">
          {modelStatus === 'gltf'
            ? '3D ANATOMY · GLB'
            : modelStatus === 'loading'
              ? 'LOADING 3D…'
              : '3D ANATOMY · FALLBACK'}
        </span>
        {region !== 'full' ? (
          <button
            type="button"
            onClick={() => setRegion('full')}
            className="cursor-pointer font-mono text-[9.5px] font-semibold text-[#38bfc4] hover:text-white"
          >
            Full Body
          </button>
        ) : null}
      </div>

      <div className="relative mt-2 flex min-h-[300px] flex-1 items-center gap-2 rounded-xl border border-[#17445b]/80 bg-[radial-gradient(circle_at_55%_42%,#0e334a_0%,#061826_72%,#04111c_100%)] p-2">
        <div className="z-10 flex shrink-0 flex-col gap-1.5" role="group" aria-label="Anatomical layers and focus regions">
          {[
            { id: 'head', icon: Brain, label: 'Head & Brain', nextLayer: 'organs' as AnatomyLayer, regionKey: 'head' as BodyRegionKey },
            { id: 'chest', icon: Wind, label: 'Lungs / Thorax', nextLayer: 'organs' as AnatomyLayer, regionKey: 'chest' as BodyRegionKey },
            { id: 'chest-heart', icon: Heart, label: 'Heart Region', nextLayer: 'organs' as AnatomyLayer, regionKey: 'chest' as BodyRegionKey },
            { id: 'abdomen', icon: User, label: 'Abdomen / External', nextLayer: 'external' as AnatomyLayer, regionKey: 'abdomen' as BodyRegionKey },
            { id: 'skeletal', icon: Bone, label: 'Skeletal Layer', nextLayer: 'skeletal' as AnatomyLayer, regionKey: 'full' as BodyRegionKey },
          ].map((btn) => {
            const Icon = btn.icon;
            const active =
              btn.id === 'skeletal'
                ? layer === 'skeletal'
                : btn.id === 'head'
                  ? region === 'head'
                  : btn.id === 'chest-heart'
                    ? region === 'chest' && layer === 'organs'
                    : btn.id === 'chest'
                      ? region === 'chest'
                      : region === 'abdomen';
            return (
              <button
                key={btn.id}
                type="button"
                title={btn.label}
                aria-label={btn.label}
                aria-pressed={active}
                onClick={() => {
                  setLayer(btn.nextLayer);
                  setRegion(btn.regionKey);
                }}
                className={`flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border transition-colors ${
                  active
                    ? 'border-[#38bfc4] bg-[#0e4255] text-[#eaf7fc]'
                    : 'border-[#17445b] bg-[#051a2a]/90 text-[#89a8ba] hover:border-[#38bfc4]/60 hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            );
          })}
        </div>

        <div className="relative h-[296px] min-w-0 flex-1">
          {webglFailed ? (
            <div className="flex h-full items-center justify-center text-center text-[11px] text-[#91a7b6]">
              WebGL unavailable — 3D anatomy preview cannot render on this device.
            </div>
          ) : (
            <div
              ref={mountRef}
              role="img"
              aria-label={`Interactive 3D anatomical reference model (${info.label}, ${layer} layer). Educational only.`}
              className="h-full w-full"
            />
          )}

          {!webglFailed ? (
            <div className="absolute right-1 bottom-1 z-10 flex items-center gap-1">
              <button
                type="button"
                aria-label="Zoom in anatomy"
                onClick={() => { distRef.current = Math.max(0.85, distRef.current - 0.4); }}
                className="flex h-6 w-6 cursor-pointer items-center justify-center rounded border border-[#17445b] bg-[#041421]/85 text-[#9ec0d2] hover:border-[#38bfc4] hover:text-white"
              >
                <Plus className="h-3 w-3" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Zoom out anatomy"
                onClick={() => { distRef.current = Math.min(4.8, distRef.current + 0.4); }}
                className="flex h-6 w-6 cursor-pointer items-center justify-center rounded border border-[#17445b] bg-[#041421]/85 text-[#9ec0d2] hover:border-[#38bfc4] hover:text-white"
              >
                <Minus className="h-3 w-3" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Reset anatomy view"
                onClick={() => {
                  yawRef.current = 0.18;
                  setLayer('organs');
                  setRegion('full');
                }}
                className="flex h-6 w-6 cursor-pointer items-center justify-center rounded border border-[#17445b] bg-[#041421]/85 text-[#9ec0d2] hover:border-[#38bfc4] hover:text-white"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
              </button>
            </div>
          ) : null}
        </div>
      </div>

      <div className="mt-2 rounded-lg border border-[#17445b]/70 bg-[#061826] px-2.5 py-1.5">
        <p className="font-mono text-[10px] font-bold text-[#7ef2f7]">{info.label}</p>
        <p className="text-[9.5px] text-[#91a7b6]">{info.note}</p>
      </div>
    </div>
  );
}
