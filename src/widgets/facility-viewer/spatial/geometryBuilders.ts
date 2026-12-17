import * as THREE from 'three';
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

  ctx.fillStyle = '#17181C';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = '#FFD43B';
  ctx.fillRect(28, 34, 12, 60);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 52px Inter, Segoe UI, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText('KINETIQ', 58, 56);

  ctx.fillStyle = '#A8ADB8';
  ctx.font = '600 18px Inter, Segoe UI, sans-serif';
  ctx.fillText('MULTI-SPORT STUDIO · FLAGSHIP', 60, 96);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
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
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // 1. Canonical Primary Architectural Slab & Recessed Bevel Plinth
  const { bounds } = canonical;
  const plinthGeo = trackGeo(new THREE.BoxGeometry(bounds.width, 0.36, bounds.depth));
  const plinthMesh = new THREE.Mesh(plinthGeo, mb.plinthConcrete);
  plinthMesh.position.set(bounds.centerX, -0.18, bounds.centerZ);
  plinthMesh.receiveShadow = true;
  scene.add(plinthMesh);

  const apronGeo = trackGeo(new THREE.BoxGeometry(bounds.width + 0.6, 0.14, bounds.depth + 0.6));
  const apronMesh = new THREE.Mesh(apronGeo, mb.architectureWall);
  apronMesh.position.set(bounds.centerX, -0.34, bounds.centerZ);
  scene.add(apronMesh);

  // Subtle exterior grid alignment reference
  const grid = new THREE.GridHelper(32, 32, '#CFD4DF', '#E5E7EE');
  grid.position.set(bounds.centerX, 0.004, bounds.centerZ);
  scene.add(grid);

  // 2. Canonical Walls, Glazed Partitions with Mullions & Shuffle Mirror Wall
  const buildWallSegment = (wall: SpatialWallSegment) => {
    const dx = wall.x2 - wall.x1;
    const dz = wall.z2 - wall.z1;
    const len = Math.hypot(dx, dz);
    if (len < 0.05) return;
    const midX = (wall.x1 + wall.x2) / 2;
    const midZ = (wall.z1 + wall.z2) / 2;
    const angle = Math.atan2(dz, dx);

    const group = new THREE.Group();
    group.position.set(midX, 0, midZ);
    group.rotation.y = -angle;

    if (wall.kind === 'GLAZED_PARTITION') {
      // Base anodized curb
      const curbGeo = trackGeo(new THREE.BoxGeometry(len, 0.14, wall.thickness + 0.04));
      const curb = new THREE.Mesh(curbGeo, mb.graphiteSteel);
      curb.position.y = 0.07;
      group.add(curb);

      // Clear acoustic glazing pane
      const glassGeo = trackGeo(new THREE.BoxGeometry(len, wall.height - 0.18, 0.035));
      const glass = new THREE.Mesh(glassGeo, mb.glazedGlass);
      glass.position.y = 0.14 + (wall.height - 0.18) / 2;
      group.add(glass);

      // Top transom channel + steel mullions every ~2.2m
      const topRailGeo = trackGeo(new THREE.BoxGeometry(len, 0.07, wall.thickness + 0.04));
      const topRail = new THREE.Mesh(topRailGeo, mb.graphiteSteel);
      topRail.position.y = wall.height;
      group.add(topRail);

      const postCount = Math.max(2, Math.round(len / 2.2) + 1);
      const mullionGeo = trackGeo(new THREE.BoxGeometry(0.06, wall.height + 0.02, 0.07));
      for (let i = 0; i < postCount; i += 1) {
        const px = -len / 2 + (len * i) / (postCount - 1);
        const post = new THREE.Mesh(mullionGeo, mb.graphiteSteel);
        post.position.set(px, wall.height / 2, 0);
        group.add(post);
      }
    } else if (wall.kind === 'MIRROR_WALL') {
      const backingGeo = trackGeo(new THREE.BoxGeometry(len, wall.height, wall.thickness));
      const backing = new THREE.Mesh(backingGeo, mb.architectureWall);
      backing.position.y = wall.height / 2;
      backing.castShadow = !isSoftwareGl;
      group.add(backing);

      const mirrorGeo = trackGeo(new THREE.BoxGeometry(len - 0.3, wall.height - 0.42, 0.03));
      const mirror = new THREE.Mesh(mirrorGeo, mb.studioMirror);
      mirror.position.set(0, wall.height / 2 + 0.06, -wall.thickness / 2 - 0.015);
      group.add(mirror);
    } else {
      const wallGeo = trackGeo(new THREE.BoxGeometry(len, wall.height, wall.thickness));
      const wallMesh = new THREE.Mesh(wallGeo, mb.architectureWall);
      wallMesh.position.y = wall.height / 2;
      wallMesh.castShadow = !isSoftwareGl;
      wallMesh.receiveShadow = true;
      group.add(wallMesh);

      // Subtle architectural concrete/graphite coping cap
      const capGeo = trackGeo(new THREE.BoxGeometry(len + 0.04, 0.07, wall.thickness + 0.06));
      const cap = new THREE.Mesh(capGeo, mb.graphiteSteel);
      cap.position.y = wall.height + 0.035;
      group.add(cap);
    }

    scene.add(group);
  };

  canonical.walls.forEach(buildWallSegment);

  // Subtle brass floor threshold plates on doorway openings
  const thresholdGeo = trackGeo(new THREE.BoxGeometry(1, 0.016, 0.24));
  canonical.openings.forEach((op) => {
    const dx = op.x2 - op.x1;
    const dz = op.z2 - op.z1;
    const len = Math.hypot(dx, dz);
    const mesh = new THREE.Mesh(thresholdGeo, mb.solarBrass);
    mesh.scale.x = len;
    mesh.position.set((op.x1 + op.x2) / 2, 0.012, (op.z1 + op.z2) / 2);
    mesh.rotation.y = -Math.atan2(dz, dx);
    scene.add(mesh);
  });

  // 3. Training Zones (Architectural Floor Texture + Interactive Hit Pad + GLSL Data & Selection Layers)
  const areaById = new Map(areas.map((a) => [a.id, a]));
  canonical.zones.forEach((zone) => {
    const domainArea = areaById.get(zone.areaId);
    if (!domainArea) return;

    // Distinct architectural base pad per zone (with real PBR texture underneath overlay!)
    const padMat =
      zone.floorMaterial === 'OAK_WARM' || zone.floorMaterial === 'SPRUNG_OAK'
        ? mb.europeanOak
        : zone.floorMaterial === 'RUBBER_SPECKLED'
          ? mb.speckledRubber
          : mb.plinthConcrete;

    const padGeo = trackGeo(new THREE.BoxGeometry(zone.width, 0.08, zone.depth));
    const pad = new THREE.Mesh(padGeo, padMat);
    pad.position.set(zone.centerX, 0.04, zone.centerZ);
    pad.receiveShadow = true;
    pad.userData = { kind: 'AREA', area: domainArea };
    scene.add(pad);
    interactiveMeshes.push(pad);

    // GLSL Data Overlay Surface (smoothly blends from architectural tint to telemetry tint)
    const overlayGeo = trackGeo(new THREE.PlaneGeometry(zone.width - 0.14, zone.depth - 0.14));
    overlayGeo.rotateX(-Math.PI / 2);
    const surfaceShader = createZoneOverlayShaderMaterial(zone.baseColorHex);
    trackMat(surfaceShader);
    areaSurfaceMats.set(zone.areaId, surfaceShader);

    const overlayMesh = new THREE.Mesh(overlayGeo, surfaceShader);
    overlayMesh.position.set(zone.centerX, 0.085, zone.centerZ);
    scene.add(overlayMesh);

    // GLSL Selection Perimeter Rim (never covers operational data surface)
    const rimGeo = trackGeo(new THREE.PlaneGeometry(zone.width + 0.08, zone.depth + 0.08));
    rimGeo.rotateX(-Math.PI / 2);
    const rimShader = createSelectionRimShaderMaterial();
    trackMat(rimShader);
    areaRimMats.set(zone.areaId, rimShader);

    const rimMesh = new THREE.Mesh(rimGeo, rimShader);
    rimMesh.position.set(zone.centerX, 0.095, zone.centerZ);
    scene.add(rimMesh);
  });

  // 4. Non-bookable Architectural Fixtures (Reception, QR Turnstiles, Branding, Plants, Props)
  const plaqueTex = createBrandPlaqueTexture();
  if (plaqueTex) textures.push(plaqueTex);
  const plaqueMat = plaqueTex
    ? trackMat(new THREE.MeshBasicMaterial({ map: plaqueTex }))
    : mb.architectureWall;

  const buildFixture = (fx: SpatialFixtureNode) => {
    const g = new THREE.Group();
    g.position.set(fx.x, 0, fx.z);
    g.rotation.y = fx.rotY;

    if (fx.kind === 'RECEPTION_DESK') {
      const base = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(fx.width, 0.96, fx.depth - 0.1)), mb.stoneReception);
      base.position.y = 0.48;
      base.castShadow = !isSoftwareGl;
      g.add(base);

      const top = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(fx.width + 0.16, 0.08, fx.depth + 0.06)), mb.europeanOak);
      top.position.y = 1.0;
      g.add(top);

      // Warm under-counter LED cove
      const cove = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(fx.width - 0.3, 0.05, 0.06)), mb.solarBrass);
      cove.position.set(0, 0.92, -fx.depth / 2 + 0.02);
      g.add(cove);
    } else if (fx.kind === 'BRAND_WALL') {
      const backing = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(fx.width, fx.height, fx.depth)), mb.architectureWall);
      backing.position.y = fx.height / 2;
      g.add(backing);

      // Architectural wooden slats flanking brand emblem
      for (let sx = -fx.width / 2 + 0.2; sx <= fx.width / 2 - 0.2; sx += 0.28) {
        if (Math.abs(sx) < 1.35) continue;
        const slat = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.08, fx.height - 0.25, 0.06)), mb.europeanOak);
        slat.position.set(sx, fx.height / 2, -fx.depth / 2 - 0.03);
        g.add(slat);
      }

      const plaque = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(2.5, 0.65)), plaqueMat);
      plaque.position.set(0, 1.48, -fx.depth / 2 - 0.02);
      plaque.rotation.y = Math.PI;
      g.add(plaque);
    } else if (fx.kind === 'QR_TURNSTILE') {
      const body = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.18, 0.94, 1.1)), mb.brushedChrome);
      body.position.y = 0.47;
      body.castShadow = !isSoftwareGl;
      g.add(body);

      const cap = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.2, 0.05, 1.12)), mb.graphiteSteel);
      cap.position.y = 0.96;
      g.add(cap);

      const beacon = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.12, 0.04, 0.26)), mb.solarBrass);
      beacon.position.set(0, 0.99, -0.35);
      g.add(beacon);

      const wing = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.46, 0.68, 0.03)), mb.glazedGlass);
      wing.position.set(0.32, 0.54, 0);
      g.add(wing);
    } else if (fx.kind === 'LOUNGE_BENCH') {
      const seat = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(fx.width, 0.12, fx.depth)), mb.europeanOak);
      seat.position.y = 0.42;
      g.add(seat);
      [-fx.width / 2 + 0.25, fx.width / 2 - 0.25].forEach((lx) => {
        const leg = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.1, 0.36, fx.depth - 0.12)), mb.graphiteSteel);
        leg.position.set(lx, 0.18, 0);
        g.add(leg);
      });
    } else if (fx.kind === 'PLANT_PLANTER') {
      const pot = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.36, 0.28, 0.48, 12)), mb.terracottaPlanter);
      pot.position.y = 0.24;
      pot.castShadow = !isSoftwareGl;
      g.add(pot);
      [
        [0, 0.85, 0, 0.34],
        [-0.16, 0.72, 0.12, 0.24],
        [0.18, 0.74, -0.1, 0.25],
      ].forEach(([cx, cy, cz, cr]) => {
        const crown = new THREE.Mesh(trackGeo(new THREE.IcosahedronGeometry(cr, 1)), mb.foliageGreen);
        crown.position.set(cx, cy, cz);
        g.add(crown);
      });
    } else if (fx.kind === 'DUMBBELL_RACK' || fx.kind === 'PROP_SHELF') {
      const frame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(fx.width, fx.height, fx.depth)), mb.graphiteSteel);
      frame.position.y = fx.height / 2;
      g.add(frame);
      if (fx.kind === 'DUMBBELL_RACK') {
        for (let i = -3; i <= 3; i += 1) {
          const bell = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.08, 0.08, 0.28, 10)), mb.brushedChrome);
          bell.rotation.x = Math.PI / 2;
          bell.position.set(i * 0.32, 0.72, 0);
          g.add(bell);
        }
      }
    } else if (fx.kind === 'LIGHT_COVE') {
      const fixture = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(fx.width, 0.06, fx.depth)), mb.solarBrass);
      fixture.position.y = 2.25;
      g.add(fixture);
    } else if (fx.kind === 'BENCH_PRESS') {
      const pad = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(fx.width, 0.1, 0.36)), mb.upholsteryCarbon);
      pad.position.y = 0.44;
      g.add(pad);
      const base = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(fx.width - 0.2, 0.34, 0.12)), mb.graphiteSteel);
      base.position.y = 0.19;
      g.add(base);
    }

    scene.add(g);
  };

  canonical.fixtures.forEach(buildFixture);

  // 5. High-Fidelity Multi-Part Operational Equipment (All 28 Domain Units)
  const domainEqById = new Map(equipment.map((e) => [e.id, e]));
  const hitBoxMat = trackMat(
    new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
    }),
  );
  const maintStripeMat = trackMat(createMaintenanceStripeMaterial());
  stripeMats.push(maintStripeMat);
  const maintBannerGeo = trackGeo(new THREE.PlaneGeometry(0.76, 0.22));
  maintBannerGeo.rotateX(-Math.PI / 2);

  // Shared detailed geometries for reuse across instances
  const refLegGeo = trackGeo(new THREE.BoxGeometry(0.08, 0.22, 0.08));
  const refSideRailGeo = trackGeo(new THREE.BoxGeometry(0.08, 0.16, 2.24));
  const refEndBoardGeo = trackGeo(new THREE.BoxGeometry(0.84, 0.18, 0.1));
  const refChromeTrackGeo = trackGeo(new THREE.CylinderGeometry(0.018, 0.018, 2.08, 8));
  refChromeTrackGeo.rotateX(Math.PI / 2);
  const refCarriageGeo = trackGeo(new THREE.BoxGeometry(0.68, 0.12, 0.96));
  const refHeadrestGeo = trackGeo(new THREE.BoxGeometry(0.32, 0.08, 0.22));
  const refShoulderGeo = trackGeo(new THREE.BoxGeometry(0.11, 0.16, 0.14));
  const refRiserGeo = trackGeo(new THREE.CylinderGeometry(0.02, 0.02, 0.36, 8));
  const refFootbarGeo = trackGeo(new THREE.CylinderGeometry(0.024, 0.024, 0.82, 10));
  refFootbarGeo.rotateZ(Math.PI / 2);
  const refSpringGeo = trackGeo(new THREE.CylinderGeometry(0.012, 0.012, 0.42, 6));
  refSpringGeo.rotateX(Math.PI / 2);

  const rackPostGeo = trackGeo(new THREE.BoxGeometry(0.09, 2.1, 0.09));
  const rackBaseArmGeo = trackGeo(new THREE.BoxGeometry(0.09, 0.09, 1.46));
  const rackCrossBeamGeo = trackGeo(new THREE.CylinderGeometry(0.026, 0.026, 1.24, 10));
  rackCrossBeamGeo.rotateZ(Math.PI / 2);
  const barbellGeo = trackGeo(new THREE.CylinderGeometry(0.022, 0.022, 1.98, 10));
  barbellGeo.rotateZ(Math.PI / 2);
  const plateOuterGeo = trackGeo(new THREE.CylinderGeometry(0.22, 0.22, 0.045, 16));
  plateOuterGeo.rotateZ(Math.PI / 2);
  const plateInnerGeo = trackGeo(new THREE.CylinderGeometry(0.17, 0.17, 0.04, 14));
  plateInnerGeo.rotateZ(Math.PI / 2);

  const buildEquipmentModel = (node: SpatialEquipmentNode) => {
    const eq = domainEqById.get(node.equipmentId);
    if (!eq) return;
    const isMaint = !node.operational;

    const root = new THREE.Group();
    root.position.set(node.x, 0.08, node.z);
    root.rotation.y = node.rotY;

    if (node.equipmentType === 'PILATES_REFORMER') {
      // 4 Oak corners legs
      [
        [-0.36, -0.96],
        [0.36, -0.96],
        [-0.36, 0.96],
        [0.36, 0.96],
      ].forEach(([lx, lz]) => {
        const leg = new THREE.Mesh(refLegGeo, mb.darkWalnut);
        leg.position.set(lx, 0.11, lz);
        leg.castShadow = !isSoftwareGl;
        root.add(leg);
      });

      // Side oak frame rails & end caps
      [-0.39, 0.39].forEach((sx) => {
        const side = new THREE.Mesh(refSideRailGeo, mb.europeanOak);
        side.position.set(sx, 0.27, 0);
        side.castShadow = !isSoftwareGl;
        root.add(side);

        const track = new THREE.Mesh(refChromeTrackGeo, mb.brushedChrome);
        track.position.set(sx * 0.78, 0.36, 0);
        root.add(track);
      });
      [-1.08, 1.08].forEach((ez) => {
        const cap = new THREE.Mesh(refEndBoardGeo, mb.europeanOak);
        cap.position.set(0, 0.27, ez);
        root.add(cap);
      });

      // Sliding padded carriage
      const carriageMat = isMaint ? mb.upholsteryCarbon : mb.upholsteryWarmSand;
      const carriage = new THREE.Mesh(refCarriageGeo, carriageMat);
      carriage.position.set(0, 0.4, -0.14);
      carriage.castShadow = !isSoftwareGl;
      root.add(carriage);

      // Headrest + Dual Shoulder Rests
      const headrest = new THREE.Mesh(refHeadrestGeo, mb.upholsteryCarbon);
      headrest.position.set(0, 0.47, 0.24);
      headrest.rotation.x = -0.16;
      root.add(headrest);

      [-0.19, 0.19].forEach((sx) => {
        const shoulder = new THREE.Mesh(refShoulderGeo, mb.upholsteryCarbon);
        shoulder.position.set(sx, 0.49, 0.12);
        root.add(shoulder);
      });

      // 5 tension springs beneath carriage rail
      [-0.16, -0.08, 0, 0.08, 0.16].forEach((kx, idx) => {
        const spring = new THREE.Mesh(
          refSpringGeo,
          idx === 2 ? mb.solarBrass : mb.brushedChrome,
        );
        spring.position.set(kx, 0.31, -0.78);
        root.add(spring);
      });

      // 4-position chrome footbar & standing platform
      const footbar = new THREE.Mesh(refFootbarGeo, mb.brushedChrome);
      footbar.position.set(0, 0.52, -0.94);
      root.add(footbar);

      // Twin pulley risers at tower end
      [-0.3, 0.3].forEach((rx) => {
        const riser = new THREE.Mesh(refRiserGeo, mb.brushedChrome);
        riser.position.set(rx, 0.5, 1.0);
        root.add(riser);
      });
    } else if (
      node.equipmentType === 'POWER_RACK' ||
      node.equipmentType === 'SQUAT_RACK' ||
      node.equipmentType === 'PT_STATION' ||
      node.equipmentType === 'PT_CAGE'
    ) {
      const mat = mb.graphiteSteel;
      const accent =
        node.equipmentType === 'PT_STATION' || node.equipmentType === 'PT_CAGE'
          ? mb.solarBrass
          : mb.brushedChrome;

      [-0.58, 0.58].forEach((ox) => {
        const foot = new THREE.Mesh(rackBaseArmGeo, mat);
        foot.position.set(ox, 0.05, 0);
        root.add(foot);

        [-0.56, 0.56].forEach((oz) => {
          const post = new THREE.Mesh(rackPostGeo, mat);
          post.position.set(ox, 1.05, oz);
          post.castShadow = !isSoftwareGl;
          root.add(post);
        });
      });

      // Pull-up crossbeam + rear truss
      const pullup = new THREE.Mesh(rackCrossBeamGeo, accent);
      pullup.position.set(0, 2.04, 0.52);
      root.add(pullup);
      const rearCross = new THREE.Mesh(rackCrossBeamGeo, mat);
      rearCross.position.set(0, 1.98, -0.56);
      root.add(rearCross);

      // Olympic barbell + calibrated weight plates
      const bar = new THREE.Mesh(barbellGeo, mb.brushedChrome);
      bar.position.set(0, 1.38, 0.2);
      root.add(bar);

      [-0.78, 0.78].forEach((px) => {
        const p1 = new THREE.Mesh(plateOuterGeo, mb.upholsteryCarbon);
        p1.position.set(px, 1.38, 0.2);
        root.add(p1);
        const p2 = new THREE.Mesh(plateInnerGeo, mb.solarBrass);
        p2.position.set(px > 0 ? px + 0.05 : px - 0.05, 1.38, 0.2);
        root.add(p2);
      });
    } else if (node.equipmentType === 'TREADMILL') {
      const deck = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.84, 0.14, 1.76)), mb.graphiteSteel);
      deck.position.set(0, 0.12, 0.08);
      deck.castShadow = !isSoftwareGl;
      root.add(deck);

      const belt = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.58, 0.03, 1.52)), mb.treadmillBelt);
      belt.position.set(0, 0.195, 0.16);
      root.add(belt);

      const hood = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.86, 0.22, 0.44)), mb.upholsteryCarbon);
      hood.position.set(0, 0.21, -0.74);
      root.add(hood);

      [-0.38, 0.38].forEach((ux) => {
        const col = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.08, 1.12, 0.12)), mb.graphiteSteel);
        col.position.set(ux, 0.74, -0.68);
        col.rotation.x = 0.18;
        col.castShadow = !isSoftwareGl;
        root.add(col);
      });

      const consoleBox = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.76, 0.32, 0.18)), mb.upholsteryCarbon);
      consoleBox.position.set(0, 1.28, -0.58);
      consoleBox.rotation.x = -0.45;
      root.add(consoleBox);

      const screenAccent = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.54, 0.18, 0.02)), mb.solarBrass);
      screenAccent.position.set(0, 1.3, -0.48);
      screenAccent.rotation.x = -0.45;
      root.add(screenAccent);
    } else if (node.equipmentType === 'YOGA_STATION' || node.equipmentType === 'YOGA_MAT_STATION') {
      const mat = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.76, 0.03, 1.86)), mb.wovenMat);
      mat.position.set(0, 0.02, 0);
      root.add(mat);

      const bolster = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.085, 0.085, 0.56, 12)), mb.upholsteryWarmSand);
      bolster.rotation.z = Math.PI / 2;
      bolster.position.set(0, 0.09, -0.62);
      root.add(bolster);

      [-0.24, 0.24].forEach((bx) => {
        const block = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, 0.09, 0.22)), mb.europeanOak);
        block.position.set(bx, 0.07, -0.82);
        root.add(block);
      });
    } else {
      // AUDIO_SYSTEM (Shuffle Dance Studio twin subwoofer & array column)
      const sub = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.68, 0.62, 0.56)), mb.graphiteSteel);
      sub.position.set(0, 0.31, 0);
      sub.castShadow = !isSoftwareGl;
      root.add(sub);

      const pole = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.035, 0.035, 0.6, 8)), mb.brushedChrome);
      pole.position.set(0, 0.86, 0);
      root.add(pole);

      const speaker = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.54, 0.58, 0.4)), mb.upholsteryCarbon);
      speaker.position.set(0, 1.28, 0);
      root.add(speaker);

      const trim = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.14, 0.02, 8, 18)), mb.solarBrass);
      trim.position.set(0, 1.28, 0.21);
      root.add(trim);
    }

    // Invisible calibrated Raycast Collider matching canonical bounding footprint
    const colliderH = Math.max(0.45, node.height);
    const colliderGeo = trackGeo(new THREE.BoxGeometry(node.width, colliderH, node.depth));
    const collider = new THREE.Mesh(colliderGeo, hitBoxMat);
    collider.position.y = colliderH / 2;
    collider.userData = { kind: 'EQUIPMENT', equipment: eq };
    root.add(collider);

    // Live telemetry beacon bar + animated GLSL warning stripe
    const indicatorY =
      node.equipmentType === 'POWER_RACK' ||
      node.equipmentType === 'SQUAT_RACK' ||
      node.equipmentType === 'PT_STATION' ||
      node.equipmentType === 'PT_CAGE'
        ? 2.18
        : node.equipmentType === 'YOGA_STATION' || node.equipmentType === 'YOGA_MAT_STATION'
          ? 0.22
          : node.height + 0.08;

    const stripMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: isMaint ? '#B42318' : eq.allocationStatus === 'RESERVED' ? '#F5B700' : '#15803D',
        emissive: isMaint ? '#B42318' : '#000000',
        emissiveIntensity: isMaint ? 0.4 : 0,
      }),
    );
    eqStripMats.set(eq.id, stripMat);

    const strip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.56, 0.05, 0.14)), stripMat);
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

  return {
    geometries,
    materials,
    textures,
    materialBank: mb,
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
