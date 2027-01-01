import * as THREE from 'three';
import {
  buildAmbulanceByCategory,
  disposeVehicleGroup,
  resolveAmbulanceCategory,
} from './ambulanceArchitectures';

const THUMB_W = 520;
const THUMB_H = 340;

const thumbCache = new Map<string, string>();
let sharedRenderer: THREE.WebGLRenderer | null = null;
let unavailable = false;
let queueChain: Promise<void> = Promise.resolve();

function getRenderer(): THREE.WebGLRenderer | null {
  if (unavailable) return null;
  if (sharedRenderer) return sharedRenderer;
  try {
    const r = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
      powerPreference: 'default',
    });
    r.setPixelRatio(1);
    r.setSize(THUMB_W, THUMB_H, false);
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.16;
    r.outputColorSpace = THREE.SRGBColorSpace;
    sharedRenderer = r;
    return r;
  } catch {
    unavailable = true;
    return null;
  }
}

function renderOneCategory(category: string): string | null {
  const key = resolveAmbulanceCategory(category);
  const existing = thumbCache.get(key);
  if (existing) return existing;

  const renderer = getRenderer();
  if (!renderer) return null;

  const scene = new THREE.Scene();
  // Transparent background so the 3D ambulance floats directly on the pastel reference card!
  scene.background = null;

  const camera = new THREE.PerspectiveCamera(32, THUMB_W / THUMB_H, 0.2, 40);

  // Soft daylight studio 3-point lighting matching the floating pastel card aesthetic
  scene.add(new THREE.HemisphereLight(0xffffff, 0xcbd5e1, 1.35));
  const keyLight = new THREE.DirectionalLight(0xfffbeb, 1.85);
  keyLight.position.set(5, 7, 5);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(512, 512);
  scene.add(keyLight);
  const fillLight = new THREE.DirectionalLight(0xbfdbfe, 0.85);
  fillLight.position.set(-5, 3, 2);
  scene.add(fillLight);

  // Subtle translucent ground contact shadow disc
  const shadowDisc = new THREE.Mesh(
    new THREE.CircleGeometry(2.4, 32),
    new THREE.ShadowMaterial({ opacity: 0.16 })
  );
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.receiveShadow = true;
  scene.add(shadowDisc);

  const vehicle = buildAmbulanceByCategory(key);
  scene.add(vehicle);

  const isLong = key === 'ICU';
  camera.position.set(isLong ? 5.6 : 4.7, isLong ? 2.55 : 2.15, isLong ? 4.9 : 4.2);
  camera.lookAt(0, 0.95, 0);

  renderer.setClearColor(0x000000, 0);
  renderer.clear();
  renderer.render(scene, camera);
  const url = renderer.domElement.toDataURL('image/png');
  thumbCache.set(key, url);

  scene.remove(vehicle);
  disposeVehicleGroup(vehicle);
  shadowDisc.geometry.dispose();
  (shadowDisc.material as THREE.Material).dispose();
  return url;
}

/**
 * Generates transparent PNG snapshots directly from each real Three.js ambulance
 * category model using a SINGLE shared offscreen WebGL context, cached per category.
 */
export function requestAmbulance3DThumbnail(category: string | null | undefined): Promise<string | null> {
  const key = resolveAmbulanceCategory(category);
  const existing = thumbCache.get(key);
  if (existing) return Promise.resolve(existing);

  return new Promise((resolve) => {
    queueChain = queueChain.then(
      () =>
        new Promise<void>((done) => {
          const run = () => {
            try {
              resolve(renderOneCategory(key));
            } catch {
              resolve(null);
            } finally {
              done();
            }
          };
          if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
            window.requestAnimationFrame(run);
          } else {
            run();
          }
        })
    );
  });
}

export function getCachedAmbulance3DThumbnail(category: string | null | undefined): string | null {
  return thumbCache.get(resolveAmbulanceCategory(category)) ?? null;
}
