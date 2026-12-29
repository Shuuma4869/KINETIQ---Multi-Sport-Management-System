import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Crosshair, Moon, RotateCcw, SlidersHorizontal, Sun } from 'lucide-react';
import { computeSpatialAreaMetrics, SpatialOverlayMode } from '../../domains/reporting/spatialAnalytics';
import { EquipmentItem, Locale, TrainingArea } from '../../domains/shared/types';
import { useKinetiqStore } from '../../shared/api/clientStore';
import { soundEngine } from '../../shared/audio/soundEngine';
import { prefersReducedMotion } from '../../shared/motion/presets';
import { areaIdToPreset, CameraPresetKey, SpatialCameraController } from './spatial/CameraController';
import {
  cloneGlbTemplate,
  getGlbUrlForAssetId,
  loadFacilityGlbTemplate,
  mergeGlbHierarchyByMaterial,
} from './spatial/assets/gltfLoaderCache';
import { buildArchitecturalFacility, BuiltFacilityResources } from './spatial/geometryBuilders';
import {
  buildCanonicalSpatialFacility,
  CanonicalCameraPresetKey,
} from './spatial/model/canonicalFacility';

interface ThreeFacilitySceneProps {
  selectedAreaId: string | null;
  selectedAreaFlyNonce?: number;
  selectedEquipmentId: string | null;
  selectedRoomId?: string | null;
  onSelectArea: (area: TrainingArea) => void;
  onSelectEquipment: (eq: EquipmentItem) => void;
  onSelectRoom?: (roomId: string | null) => void;
  overlayMode: SpatialOverlayMode;
  onFallbackTo2D: () => void;
  locale: Locale;
}

function detectSoftwareWebGL(canvas: HTMLCanvasElement): {
  supported: boolean;
  isSoftwareGl: boolean;
} {
  try {
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return { supported: false, isSoftwareGl: false };
    const debugExt = gl.getExtension('WEBGL_debug_renderer_info');
    if (!debugExt) return { supported: true, isSoftwareGl: false };
    const rendererStr = String(gl.getParameter(debugExt.UNMASKED_RENDERER_WEBGL) || '');
    const isSoftwareGl = /swiftshader|llvmpipe|software/i.test(rendererStr);
    return { supported: true, isSoftwareGl };
  } catch {
    return { supported: false, isSoftwareGl: false };
  }
}

function computeResponsiveFov(aspect: number): number {
  if (aspect >= 1.35) return 35;
  return Math.min(54, Math.max(35, Math.round(35 * (1.35 / Math.max(0.68, aspect)))));
}

