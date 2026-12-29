import * as THREE from 'three';
import {
  CardArtworkVersion,
  CardEngravingPattern,
  CardFinishPreset,
  MembershipTierCode,
} from '../../domains/shared/types';

export interface CardPersonalizationPayload {
  holderName: string;
  memberCodeDisplay: string;
  cardNumber: string;
  issuedLabel: string;
  validUntilLabel?: string;
  qrSeed: string;
  isSpecimen: boolean;
}

export interface CardFinishVisualSpec {
  baseTopHex: string;
  baseBottomHex: string;
  edgeMetalHex: string;
  reliefMetalHex: string;
  reliefEmissiveHex: string;
  textPrimaryHex: string;
  textSecondaryHex: string;
  roughness: number;
  metalness: number;
  reliefRoughness: number;
  reliefMetalness: number;
  clearcoat: number;
  sweepTintHex: string;
}

export const CARD_FINISH_SPECS: Record<CardFinishPreset, CardFinishVisualSpec> = {
  SATIN_PLATINUM: {
    baseTopHex: '#F2F5FA',
    baseBottomHex: '#C6D0DE',
    edgeMetalHex: '#DCE2EC',
    reliefMetalHex: '#F7F9FC',
    reliefEmissiveHex: '#252830',
    textPrimaryHex: '#15171C',
    textSecondaryHex: '#464C58',
    roughness: 0.28,
    metalness: 0.88,
    reliefRoughness: 0.16,
    reliefMetalness: 0.95,
    clearcoat: 0.48,
    sweepTintHex: '#FFFFFF',
  },
  BRUSHED_TITANIUM: {
    baseTopHex: '#7A88A0',
    baseBottomHex: '#3B4457',
    edgeMetalHex: '#BAC5D8',
    reliefMetalHex: '#F0F4FA',
    reliefEmissiveHex: '#1A2438',
    textPrimaryHex: '#F5F8FD',
    textSecondaryHex: '#CBD8EE',
    roughness: 0.22,
    metalness: 0.92,
    reliefRoughness: 0.14,
    reliefMetalness: 0.96,
    clearcoat: 0.65,
    sweepTintHex: '#D8EAFF',
  },
  CARBON_BRUSHED_GOLD: {
    baseTopHex: '#1F232C',
    baseBottomHex: '#0B0D12',
    edgeMetalHex: '#D8B465',
    reliefMetalHex: '#E6C073',
    reliefEmissiveHex: '#42300E',
    textPrimaryHex: '#F7F1E5',
    textSecondaryHex: '#DFBC70',
    roughness: 0.26,
    metalness: 0.86,
    reliefRoughness: 0.16,
    reliefMetalness: 0.95,
    clearcoat: 0.74,
    sweepTintHex: '#F7DF9F',
  },
  OBSIDIAN_MIRROR_GOLD: {
    baseTopHex: '#101218',
    baseBottomHex: '#030407',
    edgeMetalHex: '#EDC66A',
    reliefMetalHex: '#F9DC8E',
    reliefEmissiveHex: '#5A410F',
    textPrimaryHex: '#FCF7EC',
    textSecondaryHex: '#F2CC74',
    roughness: 0.15,
    metalness: 0.94,
    reliefRoughness: 0.09,
    reliefMetalness: 0.99,
    clearcoat: 0.96,
    sweepTintHex: '#FFEBA8',
  },
};

function hashNum(seed: number): number {
  const x = Math.sin(seed * 91.7 + 17.3) * 43758.5453;
  return x - Math.floor(x);
}

