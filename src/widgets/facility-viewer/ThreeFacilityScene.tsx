import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Eye, Layers, RotateCcw, SlidersHorizontal } from 'lucide-react';
import { EquipmentItem, Locale, TrainingArea } from '../../domains/shared/types';
import { useKinetiqStore } from '../../shared/api/clientStore';

interface ThreeFacilitySceneProps {
  selectedAreaId: string | null;
  selectedEquipmentId: string | null;
  onSelectArea: (area: TrainingArea) => void;
  onSelectEquipment: (eq: EquipmentItem) => void;
  showHeatmap: boolean;
  onToggleHeatmap: () => void;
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

export const ThreeFacilityScene: React.FC<ThreeFacilitySceneProps> = ({
  selectedAreaId,
  selectedEquipmentId,
  onSelectArea,
  onSelectEquipment,
  showHeatmap,
  onToggleHeatmap,
  onFallbackTo2D,
  locale,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const { db } = useKinetiqStore();
  const [webglFailed, setWebglFailed] = useState(false);
  const [dockOpen, setDockOpen] = useState(false);
  const [presetView, setPresetView] = useState<'OVERVIEW' | 'PILATES' | 'GYM'>('OVERVIEW');

  const controlsRef = useRef<OrbitControls | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const requestRenderRef = useRef<() => void>(() => {});
  const areaMeshesRef = useRef<Map<string, THREE.Mesh>>(new Map());
  const eqMeshesRef = useRef<Map<string, THREE.Mesh>>(new Map());

  const onSelectAreaRef = useRef(onSelectArea);
  const onSelectEqRef = useRef(onSelectEquipment);
  onSelectAreaRef.current = onSelectArea;
  onSelectEqRef.current = onSelectEquipment;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const probeCanvas = document.createElement('canvas');
    const { supported, isSoftwareGl } = detectSoftwareWebGL(probeCanvas);
    if (!supported) {
      setWebglFailed(true);
      return;
    }

    const width = container.clientWidth || 880;
    const height = container.clientHeight || 480;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: isSoftwareGl ? 'low-power' : 'high-performance',
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isSoftwareGl ? 1.5 : 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = !isSoftwareGl;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#F0F1F3');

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
    controls.minDistance = 8;
    controls.maxDistance = 48;
    controls.target.set(0, 0.5, 0);
    controls.update();
    controlsRef.current = controls;

    // Architectural Daylight Studio Lighting
    const hemi = new THREE.HemisphereLight('#FFFFFF', '#D2D5DC', 1.1);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight('#FFF7E0', 1.6);
    sun.position.set(16, 26, 12);
    if (!isSoftwareGl) {
      sun.castShadow = true;
      sun.shadow.mapSize.set(1024, 1024);
    }
    scene.add(sun);

    const geometries: THREE.BufferGeometry[] = [];
    const materials: THREE.Material[] = [];

    // Main Slab Floor (~850 m² scale)
    const baseGeo = new THREE.BoxGeometry(34, 0.4, 22);
    const baseMat = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      roughness: 0.78,
      metalness: 0.05,
    });
    geometries.push(baseGeo);
    materials.push(baseMat);
    const baseMesh = new THREE.Mesh(baseGeo, baseMat);
    baseMesh.position.set(0, -0.22, 0);
    baseMesh.receiveShadow = true;
    scene.add(baseMesh);

    // Subtle Grid Helper
    const grid = new THREE.GridHelper(34, 34, '#D2D5DC', '#E2E4E8');
    grid.position.y = 0.01;
    scene.add(grid);

    // Dark Reception Spine
    const spineGeo = new THREE.BoxGeometry(32, 0.9, 1.4);
    const spineMat = new THREE.MeshStandardMaterial({
      color: '#17181C',
      roughness: 0.45,
      metalness: 0.2,
    });
    geometries.push(spineGeo);
    materials.push(spineMat);
    const spineMesh = new THREE.Mesh(spineGeo, spineMat);
    spineMesh.position.set(0, 0.45, -9.2);
    scene.add(spineMesh);

    const solarBeaconGeo = new THREE.BoxGeometry(8, 0.2, 0.3);
    const solarBeaconMat = new THREE.MeshStandardMaterial({
      color: '#FFD43B',
      emissive: '#F5B700',
      emissiveIntensity: 0.25,
      roughness: 0.3,
    });
    geometries.push(solarBeaconGeo);
    materials.push(solarBeaconMat);
    const beaconMesh = new THREE.Mesh(solarBeaconGeo, solarBeaconMat);
    beaconMesh.position.set(-10, 0.98, -9.2);
    scene.add(beaconMesh);