export const ThreeFacilityScene: React.FC<ThreeFacilitySceneProps> = ({
  selectedAreaId,
  selectedAreaFlyNonce = 0,
  selectedEquipmentId,
  onSelectArea,
  onSelectEquipment,
  onSelectRoom,
  overlayMode,
  onFallbackTo2D,
  locale,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const { db } = useKinetiqStore();
  const [webglFailed, setWebglFailed] = useState<boolean>(() => {
    if (typeof document === 'undefined') return false;
    return !detectSoftwareWebGL(document.createElement('canvas')).supported;
  });
  const [dockOpen, setDockOpen] = useState(true);
  const [gltfActive, setGltfActive] = useState(false);
  const [glbProgress, setGlbProgress] = useState(0);
  const [lightingMode, setLightingMode] = useState<'daylight' | 'evening'>('daylight');
  const lightingModeRef = useRef<'daylight' | 'evening'>('daylight');
  const mountedGlbRootsRef = useRef<THREE.Object3D[]>([]);
  const sceneLightingRef = useRef<{
    scene: THREE.Scene;
    renderer: THREE.WebGLRenderer;
    hemi: THREE.HemisphereLight;
    sun: THREE.DirectionalLight;
    rimFill: THREE.DirectionalLight;
    interiorLights: THREE.PointLight[];
  } | null>(null);
  const [manualPresetState, setManualPresetState] = useState<{
    preset: CameraPresetKey | null;
    flyNonce: number;
  }>({ preset: 'OVERVIEW', flyNonce: 0 });
  const presetView: CameraPresetKey | null =
    selectedAreaFlyNonce > manualPresetState.flyNonce && selectedAreaId
      ? areaIdToPreset(selectedAreaId)
      : manualPresetState.preset;
  const [cameraCmd, setCameraCmd] = useState<{
    preset?: CameraPresetKey;
    eqId?: string;
    nonce: number;
  } | null>(null);

  const canonical = useMemo(
    () => buildCanonicalSpatialFacility(db.areas, db.equipment),
    [db.areas, db.equipment],
  );

  const structuralKey = useMemo(
    () =>
      `${db.areas.map((a) => `${a.id}:${a.spatial3D.x}:${a.spatial3D.z}`).join(',')}::${db.equipment.map((e) => `${e.id}:${e.spatialPos.x}:${e.spatialPos.z}:${e.spatialPos.rotY ?? 0}`).join(',')}`,
    [db.areas, db.equipment],
  );

  const camControllerRef = useRef<SpatialCameraController | null>(null);
  const requestRenderRef = useRef<(() => void) & { kickShader?: () => void; triggerOverlayTransition?: () => void }>(() => {});
  const resourcesRef = useRef<BuiltFacilityResources | null>(null);
  const shaderActiveRef = useRef<boolean>(false);
  const areasRef = useRef(db.areas);
  const equipmentRef = useRef(db.equipment);
  const canonicalRef = useRef(canonical);
  const onSelectAreaRef = useRef(onSelectArea);
  const onSelectEqRef = useRef(onSelectEquipment);
  const onSelectRoomRef = useRef(onSelectRoom);
  const flyNonceRef = useRef(selectedAreaFlyNonce);

  useEffect(() => {
    onSelectAreaRef.current = onSelectArea;
    onSelectEqRef.current = onSelectEquipment;
    onSelectRoomRef.current = onSelectRoom;
    areasRef.current = db.areas;
    equipmentRef.current = db.equipment;
    canonicalRef.current = canonical;
    flyNonceRef.current = selectedAreaFlyNonce;
  }, [onSelectArea, onSelectEquipment, onSelectRoom, db.areas, db.equipment, canonical, selectedAreaFlyNonce]);

  useEffect(() => {
    if (webglFailed) return;
    const container = containerRef.current;
    if (!container) return;

    const probeCanvas = document.createElement('canvas');
    const { supported, isSoftwareGl } = detectSoftwareWebGL(probeCanvas);
    if (!supported) {
      queueMicrotask(() => setWebglFailed(true));
      return;
    }

    const width = container.clientWidth || 960;
    const height = container.clientHeight || 560;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: isSoftwareGl ? 'low-power' : 'high-performance',
      });
    } catch {
      queueMicrotask(() => setWebglFailed(true));
      return;
    }

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglFailed(true);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isSoftwareGl ? 1.5 : 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.96;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#E6E3DC');

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();

    const camera = new THREE.PerspectiveCamera(
      computeResponsiveFov(width / Math.max(1, height)),
      width / Math.max(1, height),
      0.15,
      220,
    );
    const overview = canonicalRef.current.cameraAnchors.OVERVIEW;
    camera.position.set(...overview.position);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.085;
    controls.maxPolarAngle = Math.PI / 2.12;
    controls.minPolarAngle = 0.14;
    controls.minDistance = 4.6;
    controls.maxDistance = 60;
    controls.target.set(...overview.target);
    const clampControlsTarget = () => {
      controls.target.x = Math.max(-18, Math.min(20, controls.target.x));
      controls.target.y = Math.max(0.0, Math.min(3.8, controls.target.y));
      controls.target.z = Math.max(-16, Math.min(14, controls.target.z));
    };
    controls.addEventListener('change', clampControlsTarget);
    controls.update();

    // Balanced warm daylight architectural lookdev lighting (highlights packed oak/travertine/rubber PBR maps)
    const hemi = new THREE.HemisphereLight('#FFFDF8', '#8D95A6', 0.62);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight('#FFF5DE', 1.38);
    sun.position.set(16, 26, 15);
    if (!isSoftwareGl) {
      sun.castShadow = true;
      sun.shadow.mapSize.set(2048, 2048);
      sun.shadow.camera.left = -20;
      sun.shadow.camera.right = 18;
      sun.shadow.camera.top = 18;
      sun.shadow.camera.bottom = -18;
      sun.shadow.bias = -0.0003;
      sun.shadow.normalBias = 0.025;
    }
    scene.add(sun);

    const rimFill = new THREE.DirectionalLight('#CBDDF7', 0.44);
    rimFill.position.set(-18, 12, -16);
    scene.add(rimFill);

    const receptionWarmLight = new THREE.PointLight('#FFE4B0', 2.4, 14);
    receptionWarmLight.position.set(-7.4, 2.3, -10.1);
    scene.add(receptionWarmLight);

    const barWarmLight = new THREE.PointLight('#FFDFA2', 2.3, 13);
    barWarmLight.position.set(5.4, 2.4, -12.0);
    scene.add(barWarmLight);

    const pilatesWarmLight = new THREE.PointLight('#FFE8C4', 2.2, 13);
    pilatesWarmLight.position.set(5.4, 2.6, 3.0);
    scene.add(pilatesWarmLight);

    const yogaWarmLight = new THREE.PointLight('#FFF0D4', 1.6, 12);
    yogaWarmLight.position.set(4.0, 2.5, -5.5);
    scene.add(yogaWarmLight);

    const danceWarmLight = new THREE.PointLight('#FFE6BE', 1.8, 12);
    danceWarmLight.position.set(-8.5, 2.6, 5.0);
    scene.add(danceWarmLight);

    const lockerWomenLight = new THREE.PointLight('#FFE6BC', 2.1, 13);
    lockerWomenLight.position.set(13.2, 2.4, -7.9);
    scene.add(lockerWomenLight);

    const lockerMenLight = new THREE.PointLight('#FFE6BC', 2.0, 13);
    lockerMenLight.position.set(13.2, 2.4, -1.3);
    scene.add(lockerMenLight);

    const saunaAmberLight = new THREE.PointLight('#FFB866', 2.8, 14);
    saunaAmberLight.position.set(14.0, 2.3, 4.8);
    scene.add(saunaAmberLight);

    sceneLightingRef.current = {
      scene,
      renderer,
      hemi,
      sun,
      rimFill,
      interiorLights: [
        receptionWarmLight,
        barWarmLight,
        pilatesWarmLight,
        yogaWarmLight,
        danceWarmLight,
        lockerWomenLight,
        lockerMenLight,
        saunaAmberLight,
      ],
    };

    const built = buildArchitecturalFacility(
      scene,
      canonicalRef.current,
      areasRef.current,
      equipmentRef.current,
      isSoftwareGl,
    );
    resourcesRef.current = built;

    let rafId = 0;
    let shaderLoopId = 0;
    let transitionRafId = 0;
    let renderRequested = false;
    let isIntersecting = true;
    const startMs = performance.now();
    const reduced = prefersReducedMotion();

    const renderFrame = () => {
      const elapsedSec = reduced ? 0 : (performance.now() - startMs) * 0.001;
      built.areaSurfaceMats.forEach((m) => {
        m.uniforms.uTime.value = elapsedSec;
      });
      built.areaRimMats.forEach((m) => {
        m.uniforms.uTime.value = elapsedSec;
      });
      built.stripeMats.forEach((m) => {
        m.uniforms.uTime.value = elapsedSec;
      });

      const dampingActive = controls.update();
      renderer.render(scene, camera);
      container.dataset.drawCalls = String(renderer.info.render.calls);
      container.dataset.triangles = String(renderer.info.render.triangles);
      return dampingActive;
    };

    const requestRender = () => {
      if (renderRequested) return;
      renderRequested = true;
      rafId = requestAnimationFrame(() => {
        renderRequested = false;
        const dampingActive = renderFrame();
        if (dampingActive) requestRender();
      });
    };

    // Finite-duration overlay transition (400ms crossfade, then stops)
    const triggerOverlayTransition = () => {
      if (transitionRafId) cancelAnimationFrame(transitionRafId);
      if (reduced) {
        built.areaSurfaceMats.forEach((m) => {
          m.uniforms.uTransition.value = 1;
        });
        requestRender();
        return;
      }
      const begin = performance.now();
      const dur = 400;
      const step = (now: number) => {
        const raw = Math.min(1, (now - begin) / dur);
        const eased = 1 - Math.pow(1 - raw, 3);
        built.areaSurfaceMats.forEach((m) => {
          m.uniforms.uTransition.value = eased;
        });
        requestRender();
        if (raw < 1) {
          transitionRafId = requestAnimationFrame(step);
        } else {
          transitionRafId = 0;
        }
      };
      transitionRafId = requestAnimationFrame(step);
    };

    // Bounded throttled shader pulse (~18fps) ONLY when an active highlight/hazard strip is visible AND viewer is visible
    let lastShaderTick = 0;
    const shaderTick = (now: number) => {
      if (reduced || document.hidden || !isIntersecting || !shaderActiveRef.current) {
        shaderLoopId = 0;
        return;
      }
      if (now - lastShaderTick >= 55) {
        lastShaderTick = now;
        requestRender();
      }
      shaderLoopId = requestAnimationFrame(shaderTick);
    };

    const ensureShaderLoop = () => {
      if (!reduced && !document.hidden && isIntersecting && shaderActiveRef.current && !shaderLoopId) {
        shaderLoopId = requestAnimationFrame(shaderTick);
      }
    };

    const onVisibilityChange = () => {
      if (document.hidden && shaderLoopId) {
        cancelAnimationFrame(shaderLoopId);
        shaderLoopId = 0;
      } else {
        ensureShaderLoop();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    let intObs: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== 'undefined') {
      intObs = new IntersectionObserver((entries) => {
        isIntersecting = entries.some((e) => e.isIntersecting);
        if (isIntersecting) {
          requestRender();
          ensureShaderLoop();
        } else if (shaderLoopId) {
          cancelAnimationFrame(shaderLoopId);
          shaderLoopId = 0;
        }
      });
      intObs.observe(container);
    }

    requestRenderRef.current = Object.assign(requestRender, {
      kickShader: ensureShaderLoop,
      triggerOverlayTransition,
    });
    controls.addEventListener('change', requestRender);

    const camCtrl = new SpatialCameraController(
      camera,
      controls,
      canonicalRef.current,
      requestRender,
      reduced,
    );
    camControllerRef.current = camCtrl;
    requestRender();

    const raycaster = new THREE.Raycaster();
    raycaster.layers.enableAll();
    const pointerDownPos = { x: 0, y: 0 };
    const onPointerDown = (e: PointerEvent) => {
      pointerDownPos.x = e.clientX;
      pointerDownPos.y = e.clientY;
    };
    const onPointerUp = (e: PointerEvent) => {
      const dist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
      if (dist > 6) return;
      const rect = renderer.domElement.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1,
      );
      raycaster.setFromCamera(ndc, camera);
      const hits = raycaster.intersectObjects(built.interactiveMeshes, false);
      if (hits.length > 0) {
        const hit = hits[0].object;
        const kind = hit.userData?.kind as string | undefined;
        if (kind === 'EQUIPMENT' && hit.userData.equipment) {
          const eq = hit.userData.equipment as EquipmentItem;
          soundEngine.play('ui.tap');
          onSelectEqRef.current(eq);
        } else if (kind === 'AREA' && hit.userData.area) {
          const area = hit.userData.area as TrainingArea;
          soundEngine.play('ui.tap');
          onSelectAreaRef.current(area);
          const nextPreset = areaIdToPreset(area.id);
          setManualPresetState({ preset: nextPreset, flyNonce: flyNonceRef.current });
          camCtrl.flyTo(nextPreset);
        } else if (kind === 'ROOM' && typeof hit.userData.roomId === 'string') {
          const roomId = hit.userData.roomId as string;
          soundEngine.play('ui.tap');
          onSelectRoomRef.current?.(roomId);
          const roomPreset: CameraPresetKey =
            roomId === 'room_reception'
              ? 'RECEPTION'
              : roomId === 'room_reception_bar'
                ? 'LOUNGE_BAR'
                : 'WELLNESS_SPA';
          setManualPresetState({ preset: roomPreset, flyNonce: flyNonceRef.current });
          camCtrl.flyTo(roomPreset);
        }
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    const resizeObs = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const nw = Math.max(300, entry.contentRect.width);
        const nh = Math.max(320, entry.contentRect.height);
        const nextAspect = nw / nh;
        camera.aspect = nextAspect;
        camera.fov = computeResponsiveFov(nextAspect);
        camera.updateProjectionMatrix();
        renderer.setSize(nw, nh);
        requestRender();
      }
    });
    resizeObs.observe(container);

    // Async Blender 5.3 GLB runtime hydration (WebP + Meshopt, with live progress pill)
    let isDisposed = false;
    const mountedGlbRoots: THREE.Object3D[] = [];
    mountedGlbRootsRef.current = mountedGlbRoots;
    const glbOwnedGeos: THREE.BufferGeometry[] = [];
    const shellAssetId = 'kinetiq-architectural-shell';
    const eqAssetIds = Array.from(new Set(canonicalRef.current.equipment.map((n) => n.assetId)));
    const totalAssets = 1 + eqAssetIds.length;
    const progressByAsset = new Map<string, number>();

    const updateProgress = (assetId: string, ratio: number) => {
      if (isDisposed) return;
      progressByAsset.set(assetId, Math.max(0, Math.min(1, ratio)));
      let sum = 0;
      progressByAsset.forEach((v) => {
        sum += v;
      });
      setGlbProgress(Math.min(99, Math.round((sum / totalAssets) * 100)));
    };

    const tuneGlbMaterialsForMode = (rootObj: THREE.Object3D, mode: 'daylight' | 'evening') => {
      rootObj.traverse((obj) => {
        if (!(obj as THREE.Mesh).isMesh) return;
        const mat = (obj as THREE.Mesh).material;
        const list = Array.isArray(mat) ? mat : [mat];
        list.forEach((m) => {
          if (!(m instanceof THREE.MeshStandardMaterial)) return;
          m.envMapIntensity = mode === 'evening' ? 0.42 : 0.85;
          if (m.emissive && m.emissive.getHex() !== 0x000000) {
            if (m.userData.baseEmissiveIntensity === undefined) {
              m.userData.baseEmissiveIntensity = m.emissiveIntensity || 1.0;
            }
            const base = Number(m.userData.baseEmissiveIntensity) || 1.0;
            m.emissiveIntensity = mode === 'evening' ? base * 1.85 : base;
          }
        });
      });
    };

    void (async () => {
      const shellTplPromise = loadFacilityGlbTemplate(
        getGlbUrlForAssetId(shellAssetId),
        (l, t) => updateProgress(shellAssetId, l / Math.max(1, t)),
      );
      const eqTplEntries = await Promise.all(
        eqAssetIds.map(async (id) => [
          id,
          await loadFacilityGlbTemplate(getGlbUrlForAssetId(id), (l, t) => updateProgress(id, l / Math.max(1, t))),
        ] as const),
      );
      const shellTpl = await shellTplPromise;
      if (isDisposed || !shellTpl) return;

      const eqTplMap = new Map<string, THREE.Group>();
      for (const [id, tpl] of eqTplEntries) {
        if (!tpl) return;
        eqTplMap.set(id, tpl);
      }

      const glbShell = cloneGlbTemplate(shellTpl, isSoftwareGl);
      tuneGlbMaterialsForMode(glbShell, lightingModeRef.current);
      scene.add(glbShell);
      mountedGlbRoots.push(glbShell);

      // Assemble all 28 positioned Blender equipment models and batch by PBR material
      const stagingEqGroup = new THREE.Group();
      stagingEqGroup.name = 'GlbEquipmentStaging';
      canonicalRef.current.equipment.forEach((node) => {
        const tpl = eqTplMap.get(node.assetId);
        if (!tpl) return;
        const placed = cloneGlbTemplate(tpl, isSoftwareGl);
        placed.position.set(node.x, 0.08, node.z);
        placed.rotation.y = node.rotY;
        stagingEqGroup.add(placed);
      });
      const batchedEquipment = mergeGlbHierarchyByMaterial(stagingEqGroup, isSoftwareGl);
      tuneGlbMaterialsForMode(batchedEquipment, lightingModeRef.current);
      batchedEquipment.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          glbOwnedGeos.push((obj as THREE.Mesh).geometry);
        }
      });
      scene.add(batchedEquipment);
      mountedGlbRoots.push(batchedEquipment);

      built.fallbackStaticGroup.visible = false;
      container.dataset.gltfHydrated = 'true';
      setGlbProgress(100);
      setGltfActive(true);
      requestRender();
    })();

    return () => {
      isDisposed = true;
      if (rafId) cancelAnimationFrame(rafId);
      if (shaderLoopId) cancelAnimationFrame(shaderLoopId);
      if (transitionRafId) cancelAnimationFrame(transitionRafId);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      intObs?.disconnect();
      resizeObs.disconnect();
      controls.removeEventListener('change', clampControlsTarget);
      controls.removeEventListener('change', requestRender);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      mountedGlbRoots.forEach((rootObj) => {
        rootObj.parent?.remove(rootObj);
      });
      glbOwnedGeos.forEach((g) => g.dispose());
      camCtrl.dispose();
      camControllerRef.current = null;
      resourcesRef.current = null;
      sceneLightingRef.current = null;
      controls.dispose();
      built.dispose();
      envTarget.dispose();
      pmremGenerator.dispose();
      renderer.dispose();
    };
  }, [structuralKey, webglFailed]);

  // Smooth architectural Daylight / Evening lighting toggle (including GLB emissive glow boost!)
  useEffect(() => {
    lightingModeRef.current = lightingMode;
    const rig = sceneLightingRef.current;
    if (!rig) return;
    if (lightingMode === 'evening') {
      rig.scene.background = new THREE.Color('#141824');
      rig.hemi.color.set('#5C73A6');
      rig.hemi.groundColor.set('#222026');
      rig.hemi.intensity = 0.42;
      rig.sun.color.set('#96B4F0');
      rig.sun.intensity = 0.48;
      rig.rimFill.color.set('#4D6699');
      rig.rimFill.intensity = 0.36;
      rig.renderer.toneMappingExposure = 1.08;
      rig.interiorLights.forEach((pt, idx) => {
        pt.intensity = idx === 7 ? 7.6 : 5.4;
        pt.distance = 17;
      });
    } else {
      rig.scene.background = new THREE.Color('#E6E3DC');
      rig.hemi.color.set('#FFFDF8');
      rig.hemi.groundColor.set('#8D95A6');
      rig.hemi.intensity = 0.62;
      rig.sun.color.set('#FFF5DE');
      rig.sun.intensity = 1.38;
      rig.rimFill.color.set('#CBDDF7');
      rig.rimFill.intensity = 0.44;
      rig.renderer.toneMappingExposure = 0.96;
      const daylightIntensities = [2.4, 2.3, 2.2, 1.6, 1.8, 2.1, 2.0, 2.8];
      rig.interiorLights.forEach((pt, idx) => {
        pt.intensity = daylightIntensities[idx] ?? 2.0;
        pt.distance = 13;
      });
    }
    mountedGlbRootsRef.current.forEach((rootObj) => {
      rootObj.traverse((obj) => {
        if (!(obj as THREE.Mesh).isMesh) return;
        const mat = (obj as THREE.Mesh).material;
        const list = Array.isArray(mat) ? mat : [mat];
        list.forEach((m) => {
          if (!(m instanceof THREE.MeshStandardMaterial)) return;
          m.envMapIntensity = lightingMode === 'evening' ? 0.42 : 0.85;
          if (m.emissive && m.emissive.getHex() !== 0x000000) {
            if (m.userData.baseEmissiveIntensity === undefined) {
              m.userData.baseEmissiveIntensity = m.emissiveIntensity || 1.0;
            }
            const base = Number(m.userData.baseEmissiveIntensity) || 1.0;
            m.emissiveIntensity = lightingMode === 'evening' ? base * 1.85 : base;
          }
        });
      });
    });
    requestRenderRef.current();
  }, [lightingMode, structuralKey, webglFailed]);

  // Incremental domain state -> GLSL uniforms & equipment indicator updates (zero scene teardown)
  useEffect(() => {
    const built = resourcesRef.current;
    if (!built) return;

    const byId = new Map(
      db.areas.map((a) => [a.id, computeSpatialAreaMetrics(db, a, overlayMode)]),
    );

    built.areaSurfaceMats.forEach((shaderMat, areaId) => {
      const m = byId.get(areaId);
      if (!m) return;
      // Preserve previous target color/mix before transitioning
      (shaderMat.uniforms.uPrevOverlayColor.value as THREE.Color).copy(
        shaderMat.uniforms.uOverlayColor.value as THREE.Color,
      );
      shaderMat.uniforms.uPrevOverlayMix.value = shaderMat.uniforms.uOverlayMix.value;

      (shaderMat.uniforms.uOverlayColor.value as THREE.Color).set(m.colorHex);
      shaderMat.uniforms.uOverlayMix.value = overlayMode === 'STANDARD' ? 0.0 : m.hasData ? 0.72 : 0.2;
      shaderMat.uniforms.uRatio.value = Math.min(1.5, m.ratioPercent / 100);
      shaderMat.uniforms.uOverCapacity.value = m.isOverCapacity ? 1.0 : 0.0;
      shaderMat.uniforms.uTransition.value = 0.0;
    });

    let hasActiveRim = false;
    built.areaRimMats.forEach((rimMat, areaId) => {
      const isSelected = areaId === selectedAreaId;
      rimMat.uniforms.uActive.value = isSelected ? 1.0 : 0.0;
      if (isSelected) hasActiveRim = true;
    });

    let hasMaintHazard = false;
    db.equipment.forEach((eq) => {
      const isMaint = eq.technicalStatus !== 'OPERATIONAL';
      if (isMaint) hasMaintHazard = true;

      const stripMat = built.eqStripMats.get(eq.id);
      if (stripMat) {
        const isSelectedEq = eq.id === selectedEquipmentId;
        stripMat.color.set(
          isSelectedEq
            ? '#FFD43B'
            : isMaint
              ? '#B42318'
              : eq.allocationStatus === 'RESERVED'
                ? '#F5B700'
                : '#15803D',
        );
        stripMat.emissive.set(isMaint ? '#B42318' : isSelectedEq ? '#F5B700' : '#000000');
        stripMat.emissiveIntensity = isMaint ? 0.45 : isSelectedEq ? 0.35 : 0;
      }

      const hazard = built.eqHazardPlanes.get(eq.id);
      if (hazard) hazard.visible = isMaint;
    });

    shaderActiveRef.current = hasActiveRim || hasMaintHazard;
    if (containerRef.current) {
      containerRef.current.dataset.overlayMode = overlayMode;
      containerRef.current.dataset.overlayActive = overlayMode !== 'STANDARD' ? 'true' : 'false';
      containerRef.current.dataset.selectedArea = selectedAreaId ?? '';
    }
    requestRenderRef.current.triggerOverlayTransition?.();
    requestRenderRef.current.kickShader?.();
  }, [db, overlayMode, selectedAreaId, selectedEquipmentId]);

  // Synchronize imperative Three.js camera flight when user clicks a zone pill in top toolbar
  useEffect(() => {
    if (!selectedAreaFlyNonce || !selectedAreaId) return;
    const preset = areaIdToPreset(selectedAreaId);
    if (containerRef.current) {
      containerRef.current.dataset.activePreset = preset;
    }
    camControllerRef.current?.flyTo(preset);
  }, [selectedAreaFlyNonce, selectedAreaId]);

  useEffect(() => {
    if (!cameraCmd) return;
    if (cameraCmd.preset) {
      if (containerRef.current) {
        containerRef.current.dataset.activePreset = cameraCmd.preset;
      }
      camControllerRef.current?.flyTo(cameraCmd.preset);
    } else if (cameraCmd.eqId && resourcesRef.current) {
      const eqRoot = resourcesRef.current.eqMeshes.get(cameraCmd.eqId);
      if (eqRoot) {
        const target = eqRoot.position.clone().add(new THREE.Vector3(0, 0.35, 0));
        camControllerRef.current?.focusPoint(target);
      }
    }
  }, [cameraCmd]);

  const applyCameraPreset = (preset: CameraPresetKey) => {
    soundEngine.play('ui.tap');
    setManualPresetState({ preset, flyNonce: selectedAreaFlyNonce });
    setCameraCmd((prev) => ({ preset, nonce: (prev?.nonce ?? 0) + 1 }));
    // Bidirectional sync: clicking an architectural amenity preset opens its Amenity Inspector!
    if (preset === 'RECEPTION') {
      onSelectRoom?.('room_reception');
      return;
    }
    if (preset === 'LOUNGE_BAR') {
      onSelectRoom?.('room_reception_bar');
      return;
    }
    if (preset === 'WELLNESS_SPA') {
      onSelectRoom?.('room_sauna_recovery');
      return;
    }
    if (preset === 'OVERVIEW' || preset === 'ISOMETRIC' || preset === 'TOP_DOWN') {
      onSelectRoom?.(null);
    }
    const anchor = canonical.cameraAnchors[preset];
    if (anchor?.areaId && anchor.areaId !== selectedAreaId) {
      const matchedArea = db.areas.find((a) => a.id === anchor.areaId);
      if (matchedArea) onSelectArea(matchedArea);
    }
  };

  const focusSelectedEquipment = () => {
    if (!selectedEquipmentId) return;
    setManualPresetState({ preset: null, flyNonce: selectedAreaFlyNonce });
    setCameraCmd((prev) => ({ eqId: selectedEquipmentId, nonce: (prev?.nonce ?? 0) + 1 }));
  };

  if (webglFailed) {
    return (
      <div className="h-[520px] rounded-[16px] border border-[#E2E4E8] bg-[#F7F8FA] p-6 flex flex-col items-center justify-center text-center space-y-3">
        <p className="font-display font-bold text-lg text-[#17181C]">
          {locale === 'vi'
            ? 'Trình duyệt không khả dụng WebGL 3D tăng tốc phần cứng'
            : 'WebGL 3D context unavailable on this device'}
        </p>
        <p className="text-sm text-[#686D76] max-w-md">
          {locale === 'vi'
            ? 'Chuyển sang Sơ đồ Kiến trúc 2D đồng bộ hình học để tiếp tục giám sát sức chứa và bảo trì thiết bị.'
            : 'Switch to the synchronized canonical 2D Blueprint for full interactive inspection.'}
        </p>
        <button
          type="button"
          onClick={onFallbackTo2D}
          className="h-10 px-5 rounded-[10px] bg-[#17181C] text-white text-sm font-semibold cursor-pointer"
        >
          {locale === 'vi' ? 'Mở Sơ đồ Kiến trúc 2D' : 'Open 2D Architectural Plan'}
        </button>
      </div>
    );
  }

  // Clean single-row architectural camera presets (5 training zones live exclusively in the top toolbar!)
  const cameraAnchorList: CanonicalCameraPresetKey[] = [
    'OVERVIEW',
    'ISOMETRIC',
    'TOP_DOWN',
    'RECEPTION',
    'LOUNGE_BAR',
    'WELLNESS_SPA',
  ];

  return (
    <div
      data-spatial-mode="3d"
      data-lighting-mode={lightingMode}
      className={`relative h-[560px] rounded-[16px] overflow-hidden border border-[#25272C] ${
        lightingMode === 'evening' ? 'bg-[#141824]' : 'bg-[#EAECEF]'
      }`}
    >
      <div ref={containerRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

      {/* Minimal Corner Telemetry Pill + HD GLB Hydration Status */}
      <div className="hidden sm:block absolute top-3.5 left-3.5 bg-[#17181C]/90 backdrop-blur-sm text-white px-3.5 py-2 rounded-[10px] border border-[#25272C] pointer-events-none">
        <div className="flex items-center gap-2">
          <p className="font-mono-tabular text-[10px] tracking-wider text-[#FFD43B]">
            {locale === 'vi'
              ? 'KINETIQ STUDIO 3D · 1.180 m² FLAGSHIP'
              : 'KINETIQ STUDIO 3D · 1,180 m² FLAGSHIP'}
          </p>
          {!gltfActive && (
            <span className="font-mono-tabular text-[9.5px] px-1.5 py-0.5 rounded bg-[#25272C] text-[#E4E6EB]">
              {locale === 'vi' ? `HD ${glbProgress}%` : `HD ${glbProgress}%`}
            </span>
          )}
        </div>
        <p className="text-xs text-[#E4E6EB] mt-0.5">
          {locale === 'vi'
            ? 'Kéo xoay · Cuộn thu phóng · Nhấn phòng để xem chi tiết'
            : 'Drag to orbit · Scroll to zoom · Click any room to inspect'}
        </p>
      </div>

      {/* Daylight / Evening Architectural Lighting Mood Toggle */}
      <div className="absolute top-3.5 right-3.5 inline-flex items-center gap-1 rounded-[10px] border border-[#25272C] bg-[#17181C]/92 backdrop-blur-sm p-1 text-white shadow-md">
        <button
          type="button"
          aria-pressed={lightingMode === 'daylight'}
          onClick={() => setLightingMode('daylight')}
          className={`h-7 px-2.5 rounded-[7px] text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
            lightingMode === 'daylight'
              ? 'bg-[#FFD43B] text-[#17181C]'
              : 'text-[#E4E6EB] hover:bg-[#25272C]'
          }`}
        >
          <Sun className="w-3.5 h-3.5" />
          <span>{locale === 'vi' ? 'Ban ngày' : 'Daylight'}</span>
        </button>
        <button
          type="button"
          aria-pressed={lightingMode === 'evening'}
          onClick={() => setLightingMode('evening')}
          className={`h-7 px-2.5 rounded-[7px] text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
            lightingMode === 'evening'
              ? 'bg-[#FFD43B] text-[#17181C]'
              : 'text-[#E4E6EB] hover:bg-[#25272C]'
          }`}
        >
          <Moon className="w-3.5 h-3.5" />
          <span>{locale === 'vi' ? 'Buổi tối' : 'Evening'}</span>
        </button>
      </div>

      {/* Dedicated 3D Camera Preset Dock (Zero Duplicates with Top Toolbar) */}
      <div className="absolute bottom-3.5 left-3.5 right-3.5 flex items-end justify-between gap-2 pointer-events-none">
        <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 bg-[#17181C]/94 backdrop-blur-sm border border-[#25272C] rounded-[12px] p-1.5 text-white shadow-lg">
          <button
            type="button"
            aria-expanded={dockOpen}
            onClick={() => setDockOpen((v) => !v)}
            aria-label={locale === 'vi' ? 'Góc nhìn Camera 3D' : 'Toggle 3D Camera Presets'}
            className="h-8 px-2.5 rounded-[8px] text-xs font-semibold inline-flex items-center gap-1.5 bg-[#25272C] hover:bg-[#31343B] cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#FFD43B]" />
            <span className="hidden sm:inline">{locale === 'vi' ? 'Góc máy' : 'Camera'}</span>
          </button>

          {dockOpen &&
            cameraAnchorList.map((key) => {
              const anchor = canonical.cameraAnchors[key];
              const active = presetView === key;
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => applyCameraPreset(key)}
                  className={`h-8 px-2.5 rounded-[8px] text-xs font-medium cursor-pointer transition-colors ${
                    active ? 'bg-[#FFD43B] text-[#17181C] font-semibold' : 'hover:bg-[#25272C] text-[#E4E6EB]'
                  }`}
                >
                  {locale === 'vi' ? anchor.labelVi : anchor.labelEn}
                </button>
              );
            })}

          {selectedEquipmentId && (
            <button
              type="button"
              onClick={focusSelectedEquipment}
              className="h-8 px-2.5 rounded-[8px] text-xs font-semibold inline-flex items-center gap-1 bg-[#25272C] hover:bg-[#31343B] text-[#FFD43B] border border-[#FFD43B]/35 cursor-pointer"
            >
              <Crosshair className="w-3.5 h-3.5" />
              <span>{locale === 'vi' ? 'Zoom thiết bị' : 'Focus Unit'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => applyCameraPreset('OVERVIEW')}
            aria-label={locale === 'vi' ? 'Đặt lại góc nhìn Toàn cảnh' : 'Reset camera to Overview'}
            title={locale === 'vi' ? 'Đặt lại góc nhìn Toàn cảnh' : 'Reset camera to Overview'}
            className="h-8 px-2 rounded-[8px] hover:bg-[#25272C] text-[#E4E6EB] inline-flex items-center cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
