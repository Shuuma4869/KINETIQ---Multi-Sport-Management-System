import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Eye, Layers, Maximize2, Minimize2, RotateCcw, SlidersHorizontal } from 'lucide-react';
import { computeSpatialAreaMetrics, SpatialOverlayMode } from '../../domains/reporting/spatialAnalytics';
import { EquipmentItem, Locale, TrainingArea } from '../../domains/shared/types';
import { useKinetiqStore } from '../../shared/api/clientStore';

interface ThreeFacilitySceneProps {
  selectedAreaId: string | null;
  selectedEquipmentId: string | null;
  onSelectArea: (area: TrainingArea) => void;
  onSelectEquipment: (eq: EquipmentItem) => void;
  showHeatmap: boolean;
  overlayMode: SpatialOverlayMode;
  onToggleHeatmap: () => void;
  onFallbackTo2D: () => void;
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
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

export const ThreeFacilityScene: React.FC<ThreeFacilitySceneProps> = ({
  selectedAreaId,
  selectedEquipmentId,
  onSelectArea,
  onSelectEquipment,
  showHeatmap,
  overlayMode,
  onToggleHeatmap,
  onFallbackTo2D,
  isFullscreen = false,
  onToggleFullscreen,
  locale,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const { db } = useKinetiqStore();
  const [webglFailed, setWebglFailed] = useState<boolean>(() => {
    if (typeof document === 'undefined') return false;
    return !detectSoftwareWebGL(document.createElement('canvas')).supported;
  });
  const [dockOpen, setDockOpen] = useState(true);
  const [presetView, setPresetView] = useState<'OVERVIEW' | 'PILATES' | 'GYM'>('OVERVIEW');

  const controlsRef = useRef<OrbitControls | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const requestRenderRef = useRef<() => void>(() => {});
  const areaMeshesRef = useRef<Map<string, THREE.Mesh>>(new Map());
  const eqMeshesRef = useRef<Map<string, THREE.Mesh>>(new Map());

  const onSelectAreaRef = useRef(onSelectArea);
  const onSelectEqRef = useRef(onSelectEquipment);
  useEffect(() => {
    onSelectAreaRef.current = onSelectArea;
    onSelectEqRef.current = onSelectEquipment;
  }, [onSelectArea, onSelectEquipment]);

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
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.shadowMap.enabled = !isSoftwareGl;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#EEF0F4');

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 200);
    camera.position.set(22, 20, 26);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI / 2.15;
    controls.minDistance = 7;
    controls.maxDistance = 52;
    controls.target.set(0, 0.5, 0);
    controls.update();
    controlsRef.current = controls;

    // Architectural Daylight Studio Lighting
    const hemi = new THREE.HemisphereLight('#FFFFFF', '#D2D5DC', 1.15);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight('#FFF7E0', 1.65);
    sun.position.set(16, 28, 14);
    if (!isSoftwareGl) {
      sun.castShadow = true;
      sun.shadow.mapSize.set(1024, 1024);
    }
    scene.add(sun);

    const geometries: THREE.BufferGeometry[] = [];
    const materials: THREE.Material[] = [];

    // Main Slab Floor (~850 m² scale)
    const baseGeo = new THREE.BoxGeometry(36, 0.4, 24);
    const baseMat = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      roughness: 0.78,
      metalness: 0.04,
    });
    geometries.push(baseGeo);
    materials.push(baseMat);
    const baseMesh = new THREE.Mesh(baseGeo, baseMat);
    baseMesh.position.set(0, -0.22, 0);
    baseMesh.receiveShadow = true;
    scene.add(baseMesh);

    // Subtle Grid Helper
    const grid = new THREE.GridHelper(36, 36, '#D2D5DC', '#E2E4E8');
    grid.position.y = 0.01;
    scene.add(grid);

    // Reception Spine & Portal Entry Arch
    const spineGeo = new THREE.BoxGeometry(34, 1.0, 1.4);
    const spineMat = new THREE.MeshStandardMaterial({
      color: '#17181C',
      roughness: 0.42,
      metalness: 0.2,
    });
    geometries.push(spineGeo);
    materials.push(spineMat);
    const spineMesh = new THREE.Mesh(spineGeo, spineMat);
    spineMesh.position.set(0, 0.5, -10.0);
    scene.add(spineMesh);

    const solarBeaconGeo = new THREE.BoxGeometry(8.5, 0.22, 0.32);
    const solarBeaconMat = new THREE.MeshStandardMaterial({
      color: '#FFD43B',
      emissive: '#F5B700',
      emissiveIntensity: 0.25,
      roughness: 0.3,
    });
    geometries.push(solarBeaconGeo);
    materials.push(solarBeaconMat);
    const beaconMesh = new THREE.Mesh(solarBeaconGeo, solarBeaconMat);
    beaconMesh.position.set(-10, 1.08, -10.0);
    scene.add(beaconMesh);

    // Architectural Glass Divider Material
    const glassMat = new THREE.MeshStandardMaterial({
      color: '#DCE4EE',
      roughness: 0.15,
      metalness: 0.1,
      transparent: true,
      opacity: 0.34,
    });
    materials.push(glassMat);

    // 5 Architectural Zone Pads + Glass Studio Partitions
    const interactiveMeshes: THREE.Object3D[] = [];
    areaMeshesRef.current.clear();
    eqMeshesRef.current.clear();

    db.areas.forEach((area) => {
      const { x, z, w, d } = area.spatial3D;
      const padGeo = new THREE.BoxGeometry(w, 0.16, d);
      const padMat = new THREE.MeshStandardMaterial({
        color: '#F7F8FA',
        roughness: 0.65,
        metalness: 0.05,
      });
      geometries.push(padGeo);
      materials.push(padMat);

      const pad = new THREE.Mesh(padGeo, padMat);
      pad.position.set(x, 0.08, z);
      pad.receiveShadow = true;
      pad.userData = { kind: 'AREA', area };
      scene.add(pad);
      interactiveMeshes.push(pad);
      areaMeshesRef.current.set(area.id, pad);

      // Rear Graphite Spine Wall
      const wallGeo = new THREE.BoxGeometry(w, 1.5, 0.14);
      const wallMat = new THREE.MeshStandardMaterial({
        color: '#25272C',
        roughness: 0.5,
        metalness: 0.15,
      });
      geometries.push(wallGeo);
      materials.push(wallMat);
      const backWall = new THREE.Mesh(wallGeo, wallMat);
      backWall.position.set(x, 0.75, z - d / 2);
      scene.add(backWall);

      // Glass studio side partition for enclosed studios (Yoga / Pilates / Dance)
      if (area.exclusiveForGroupClass) {
        const sideGlassGeo = new THREE.BoxGeometry(0.08, 1.65, d);
        geometries.push(sideGlassGeo);
        const sideGlass = new THREE.Mesh(sideGlassGeo, glassMat);
        sideGlass.position.set(x - w / 2, 0.9, z);
        scene.add(sideGlass);
      }

      const accentGeo = new THREE.BoxGeometry(w, 0.1, 0.18);
      const accentMat = new THREE.MeshStandardMaterial({
        color: '#858A93',
        roughness: 0.4,
      });
      geometries.push(accentGeo);
      materials.push(accentMat);
      const accentWall = new THREE.Mesh(accentGeo, accentMat);
      accentWall.position.set(x, 1.56, z - d / 2);
      scene.add(accentWall);
    });

    // Shared detailed procedural equipment parts
    const reformerFrameGeo = new THREE.BoxGeometry(0.9, 0.24, 2.0);
    const reformerCarriageGeo = new THREE.BoxGeometry(0.72, 0.14, 0.95);
    const rackPostGeo = new THREE.BoxGeometry(0.12, 1.75, 0.12);
    const rackBarGeo = new THREE.CylinderGeometry(0.035, 0.035, 1.45, 10);
    const defaultEqGeo = new THREE.BoxGeometry(0.92, 0.55, 1.45);
    const woodRailMat = new THREE.MeshStandardMaterial({ color: '#B58B61', roughness: 0.55, metalness: 0.05 });
    const steelMat = new THREE.MeshStandardMaterial({ color: '#25272C', roughness: 0.35, metalness: 0.6 });
    geometries.push(reformerFrameGeo, reformerCarriageGeo, rackPostGeo, rackBarGeo, defaultEqGeo);
    materials.push(woodRailMat, steelMat);

    db.equipment.forEach((eq) => {
      const isReformer = eq.equipmentType === 'PILATES_REFORMER';
      const isRack = eq.equipmentType === 'SQUAT_RACK' || eq.equipmentType === 'PT_CAGE';
      const isMaint = eq.technicalStatus !== 'OPERATIONAL';

      const primaryMat = new THREE.MeshStandardMaterial({
        color: isMaint ? '#B42318' : isReformer ? '#17181C' : '#3A3E46',
        roughness: 0.42,
        metalness: 0.25,
      });
      materials.push(primaryMat);

      let hitTarget: THREE.Mesh;
      if (isReformer) {
        // Recognizable Pilates Reformer: wood rail frame + sliding dark carriage + status spring bar
        const baseFrame = new THREE.Mesh(reformerFrameGeo, woodRailMat);
        baseFrame.position.set(eq.spatialPos.x, 0.22, eq.spatialPos.z);
        if (eq.spatialPos.rotY) baseFrame.rotation.y = eq.spatialPos.rotY;
        baseFrame.castShadow = !isSoftwareGl;
        scene.add(baseFrame);

        const carriage = new THREE.Mesh(reformerCarriageGeo, primaryMat);
        carriage.position.set(0, 0.18, -0.1);
        carriage.castShadow = !isSoftwareGl;
        carriage.userData = { kind: 'EQUIPMENT', equipment: eq };
        baseFrame.add(carriage);
        hitTarget = carriage;
      } else if (isRack) {
        // Recognizable Squat / Power Rack: 2 upright posts + barbell
        const padBase = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.1, 1.15), primaryMat);
        geometries.push(padBase.geometry);
        padBase.position.set(eq.spatialPos.x, 0.16, eq.spatialPos.z);
        padBase.userData = { kind: 'EQUIPMENT', equipment: eq };
        scene.add(padBase);

        [-0.5, 0.5].forEach((ox) => {
          const post = new THREE.Mesh(rackPostGeo, steelMat);
          post.position.set(ox, 0.88, -0.32);
          padBase.add(post);
        });
        const bar = new THREE.Mesh(rackBarGeo, primaryMat);
        bar.rotation.z = Math.PI / 2;
        bar.position.set(0, 1.35, -0.2);
        padBase.add(bar);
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
      eqMeshesRef.current.set(eq.id, hitTarget);

      // Status strip on top of each station
      const stripGeo = new THREE.BoxGeometry(0.68, 0.08, 0.18);
      const stripMat = new THREE.MeshStandardMaterial({
        color: isMaint ? '#B42318' : eq.allocationStatus === 'RESERVED' ? '#F5B700' : '#15803D',
        emissive: isMaint ? '#B42318' : '#000000',
        emissiveIntensity: isMaint ? 0.35 : 0,
      });
      geometries.push(stripGeo);
      materials.push(stripMat);
      const strip = new THREE.Mesh(stripGeo, stripMat);
      strip.position.set(0, isRack ? 1.72 : 0.15, 0.25);
      hitTarget.add(strip);
    });

    // Demand-driven render loop with damping settling
    let rafId = 0;
    let renderRequested = false;
    const requestRender = () => {
      if (renderRequested) return;
      renderRequested = true;
      rafId = requestAnimationFrame(() => {
        renderRequested = false;
        const dampingActive = controls.update();
        renderer.render(scene, camera);
        if (dampingActive) requestRender();
      });
    };
    requestRenderRef.current = requestRender;
    controls.addEventListener('change', requestRender);
    requestRender();

    // Raycasting on pointer click (ignore drag gestures)
    const raycaster = new THREE.Raycaster();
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
      const hits = raycaster.intersectObjects(interactiveMeshes, false);
      if (hits.length > 0) {
        const hitData = hits[0].object.userData;
        if (hitData.kind === 'EQUIPMENT') {
          onSelectEqRef.current(hitData.equipment);
        } else if (hitData.kind === 'AREA') {
          onSelectAreaRef.current(hitData.area);
        }
      }
    };
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || 960;
      const h = container.clientHeight || 560;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    };
    window.addEventListener('resize', handleResize);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(handleResize) : null;
    ro?.observe(container);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
      ro?.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      controls.removeEventListener('change', requestRender);
      controls.dispose();
      envTarget.dispose();
      pmremGenerator.dispose();
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      renderer.dispose();
    };
  }, [db.areas, db.equipment, webglFailed]);

  // Synchronize visual selection & SHARED spatial analytics overlay (AUD-31 & AUD-32 — zero hard-coding!)
  useEffect(() => {
    areaMeshesRef.current.forEach((mesh, areaId) => {
      const mat = mesh.material as THREE.MeshStandardMaterial;
      const area = db.areas.find((a) => a.id === areaId);
      if (areaId === selectedAreaId) {
        mat.color.set('#FFF4D5');
      } else if (showHeatmap && area) {
        const metric = computeSpatialAreaMetrics(db, area, overlayMode);
        mat.color.set(metric.colorHex);
      } else {
        mat.color.set('#F7F8FA');
      }
    });

    eqMeshesRef.current.forEach((mesh, eqId) => {
      const mat = mesh.material as THREE.MeshStandardMaterial;
      const eq = db.equipment.find((e) => e.id === eqId);
      if (!eq) return;
      if (eqId === selectedEquipmentId) {
        mat.color.set('#FFD43B');
      } else if (eq.technicalStatus !== 'OPERATIONAL') {
        mat.color.set('#B42318');
      } else if (eq.equipmentType === 'PILATES_REFORMER') {
        mat.color.set('#17181C');
      } else {
        mat.color.set('#3A3E46');
      }
    });

    requestRenderRef.current();
  }, [selectedAreaId, selectedEquipmentId, showHeatmap, overlayMode, db]);

  const applyCameraPreset = (preset: 'OVERVIEW' | 'PILATES' | 'GYM') => {
    setPresetView(preset);
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    if (!cam || !ctrl) return;
    if (preset === 'OVERVIEW') {
      cam.position.set(22, 20, 26);
      ctrl.target.set(0, 0.5, 0);
    } else if (preset === 'PILATES') {
      cam.position.set(16, 11, 13);
      ctrl.target.set(4, 0.5, 3);
    } else {
      cam.position.set(-15, 11, 13);
      ctrl.target.set(-7.5, 0.5, 0);
    }
    ctrl.update();
    requestRenderRef.current();
  };

  if (webglFailed) {
    return (
      <div className="bg-white border border-[#E2E4E8] rounded-[16px] p-10 text-center space-y-4">
        <p className="text-base font-semibold text-[#17181C]">
          {locale === 'vi'
            ? 'Trình duyệt hiện chưa hỗ trợ WebGL 3D. Đang sẵn sàng chế độ Mặt bằng 2D.'
            : 'WebGL 3D context is unavailable on this browser. Switch to the interactive 2D floorplan.'}
        </p>
        <button
          type="button"
          onClick={onFallbackTo2D}
          className="px-5 py-2.5 rounded-[10px] bg-[#FFD43B] text-[#17181C] text-sm font-semibold cursor-pointer"
        >
          {locale === 'vi' ? 'Chuyển sang Sơ đồ 2D' : 'Open 2D Floorplan'}
        </button>
      </div>
    );
  }

  return (
    <div className="relative rounded-[16px] overflow-hidden border border-[#E2E4E8] bg-[#EEF0F4]">
      {/* Expanded WebGL Canvas Container */}
      <div
        ref={containerRef}
        className={`w-full cursor-grab active:cursor-grabbing ${
          isFullscreen ? 'h-[78vh] min-h-[540px]' : 'h-[480px] sm:h-[580px] xl:h-[640px]'
        }`}
        aria-label={locale === 'vi' ? 'Mô hình 3D trung tâm KINETIQ' : 'KINETIQ 3D Facility Scene'}
      />

      {/* Minimal Top-Left Static Orientation Label */}
      <div className="absolute top-3.5 left-3.5 bg-[#17181C] text-white px-3.5 py-2 rounded-[10px] border border-[#25272C] pointer-events-none">
        <p className="font-mono-tabular text-xs font-semibold text-[#FFD43B]">
          KINETIQ 3D DIGITAL TWIN · ~850 m²
        </p>
        <p className="text-[11px] text-[#C4C8D0]">
          {locale === 'vi'
            ? 'Kéo để xoay · Cuộn để phóng to · Nhấp vùng hoặc thiết bị'
            : 'Drag to orbit · Scroll to zoom · Click zones or equipment stations'}
        </p>
      </div>

      {/* Collapsible Bottom Control Dock */}
      <div className="absolute bottom-3.5 left-3.5 right-3.5 flex items-end justify-between gap-2 pointer-events-none">
        <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 bg-[#17181C] border border-[#25272C] rounded-[12px] p-2 text-white">
          <button
            type="button"
            onClick={() => setDockOpen((v) => !v)}
            className="h-8 px-3 rounded-[8px] bg-[#25272C] hover:bg-[#34373F] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#FFD43B]" />
            <span>{locale === 'vi' ? 'Góc nhìn 3D' : '3D Controls'}</span>
          </button>

          {dockOpen && (
            <>
              <button
                type="button"
                onClick={() => applyCameraPreset('OVERVIEW')}
                className={`h-8 px-3 rounded-[8px] text-xs font-medium cursor-pointer ${
                  presetView === 'OVERVIEW' ? 'bg-[#FFD43B] text-[#17181C]' : 'hover:bg-[#25272C]'
                }`}
              >
                {locale === 'vi' ? 'Toàn cảnh' : 'Overview'}
              </button>
              <button
                type="button"
                onClick={() => applyCameraPreset('PILATES')}
                className={`h-8 px-3 rounded-[8px] text-xs font-medium cursor-pointer ${
                  presetView === 'PILATES' ? 'bg-[#FFD43B] text-[#17181C]' : 'hover:bg-[#25272C]'
                }`}
              >
                Pilates Reformer
              </button>
              <button
                type="button"
                onClick={() => applyCameraPreset('GYM')}
                className={`h-8 px-3 rounded-[8px] text-xs font-medium cursor-pointer ${
                  presetView === 'GYM' ? 'bg-[#FFD43B] text-[#17181C]' : 'hover:bg-[#25272C]'
                }`}
              >
                Gym &amp; PT
              </button>
              <button
                type="button"
                onClick={onToggleHeatmap}
                className={`h-8 px-3 rounded-[8px] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                  showHeatmap ? 'bg-[#FFD43B] text-[#17181C]' : 'hover:bg-[#25272C]'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>{locale === 'vi' ? 'Lớp phủ dữ liệu' : 'Data Overlay'}</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => applyCameraPreset('OVERVIEW')}
            title={locale === 'vi' ? 'Đặt lại góc nhìn' : 'Reset camera'}
            className="h-8 px-2.5 rounded-[8px] hover:bg-[#25272C] text-xs inline-flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>

          {onToggleFullscreen && (
            <button
              type="button"
              onClick={onToggleFullscreen}
              title={isFullscreen ? (locale === 'vi' ? 'Thu nhỏ' : 'Exit fullscreen') : (locale === 'vi' ? 'Toàn màn hình' : 'Fullscreen')}
              className="h-8 px-2.5 rounded-[8px] hover:bg-[#25272C] text-xs inline-flex items-center gap-1 cursor-pointer"
            >
              {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </button>
          )}

          <button
            type="button"
            onClick={onFallbackTo2D}
            className="h-8 px-3 rounded-[8px] bg-white text-[#17181C] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>2D</span>
          </button>
        </div>
      </div>
    </div>
  );
};
