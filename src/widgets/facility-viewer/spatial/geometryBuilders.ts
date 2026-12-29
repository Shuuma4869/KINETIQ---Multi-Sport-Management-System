import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { EquipmentItem, TrainingArea } from '../../../domains/shared/types';
import { createSpatialPbrMaterialBank, SpatialPbrMaterialBank } from './materials/pbrMaterials';
import {
  CanonicalSpatialFacility,
  SpatialEquipmentNode,
  SpatialFixtureNode,
  SpatialWallSegment,
} from './model/canonicalFacility';
import {
  createMaintenanceStripeMaterial,
  createSelectionRimShaderMaterial,
  createZoneOverlayShaderMaterial,
} from './shaders';

export interface BuiltFacilityResources {
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
  textures: THREE.Texture[];
  materialBank: SpatialPbrMaterialBank;
  fallbackStaticGroup: THREE.Group;
  interactiveMeshes: THREE.Object3D[];
  areaSurfaceMats: Map<string, THREE.ShaderMaterial>;
  areaRimMats: Map<string, THREE.ShaderMaterial>;
  eqMeshes: Map<string, THREE.Object3D>;
  eqStripMats: Map<string, THREE.MeshStandardMaterial>;
  eqHazardPlanes: Map<string, THREE.Mesh>;
  stripeMats: THREE.ShaderMaterial[];
  canonical: CanonicalSpatialFacility;
  dispose: () => void;
}

function createBrandPlaqueTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#14161B';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = '#FFD43B';
  ctx.fillRect(28, 30, 10, 68);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 50px Inter, Segoe UI, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText('KINETIQ', 54, 54);

  ctx.fillStyle = '#C6A15B';
  ctx.font = '700 17px Inter, Segoe UI, sans-serif';
  ctx.fillText('ARCHITECTURAL ATHLETIC CLUB · FLAGSHIP', 56, 94);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Normalizes a BufferGeometry to non-indexed { position, normal, uv } in world coordinates
 * so heterogeneous primitives (Box, Cylinder, Tube, Torus, Plane, Icosahedron) merge cleanly
 * into 1 draw call per PBR material via mergeGeometries().
 */
class StaticMaterialBatcher {
  private buckets = new Map<THREE.Material, { geos: THREE.BufferGeometry[]; castShadow: boolean; receiveShadow: boolean }>();

  public add(
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    worldMatrix: THREE.Matrix4,
    castShadow = false,
    receiveShadow = true,
  ) {
    const nonIdx = geo.index ? geo.toNonIndexed() : geo.clone();
    nonIdx.applyMatrix4(worldMatrix);

    // Strip any extra attributes beyond position, normal, uv for strict mergeGeometries parity
    for (const attrName of Object.keys(nonIdx.attributes)) {
      if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'uv') {
        nonIdx.deleteAttribute(attrName);
      }
    }
    if (!nonIdx.attributes.normal) {
      nonIdx.computeVertexNormals();
    }
    if (!nonIdx.attributes.uv) {
      const count = nonIdx.attributes.position.count;
      nonIdx.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }

    let bucket = this.buckets.get(mat);
    if (!bucket) {
      bucket = { geos: [], castShadow, receiveShadow };
      this.buckets.set(mat, bucket);
    }
    if (castShadow) bucket.castShadow = true;
    if (receiveShadow) bucket.receiveShadow = true;
    bucket.geos.push(nonIdx);
  }

  public flushToScene(target: THREE.Object3D, trackedGeos: THREE.BufferGeometry[]) {
    this.buckets.forEach(({ geos, castShadow, receiveShadow }, mat) => {
      if (geos.length === 0) return;
      const merged = geos.length === 1 ? geos[0] : mergeGeometries(geos, false);
      if (geos.length > 1) {
        geos.forEach((g) => g.dispose());
      }
      if (!merged) return;
      trackedGeos.push(merged);
      const mesh = new THREE.Mesh(merged, mat);
      mesh.castShadow = castShadow;
      mesh.receiveShadow = receiveShadow;
      target.add(mesh);
    });
    this.buckets.clear();
  }
}

