import { EquipmentItem, TrainingArea } from '../../../../domains/shared/types';

export type CanonicalEquipmentType =
  | 'PILATES_REFORMER'
  | 'POWER_RACK'
  | 'SQUAT_RACK'
  | 'TREADMILL'
  | 'YOGA_STATION'
  | 'YOGA_MAT_STATION'
  | 'AUDIO_RIG'
  | 'AUDIO_SYSTEM'
  | 'PT_STATION'
  | 'PT_CAGE';

export type ZoneFloorMaterial =
  | 'RUBBER_SPECKLED'
  | 'OAK_WARM'
  | 'SPRUNG_OAK'
  | 'STUDIO_CONCRETE'
  | 'TURF_GRAPHITE';

export type WallKind = 'ARCHITECTURAL' | 'GLAZED_PARTITION' | 'MIRROR_WALL';

export type FixtureKind =
  | 'RECEPTION_DESK'
  | 'QR_TURNSTILE'
  | 'LOUNGE_BENCH'
  | 'BENCH_PRESS'
  | 'DUMBBELL_RACK'
  | 'MIRROR_PANEL'
  | 'LIGHT_COVE'
  | 'PLANT_PLANTER'
  | 'PROP_SHELF'
  | 'BRAND_WALL';

export interface SpatialBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  width: number;
  depth: number;
  centerX: number;
  centerZ: number;
}

export interface SpatialZone {
  areaId: string;
  code: string;
  nameVi: string;
  nameEn: string;
  centerX: number;
  centerZ: number;
  width: number;
  depth: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  baseColorHex: string;
  floorMaterial: ZoneFloorMaterial;
  exclusiveForGroupClass: boolean;
  maxPhysicalCapacity: number;
  entranceDoor?: {
    x1: number;
    z1: number;
    x2: number;
    z2: number;
  };
}

export interface SpatialWallSegment {
  id: string;
  kind: WallKind;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  height: number;
  thickness: number;
  zoneId?: string;
}

export interface SpatialOpening {
  id: string;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  labelVi: string;
  labelEn: string;
}

export interface SpatialEquipmentNode {
  equipmentId: string;
  areaId: string;
  code: string;
  nameVi: string;
  nameEn: string;
  equipmentType: string;
  assetId: string;
  x: number;
  z: number;
  rotY: number;
  width: number;
  depth: number;
  height: number;
  operational: boolean;
  allocationStatus: EquipmentItem['allocationStatus'];
}

export interface SpatialFixtureNode {
  id: string;
  kind: FixtureKind;
  labelVi: string;
  labelEn: string;
  x: number;
  z: number;
  rotY: number;
  width: number;
  depth: number;
  height: number;
  zoneId?: string;
}

export type CanonicalCameraPresetKey =
  | 'OVERVIEW'
  | 'ISOMETRIC'
  | 'TOP_DOWN'
  | 'GYM'
  | 'YOGA'
  | 'PILATES'
  | 'DANCE'
  | 'PT'
  | 'RECEPTION';

export interface SpatialCameraAnchor {
  key: CanonicalCameraPresetKey;
  labelVi: string;
  labelEn: string;
  position: [number, number, number];
  target: [number, number, number];
  areaId?: string;
}

export interface CanonicalSpatialFacility {
  id: string;
  unit: 'meter';
  geometryRevision: string;
  bounds: SpatialBounds;
  zones: SpatialZone[];
  walls: SpatialWallSegment[];
  openings: SpatialOpening[];
  equipment: SpatialEquipmentNode[];
  fixtures: SpatialFixtureNode[];
  cameraAnchors: Record<CanonicalCameraPresetKey, SpatialCameraAnchor>;
}

const EQUIPMENT_DIMENSIONS: Record<
  string,
  { assetId: string; width: number; depth: number; height: number }
