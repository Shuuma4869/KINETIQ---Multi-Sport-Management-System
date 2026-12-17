import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  areaIdToCanonicalPreset,
  CanonicalCameraPresetKey,
  CanonicalSpatialFacility,
} from './model/canonicalFacility';

export type CameraPresetKey = CanonicalCameraPresetKey;

export function areaIdToPreset(areaId: string): CameraPresetKey {
  return areaIdToCanonicalPreset(areaId);
}

export class SpatialCameraController {
  private animating = false;
  private goalPos = new THREE.Vector3();
  private goalTarget = new THREE.Vector3();
  private rafId = 0;
  private lastTimeMs = 0;

  constructor(
    private camera: THREE.PerspectiveCamera,
    private controls: OrbitControls,
    private facility: CanonicalSpatialFacility,
    private requestRender: () => void,
    private isReducedMotion = false,
  ) {
    this.controls.addEventListener('start', this.cancel);
  }

  public cancel = () => {
    this.animating = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
  };

  private animateTo(pos: THREE.Vector3, target: THREE.Vector3) {
    this.cancel();

    if (this.isReducedMotion) {
      this.camera.position.copy(pos);
      this.controls.target.copy(target);
      this.controls.update();
      this.requestRender();
      return;
    }

    this.goalPos.copy(pos);
    this.goalTarget.copy(target);
    this.animating = true;
    this.lastTimeMs = performance.now();

    const step = (nowMs: number) => {
      if (!this.animating) return;
      const dt = Math.min(0.05, Math.max(0.001, (nowMs - this.lastTimeMs) * 0.001));
      this.lastTimeMs = nowMs;
      const alpha = 1 - Math.exp(-8.5 * dt);

      this.camera.position.lerp(this.goalPos, alpha);
      this.controls.target.lerp(this.goalTarget, alpha);
      this.controls.update();
      this.requestRender();

      const posDone = this.camera.position.distanceToSquared(this.goalPos) < 0.006;
      const tgtDone = this.controls.target.distanceToSquared(this.goalTarget) < 0.006;
      if (posDone && tgtDone) {
        this.camera.position.copy(this.goalPos);
        this.controls.target.copy(this.goalTarget);
        this.controls.update();
        this.animating = false;
        this.rafId = 0;
        this.requestRender();
        return;
      }
      this.rafId = requestAnimationFrame(step);
    };
    this.rafId = requestAnimationFrame(step);
  }

  public flyTo(preset: CameraPresetKey) {
    const anchor = this.facility.cameraAnchors[preset] ?? this.facility.cameraAnchors.OVERVIEW;
    const pos = new THREE.Vector3(...anchor.position);
    const target = new THREE.Vector3(...anchor.target);
    this.animateTo(pos, target);
  }

  public focusPoint(target: THREE.Vector3, offset = new THREE.Vector3(3.1, 3.3, 4.0)) {
    const goalCam = target.clone().add(offset);
    goalCam.y = Math.max(2.4, goalCam.y);
    this.animateTo(goalCam, target);
  }

  public dispose() {
    this.cancel();
    this.controls.removeEventListener('start', this.cancel);
  }
}