export function buildArchitecturalFacility(
  scene: THREE.Scene,
  canonical: CanonicalSpatialFacility,
  areas: TrainingArea[],
  equipment: EquipmentItem[],
  isSoftwareGl: boolean,
): BuiltFacilityResources {
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];
  const interactiveMeshes: THREE.Object3D[] = [];
  const areaSurfaceMats = new Map<string, THREE.ShaderMaterial>();
  const areaRimMats = new Map<string, THREE.ShaderMaterial>();
  const eqMeshes = new Map<string, THREE.Object3D>();
  const eqStripMats = new Map<string, THREE.MeshStandardMaterial>();
  const eqHazardPlanes = new Map<string, THREE.Mesh>();
  const stripeMats: THREE.ShaderMaterial[] = [];

  const mb = createSpatialPbrMaterialBank();
  const batcher = new StaticMaterialBatcher();
  const shadowBatcher = new StaticMaterialBatcher();
  const tmpGeosToDispose: THREE.BufferGeometry[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const tempGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    tmpGeosToDispose.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const composeM4 = (
    px: number,
    py: number,
    pz: number,
    rx = 0,
    ry = 0,
    rz = 0,
    sx = 1,
    sy = 1,
    sz = 1,
  ) => {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz));
    m.compose(new THREE.Vector3(px, py, pz), q, new THREE.Vector3(sx, sy, sz));
    return m;
  };

  const addLocalPart = (
    parentMatrix: THREE.Matrix4,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    px: number,
    py: number,
    pz: number,
    rx = 0,
    ry = 0,
    rz = 0,
    castShadow = !isSoftwareGl,
  ) => {
    const localM = composeM4(px, py, pz, rx, ry, rz);
    const worldM = new THREE.Matrix4().multiplyMatrices(parentMatrix, localM);
    batcher.add(geo, mat, worldM, castShadow, true);
  };

  const shadowQuadGeo = tempGeo(new THREE.PlaneGeometry(1, 1));
  shadowQuadGeo.rotateX(-Math.PI / 2);
  const addContactShadow = (x: number, y: number, z: number, w: number, d: number, rotY = 0) => {
    shadowBatcher.add(shadowQuadGeo, mb.contactShadow, composeM4(x, y, z, 0, rotY, 0, w, 1, d), false, false);
  };

  // 1. Canonical Architectural Dollhouse Slab, Stepped Plinth & Entrance Steps
  const { bounds } = canonical;
  batcher.add(
    tempGeo(new THREE.BoxGeometry(bounds.width, 0.36, bounds.depth)),
    mb.plinthConcrete,
    composeM4(bounds.centerX, -0.18, bounds.centerZ),
    false,
    true,
  );
  batcher.add(
    tempGeo(new THREE.BoxGeometry(bounds.width + 0.56, 0.14, bounds.depth + 0.56)),
    mb.architectureWall,
    composeM4(bounds.centerX, -0.35, bounds.centerZ),
    false,
    false,
  );
  // North entrance architectural welcome step & brass trim
  batcher.add(
    tempGeo(new THREE.BoxGeometry(4.2, 0.12, 1.1)),
    mb.stoneReception,
    composeM4(-0.6, -0.06, -11.95),
    false,
    true,
  );
  batcher.add(
    tempGeo(new THREE.BoxGeometry(4.24, 0.03, 0.08)),
    mb.solarBrass,
    composeM4(-0.6, 0.005, -12.48),
    false,
    false,
  );

  // 2. Canonical Architectural Walls (Gallery Interior Cladding + Baseboards + Coping + Mullions + Mirrors)
  const buildWallSegment = (wall: SpatialWallSegment) => {
    const dx = wall.x2 - wall.x1;
    const dz = wall.z2 - wall.z1;
    const len = Math.hypot(dx, dz);
    if (len < 0.05) return;
    const midX = (wall.x1 + wall.x2) / 2;
    const midZ = (wall.z1 + wall.z2) / 2;
    const angle = Math.atan2(dz, dx);
    const parentM = composeM4(midX, 0, midZ, 0, -angle, 0);

    // Soft architectural floor contact shadow along wall base
    addContactShadow(midX, 0.008, midZ, len + 0.35, wall.thickness + 0.52, -angle);

    if (wall.kind === 'GLAZED_PARTITION') {
      addLocalPart(parentM, tempGeo(new THREE.BoxGeometry(len, 0.14, wall.thickness + 0.04)), mb.graphiteSteel, 0, 0.07, 0, 0, 0, 0, false);
      addLocalPart(
        parentM,
        tempGeo(new THREE.BoxGeometry(len, wall.height - 0.2, 0.028)),
        mb.glazedGlass,
        0,
        0.14 + (wall.height - 0.2) / 2,
        0,
        0,
        0,
        0,
        false,
      );
      // Frosted acoustic privacy band across mid-glass
      if (wall.height > 1.8) {
        addLocalPart(
          parentM,
          tempGeo(new THREE.BoxGeometry(len - 0.06, 0.42, 0.034)),
          mb.frostedGlass,
          0,
          1.12,
          0,
          0,
          0,
          0,
          false,
        );
      }
      addLocalPart(parentM, tempGeo(new THREE.BoxGeometry(len, 0.08, wall.thickness + 0.05)), mb.graphiteSteel, 0, wall.height, 0, 0, 0, 0, false);

      const postCount = Math.max(2, Math.round(len / 1.9) + 1);
      const mullionGeo = tempGeo(new THREE.BoxGeometry(0.055, wall.height + 0.02, 0.075));
      for (let i = 0; i < postCount; i += 1) {
        const px = -len / 2 + (len * i) / (postCount - 1);
        addLocalPart(parentM, mullionGeo, mb.graphiteSteel, px, wall.height / 2, 0, 0, 0, 0, false);
      }
    } else if (wall.kind === 'MIRROR_WALL') {
      addLocalPart(parentM, tempGeo(new THREE.BoxGeometry(len, wall.height, wall.thickness)), mb.architectureWall, 0, wall.height / 2, 0);
      addLocalPart(
        parentM,
        tempGeo(new THREE.BoxGeometry(len - 0.26, wall.height - 0.36, 0.03)),
        mb.studioMirror,
        0,
        wall.height / 2 + 0.05,
        -wall.thickness / 2 - 0.016,
        0,
        0,
        0,
        false,
      );
      // Warm LED halo strip above Dance Mirror + Brushed Brass Warmup Barre
      addLocalPart(
        parentM,
        tempGeo(new THREE.BoxGeometry(len - 0.32, 0.045, 0.04)),
        mb.warmLightEmissive,
        0,
        wall.height - 0.14,
        -wall.thickness / 2 - 0.025,
        0,
        0,
        0,
        false,
      );
      const barreGeo = tempGeo(new THREE.CylinderGeometry(0.024, 0.024, len - 0.6, 10));
      barreGeo.rotateZ(Math.PI / 2);
      addLocalPart(parentM, barreGeo, mb.solarBrass, 0, 0.98, -wall.thickness / 2 - 0.14, 0, 0, 0, false);
    } else {
      // Structural wall core + warm gallery interior plaster face + oak skirting + graphite top coping
      addLocalPart(parentM, tempGeo(new THREE.BoxGeometry(len, wall.height, wall.thickness)), mb.architectureWall, 0, wall.height / 2, 0);
      if (wall.height >= 1.2) {
        addLocalPart(
          parentM,
          tempGeo(new THREE.BoxGeometry(len - 0.06, wall.height - 0.14, wall.thickness + 0.016)),
          mb.galleryPlaster,
          0,
          wall.height / 2 + 0.02,
          0,
          0,
          0,
          0,
          false,
        );
        // Oak timber baseboard skirting
        addLocalPart(
          parentM,
          tempGeo(new THREE.BoxGeometry(len - 0.04, 0.11, wall.thickness + 0.032)),
          mb.europeanOak,
          0,
          0.055,
          0,
          0,
          0,
          0,
          false,
        );
      }
      addLocalPart(
        parentM,
        tempGeo(new THREE.BoxGeometry(len + 0.05, 0.075, wall.thickness + 0.065)),
        mb.graphiteSteel,
        0,
        wall.height + 0.036,
        0,
        0,
        0,
        0,
        false,
      );
    }
  };

  canonical.walls.forEach(buildWallSegment);

  // Architectural Doorway Portals (Steel jambs + Brass threshold plates)
  canonical.openings.forEach((op) => {
    const dx = op.x2 - op.x1;
    const dz = op.z2 - op.z1;
    const len = Math.hypot(dx, dz);
    const angle = Math.atan2(dz, dx);
    const m = composeM4((op.x1 + op.x2) / 2, 0, (op.z1 + op.z2) / 2, 0, -angle, 0);

    addLocalPart(m, tempGeo(new THREE.BoxGeometry(len, 0.018, 0.28)), mb.solarBrass, 0, 0.01, 0, 0, 0, 0, false);
    // Portal side jambs
    [-len / 2, len / 2].forEach((jx) => {
      addLocalPart(m, tempGeo(new THREE.BoxGeometry(0.08, 2.22, 0.18)), mb.graphiteSteel, jx, 1.11, 0, 0, 0, 0, false);
    });
    addLocalPart(m, tempGeo(new THREE.BoxGeometry(len + 0.16, 0.08, 0.2)), mb.graphiteSteel, 0, 2.24, 0, 0, 0, 0, false);
  });

  // 3. Training Zones (Textured PBR Pad + GLSL Operational Layer + Selection Rim Layer)
  const areaById = new Map(areas.map((a) => [a.id, a]));
  const fallbackStaticGroup = new THREE.Group();
  fallbackStaticGroup.name = 'ProceduralFallbackBatch';

  // Persistent GLSL overlay & selection-rim group (NEVER hidden when Blender GLB shell hydrates!)
  const overlayLayerGroup = new THREE.Group();
  overlayLayerGroup.name = 'SpatialDataOverlayLayer';

  const zoneColliderMat = trackMat(
    new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
    }),
  );

  canonical.architecturalRooms.forEach((rm) => {
    const rmat =
      rm.floorMaterial === 'CEDAR_SAUNA'
        ? mb.darkWalnut
        : rm.floorMaterial === 'LOUNGE_OAK'
          ? mb.europeanOak
          : mb.stoneReception;
    const roomPad = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(rm.width, 0.08, rm.depth)),
      rmat,
    );
    roomPad.position.set(rm.centerX, 0.04, rm.centerZ);
    roomPad.receiveShadow = true;
    fallbackStaticGroup.add(roomPad);
  });

  canonical.zones.forEach((zone) => {
    const domainArea = areaById.get(zone.areaId);
    if (!domainArea) return;

    const padMat =
      zone.floorMaterial === 'OAK_WARM' || zone.floorMaterial === 'SPRUNG_OAK'
        ? mb.europeanOak
        : zone.floorMaterial === 'RUBBER_SPECKLED'
          ? mb.speckledRubber
          : mb.plinthConcrete;

    // Procedural visual floor pad belongs to fallbackStaticGroup (avoids z-fighting GLB floors once hydrated)
    const padGeo = trackGeo(new THREE.BoxGeometry(zone.width, 0.08, zone.depth));
    const pad = new THREE.Mesh(padGeo, padMat);
    pad.position.set(zone.centerX, 0.04, zone.centerZ);
    pad.receiveShadow = true;
    fallbackStaticGroup.add(pad);

    // Persistent invisible raycast collider stays active regardless of GLB hydration
    const colliderGeo = trackGeo(new THREE.PlaneGeometry(zone.width, zone.depth));
    colliderGeo.rotateX(-Math.PI / 2);
    const zoneCollider = new THREE.Mesh(colliderGeo, zoneColliderMat);
    zoneCollider.position.set(zone.centerX, 0.084, zone.centerZ);
    zoneCollider.userData = { kind: 'AREA', area: domainArea };
    scene.add(zoneCollider);
    interactiveMeshes.push(zoneCollider);

    // Persistent GLSL floor data overlay (above GLB floor y=0.081, depth-tested against 3D equipment/walls)
    const overlayGeo = trackGeo(new THREE.PlaneGeometry(zone.width - 0.14, zone.depth - 0.14));
    overlayGeo.rotateX(-Math.PI / 2);
    const surfaceShader = createZoneOverlayShaderMaterial(zone.baseColorHex);
    trackMat(surfaceShader);
    areaSurfaceMats.set(zone.areaId, surfaceShader);

    const overlayMesh = new THREE.Mesh(overlayGeo, surfaceShader);
    overlayMesh.position.set(zone.centerX, 0.091, zone.centerZ);
    overlayMesh.renderOrder = 10;
    overlayMesh.userData = { isSpatialOverlay: true, areaId: zone.areaId };
    overlayLayerGroup.add(overlayMesh);

    const rimGeo = trackGeo(new THREE.PlaneGeometry(zone.width + 0.08, zone.depth + 0.08));
    rimGeo.rotateX(-Math.PI / 2);
    const rimShader = createSelectionRimShaderMaterial();
    trackMat(rimShader);
    areaRimMats.set(zone.areaId, rimShader);

    const rimMesh = new THREE.Mesh(rimGeo, rimShader);
    rimMesh.position.set(zone.centerX, 0.102, zone.centerZ);
    rimMesh.renderOrder = 11;
    rimMesh.userData = { isSpatialRim: true, areaId: zone.areaId };
    overlayLayerGroup.add(rimMesh);
  });
  scene.add(overlayLayerGroup);

  // 4. Non-Bookable Architectural Fixtures & Studio Interiors
  const plaqueTex = createBrandPlaqueTexture();
  if (plaqueTex) textures.push(plaqueTex);
  const plaqueMat = plaqueTex
    ? trackMat(new THREE.MeshBasicMaterial({ map: plaqueTex }))
    : mb.architectureWall;

  const buildFixture = (fx: SpatialFixtureNode) => {
    const fm = composeM4(fx.x, 0, fx.z, 0, fx.rotY, 0);
    addContactShadow(fx.x, 0.088, fx.z, fx.width + 0.45, fx.depth + 0.45, fx.rotY);

    if (fx.kind === 'RECEPTION_DESK') {
      addLocalPart(fm, tempGeo(new THREE.BoxGeometry(fx.width, 0.94, fx.depth - 0.12)), mb.stoneReception, 0, 0.49, 0);
      // Fluted oak front slats across counter facade
      for (let sx = -fx.width / 2 + 0.22; sx <= fx.width / 2 - 0.22; sx += 0.22) {
        addLocalPart(fm, tempGeo(new THREE.BoxGeometry(0.06, 0.82, 0.04)), mb.europeanOak, sx, 0.48, -fx.depth / 2 + 0.04, 0, 0, 0, false);
      }
      addLocalPart(fm, tempGeo(new THREE.BoxGeometry(fx.width + 0.18, 0.09, fx.depth + 0.08)), mb.europeanOak, 0, 1.01, 0);
      addLocalPart(fm, tempGeo(new THREE.BoxGeometry(fx.width - 0.24, 0.045, 0.06)), mb.warmLightEmissive, 0, 0.1, -fx.depth / 2 + 0.03, 0, 0, 0, false);

      // Dual ultra-slim POS / check-in terminals on desk
      [-1.4, 1.4].forEach((mx) => {
        addLocalPart(fm, tempGeo(new THREE.BoxGeometry(0.12, 0.18, 0.08)), mb.brushedChrome, mx, 1.13, -0.05, 0, 0, 0, false);
        addLocalPart(fm, tempGeo(new THREE.BoxGeometry(0.54, 0.34, 0.03)), mb.graphiteSteel, mx, 1.28, -0.08, 0.18, 0, 0, false);
      });
    } else if (fx.kind === 'BRAND_WALL') {
      addLocalPart(fm, tempGeo(new THREE.BoxGeometry(fx.width, fx.height, fx.depth)), mb.architectureWall, 0, fx.height / 2, 0);
      for (let sx = -fx.width / 2 + 0.18; sx <= fx.width / 2 - 0.18; sx += 0.24) {
        if (Math.abs(sx) < 1.38) continue;
        addLocalPart(fm, tempGeo(new THREE.BoxGeometry(0.075, fx.height - 0.2, 0.06)), mb.europeanOak, sx, fx.height / 2, -fx.depth / 2 - 0.03, 0, 0, 0, false);
      }
      // Illuminated brand plaque belongs to procedural fallback group
      const plaque = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(2.55, 0.66)), plaqueMat);
      plaque.position.set(fx.x, 1.48, fx.z - fx.depth / 2 - 0.025);
      plaque.rotation.y = Math.PI;
      fallbackStaticGroup.add(plaque);
    } else if (fx.kind === 'QR_TURNSTILE') {
      addLocalPart(fm, tempGeo(new THREE.BoxGeometry(0.18, 0.94, 1.12)), mb.brushedChrome, 0, 0.47, 0);
      addLocalPart(fm, tempGeo(new THREE.BoxGeometry(0.2, 0.05, 1.14)), mb.graphiteSteel, 0, 0.96, 0, 0, 0, 0, false);
      addLocalPart(fm, tempGeo(new THREE.BoxGeometry(0.12, 0.04, 0.28)), mb.solarBrass, 0, 0.99, -0.36, 0, 0, 0, false);
      addLocalPart(fm, tempGeo(new THREE.BoxGeometry(0.46, 0.68, 0.026)), mb.glazedGlass, 0.31, 0.53, 0, 0, 0, 0, false);
    } else if (fx.kind === 'LOUNGE_BENCH') {
      // Upholstered gallery lounge sofa + oak plinth + round coffee table
      addLocalPart(fm, tempGeo(new THREE.BoxGeometry(fx.width, 0.1, fx.depth)), mb.europeanOak, 0, 0.16, 0);
      addLocalPart(fm, tempGeo(new THREE.BoxGeometry(fx.width - 0.08, 0.22, fx.depth - 0.08)), mb.upholsteryWarmSand, 0, 0.32, 0);
      addLocalPart(fm, tempGeo(new THREE.BoxGeometry(fx.width - 0.08, 0.38, 0.18)), mb.upholsteryWarmSand, 0, 0.56, fx.depth / 2 - 0.11);
      [-fx.width / 2 + 0.25, fx.width / 2 - 0.25].forEach((lx) => {
        addLocalPart(fm, tempGeo(new THREE.BoxGeometry(0.08, 0.14, fx.depth - 0.14)), mb.graphiteSteel, lx, 0.07, 0, 0, 0, 0, false);
      });
      // Companion round oak coffee table
      addLocalPart(fm, tempGeo(new THREE.CylinderGeometry(0.44, 0.44, 0.05, 16)), mb.europeanOak, 0, 0.38, -0.88, 0, 0, 0, false);
      addLocalPart(fm, tempGeo(new THREE.CylinderGeometry(0.08, 0.16, 0.36, 12)), mb.graphiteSteel, 0, 0.18, -0.88, 0, 0, 0, false);
    } else if (fx.kind === 'PLANT_PLANTER') {
      addLocalPart(fm, tempGeo(new THREE.CylinderGeometry(0.38, 0.28, 0.5, 14)), mb.terracottaPlanter, 0, 0.25, 0);
      addLocalPart(fm, tempGeo(new THREE.CylinderGeometry(0.04, 0.05, 0.56, 8)), mb.darkWalnut, 0, 0.62, 0, 0, 0, 0, false);
      [
        [0, 0.96, 0, 0.36],
        [-0.18, 0.8, 0.14, 0.26],
        [0.2, 0.82, -0.12, 0.27],
        [0.05, 1.14, 0.08, 0.22],
      ].forEach(([cx, cy, cz, cr]) => {
        addLocalPart(fm, tempGeo(new THREE.IcosahedronGeometry(cr, 1)), mb.foliageGreen, cx, cy, cz, 0, 0, 0, false);
      });
    } else if (fx.kind === 'DUMBBELL_RACK') {
      addLocalPart(fm, tempGeo(new THREE.BoxGeometry(fx.width, 0.08, 0.12)), mb.graphiteSteel, 0, 0.42, 0, 0.15, 0, 0, false);
      addLocalPart(fm, tempGeo(new THREE.BoxGeometry(fx.width, 0.08, 0.12)), mb.graphiteSteel, 0, 0.76, -0.08, 0.15, 0, 0, false);
      [-fx.width / 2 + 0.12, 0, fx.width / 2 - 0.12].forEach((px) => {
        addLocalPart(fm, tempGeo(new THREE.BoxGeometry(0.08, fx.height, fx.depth)), mb.graphiteSteel, px, fx.height / 2, 0);
      });
      const dbGeo = tempGeo(new THREE.CylinderGeometry(0.085, 0.085, 0.28, 10));
      dbGeo.rotateX(Math.PI / 2);
      for (let i = -3; i <= 3; i += 1) {
        addLocalPart(fm, dbGeo, mb.upholsteryCarbon, i * 0.32, 0.84, -0.08, 0, 0, 0, false);
        addLocalPart(fm, dbGeo, mb.brushedChrome, i * 0.32, 0.5, 0, 0, 0, 0, false);
      }
    } else if (fx.kind === 'PROP_SHELF') {
      // Oak Yoga cubby credenza with warm towels & cork blocks
      addLocalPart(fm, tempGeo(new THREE.BoxGeometry(fx.width, fx.height, fx.depth)), mb.europeanOak, 0, fx.height / 2, 0);
      [0.45, 0.95, 1.35].forEach((sy) => {
        addLocalPart(fm, tempGeo(new THREE.BoxGeometry(fx.width - 0.12, 0.04, fx.depth + 0.02)), mb.darkWalnut, 0, sy, 0, 0, 0, 0, false);
      });
      for (let bx = -0.9; bx <= 0.9; bx += 0.45) {
        addLocalPart(fm, tempGeo(new THREE.CylinderGeometry(0.07, 0.07, 0.34, 10)), mb.upholsteryWarmSand, bx, 1.06, 0, Math.PI / 2, 0, 0, false);
      }
    } else if (fx.kind === 'LIGHT_COVE') {
      [-1.4, 0, 1.4].forEach((lz) => {
        addLocalPart(fm, tempGeo(new THREE.BoxGeometry(fx.width, 0.05, 0.12)), mb.warmLightEmissive, 0, 2.26, lz, 0, 0, 0, false);
      });
    } else if (fx.kind === 'BENCH_PRESS') {
      addLocalPart(fm, tempGeo(new THREE.BoxGeometry(fx.width, 0.09, 0.36)), mb.upholsteryCarbon, 0, 0.44, 0);
      addLocalPart(fm, tempGeo(new THREE.BoxGeometry(fx.width - 0.24, 0.34, 0.12)), mb.graphiteSteel, 0, 0.19, 0);
    }
  };

  canonical.fixtures.forEach(buildFixture);

  // 5. High-Fidelity Multi-Part Operational Equipment (Merged Static PBR + Dedicated Layer-1 Raycast Colliders)
  const domainEqById = new Map(equipment.map((e) => [e.id, e]));
  const colliderMat = trackMat(new THREE.MeshBasicMaterial({ visible: true }));
  const maintStripeMat = trackMat(createMaintenanceStripeMaterial());
  stripeMats.push(maintStripeMat);
  const maintBannerGeo = trackGeo(new THREE.PlaneGeometry(0.76, 0.22));
  maintBannerGeo.rotateX(-Math.PI / 2);
  const beaconStripGeo = trackGeo(new THREE.BoxGeometry(0.54, 0.048, 0.13));

  // Shared high-craft primitive geometries for equipment assembly
  const refLegGeo = tempGeo(new THREE.CylinderGeometry(0.042, 0.032, 0.24, 10));
  const refSideRailGeo = tempGeo(new THREE.BoxGeometry(0.075, 0.15, 2.24));
  const refEndBoardGeo = tempGeo(new THREE.BoxGeometry(0.84, 0.16, 0.09));
  const refPlatformGeo = tempGeo(new THREE.BoxGeometry(0.72, 0.04, 0.24));
  const refChromeTrackGeo = tempGeo(new THREE.CylinderGeometry(0.016, 0.016, 2.08, 8));
  refChromeTrackGeo.rotateX(Math.PI / 2);
  const refCarriageBaseGeo = tempGeo(new THREE.BoxGeometry(0.7, 0.04, 0.98));
  const refCarriagePadGeo = tempGeo(new THREE.BoxGeometry(0.68, 0.095, 0.94));
  const refHeadrestGeo = tempGeo(new THREE.BoxGeometry(0.3, 0.075, 0.22));
  const refShoulderGeo = tempGeo(new THREE.BoxGeometry(0.11, 0.155, 0.13));
  const refShoulderPostGeo = tempGeo(new THREE.CylinderGeometry(0.014, 0.014, 0.14, 8));
  const refRiserGeo = tempGeo(new THREE.CylinderGeometry(0.02, 0.02, 0.42, 10));
  const refPulleyWheelGeo = tempGeo(new THREE.CylinderGeometry(0.045, 0.045, 0.022, 12));
  refPulleyWheelGeo.rotateZ(Math.PI / 2);
  const refRopeGeo = tempGeo(new THREE.CylinderGeometry(0.006, 0.006, 0.92, 6));
  refRopeGeo.rotateX(Math.PI / 2.25);
  const refSpringGeo = tempGeo(new THREE.CylinderGeometry(0.013, 0.013, 0.44, 8));
  refSpringGeo.rotateX(Math.PI / 2);

  // Curved tubular U-shaped Reformer footbar
  const footbarCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.37, 0.34, -0.88),
    new THREE.Vector3(-0.37, 0.56, -0.96),
    new THREE.Vector3(0.0, 0.57, -0.97),
    new THREE.Vector3(0.37, 0.56, -0.96),
    new THREE.Vector3(0.37, 0.34, -0.88),
  ]);
  const refFootbarTubeGeo = tempGeo(new THREE.TubeGeometry(footbarCurve, 18, 0.022, 8, false));

  // Curved ergonomic Treadmill handrail
  const handrailCurveL = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.38, 1.18, -0.62),
    new THREE.Vector3(-0.38, 1.06, -0.18),
    new THREE.Vector3(-0.38, 0.88, -0.14),
  ]);
  const handrailCurveR = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.38, 1.18, -0.62),
    new THREE.Vector3(0.38, 1.06, -0.18),
    new THREE.Vector3(0.38, 0.88, -0.14),
  ]);
  const tmRailLGeo = tempGeo(new THREE.TubeGeometry(handrailCurveL, 12, 0.022, 8, false));
  const tmRailRGeo = tempGeo(new THREE.TubeGeometry(handrailCurveR, 12, 0.022, 8, false));

  const rackPostGeo = tempGeo(new THREE.BoxGeometry(0.085, 2.12, 0.085));
  const rackBaseArmGeo = tempGeo(new THREE.BoxGeometry(0.085, 0.08, 1.48));
  const rackSpotterGeo = tempGeo(new THREE.BoxGeometry(0.06, 0.055, 0.72));
  const rackCrossBeamGeo = tempGeo(new THREE.CylinderGeometry(0.026, 0.026, 1.24, 10));
  rackCrossBeamGeo.rotateZ(Math.PI / 2);
  const barbellGeo = tempGeo(new THREE.CylinderGeometry(0.02, 0.02, 2.12, 10));
  barbellGeo.rotateZ(Math.PI / 2);
  const sleeveGeo = tempGeo(new THREE.CylinderGeometry(0.036, 0.036, 0.34, 10));
  sleeveGeo.rotateZ(Math.PI / 2);
  const plate25Geo = tempGeo(new THREE.CylinderGeometry(0.225, 0.225, 0.042, 16));
  plate25Geo.rotateZ(Math.PI / 2);
  const plate15Geo = tempGeo(new THREE.CylinderGeometry(0.18, 0.18, 0.036, 14));
  plate15Geo.rotateZ(Math.PI / 2);
  const benchPadGeo = tempGeo(new THREE.BoxGeometry(0.32, 0.075, 0.88));
  const benchSeatGeo = tempGeo(new THREE.BoxGeometry(0.32, 0.075, 0.34));

  const buildEquipmentModel = (node: SpatialEquipmentNode) => {
    const eq = domainEqById.get(node.equipmentId);
    if (!eq) return;
    const isMaint = !node.operational;

    const em = composeM4(node.x, 0.08, node.z, 0, node.rotY, 0);
    addContactShadow(node.x, 0.088, node.z, node.width + 0.34, node.depth + 0.34, node.rotY);

    if (node.equipmentType === 'PILATES_REFORMER') {
      [
        [-0.36, -0.98],
        [0.36, -0.98],
        [-0.36, 0.98],
        [0.36, 0.98],
      ].forEach(([lx, lz]) => {
        addLocalPart(em, refLegGeo, mb.darkWalnut, lx, 0.12, lz);
      });

      [-0.39, 0.39].forEach((sx) => {
        addLocalPart(em, refSideRailGeo, mb.europeanOak, sx, 0.28, 0);
        addLocalPart(em, refChromeTrackGeo, mb.brushedChrome, sx * 0.76, 0.36, 0, 0, 0, 0, false);
      });
      [-1.08, 1.08].forEach((ez) => {
        addLocalPart(em, refEndBoardGeo, mb.europeanOak, 0, 0.28, ez);
      });
      // Front standing platform pad
      addLocalPart(em, refPlatformGeo, mb.darkWalnut, 0, 0.37, -0.96, 0, 0, 0, false);

      // Sliding carriage sub-frame + stitched warm cushion + headrest + twin shoulder rests
      addLocalPart(em, refCarriageBaseGeo, mb.graphiteSteel, 0, 0.37, -0.1, 0, 0, 0, false);
      addLocalPart(em, refCarriagePadGeo, mb.upholsteryWarmSand, 0, 0.43, -0.1);
      addLocalPart(em, refHeadrestGeo, mb.upholsteryCarbon, 0, 0.495, 0.28, -0.18, 0, 0, false);

      [-0.19, 0.19].forEach((sx) => {
        addLocalPart(em, refShoulderPostGeo, mb.brushedChrome, sx, 0.48, 0.14, 0, 0, 0, false);
        addLocalPart(em, refShoulderGeo, mb.upholsteryCarbon, sx, 0.52, 0.14, 0, 0, 0, false);
      });

      // 5 color-coded resistance springs
      [-0.16, -0.08, 0, 0.08, 0.16].forEach((kx, idx) => {
        const springMat = idx === 1 || idx === 3 ? mb.crimsonPlate : idx === 2 ? mb.solarBrass : mb.brushedChrome;
        addLocalPart(em, refSpringGeo, springMat, kx, 0.32, -0.74, 0, 0, 0, false);
      });

      // Curved tubular chrome footbar
      addLocalPart(em, refFootbarTubeGeo, mb.brushedChrome, 0, 0, 0);

      // Aft pulley risers + wheels + ropes
      [-0.31, 0.31].forEach((rx) => {
        addLocalPart(em, refRiserGeo, mb.brushedChrome, rx, 0.54, 1.03, 0, 0, 0, false);
        addLocalPart(em, refPulleyWheelGeo, mb.graphiteSteel, rx, 0.72, 1.0, 0, 0, 0, false);
        addLocalPart(em, refRopeGeo, mb.upholsteryCarbon, rx * 0.85, 0.59, 0.56, 0, 0, 0, false);
      });
    } else if (
      node.equipmentType === 'POWER_RACK' ||
      node.equipmentType === 'SQUAT_RACK' ||
      node.equipmentType === 'PT_STATION' ||
      node.equipmentType === 'PT_CAGE'
    ) {
      const isPt = node.equipmentType === 'PT_STATION' || node.equipmentType === 'PT_CAGE';
      const accent = isPt ? mb.solarBrass : mb.brushedChrome;

      [-0.58, 0.58].forEach((ox) => {
        addLocalPart(em, rackBaseArmGeo, mb.graphiteSteel, ox, 0.04, 0);
        addLocalPart(em, rackSpotterGeo, mb.graphiteSteel, ox, 0.78, 0.18, 0, 0, 0, false);
        [-0.56, 0.56].forEach((oz) => {
          addLocalPart(em, rackPostGeo, mb.graphiteSteel, ox, 1.06, oz);
        });
      });

      if (isPt) {
        // Dual shrouded cable weight stacks for PT Functional Rig
        [-0.5, 0.5].forEach((wx) => {
          addLocalPart(em, tempGeo(new THREE.BoxGeometry(0.22, 1.65, 0.14)), mb.upholsteryCarbon, wx, 0.88, -0.52, 0, 0, 0, false);
        });
      }

      addLocalPart(em, rackCrossBeamGeo, accent, 0, 2.06, 0.52, 0, 0, 0, false);
      addLocalPart(em, rackCrossBeamGeo, mb.graphiteSteel, 0, 2.0, -0.56, 0, 0, 0, false);

      // Nested Training Bench inside rack
      addLocalPart(em, tempGeo(new THREE.BoxGeometry(0.24, 0.34, 1.05)), mb.graphiteSteel, 0, 0.18, 0.16, 0, 0, 0, false);
      addLocalPart(em, benchPadGeo, mb.upholsteryCarbon, 0, 0.41, -0.05, 0.12, 0, 0, false);
      addLocalPart(em, benchSeatGeo, mb.upholsteryCarbon, 0, 0.38, 0.54, -0.08, 0, 0, false);

      // Olympic barbell + collars + calibrated 25kg crimson & 15kg brass plates
      addLocalPart(em, barbellGeo, mb.brushedChrome, 0, 1.38, 0.22, 0, 0, 0, false);
      [-0.86, 0.86].forEach((sx) => {
        addLocalPart(em, sleeveGeo, mb.brushedChrome, sx, 1.38, 0.22, 0, 0, 0, false);
      });
      [-0.76, 0.76].forEach((px) => {
        addLocalPart(em, plate25Geo, mb.crimsonPlate, px, 1.38, 0.22, 0, 0, 0, false);
        addLocalPart(em, plate15Geo, mb.upholsteryCarbon, px > 0 ? px + 0.05 : px - 0.05, 1.38, 0.22, 0, 0, 0, false);
        addLocalPart(em, plate15Geo, mb.solarBrass, px > 0 ? px + 0.095 : px - 0.095, 1.38, 0.22, 0, 0, 0, false);
      });
    } else if (node.equipmentType === 'TREADMILL') {
      addLocalPart(em, tempGeo(new THREE.BoxGeometry(0.86, 0.14, 1.82)), mb.graphiteSteel, 0, 0.12, 0.08);
      // Brushed step rails
      [-0.36, 0.36].forEach((rx) => {
        addLocalPart(em, tempGeo(new THREE.BoxGeometry(0.11, 0.03, 1.56)), mb.brushedChrome, rx, 0.2, 0.16, 0, 0, 0, false);
      });
      addLocalPart(em, tempGeo(new THREE.BoxGeometry(0.58, 0.032, 1.56)), mb.treadmillBelt, 0, 0.198, 0.16, 0, 0, 0, false);
      addLocalPart(em, tempGeo(new THREE.BoxGeometry(0.88, 0.24, 0.46)), mb.upholsteryCarbon, 0, 0.21, -0.75);

      [-0.38, 0.38].forEach((ux) => {
        addLocalPart(em, tempGeo(new THREE.BoxGeometry(0.08, 1.14, 0.12)), mb.graphiteSteel, ux, 0.74, -0.68, 0.18, 0, 0);
      });
      addLocalPart(em, tmRailLGeo, mb.graphiteSteel, 0, 0, 0, 0, 0, 0, false);
      addLocalPart(em, tmRailRGeo, mb.graphiteSteel, 0, 0, 0, 0, 0, 0, false);

      addLocalPart(em, tempGeo(new THREE.BoxGeometry(0.8, 0.34, 0.18)), mb.upholsteryCarbon, 0, 1.29, -0.58, -0.45, 0, 0);
      addLocalPart(em, tempGeo(new THREE.BoxGeometry(0.58, 0.19, 0.02)), mb.solarBrass, 0, 1.31, -0.48, -0.45, 0, 0, false);
    } else if (node.equipmentType === 'YOGA_STATION' || node.equipmentType === 'YOGA_MAT_STATION') {
      addLocalPart(em, tempGeo(new THREE.BoxGeometry(0.8, 0.015, 1.9)), mb.darkWalnut, 0, 0.01, 0, 0, 0, 0, false);
      addLocalPart(em, tempGeo(new THREE.BoxGeometry(0.76, 0.028, 1.84)), mb.wovenMat, 0, 0.03, 0, 0, 0, 0, false);
      const bolsterGeo = tempGeo(new THREE.CylinderGeometry(0.088, 0.088, 0.58, 14));
      bolsterGeo.rotateZ(Math.PI / 2);
      addLocalPart(em, bolsterGeo, mb.upholsteryWarmSand, 0, 0.1, -0.6, 0, 0, 0, false);
      [-0.24, 0.24].forEach((bx) => {
        addLocalPart(em, tempGeo(new THREE.BoxGeometry(0.14, 0.09, 0.22)), mb.europeanOak, bx, 0.075, -0.82, 0, 0, 0, false);
      });
    } else {
      // AUDIO_RIG (Shuffle Dance twin subwoofer & dual line-array monitors)
      addLocalPart(em, tempGeo(new THREE.BoxGeometry(0.7, 0.64, 0.56)), mb.graphiteSteel, 0, 0.32, 0);
      addLocalPart(em, tempGeo(new THREE.CylinderGeometry(0.032, 0.032, 0.64, 8)), mb.brushedChrome, 0, 0.88, 0, 0, 0, 0, false);
      addLocalPart(em, tempGeo(new THREE.BoxGeometry(0.56, 0.42, 0.38)), mb.upholsteryCarbon, 0, 1.24, 0, 0.08, 0, 0);
      addLocalPart(em, tempGeo(new THREE.BoxGeometry(0.52, 0.34, 0.35)), mb.upholsteryCarbon, 0, 1.62, 0.03, 0.16, 0, 0);
      addLocalPart(em, tempGeo(new THREE.TorusGeometry(0.13, 0.018, 8, 18)), mb.solarBrass, 0, 1.24, 0.2, 0.08, 0, 0, false);
    }

    // Lightweight Per-Equipment Anchor Group (Layer-1 zero-draw-call Raycast Collider + Live Incremental Beacon)
    const root = new THREE.Group();
    root.position.set(node.x, 0.08, node.z);
    root.rotation.y = node.rotY;

    const colliderH = Math.max(0.45, node.height);
    const collider = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(node.width, colliderH, node.depth)),
      colliderMat,
    );
    collider.position.y = colliderH / 2;
    collider.layers.set(1); // Skipped by camera Layer 0 -> 0 GPU draw calls, hit by Raycaster Layer 1!
    collider.userData = { kind: 'EQUIPMENT', equipment: eq };
    root.add(collider);

    const indicatorY =
      node.equipmentType === 'POWER_RACK' ||
      node.equipmentType === 'SQUAT_RACK' ||
      node.equipmentType === 'PT_STATION' ||
      node.equipmentType === 'PT_CAGE'
        ? 2.18
        : node.equipmentType === 'YOGA_STATION' || node.equipmentType === 'YOGA_MAT_STATION'
          ? 0.2
          : node.height + 0.08;

    const stripMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: isMaint ? '#B42318' : eq.allocationStatus === 'RESERVED' ? '#F5B700' : '#15803D',
        emissive: isMaint ? '#B42318' : '#000000',
        emissiveIntensity: isMaint ? 0.4 : 0,
      }),
    );
    eqStripMats.set(eq.id, stripMat);

    const strip = new THREE.Mesh(beaconStripGeo, stripMat);
    strip.position.set(0, indicatorY, 0.16);
    root.add(strip);

    const hazardPlane = new THREE.Mesh(maintBannerGeo, maintStripeMat);
    hazardPlane.position.set(0, indicatorY + 0.06, 0);
    hazardPlane.visible = isMaint;
    root.add(hazardPlane);
    eqHazardPlanes.set(eq.id, hazardPlane);

    scene.add(root);
    interactiveMeshes.push(collider);
    eqMeshes.set(eq.id, root);
  };

  canonical.equipment.forEach(buildEquipmentModel);

  // Layer-1 clickable colliders for Architectural Amenity Rooms (Reception, Lounge Bar, Lockers, Sauna)
  canonical.architecturalRooms.forEach((rm) => {
    const roomCol = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(rm.width, rm.depth)),
      colliderMat,
    );
    roomCol.rotation.x = -Math.PI / 2;
    roomCol.position.set(rm.centerX, 0.14, rm.centerZ);
    roomCol.layers.set(1);
    roomCol.userData = { kind: 'ROOM', roomId: rm.id };
    scene.add(roomCol);
    interactiveMeshes.push(roomCol);
  });
  const recCol = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(8.4, 5.2)), colliderMat);
  recCol.rotation.x = -Math.PI / 2;
  recCol.position.set(-7.4, 0.14, -10.8);
  recCol.layers.set(1);
  recCol.userData = { kind: 'ROOM', roomId: 'room_reception' };
  scene.add(recCol);
  interactiveMeshes.push(recCol);

  // Persistent contact-shadow group stays visible even after GLB hydration hides fallbackStaticGroup
  const contactShadowGroup = new THREE.Group();
  contactShadowGroup.name = 'PersistentContactShadows';
  shadowBatcher.flushToScene(contactShadowGroup, geometries);
  scene.add(contactShadowGroup);

  // Flush all batched architectural, fixture & static equipment fallback parts directly into fallbackStaticGroup
  // without ever touching persistent overlayLayerGroup, contactShadowGroup, zone colliders, or equipment beacons.
  batcher.flushToScene(fallbackStaticGroup, geometries);
  scene.add(fallbackStaticGroup);
  tmpGeosToDispose.forEach((g) => g.dispose());

  return {
    geometries,
    materials,
    textures,
    materialBank: mb,
    fallbackStaticGroup,
    interactiveMeshes,
    areaSurfaceMats,
    areaRimMats,
    eqMeshes,
    eqStripMats,
    eqHazardPlanes,
    stripeMats,
    canonical,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
      mb.dispose();
    },
  };
}
