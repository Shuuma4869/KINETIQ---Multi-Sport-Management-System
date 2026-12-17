import * as THREE from 'three';

export interface SpatialPbrMaterialBank {
  plinthConcrete: THREE.MeshStandardMaterial;
  architectureWall: THREE.MeshStandardMaterial;
  graphiteSteel: THREE.MeshStandardMaterial;
  brushedChrome: THREE.MeshStandardMaterial;
  europeanOak: THREE.MeshStandardMaterial;
  darkWalnut: THREE.MeshStandardMaterial;
  speckledRubber: THREE.MeshStandardMaterial;
  upholsteryCarbon: THREE.MeshStandardMaterial;
  upholsteryWarmSand: THREE.MeshStandardMaterial;
  wovenMat: THREE.MeshStandardMaterial;
  glazedGlass: THREE.MeshPhysicalMaterial;
  studioMirror: THREE.MeshPhysicalMaterial;
  solarBrass: THREE.MeshStandardMaterial;
  treadmillBelt: THREE.MeshStandardMaterial;
  foliageGreen: THREE.MeshStandardMaterial;
  terracottaPlanter: THREE.MeshStandardMaterial;
  stoneReception: THREE.MeshStandardMaterial;
  dispose: () => void;
}

function makeCanvas(size = 256): [HTMLCanvasElement, CanvasRenderingContext2D] | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  return [canvas, ctx];
}