    // 5 Architectural Zone Pads + Perimeter Partition Walls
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

      // Clean low architectural glass/graphite rim
      const wallGeo = new THREE.BoxGeometry(w, 1.5, 0.12);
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

      const accentGeo = new THREE.BoxGeometry(w, 0.1, 0.16);
      const accentMat = new THREE.MeshStandardMaterial({
        color: area.id === 'area_pilates' ? '#FFD43B' : '#858A93',
        roughness: 0.4,
      });
      geometries.push(accentGeo);
      materials.push(accentMat);
      const accentWall = new THREE.Mesh(accentGeo, accentMat);
      accentWall.position.set(x, 1.55, z - d / 2);
      scene.add(accentWall);
    });

    // Render Equipment Units inside Zones (Reformer carriages, squat racks, cardio, mats)
    const eqGeoDefault = new THREE.BoxGeometry(0.95, 0.42, 1.75);
    const eqGeoRack = new THREE.BoxGeometry(1.15, 1.45, 1.05);
    geometries.push(eqGeoDefault, eqGeoRack);

    db.equipment.forEach((eq) => {
      const isReformer = eq.equipmentType === 'PILATES_REFORMER';
      const isRack = eq.equipmentType === 'SQUAT_RACK' || eq.equipmentType === 'PT_CAGE';
      const isMaint = eq.technicalStatus !== 'OPERATIONAL';

      const mat = new THREE.MeshStandardMaterial({
        color: isMaint ? '#B42318' : isReformer ? '#17181C' : '#3A3E46',
        roughness: 0.42,
        metalness: 0.25,
      });
      materials.push(mat);

      const geo = isRack ? eqGeoRack : eqGeoDefault;
      const mesh = new THREE.Mesh(geo, mat);
      const yPos = isRack ? 0.85 : 0.38;
      mesh.position.set(eq.spatialPos.x, yPos, eq.spatialPos.z);
      if (eq.spatialPos.rotY) mesh.rotation.y = eq.spatialPos.rotY;
      mesh.castShadow = !isSoftwareGl;
      mesh.userData = { kind: 'EQUIPMENT', equipment: eq };
      scene.add(mesh);
      interactiveMeshes.push(mesh);
      eqMeshesRef.current.set(eq.id, mesh);

      // Status strip on top of each station
      const stripGeo = new THREE.BoxGeometry(0.7, 0.08, 0.22);
      const stripMat = new THREE.MeshStandardMaterial({
        color: isMaint ? '#B42318' : eq.allocationStatus === 'RESERVED' ? '#F5B700' : '#15803D',
        emissive: isMaint ? '#B42318' : '#000000',
        emissiveIntensity: isMaint ? 0.35 : 0,
      });
      geometries.push(stripGeo);
      materials.push(stripMat);
      const strip = new THREE.Mesh(stripGeo, stripMat);
      strip.position.set(0, isRack ? 0.78 : 0.26, 0);
      mesh.add(strip);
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

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || 880;
      const h = container.clientHeight || 480;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    };
    window.addEventListener('resize', onResize);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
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
  }, [db.areas, db.equipment]);

  // Synchronize visual selection & occupancy heatmap highlight without rebuilding WebGL context
  useEffect(() => {
    areaMeshesRef.current.forEach((mesh, areaId) => {
      const mat = mesh.material as THREE.MeshStandardMaterial;
      if (areaId === selectedAreaId) {
        mat.color.set('#FFF4D5');
      } else if (showHeatmap) {
        mat.color.set(areaId === 'area_pilates' ? '#FFE899' : '#F7F8FA');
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
  }, [selectedAreaId, selectedEquipmentId, showHeatmap, db.equipment]);

  const applyCameraPreset = (preset: 'OVERVIEW' | 'PILATES' | 'GYM') => {
    setPresetView(preset);
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    if (!cam || !ctrl) return;
    if (preset === 'OVERVIEW') {
      cam.position.set(22, 20, 26);
      ctrl.target.set(0, 0.5, 0);
    } else if (preset === 'PILATES') {
      cam.position.set(16, 10, 12);
      ctrl.target.set(9, 0.5, 3);
    } else {
      cam.position.set(-14, 11, 14);
      ctrl.target.set(-9, 0.5, 1);
    }
    ctrl.update();
    requestRenderRef.current();
  };

  if (webglFailed) {
    return (
      <div className="bg-white border border-[#E2E4E8] rounded-[14px] p-8 text-center space-y-3">
        <p className="text-sm font-semibold text-[#17181C]">
          {locale === 'vi'
            ? 'Trình duyệt hiện chưa hỗ trợ WebGL 3D. Đang sẵn sàng chế độ Mặt bằng 2D.'
            : 'WebGL 3D context is unavailable on this browser. Switch to the interactive 2D floorplan.'}
        </p>
        <button
          type="button"
          onClick={onFallbackTo2D}
          className="px-4 py-2 rounded-[10px] bg-[#FFD43B] text-[#17181C] text-xs font-semibold cursor-pointer"
        >
          {locale === 'vi' ? 'Chuyển sang Sơ đồ 2D' : 'Open 2D Floorplan'}
        </button>
      </div>
    );
  }

  return (
    <div className="relative rounded-[14px] overflow-hidden border border-[#E2E4E8] bg-[#F0F1F3]">
      {/* WebGL Canvas Container */}
      <div
        ref={containerRef}
        className="w-full h-[440px] sm:h-[520px] cursor-grab active:cursor-grabbing"
        aria-label={locale === 'vi' ? 'Mô hình 3D trung tâm KINETIQ' : 'KINETIQ 3D Facility Scene'}
      />

      {/* Minimal Top-Left Static Orientation Label (NO backdrop-blur over WebGL!) */}
      <div className="absolute top-3 left-3 bg-[#17181C] text-white px-3 py-1.5 rounded-[8px] border border-[#25272C] pointer-events-none">
        <p className="font-mono-tabular text-[11px] font-semibold text-[#FFD43B]">
          KINETIQ 3D DIGITAL TWIN · ~850 m²
        </p>
        <p className="text-[10px] text-[#C4C8D0]">
          {locale === 'vi'
            ? 'Kéo để xoay · Cuộn để phóng to · Nhấp vùng hoặc máy Reformer'
            : 'Drag to orbit · Scroll to zoom · Click zones or Reformer stations'}
        </p>
      </div>

      {/* Collapsible Bottom Control Dock (SOLID surface, zero backdrop-blur) */}
      <div className="absolute bottom-3 left-3 right-3 flex items-end justify-between gap-2 pointer-events-none">
        <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 bg-[#17181C] border border-[#25272C] rounded-[10px] p-1.5 text-white">
          <button
            type="button"
            onClick={() => setDockOpen((v) => !v)}
            className="h-8 px-2.5 rounded-[7px] bg-[#25272C] hover:bg-[#34373F] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#FFD43B]" />
            <span>{locale === 'vi' ? 'Góc nhìn 3D' : '3D Controls'}</span>
          </button>

          {dockOpen && (
            <>
              <button
                type="button"
                onClick={() => applyCameraPreset('OVERVIEW')}
                className={`h-8 px-2.5 rounded-[7px] text-xs font-medium cursor-pointer ${
                  presetView === 'OVERVIEW' ? 'bg-[#FFD43B] text-[#17181C]' : 'hover:bg-[#25272C]'
                }`}
              >
                {locale === 'vi' ? 'Toàn cảnh' : 'Overview'}
              </button>
              <button
                type="button"
                onClick={() => applyCameraPreset('PILATES')}
                className={`h-8 px-2.5 rounded-[7px] text-xs font-medium cursor-pointer ${
                  presetView === 'PILATES' ? 'bg-[#FFD43B] text-[#17181C]' : 'hover:bg-[#25272C]'
                }`}
              >
                Pilates Reformer
              </button>
              <button
                type="button"
                onClick={() => applyCameraPreset('GYM')}
                className={`h-8 px-2.5 rounded-[7px] text-xs font-medium cursor-pointer ${
                  presetView === 'GYM' ? 'bg-[#FFD43B] text-[#17181C]' : 'hover:bg-[#25272C]'
                }`}
              >
                Gym &amp; PT
              </button>
              <button
                type="button"
                onClick={onToggleHeatmap}
                className={`h-8 px-2.5 rounded-[7px] text-xs font-medium inline-flex items-center gap-1 cursor-pointer ${
                  showHeatmap ? 'bg-[#FFD43B] text-[#17181C]' : 'hover:bg-[#25272C]'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>{locale === 'vi' ? 'Mật độ' : 'Occupancy'}</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => applyCameraPreset('OVERVIEW')}
            title={locale === 'vi' ? 'Đặt lại góc nhìn' : 'Reset camera'}
            className="h-8 px-2.5 rounded-[7px] hover:bg-[#25272C] text-xs inline-flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onFallbackTo2D}
            className="h-8 px-2.5 rounded-[7px] bg-white text-[#17181C] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>2D</span>
          </button>
        </div>
      </div>
    </div>
  );
};