function drawEngravingPattern(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  pattern: CardEngravingPattern,
  strokeStyle: string,
) {
  ctx.save();
  ctx.strokeStyle = strokeStyle;
  ctx.lineWidth = 1.15;

  if (pattern === 'LINEAR_PRECISION') {
    for (let y = 36; y < h - 36; y += 14) {
      ctx.beginPath();
      ctx.moveTo(40, y);
      ctx.lineTo(w - 40, y);
      ctx.stroke();
    }
  } else if (pattern === 'ANISOTROPIC_GRID') {
    for (let x = -h; x < w + h; x += 22) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + h * 0.65, h);
      ctx.stroke();
    }
    ctx.strokeRect(34, 34, w - 68, h - 68);
  } else if (pattern === 'RADIAL_STRATA') {
    const cx = w * 0.78;
    const cy = h * 0.36;
    for (let r = 48; r < 680; r += 20) {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else {
    // GUILLOCHE_WAVE — original mathematical sinusoidal security rosette waves
    for (let phase = 0; phase < 14; phase += 1) {
      ctx.beginPath();
      const baseY = h * 0.24 + phase * 26;
      for (let x = 24; x <= w - 24; x += 6) {
        const t = (x / w) * Math.PI * 4;
        const y =
          baseY +
          Math.sin(t + phase * 0.48) * 24 +
          Math.cos(t * 2.5 - phase * 0.35) * 11;
        if (x === 24) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }
  ctx.restore();
}

const engravingCanvasCache = new Map<
  CardEngravingPattern,
  { nCanvas: HTMLCanvasElement; rCanvas: HTMLCanvasElement }
>();

/**
 * Generates a paired 1024x646 tangent-space normal map + PBR roughness map matching
 * brushed stainless/carbon metal grain and recessed laser-etched security engraving grooves.
 * Caches the backing 2D canvases per pattern so tier switches stay instant (<2ms) while
 * returning fresh CanvasTexture wrappers safe for WebGL disposal.
 */
export function createCardEngravingMaps(pattern: CardEngravingPattern): {
  normalMap: THREE.CanvasTexture | null;
  roughnessMap: THREE.CanvasTexture | null;
} {
  if (typeof document === 'undefined') return { normalMap: null, roughnessMap: null };

  let pair = engravingCanvasCache.get(pattern);
  if (!pair) {
    const w = 1024;
    const h = 646;
    const hCanvas = document.createElement('canvas');
    hCanvas.width = w;
    hCanvas.height = h;
    const hCtx = hCanvas.getContext('2d');
    if (!hCtx) return { normalMap: null, roughnessMap: null };

    // Mid-height brushed metallic baseline
    hCtx.fillStyle = 'rgb(186,186,186)';
    hCtx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 1) {
      const v = 176 + Math.floor(hashNum(y * 3.1) * 18);
      hCtx.fillStyle = `rgb(${v},${v},${v})`;
      hCtx.fillRect(0, y, w, 1);
    }

    // Carved darker engraving grooves (lower height -> recessed normal bevel + matte roughness!)
    drawEngravingPattern(hCtx, w, h, pattern, 'rgba(58, 58, 58, 0.88)');

    const src = hCtx.getImageData(0, 0, w, h).data;
    const nCanvas = document.createElement('canvas');
    nCanvas.width = w;
    nCanvas.height = h;
    const nCtx = nCanvas.getContext('2d');
    const rCanvas = document.createElement('canvas');
    rCanvas.width = w;
    rCanvas.height = h;
    const rCtx = rCanvas.getContext('2d');
    if (!nCtx || !rCtx) return { normalMap: null, roughnessMap: null };

    const outN = nCtx.createImageData(w, h);
    const dstN = outN.data;
    const outR = rCtx.createImageData(w, h);
    const dstR = outR.data;

    const sample = (x: number, y: number) => {
      const cx = Math.max(0, Math.min(w - 1, x));
      const cy = Math.max(0, Math.min(h - 1, y));
      return src[(cy * w + cx) * 4] / 255;
    };

    const strength = 3.2;
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const hVal = sample(x, y);
        const dx = (sample(x + 1, y) - sample(x - 1, y)) * strength;
        const dy = (sample(x, y + 1) - sample(x, y - 1)) * strength;
        const inv = 1 / Math.hypot(dx, dy, 1);
        const idx = (y * w + x) * 4;
        dstN[idx] = Math.round((-dx * inv * 0.5 + 0.5) * 255);
        dstN[idx + 1] = Math.round((-dy * inv * 0.5 + 0.5) * 255);
        dstN[idx + 2] = Math.round((inv * 0.5 + 0.5) * 255);
        dstN[idx + 3] = 255;

        // Higher roughness inside laser-etched recessed grooves vs smoother brushed flat metal
        const roughByte = Math.round(Math.max(76, Math.min(242, (1.0 - hVal) * 290 + 48)));
        dstR[idx] = roughByte;
        dstR[idx + 1] = roughByte;
        dstR[idx + 2] = roughByte;
        dstR[idx + 3] = 255;
      }
    }
    nCtx.putImageData(outN, 0, 0);
    rCtx.putImageData(outR, 0, 0);
    pair = { nCanvas, rCanvas };
    engravingCanvasCache.set(pattern, pair);
  }

  const normalMap = new THREE.CanvasTexture(pair.nCanvas);
  normalMap.colorSpace = THREE.NoColorSpace;
  normalMap.anisotropy = 4;
  normalMap.needsUpdate = true;

  const roughnessMap = new THREE.CanvasTexture(pair.rCanvas);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.anisotropy = 4;
  roughnessMap.needsUpdate = true;

  return { normalMap, roughnessMap };
}

export function createCardEngravingNormalMap(
  pattern: CardEngravingPattern,
): THREE.CanvasTexture | null {
  const { normalMap, roughnessMap } = createCardEngravingMaps(pattern);
  roughnessMap?.dispose();
  return normalMap;
}

