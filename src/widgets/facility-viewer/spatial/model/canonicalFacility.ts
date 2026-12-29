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
  | 'TURF_GRAPHITE'
  | 'TRAVERTINE_SPA'
  | 'LOUNGE_OAK'
  | 'CEDAR_SAUNA';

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
  | 'BRAND_WALL'
  | 'PROTEIN_BAR'
  | 'LOUNGE_SOFA'
  | 'LOCKER_BANK'
  | 'SHOWER_CUBICLE'
  | 'VANITY_MIRROR'
  | 'SAUNA_CABIN'
  | 'RECOVERY_LOUNGER'
  | 'COLD_PLUNGE'
  | 'CABLE_CROSSOVER'
  | 'GYM_LIGHTBOX'
  | 'ARCHED_PROP_NICHE'
  | 'STEEL_COLUMN';

export interface ArchitecturalAmenityInfo {
  id: string;
  presetKey: CanonicalCameraPresetKey;
  code: string;
  areaSqm: number;
  titleVi: string;
  titleEn: string;
  subtitleVi: string;
  subtitleEn: string;
  descriptionVi: string;
  descriptionEn: string;
  highlightsVi: string[];
  highlightsEn: string[];
}

export const ARCHITECTURAL_AMENITIES: ArchitecturalAmenityInfo[] = [
  {
    id: 'room_reception',
    presetKey: 'RECEPTION',
    code: 'AM-01',
    areaSqm: 62,
    titleVi: 'Sảnh Lễ tân & Cổng Check-in QR',
    titleEn: 'Flagship Reception & QR Speed Gates',
    subtitleVi: 'Đón tiếp hội viên, đối soát thẻ 3D & tư vấn tập thử',
    subtitleEn: 'Member welcome, 3D metal card verification & trial concierge',
    descriptionVi:
      'Quầy đá travertine ốp nan gỗ sồi kết hợp đôi đèn thả đồng thau và hệ thống 3 cổng check-in QR tốc độ cao không trừ nhầm lượt lớp nhóm.',
    descriptionEn:
      'Fluted-oak and travertine monolith desk beneath brushed brass pendants, flanked by 3 high-speed QR turnstiles calibrated for non-deducting facility entry.',
    highlightsVi: [
      'Check-in QR / mã KNTQ dưới 2 giây',
      'Khu tiếp khách tư vấn hợp đồng & PAR-Q',
      'Cấp phát chìa khóa 40 tủ đồ & khăn tập',
    ],
    highlightsEn: [
      'Sub-2s QR & KNTQ card entry verification',
      'Private onboarding lounge for contracts & PAR-Q',
      '40 smart locker keys & fresh towel dispatch',
    ],
  },
  {
    id: 'room_reception_bar',
    presetKey: 'LOUNGE_BAR',
    code: 'AM-02',
    areaSqm: 68,
    titleVi: 'Lounge & Protein Bar',
    titleEn: 'Social Lounge & Protein Bar',
    subtitleVi: 'Phục hồi dinh dưỡng, cà phê đặc sản & khu thư giãn trước/sau tập',
    subtitleEn: 'Post-workout shakes, specialty espresso & pre-session lounge',
    descriptionVi:
      'Quầy terrazzo mặt gỗ sồi dài 4,6 m phục vụ shake đạm whey, điện giải và espresso cùng cụm sofa bouclé ấm cúng kết nối trực tiếp hành lang trung tâm.',
    descriptionEn:
      'A 4.6 m terrazzo & European oak refreshment bar serving protein shakes, electrolytes, and specialty coffee beside sculptural bouclé lounge seating.',
    highlightsVi: [
      'Quầy pha chế Protein Shake & Cold-Pressed Juice',
      'Khu sofa thư giãn chờ lớp & làm việc nhanh',
      'Đặc quyền thức uống chào đón hạng ELITE & APEX',
    ],
    highlightsEn: [
      'Fresh Protein Shakes & Cold-Pressed Juices',
      'Bouclé lounge seating & pre-class waiting zone',
      'Complimentary recovery drinks for ELITE & APEX',
    ],
  },
  {
    id: 'room_locker_women',
    presetKey: 'WELLNESS_SPA',
    code: 'AM-03',
    areaSqm: 72,
    titleVi: 'Phòng Thay đồ & Tắm Nữ',
    titleEn: "Women's Locker & Vanity Suite",
    subtitleVi: 'Tủ đồ gỗ sồi khóa từ, gương trang điểm LED ấm & phòng tắm kính mưa',
    subtitleEn: 'Oak smart lockers, backlit vanity counters & rain-shower suites',
    descriptionVi:
      'Không gian riêng tư ốp đá travertine sáng với hệ tủ đồ nan sồi–óc chó, bàn gương LED hổ phách dịu mắt và cụm buồng tắm vòi sen đồng thau.',
    descriptionEn:
      'Serene travertine-floored sanctuary with dual-tone oak/walnut lockers, amber-halo vanity mirrors, and frosted-glass brass rain showers.',
    highlightsVi: [
      '20 tủ đồ cá nhân đồng bộ quản lý Lễ tân',
      'Bàn trang điểm máy sấy Dyson & gương LED ấm',
      'Buồng tắm đứng vòi sen mưa áp lực chuẩn spa',
    ],
    highlightsEn: [
      '20 front-desk-tracked personal lockers',
      'Backlit stone vanity counter with styling amenities',
      'Private frosted-glass brass rain-shower suites',
    ],
  },
  {
    id: 'room_locker_men',
    presetKey: 'WELLNESS_SPA',
    code: 'AM-04',
    areaSqm: 72,
    titleVi: 'Phòng Thay đồ & Tắm Nam',
    titleEn: "Men's Locker & Grooming Suite",
    subtitleVi: 'Tủ đồ thông gió chủ động, khu rửa mặt đá & buồng tắm đứng riêng biệt',
    subtitleEn: 'Ventilated oak lockers, stone grooming counter & private showers',
    descriptionVi:
      'Thiết kế tối giản chuẩn kiến trúc Bắc Âu với tủ đồ rộng chứa túi tập gym, hệ thống thông gió khử mùi và lối thông trực tiếp sang khu Sauna & Cold Plunge.',
    descriptionEn:
      'Minimalist Nordic-industrial suite featuring full-height gym-bag lockers, stone grooming basins, and direct passage to the Cedar Sauna & Cold Plunge.',
    highlightsVi: [
      '20 tủ đồ kích thước lớn kèm móc treo vest',
      'Khăn tắm & khăn tập sạch bổ sung liên tục',
      'Lối thông trực tiếp sang khu phục hồi Sauna',
    ],
    highlightsEn: [
      '20 full-height ventilated personal lockers',
      'Continuous chilled & bath towel replenishment',
      'Direct corridor access to Sauna & Recovery',
    ],
  },
  {
    id: 'room_sauna_recovery',
    presetKey: 'WELLNESS_SPA',
    code: 'AM-05',
    areaSqm: 56,
    titleVi: 'Sauna Gỗ Tuyết Tùng & Hồ Lạnh Cold Plunge',
    titleEn: 'Nordic Cedar Sauna & Cold Plunge Recovery',
    subtitleVi: 'Liệu pháp nhiệt tương phản (85°C Sauna · 8°C Cold Plunge) & ghế nghỉ phục hồi',
    subtitleEn: 'Contrast therapy (85°C Cedar Sauna · 8°C Cold Plunge) & recovery loungers',
    descriptionVi:
      'Phòng xông khô gỗ tuyết tùng Phần Lan ánh sáng hổ phách ấm kết hợp hồ ngâm lạnh 8°C giúp giảm viêm cơ sâu và tái tạo năng lượng sau tập nặng.',
    descriptionEn:
      'Finnish cedar dry sauna with amber stone lighting paired with an 8°C terrazzo cold plunge tub and ergonomic recovery loungers for contrast therapy.',
    highlightsVi: [
      'Phòng xông khô gỗ tuyết tùng 80–85°C hai tầng ghế',
      'Hồ ngâm lạnh Cold Plunge lọc tuần hoàn 8–10°C',
      'Cụm ghế nghỉ phục hồi sau buổi Strength / Reformer',
    ],
    highlightsEn: [
      'Two-tier 80–85°C Finnish cedar dry sauna',
      'Continuous-filtration 8–10°C cold plunge tub',
      'Dedicated recovery loungers post-training',
    ],
  },
];

