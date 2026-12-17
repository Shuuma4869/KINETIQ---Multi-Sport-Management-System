import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Eye, Maximize2, Minimize2, RotateCcw, SlidersHorizontal } from 'lucide-react';
import { computeSpatialAreaMetrics, SpatialOverlayMode } from '../../domains/reporting/spatialAnalytics';
import { EquipmentItem, Locale, TrainingArea } from '../../domains/shared/types';
import { useKinetiqStore } from '../../shared/api/clientStore';
import { prefersReducedMotion } from '../../shared/motion/presets';
import { areaIdToPreset, CAMERA_PRESETS, CameraPresetKey, SpatialCameraController } from './spatial/CameraController';
import { buildArchitecturalFacility, BuiltFacilityResources } from './spatial/geometryBuilders';

interface ThreeFacilitySceneProps {
  selectedAreaId: string | null;
  selectedEquipmentId: string | null;
  onSelectArea: (area: TrainingArea) => void;
  onSelectEquipment: (eq: EquipmentItem) => void;
  overlayMode: SpatialOverlayMode;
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
  overlayMode,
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
  const [presetView, setPresetView] = useState<CameraPresetKey>('OVERVIEW');

  const camControllerRef = useRef<SpatialCameraController | null>(null);
  const requestRenderRef = useRef<() => void>(() => {});
  const resourcesRef = useRef<BuiltFacilityResources | null>(null);
  const shaderActiveRef = useRef<boolean>(false);
  const areasRef = useRef(db.areas);
  const equipmentRef = useRef(db.equipment);

  const structuralKey = `${db.areas.map((a) => a.id).join(',')}::${db.equipment.map((e) => e.id).join(',')}`;

  const onSelectAreaRef = useRef(onSelectArea);
  const onSelectEqRef = useRef(onSelectEquipment);
  useEffect(() => {
    onSelectAreaRef.current = onSelectArea;
    onSelectEqRef.current = onSelectEquipment;
    areasRef.current = db.areas;
    equipmentRef.current = db.equipment;
  }, [onSelectArea, onSelectEquipment, db.areas, db.equipment]);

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
    renderer.toneMappingExposure = 1.05;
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
    camera.position.copy(CAMERA_PRESETS.OVERVIEW.position);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI / 2.12;
    controls.minDistance = 7;
    controls.maxDistance = 52;
    controls.target.copy(CAMERA_PRESETS.OVERVIEW.target);
    controls.update();

    const hemi = new THREE.HemisphereLight('#FFFFFF', '#D2D5DC', 1.15);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight('#FFF7E0', 1.6);
    sun.position.set(16, 28, 14);
    if (!isSoftwareGl) {
      sun.castShadow = true;
      sun.shadow.mapSize.set(1024, 1024);
    }
    scene.add(sun);

    const built = buildArchitecturalFacility(
      scene,
      areasRef.current,
      equipmentRef.current,
      isSoftwareGl,
    );
    resourcesRef.current = built;

    let rafId = 0;
    let shaderLoopId = 0;
    let renderRequested = false;
    const startMs = performance.now();
    const reduced = prefersReducedMotion();

    const requestRender = () => {
      if (renderRequested) return;
      renderRequested = true;
      rafId = requestAnimationFrame(() => {
        renderRequested = false;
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
        if (dampingActive) requestRender();
      });
    };
    requestRenderRef.current = requestRender;
    controls.addEventListener('change', requestRender);

