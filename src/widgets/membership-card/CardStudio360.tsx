import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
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
  CARD_FINISH_SPECS,
  createCardBackFaceTexture,
  createLuxuryStudioEnvironment,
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
  FRONT: { pos: [0, 0, 14.0], target: [0, 0, 0] },
  BACK_180: { pos: [0, 0, -14.0], target: [0, 0, 0] },
  ANGLE_45: { pos: [9.4, 2.25, 11.4], target: [0, 0, 0] },
  EDGE_90: { pos: [11.8, 0.42, 1.2], target: [0, 0, 0] },
  ANGLE_270: { pos: [-9.4, 1.9, -9.6], target: [0, 0, 0] },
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
    startTurntable: () => void;
    stopTurntable: () => void;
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
    const tierSpec = CARD_FINISH_SPECS[specRef.current.artwork.finishPreset];

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(isBlackGold ? '#0B0D12' : '#121620');

    const envRT = createLuxuryStudioEnvironment(renderer, isBlackGold);
    scene.environment = envRT.texture;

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

    // Luxury Photographic Studio 4-Point Metallic Rig
    const ambient = new THREE.HemisphereLight(
      isBlackGold ? '#FFF4DB' : '#EBF3FF',
      isBlackGold ? '#2B2214' : '#1F2533',
      0.92,
    );
    scene.add(ambient);

    const keySoftbox = new THREE.DirectionalLight('#FFFBF0', 2.45);
    keySoftbox.position.set(6, 9, 10);
    scene.add(keySoftbox);

    const rimLight = new THREE.DirectionalLight(isBlackGold ? '#FFD985' : '#C7DCFF', 2.1);
    rimLight.position.set(-8, 4.5, -8);
    scene.add(rimLight);

    const grazingSide = new THREE.PointLight(isBlackGold ? '#F2CC74' : '#DCE8FF', 18, 28);
    grazingSide.position.set(8.5, -2.5, 4.5);
    scene.add(grazingSide);

    // Subtle Dark Matte Studio Pedestal Halo beneath floating card (restrained reflection)
    const pedestalGeo = new THREE.CircleGeometry(5.2, 64);
    pedestalGeo.rotateX(-Math.PI / 2);
    const pedestalMat = new THREE.MeshStandardMaterial({
      color: isBlackGold ? '#101217' : '#161B26',
      roughness: 0.78,
      metalness: 0.18,
      envMapIntensity: 0.25,
    });
    const pedestal = new THREE.Mesh(pedestalGeo, pedestalMat);
    pedestal.position.y = -3.65;
    scene.add(pedestal);

    const rimRingGeo = new THREE.RingGeometry(5.12, 5.18, 72);
    rimRingGeo.rotateX(-Math.PI / 2);
    const rimRingMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(tierSpec.edgeMetalHex),
      transparent: true,
      opacity: isBlackGold ? 0.28 : 0.22,
    });
    const rimRing = new THREE.Mesh(rimRingGeo, rimRingMat);
    rimRing.position.y = -3.63;
    scene.add(rimRing);

    const builtCard = buildLuxuryMetalCard3D(
      specRef.current.tierCode,
      specRef.current.artwork,
      specRef.current.personalization,
    );
    scene.add(builtCard.root);

    // Expose verifiable geometry, environment & relief telemetry on DOM host
    container.dataset.cardTier = specRef.current.tierCode;
    container.dataset.cardThickness = String(builtCard.telemetry.thicknessUnits);
    container.dataset.cardEmbossed = String(builtCard.telemetry.embossedMeshCount);
    container.dataset.cardTriangles = String(builtCard.telemetry.triangleCount);
    container.dataset.studioEnv = 'luxury-softbox';
    container.dataset.turntableActive = 'false';

    let renderRaf = 0;
    let flightRaf = 0;
    let spinRaf = 0;
    let tiltRaf = 0;
    let sweepRaf = 0;
    let renderQueued = false;
    let isSpinActive = false;
    let isDragging = false;
    let isIntersecting = true;
    let targetTiltX = 0;
    let targetTiltY = 0;
    let targetSheen = 0.42;
    let currentSheen = 0.42;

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

    const stopTurntableInternal = (notify = false) => {
      if (spinRaf) {
        cancelAnimationFrame(spinRaf);
        spinRaf = 0;
      }
      isSpinActive = false;
      container.dataset.turntableActive = 'false';
      if (notify) setIsSpinning(false);
    };

    const cancelCameraAnimations = () => {
      if (flightRaf) {
        cancelAnimationFrame(flightRaf);
        flightRaf = 0;
      }
      stopTurntableInternal(true);
    };

    const onControlsStart = () => {
      isDragging = true;
      targetTiltX = 0;
      targetTiltY = 0;
      cancelCameraAnimations();
    };
    const onControlsEnd = () => {
      isDragging = false;
    };
    controls.addEventListener('start', onControlsStart);
    controls.addEventListener('end', onControlsEnd);
    controls.addEventListener('change', requestRender);

    // Damped hover-parallax micro-tilt (±8°) + dynamic metallic uHoverSheen tracking
    const runTiltStep = () => {
      if (isSpinActive || isDragging) {
        tiltRaf = 0;
        return;
      }
      builtCard.root.rotation.x += (targetTiltX - builtCard.root.rotation.x) * 0.12;
      builtCard.root.rotation.y += (targetTiltY - builtCard.root.rotation.y) * 0.12;
      currentSheen += (targetSheen - currentSheen) * 0.14;
      builtCard.sweepMaterials.forEach((m) => {
        m.uniforms.uHoverSheen.value = currentSheen;
      });
      requestRender();
      if (
        Math.abs(targetTiltX - builtCard.root.rotation.x) < 0.001 &&
        Math.abs(targetTiltY - builtCard.root.rotation.y) < 0.001 &&
        Math.abs(targetSheen - currentSheen) < 0.003
      ) {
        builtCard.root.rotation.x = targetTiltX;
        builtCard.root.rotation.y = targetTiltY;
        currentSheen = targetSheen;
        builtCard.sweepMaterials.forEach((m) => {
          m.uniforms.uHoverSheen.value = currentSheen;
        });
        tiltRaf = 0;
        return;
      }
      tiltRaf = requestAnimationFrame(runTiltStep);
    };

    const onPointerMoveTilt = (ev: PointerEvent) => {
      if (reduced || isSpinActive || isDragging || ev.pointerType === 'touch') return;
      const rect = renderer.domElement.getBoundingClientRect();
      const nx = ((ev.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      const ny = ((ev.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1;
      targetTiltY = nx * 0.14;
      targetTiltX = ny * 0.1;
      targetSheen = Math.min(0.95, 0.52 + Math.hypot(nx, ny) * 0.34);
      if (!tiltRaf) tiltRaf = requestAnimationFrame(runTiltStep);
    };
    const onPointerLeaveTilt = () => {
      if (isSpinActive || isDragging) return;
      targetTiltX = 0;
      targetTiltY = 0;
      targetSheen = 0.42;
      if (!tiltRaf) tiltRaf = requestAnimationFrame(runTiltStep);
    };
    renderer.domElement.addEventListener('pointermove', onPointerMoveTilt);
    renderer.domElement.addEventListener('pointerleave', onPointerLeaveTilt);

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
      builtCard.root.rotation.set(0, 0, 0);
      targetTiltX = 0;
      targetTiltY = 0;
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

    // Continuous toggleable 360° luxury showcase turntable (pauses automatically when hidden / offscreen)
    const startTurntable = () => {
      if (reduced) {
        setIsSpinning(false);
        return;
      }
      if (flightRaf) {
        cancelAnimationFrame(flightRaf);
        flightRaf = 0;
      }
      if (tiltRaf) {
        cancelAnimationFrame(tiltRaf);
        tiltRaf = 0;
      }
      isSpinActive = true;
      container.dataset.turntableActive = 'true';
      let last = performance.now();
      let phase = builtCard.root.rotation.y;
      const stepSpin = (now: number) => {
        if (!isSpinActive || document.hidden || !isIntersecting) {
          spinRaf = 0;
          return;
        }
        const dt = Math.min(0.05, Math.max(0.001, (now - last) * 0.001));
        last = now;
        phase += dt * 0.62;
        builtCard.root.rotation.y = phase;
        builtCard.root.rotation.x = Math.sin(phase * 1.1) * 0.095;
        builtCard.sweepMaterials.forEach((m) => {
          m.uniforms.uHoverSheen.value = 0.62 + Math.abs(Math.sin(phase * 1.4)) * 0.28;
        });
        requestRender();
        spinRaf = requestAnimationFrame(stepSpin);
      };
      if (spinRaf) cancelAnimationFrame(spinRaf);
      spinRaf = requestAnimationFrame(stepSpin);
    };

    const onVisibility = () => {
      if (document.hidden && spinRaf) {
        cancelAnimationFrame(spinRaf);
        spinRaf = 0;
      } else if (!document.hidden && isSpinActive && isIntersecting && !spinRaf) {
        startTurntable();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    let intObs: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== 'undefined') {
      intObs = new IntersectionObserver((entries) => {
        isIntersecting = entries.some((e) => e.isIntersecting);
        if (!isIntersecting && spinRaf) {
          cancelAnimationFrame(spinRaf);
          spinRaf = 0;
        } else if (isIntersecting && isSpinActive && !document.hidden && !spinRaf) {
          startTurntable();
        }
      });
      intObs.observe(container);
    }

    runtimeRef.current = {
      flyTo,
      zoomBy,
      nudgeOrbit,
      startTurntable,
      stopTurntable: () => stopTurntableInternal(false),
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
      if (tiltRaf) cancelAnimationFrame(tiltRaf);
      document.removeEventListener('visibilitychange', onVisibility);
      intObs?.disconnect();
      resizeObs.disconnect();
      renderer.domElement.removeEventListener('pointermove', onPointerMoveTilt);
      renderer.domElement.removeEventListener('pointerleave', onPointerLeaveTilt);
      controls.removeEventListener('start', onControlsStart);
      controls.removeEventListener('end', onControlsEnd);
      controls.removeEventListener('change', requestRender);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      runtimeRef.current = null;
      pedestalGeo.dispose();
      pedestalMat.dispose();
      rimRingGeo.dispose();
      rimRingMat.dispose();
      controls.dispose();
      builtCard.dispose();
      envRT.dispose();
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
        rt.startTurntable();
      } else {
        rt.stopTurntable();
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
    ? 'flex-1 min-h-[380px]'
    : compactHeight
      ? 'h-[360px] sm:h-[410px]'
      : 'h-[420px] sm:h-[480px]';

  return (
    <div
      data-card-studio="true"
      data-active-preset={activePreset}
      className={
        isExpanded
          ? 'fixed inset-4 z-50 rounded-[20px] bg-[#0D0F14] border border-[#C6A15B]/45 overflow-hidden flex flex-col shadow-2xl'
          : 'rounded-[16px] overflow-hidden border border-[#2B2F3A] bg-[#0D0F14] flex flex-col'
      }
    >
      <div className={`relative w-full ${heightClass} bg-[#111319]`}>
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

        {/* Undocked Bottom Camera & Macro Inspection Bar (0px overlap on 3D card face at all angles) */}
      </div>
      {webglState.supported && (
        <div
          data-card-studio-dock="true"
          className="flex flex-wrap items-center justify-between gap-2 bg-[#0D0F14] border-t border-white/12 px-3 py-2 text-white"
        >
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

          <div className="flex flex-wrap items-center gap-1 border-t sm:border-t-0 sm:border-l border-white/12 pt-1.5 sm:pt-0 sm:pl-2.5">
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
  );
};