export interface SpatialArchitecturalRoom {
  id: string;
  labelVi: string;
  labelEn: string;
  centerX: number;
  centerZ: number;
  width: number;
  depth: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  floorMaterial: ZoneFloorMaterial;
  baseColorHex: string;
}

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
  | 'RECEPTION'
  | 'LOUNGE_BAR'
  | 'WELLNESS_SPA';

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
  architecturalRooms: SpatialArchitecturalRoom[];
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
    maxX: 18.6,
    minZ: -14.6,
    maxZ: 10.8,
    width: 34.8,
    depth: 25.4,
    centerX: 1.2,
    centerZ: -1.9,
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

  // Non-bookable Architectural Rooms: East Wellness Wing + North Lounge & Protein Bar Pavilion
  const architecturalRooms: SpatialArchitecturalRoom[] = [
    {
      id: 'room_reception_bar',
      labelVi: 'Lounge & Quầy Protein',
      labelEn: 'Lounge & Protein Bar',
      minX: 2.2,
      maxX: 8.6,
      minZ: -13.8,
      maxZ: -8.9,
      centerX: 5.4,
      centerZ: -11.35,
      width: 6.4,
      depth: 4.9,
      floorMaterial: 'LOUNGE_OAK',
      baseColorHex: '#F3ECE0',
    },
    {
      id: 'room_locker_women',
      labelVi: 'Phòng thay đồ Nữ & Tắm',
      labelEn: 'Women’s Locker & Shower',
      minX: 8.8,
      maxX: 17.4,
      minZ: -11.2,
      maxZ: -4.6,
      centerX: 13.1,
      centerZ: -7.9,
      width: 8.6,
      depth: 6.6,
      floorMaterial: 'TRAVERTINE_SPA',
      baseColorHex: '#F2EEE7',
    },
    {
      id: 'room_locker_men',
      labelVi: 'Phòng thay đồ Nam & Tắm',
      labelEn: 'Men’s Locker & Shower',
      minX: 8.8,
      maxX: 17.4,
      minZ: -4.4,
      maxZ: 1.8,
      centerX: 13.1,
      centerZ: -1.3,
      width: 8.6,
      depth: 6.2,
      floorMaterial: 'TRAVERTINE_SPA',
      baseColorHex: '#ECEAE4',
    },
    {
      id: 'room_sauna_recovery',
      labelVi: 'Xông hơi Cedar & Phục hồi',
      labelEn: 'Cedar Sauna & Recovery',
      minX: 8.8,
      maxX: 17.4,
      minZ: 2.0,
      maxZ: 8.5,
      centerX: 13.1,
      centerZ: 5.25,
      width: 8.6,
      depth: 6.5,
      floorMaterial: 'CEDAR_SAUNA',
      baseColorHex: '#E9DFD0',
    },
  ];

  // Architectural Walls & Glazed Partitions aligned strictly with zone coordinates & East Wellness Wing
  const walls: SpatialWallSegment[] = [
    // North outer facade cutaway curb + clear lobby glass flanking main QR entrance + North Pavilion step
    { id: 'w-north-w', kind: 'ARCHITECTURAL', x1: -14.2, z1: -11.4, x2: -3.2, z2: -11.4, height: 0.44, thickness: 0.2 },
    { id: 'w-north-lobby-glass-l', kind: 'GLAZED_PARTITION', x1: -3.2, z1: -11.4, x2: -1.8, z2: -11.4, height: 2.2, thickness: 0.08 },
    { id: 'w-north-lobby-glass-r', kind: 'GLAZED_PARTITION', x1: 0.6, z1: -11.4, x2: 2.2, z2: -11.4, height: 2.2, thickness: 0.08 },
    { id: 'w-pavilion-west', kind: 'GLAZED_PARTITION', x1: 2.2, z1: -13.8, x2: 2.2, z2: -11.4, height: 2.35, thickness: 0.08 },
    { id: 'w-pavilion-north', kind: 'ARCHITECTURAL', x1: 2.2, z1: -13.8, x2: 8.6, z2: -13.8, height: 0.52, thickness: 0.2 },
    { id: 'w-pavilion-east', kind: 'GLAZED_PARTITION', x1: 8.6, z1: -13.8, x2: 8.6, z2: -11.4, height: 2.35, thickness: 0.08 },

    // East Wellness Wing Outer Shell (North, East stepped cutaway, South low plinth)
    { id: 'w-wellness-north', kind: 'ARCHITECTURAL', x1: 8.6, z1: -11.4, x2: 17.6, z2: -11.4, height: 2.55, thickness: 0.22 },
    { id: 'w-wellness-east-n', kind: 'ARCHITECTURAL', x1: 17.6, z1: -11.4, x2: 17.6, z2: 1.8, height: 2.65, thickness: 0.22 },
    { id: 'w-wellness-east-s', kind: 'ARCHITECTURAL', x1: 17.6, z1: 1.8, x2: 17.6, z2: 8.7, height: 1.55, thickness: 0.22 },
    { id: 'w-wellness-south', kind: 'ARCHITECTURAL', x1: 8.6, z1: 8.7, x2: 17.6, z2: 8.7, height: 0.44, thickness: 0.22 },

    // Wellness Wing Spine Partitions (x = 8.6) with clean doorway openings
    { id: 'w-east-spine-1', kind: 'ARCHITECTURAL', x1: 8.6, z1: -11.4, x2: 8.6, z2: -10.1, height: 2.4, thickness: 0.16 },
    { id: 'w-east-spine-2', kind: 'ARCHITECTURAL', x1: 8.6, z1: -8.6, x2: 8.6, z2: -2.4, height: 2.4, thickness: 0.16 },
    { id: 'w-east-spine-3', kind: 'ARCHITECTURAL', x1: 8.6, z1: -0.8, x2: 8.6, z2: 6.7, height: 2.35, thickness: 0.16 },
    { id: 'w-east-spine-4', kind: 'ARCHITECTURAL', x1: 8.6, z1: 8.2, x2: 8.6, z2: 8.7, height: 1.45, thickness: 0.16 },

    // Wellness Internal Dividers (Women / Men / Sauna & Recovery)
    { id: 'w-locker-divider-1', kind: 'ARCHITECTURAL', x1: 8.6, z1: -4.5, x2: 17.6, z2: -4.5, height: 2.15, thickness: 0.16 },
    { id: 'w-sauna-divider-2', kind: 'GLAZED_PARTITION', x1: 8.6, z1: 1.9, x2: 17.6, z2: 1.9, height: 2.1, thickness: 0.08 },

    // West outer architectural shell (cutaway stepped height on South for dollhouse sightlines)
    { id: 'w-west-north', kind: 'ARCHITECTURAL', x1: -14.2, z1: -11.4, x2: -14.2, z2: 0.8, height: 2.8, thickness: 0.2 },
    { id: 'w-west-south', kind: 'ARCHITECTURAL', x1: -14.2, z1: 0.8, x2: -14.2, z2: 8.7, height: 1.5, thickness: 0.2 },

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
    { id: 'open-locker-women', x1: 8.6, z1: -10.1, x2: 8.6, z2: -8.6, labelVi: 'Lối vào Locker Nữ', labelEn: 'Women’s Locker Door' },
    { id: 'open-locker-men', x1: 8.6, z1: -2.4, x2: 8.6, z2: -0.8, labelVi: 'Lối vào Locker Nam', labelEn: 'Men’s Locker Door' },
    { id: 'open-sauna', x1: 8.6, z1: 6.7, x2: 8.6, z2: 8.2, labelVi: 'Lối vào Sauna & Recovery', labelEn: 'Sauna & Recovery Door' },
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
    // --- Stage 4 Flagship Expansion: Lounge Bar, Gym Lightboxes/Cable, Arched Niche, Lockers & Sauna ---
    {
      id: 'fix-protein-bar',
      kind: 'PROTEIN_BAR',
      labelVi: 'Quầy Protein & Matcha Bar',
      labelEn: 'Protein & Matcha Bar',
      x: 5.4,
      z: -12.6,
      rotY: 0,
      width: 4.8,
      depth: 1.05,
      height: 1.08,
    },
    {
      id: 'fix-lounge-sofa-pav',
      kind: 'LOUNGE_SOFA',
      labelVi: 'Sofa Bouclé Lounge Bar',
      labelEn: 'Bouclé Lounge Sofa Set',
      x: 5.8,
      z: -10.35,
      rotY: Math.PI,
      width: 2.6,
      depth: 0.92,
      height: 0.78,
    },
    {
      id: 'fix-gym-lightbox-1',
      kind: 'GYM_LIGHTBOX',
      labelVi: 'Hộp đèn Hero Gym Tây',
      labelEn: 'Gym Feature Lightbox West',
      x: -9.8,
      z: -8.32,
      rotY: 0,
      width: 3.6,
      depth: 0.1,
      height: 1.5,
      zoneId: 'area_gym',
    },
    {
      id: 'fix-gym-lightbox-2',
      kind: 'GYM_LIGHTBOX',
      labelVi: 'Hộp đèn Hero Gym Đông',
      labelEn: 'Gym Feature Lightbox East',
      x: -5.2,
      z: -8.32,
      rotY: 0,
      width: 3.6,
      depth: 0.1,
      height: 1.5,
      zoneId: 'area_gym',
    },
    {
      id: 'fix-gym-cable-crossover',
      kind: 'CABLE_CROSSOVER',
      labelVi: 'Giàn Cáp chéo Dual Cable Crossover',
      labelEn: 'Dual Cable Crossover Station',
      x: -7.3,
      z: -0.05,
      rotY: 0,
      width: 2.75,
      depth: 0.85,
      height: 2.18,
      zoneId: 'area_gym',
    },
    {
      id: 'fix-pilates-arched-niche',
      kind: 'ARCHED_PROP_NICHE',
      labelVi: 'Hốc kệ vòm LED Pilates',
      labelEn: 'Backlit Arched Pilates Niche',
      x: 7.78,
      z: 5.95,
      rotY: Math.PI / 2,
      width: 0.88,
      depth: 0.34,
      height: 2.05,
      zoneId: 'area_pilates',
    },
    // Women’s Locker & Shower Suite
    {
      id: 'fix-locker-w-bank',
      kind: 'LOCKER_BANK',
      labelVi: 'Hệ tủ Locker Gỗ Sồi (Nữ)',
      labelEn: 'Women’s Oak Locker Bank',
      x: 11.8,
      z: -10.85,
      rotY: 0,
      width: 4.8,
      depth: 0.56,
      height: 1.96,
    },
    {
      id: 'fix-locker-w-bench',
      kind: 'LOUNGE_BENCH',
      labelVi: 'Ghế thay đồ Nữ',
      labelEn: 'Women’s Dressing Bench',
      x: 11.8,
      z: -7.9,
      rotY: 0,
      width: 2.5,
      depth: 0.58,
      height: 0.46,
    },
    {
      id: 'fix-vanity-w',
      kind: 'VANITY_MIRROR',
      labelVi: 'Bàn gương LED trang điểm Nữ',
      labelEn: 'Women’s Backlit Vanity Counter',
      x: 16.95,
      z: -7.9,
      rotY: -Math.PI / 2,
      width: 3.3,
      depth: 0.58,
      height: 1.9,
    },
    {
      id: 'fix-shower-w-1',
      kind: 'SHOWER_CUBICLE',
      labelVi: 'Buồng tắm kính Nữ #1',
      labelEn: 'Women’s Rain Shower #1',
      x: 13.6,
      z: -5.45,
      rotY: 0,
      width: 1.32,
      depth: 1.42,
      height: 2.1,
    },
    {
      id: 'fix-shower-w-2',
      kind: 'SHOWER_CUBICLE',
      labelVi: 'Buồng tắm kính Nữ #2',
      labelEn: 'Women’s Rain Shower #2',
      x: 15.1,
      z: -5.45,
      rotY: 0,
      width: 1.32,
      depth: 1.42,
      height: 2.1,
    },
    // Men’s Locker & Shower Suite
    {
      id: 'fix-locker-m-bank',
      kind: 'LOCKER_BANK',
      labelVi: 'Hệ tủ Locker Gỗ Sồi (Nam)',
      labelEn: 'Men’s Oak Locker Bank',
      x: 11.8,
      z: -4.05,
      rotY: 0,
      width: 4.8,
      depth: 0.56,
      height: 1.96,
    },
    {
      id: 'fix-locker-m-bench',
      kind: 'LOUNGE_BENCH',
      labelVi: 'Ghế thay đồ Nam',
      labelEn: 'Men’s Dressing Bench',
      x: 11.8,
      z: -1.3,
      rotY: 0,
      width: 2.5,
      depth: 0.58,
      height: 0.46,
    },
    {
      id: 'fix-vanity-m',
      kind: 'VANITY_MIRROR',
      labelVi: 'Bàn gương LED Nam',
      labelEn: 'Men’s Backlit Vanity Counter',
      x: 16.95,
      z: -1.3,
      rotY: -Math.PI / 2,
      width: 3.1,
      depth: 0.58,
      height: 1.9,
    },
    {
      id: 'fix-shower-m-1',
      kind: 'SHOWER_CUBICLE',
      labelVi: 'Buồng tắm kính Nam #1',
      labelEn: 'Men’s Rain Shower #1',
      x: 13.6,
      z: 0.95,
      rotY: 0,
      width: 1.32,
      depth: 1.42,
      height: 2.1,
    },
    {
      id: 'fix-shower-m-2',
      kind: 'SHOWER_CUBICLE',
      labelVi: 'Buồng tắm kính Nam #2',
      labelEn: 'Men’s Rain Shower #2',
      x: 15.1,
      z: 0.95,
      rotY: 0,
      width: 1.32,
      depth: 1.42,
      height: 2.1,
    },
    // Cedar Sauna & Recovery Sanctuary
    {
      id: 'fix-sauna-cabin',
      kind: 'SAUNA_CABIN',
      labelVi: 'Phòng Xông hơi Phần Lan Gỗ Tuyết Tùng',
      labelEn: 'Finnish Cedar Sauna Cabin',
      x: 15.15,
      z: 4.15,
      rotY: 0,
      width: 3.9,
      depth: 3.4,
      height: 2.2,
    },
    {
      id: 'fix-cold-plunge',
      kind: 'COLD_PLUNGE',
      labelVi: 'Bồn ngâm lạnh Phục hồi (Cold Plunge)',
      labelEn: 'Cold Plunge Hydro Recovery Pool',
      x: 10.95,
      z: 3.7,
      rotY: 0,
      width: 2.25,
      depth: 1.45,
      height: 0.72,
    },
    {
      id: 'fix-recovery-lounger-1',
      kind: 'RECOVERY_LOUNGER',
      labelVi: 'Ghế thư giãn Phục hồi #1',
      labelEn: 'Recovery Daybed #1',
      x: 10.55,
      z: 6.95,
      rotY: 0,
      width: 0.85,
      depth: 1.9,
      height: 0.66,
    },
    {
      id: 'fix-recovery-lounger-2',
      kind: 'RECOVERY_LOUNGER',
      labelVi: 'Ghế thư giãn Phục hồi #2',
      labelEn: 'Recovery Daybed #2',
      x: 12.25,
      z: 6.95,
      rotY: 0,
      width: 0.85,
      depth: 1.9,
      height: 0.66,
    },
    {
      id: 'fix-planter-spa',
      kind: 'PLANT_PLANTER',
      labelVi: 'Cây Olive góc Recovery',
      labelEn: 'Recovery Corner Olive Tree',
      x: 16.5,
      z: 7.55,
      rotY: 0,
      width: 0.9,
      depth: 0.9,
      height: 1.35,
    },
    // Architectural Structural Steel Columns framing central atrium & corners
    {
      id: 'fix-col-spine-n',
      kind: 'STEEL_COLUMN',
      labelVi: 'Cột thép chịu lực Bắc',
      labelEn: 'Structural Steel Column North',
      x: 8.6,
      z: -11.4,
      rotY: 0,
      width: 0.36,
      depth: 0.36,
      height: 2.8,
    },
    {
      id: 'fix-col-spine-mid',
      kind: 'STEEL_COLUMN',
      labelVi: 'Cột thép chịu lực Trung tâm',
      labelEn: 'Structural Steel Column Mid',
      x: 8.6,
      z: -4.5,
      rotY: 0,
      width: 0.36,
      depth: 0.36,
      height: 2.6,
    },
    {
      id: 'fix-col-spine-s',
      kind: 'STEEL_COLUMN',
      labelVi: 'Cột thép chịu lực Nam',
      labelEn: 'Structural Steel Column South',
      x: 8.6,
      z: 1.9,
      rotY: 0,
      width: 0.36,
      depth: 0.36,
      height: 2.4,
    },
    {
      id: 'fix-col-ne',
      kind: 'STEEL_COLUMN',
      labelVi: 'Cột thép góc Đông Bắc',
      labelEn: 'Structural Steel Column NE',
      x: 17.6,
      z: -11.4,
      rotY: 0,
      width: 0.36,
      depth: 0.36,
      height: 2.65,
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
      position: [26.5, 22.8, 28.4],
      target: [bounds.centerX, 0.45, bounds.centerZ],
    },
    ISOMETRIC: {
      key: 'ISOMETRIC',
      labelVi: 'Góc chéo',
      labelEn: 'Isometric',
      position: [-26.4, 20.6, 25.2],
      target: [bounds.centerX, 0.45, bounds.centerZ],
    },
    TOP_DOWN: {
      key: 'TOP_DOWN',
      labelVi: 'Mặt bằng',
      labelEn: 'Top-Down',
      position: [bounds.centerX, 38.5, bounds.centerZ + 0.01],
      target: [bounds.centerX, 0.0, bounds.centerZ],
    },
    RECEPTION: {
      key: 'RECEPTION',
      labelVi: 'Lễ tân & QR',
      labelEn: 'Reception',
      position: [-11.8, 5.8, -18.2],
      target: [-4.4, 0.85, -9.8],
    },
    LOUNGE_BAR: {
      key: 'LOUNGE_BAR',
      labelVi: 'Protein Bar',
      labelEn: 'Protein Bar',
      position: [11.6, 7.6, -18.8],
      target: [5.4, 0.75, -11.8],
    },
    WELLNESS_SPA: {
      key: 'WELLNESS_SPA',
      labelVi: 'Spa & Locker',
      labelEn: 'Spa & Locker',
      position: [25.4, 13.8, 12.6],
      target: [13.2, 0.7, 0.2],
    },
    GYM: {
      key: 'GYM',
      labelVi: 'Gym',
      labelEn: 'Gym',
      position: [(gymZ?.centerX ?? -7.5) + 9.2, 9.4, (gymZ?.centerZ ?? -4) + 11.4],
      target: [gymZ?.centerX ?? -7.5, 0.55, gymZ?.centerZ ?? -4],
      areaId: 'area_gym',
    },
    YOGA: {
      key: 'YOGA',
      labelVi: 'Yoga',
      labelEn: 'Yoga',
      position: [(yogaZ?.centerX ?? 4) - 6.8, 8.6, (yogaZ?.centerZ ?? -5.5) + 9.6],
      target: [yogaZ?.centerX ?? 4, 0.35, yogaZ?.centerZ ?? -5.5],
      areaId: 'area_yoga',
    },
    PILATES: {
      key: 'PILATES',
      labelVi: 'Pilates',
      labelEn: 'Pilates',
      position: [(pilatesZ?.centerX ?? 4) - 6.6, 8.8, (pilatesZ?.centerZ ?? 3) + 10.6],
      target: [pilatesZ?.centerX ?? 4, 0.4, pilatesZ?.centerZ ?? 3],
      areaId: 'area_pilates',
    },
    DANCE: {
      key: 'DANCE',
      labelVi: 'Dance',
      labelEn: 'Dance',
      position: [(danceZ?.centerX ?? -8.5) + 7.2, 8.6, (danceZ?.centerZ ?? 5) + 10.2],
      target: [danceZ?.centerX ?? -8.5, 0.4, danceZ?.centerZ ?? 5],
      areaId: 'area_dance',
    },
    PT: {
      key: 'PT',
      labelVi: 'PT',
      labelEn: 'PT',
      position: [(ptZ?.centerX ?? -2.2) + 5.8, 7.8, (ptZ?.centerZ ?? 5) + 9.8],
      target: [ptZ?.centerX ?? -2.2, 0.5, ptZ?.centerZ ?? 5],
      areaId: 'area_pt',
    },
  };

  return {
    id: 'kinetiq-flagship-hcmc',
    unit: 'meter',
    geometryRevision: '7.0.0-flagship-expanded',
    bounds,
    zones,
    architecturalRooms,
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
