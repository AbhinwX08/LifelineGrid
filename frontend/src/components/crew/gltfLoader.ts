import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

const gltfCache = new Map<string, Promise<GLTF>>();

let sharedLoader: GLTFLoader | null = null;

function getLoader(): GLTFLoader {
  if (!sharedLoader) {
    sharedLoader = new GLTFLoader();
    if (MeshoptDecoder) {
      sharedLoader.setMeshoptDecoder(MeshoptDecoder);
    }
  }
  return sharedLoader;
}

/**
 * Cached GLB/GLTF loader supporting EXT_meshopt_compression.
 * Shares loaded GLTF scenes across mounts without re-fetching.
 */
export function loadGltfCached(url: string): Promise<GLTF> {
  const existing = gltfCache.get(url);
  if (existing) return existing;

  const loader = getLoader();
  const promise = new Promise<GLTF>((resolve, reject) => {
    loader.load(
      url,
      (gltf) => resolve(gltf),
      undefined,
      (err) => {
        gltfCache.delete(url);
        reject(err);
      }
    );
  });

  gltfCache.set(url, promise);
  return promise;
}