> = {
  PILATES_REFORMER: {
    assetId: 'eq-pilates-reformer',
    width: 0.88,
    depth: 2.28,
    height: 0.56,
  },
  POWER_RACK: {
    assetId: 'eq-power-squat-rack',
    width: 1.48,
    depth: 1.56,
    height: 2.18,
  },
  SQUAT_RACK: {
    assetId: 'eq-power-squat-rack',
    width: 1.48,
    depth: 1.56,
    height: 2.18,
  },
  TREADMILL: {
    assetId: 'eq-velocity-treadmill',
    width: 0.94,
    depth: 1.98,
    height: 1.42,
  },
  YOGA_STATION: {
    assetId: 'eq-yoga-mat-station',
    width: 0.82,
    depth: 1.94,
    height: 0.16,
  },
  YOGA_MAT_STATION: {
    assetId: 'eq-yoga-mat-station',
    width: 0.82,
    depth: 1.94,
    height: 0.16,
  },
  AUDIO_RIG: {
    assetId: 'eq-dance-audio-rig',
    width: 0.88,
    depth: 0.72,
    height: 1.62,
  },
  AUDIO_SYSTEM: {
    assetId: 'eq-dance-audio-rig',
    width: 0.88,
    depth: 0.72,
    height: 1.62,
  },
  PT_STATION: {
    assetId: 'eq-pt-functional-rig',
    width: 1.54,
    depth: 1.62,
    height: 2.24,
  },
  PT_CAGE: {
    assetId: 'eq-pt-functional-rig',
    width: 1.54,
    depth: 1.62,
    height: 2.24,
  },
};

function resolveZoneFloorMaterial(areaId: string): ZoneFloorMaterial {
  if (areaId === 'area_gym') return 'RUBBER_SPECKLED';
  if (areaId === 'area_yoga') return 'OAK_WARM';
  if (areaId === 'area_pilates') return 'STUDIO_CONCRETE';
  if (areaId === 'area_dance') return 'SPRUNG_OAK';
  if (areaId === 'area_pt') return 'TURF_GRAPHITE';
  return 'STUDIO_CONCRETE';
}

export function areaIdToCanonicalPreset(areaId: string): CanonicalCameraPresetKey {
  if (areaId === 'area_gym') return 'GYM';
  if (areaId === 'area_yoga') return 'YOGA';
  if (areaId === 'area_pilates') return 'PILATES';
  if (areaId === 'area_dance') return 'DANCE';
  if (areaId === 'area_pt') return 'PT';
  return 'OVERVIEW';
}

