import * as THREE from 'three';

export interface SpatialPbrMaterialBank {
  plinthConcrete: THREE.MeshStandardMaterial;
  galleryPlaster: THREE.MeshStandardMaterial;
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
  frostedGlass: THREE.MeshPhysicalMaterial;
  studioMirror: THREE.MeshPhysicalMaterial;
  solarBrass: THREE.MeshStandardMaterial;
  warmLightEmissive: THREE.MeshStandardMaterial;
  crimsonPlate: THREE.MeshStandardMaterial;
  treadmillBelt: THREE.MeshStandardMaterial;
  foliageGreen: THREE.MeshStandardMaterial;
  terracottaPlanter: THREE.MeshStandardMaterial;
  stoneReception: THREE.MeshStandardMaterial;
  contactShadow: THREE.MeshBasicMaterial;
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

function hash2d(seed: number): number {
  const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/**
 * Synthesizes a genuine tangent-space RGB normal map from a procedural scalar heightfield h(u, v) in [0..1].
 */
function createNormalMapTexture(
  heightAt: (x: number, y: number, size: number) => number,
  repeatX = 2,
  repeatY = 2,
  strength = 2.2,
  size = 128,
): THREE.CanvasTexture | null {
  const created = makeCanvas(size);
  if (!created) return null;
  const [canvas, ctx] = created;
  const img = ctx.createImageData(size, size);
  const data = img.data;

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const ym = (y - 1 + size) % size;
      const yp = (y + 1) % size;

      const dx = (heightAt(xp, y, size) - heightAt(xm, y, size)) * strength;
      const dy = (heightAt(x, yp, size) - heightAt(x, ym, size)) * strength;
      const invLen = 1 / Math.hypot(dx, dy, 1);

      const nx = -dx * invLen;
      const ny = -dy * invLen;
      const nz = invLen;

      const idx = (y * size + x) * 4;
      data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createSoftContactShadowTexture(size = 128): THREE.CanvasTexture | null {
  const created = makeCanvas(size);
  if (!created) return null;
  const [canvas, ctx] = created;
  ctx.clearRect(0, 0, size, size);
  const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.08, size / 2, size / 2, size * 0.5);
  grad.addColorStop(0, 'rgba(18, 20, 26, 0.34)');
  grad.addColorStop(0.58, 'rgba(18, 20, 26, 0.16)');
  grad.addColorStop(1, 'rgba(18, 20, 26, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createSpatialPbrMaterialBank(): SpatialPbrMaterialBank {
  const textures: THREE.Texture[] = [];
  const materials: THREE.Material[] = [];

  const trackTex = (t: THREE.CanvasTexture | null) => {
    if (t) textures.push(t);
    return t;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // 1. European Oak plank diffuse + tangent-space normal + roughness
  const oakTex = trackTex(
    createProceduralTexture((ctx, s) => {
      ctx.fillStyle = '#CFA677';
      ctx.fillRect(0, 0, s, s);
      const planks = 6;
      const pw = s / planks;
      for (let i = 0; i < planks; i += 1) {
        const tone = (hash2d(i + 1) - 0.5) * 16;
        ctx.fillStyle = `rgb(${208 + tone}, ${167 + tone * 0.8}, ${118 + tone * 0.6})`;
        ctx.fillRect(i * pw, 0, pw - 1.5, s);
        ctx.fillStyle = 'rgba(118, 78, 42, 0.13)';
        for (let g = 0; g < 22; g += 1) {
          const gx = i * pw + hash2d(i * 31 + g) * (pw - 3);
          ctx.fillRect(gx, 0, 1.1, s);
        }
        ctx.fillStyle = 'rgba(84, 54, 28, 0.28)';
        ctx.fillRect(i * pw + pw - 1.5, 0, 1.5, s);
      }
    }, 3, 3),
  );

  const oakNormal = trackTex(
    createNormalMapTexture((x, y, s) => {
      const planks = 6;
      const pw = s / planks;
      const localX = x % pw;
      if (localX < 1.5 || localX > pw - 1.5) return 0.15;
      const grain = Math.sin((x * 0.85 + Math.sin(y * 0.08) * 3.0)) * 0.08;
      return 0.75 + grain;
    }, 3, 3, 2.0),
  );

  // 2. Honed Architectural Concrete diffuse + micro-pitted normal
  const concreteTex = trackTex(
    createProceduralTexture((ctx, s) => {
      ctx.fillStyle = '#EFEFF2';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 700; i += 1) {
        const x = hash2d(i * 1.1) * s;
        const y = hash2d(i * 2.3) * s;
        const r = 1 + hash2d(i * 3.7) * 2.2;
        const shade = 224 + Math.floor(hash2d(i * 5.1) * 22);
        ctx.fillStyle = `rgba(${shade}, ${shade + 1}, ${shade + 4}, 0.34)`;
        ctx.fillRect(x, y, r, r);
      }
      ctx.strokeStyle = 'rgba(202, 206, 214, 0.35)';
      ctx.lineWidth = 1;
      ctx.strokeRect(0.5, 0.5, s - 1, s - 1);
    }, 6, 6),
  );

  const concreteNormal = trackTex(
    createNormalMapTexture((x, y, s) => {
      const border = x <= 1 || y <= 1 || x >= s - 2 || y >= s - 2 ? 0.35 : 0.8;
      return border + (hash2d(x * 19 + y * 73) - 0.5) * 0.08;
    }, 6, 6, 1.4),
  );

  // 3. Speckled Commercial Gym Rubber + pebble normal
  const rubberTex = trackTex(
    createProceduralTexture((ctx, s) => {
      ctx.fillStyle = '#262930';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 950; i += 1) {
        const x = hash2d(i * 4.3) * s;
        const y = hash2d(i * 7.9) * s;
        const isWarm = i % 10 === 0;
        ctx.fillStyle = isWarm ? 'rgba(245, 183, 0, 0.28)' : 'rgba(186, 192, 204, 0.22)';
        ctx.fillRect(x, y, 1.8, 1.8);
      }
    }, 5, 5),
  );

  const rubberNormal = trackTex(
    createNormalMapTexture((x, y) => 0.5 + (hash2d(x * 37 + y * 91) - 0.5) * 0.26, 5, 5, 1.6),
  );

  // 4. Brushed Anodized Steel grain + anisotropic normal
  const brushedSteelTex = trackTex(
    createProceduralTexture((ctx, s) => {
      ctx.fillStyle = '#CFD4DC';
      ctx.fillRect(0, 0, s, s);
      for (let y = 0; y < s; y += 1) {
        const alpha = 0.04 + hash2d(y * 3) * 0.09;
        ctx.fillStyle = y % 2 === 0 ? `rgba(255,255,255,${alpha})` : `rgba(82,88,100,${alpha})`;
        ctx.fillRect(0, y, s, 1);
      }
    }, 2, 2),
  );

  const brushedNormal = trackTex(
    createNormalMapTexture((_x, y) => 0.5 + Math.sin(y * 1.7) * 0.12, 2, 2, 1.3),
  );

  const contactShadowTex = trackTex(createSoftContactShadowTexture(128));

  const plinthConcrete = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#F4F5F8',
      map: concreteTex,
      normalMap: concreteNormal,
      normalScale: new THREE.Vector2(0.35, 0.35),
      roughness: 0.82,
      metalness: 0.03,
    }),
  );

  const galleryPlaster = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#F6F5F0',
      normalMap: concreteNormal,
      normalScale: new THREE.Vector2(0.18, 0.18),
      roughness: 0.76,
      metalness: 0.02,
    }),
  );

  const architectureWall = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#2B2E36',
      normalMap: concreteNormal,
      normalScale: new THREE.Vector2(0.25, 0.25),
      roughness: 0.58,
      metalness: 0.16,
    }),
  );

  const graphiteSteel = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#1A1C22',
      normalMap: brushedNormal,
      normalScale: new THREE.Vector2(0.22, 0.22),
      roughness: 0.32,
      metalness: 0.78,
    }),
  );

  const brushedChrome = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#DCE0E8',
      map: brushedSteelTex,
      normalMap: brushedNormal,
      normalScale: new THREE.Vector2(0.3, 0.3),
      roughness: 0.2,
      metalness: 0.9,
    }),
  );

  const europeanOak = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#D6AE7E',
      map: oakTex,
      normalMap: oakNormal,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.5,
      metalness: 0.04,
    }),
  );

  const darkWalnut = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#6E4F35',
      map: oakTex,
      normalMap: oakNormal,
      normalScale: new THREE.Vector2(0.4, 0.4),
      roughness: 0.48,
      metalness: 0.05,
    }),
  );

  const speckledRubber = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#30333C',
      map: rubberTex,
      normalMap: rubberNormal,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.76,
      metalness: 0.08,
    }),
  );

  const upholsteryCarbon = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#22252D',
      normalMap: rubberNormal,
      normalScale: new THREE.Vector2(0.16, 0.16),
      roughness: 0.52,
      metalness: 0.08,
    }),
  );

  const upholsteryWarmSand = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#E6DFD3',
      normalMap: rubberNormal,
      normalScale: new THREE.Vector2(0.14, 0.14),
      roughness: 0.6,
      metalness: 0.03,
    }),
  );

  const wovenMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#CFC8DF',
      normalMap: rubberNormal,
      normalScale: new THREE.Vector2(0.3, 0.3),
      roughness: 0.85,
      metalness: 0.02,
    }),
  );

  const glazedGlass = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: '#DCE8FA',
      roughness: 0.06,
      metalness: 0.08,
      transparent: true,
      opacity: 0.26,
      clearcoat: 0.9,
      clearcoatRoughness: 0.08,
      depthWrite: false,
    }),
  );

  const frostedGlass = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: '#EEF3FA',
      roughness: 0.38,
      metalness: 0.04,
      transparent: true,
      opacity: 0.46,
      depthWrite: false,
    }),
  );

  const studioMirror = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: '#EBF0F7',
      roughness: 0.05,
      metalness: 0.94,
      clearcoat: 0.95,
      clearcoatRoughness: 0.06,
    }),
  );

  const solarBrass = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#E5AE10',
      emissive: '#FFD43B',
      emissiveIntensity: 0.18,
      roughness: 0.24,
      metalness: 0.76,
    }),
  );

  const warmLightEmissive = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#FFF8E7',
      emissive: '#FFE8B3',
      emissiveIntensity: 0.85,
      roughness: 0.2,
      metalness: 0.05,
    }),
  );

  const crimsonPlate = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#8F241E',
      roughness: 0.42,
      metalness: 0.18,
    }),
  );

  const treadmillBelt = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#181A1F',
      map: rubberTex,
      normalMap: rubberNormal,
      normalScale: new THREE.Vector2(0.35, 0.35),
      roughness: 0.7,
      metalness: 0.06,
    }),
  );

  const foliageGreen = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#3D6B48',
      roughness: 0.72,
      metalness: 0.02,
    }),
  );

  const terracottaPlanter = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#D5D8DF',
      map: concreteTex,
      roughness: 0.68,
      metalness: 0.04,
    }),
  );

  const stoneReception = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#EAECEF',
      map: concreteTex,
      normalMap: concreteNormal,
      normalScale: new THREE.Vector2(0.3, 0.3),
      roughness: 0.38,
      metalness: 0.08,
    }),
  );

  const contactShadow = trackMat(
    new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    }),
  );

  return {
    plinthConcrete,
    galleryPlaster,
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
    frostedGlass,
    studioMirror,
    solarBrass,
    warmLightEmissive,
    crimsonPlate,
    treadmillBelt,
    foliageGreen,
    terracottaPlanter,
    stoneReception,
    contactShadow,
    dispose: () => {
      textures.forEach((t) => t.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