function drawRegularPolygon2D(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  sides: number,
  rotationRad = 0,
) {
  ctx.beginPath();
  for (let i = 0; i <= sides; i += 1) {
    const a = rotationRad + (i / sides) * Math.PI * 2;
    const x = cx + Math.cos(a) * radius;
    const y = cy - Math.sin(a) * radius;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function drawRoundedRect2D(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawChevron2D(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  width: number,
  height: number,
  thickness: number,
  rotationRad = 0,
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-rotationRad);
  ctx.beginPath();
  ctx.moveTo(-width / 2, height / 2);
  ctx.lineTo(0, -height / 2);
  ctx.lineTo(width / 2, height / 2);
  ctx.lineTo(width / 2 - thickness, height / 2);
  ctx.lineTo(0, -height / 2 + thickness * 1.3);
  ctx.lineTo(-width / 2 + thickness, height / 2);
  ctx.closePath();
  ctx.restore();
}

/**
 * Draws shaded 2D metallic relief matching cardGeometryBuilder.ts 3D extruded meshes 1:1
 * (KINETIQ emblem, 6-pad contact chip, and tier-specific crest & machined frame)
 * for Coverflow cards and non-WebGL 2D fallback views.
 */
function paint2DEmbossedReliefOverlay(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  artwork: CardArtworkVersion,
  spec: CardFinishVisualSpec,
) {
  const CARD_W = 8.56;
  const CARD_H = 5.4;
  const sx = w / CARD_W;
  const sy = h / CARD_H;
  const toX = (wx: number) => (wx / CARD_W + 0.5) * w;
  const toY = (wy: number) => (0.5 - wy / CARD_H) * h;

  const isDark = artwork.finishPreset !== 'SATIN_PLATINUM';
  const isGold =
    artwork.finishPreset === 'CARBON_BRUSHED_GOLD' ||
    artwork.finishPreset === 'OBSIDIAN_MIRROR_GOLD';

  const makeMetalFill = (x0: number, y0: number, x1: number, y1: number) => {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    if (isGold) {
      g.addColorStop(0, '#FFF3CC');
      g.addColorStop(0.42, spec.reliefMetalHex);
      g.addColorStop(1, '#9E7B34');
    } else if (isDark) {
      g.addColorStop(0, '#FFFFFF');
      g.addColorStop(0.45, spec.reliefMetalHex);
      g.addColorStop(1, '#99A8BF');
    } else {
      g.addColorStop(0, '#FFFFFF');
      g.addColorStop(0.45, spec.reliefMetalHex);
      g.addColorStop(1, '#8E96A4');
    }
    return g;
  };

  ctx.save();
  ctx.shadowColor = isDark ? 'rgba(0,0,0,0.68)' : 'rgba(17,20,28,0.34)';
  ctx.shadowBlur = 7;
  ctx.shadowOffsetX = 2;
  ctx.shadowOffsetY = 3;

  // 1. KINETIQ Kinetic Prism Emblem (Top-Left, aligned with x=-3.56/-3.26, y=1.90)
  const ex = toX(-3.56);
  const ey = toY(1.9);
  const pw = 0.16 * sx;
  const ph = 0.64 * sy;
  drawRoundedRect2D(ctx, ex - pw / 2, ey - ph / 2, pw, ph, 4);
  ctx.fillStyle = makeMetalFill(ex - pw, ey - ph / 2, ex + pw, ey + ph / 2);
  ctx.fill();

  const chx = toX(-3.26);
  drawChevron2D(ctx, chx, ey, 0.48 * sx, 0.36 * sy, 0.13 * sx, -Math.PI / 2);
  ctx.fillStyle = makeMetalFill(chx - 24, ey - 24, chx + 24, ey + 24);
  ctx.fill();

  // 2. Precision 6-Pad Metallic Contact Chip (Middle-Left, x=-3.14, y=0.36)
  const chipCx = toX(-3.14);
  const chipCy = toY(0.36);
  const chipW = 0.88 * sx;
  const chipH = 0.68 * sy;
  drawRoundedRect2D(ctx, chipCx - chipW / 2, chipCy - chipH / 2, chipW, chipH, 11);
  ctx.fillStyle = makeMetalFill(chipCx - chipW / 2, chipCy - chipH / 2, chipCx + chipW / 2, chipCy + chipH / 2);
  ctx.fill();
  ctx.strokeStyle = isDark ? 'rgba(255,244,210,0.55)' : 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.save();
  ctx.shadowColor = 'transparent';
  ctx.fillStyle = '#17191F';
  [-0.22, 0.22].forEach((px) => {
    [-0.17, 0, 0.17].forEach((py) => {
      const mx = toX(-3.14 + px);
      const my = toY(0.36 + py);
      const mw = 0.21 * sx;
      const mh = 0.145 * sy;
      drawRoundedRect2D(ctx, mx - mw / 2, my - mh / 2, mw, mh, 3);
      ctx.fill();
    });
  });
  ctx.restore();

  // 3. Tier-Specific Raised Rank Insignia & Machined Framing
  if (artwork.emblemVariant === 'MINIMAL_BAR') {
    const bx = toX(2.95);
    const by = toY(1.32);
    const bw = 1.15 * sx;
    const bh = 0.13 * sy;
    drawRoundedRect2D(ctx, bx - bw / 2, by - bh / 2, bw, bh, 5);
    ctx.fillStyle = makeMetalFill(bx - bw / 2, by - bh, bx + bw / 2, by + bh);
    ctx.fill();

    const pipX = toX(1.65);
    const pipY = toY(1.86);
    drawRegularPolygon2D(ctx, pipX, pipY, 0.23 * sx, 4, 0);
    ctx.fillStyle = makeMetalFill(pipX - 24, pipY - 24, pipX + 24, pipY + 24);
    ctx.fill();
  } else if (artwork.emblemVariant === 'TWIN_CHEVRON') {
    [1.98, 1.68].forEach((wy) => {
      const cx = toX(1.55);
      const cy = toY(wy);
      drawChevron2D(ctx, cx, cy, 0.64 * sx, 0.42 * sy, 0.14 * sx, 0);
      ctx.fillStyle = makeMetalFill(cx - 32, cy - 22, cx + 32, cy + 22);
      ctx.fill();
    });
    const rx = toX(2.4);
    const ry = toY(1.24);
    const rw = 2.4 * sx;
    const rh = 0.065 * sy;
    ctx.fillStyle = makeMetalFill(rx - rw / 2, ry, rx + rw / 2, ry);
    ctx.fillRect(rx - rw / 2, ry - rh / 2, rw, rh);
  } else if (artwork.emblemVariant === 'HEX_CREST') {
    const hx = toX(1.35);
    const hy = toY(1.82);
    ctx.beginPath();
    for (let i = 0; i <= 6; i += 1) {
      const a = Math.PI / 6 + (i / 6) * Math.PI * 2;
      const x = hx + Math.cos(a) * 0.52 * sx;
      const y = hy - Math.sin(a) * 0.52 * sy;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.strokeStyle = makeMetalFill(hx - 60, hy - 60, hx + 60, hy + 60);
    ctx.lineWidth = 0.16 * sx;
    ctx.stroke();

    drawRegularPolygon2D(ctx, hx, hy, 0.2 * sx, 6, Math.PI / 6);
    ctx.fillStyle = makeMetalFill(hx - 24, hy - 24, hx + 24, hy + 24);
    ctx.fill();

    [0, 0.14, 0.28].forEach((dy) => {
      const bx = toX(3.35);
      const by = toY(1.02 + dy);
      ctx.fillStyle = makeMetalFill(bx - 28, by, bx + 28, by);
      ctx.fillRect(bx - 0.21 * sx, by - 0.04 * sy, 0.42 * sx, 0.08 * sy);
    });

    [2.48, -2.48].forEach((wy) => {
      const ry = toY(wy);
      ctx.fillStyle = makeMetalFill(w * 0.06, ry, w * 0.94, ry);
      ctx.fillRect(toX(-3.8), ry - 3, 7.6 * sx, 6);
    });
  } else {
    // SOVEREIGN_APEX: Full Machined Gold Bezel Frame + 4 Corner Hex Bolts + Octagonal Crown Crest + Wings
    drawRoundedRect2D(ctx, 22, 22, w - 44, h - 44, 30);
    ctx.strokeStyle = makeMetalFill(0, 0, w, h);
    ctx.lineWidth = 10;
    ctx.stroke();

    const cx = toX(1.25);
    const cy = toY(1.72);
    ctx.beginPath();
    for (let i = 0; i <= 8; i += 1) {
      const a = Math.PI / 8 + (i / 8) * Math.PI * 2;
      const x = cx + Math.cos(a) * 0.56 * sx;
      const y = cy - Math.sin(a) * 0.56 * sy;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.strokeStyle = makeMetalFill(cx - 70, cy - 70, cx + 70, cy + 70);
    ctx.lineWidth = 0.16 * sx;
    ctx.stroke();

    drawRegularPolygon2D(ctx, cx, cy, 0.28 * sx, 4, 0);
    ctx.fillStyle = makeMetalFill(cx - 32, cy - 32, cx + 32, cy + 32);
    ctx.fill();

    drawChevron2D(ctx, toX(0.42), cy, 0.54 * sx, 0.34 * sy, 0.12 * sx, Math.PI / 2);
    ctx.fillStyle = makeMetalFill(toX(0.2), cy - 28, toX(0.65), cy + 28);
    ctx.fill();

    drawChevron2D(ctx, toX(2.08), cy, 0.54 * sx, 0.34 * sy, 0.12 * sx, -Math.PI / 2);
    ctx.fillStyle = makeMetalFill(toX(1.85), cy - 28, toX(2.3), cy + 28);
    ctx.fill();

    [
      [-3.82, 2.24],
      [3.82, 2.24],
      [-3.82, -2.24],
      [3.82, -2.24],
    ].forEach(([rx, ry]) => {
      const bx = toX(rx);
      const by = toY(ry);
      drawRegularPolygon2D(ctx, bx, by, 9, 6, 0);
      ctx.fillStyle = makeMetalFill(bx - 9, by - 9, bx + 9, by + 9);
      ctx.fill();
    });
  }

  ctx.restore();
}

function paintCardFrontFaceCanvas(
  tierCode: MembershipTierCode,
  artwork: CardArtworkVersion,
  person: CardPersonalizationPayload,
  options?: { include2DEmbossedRelief?: boolean },
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const w = 1024;
  const h = 646;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const spec = CARD_FINISH_SPECS[artwork.finishPreset];
  const isDark = artwork.finishPreset !== 'SATIN_PLATINUM';
  const isGold =
    artwork.finishPreset === 'CARBON_BRUSHED_GOLD' ||
    artwork.finishPreset === 'OBSIDIAN_MIRROR_GOLD';

  // Anisotropic metallic gradient base
  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, spec.baseTopHex);
  grad.addColorStop(0.52, spec.baseBottomHex);
  grad.addColorStop(1, spec.baseTopHex);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Fine horizontal brushed stainless/carbon metal hairlines
  for (let y = 0; y < h; y += 2) {
    const a = 0.016 + hashNum(y * 7.3) * 0.036;
    ctx.fillStyle = isDark ? `rgba(255,255,255,${a})` : `rgba(26,30,40,${a})`;
    ctx.fillRect(0, y, w, 1);
  }

  // Dark titanium architectural band for PRO tier differentiation
  if (artwork.finishPreset === 'BRUSHED_TITANIUM') {
    ctx.fillStyle = 'rgba(18, 22, 32, 0.24)';
    ctx.fillRect(0, h * 0.62, w, h * 0.24);
  }

  // Subtle recessed engraving lines + precision double-line micro-filigree corner framing
  drawEngravingPattern(
    ctx,
    w,
    h,
    artwork.engravingPattern,
    isGold
      ? 'rgba(242, 204, 116, 0.20)'
      : isDark
        ? 'rgba(216, 232, 255, 0.16)'
        : 'rgba(23, 24, 28, 0.10)',
  );

  ctx.strokeStyle = isGold
    ? 'rgba(242, 204, 116, 0.48)'
    : isDark
      ? 'rgba(216, 232, 255, 0.34)'
      : 'rgba(23, 24, 28, 0.20)';
  ctx.lineWidth = 2;
  ctx.strokeRect(34, 34, w - 68, h - 68);
  ctx.strokeStyle = isGold
    ? 'rgba(242, 204, 116, 0.22)'
    : isDark
      ? 'rgba(216, 232, 255, 0.16)'
      : 'rgba(23, 24, 28, 0.10)';
  ctx.lineWidth = 1;
  ctx.strokeRect(42, 42, w - 84, h - 84);

  // Top-left wordmark space (leaves room for physical 3D extruded emblem at left)
  ctx.fillStyle = spec.textPrimaryHex;
  ctx.font = '800 34px Inter, Segoe UI, sans-serif';
  ctx.fillText('KINETIQ', 142, 98);

  ctx.fillStyle = spec.textSecondaryHex;
  ctx.font = '700 16px ui-monospace, SFMono-Regular, Consolas, monospace';
  const collectionLabel =
    tierCode === 'ELITE' || tierCode === 'APEX'
      ? 'BLACK GOLD COLLECTION'
      : 'PLATINUM COLLECTION';
  ctx.fillText(collectionLabel, 144, 128);

  // Top-right Tier Designation (aligned beneath 3D raised crest)
  ctx.textAlign = 'right';
  ctx.fillStyle = spec.textSecondaryHex;
  ctx.font = '700 15px ui-monospace, SFMono-Regular, Consolas, monospace';
  ctx.fillText('MEMBERSHIP TIER', w - 68, 92);

  ctx.fillStyle = spec.textPrimaryHex;
  ctx.font = '900 44px Inter, Segoe UI, sans-serif';
  ctx.fillText(tierCode, w - 68, 142);
  ctx.textAlign = 'left';

  // Bottom Member Identity & Serial Block
  if (artwork.showMemberCode) {
    ctx.fillStyle = spec.textSecondaryHex;
    ctx.font = '600 21px ui-monospace, SFMono-Regular, Consolas, monospace';
    ctx.fillText(person.cardNumber, 68, 462);
  }

  ctx.fillStyle = spec.textSecondaryHex;
  ctx.font = '700 13px ui-monospace, SFMono-Regular, Consolas, monospace';
  ctx.fillText(person.isSpecimen ? 'PREVIEW EDITION' : 'CARDHOLDER', 68, 514);

  ctx.fillStyle = spec.textPrimaryHex;
  ctx.font = '800 32px Inter, Segoe UI, sans-serif';
  ctx.fillText(person.holderName.toUpperCase().slice(0, 26), 68, 554);

  // Right metadata columns
  ctx.textAlign = 'right';
  ctx.fillStyle = spec.textSecondaryHex;
  ctx.font = '700 13px ui-monospace, SFMono-Regular, Consolas, monospace';
  ctx.fillText(artwork.showValidUntil && person.validUntilLabel ? 'VALID THRU' : 'ISSUED', w - 68, 514);

  ctx.fillStyle = spec.textPrimaryHex;
  ctx.font = '700 24px ui-monospace, SFMono-Regular, Consolas, monospace';
  ctx.fillText(
    artwork.showValidUntil && person.validUntilLabel ? person.validUntilLabel : person.issuedLabel,
    w - 68,
    552,
  );

  if (artwork.showMemberCode) {
    ctx.fillStyle = spec.textSecondaryHex;
    ctx.font = '600 15px ui-monospace, SFMono-Regular, Consolas, monospace';
    ctx.fillText(`ID · ${person.memberCodeDisplay}`, w - 68, 586);
  }
  ctx.textAlign = 'left';

  if (options?.include2DEmbossedRelief) {
    paint2DEmbossedReliefOverlay(ctx, w, h, artwork, spec);
  }

  return canvas;
}

const dataUrlCache = new Map<string, string>();

/**
 * Generates an identical high-resolution metallic card face data URL for 2D Coverflow cards
 * and non-WebGL fallback views, rendering shaded 2D relief synced 1:1 with CardStudio360 3D meshes.
 */
export function renderCardFaceDataUrl(
  tierCode: MembershipTierCode,
  artwork: CardArtworkVersion,
  person: CardPersonalizationPayload,
): string | null {
  const sig = `v10|${tierCode}|${artwork.id}|${artwork.finishPreset}|${artwork.emblemVariant}|${artwork.engravingPattern}|${artwork.showMemberCode}|${artwork.showValidUntil}|${person.cardNumber}|${person.holderName}|${person.issuedLabel}|${person.validUntilLabel ?? ''}|${person.isSpecimen}`;
  const hit = dataUrlCache.get(sig);
  if (hit) return hit;
  const canvas = paintCardFrontFaceCanvas(tierCode, artwork, person, { include2DEmbossedRelief: true });
  if (!canvas) return null;
  try {
    const url = canvas.toDataURL('image/png');
    dataUrlCache.set(sig, url);
    return url;
  } catch {
    return null;
  }
}

export function createCardFrontFaceTexture(
  tierCode: MembershipTierCode,
  artwork: CardArtworkVersion,
  person: CardPersonalizationPayload,
): THREE.CanvasTexture | null {
  const canvas = paintCardFrontFaceCanvas(tierCode, artwork, person, { include2DEmbossedRelief: false });
  if (!canvas) return null;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function drawSimulatedQrMatrix(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  seedStr: string,
  fg: string,
  bg: string,
) {
  ctx.fillStyle = bg;
  ctx.fillRect(x, y, size, size);
  const cells = 15;
  const pad = 12;
  const cell = (size - pad * 2) / cells;
  ctx.fillStyle = fg;

  let seed = 0;
  for (let i = 0; i < seedStr.length; i += 1) {
    seed = (seed * 31 + seedStr.charCodeAt(i)) % 100003;
  }

  const isFinder = (r: number, c: number) =>
    (r < 4 && c < 4) || (r < 4 && c >= cells - 4) || (r >= cells - 4 && c < 4);

  for (let r = 0; r < cells; r += 1) {
    for (let c = 0; c < cells; c += 1) {
      let on: boolean;
      if (isFinder(r, c)) {
        const lr = r >= cells - 4 ? r - (cells - 4) : r;
        const lc = c >= cells - 4 ? c - (cells - 4) : c;
        on = lr === 0 || lr === 3 || lc === 0 || lc === 3 || (lr >= 1 && lr <= 2 && lc >= 1 && lc <= 2);
      } else {
        on = hashNum(seed + r * 37 + c * 13) > 0.46;
      }
      if (on) {
        ctx.fillRect(x + pad + c * cell, y + pad + r * cell, cell - 0.8, cell - 0.8);
      }
    }
  }
}

export function createCardBackFaceTexture(
  tierCode: MembershipTierCode,
  artwork: CardArtworkVersion,
  person: CardPersonalizationPayload,
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const w = 1024;
  const h = 646;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const spec = CARD_FINISH_SPECS[artwork.finishPreset];
  const isDark =
    artwork.finishPreset === 'CARBON_BRUSHED_GOLD' ||
    artwork.finishPreset === 'OBSIDIAN_MIRROR_GOLD';

  ctx.fillStyle = spec.baseBottomHex;
  ctx.fillRect(0, 0, w, h);

  for (let y = 0; y < h; y += 2) {
    const a = 0.015 + hashNum(y * 5.7) * 0.03;
    ctx.fillStyle = isDark ? `rgba(255,255,255,${a})` : `rgba(25,30,38,${a})`;
    ctx.fillRect(0, y, w, 1);
  }

  // Brushed dark magnetic / anodized security strip
  ctx.fillStyle = isDark ? '#060709' : '#1E2128';
  ctx.fillRect(0, 66, w, 108);

  ctx.fillStyle = isDark ? '#C6A15B' : '#D9DDE3';
  ctx.font = '700 15px ui-monospace, SFMono-Regular, Consolas, monospace';
  ctx.fillText(`KINETIQ ACCESS ARCHITECTURE · ${tierCode} EDITION · NON-TRANSFERABLE`, 64, 126);

  drawEngravingPattern(
    ctx,
    w,
    h,
    artwork.engravingPattern,
    isDark ? 'rgba(198, 161, 91, 0.1)' : 'rgba(23, 24, 28, 0.065)',
  );

  // Back policy & identification block
  ctx.fillStyle = spec.textPrimaryHex;
  ctx.font = '800 26px Inter, Segoe UI, sans-serif';
  ctx.fillText('KINETIQ MULTI-SPORT STUDIO', 64, 258);

  ctx.fillStyle = spec.textSecondaryHex;
  ctx.font = '500 18px Inter, Segoe UI, sans-serif';
  ctx.fillText('Thẻ định danh hội viên kỹ thuật số · Quyền lợi áp dụng theo hợp đồng hiệu lực.', 64, 296);
  ctx.fillText('Digital membership credential · Privileges governed by active contract standing.', 64, 326);

  const finishNames: Record<CardFinishPreset, string> = {
    SATIN_PLATINUM: 'SATIN PLATINUM',
    BRUSHED_TITANIUM: 'BRUSHED TITANIUM',
    CARBON_BRUSHED_GOLD: 'CARBON & BRUSHED GOLD',
    OBSIDIAN_MIRROR_GOLD: 'OBSIDIAN MIRROR GOLD',
  };
  ctx.font = '600 17px ui-monospace, SFMono-Regular, Consolas, monospace';
  ctx.fillText(`SERIAL: ${person.cardNumber}`, 64, 412);
  ctx.fillText(`EDITION: ${tierCode} · ${finishNames[artwork.finishPreset]}`, 64, 444);
  ctx.fillText(
    person.isSpecimen
      ? 'STATUS: COLLECTION PREVIEW EDITION'
      : `ISSUED: ${person.issuedLabel} · PERSONAL PASS`,
    64,
    476,
  );

  if (artwork.showQrOnBack) {
    drawSimulatedQrMatrix(
      ctx,
      w - 252,
      h - 256,
      184,
      person.qrSeed,
      '#17181C',
      '#F7F8FA',
    );
  }

  ctx.strokeStyle = isDark ? 'rgba(226, 190, 117, 0.3)' : 'rgba(23, 24, 28, 0.16)';
  ctx.lineWidth = 2;
  ctx.strokeRect(36, 36, w - 72, h - 72);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

const CARD_SWEEP_VERT = /* glsl */ `
varying vec2 vUv;
varying vec3 vNormalView;
varying vec3 vViewDir;
void main() {
  vUv = uv;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  vNormalView = normalize(normalMatrix * normal);
  vViewDir = normalize(-mvPosition.xyz);
  gl_Position = projectionMatrix * mvPosition;
}
`;

const CARD_SWEEP_FRAG = /* glsl */ `
precision mediump float;
varying vec2 vUv;
varying vec3 vNormalView;
varying vec3 vViewDir;
uniform float uSweepProgress;
uniform float uHoverSheen;
uniform vec3 uSweepColor;
uniform float uIntensity;

void main() {
  // 1. Live view-angle anisotropic metallic glint & grazing Fresnel edge rim
  float ndv = abs(dot(normalize(vNormalView), normalize(vViewDir)));
  float fresnelRim = pow(1.0 - ndv, 2.2) * 0.24;
  float tiltOffset = clamp(vNormalView.x * 1.15 - vNormalView.y * 0.65, -0.85, 0.85);
  float liveCenter = 0.52 + tiltOffset * 0.58;
  float diag = (vUv.x * 0.82 + vUv.y * 0.45);
  float liveBand = (1.0 - smoothstep(0.0, 0.26, abs(diag - liveCenter))) * clamp(uHoverSheen, 0.0, 1.0) * 0.22;

  // 2. Finite-duration luxury diagonal specular sweep on tier change / flip / spin
  float sweepActive = step(0.001, uSweepProgress) * step(uSweepProgress, 0.999);
  float sweepCenter = -0.25 + uSweepProgress * 1.75;
  float band = 1.0 - smoothstep(0.0, 0.16, abs(diag - sweepCenter));
  float core = 1.0 - smoothstep(0.0, 0.045, abs(diag - sweepCenter));
  float sweepAlpha = (band * 0.26 + core * 0.40) * sweepActive;

  float microGrain = 0.90 + 0.10 * sin(vUv.y * 440.0);
  float alpha = clamp((liveBand + fresnelRim + sweepAlpha) * uIntensity * microGrain, 0.0, 0.56);
  if (alpha < 0.004) discard;

  gl_FragColor = vec4(uSweepColor, alpha);
}
`;

/**
 * Dedicated Luxury Studio Softbox Environment (PMREM) for dramatic brushed metal
 * & beveled gold reflections — replaces flat gray RoomEnvironment.
 */
export function createLuxuryStudioEnvironment(
  renderer: THREE.WebGLRenderer,
  isBlackGold: boolean,
): THREE.WebGLRenderTarget {
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(isBlackGold ? '#07080B' : '#10141E');

  const addSoftbox = (
    w: number,
    h: number,
    pos: [number, number, number],
    lookAt: [number, number, number],
    colorHex: string,
    intensity: number,
  ) => {
    const geo = new THREE.PlaneGeometry(w, h);
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(colorHex).multiplyScalar(intensity),
      side: THREE.DoubleSide,
    });
    const m = new THREE.Mesh(geo, mat);
    m.position.set(...pos);
    m.lookAt(...lookAt);
    envScene.add(m);
  };

  // Broad front fill softbox behind camera so 0° FRONT face catches rich brushed grain & glowing gold/chrome relief
  addSoftbox(22, 14, [0, 3.5, 18], [0, 0, 0], isBlackGold ? '#FFF3D4' : '#F2F7FF', isBlackGold ? 2.5 : 2.9);
  // Warm key softbox strip (left-front)
  addSoftbox(10, 18, [-10, 4, 8], [0, 0, 0], isBlackGold ? '#FFF4D8' : '#FFFFFF', 4.4);
  // Cool / gold opposing rim strip (right-rear)
  addSoftbox(8, 16, [11, 3, -6], [0, 0, 0], isBlackGold ? '#FFE099' : '#CBE0FF', 5.0);
  // Overhead razor specular blade for crisp bevel edge highlights
  addSoftbox(18, 2.6, [0, 11, 4], [0, 0, 0], '#FFFFFF', 5.4);
  // Subtle rear halo card for back-face legibility
  addSoftbox(18, 12, [0, 2, -16], [0, 0, 0], isBlackGold ? '#F2D28B' : '#DCE9FA', 2.8);
  // Lower bounce fill card
  addSoftbox(16, 10, [0, -10, 5], [0, 0, 0], isBlackGold ? '#3C321F' : '#2E3646', 1.9);

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const rt = pmrem.fromScene(envScene, 0.02);

  envScene.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const m = obj as THREE.Mesh;
      m.geometry.dispose();
      if (Array.isArray(m.material)) m.material.forEach((mt) => mt.dispose());
      else m.material.dispose();
    }
  });
  pmrem.dispose();
  return rt;
}

/**
 * GLSL metallic sheen & finite-duration controlled specular light sweep shader.
 * Responds dynamically to view angle while tilted/rotated and sweeps on selection/flip.
 */
export function createCardLightSweepShaderMaterial(sweepHex: string): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: CARD_SWEEP_VERT,
    fragmentShader: CARD_SWEEP_FRAG,
    uniforms: {
      uSweepProgress: { value: 0 },
      uHoverSheen: { value: 0.48 },
      uSweepColor: { value: new THREE.Color(sweepHex) },
      uIntensity: { value: 1.0 },
    },
    transparent: true,
    depthWrite: false,
  });
}