export function buildCanonicalSpatialFacility(
  areas: TrainingArea[],
  equipment: EquipmentItem[],
): CanonicalSpatialFacility {
  const bounds: SpatialBounds = {
    minX: -16.2,
    maxX: 10.6,
    minZ: -12.6,
    maxZ: 10.2,
    width: 26.8,
    depth: 22.8,
    centerX: -2.8,
    centerZ: -1.2,
  };

  const zones: SpatialZone[] = areas.map((area) => {
    const { x, z, w, d, color } = area.spatial3D;
    const minX = x - w / 2;
    const maxX = x + w / 2;
    const minZ = z - d / 2;
    const maxZ = z + d / 2;

    let entranceDoor: SpatialZone['entranceDoor'];
    if (area.id === 'area_gym') {
      entranceDoor = { x1: maxX, z1: -5.0, x2: maxX, z2: -2.6 };
    } else if (area.id === 'area_yoga') {
      entranceDoor = { x1: minX, z1: -6.4, x2: minX, z2: -4.2 };
    } else if (area.id === 'area_pilates') {
      entranceDoor = { x1: minX, z1: 1.6, x2: minX, z2: 3.8 };
    } else if (area.id === 'area_dance') {
      entranceDoor = { x1: -9.5, z1: minZ, x2: -7.1, z2: minZ };
    } else if (area.id === 'area_pt') {
      entranceDoor = { x1: -3.2, z1: minZ, x2: -1.2, z2: minZ };
    }

    return {
      areaId: area.id,
      code: area.code,
      nameVi: area.nameVi,
      nameEn: area.nameEn,
      centerX: x,
      centerZ: z,
      width: w,
      depth: d,
      minX,
      maxX,
      minZ,
      maxZ,
      baseColorHex: color || '#F7F8FA',
      floorMaterial: resolveZoneFloorMaterial(area.id),
      exclusiveForGroupClass: area.exclusiveForGroupClass,
      maxPhysicalCapacity: area.capacity,
      entranceDoor,
    };
  });

  // Architectural Walls & Glazed Partitions aligned strictly with zone coordinates
  const walls: SpatialWallSegment[] = [
    // North outer facade cutaway curb + clear lobby glass flanking main QR entrance
    { id: 'w-north-w', kind: 'ARCHITECTURAL', x1: -14.2, z1: -11.4, x2: -3.2, z2: -11.4, height: 0.44, thickness: 0.2 },
    { id: 'w-north-lobby-glass-l', kind: 'GLAZED_PARTITION', x1: -3.2, z1: -11.4, x2: -1.8, z2: -11.4, height: 2.2, thickness: 0.08 },
    { id: 'w-north-lobby-glass-r', kind: 'GLAZED_PARTITION', x1: 0.6, z1: -11.4, x2: 2.2, z2: -11.4, height: 2.2, thickness: 0.08 },
    { id: 'w-north-e', kind: 'ARCHITECTURAL', x1: 2.2, z1: -11.4, x2: 8.6, z2: -11.4, height: 2.4, thickness: 0.2 },

    // West & East outer architectural shell (cutaway stepped height on South for dollhouse sightlines)
    { id: 'w-west-north', kind: 'ARCHITECTURAL', x1: -14.2, z1: -11.4, x2: -14.2, z2: 0.8, height: 2.8, thickness: 0.2 },
    { id: 'w-west-south', kind: 'ARCHITECTURAL', x1: -14.2, z1: 0.8, x2: -14.2, z2: 8.7, height: 1.5, thickness: 0.2 },
    { id: 'w-east-north', kind: 'ARCHITECTURAL', x1: 8.6, z1: -11.4, x2: 8.6, z2: 0.2, height: 2.8, thickness: 0.2 },
    { id: 'w-east-south', kind: 'ARCHITECTURAL', x1: 8.6, z1: 0.2, x2: 8.6, z2: 8.7, height: 1.5, thickness: 0.2 },

    // Low perimeter south plinth rail (preserves camera dollhouse visibility while enclosing studio spaces)
    { id: 'w-south-low', kind: 'ARCHITECTURAL', x1: -14.2, z1: 8.7, x2: 8.6, z2: 8.7, height: 0.42, thickness: 0.22 },

    // Gym & Strength perimeter (North & East glass spine divider)
    { id: 'w-gym-north', kind: 'ARCHITECTURAL', x1: -13.5, z1: -8.5, x2: -1.5, z2: -8.5, height: 2.3, thickness: 0.16, zoneId: 'area_gym' },
    { id: 'w-gym-east-1', kind: 'GLAZED_PARTITION', x1: -1.5, z1: -8.5, x2: -1.5, z2: -5.0, height: 2.2, thickness: 0.08, zoneId: 'area_gym' },
    { id: 'w-gym-east-2', kind: 'GLAZED_PARTITION', x1: -1.5, z1: -2.6, x2: -1.5, z2: 0.5, height: 2.2, thickness: 0.08, zoneId: 'area_gym' },

    // Yoga Studio acoustic glazed enclosure (North concrete wall, West glass w/ doorway, South glass divider)
    { id: 'w-yoga-north', kind: 'ARCHITECTURAL', x1: 0.0, z1: -8.5, x2: 8.0, z2: -8.5, height: 2.5, thickness: 0.16, zoneId: 'area_yoga' },
    { id: 'w-yoga-west-1', kind: 'GLAZED_PARTITION', x1: 0.0, z1: -8.5, x2: 0.0, z2: -6.4, height: 2.35, thickness: 0.08, zoneId: 'area_yoga' },
    { id: 'w-yoga-west-2', kind: 'GLAZED_PARTITION', x1: 0.0, z1: -4.2, x2: 0.0, z2: -2.5, height: 2.35, thickness: 0.08, zoneId: 'area_yoga' },
    { id: 'w-yoga-south', kind: 'GLAZED_PARTITION', x1: 0.0, z1: -2.5, x2: 8.0, z2: -2.5, height: 2.2, thickness: 0.08, zoneId: 'area_yoga' },

    // Pilates Reformer Studio enclosure (North corridor glass, West glazed entrance, East accent wall)
    { id: 'w-pilates-north', kind: 'GLAZED_PARTITION', x1: 0.0, z1: -0.5, x2: 8.0, z2: -0.5, height: 2.25, thickness: 0.08, zoneId: 'area_pilates' },
    { id: 'w-pilates-west-1', kind: 'GLAZED_PARTITION', x1: 0.0, z1: -0.5, x2: 0.0, z2: 1.6, height: 2.25, thickness: 0.08, zoneId: 'area_pilates' },
    { id: 'w-pilates-west-2', kind: 'GLAZED_PARTITION', x1: 0.0, z1: 3.8, x2: 0.0, z2: 6.5, height: 2.25, thickness: 0.08, zoneId: 'area_pilates' },
    { id: 'w-pilates-east', kind: 'ARCHITECTURAL', x1: 8.0, z1: -0.5, x2: 8.0, z2: 6.5, height: 2.3, thickness: 0.16, zoneId: 'area_pilates' },

    // Shuffle Dance Studio (North acoustic corridor w/ wide door, full mirror East partition)
    { id: 'w-dance-north-1', kind: 'GLAZED_PARTITION', x1: -12.5, z1: 1.75, x2: -9.5, z2: 1.75, height: 2.35, thickness: 0.08, zoneId: 'area_dance' },
    { id: 'w-dance-north-2', kind: 'GLAZED_PARTITION', x1: -7.1, z1: 1.75, x2: -4.5, z2: 1.75, height: 2.35, thickness: 0.08, zoneId: 'area_dance' },
    { id: 'w-dance-mirror-east', kind: 'MIRROR_WALL', x1: -4.5, z1: 1.75, x2: -4.5, z2: 8.25, height: 2.35, thickness: 0.14, zoneId: 'area_dance' },

    // Personal Training Zone (Open North entry w/ glazed shoulder screens, East spine)
    { id: 'w-pt-north-1', kind: 'GLAZED_PARTITION', x1: -4.2, z1: 1.75, x2: -3.2, z2: 1.75, height: 2.0, thickness: 0.08, zoneId: 'area_pt' },
    { id: 'w-pt-north-2', kind: 'GLAZED_PARTITION', x1: -1.2, z1: 1.75, x2: -0.2, z2: 1.75, height: 2.0, thickness: 0.08, zoneId: 'area_pt' },
  ];

  const openings: SpatialOpening[] = [
    { id: 'open-main-entry', x1: -1.8, z1: -11.4, x2: 0.6, z2: -11.4, labelVi: 'Cổng chính KINETIQ', labelEn: 'Main Entrance' },
    { id: 'open-gym', x1: -1.5, z1: -5.0, x2: -1.5, z2: -2.6, labelVi: 'Lối vào Gym', labelEn: 'Gym Entry' },
    { id: 'open-yoga', x1: 0.0, z1: -6.4, x2: 0.0, z2: -4.2, labelVi: 'Cửa Yoga Studio', labelEn: 'Yoga Studio Door' },
    { id: 'open-pilates', x1: 0.0, z1: 1.6, x2: 0.0, z2: 3.8, labelVi: 'Cửa Pilates Studio', labelEn: 'Pilates Studio Door' },
    { id: 'open-dance', x1: -9.5, z1: 1.75, x2: -7.1, z2: 1.75, labelVi: 'Cửa Shuffle Dance', labelEn: 'Dance Studio Door' },
    { id: 'open-pt', x1: -3.2, z1: 1.75, x2: -1.2, z2: 1.75, labelVi: 'Lối vào PT Private', labelEn: 'PT Zone Entry' },
  ];

  const equipmentNodes: SpatialEquipmentNode[] = equipment.map((eq) => {
    const dim = EQUIPMENT_DIMENSIONS[eq.equipmentType] ?? {
      assetId: 'eq-generic',
      width: 0.9,
      depth: 1.4,
      height: 0.8,
    };
    return {
      equipmentId: eq.id,
      areaId: eq.areaId,
      code: eq.code,
      nameVi: eq.nameVi,
      nameEn: eq.nameEn,
      equipmentType: eq.equipmentType,
      assetId: dim.assetId,
      x: eq.spatialPos.x,
      z: eq.spatialPos.z,
      rotY: eq.spatialPos.rotY ?? 0,
      width: dim.width,
      depth: dim.depth,
      height: dim.height,
      operational: eq.technicalStatus === 'OPERATIONAL',
      allocationStatus: eq.allocationStatus,
    };
  });

  // Non-bookable Architectural Fixtures (distinct from operational SpatialEquipmentNode)
  const fixtures: SpatialFixtureNode[] = [
    {
      id: 'fix-reception-desk',
      kind: 'RECEPTION_DESK',
      labelVi: 'Quầy Lễ tân Đá & Gỗ Sồi',
      labelEn: 'Stone & Oak Reception Counter',
      x: -7.4,
      z: -10.1,
      rotY: 0,
      width: 6.4,
      depth: 1.05,
      height: 1.08,
    },
    {
      id: 'fix-brand-wall',
      kind: 'BRAND_WALL',
      labelVi: 'Tường nhận diện KINETIQ',
      labelEn: 'KINETIQ Brand Feature Wall',
      x: -7.4,
      z: -8.72,
      rotY: 0,
      width: 5.4,
      depth: 0.14,
      height: 2.3,
    },
    {
      id: 'fix-qr-gate-1',
      kind: 'QR_TURNSTILE',
      labelVi: 'Cổng kiểm soát QR #1',
      labelEn: 'QR Speed Gate #1',
      x: -1.8,
      z: -10.0,
      rotY: 0,
      width: 0.22,
      depth: 1.15,
      height: 0.96,
    },
    {
      id: 'fix-qr-gate-2',
      kind: 'QR_TURNSTILE',
      labelVi: 'Cổng kiểm soát QR #2',
      labelEn: 'QR Speed Gate #2',
      x: -0.6,
      z: -10.0,
      rotY: 0,
      width: 0.22,
      depth: 1.15,
      height: 0.96,
    },
    {
      id: 'fix-qr-gate-3',
      kind: 'QR_TURNSTILE',
      labelVi: 'Cổng kiểm soát QR #3',
      labelEn: 'QR Speed Gate #3',
      x: 0.6,
      z: -10.0,
      rotY: 0,
      width: 0.22,
      depth: 1.15,
      height: 0.96,
    },
    {
      id: 'fix-lounge-bench-e',
      kind: 'LOUNGE_BENCH',
      labelVi: 'Ghế chờ Sảnh Đông',
      labelEn: 'East Lobby Waiting Bench',
      x: 4.4,
      z: -10.1,
      rotY: 0,
      width: 3.4,
      depth: 0.72,
      height: 0.46,
    },
    {
      id: 'fix-planter-lobby-1',
      kind: 'PLANT_PLANTER',
      labelVi: 'Bồn cây Kiến trúc Sảnh',
      labelEn: 'Architectural Lobby Planter',
      x: 7.4,
      z: -10.2,
      rotY: 0,
      width: 0.85,
      depth: 0.85,
      height: 1.25,
    },
    {
      id: 'fix-planter-atrium',
      kind: 'PLANT_PLANTER',
      labelVi: 'Bồn cây Hành lang Trung tâm',
      labelEn: 'Central Atrium Planter',
      x: 6.9,
      z: -1.5,
      rotY: 0,
      width: 0.9,
      depth: 0.9,
      height: 1.15,
    },
    {
      id: 'fix-gym-dumbbell-rack',
      kind: 'DUMBBELL_RACK',
      labelVi: 'Giá Tạ tay Dumbbell',
      labelEn: 'Dumbbell Storage Rack',
      x: -12.6,
      z: -4.2,
      rotY: Math.PI / 2,
      width: 2.6,
      depth: 0.62,
      height: 0.88,
      zoneId: 'area_gym',
    },
    {
      id: 'fix-yoga-prop-shelf',
      kind: 'PROP_SHELF',
      labelVi: 'Kệ gạch & dây tập Yoga',
      labelEn: 'Yoga Props & Bolster Rack',
      x: 7.3,
      z: -5.5,
      rotY: Math.PI / 2,
      width: 2.8,
      depth: 0.46,
      height: 1.55,
      zoneId: 'area_yoga',
    },
    {
      id: 'fix-dance-light-cove-1',
      kind: 'LIGHT_COVE',
      labelVi: 'Đèn thanh tuyến tính Dance',
      labelEn: 'Linear Studio Light Bar',
      x: -8.5,
      z: 5.0,
      rotY: 0,
      width: 5.2,
      depth: 0.16,
      height: 0.08,
      zoneId: 'area_dance',
    },
    {
      id: 'fix-pt-turf-sled',
      kind: 'BENCH_PRESS',
      labelVi: 'Ghế & Tạ chức năng PT',
      labelEn: 'PT Conditioning Bench',
      x: -2.2,
      z: 7.3,
      rotY: 0,
      width: 1.4,
      depth: 0.65,
      height: 0.48,
      zoneId: 'area_pt',
    },
  ];

  // Dynamically aligned camera anchors per actual zone coordinates
  const byArea = new Map(zones.map((z) => [z.areaId, z]));
  const gymZ = byArea.get('area_gym');
  const yogaZ = byArea.get('area_yoga');
  const pilatesZ = byArea.get('area_pilates');
  const danceZ = byArea.get('area_dance');
  const ptZ = byArea.get('area_pt');

  const cameraAnchors: Record<CanonicalCameraPresetKey, SpatialCameraAnchor> = {
    OVERVIEW: {
      key: 'OVERVIEW',
      labelVi: 'Toàn cảnh',
      labelEn: 'Dollhouse',
      position: [13.8, 13.6, 17.6],
      target: [bounds.centerX + 0.3, 0.55, bounds.centerZ + 0.5],
    },
    ISOMETRIC: {
      key: 'ISOMETRIC',
      labelVi: 'Góc chéo',
      labelEn: 'Isometric',
      position: [-19.5, 14.8, 17.5],
      target: [bounds.centerX + 0.2, 0.5, bounds.centerZ + 0.4],
    },
    TOP_DOWN: {
      key: 'TOP_DOWN',
      labelVi: 'Mặt bằng',
      labelEn: 'Top-Down',
      position: [bounds.centerX, 27.5, bounds.centerZ + 0.01],
      target: [bounds.centerX, 0.0, bounds.centerZ],
    },
    RECEPTION: {
      key: 'RECEPTION',
      labelVi: 'Lễ tân & QR',
      labelEn: 'Reception',
      position: [-10.8, 4.8, -15.4],
      target: [-4.4, 0.9, -9.9],
    },
    GYM: {
      key: 'GYM',
      labelVi: 'Gym',
      labelEn: 'Gym',
      position: [(gymZ?.centerX ?? -7.5) + 7.2, 7.6, (gymZ?.centerZ ?? -4) + 8.8],
      target: [gymZ?.centerX ?? -7.5, 0.65, gymZ?.centerZ ?? -4],
      areaId: 'area_gym',
    },
    YOGA: {
      key: 'YOGA',
      labelVi: 'Yoga',
      labelEn: 'Yoga',
      position: [(yogaZ?.centerX ?? 4) - 5.8, 6.6, (yogaZ?.centerZ ?? -5.5) + 7.4],
      target: [yogaZ?.centerX ?? 4, 0.35, yogaZ?.centerZ ?? -5.5],
      areaId: 'area_yoga',
    },
    PILATES: {
      key: 'PILATES',
      labelVi: 'Pilates',
      labelEn: 'Pilates',
      position: [(pilatesZ?.centerX ?? 4) + 6.2, 7.0, (pilatesZ?.centerZ ?? 3) + 8.0],
      target: [pilatesZ?.centerX ?? 4, 0.45, pilatesZ?.centerZ ?? 3],
      areaId: 'area_pilates',
    },
    DANCE: {
      key: 'DANCE',
      labelVi: 'Dance',
      labelEn: 'Dance',
      position: [(danceZ?.centerX ?? -8.5) + 5.6, 6.8, (danceZ?.centerZ ?? 5) + 8.2],
      target: [danceZ?.centerX ?? -8.5, 0.45, danceZ?.centerZ ?? 5],
      areaId: 'area_dance',
    },
    PT: {
      key: 'PT',
      labelVi: 'PT',
      labelEn: 'PT',
      position: [(ptZ?.centerX ?? -2.2) + 4.5, 6.4, (ptZ?.centerZ ?? 5) + 7.8],
      target: [ptZ?.centerX ?? -2.2, 0.6, ptZ?.centerZ ?? 5],
      areaId: 'area_pt',
    },
  };

  return {
    id: 'kinetiq-flagship-hcmc',
    unit: 'meter',
    geometryRevision: '6.0.0-canonical',
    bounds,
    zones,
    walls,
    openings,
    equipment: equipmentNodes,
    fixtures,
    cameraAnchors,
  };
}

/**
 * Exact orthogonal orthographic mapping from Canonical World Meters (x, z)
 * to SVG Plan Coordinates (u, v) — guarantees strict 3D <-> 2D geometric parity.
 */
export function projectWorldToPlan2D(
  worldX: number,
  worldZ: number,
  bounds: SpatialBounds,
  svgWidth: number,
  svgHeight: number,
  padding = 28,
): { u: number; v: number; scalePxPerMeter: number } {
  const usableW = Math.max(100, svgWidth - padding * 2);
  const usableH = Math.max(100, svgHeight - padding * 2);
  const scale = Math.min(usableW / bounds.width, usableH / bounds.depth);

  const originX = (svgWidth - bounds.width * scale) / 2;
  const originY = (svgHeight - bounds.depth * scale) / 2;

  return {
    u: originX + (worldX - bounds.minX) * scale,
    v: originY + (worldZ - bounds.minZ) * scale,
    scalePxPerMeter: scale,
  };
}
