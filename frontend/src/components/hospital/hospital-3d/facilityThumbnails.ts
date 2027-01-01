import * as THREE from 'three';
import { createHospitalMaterials } from './materials';
import {
  buildFacilityArchitecture,
  disposeLocalMaterials,
} from './facilityArchitectures';

const THUMB_W = 640;
const THUMB_H = 380;

const thumbnailCache = new Map<string, string>();
let sharedRenderer: THREE.WebGLRenderer | null = null;
let sharedUnavailable = false;
let queueChain: Promise<void> = Promise.resolve();

function getOffscreenRenderer(): THREE.WebGLRenderer | null {
  if (sharedUnavailable) return null;
  if (sharedRenderer) return sharedRenderer;
  try {
    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
      powerPreference: 'default',
    });
    renderer.setPixelRatio(1);
    renderer.setSize(THUMB_W, THUMB_H, false);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    sharedRenderer = renderer;
    return renderer;
  } catch {
    sharedUnavailable = true;
    return null;
  }
}

function renderOneThumbnail(facilityCode: string): string | null {
  const key = facilityCode.toUpperCase();
  const cached = thumbnailCache.get(key);
  if (cached) return cached;

  const renderer = getOffscreenRenderer();
  if (!renderer) return null;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x041522);
  scene.fog = new THREE.FogExp2(0x041522, 0.018);

  const camera = new THREE.PerspectiveCamera(34, THUMB_W / THUMB_H, 0.4, 90);

  const hemi = new THREE.HemisphereLight(0xe0f6ff, 0x102838, 1.25);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight(0xfff5e6, 1.9);
  keyLight.position.set(12, 18, 13);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(512, 512);
  keyLight.shadow.camera.near = 2;
  keyLight.shadow.camera.far = 48;
  keyLight.shadow.camera.left = -10;
  keyLight.shadow.camera.right = 10;
  keyLight.shadow.camera.top = 10;
  keyLight.shadow.camera.bottom = -10;
  scene.add(keyLight);

  const fillLight = new THREE.DirectionalLight(0x7fd8f0, 0.8);
  fillLight.position.set(-11, 8, -9);
  scene.add(fillLight);

  const mats = createHospitalMaterials();
  const built = buildFacilityArchitecture(key, mats);
  scene.add(built.group);

  camera.position.set(...built.thumbnailCameraPosition);
  camera.lookAt(...built.thumbnailCameraTarget);

  renderer.render(scene, camera);
  const dataUrl = renderer.domElement.toDataURL('image/png');
  thumbnailCache.set(key, dataUrl);

  scene.remove(built.group);
  built.disposeExtras();
  disposeLocalMaterials(built.group);
  mats.dispose();

  return dataUrl;
}

/**
 * Generates and caches a crisp 3D snapshot thumbnail derived directly from each hospital's
 * real Three.js architectural geometry using ONE shared offscreen WebGL context.
 * Keeps /hospital/directory fast and prevents browser WebGL context-limit crashes.
 */
export function requestFacility3DThumbnail(facilityCode: string): Promise<string | null> {
  const key = facilityCode.toUpperCase();
  const cached = thumbnailCache.get(key);
  if (cached) return Promise.resolve(cached);

  return new Promise((resolve) => {
    queueChain = queueChain.then(
      () =>
        new Promise<void>((done) => {
          // Yield to the main thread between renders so scrolling & clicks stay silky smooth
          const run = () => {
            try {
              resolve(renderOneThumbnail(key));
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

export function getCachedFacility3DThumbnail(facilityCode: string): string | null {
  return thumbnailCache.get(facilityCode.toUpperCase()) ?? null;
}
