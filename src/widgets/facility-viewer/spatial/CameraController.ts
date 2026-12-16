import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

export type CameraPresetKey = 'OVERVIEW' | 'PILATES' | 'GYM' | 'YOGA' | 'DANCE' | 'PT';

interface CameraPose {
  position: THREE.Vector3;
  target: THREE.Vector3;
}

export const CAMERA_PRESETS: Record<CameraPresetKey, CameraPose> = {
  OVERVIEW: {
    position: new THREE.Vector3(21, 19, 25),
    target: new THREE.Vector3(0, 0.4, 0),
  },
  PILATES: {
    position: new THREE.Vector3(14, 9.5, 13.5),
    target: new THREE.Vector3(4.5, 0.4, 3.2),
  },
  GYM: {
    position: new THREE.Vector3(-14.5, 10.5, 13.5),
    target: new THREE.Vector3(-8.2, 0.5, 0.4),
  },
  YOGA: {
    position: new THREE.Vector3(-12, 9.5, -13),
    target: new THREE.Vector3(-8, 0.4, -4),
  },
  DANCE: {
    position: new THREE.Vector3(12, 9.5, -13),
    target: new THREE.Vector3(7.5, 0.4, -4),
  },
  PT: {
    position: new THREE.Vector3(4, 9, 14),
    target: new THREE.Vector3(0.5, 0.4, 5),
  },
};

export function areaIdToPreset(areaId: string): CameraPresetKey {
  if (areaId === 'area_pilates') return 'PILATES';
  if (areaId === 'area_gym') return 'GYM';
  if (areaId === 'area_yoga') return 'YOGA';
  if (areaId === 'area_dance') return 'DANCE';
  if (areaId === 'area_pt') return 'PT';
  return 'OVERVIEW';
}

export class SpatialCameraController {
  private animating = false;
  private goalPos = new THREE.Vector3();
  private goalTarget = new THREE.Vector3();
  private rafId = 0;

  constructor(
    private camera: THREE.PerspectiveCamera,
    private controls: OrbitControls,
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

  public flyTo(preset: CameraPresetKey) {
    const pose = CAMERA_PRESETS[preset];
    if (!pose) return;
    this.cancel();

    if (this.isReducedMotion) {
      this.camera.position.copy(pose.position);
      this.controls.target.copy(pose.target);
      this.controls.update();
      this.requestRender();
      return;
    }

    this.goalPos.copy(pose.position);
    this.goalTarget.copy(pose.target);
    this.animating = true;
    const step = () => {
      if (!this.animating) return;
      this.camera.position.lerp(this.goalPos, 0.14);
      this.controls.target.lerp(this.goalTarget, 0.14);
      this.controls.update();
      this.requestRender();

      const posDone = this.camera.position.distanceToSquared(this.goalPos) < 0.006;
      const tgtDone = this.controls.target.distanceToSquared(this.goalTarget) < 0.006;
      if (posDone && tgtDone) {
        this.camera.position.copy(this.goalPos);
        this.controls.target.copy(this.goalTarget);
        this.controls.update();
        this.animating = false;
        this.requestRender();
        return;
      }
      this.rafId = requestAnimationFrame(step);
    };
    this.rafId = requestAnimationFrame(step);
  }

  public dispose() {
    this.cancel();
    this.controls.removeEventListener('start', this.cancel);
  }
}
