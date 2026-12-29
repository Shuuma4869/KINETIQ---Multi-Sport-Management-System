import * as THREE from 'three';
import { CardArtworkVersion, MembershipTierCode } from '../../domains/shared/types';
import {
  CARD_FINISH_SPECS,
  CardPersonalizationPayload,
  createCardBackFaceTexture,
  createCardEngravingMaps,
  createCardFrontFaceTexture,
  createCardLightSweepShaderMaterial,
} from './cardMaterialsAndShaders';

export interface BuiltCard3DResources {
  root: THREE.Group;
  sweepMaterials: THREE.ShaderMaterial[];
  telemetry: {
    widthUnits: number;
    heightUnits: number;
    thicknessUnits: number;
    embossedMeshCount: number;
    triangleCount: number;
    hasFrontAndBack: boolean;
  };
  dispose: () => void;
}

function createRoundedRectShape(width: number, height: number, radius: number): THREE.Shape {
  const x = -width / 2;
  const y = -height / 2;
  const s = new THREE.Shape();
  s.moveTo(x + radius, y);
  s.lineTo(x + width - radius, y);
  s.quadraticCurveTo(x + width, y, x + width, y + radius);
  s.lineTo(x + width, y + height - radius);
  s.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  s.lineTo(x + radius, y + height);
  s.quadraticCurveTo(x, y + height, x, y + height - radius);
  s.lineTo(x, y + radius);
  s.quadraticCurveTo(x, y, x + radius, y);
  return s;
}

function createRoundedFacePlaneGeometry(
  width: number,
  height: number,
  radius: number,
): THREE.ShapeGeometry {
  const shape = createRoundedRectShape(width, height, radius);
  const geo = new THREE.ShapeGeometry(shape, 18);
  const pos = geo.attributes.position;
  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i += 1) {
    uvs[i * 2] = pos.getX(i) / width + 0.5;
    uvs[i * 2 + 1] = pos.getY(i) / height + 0.5;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return geo;
}

function createRegularPolygonShape(radius: number, sides: number, rotationRad = 0): THREE.Shape {
  const s = new THREE.Shape();
  for (let i = 0; i <= sides; i += 1) {
    const a = rotationRad + (i / sides) * Math.PI * 2;
    const px = Math.cos(a) * radius;
    const py = Math.sin(a) * radius;
    if (i === 0) s.moveTo(px, py);
    else s.lineTo(px, py);
  }
  return s;
}

function createRingFrameShape(width: number, height: number, radius: number, inset: number): THREE.Shape {
  const outer = createRoundedRectShape(width, height, radius);
  const inner = createRoundedRectShape(width - inset * 2, height - inset * 2, Math.max(0.08, radius - inset * 0.6));
  outer.holes.push(inner);
  return outer;
}

function createChevronShape(w: number, h: number, thickness: number): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, -h / 2);
  s.lineTo(0, h / 2);
  s.lineTo(w / 2, -h / 2);
  s.lineTo(w / 2 - thickness, -h / 2);
  s.lineTo(0, h / 2 - thickness * 1.3);
  s.lineTo(-w / 2 + thickness, -h / 2);
  s.closePath();
  return s;
}

/**
 * Builds a physical ID-1 (8.56 x 5.40 x ~0.20) 3D luxury metal access card
 * with real beveled thickness, extruded 3D raised KINETIQ prism emblem,
 * tier-specific raised metallic rank insignia, machined contact pads,
 * front & back engraved PBR plates, and GLSL specular sweep layers (Section 18).
 */
