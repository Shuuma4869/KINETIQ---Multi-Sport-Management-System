export interface SpatialAssetManifestEntry {
  assetId: string;
  titleVi: string;
  titleEn: string;
  category: 'EQUIPMENT' | 'ARCHITECTURE' | 'FIXTURE';
  domainTypes?: string[];
  source: 'blender-5.3-glb-pipeline + procedural-fallback' | 'procedural-threejs-multi-part';
  glbUrl?: string;
  license: 'Proprietary — KINETIQ Solar Velocity';
  unitScale: '1 unit = 1 meter';
  dimensionsMeters: [number, number, number];
  triangleEstimate: number;
  materialCount: number;
  pbrMapsUsed: ('map' | 'roughnessMap' | 'bumpMap' | 'emissiveMap')[];
  lodStrategy: 'shared-instanced-geometries + shadow-tiering' | 'canonical-shared-geometries';
  notes: string;
}

export const SPATIAL_ASSET_MANIFEST: SpatialAssetManifestEntry[] = [
  {
    assetId: 'eq-pilates-reformer',
    titleVi: 'Máy Pilates Reformer Cao cấp (Gỗ Sồi & Thép)',
    titleEn: 'Architectural Oak & Steel Pilates Reformer',
    category: 'EQUIPMENT',
    domainTypes: ['PILATES_REFORMER'],
    source: 'blender-5.3-glb-pipeline + procedural-fallback',
    glbUrl: '/assets/spatial/glb/eq-pilates-reformer.glb',
    license: 'Proprietary — KINETIQ Solar Velocity',
    unitScale: '1 unit = 1 meter',
    dimensionsMeters: [0.88, 0.56, 2.28],
    triangleEstimate: 540,
    materialCount: 4,
    pbrMapsUsed: ['map', 'roughnessMap', 'bumpMap'],
    lodStrategy: 'shared-instanced-geometries + shadow-tiering',
    notes: 'Multi-part frame, tapered legs, twin brushed glide rails, upholstered carriage, shoulder rests, headrest, pulley risers, 4-position chrome footbar, and 5 tension springs.',
  },
  {
    assetId: 'eq-power-squat-rack',
    titleVi: 'Khung Tập Sức Mạnh Power Squat Rack & Tạ Olympic',
    titleEn: 'Commercial Power Squat Rack & Calibrated Barbell',
    category: 'EQUIPMENT',
    domainTypes: ['POWER_RACK', 'SQUAT_RACK'],
    source: 'blender-5.3-glb-pipeline + procedural-fallback',
    glbUrl: '/assets/spatial/glb/eq-power-squat-rack.glb',
    license: 'Proprietary — KINETIQ Solar Velocity',
    unitScale: '1 unit = 1 meter',
    dimensionsMeters: [1.48, 2.18, 1.56],
    triangleEstimate: 620,
    materialCount: 4,
    pbrMapsUsed: ['map', 'roughnessMap'],
    lodStrategy: 'shared-instanced-geometries + shadow-tiering',
    notes: '4 steel uprights, welded base stabilizers, pull-up rig bar, safety spotter arms, J-cups, knurled Olympic barbell, and multi-diameter bumper plates.',
  },
  {
    assetId: 'eq-velocity-treadmill',
    titleVi: 'Máy Chạy Bộ Velocity Pro',
    titleEn: 'Commercial Slat-Belt Velocity Treadmill',
    category: 'EQUIPMENT',
    domainTypes: ['TREADMILL'],
    source: 'blender-5.3-glb-pipeline + procedural-fallback',
    glbUrl: '/assets/spatial/glb/eq-velocity-treadmill.glb',
    license: 'Proprietary — KINETIQ Solar Velocity',
    unitScale: '1 unit = 1 meter',
    dimensionsMeters: [0.94, 1.42, 1.98],
    triangleEstimate: 340,
    materialCount: 4,
    pbrMapsUsed: ['map', 'roughnessMap'],
    lodStrategy: 'shared-instanced-geometries + shadow-tiering',
    notes: 'Tapered running deck, slatted rubber running belt, motor shroud, twin angled console columns, ergonomic side handrails, and tilted telemetry console.',
  },
  {
    assetId: 'eq-yoga-mat-station',
    titleVi: 'Trạm Thảm & Gạch Tập Yoga',
    titleEn: 'Woven Yoga Mat & Cork Block Station',
    category: 'EQUIPMENT',
    domainTypes: ['YOGA_STATION', 'YOGA_MAT_STATION'],
    source: 'blender-5.3-glb-pipeline + procedural-fallback',
    glbUrl: '/assets/spatial/glb/eq-yoga-mat-station.glb',
    license: 'Proprietary — KINETIQ Solar Velocity',
    unitScale: '1 unit = 1 meter',
    dimensionsMeters: [0.82, 0.16, 1.94],
    triangleEstimate: 140,
    materialCount: 3,
    pbrMapsUsed: ['map', 'roughnessMap'],
    lodStrategy: 'shared-instanced-geometries + shadow-tiering',
    notes: 'Chamfered woven linen mat pad, cylindrical bolster cushion, and twin cork blocks.',
  },
  {
    assetId: 'eq-dance-audio-rig',
    titleVi: 'Hệ Thống Loa & Sub Shuffle Dance Line Array',
    titleEn: 'Dance Studio Acoustics & Dual-Sub Audio Stack',
    category: 'EQUIPMENT',
    domainTypes: ['AUDIO_RIG', 'AUDIO_SYSTEM'],
    source: 'blender-5.3-glb-pipeline + procedural-fallback',
    glbUrl: '/assets/spatial/glb/eq-dance-audio-rig.glb',
    license: 'Proprietary — KINETIQ Solar Velocity',
    unitScale: '1 unit = 1 meter',
    dimensionsMeters: [0.88, 1.62, 0.72],
    triangleEstimate: 220,
    materialCount: 3,
    pbrMapsUsed: ['map', 'roughnessMap'],
    lodStrategy: 'shared-instanced-geometries + shadow-tiering',
    notes: 'Floor subwoofer cabinet, mounting pole, dual angled monitor tweeter cabinets, and subtle gold acoustic ring trim.',
  },
  {
    assetId: 'eq-pt-functional-rig',
    titleVi: 'Khung Functional Rig & Cáp Kéo PT Private',
    titleEn: 'Personal Training Dual-Pulley Functional Rig',
    category: 'EQUIPMENT',
    domainTypes: ['PT_STATION', 'PT_CAGE'],
    source: 'blender-5.3-glb-pipeline + procedural-fallback',
    glbUrl: '/assets/spatial/glb/eq-pt-functional-rig.glb',
    license: 'Proprietary — KINETIQ Solar Velocity',
    unitScale: '1 unit = 1 meter',
    dimensionsMeters: [1.54, 2.24, 1.62],
    triangleEstimate: 580,
    materialCount: 4,
    pbrMapsUsed: ['map', 'roughnessMap'],
    lodStrategy: 'shared-instanced-geometries + shadow-tiering',
    notes: 'Dual cable weight stack columns, overhead monkey-bar truss, twin pulley carriages, and rubber functional turf apron.',
  },
  {
    assetId: 'kinetiq-architectural-shell',
    titleVi: 'Khung Kiến Trúc & Vách Kính KINETIQ',
    titleEn: 'KINETIQ Cutaway Shell, Mullion Glazing & Reception',
    category: 'ARCHITECTURE',
    source: 'blender-5.3-glb-pipeline + procedural-fallback',
    glbUrl: '/assets/spatial/glb/kinetiq-architectural-shell.glb',
    license: 'Proprietary — KINETIQ Solar Velocity',
    unitScale: '1 unit = 1 meter',
    dimensionsMeters: [34.8, 2.8, 25.4],
    triangleEstimate: 1450,
    materialCount: 8,
    pbrMapsUsed: ['map', 'roughnessMap', 'bumpMap'],
    lodStrategy: 'canonical-shared-geometries',
    notes: 'Stepped architectural cutaway concrete plinth, glazed corridor walls with matte-steel mullions, doorway portals, reception stone & oak monolith, backlit brand signage, QR speed gates, and studio mirror walls.',
  },
];

export const ASSET_MANIFEST_BY_DOMAIN_TYPE = new Map(
  SPATIAL_ASSET_MANIFEST.flatMap((a) => (a.domainTypes ?? []).map((dt) => [dt, a] as const)),
);