    // Visible-tab throttled shader clock (~24fps) ONLY when an animated shader rim or maintenance hazard strip is active
    let lastShaderTick = 0;
    const shaderTick = (now: number) => {
      if (reduced || document.hidden || !shaderActiveRef.current) {
        shaderLoopId = 0;
        return;
      }
      if (now - lastShaderTick >= 42) {
        lastShaderTick = now;
        requestRender();
      }
      shaderLoopId = requestAnimationFrame(shaderTick);
    };
    const ensureShaderLoop = () => {
      if (!reduced && !document.hidden && shaderActiveRef.current && !shaderLoopId) {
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
    (requestRenderRef as React.MutableRefObject<(() => void) & { kickShader?: () => void }>).current =
      Object.assign(requestRender, { kickShader: ensureShaderLoop });

    const camCtrl = new SpatialCameraController(camera, controls, requestRender, reduced);
    camControllerRef.current = camCtrl;
    requestRender();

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
      const hits = raycaster.intersectObjects(built.interactiveMeshes, false);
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
      cancelAnimationFrame(shaderLoopId);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('resize', handleResize);
      ro?.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      controls.removeEventListener('change', requestRender);
      camCtrl.dispose();
      controls.dispose();
      envTarget.dispose();
      pmremGenerator.dispose();
      built.geometries.forEach((g) => g.dispose());
      built.materials.forEach((m) => m.dispose());
      renderer.dispose();
      resourcesRef.current = null;
      camControllerRef.current = null;
    };
  }, [structuralKey, webglFailed]);

  // Incremental GLSL overlay metrics, selection rim, equipment status & hazard strips (zero WebGL rebuild)
  useEffect(() => {
    const built = resourcesRef.current;
    if (!built) return;
    const isOverlay = overlayMode !== 'STANDARD';

    built.areaSurfaceMats.forEach((shaderMat, areaId) => {
      const area = db.areas.find((a) => a.id === areaId);
      if (!area) return;
      shaderMat.uniforms.uBaseColor.value.set(area.spatial3D.color || '#F7F8FA');
      if (isOverlay) {
        const metric = computeSpatialAreaMetrics(db, area, overlayMode);
        shaderMat.uniforms.uOverlayColor.value.set(metric.colorHex);
        shaderMat.uniforms.uOverlayMix.value = metric.hasData ? 0.92 : 0.35;
        shaderMat.uniforms.uRatio.value = Math.max(0, Math.min(1, metric.ratioPercent / 100));
      } else {
        shaderMat.uniforms.uOverlayMix.value = 0;
        shaderMat.uniforms.uRatio.value = 0;
      }
    });

    built.areaRimMats.forEach((rimMat, areaId) => {
      rimMat.uniforms.uActive.value = areaId === selectedAreaId ? 1.0 : 0.0;
    });

    let hasMaint = false;
    built.eqMeshes.forEach((mesh, eqId) => {
      const mat = mesh.material as THREE.MeshStandardMaterial;
      const eq = db.equipment.find((e) => e.id === eqId);
      if (!eq) return;
      const isMaint = eq.technicalStatus !== 'OPERATIONAL';
      if (isMaint) hasMaint = true;

      mesh.userData = { kind: 'EQUIPMENT', equipment: eq };
      if (eqId === selectedEquipmentId) {
        mat.color.set('#FFD43B');
      } else if (isMaint) {
        mat.color.set('#B42318');
      } else if (eq.equipmentType === 'PILATES_REFORMER') {
        mat.color.set('#17181C');
      } else {
        mat.color.set('#353840');
      }

      const stripMat = built.eqStripMats.get(eqId);
      if (stripMat) {
        stripMat.color.set(isMaint ? '#B42318' : eq.allocationStatus === 'RESERVED' ? '#F5B700' : '#15803D');
        stripMat.emissive.set(isMaint ? '#B42318' : '#000000');
        stripMat.emissiveIntensity = isMaint ? 0.4 : 0;
      }
      const hazardPlane = built.eqHazardPlanes.get(eqId);
      if (hazardPlane) {
        hazardPlane.visible = isMaint;
      }
    });

    shaderActiveRef.current = Boolean(selectedAreaId) || hasMaint;
    const fn = requestRenderRef.current as (() => void) & { kickShader?: () => void };
    fn();
    fn.kickShader?.();
  }, [selectedAreaId, selectedEquipmentId, overlayMode, db]);

  const applyCameraPreset = (preset: CameraPresetKey) => {
    setPresetView(preset);
    camControllerRef.current?.flyTo(preset);
  };

  const focusSelectedEquipment = () => {
    if (!selectedEquipmentId) return;
    const eq = db.equipment.find((e) => e.id === selectedEquipmentId);
    if (!eq) return;
    camControllerRef.current?.focusPoint(new THREE.Vector3(eq.spatialPos.x, 0.45, eq.spatialPos.z));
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
      <div
        ref={containerRef}
        className={`w-full cursor-grab active:cursor-grabbing ${
          isFullscreen ? 'h-[78vh] min-h-[540px]' : 'h-[480px] sm:h-[580px] xl:h-[640px]'
        }`}
        aria-label={locale === 'vi' ? 'Mô hình 3D trung tâm KINETIQ' : 'KINETIQ 3D Facility Scene'}
      />

      {/* Minimal Orientation Pill */}
      <div className="absolute top-3.5 left-3.5 bg-[#17181C]/92 backdrop-blur-sm text-white px-3.5 py-2 rounded-[10px] border border-[#25272C] pointer-events-none">
        <p className="font-mono-tabular text-xs font-semibold text-[#FFD43B]">
          KINETIQ STUDIO · ~850 m²
        </p>
        <p className="text-[11px] text-[#C4C8D0]">
          {locale === 'vi'
            ? 'Kéo để xoay · Cuộn để thu phóng · Nhấp phòng hoặc máy tập'
            : 'Drag to orbit · Scroll to zoom · Click studio or equipment'}
        </p>
      </div>

      {/* Collapsible Bottom Camera Dock */}
      <div className="absolute bottom-3.5 left-3.5 right-3.5 flex items-end justify-between gap-2 pointer-events-none">
        <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 bg-[#17181C]/95 backdrop-blur-sm border border-[#25272C] rounded-[12px] p-2 text-white">
          <button
            type="button"
            onClick={() => setDockOpen((v) => !v)}
            aria-expanded={dockOpen}
            className="h-8 px-3 rounded-[8px] bg-[#25272C] hover:bg-[#34373F] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#FFD43B]" />
            <span>{locale === 'vi' ? 'Góc máy 3D' : 'Camera'}</span>
          </button>

          {dockOpen && (
            <>
              <button
                type="button"
                onClick={() => applyCameraPreset('OVERVIEW')}
                className={`h-8 px-3 rounded-[8px] text-xs font-medium cursor-pointer ${
                  presetView === 'OVERVIEW' ? 'bg-[#FFD43B] text-[#17181C] font-semibold' : 'hover:bg-[#25272C]'
                }`}
              >
                {locale === 'vi' ? 'Toàn cảnh' : 'Overview'}
              </button>
              <button
                type="button"
                onClick={() => applyCameraPreset('PILATES')}
                className={`h-8 px-3 rounded-[8px] text-xs font-medium cursor-pointer ${
                  presetView === 'PILATES' ? 'bg-[#FFD43B] text-[#17181C] font-semibold' : 'hover:bg-[#25272C]'
                }`}
              >
                Pilates
              </button>
              <button
                type="button"
                onClick={() => applyCameraPreset('GYM')}
                className={`h-8 px-3 rounded-[8px] text-xs font-medium cursor-pointer ${
                  presetView === 'GYM' ? 'bg-[#FFD43B] text-[#17181C] font-semibold' : 'hover:bg-[#25272C]'
                }`}
              >
                Gym &amp; PT
              </button>
              {selectedAreaId && (
                <button
                  type="button"
                  onClick={() => applyCameraPreset(areaIdToPreset(selectedAreaId))}
                  className="h-8 px-3 rounded-[8px] text-xs font-medium hover:bg-[#25272C] text-[#FFD43B] cursor-pointer"
                >
                  {locale === 'vi' ? 'Focus vùng chọn' : 'Focus Selected'}
                </button>
              )}
              {selectedEquipmentId && (
                <button
                  type="button"
                  onClick={focusSelectedEquipment}
                  className="h-8 px-3 rounded-[8px] text-xs font-medium hover:bg-[#25272C] text-white border border-[#3A3E47] cursor-pointer"
                >
                  {locale === 'vi' ? 'Focus máy' : 'Focus Unit'}
                </button>
              )}
            </>
          )}

          <button
            type="button"
            onClick={() => applyCameraPreset('OVERVIEW')}
            aria-label={locale === 'vi' ? 'Đặt lại góc nhìn' : 'Reset camera'}
            title={locale === 'vi' ? 'Đặt lại góc nhìn' : 'Reset camera'}
            className="h-8 px-2.5 rounded-[8px] hover:bg-[#25272C] text-xs inline-flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>

          {onToggleFullscreen && (
            <button
              type="button"
              onClick={onToggleFullscreen}
              aria-label={isFullscreen ? (locale === 'vi' ? 'Thu nhỏ' : 'Exit fullscreen') : (locale === 'vi' ? 'Toàn màn hình' : 'Fullscreen')}
              title={isFullscreen ? (locale === 'vi' ? 'Thu nhỏ' : 'Exit fullscreen') : (locale === 'vi' ? 'Toàn màn hình' : 'Fullscreen')}
              className="h-8 px-2.5 rounded-[8px] hover:bg-[#25272C] text-xs inline-flex items-center gap-1 cursor-pointer"
            >
              {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </button>
          )}

          <button
            type="button"
            onClick={onFallbackTo2D}
            aria-label={locale === 'vi' ? 'Chuyển sang Sơ đồ 2D' : 'Switch to 2D Floorplan'}
            className="h-8 px-3 rounded-[8px] bg-white text-[#17181C] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>2D Plan</span>
          </button>
        </div>
      </div>
    </div>
  );
};
