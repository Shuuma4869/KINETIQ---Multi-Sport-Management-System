import * as THREE from 'three';

const ZONE_OVERLAY_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const ZONE_OVERLAY_FRAG = /* glsl */ `
precision mediump float;
varying vec2 vUv;
uniform vec3 uBaseColor;
uniform vec3 uOverlayColor;
uniform float uOverlayMix;
uniform float uRatio;
uniform float uTime;

void main() {
  vec2 centered = vUv - 0.5;
  float dist = length(centered) * 1.414;
  float edge = smoothstep(0.45, 0.5, max(abs(centered.x), abs(centered.y)));

  // Subtle architectural tile lines every 10% UV
  vec2 gridUv = fract(vUv * 8.0);
  float lineX = 1.0 - smoothstep(0.0, 0.035, min(gridUv.x, 1.0 - gridUv.x));
  float lineY = 1.0 - smoothstep(0.0, 0.035, min(gridUv.y, 1.0 - gridUv.y));
  float gridLine = max(lineX, lineY) * 0.065;

  // Radial metric warmth when overlay active
  float radial = clamp(1.0 - dist * 0.45, 0.35, 1.0) * (0.4 + 0.6 * uRatio);
  vec3 metricTone = mix(uBaseColor, uOverlayColor, clamp(uOverlayMix * (0.55 + 0.45 * radial), 0.0, 1.0));
  vec3 withGrid = mix(metricTone, metricTone * 0.90, gridLine);
  vec3 finalColor = mix(withGrid, vec3(0.78, 0.80, 0.84), edge * 0.45);

  gl_FragColor = vec4(finalColor, 0.96);
}
`;

const SELECTION_RIM_FRAG = /* glsl */ `
precision mediump float;
varying vec2 vUv;
uniform vec3 uRimColor;
uniform float uActive;
uniform float uTime;

void main() {
  if (uActive < 0.01) discard;
  float dx = min(vUv.x, 1.0 - vUv.x);
  float dy = min(vUv.y, 1.0 - vUv.y);
  float borderDist = min(dx, dy);

  float pulse = 0.85 + 0.15 * sin(uTime * 3.2);
  float outerBand = 1.0 - smoothstep(0.012, 0.045, borderDist);
  float innerGlow = (1.0 - smoothstep(0.0, 0.12, borderDist)) * 0.22;
  float alpha = clamp((outerBand * 0.92 + innerGlow) * uActive * pulse, 0.0, 0.95);

  gl_FragColor = vec4(uRimColor, alpha);
}
`;

const MAINTENANCE_STRIPE_FRAG = /* glsl */ `
precision mediump float;
varying vec2 vUv;
uniform float uTime;

void main() {
  float wave = fract((vUv.x + vUv.y) * 6.0 - uTime * 0.35);
  float stripe = step(0.5, wave);
  vec3 crimson = vec3(0.706, 0.137, 0.094);
  vec3 amber = vec3(0.961, 0.718, 0.0);
  vec3 col = mix(crimson, amber, stripe * 0.85);
  gl_FragColor = vec4(col, 0.92);
}
`;

export interface ZoneOverlayShaderUniforms {
  [uniform: string]: THREE.IUniform<unknown>;
  uBaseColor: THREE.IUniform<THREE.Color>;
  uOverlayColor: THREE.IUniform<THREE.Color>;
  uOverlayMix: THREE.IUniform<number>;
  uRatio: THREE.IUniform<number>;
  uTime: THREE.IUniform<number>;
}

export function createZoneOverlayShaderMaterial(baseHex: string): THREE.ShaderMaterial {
  const uniforms: ZoneOverlayShaderUniforms = {
    uBaseColor: { value: new THREE.Color(baseHex || '#F7F8FA') },
    uOverlayColor: { value: new THREE.Color('#FFF7D6') },
    uOverlayMix: { value: 0 },
    uRatio: { value: 0 },
    uTime: { value: 0 },
  };
  return new THREE.ShaderMaterial({
    vertexShader: ZONE_OVERLAY_VERT,
    fragmentShader: ZONE_OVERLAY_FRAG,
    uniforms,
    transparent: true,
  });
}

export function createSelectionRimShaderMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: ZONE_OVERLAY_VERT,
    fragmentShader: SELECTION_RIM_FRAG,
    uniforms: {
      uRimColor: { value: new THREE.Color('#F5B700') },
      uActive: { value: 0 },
      uTime: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
  });
}

export function createMaintenanceStripeMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: ZONE_OVERLAY_VERT,
    fragmentShader: MAINTENANCE_STRIPE_FRAG,
    uniforms: {
      uTime: { value: 0 },
    },
    transparent: true,
  });
}
