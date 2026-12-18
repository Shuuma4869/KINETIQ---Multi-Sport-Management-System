import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const loader = typeof window !== 'undefined' ? new GLTFLoader() : null;
const templateCache = new Map<string, Promise<THREE.Group | null>>();

export function getGlbUrlForAssetId(assetId: string): string {
  return `/assets/spatial/glb/${assetId}.glb`;
}

/**
 * Loads and caches a Blender-exported .glb model once per session.
 * Gracefully returns null if offline, running in headless Vitest without HTTP server,
 * or if an asset fails validation — allowing ThreeFacilityScene to keep procedural geometry intact.
 */
export function loadFacilityGlbTemplate(url: string): Promise<THREE.Group | null> {
  if (!loader || typeof fetch === 'undefined') {
    return Promise.resolve(null);
  }
  const existing = templateCache.get(url);
  if (existing) return existing;

  const task = new Promise<THREE.Group | null>((resolve) => {
    try {
      loader.load(
        url,
        (gltf) => {
          const root = gltf.scene;
          root.traverse((obj) => {
            if ((obj as THREE.Mesh).isMesh) {
              const mesh = obj as THREE.Mesh;
              mesh.castShadow = true;
              mesh.receiveShadow = true;
              if (Array.isArray(mesh.material)) {
                mesh.material.forEach((m) => {
                  if (m instanceof THREE.MeshStandardMaterial) {
                    m.envMapIntensity = 0.85;
                  }
                });
              } else if (mesh.material instanceof THREE.MeshStandardMaterial) {
                mesh.material.envMapIntensity = 0.85;
              }
            }
          });
          resolve(root);
        },
        undefined,
        () => resolve(null),
      );
    } catch {
      resolve(null);
    }
  });

  templateCache.set(url, task);
  return task;
}

export function cloneGlbTemplate(template: THREE.Group, isSoftwareGl: boolean): THREE.Group {
  const clone = template.clone(true);
  clone.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      mesh.castShadow = !isSoftwareGl;
      mesh.receiveShadow = true;
    }
  });
  return clone;
}
