import * as THREE from 'three';
import { EquipmentItem, TrainingArea } from '../../../domains/shared/types';
import {
  createMaintenanceStripeMaterial,
  createSelectionRimShaderMaterial,
  createZoneOverlayShaderMaterial,
} from './shaders';

export interface BuiltFacilityResources {
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
  interactiveMeshes: THREE.Object3D[];
  areaSurfaceMats: Map<string, THREE.ShaderMaterial>;
  areaRimMats: Map<string, THREE.ShaderMaterial>;
  eqMeshes: Map<string, THREE.Mesh>;
  eqStripMats: Map<string, THREE.MeshStandardMaterial>;
  eqHazardPlanes: Map<string, THREE.Mesh>;
  stripeMats: THREE.ShaderMaterial[];
}

export function buildArchitecturalFacility(
  scene: THREE.Scene,
  areas: TrainingArea[],
  equipment: EquipmentItem[],
  isSoftwareGl: boolean,
): BuiltFacilityResources {
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const interactiveMeshes: THREE.Object3D[] = [];
  const areaSurfaceMats = new Map<string, THREE.ShaderMaterial>();
  const areaRimMats = new Map<string, THREE.ShaderMaterial>();
  const eqMeshes = new Map<string, THREE.Mesh>();
  const eqStripMats = new Map<string, THREE.MeshStandardMaterial>();
  const eqHazardPlanes = new Map<string, THREE.Mesh>();
  const stripeMats: THREE.ShaderMaterial[] = [];

  // 1. Primary 850 m² Architectural Slab & Perimeter Plinth
  const baseGeo = new THREE.BoxGeometry(36.6, 0.44, 24.6);
  const baseMat = new THREE.MeshStandardMaterial({
    color: '#F4F5F7',
    roughness: 0.78,
    metalness: 0.04,
  });
  geometries.push(baseGeo);
  materials.push(baseMat);
  const baseMesh = new THREE.Mesh(baseGeo, baseMat);
  baseMesh.position.set(0, -0.23, 0);
  baseMesh.receiveShadow = true;
  scene.add(baseMesh);

  // Subtle Grid
  const grid = new THREE.GridHelper(36, 36, '#D5D8E0', '#E8EAEE');
  grid.position.y = 0.005;
  scene.add(grid);

  // 2. Central Circulation Walkway Spine & Front Reception Desk
  const spineMat = new THREE.MeshStandardMaterial({
    color: '#17181C',
    roughness: 0.38,
    metalness: 0.18,
  });
  const oakMat = new THREE.MeshStandardMaterial({
    color: '#BC8E5B',
    roughness: 0.52,
    metalness: 0.05,
  });
  const solarAccentMat = new THREE.MeshStandardMaterial({
    color: '#FFD43B',
    emissive: '#F5B700',
    emissiveIntensity: 0.22,
    roughness: 0.28,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: '#DCE5F2',
    roughness: 0.12,
    metalness: 0.08,
    transparent: true,
    opacity: 0.32,
  });
  const mullionMat = new THREE.MeshStandardMaterial({
    color: '#25272C',
    roughness: 0.4,
    metalness: 0.45,
  });
  materials.push(spineMat, oakMat, solarAccentMat, glassMat, mullionMat);

  // Reception Desk at North Spine
  const receptionDeskGeo = new THREE.BoxGeometry(8.5, 1.05, 1.25);
  const counterTopGeo = new THREE.BoxGeometry(8.65, 0.12, 1.4);
  const gatePostGeo = new THREE.BoxGeometry(0.18, 0.92, 0.55);
  geometries.push(receptionDeskGeo, counterTopGeo, gatePostGeo);

  const deskMesh = new THREE.Mesh(receptionDeskGeo, spineMat);
  deskMesh.position.set(-7, 0.52, -10.2);
  deskMesh.castShadow = !isSoftwareGl;
  scene.add(deskMesh);

  const counterTop = new THREE.Mesh(counterTopGeo, oakMat);
  counterTop.position.set(-7, 1.1, -10.2);
  scene.add(counterTop);

  // QR Entry Gate Stanchions
  [-1.6, -0.4, 0.8].forEach((gx) => {
    const post = new THREE.Mesh(gatePostGeo, spineMat);
    post.position.set(gx, 0.46, -10.1);
    scene.add(post);
  });

  const solarBeaconGeo = new THREE.BoxGeometry(7.8, 0.14, 0.26);
  geometries.push(solarBeaconGeo);
  const beaconMesh = new THREE.Mesh(solarBeaconGeo, solarAccentMat);
  beaconMesh.position.set(-7, 1.18, -9.65);
  scene.add(beaconMesh);

  // 3. 5 Architectural Training Zones with GLSL Overlay Surfaces & Non-Overwriting Selection Rims
  const backWallGeo = new THREE.BoxGeometry(1, 1.65, 0.14);
  const topCapGeo = new THREE.BoxGeometry(1, 0.08, 0.2);
  const sideGlassGeo = new THREE.BoxGeometry(0.06, 1.6, 1);
  const mullionGeo = new THREE.BoxGeometry(0.08, 1.66, 0.08);
  const floorTrimGeo = new THREE.BoxGeometry(1, 0.03, 1);
  geometries.push(backWallGeo, topCapGeo, sideGlassGeo, mullionGeo, floorTrimGeo);

  areas.forEach((area) => {
    const { x, z, w, d, color } = area.spatial3D;

    // Hit-target base pad
    const padGeo = new THREE.BoxGeometry(w, 0.14, d);
    const padMat = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      roughness: 0.72,
      metalness: 0.04,
    });
    geometries.push(padGeo);
    materials.push(padMat);

    const pad = new THREE.Mesh(padGeo, padMat);
    pad.position.set(x, 0.07, z);
    pad.receiveShadow = true;
    pad.userData = { kind: 'AREA', area };
    scene.add(pad);
    interactiveMeshes.push(pad);

    // GLSL Data Overlay Surface (plane directly flush over pad)
    const overlayPlaneGeo = new THREE.PlaneGeometry(w - 0.14, d - 0.14);
    overlayPlaneGeo.rotateX(-Math.PI / 2);
    const surfaceShader = createZoneOverlayShaderMaterial(color || '#F7F8FA');
    geometries.push(overlayPlaneGeo);
    materials.push(surfaceShader);
    areaSurfaceMats.set(area.id, surfaceShader);

    const overlayMesh = new THREE.Mesh(overlayPlaneGeo, surfaceShader);
    overlayMesh.position.set(x, 0.146, z);
    scene.add(overlayMesh);

    // GLSL Selection Perimeter Rim (never hides overlay data metric)
    const rimPlaneGeo = new THREE.PlaneGeometry(w + 0.08, d + 0.08);
    rimPlaneGeo.rotateX(-Math.PI / 2);
    const rimShader = createSelectionRimShaderMaterial();
    geometries.push(rimPlaneGeo);
    materials.push(rimShader);
    areaRimMats.set(area.id, rimShader);

    const rimMesh = new THREE.Mesh(rimPlaneGeo, rimShader);
    rimMesh.position.set(x, 0.16, z);
    scene.add(rimMesh);

    // Rear Graphite Spine Wall
    const wall = new THREE.Mesh(backWallGeo, spineMat);
    wall.scale.set(w, 1, 1);
    wall.position.set(x, 0.82, z - d / 2);
    wall.castShadow = !isSoftwareGl;
    scene.add(wall);

    const cap = new THREE.Mesh(topCapGeo, mullionMat);
    cap.scale.set(w, 1, 1);
    cap.position.set(x, 1.68, z - d / 2);
    scene.add(cap);

    // Glass Studio Partition + Mullions for Enclosed Studios
    if (area.exclusiveForGroupClass) {
      const glassLeft = new THREE.Mesh(sideGlassGeo, glassMat);
      glassLeft.scale.set(1, 1, d);
      glassLeft.position.set(x - w / 2, 0.86, z);
      scene.add(glassLeft);

      [-d / 2, 0, d / 2].forEach((mz) => {
        const post = new THREE.Mesh(mullionGeo, mullionMat);
        post.position.set(x - w / 2, 0.88, z + mz);
        scene.add(post);
      });
    }
  });

  // 4. Shared Procedural Equipment Parts
  const reformerFrameGeo = new THREE.BoxGeometry(0.88, 0.2, 2.05);
  const reformerCarriageGeo = new THREE.BoxGeometry(0.7, 0.14, 0.92);
  const reformerFootbarGeo = new THREE.CylinderGeometry(0.032, 0.032, 0.84, 10);
  const reformerShoulderGeo = new THREE.BoxGeometry(0.14, 0.16, 0.12);
  const rackPostGeo = new THREE.BoxGeometry(0.11, 1.85, 0.11);
  const rackBarGeo = new THREE.CylinderGeometry(0.032, 0.032, 1.48, 10);
  const plateGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.06, 14);
  const defaultEqGeo = new THREE.BoxGeometry(0.92, 0.56, 1.45);
  const maintBannerGeo = new THREE.PlaneGeometry(0.76, 0.24);
  maintBannerGeo.rotateX(-Math.PI / 2);

  geometries.push(
    reformerFrameGeo,
    reformerCarriageGeo,
    reformerFootbarGeo,
    reformerShoulderGeo,
    rackPostGeo,
    rackBarGeo,
    plateGeo,
    defaultEqGeo,
    maintBannerGeo,
  );

  const maintStripeMat = createMaintenanceStripeMaterial();
  materials.push(maintStripeMat);
  stripeMats.push(maintStripeMat);

  equipment.forEach((eq) => {
    const isReformer = eq.equipmentType === 'PILATES_REFORMER';
    const isRack = eq.equipmentType === 'SQUAT_RACK' || eq.equipmentType === 'PT_CAGE';
    const isMaint = eq.technicalStatus !== 'OPERATIONAL';

    const primaryMat = new THREE.MeshStandardMaterial({
      color: isMaint ? '#B42318' : isReformer ? '#17181C' : '#353840',
      roughness: 0.4,
      metalness: 0.25,
    });
    materials.push(primaryMat);

    let hitTarget: THREE.Mesh;

    if (isReformer) {
      const baseFrame = new THREE.Mesh(reformerFrameGeo, oakMat);
      baseFrame.position.set(eq.spatialPos.x, 0.22, eq.spatialPos.z);
      if (eq.spatialPos.rotY) baseFrame.rotation.y = eq.spatialPos.rotY;
      baseFrame.castShadow = !isSoftwareGl;
      scene.add(baseFrame);

      const carriage = new THREE.Mesh(reformerCarriageGeo, primaryMat);
      carriage.position.set(0, 0.16, -0.14);
      carriage.castShadow = !isSoftwareGl;
      carriage.userData = { kind: 'EQUIPMENT', equipment: eq };
      baseFrame.add(carriage);

      // Shoulder rests + Footbar for authentic Reformer silhouette
      [-0.22, 0.22].forEach((sx) => {
        const block = new THREE.Mesh(reformerShoulderGeo, primaryMat);
        block.position.set(sx, 0.1, 0.34);
        carriage.add(block);
      });
      const footbar = new THREE.Mesh(reformerFootbarGeo, mullionMat);
      footbar.rotation.z = Math.PI / 2;
      footbar.position.set(0, 0.24, -0.88);
      baseFrame.add(footbar);

      hitTarget = carriage;
    } else if (isRack) {
      const padBaseGeo = new THREE.BoxGeometry(1.32, 0.1, 1.18);
      geometries.push(padBaseGeo);
      const padBase = new THREE.Mesh(padBaseGeo, primaryMat);
      padBase.position.set(eq.spatialPos.x, 0.18, eq.spatialPos.z);
      padBase.userData = { kind: 'EQUIPMENT', equipment: eq };
      scene.add(padBase);

      [-0.52, 0.52].forEach((ox) => {
        const post = new THREE.Mesh(rackPostGeo, mullionMat);
        post.position.set(ox, 0.92, -0.34);
        post.castShadow = !isSoftwareGl;
        padBase.add(post);
      });

      const bar = new THREE.Mesh(rackBarGeo, primaryMat);
      bar.rotation.z = Math.PI / 2;
      bar.position.set(0, 1.38, -0.2);
      padBase.add(bar);

      [-0.64, 0.64].forEach((px) => {
        const plate = new THREE.Mesh(plateGeo, oakMat);
        plate.rotation.z = Math.PI / 2;
        plate.position.set(px, 1.38, -0.2);
        padBase.add(plate);
      });

      hitTarget = padBase;
    } else {
      const mesh = new THREE.Mesh(defaultEqGeo, primaryMat);
      mesh.position.set(eq.spatialPos.x, 0.42, eq.spatialPos.z);
      if (eq.spatialPos.rotY) mesh.rotation.y = eq.spatialPos.rotY;
      mesh.castShadow = !isSoftwareGl;
      mesh.userData = { kind: 'EQUIPMENT', equipment: eq };
      scene.add(mesh);
      hitTarget = mesh;
    }

    interactiveMeshes.push(hitTarget);
    eqMeshes.set(eq.id, hitTarget);

    // Status beacon bar + animated GLSL warning hazard strip (toggled incrementally without scene rebuild)
    const stripGeo = new THREE.BoxGeometry(0.68, 0.07, 0.16);
    const stripMat = new THREE.MeshStandardMaterial({
      color: isMaint ? '#B42318' : eq.allocationStatus === 'RESERVED' ? '#F5B700' : '#15803D',
      emissive: isMaint ? '#B42318' : '#000000',
      emissiveIntensity: isMaint ? 0.4 : 0,
    });
    geometries.push(stripGeo);
    materials.push(stripMat);
    eqStripMats.set(eq.id, stripMat);
    const strip = new THREE.Mesh(stripGeo, stripMat);
    strip.position.set(0, isRack ? 1.76 : 0.14, 0.24);
    hitTarget.add(strip);

    const hazardPlane = new THREE.Mesh(maintBannerGeo, maintStripeMat);
    hazardPlane.position.set(0, isRack ? 1.82 : 0.2, 0);
    hazardPlane.visible = isMaint;
    hitTarget.add(hazardPlane);
    eqHazardPlanes.set(eq.id, hazardPlane);
  });

  return {
    geometries,
    materials,
    interactiveMeshes,
    areaSurfaceMats,
    areaRimMats,
    eqMeshes,
    eqStripMats,
    eqHazardPlanes,
    stripeMats,
  };
}