export function buildLuxuryMetalCard3D(
  tierCode: MembershipTierCode,
  artwork: CardArtworkVersion,
  personalization: CardPersonalizationPayload,
): BuiltCard3DResources {
  const W = 8.56;
  const H = 5.4;
  const CORE_DEPTH = 0.14;
  const BEVEL = 0.028;
  const TOTAL_THICKNESS = CORE_DEPTH + BEVEL * 2; // 0.196 physical units
  const FRONT_Z = CORE_DEPTH / 2 + BEVEL;
  const BACK_Z = -(CORE_DEPTH / 2 + BEVEL);

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];
  const sweepMaterials: THREE.ShaderMaterial[] = [];
  let embossedMeshCount = 0;

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const spec = CARD_FINISH_SPECS[artwork.finishPreset];
  const { normalMap: normalTex, roughnessMap: roughTex } = createCardEngravingMaps(
    artwork.engravingPattern,
  );
  if (normalTex) textures.push(normalTex);
  if (roughTex) textures.push(roughTex);

  const frontTex = createCardFrontFaceTexture(tierCode, artwork, personalization);
  if (frontTex) textures.push(frontTex);

  const backTex = createCardBackFaceTexture(tierCode, artwork, personalization);
  if (backTex) textures.push(backTex);

  const root = new THREE.Group();

  // 1. Physical Beveled Metal Core Slab (Rounded corners + 4-segment machined chamfer)
  const coreShape = createRoundedRectShape(W - BEVEL * 2, H - BEVEL * 2, 0.34);
  const coreGeo = trackGeo(
    new THREE.ExtrudeGeometry(coreShape, {
      depth: CORE_DEPTH,
      bevelEnabled: true,
      bevelThickness: BEVEL,
      bevelSize: BEVEL,
      bevelSegments: 4,
      curveSegments: 18,
    }),
  );
  coreGeo.translate(0, 0, -CORE_DEPTH / 2);

  const edgeMetalMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: spec.edgeMetalHex,
      roughness: spec.reliefRoughness,
      metalness: spec.reliefMetalness,
      clearcoat: spec.clearcoat,
      clearcoatRoughness: 0.1,
    }),
  );
  const coreMesh = new THREE.Mesh(coreGeo, edgeMetalMat);
  coreMesh.castShadow = true;
  coreMesh.receiveShadow = true;
  root.add(coreMesh);

  // 2. Front & Back Precision Engraved Rounded Face Inlays (Flush inside beveled chamfer)
  const faceGeo = trackGeo(createRoundedFacePlaneGeometry(W - 0.14, H - 0.14, 0.3));

  const frontFaceMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      map: frontTex,
      normalMap: normalTex,
      normalScale: new THREE.Vector2(0.58, 0.58),
      roughnessMap: roughTex,
      roughness: Math.min(1, spec.roughness + 0.12),
      metalness: spec.metalness,
      clearcoat: spec.clearcoat,
      clearcoatRoughness: 0.14,
    }),
  );
  const frontFace = new THREE.Mesh(faceGeo, frontFaceMat);
  frontFace.position.z = FRONT_Z + 0.002;
  root.add(frontFace);

  const backFaceMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      map: backTex,
      normalMap: normalTex,
      normalScale: new THREE.Vector2(0.48, 0.48),
      roughnessMap: roughTex,
      roughness: Math.min(1, spec.roughness + 0.16),
      metalness: spec.metalness,
      clearcoat: spec.clearcoat * 0.8,
      clearcoatRoughness: 0.16,
    }),
  );
  const backFace = new THREE.Mesh(faceGeo, backFaceMat);
  backFace.position.z = BACK_Z - 0.002;
  backFace.rotation.y = Math.PI; // Proper outward normal & un-mirrored back face UVs!
  root.add(backFace);

  // GLSL Controlled Specular Sweep Planes (Front & Back)
  const frontSweepMat = trackMat(createCardLightSweepShaderMaterial(spec.sweepTintHex));
  const backSweepMat = trackMat(createCardLightSweepShaderMaterial(spec.sweepTintHex));
  sweepMaterials.push(frontSweepMat, backSweepMat);

  const frontSweep = new THREE.Mesh(faceGeo, frontSweepMat);
  frontSweep.position.z = FRONT_Z + 0.004;
  root.add(frontSweep);

  const backSweep = new THREE.Mesh(faceGeo, backSweepMat);
  backSweep.position.z = BACK_Z - 0.004;
  backSweep.rotation.y = Math.PI;
  root.add(backSweep);

  // Shared High-Relief Metallic Emblem Material (catches studio grazing rim light)
  const reliefMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: spec.reliefMetalHex,
      emissive: spec.reliefEmissiveHex,
      emissiveIntensity: 0.14,
      roughness: spec.reliefRoughness,
      metalness: spec.reliefMetalness,
      clearcoat: 0.92,
      clearcoatRoughness: 0.07,
      envMapIntensity: 1.35,
    }),
  );

  const darkInlayMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#17191F',
      roughness: 0.42,
      metalness: 0.72,
    }),
  );

  const addEmbossedPart = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    rz = 0,
    ry = 0,
  ) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(0, ry, rz);
    m.castShadow = true;
    root.add(m);
    embossedMeshCount += 1;
    return m;
  };

  // 3. True 3D Extruded Raised KINETIQ Kinetic Emblem (Top-Left Front)
  const pillarGeo = trackGeo(
    new THREE.ExtrudeGeometry(createRoundedRectShape(0.14, 0.62, 0.03), {
      depth: 0.042,
      bevelEnabled: true,
      bevelThickness: 0.01,
      bevelSize: 0.01,
      bevelSegments: 2,
    }),
  );
  addEmbossedPart(pillarGeo, reliefMat, -3.56, 1.9, FRONT_Z);

  const logoChevronGeo = trackGeo(
    new THREE.ExtrudeGeometry(createChevronShape(0.46, 0.34, 0.12), {
      depth: 0.046,
      bevelEnabled: true,
      bevelThickness: 0.01,
      bevelSize: 0.01,
      bevelSegments: 2,
    }),
  );
  addEmbossedPart(logoChevronGeo, reliefMat, -3.26, 1.9, FRONT_Z, -Math.PI / 2);

  // 4. Restrained Precision 6-Pad Metallic Contact Plate (Middle-Left Front — refined proportion per R7-14)
  const padBaseGeo = trackGeo(
    new THREE.ExtrudeGeometry(createRoundedRectShape(0.84, 0.64, 0.09), {
      depth: 0.015,
      bevelEnabled: true,
      bevelThickness: 0.005,
      bevelSize: 0.005,
      bevelSegments: 2,
    }),
  );
  addEmbossedPart(padBaseGeo, reliefMat, -3.14, 0.36, FRONT_Z);

  const microPinGeo = trackGeo(new THREE.BoxGeometry(0.21, 0.145, 0.01));
  [-0.22, 0.22].forEach((px) => {
    [-0.17, 0, 0.17].forEach((py) => {
      addEmbossedPart(microPinGeo, darkInlayMat, -3.14 + px, 0.36 + py, FRONT_Z + 0.018);
    });
  });

  // 5. Tier-Specific Raised 3D Rank Insignia & Machined Perimeter Structures
  if (artwork.emblemVariant === 'MINIMAL_BAR') {
    // CORE: Clean machined platinum bar + diamond pip
    const barGeo = trackGeo(
      new THREE.ExtrudeGeometry(createRoundedRectShape(1.15, 0.12, 0.04), {
        depth: 0.036,
        bevelEnabled: true,
        bevelThickness: 0.008,
        bevelSize: 0.008,
        bevelSegments: 2,
      }),
    );
    addEmbossedPart(barGeo, reliefMat, 2.95, 1.32, FRONT_Z);

    const pipGeo = trackGeo(
      new THREE.ExtrudeGeometry(createRegularPolygonShape(0.22, 4), {
        depth: 0.044,
        bevelEnabled: true,
        bevelThickness: 0.01,
        bevelSize: 0.01,
        bevelSegments: 2,
      }),
    );
    addEmbossedPart(pipGeo, reliefMat, 1.65, 1.86, FRONT_Z);
  } else if (artwork.emblemVariant === 'TWIN_CHEVRON') {
    // PRO: Dual stepped precision chevrons + machined lower rail
    const chevGeo = trackGeo(
      new THREE.ExtrudeGeometry(createChevronShape(0.64, 0.42, 0.14), {
        depth: 0.048,
        bevelEnabled: true,
        bevelThickness: 0.01,
        bevelSize: 0.01,
        bevelSegments: 2,
      }),
    );
    addEmbossedPart(chevGeo, reliefMat, 1.55, 1.98, FRONT_Z);
    addEmbossedPart(chevGeo, reliefMat, 1.55, 1.68, FRONT_Z);

    const railGeo = trackGeo(new THREE.BoxGeometry(2.4, 0.06, 0.035));
    addEmbossedPart(railGeo, reliefMat, 2.4, 1.24, FRONT_Z + 0.015);
  } else if (artwork.emblemVariant === 'HEX_CREST') {
    // ELITE: Sculptural Brushed-Gold Hexagon Crest + 3 Rank Bars + Top/Bottom Gold Accent Rails
    const hexOuter = createRegularPolygonShape(0.52, 6, Math.PI / 6);
    const hexInner = createRegularPolygonShape(0.34, 6, Math.PI / 6);
    hexOuter.holes.push(hexInner);
    const hexGeo = trackGeo(
      new THREE.ExtrudeGeometry(hexOuter, {
        depth: 0.054,
        bevelEnabled: true,
        bevelThickness: 0.012,
        bevelSize: 0.012,
        bevelSegments: 3,
      }),
    );
    addEmbossedPart(hexGeo, reliefMat, 1.35, 1.82, FRONT_Z);

    const coreGemGeo = trackGeo(
      new THREE.ExtrudeGeometry(createRegularPolygonShape(0.18, 6, Math.PI / 6), {
        depth: 0.064,
        bevelEnabled: true,
        bevelThickness: 0.01,
        bevelSize: 0.01,
        bevelSegments: 2,
      }),
    );
    addEmbossedPart(coreGemGeo, reliefMat, 1.35, 1.82, FRONT_Z);

    const rankBarGeo = trackGeo(new THREE.BoxGeometry(0.42, 0.075, 0.045));
    [0, 0.14, 0.28].forEach((dy) => {
      addEmbossedPart(rankBarGeo, reliefMat, 3.35, 1.02 + dy, FRONT_Z + 0.02);
    });

    const edgeRailGeo = trackGeo(new THREE.BoxGeometry(7.6, 0.055, 0.032));
    addEmbossedPart(edgeRailGeo, reliefMat, 0, 2.48, FRONT_Z + 0.014);
    addEmbossedPart(edgeRailGeo, reliefMat, 0, -2.48, FRONT_Z + 0.014);
  } else {
    // SOVEREIGN_APEX: Full 3D Machined Gold Bezel Frame + High-Relief Multi-Tier Sovereign Crest + Corner Rivets
    const frameShape = createRingFrameShape(W - 0.38, H - 0.38, 0.28, 0.1);
    const frameGeo = trackGeo(
      new THREE.ExtrudeGeometry(frameShape, {
        depth: 0.036,
        bevelEnabled: true,
        bevelThickness: 0.01,
        bevelSize: 0.01,
        bevelSegments: 2,
      }),
    );
    addEmbossedPart(frameGeo, reliefMat, 0, 0, FRONT_Z);

    // Outer Octagonal Crown Ring
    const octOuter = createRegularPolygonShape(0.64, 8, Math.PI / 8);
    const octInner = createRegularPolygonShape(0.45, 8, Math.PI / 8);
    octOuter.holes.push(octInner);
    const crownRingGeo = trackGeo(
      new THREE.ExtrudeGeometry(octOuter, {
        depth: 0.056,
        bevelEnabled: true,
        bevelThickness: 0.014,
        bevelSize: 0.014,
        bevelSegments: 3,
      }),
    );
    addEmbossedPart(crownRingGeo, reliefMat, 1.25, 1.72, FRONT_Z);

    // Inner High-Relief Diamond Sovereign Spire (stands +0.076 proud of face!)
    const spireGeo = trackGeo(
      new THREE.ExtrudeGeometry(createRegularPolygonShape(0.28, 4, 0), {
        depth: 0.076,
        bevelEnabled: true,
        bevelThickness: 0.016,
        bevelSize: 0.016,
        bevelSegments: 3,
      }),
    );
    addEmbossedPart(spireGeo, reliefMat, 1.25, 1.72, FRONT_Z);

    // Twin Sovereign Wing Chevrons
    const wingGeo = trackGeo(
      new THREE.ExtrudeGeometry(createChevronShape(0.54, 0.34, 0.12), {
        depth: 0.052,
        bevelEnabled: true,
        bevelThickness: 0.01,
        bevelSize: 0.01,
        bevelSegments: 2,
      }),
    );
    addEmbossedPart(wingGeo, reliefMat, 0.42, 1.72, FRONT_Z, Math.PI / 2);
    addEmbossedPart(wingGeo, reliefMat, 2.08, 1.72, FRONT_Z, -Math.PI / 2);

    // 4 Precision Corner Hex Bolts
    const rivetGeo = trackGeo(new THREE.CylinderGeometry(0.065, 0.065, 0.048, 6));
    rivetGeo.rotateX(Math.PI / 2);
    [
      [-3.82, 2.24],
      [3.82, 2.24],
      [-3.82, -2.24],
      [3.82, -2.24],
    ].forEach(([rx, ry]) => {
      addEmbossedPart(rivetGeo, reliefMat, rx, ry, FRONT_Z + 0.025);
    });
  }

  // 6. Back-Face Raised Metallic Verification Medallion (Proves genuine two-sided 3D sculpture)
  const backMedallionShape = createRegularPolygonShape(0.32, 6, Math.PI / 6);
  const backMedallionHole = createRegularPolygonShape(0.18, 6, Math.PI / 6);
  backMedallionShape.holes.push(backMedallionHole);
  const backMedallionGeo = trackGeo(
    new THREE.ExtrudeGeometry(backMedallionShape, {
      depth: 0.032,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.008,
      bevelSegments: 2,
    }),
  );
  addEmbossedPart(backMedallionGeo, reliefMat, -3.15, 1.55, BACK_Z, 0, Math.PI);

  // Calculate exact triangle telemetry across all assembled card meshes
  let triangleCount = 0;
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj.geometry) {
      const g = obj.geometry as THREE.BufferGeometry;
      if (g.index) {
        triangleCount += g.index.count / 3;
      } else if (g.attributes.position) {
        triangleCount += g.attributes.position.count / 3;
      }
    }
  });

  return {
    root,
    sweepMaterials,
    telemetry: {
      widthUnits: W,
      heightUnits: H,
      thicknessUnits: Number(TOTAL_THICKNESS.toFixed(3)),
      embossedMeshCount,
      triangleCount: Math.round(triangleCount),
      hasFrontAndBack: true,
    },
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
    },
  };
}
