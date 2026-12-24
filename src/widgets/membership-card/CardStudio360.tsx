import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  Eye,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Sparkles,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { CardArtworkVersion, Locale, MembershipTierCode } from '../../domains/shared/types';
import { soundEngine } from '../../shared/audio/soundEngine';
import { prefersReducedMotion } from '../../shared/motion/presets';
import { buildLuxuryMetalCard3D } from './cardGeometryBuilder';
import {
  CardPersonalizationPayload,
  createCardBackFaceTexture,
  renderCardFaceDataUrl,
} from './cardMaterialsAndShaders';

export type CardStudioPreset =
  | 'FRONT'
  | 'BACK_180'
  | 'ANGLE_45'
  | 'EDGE_90'
  | 'ANGLE_270'
  | 'MACRO_LOGO'
  | 'MACRO_CREST'
  | 'MACRO_ENGRAVING'
  | 'MACRO_SERIAL';

interface Pose {
  pos: [number, number, number];
  target: [number, number, number];
}

function computeCardStudioFov(aspect: number): number {
  if (aspect >= 1.32) return 34;
  return Math.min(54, Math.max(34, Math.round(34 * (1.32 / Math.max(0.7, aspect)))));
}

const CARD_CAMERA_POSES: Record<CardStudioPreset, Pose> = {
  FRONT: { pos: [0, 0, 13.4], target: [0, 0, 0] },
  BACK_180: { pos: [0, 0, -13.4], target: [0, 0, 0] },
  ANGLE_45: { pos: [8.8, 2.55, 10.4], target: [0, 0, 0] },
  EDGE_90: { pos: [11.2, 0.42, 1.15], target: [0, 0, 0] },
  ANGLE_270: { pos: [-8.8, 1.8, -8.8], target: [0, 0, 0] },
  MACRO_LOGO: { pos: [-2.6, 1.35, 4.5], target: [-3.35, 1.88, 0.1] },
  MACRO_CREST: { pos: [2.4, 1.35, 4.6], target: [1.35, 1.74, 0.1] },
  MACRO_ENGRAVING: { pos: [2.9, -0.7, 4.0], target: [0.5, 0.1, 0.1] },
  MACRO_SERIAL: { pos: [-1.7, -1.7, 4.6], target: [-1.5, -1.45, 0.1] },
};

function detectWebGLAvailable(): { supported: boolean; isSoftwareGl: boolean } {
  if (typeof document === 'undefined') return { supported: false, isSoftwareGl: false };
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return { supported: false, isSoftwareGl: false };
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '') : '';
    return { supported: true, isSoftwareGl: /swiftshader|llvmpipe|software/i.test(rendererStr) };
  } catch {
    return { supported: false, isSoftwareGl: false };
  }
}

export interface CardStudio360Props {
  tierCode: MembershipTierCode;
  artwork: CardArtworkVersion;
  personalization: CardPersonalizationPayload;
  locale: Locale;
  initialPreset?: CardStudioPreset;
  compactHeight?: boolean;
}