function createProceduralTexture(
  painter: (ctx: CanvasRenderingContext2D, size: number) => void,
  repeatX = 2,
  repeatY = 2,
  isColor = true,
  size = 256,
): THREE.CanvasTexture | null {
  const created = makeCanvas(size);
  if (!created) return null;
  const [canvas, ctx] = created;
  painter(ctx, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// Deterministic pseudo-random helper so material textures never flicker
function hash2d(seed: number): number {
  const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

export function createSpatialPbrMaterialBank(): SpatialPbrMaterialBank {
  const textures: THREE.Texture[] = [];
  const materials: THREE.Material[] = [];

  const trackTex = (t: THREE.CanvasTexture | null) => {
    if (t) textures.push(t);
    return t ?? undefined;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // 1. European Oak plank diffuse + subtle grain
  const oakTex = trackTex(
    createProceduralTexture((ctx, s) => {
      ctx.fillStyle = '#C89E6E';
      ctx.fillRect(0, 0, s, s);
      const planks = 6;
      const pw = s / planks;
      for (let i = 0; i < planks; i += 1) {
        const tone = (hash2d(i + 1) - 0.5) * 18;
        ctx.fillStyle = `rgb(${200 + tone}, ${158 + tone * 0.8}, ${110 + tone * 0.6})`;
        ctx.fillRect(i * pw, 0, pw - 1.5, s);
        ctx.fillStyle = 'rgba(110, 74, 42, 0.14)';
        for (let g = 0; g < 18; g += 1) {
          const gx = i * pw + hash2d(i * 31 + g) * (pw - 3);
          ctx.fillRect(gx, 0, 1.2, s);
        }
        ctx.fillStyle = 'rgba(78, 52, 28, 0.25)';
        ctx.fillRect(i * pw + pw - 1.5, 0, 1.5, s);
      }
    }, 3, 3),
  );

  // 2. Honed Architectural Concrete diffuse
  const concreteTex = trackTex(
    createProceduralTexture((ctx, s) => {
      ctx.fillStyle = '#ECEEF2';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 650; i += 1) {
        const x = hash2d(i * 1.1) * s;
        const y = hash2d(i * 2.3) * s;
        const r = 1 + hash2d(i * 3.7) * 2.4;
        const shade = 220 + Math.floor(hash2d(i * 5.1) * 24);
        ctx.fillStyle = `rgba(${shade}, ${shade + 2}, ${shade + 5}, 0.35)`;
        ctx.fillRect(x, y, r, r);
      }
      ctx.strokeStyle = 'rgba(205, 209, 217, 0.32)';
      ctx.lineWidth = 1;
      ctx.strokeRect(0.5, 0.5, s - 1, s - 1);
    }, 6, 6),
  );

  // 3. Speckled Commercial Gym Rubber
  const rubberTex = trackTex(
    createProceduralTexture((ctx, s) => {
      ctx.fillStyle = '#2A2D34';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 900; i += 1) {
        const x = hash2d(i * 4.3) * s;
        const y = hash2d(i * 7.9) * s;
        const isWarm = i % 11 === 0;
        ctx.fillStyle = isWarm ? 'rgba(245, 183, 0, 0.25)' : 'rgba(180, 185, 196, 0.22)';
        ctx.fillRect(x, y, 1.8, 1.8);
      }
    }, 4, 4),
  );

  // 4. Brushed Anodized Steel grain (roughness & diffuse)
  const brushedSteelTex = trackTex(
    createProceduralTexture((ctx, s) => {
      ctx.fillStyle = '#C7CCD4';
      ctx.fillRect(0, 0, s, s);
      for (let y = 0; y < s; y += 2) {
        const alpha = 0.04 + hash2d(y) * 0.09;
        ctx.fillStyle = y % 4 === 0 ? `rgba(255,255,255,${alpha})` : `rgba(80,86,98,${alpha})`;
        ctx.fillRect(0, y, s, 1);
      }
    }, 2, 2),
  );

  const plinthConcrete = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#F3F4F7',
      map: concreteTex,
      roughness: 0.84,
      metalness: 0.02,
    }),
  );

  const architectureWall = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#25272C',
      roughness: 0.62,
      metalness: 0.14,
    }),
  );

  const graphiteSteel = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#1E2026',
      roughness: 0.36,
      metalness: 0.72,
    }),
  );

  const brushedChrome = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#D8DCE3',
      map: brushedSteelTex,
      roughness: 0.22,
      metalness: 0.88,
    }),
  );

  const europeanOak = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#D1AA7B',
      map: oakTex,
      roughness: 0.56,
      metalness: 0.03,
    }),
  );

  const darkWalnut = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#7B5A3C',
      map: oakTex,
      roughness: 0.54,
      metalness: 0.04,
    }),
  );

  const speckledRubber = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#343740',
      map: rubberTex,
      roughness: 0.78,
      metalness: 0.08,
    }),
  );

  const upholsteryCarbon = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#202229',
      roughness: 0.58,
      metalness: 0.06,
    }),
  );

  const upholsteryWarmSand = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#DED6C8',
      roughness: 0.66,
      metalness: 0.03,
    }),
  );

  const wovenMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#D7D0E4',
      roughness: 0.88,
      metalness: 0.02,
    }),
  );

  const glazedGlass = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: '#DCE7F8',
      roughness: 0.08,
      metalness: 0.06,
      transparent: true,
      opacity: 0.28,
      clearcoat: 0.85,
      clearcoatRoughness: 0.1,
      depthWrite: false,
    }),
  );

  const studioMirror = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: '#E9EEF6',
      roughness: 0.06,
      metalness: 0.92,
      clearcoat: 0.9,
      clearcoatRoughness: 0.08,
    }),
  );

  const solarBrass = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#F5B700',
      emissive: '#FFD43B',
      emissiveIntensity: 0.24,
      roughness: 0.26,
      metalness: 0.65,
    }),
  );

  const treadmillBelt = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#191B20',
      map: rubberTex,
      roughness: 0.72,
      metalness: 0.05,
    }),
  );

  const foliageGreen = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#3F6A4A',
      roughness: 0.75,
      metalness: 0.02,
    }),
  );

  const terracottaPlanter = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#C7CCD3',
      roughness: 0.7,
      metalness: 0.04,
    }),
  );

  const stoneReception = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#E4E6EB',
      map: concreteTex,
      roughness: 0.44,
      metalness: 0.06,
    }),
  );

  return {
    plinthConcrete,
    architectureWall,
    graphiteSteel,
    brushedChrome,
    europeanOak,
    darkWalnut,
    speckledRubber,
    upholsteryCarbon,
    upholsteryWarmSand,
    wovenMat,
    glazedGlass,
    studioMirror,
    solarBrass,
    treadmillBelt,
    foliageGreen,
    terracottaPlanter,
    stoneReception,
    dispose: () => {
      textures.forEach((t) => t.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
