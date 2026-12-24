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
uniform vec3 uPrevOverlayColor;
uniform float uOverlayMix;
uniform float uPrevOverlayMix;
uniform float uTransition;
uniform float uRatio;
uniform float uOverCapacity;
uniform float uTime;

void main() {
  vec2 centered = vUv - 0.5;
  float maxEdge = max(abs(centered.x), abs(centered.y));
  float borderBand = smoothstep(0.455, 0.495, maxEdge);

  // Fine architectural floor tile modular lines
  vec2 gridUv = fract(vUv * 8.0);
  float lineX = 1.0 - smoothstep(0.0, 0.03, min(gridUv.x, 1.0 - gridUv.x));
  float lineY = 1.0 - smoothstep(0.0, 0.03, min(gridUv.y, 1.0 - gridUv.y));
  float gridLine = max(lineX, lineY) * 0.055;

  // Honest flat-per-zone color interpolation (never faking spatial position heatmaps)
  float effectiveMix = mix(uPrevOverlayMix, uOverlayMix, clamp(uTransition, 0.0, 1.0));
  vec3 metricTone = mix(uPrevOverlayColor, uOverlayColor, clamp(uTransition, 0.0, 1.0));

  vec3 withGrid = mix(metricTone, metricTone * 0.78, gridLine * 1.4);

  // Subtle perimeter fill-ratio frame bar along outer 4% border; Crimson alert tint if > 100%
  vec3 frameColor = uOverCapacity > 0.5
    ? vec3(0.76, 0.14, 0.10)
    : mix(metricTone * 0.85, metricTone, clamp(uRatio, 0.25, 1.0));
  vec3 finalColor = mix(withGrid, frameColor, borderBand * (0.65 + 0.30 * uOverCapacity));

  // Preserve underlying PBR Oak/Rubber/Concrete textures (0% wash in STANDARD mode, clear translucent data layer when active)
  float surfaceAlpha = mix(0.0, 0.36, clamp(effectiveMix, 0.0, 1.0));
  float borderAlpha = effectiveMix > 0.05 ? (0.86 + 0.12 * uOverCapacity) : 0.0;
  float finalAlpha = max(surfaceAlpha, borderBand * borderAlpha);

  if (finalAlpha < 0.01) discard;
  gl_FragColor = vec4(finalColor, finalAlpha);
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

  float pulse = 0.88 + 0.12 * sin(uTime * 3.0);
  float outerBand = 1.0 - smoothstep(0.010, 0.036, borderDist);
  float innerGlow = (1.0 - smoothstep(0.0, 0.095, borderDist)) * 0.18;
  float alpha = clamp((outerBand * 0.94 + innerGlow) * uActive * pulse, 0.0, 0.96);

  gl_FragColor = vec4(uRimColor, alpha);
}
`;

const MAINTENANCE_STRIPE_FRAG = /* glsl */ `
precision mediump float;
varying vec2 vUv;
uniform float uTime;

void main() {
  float wave = fract((vUv.x + vUv.y) * 5.0 - uTime * 0.3);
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
  uPrevOverlayColor: THREE.IUniform<THREE.Color>;
  uOverlayMix: THREE.IUniform<number>;
  uPrevOverlayMix: THREE.IUniform<number>;
  uTransition: THREE.IUniform<number>;
  uRatio: THREE.IUniform<number>;
  uOverCapacity: THREE.IUniform<number>;
  uTime: THREE.IUniform<number>;
}

export function createZoneOverlayShaderMaterial(baseHex: string): THREE.ShaderMaterial {
  const uniforms: ZoneOverlayShaderUniforms = {
    uBaseColor: { value: new THREE.Color(baseHex || '#F7F8FA') },
    uOverlayColor: { value: new THREE.Color('#FFF7D6') },
    uPrevOverlayColor: { value: new THREE.Color(baseHex || '#F7F8FA') },
    uOverlayMix: { value: 0 },
    uPrevOverlayMix: { value: 0 },
    uTransition: { value: 1 },
    uRatio: { value: 0 },
    uOverCapacity: { value: 0 },
    uTime: { value: 0 },
  };
  return new THREE.ShaderMaterial({
    vertexShader: ZONE_OVERLAY_VERT,
    fragmentShader: ZONE_OVERLAY_FRAG,
    uniforms,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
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
    depthTest: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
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