export const CardStudio360: React.FC<CardStudio360Props> = ({
  tierCode,
  artwork,
  personalization,
  locale,
  initialPreset = 'FRONT',
  compactHeight = false,
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [webglState, setWebglState] = useState(() => detectWebGLAvailable());
  const [activePreset, setActivePreset] = useState<CardStudioPreset>(initialPreset);
  const [isSpinning, setIsSpinning] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [fallbackBackSide, setFallbackBackSide] = useState(false);

  const [cmdState, setCmdState] = useState<{
    preset?: CardStudioPreset;
    zoomDelta?: number;
    spin?: boolean;
    sweep?: boolean;
    nonce: number;
  }>({ preset: initialPreset, sweep: true, nonce: 1 });

  const runtimeRef = useRef<{
    flyTo: (preset: CardStudioPreset) => void;
    zoomBy: (delta: number) => void;
    nudgeOrbit: (dTheta: number, dPhi: number) => void;
    startFiniteSpin: (onDone: () => void) => void;
    stopSpin: () => void;
    triggerLightSweep: () => void;
  } | null>(null);

  const artworkSignature = `${tierCode}::${artwork.id}::${artwork.finishPreset}::${artwork.emblemVariant}::${artwork.engravingPattern}::${artwork.showMemberCode}::${artwork.showValidUntil}::${artwork.showQrOnBack}::${personalization.cardNumber}::${personalization.holderName}`;

  const specRef = useRef({ tierCode, artwork, personalization });
  useEffect(() => {
    specRef.current = { tierCode, artwork, personalization };
  }, [tierCode, artwork, personalization]);

  useEffect(() => {
    if (!webglState.supported) return;
    const container = hostRef.current;
    if (!container) return;

    const width = container.clientWidth || 640;
    const height = container.clientHeight || 420;
    const isSoftwareGl = webglState.isSoftwareGl;
    const reduced = prefersReducedMotion();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: false,
        powerPreference: isSoftwareGl ? 'low-power' : 'high-performance',
      });
    } catch {
      queueMicrotask(() => setWebglState({ supported: false, isSoftwareGl: false }));
      return;
    }

    const onContextLost = (ev: Event) => {
      ev.preventDefault();
      setWebglState({ supported: false, isSoftwareGl: false });
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isSoftwareGl ? 1.5 : 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const isBlackGold =
      specRef.current.artwork.finishPreset === 'CARBON_BRUSHED_GOLD' ||
      specRef.current.artwork.finishPreset === 'OBSIDIAN_MIRROR_GOLD';

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(isBlackGold ? '#0E1015' : '#181B22');

    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envRT = pmrem.fromScene(roomEnv, 0.035);
    scene.environment = envRT.texture;
    roomEnv.dispose();

    const camera = new THREE.PerspectiveCamera(
      computeCardStudioFov(width / Math.max(1, height)),
      width / Math.max(1, height),
      0.1,
      100,
    );
    const initPose = CARD_CAMERA_POSES[initialPreset];
    camera.position.set(...initPose.pos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.085;
    controls.enablePan = false;
    controls.minDistance = 3.6;
    controls.maxDistance = 18.5;
    controls.target.set(...initPose.target);
    controls.update();

    // Luxury Product Studio 3-Point Metallic Lighting Choreography
    const ambient = new THREE.HemisphereLight('#FFFFFF', '#262A34', 0.85);
    scene.add(ambient);

    const keySoftbox = new THREE.DirectionalLight('#FFF9EE', 2.2);
    keySoftbox.position.set(6, 8, 9);
    scene.add(keySoftbox);

    const goldRim = new THREE.DirectionalLight('#FFE0A3', 1.65);
    goldRim.position.set(-8, 4, -7);
    scene.add(goldRim);

    const grazingSide = new THREE.PointLight('#DCE8FF', 14, 24);
    grazingSide.position.set(8, -2, 3);
    scene.add(grazingSide);

    const builtCard = buildLuxuryMetalCard3D(
      specRef.current.tierCode,
      specRef.current.artwork,
      specRef.current.personalization,
    );
    scene.add(builtCard.root);

    // Expose verifiable geometry & relief telemetry on DOM host
    container.dataset.cardTier = specRef.current.tierCode;
    container.dataset.cardThickness = String(builtCard.telemetry.thicknessUnits);
    container.dataset.cardEmbossed = String(builtCard.telemetry.embossedMeshCount);
    container.dataset.cardTriangles = String(builtCard.telemetry.triangleCount);

    let renderRaf = 0;
    let flightRaf = 0;
    let spinRaf = 0;
    let sweepRaf = 0;
    let renderQueued = false;

    const requestRender = () => {
      if (renderQueued) return;
      renderQueued = true;
      renderRaf = requestAnimationFrame(() => {
        renderQueued = false;
        const damping = controls.update();
        renderer.render(scene, camera);
        if (damping) requestRender();
      });
    };

    const cancelCameraAnimations = () => {
      if (flightRaf) {
        cancelAnimationFrame(flightRaf);
        flightRaf = 0;
      }
      if (spinRaf) {
        cancelAnimationFrame(spinRaf);
        spinRaf = 0;
        setIsSpinning(false);
      }
    };
    controls.addEventListener('start', cancelCameraAnimations);
    controls.addEventListener('change', requestRender);

    const triggerLightSweep = () => {
      if (sweepRaf) cancelAnimationFrame(sweepRaf);
      if (reduced) {
        builtCard.sweepMaterials.forEach((m) => {
          m.uniforms.uSweepProgress.value = 0;
        });
        requestRender();
        return;
      }
      const t0 = performance.now();
      const dur = 850;
      const tickSweep = (now: number) => {
        const p = Math.min(1, (now - t0) / dur);
        const eased = 1 - Math.pow(1 - p, 2.4);
        builtCard.sweepMaterials.forEach((m) => {
          m.uniforms.uSweepProgress.value = p < 1 ? eased : 0;
        });
        requestRender();
        if (p < 1) {
          sweepRaf = requestAnimationFrame(tickSweep);
        } else {
          sweepRaf = 0;
        }
      };
      sweepRaf = requestAnimationFrame(tickSweep);
    };

    const flyTo = (preset: CardStudioPreset) => {
      cancelCameraAnimations();
      const pose = CARD_CAMERA_POSES[preset];
      const goalPos = new THREE.Vector3(...pose.pos);
      const goalTarget = new THREE.Vector3(...pose.target);

      if (reduced) {
        camera.position.copy(goalPos);
        controls.target.copy(goalTarget);
        controls.update();
        requestRender();
        return;
      }

      let last = performance.now();
      const step = (now: number) => {
        const dt = Math.min(0.05, Math.max(0.001, (now - last) * 0.001));
        last = now;
        const alpha = 1 - Math.exp(-8.5 * dt);
        camera.position.lerp(goalPos, alpha);
        controls.target.lerp(goalTarget, alpha);
        controls.update();
        requestRender();
        if (
          camera.position.distanceToSquared(goalPos) < 0.003 &&
          controls.target.distanceToSquared(goalTarget) < 0.003
        ) {
          camera.position.copy(goalPos);
          controls.target.copy(goalTarget);
          controls.update();
          flightRaf = 0;
          requestRender();
          return;
        }
        flightRaf = requestAnimationFrame(step);
      };
      flightRaf = requestAnimationFrame(step);
    };

    const zoomBy = (delta: number) => {
      cancelCameraAnimations();
      const offset = camera.position.clone().sub(controls.target);
      const len = Math.max(3.6, Math.min(18.0, offset.length() + delta));
      offset.setLength(len);
      camera.position.copy(controls.target).add(offset);
      controls.update();
      requestRender();
    };

    const nudgeOrbit = (dTheta: number, dPhi: number) => {
      cancelCameraAnimations();
      const offset = camera.position.clone().sub(controls.target);
      const spherical = new THREE.Spherical().setFromVector3(offset);
      spherical.theta += dTheta;
      spherical.phi = Math.max(0.28, Math.min(Math.PI - 0.28, spherical.phi + dPhi));
      offset.setFromSpherical(spherical);
      camera.position.copy(controls.target).add(offset);
      controls.update();
      requestRender();
    };

    const startFiniteSpin = (onDone: () => void) => {
      cancelCameraAnimations();
      if (reduced) {
        onDone();
        return;
      }
      const startOffset = camera.position.clone().sub(controls.target);
      const radiusXZ = Math.max(4.5, Math.hypot(startOffset.x, startOffset.z));
      const startAngle = Math.atan2(startOffset.x, startOffset.z);
      const startY = startOffset.y;
      const t0 = performance.now();
      const dur = 4200;

      const stepSpin = (now: number) => {
        const p = Math.min(1, (now - t0) / dur);
        const eased = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
        const angle = startAngle + eased * Math.PI * 2;
        camera.position.set(
          controls.target.x + Math.sin(angle) * radiusXZ,
          controls.target.y + startY + Math.sin(p * Math.PI) * 0.65,
          controls.target.z + Math.cos(angle) * radiusXZ,
        );
        controls.update();
        requestRender();
        if (p < 1) {
          spinRaf = requestAnimationFrame(stepSpin);
        } else {
          spinRaf = 0;
          onDone();
        }
      };
      spinRaf = requestAnimationFrame(stepSpin);
    };

    runtimeRef.current = {
      flyTo,
      zoomBy,
      nudgeOrbit,
      startFiniteSpin,
      stopSpin: cancelCameraAnimations,
      triggerLightSweep,
    };

    requestRender();
    triggerLightSweep();

    const resizeObs = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const nw = Math.max(280, entry.contentRect.width);
        const nh = Math.max(280, entry.contentRect.height);
        const nextAspect = nw / nh;
        camera.aspect = nextAspect;
        camera.fov = computeCardStudioFov(nextAspect);
        camera.updateProjectionMatrix();
        renderer.setSize(nw, nh);
        requestRender();
      }
    });
    resizeObs.observe(container);

    return () => {
      cancelCameraAnimations();
      if (renderRaf) cancelAnimationFrame(renderRaf);
      if (sweepRaf) cancelAnimationFrame(sweepRaf);
      resizeObs.disconnect();
      controls.removeEventListener('start', cancelCameraAnimations);
      controls.removeEventListener('change', requestRender);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      runtimeRef.current = null;
      controls.dispose();
      builtCard.dispose();
      envRT.dispose();
      pmrem.dispose();
      renderer.dispose();
    };
  }, [artworkSignature, initialPreset, webglState.supported, webglState.isSoftwareGl]);

  // Dispatch declarative UI camera/spin/sweep commands into Three.js runtime cleanly
  useEffect(() => {
    const rt = runtimeRef.current;
    if (!rt) return;
    if (cmdState.preset) {
      rt.flyTo(cmdState.preset);
    }
    if (cmdState.zoomDelta) {
      rt.zoomBy(cmdState.zoomDelta);
    }
    if (cmdState.spin !== undefined) {
      if (cmdState.spin) {
        rt.startFiniteSpin(() => setIsSpinning(false));
      } else {
        rt.stopSpin();
      }
    }
    if (cmdState.sweep) {
      rt.triggerLightSweep();
    }
  }, [cmdState]);

  const selectPreset = (preset: CardStudioPreset, isFlip = false) => {
    setActivePreset(preset);
    setIsSpinning(false);
    soundEngine.play(isFlip ? 'membership.card.flip' : 'membership.card.inspect');
    setCmdState((prev) => ({ preset, sweep: true, nonce: prev.nonce + 1 }));
  };

  const toggleSpin = () => {
    const next = !isSpinning;
    setIsSpinning(next);
    soundEngine.play('membership.card.inspect');
    setCmdState((prev) => ({ spin: next, sweep: next, nonce: prev.nonce + 1 }));
  };

  useEffect(() => {
    if (!isExpanded) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsExpanded(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isExpanded]);

  // High-res 2D Fallback image data URLs when WebGL is disabled (matches 3D relief 1:1)
  const fallbackDataUrl = useMemo(() => {
    if (webglState.supported) return null;
    if (!fallbackBackSide) {
      return renderCardFaceDataUrl(tierCode, artwork, personalization);
    }
    const tex = createCardBackFaceTexture(tierCode, artwork, personalization);
    if (!tex || !(tex.image instanceof HTMLCanvasElement)) return null;
    const url = tex.image.toDataURL('image/png');
    tex.dispose();
    return url;
  }, [webglState.supported, fallbackBackSide, tierCode, artwork, personalization]);

  const heightClass = isExpanded
    ? 'h-[620px]'
    : compactHeight
      ? 'h-[380px] sm:h-[420px]'
      : 'h-[440px] sm:h-[500px]';

  return (
    <div
      data-card-studio="true"
      data-active-preset={activePreset}
      className={
        isExpanded
          ? 'fixed inset-4 z-50 rounded-[20px] bg-[#0F1116] border border-[#C6A15B]/40 p-4 flex flex-col justify-between shadow-2xl'
          : 'space-y-3'
      }
    >
      <div className={`relative w-full ${heightClass} rounded-[16px] overflow-hidden border border-[#2B2F3A] bg-[#111319]`}>
        {webglState.supported ? (
          <div
            ref={hostRef}
            role="img"
            tabIndex={0}
            aria-label={
              locale === 'vi'
                ? `Mô hình thẻ kim loại 3D 360 độ hạng ${tierCode}. Dùng phím mũi tên để xoay, R để đặt lại, Space để xoay 360 độ.`
                : `Interactive 360-degree 3D metal membership card for ${tierCode}. Use arrow keys to rotate, R to reset, Space to spin.`
            }
            onKeyDown={(e) => {
              const rt = runtimeRef.current;
              if (!rt) return;
              if (e.key === 'ArrowLeft') {
                e.preventDefault();
                rt.nudgeOrbit(-0.26, 0);
              } else if (e.key === 'ArrowRight') {
                e.preventDefault();
                rt.nudgeOrbit(0.26, 0);
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                rt.nudgeOrbit(0, -0.18);
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                rt.nudgeOrbit(0, 0.18);
              } else if (e.key === 'r' || e.key === 'R') {
                e.preventDefault();
                selectPreset('FRONT');
              } else if (e.key === ' ') {
                e.preventDefault();
                toggleSpin();
              } else if (e.key === 'Escape' && isExpanded) {
                e.preventDefault();
                setIsExpanded(false);
              }
            }}
            className="w-full h-full cursor-grab active:cursor-grabbing focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FFD43B] focus-visible:ring-inset"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center space-y-3 bg-[#14171F] text-white">
            {fallbackDataUrl && (
              <img
                src={fallbackDataUrl}
                alt={`${tierCode} Card ${fallbackBackSide ? 'Back' : 'Front'}`}
                className="max-h-[260px] w-auto rounded-[14px] shadow-xl border border-white/15"
              />
            )}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setFallbackBackSide((v) => !v)}
                className="h-8 px-3 rounded-lg bg-white text-[#17181C] text-xs font-semibold cursor-pointer"
              >
                {fallbackBackSide
                  ? locale === 'vi'
                    ? 'Xem mặt trước (2D Fallback)'
                    : 'View Front (2D Fallback)'
                  : locale === 'vi'
                    ? 'Lật mặt sau (2D Fallback)'
                    : 'Flip to Back (2D Fallback)'}
              </button>
            </div>
          </div>
        )}

        {/* Top-Left Studio Specification Pill */}
        <div className="hidden sm:flex items-center gap-2 absolute top-3.5 left-3.5 px-3 py-1.5 rounded-[10px] bg-[#0B0C0F]/85 backdrop-blur-md border border-white/12 text-[11px] text-[#E5E7EB] pointer-events-none">
          <Sparkles className="w-3.5 h-3.5 text-[#E2BE75]" />
          <span className="font-mono-tabular uppercase tracking-wider">
            {tierCode === 'ELITE' || tierCode === 'APEX'
              ? 'KINETIQ CARD STUDIO 360° · BLACK GOLD EDITION'
              : 'KINETIQ CARD STUDIO 360° · PLATINUM EDITION'}
          </span>
        </div>

        {/* Top-Right Zoom, Spin, Reset & Expand Controls */}
        {webglState.supported && (
          <div className="absolute top-3.5 right-3.5 flex items-center gap-1.5">
            <button
              type="button"
              onClick={toggleSpin}
              aria-pressed={isSpinning}
              aria-label={locale === 'vi' ? 'Xoay trình diễn 360 độ' : '360-degree showcase rotation'}
              className={`h-8 px-2.5 rounded-[8px] text-xs font-semibold inline-flex items-center gap-1 border cursor-pointer transition-colors ${
                isSpinning
                  ? 'bg-[#FFD43B] text-[#17181C] border-[#FFD43B]'
                  : 'bg-[#171920]/90 text-white border-white/15 hover:bg-[#252834]'
              }`}
            >
              {isSpinning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              <span>360°</span>
            </button>
            <button
              type="button"
              onClick={() => setCmdState((p) => ({ zoomDelta: -1.6, nonce: p.nonce + 1 }))}
              aria-label={locale === 'vi' ? 'Phóng to thẻ' : 'Zoom in card'}
              className="h-8 w-8 rounded-[8px] bg-[#171920]/90 text-white border border-white/15 hover:bg-[#252834] inline-flex items-center justify-center cursor-pointer"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setCmdState((p) => ({ zoomDelta: 1.6, nonce: p.nonce + 1 }))}
              aria-label={locale === 'vi' ? 'Thu nhỏ thẻ' : 'Zoom out card'}
              className="h-8 w-8 rounded-[8px] bg-[#171920]/90 text-white border border-white/15 hover:bg-[#252834] inline-flex items-center justify-center cursor-pointer"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => selectPreset('FRONT')}
              aria-label={locale === 'vi' ? 'Đặt lại góc nhìn' : 'Reset card view'}
              className="h-8 w-8 rounded-[8px] bg-[#171920]/90 text-white border border-white/15 hover:bg-[#252834] inline-flex items-center justify-center cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setIsExpanded((v) => !v)}
              aria-label={isExpanded ? (locale === 'vi' ? 'Thu gọn' : 'Collapse') : (locale === 'vi' ? 'Mở rộng' : 'Expand')}
              className="h-8 w-8 rounded-[8px] bg-[#171920]/90 text-white border border-white/15 hover:bg-[#252834] inline-flex items-center justify-center cursor-pointer"
            >
              {isExpanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </button>
          </div>
        )}

        {/* Bottom Camera & Macro Inspection Dock */}
        {webglState.supported && (
          <div className="absolute bottom-3 left-3 right-3 flex flex-wrap items-center justify-between gap-1.5 bg-[#0D0F14]/92 backdrop-blur-md border border-white/12 rounded-[12px] p-1.5 text-white">
            <div className="flex flex-wrap items-center gap-1">
              {(
                [
                  ['FRONT', locale === 'vi' ? 'Mặt trước' : 'Front'],
                  ['BACK_180', locale === 'vi' ? 'Mặt sau' : 'Back 180°'],
                  ['ANGLE_45', '45°'],
                  ['EDGE_90', locale === 'vi' ? 'Cạnh vát' : 'Bevel Edge'],
                ] as Array<[CardStudioPreset, string]>
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={activePreset === key}
                  onClick={() => selectPreset(key, key === 'BACK_180' || key === 'FRONT')}
                  className={`h-7 px-2.5 rounded-[7px] text-[11px] font-semibold cursor-pointer transition-colors ${
                    activePreset === key
                      ? 'bg-[#E2BE75] text-[#111216]'
                      : 'text-[#D6DAE2] hover:bg-white/10'
                  }`}
                >
                  {key === 'BACK_180' && <RefreshCw className="w-3 h-3 inline mr-1" />}
                  {label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1 border-t sm:border-t-0 sm:border-l border-white/12 pt-1 sm:pt-0 sm:pl-2">
              <span className="text-[10px] font-mono-tabular uppercase text-[#9EA3AE] px-1 inline-flex items-center gap-1">
                <Eye className="w-3 h-3 text-[#E2BE75]" />
                Macro:
              </span>
              {(
                [
                  ['MACRO_LOGO', 'Logo'],
                  ['MACRO_CREST', locale === 'vi' ? 'Huy hiệu' : 'Crest'],
                  ['MACRO_ENGRAVING', locale === 'vi' ? 'Vân khắc' : 'Engraving'],
                  ['MACRO_SERIAL', 'Serial'],
                ] as Array<[CardStudioPreset, string]>
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={activePreset === key}
                  onClick={() => selectPreset(key)}
                  className={`h-7 px-2 rounded-[7px] text-[11px] font-medium cursor-pointer transition-colors ${
                    activePreset === key
                      ? 'bg-white text-[#111216] font-semibold'
                      : 'text-[#C8CDD6] hover:bg-white/10'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
