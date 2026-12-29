import { ensureEnterpriseWorkflowsHydrated } from '../../domains/enterprise/hydration';
import { ensureMembershipIdentityHydrated } from '../../domains/membership/tierDomain';
import {
  addDaysIso,
  addMinutesIso,
  buildVnIso,
  getVnDateKey,
  parseMs,
} from '../../domains/shared/time';
import {
  AttendanceRecord,
  AuditLogEntry,
  Booking,
  ClassSession,
  CreditBucket,
  CreditReservation,
  Discipline,
  EntitlementTransaction,
  EquipmentItem,
  FacilityVisit,
  Invoice,
  KinetiqDatabaseState,
  Lead,
  MaintenanceWorkOrder,
  Member,
  Membership,
  MembershipPlan,
  MembershipPolicyVersion,
  NotificationItem,
  Order,
  PaymentTransaction,
  RefundApproval,
  RefundTransaction,
  ScheduleSeries,
  ServiceOffering,
  StaffMember,
  TrainerAvailability,
  TrainerProfile,
  TrainingArea,
  TrialAppointment,
  UserAccount,
  WaitlistEntry,
} from '../../domains/shared/types';

export const CURRENT_SCHEMA_VERSION = 1;
export const CURRENT_SEED_REVISION = 11;
export const DEFAULT_DEMO_CLOCK_ISO = '2026-12-15T09:00:00+07:00';

let _cachedSeedTemplate: KinetiqDatabaseState | null = null;

// Deterministic PRNG (Mulberry32)
function createRng(seed: number) {
  let a = seed;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const LAST_NAMES = [
  'Nguyễn', 'Trần', 'Lê', 'Phạm', 'Hoàng', 'Huỳnh', 'Phan', 'Vũ', 'Võ', 'Đặng',
  'Bùi', 'Đỗ', 'Hồ', 'Ngô', 'Dương', 'Lý',
];
const MIDDLE_F = ['Thị', 'Ngọc', 'Minh', 'Gia', 'Thu', 'Bảo', 'Thanh', 'Khánh', 'Thảo', 'Phương'];
const FIRST_F = ['Linh', 'Vy', 'Anh', 'Hà', 'Chi', 'Trang', 'Nhi', 'My', 'Hân', 'Tiên', 'Lan', 'Phương'];
const MIDDLE_M = ['Văn', 'Minh', 'Quốc', 'Đức', 'Gia', 'Hoàng', 'Tuấn', 'Thanh', 'Nhật', 'Anh'];
const FIRST_M = ['Khoa', 'Hưng', 'Tuấn', 'Minh', 'Đạt', 'Long', 'Nam', 'Khang', 'Phúc', 'Quân', 'Hải', 'Tài'];

function buildName(rng: () => number, index: number): { name: string; gender: 'F' | 'M' } {
  const ln = LAST_NAMES[index % LAST_NAMES.length];
  const isFemale = rng() > 0.45;
  if (isFemale) {
    const mid = MIDDLE_F[Math.floor(rng() * MIDDLE_F.length)];
    const fn = FIRST_F[Math.floor(rng() * FIRST_F.length)];
    return { name: `${ln} ${mid} ${fn}`, gender: 'F' };
  }
  const mid = MIDDLE_M[Math.floor(rng() * MIDDLE_M.length)];
  const fn = FIRST_M[Math.floor(rng() * FIRST_M.length)];
  return { name: `${ln} ${mid} ${fn}`, gender: 'M' };
}

export function createSeedDatabase(): KinetiqDatabaseState {
  if (_cachedSeedTemplate) {
    return structuredClone(_cachedSeedTemplate);
  }
  const rng = createRng(20261215);
  const nowIso = DEFAULT_DEMO_CLOCK_ISO;

  const defaultPolicy: MembershipPolicyVersion = {
    id: 'pol_v1',
    cancellationDeadlineHours: 4,
    lateCancelForfeitsCredit: true,
    noShowForfeitsCredit: true,
    waitlistOfferDurationMinutes: 30,
    allowFreeze: true,
    maxFreezeDays: 30,
    bookingAdvanceDays: 7,
  };
  const policyWithAdvance = (id: string, bookingAdvanceDays: number): MembershipPolicyVersion => ({
    ...defaultPolicy,
    id,
    bookingAdvanceDays,
  });

  // 1. Disciplines
  const disciplines: Discipline[] = [
    {
      id: 'disc_gym',
      slug: 'gym',
      nameVi: 'Gym & Sức mạnh',
      nameEn: 'Gym & Strength',
      taglineVi: 'Khu tập luyện tự do & thiết bị hiệu suất cao',
      taglineEn: 'Open-access strength floor & calibrated conditioning',
      descriptionVi:
        'Không gian tạ chuẩn thi đấu, giàn rack đa năng và khu cardio hiệu suất cao với hệ thống đường chạy năng lượng.',
      descriptionEn:
        'Calibrated competition racks, functional sled lanes, and endurance conditioning rigs in bright daylight.',
      colorHex: '#FFD43B',
      softColorHex: '#FFF7D6',
      supportedModes: ['OPEN_ACCESS', 'GROUP_CLASS', 'APPOINTMENT'],
      defaultDifficulty: 'ALL_LEVELS',
      isActive: true,
      assetKey: 'gym',
    },
    {
      id: 'disc_yoga',
      slug: 'yoga',
      nameVi: 'Yoga',
      nameEn: 'Yoga',
      taglineVi: 'Kiểm soát hơi thở, thăng bằng và linh hoạt cột sống',
      taglineEn: 'Breath control, mobility, and athletic alignment',
      descriptionVi:
        'Phòng gỗ sồi tự nhiên đón sáng, tập trung vào Vinyasa Flow, Ashtanga nền tảng và phục hồi cơ thể cho người vận động.',
      descriptionEn:
        'Daylit natural oak studio focused on athletic Vinyasa, foundational alignment, and mobility recovery.',
      colorHex: '#9C85C2',
      softColorHex: '#F1EBF9',
      supportedModes: ['GROUP_CLASS', 'APPOINTMENT'],
      defaultDifficulty: 'ALL_LEVELS',
      isActive: true,
      assetKey: 'yoga',
    },
    {
      id: 'disc_pilates_mat',
      slug: 'pilates-mat',
      nameVi: 'Pilates Mat',
      nameEn: 'Pilates Mat',
      taglineVi: 'Ổn định cơ lõi và kiểm soát tư thế trên thảm',
      taglineEn: 'Core stability and precision mat control',
      descriptionVi:
        'Bài tập kích hoạt nhóm cơ lõi sâu, cải thiện thăng bằng và kiểm soát chuyển động với bóng và vòng kháng lực.',
      descriptionEn:
        'Deep core activation and postural alignment using precision mat sequences and props.',
      colorHex: '#8B7D96',
      softColorHex: '#F2EEF5',
      supportedModes: ['GROUP_CLASS', 'APPOINTMENT'],
      defaultDifficulty: 'BEGINNER',
      isActive: true,
      assetKey: 'pilates',
    },
    {
      id: 'disc_pilates_reformer',
      slug: 'pilates-reformer',
      nameVi: 'Pilates Reformer',
      nameEn: 'Pilates Reformer',
      taglineVi: 'Chính xác tuyệt đối trên hệ thống 8 máy Reformer',
      taglineEn: 'Spring-resistance precision across 8 Reformer stations',
      descriptionVi:
        'Huấn luyện viên theo sát tối đa 8 học viên mỗi ca trên máy Reformer gỗ sồi kết hợp lò xo kháng lực đa cấp.',
      descriptionEn:
        'Small-group precision sessions across 8 calibrated Reformer machines with spring-loaded resistance.',
      colorHex: '#8B7D96',
      softColorHex: '#F2EEF5',
      supportedModes: ['GROUP_CLASS', 'APPOINTMENT'],
      requiresSpecificEquipmentType: 'PILATES_REFORMER',
      defaultDifficulty: 'INTERMEDIATE',
      isActive: true,
      assetKey: 'pilates',
    },
    {
      id: 'disc_dance',
      slug: 'shuffle-dance',
      nameVi: 'Shuffle Dance',
      nameEn: 'Shuffle Dance',
      taglineVi: 'Nhịp điệu tốc độ cao và phối hợp chân năng lượng',
      taglineEn: 'High-tempo footwork, rhythm & cardio energy',
      descriptionVi:
        'Lớp nhảy hiện đại cường độ cao giúp đốt năng lượng vượt trội, rèn phản xạ nhịp điệu và sự dẻo dai.',
      descriptionEn:
        'Dynamic footwork choreography combining aerobic endurance, rhythm precision, and studio energy.',
      colorHex: '#E98A70',
      softColorHex: '#FCECE7',
      supportedModes: ['GROUP_CLASS'],
      defaultDifficulty: 'ALL_LEVELS',
      isActive: true,
      assetKey: 'dance',
    },
  ];

  // 2. Services
  const services: ServiceOffering[] = [
    {
      id: 'srv_gym_open',
      disciplineId: 'disc_gym',
      code: 'GYM-OPEN',
      nameVi: 'Tập Gym Tự Do (Open Access)',
      nameEn: 'Gym Open Floor Access',
      descriptionVi: 'Tự do sử dụng toàn bộ khu tạ, máy cardio và đường chạy.',
      descriptionEn: 'Unrestricted access to strength racks, cardio, and turf.',
      deliveryMode: 'OPEN_ACCESS',
      durationMinutes: 90,
      cleaningBufferMinutes: 0,
      defaultCapacity: 45,
      creditCost: 0,
      difficulty: 'ALL_LEVELS',
      isActive: true,
    },
    {
      id: 'srv_gym_metcon',
      disciplineId: 'disc_gym',
      code: 'GYM-METCON',
      nameVi: 'Strength & MetCon 60',
      nameEn: 'Strength & MetCon 60',
      descriptionVi: 'Lớp nhóm rèn luyện sức mạnh bùng nổ và sức bền tim mạch.',
      descriptionEn: 'Group strength conditioning and metabolic circuit.',
      deliveryMode: 'GROUP_CLASS',
      durationMinutes: 60,
      cleaningBufferMinutes: 15,
      defaultCapacity: 16,
      creditCost: 1,
      difficulty: 'INTERMEDIATE',
      isActive: true,
    },
    {
      id: 'srv_yoga_vinyasa',
      disciplineId: 'disc_yoga',
      code: 'YOGA-VIN',
      nameVi: 'Solar Vinyasa Flow',
      nameEn: 'Solar Vinyasa Flow',
      descriptionVi: 'Chuỗi chuyển động liên hoàn kết hợp hơi thở phục hồi năng lượng.',
      descriptionEn: 'Dynamic breath-linked vinyasa sequence for mobility and balance.',
      deliveryMode: 'GROUP_CLASS',
      durationMinutes: 60,
      cleaningBufferMinutes: 15,
      defaultCapacity: 18,
      creditCost: 1,
      difficulty: 'ALL_LEVELS',
      isActive: true,
    },
    {
      id: 'srv_pilates_mat',
      disciplineId: 'disc_pilates_mat',
      code: 'PIL-MAT',
      nameVi: 'Core Pilates Mat',
      nameEn: 'Core Pilates Mat',
      descriptionVi: 'Kiểm soát cơ bụng sâu và căn chỉnh cột sống nền tảng.',
      descriptionEn: 'Foundational mat Pilates targeting deep core stability.',
      deliveryMode: 'GROUP_CLASS',
      durationMinutes: 55,
      cleaningBufferMinutes: 15,
      defaultCapacity: 14,
      creditCost: 1,
      difficulty: 'BEGINNER',
      isActive: true,
    },
    {
      id: 'srv_pilates_ref',
      disciplineId: 'disc_pilates_reformer',
      code: 'PIL-REF',
      nameVi: 'Reformer Precision 50',
      nameEn: 'Reformer Precision 50',
      descriptionVi: 'Lớp máy Reformer giới hạn theo số máy vận hành thực tế.',
      descriptionEn: 'Machine-capped Reformer session synced to operational units.',
      deliveryMode: 'GROUP_CLASS',
      durationMinutes: 50,
      cleaningBufferMinutes: 15,
      defaultCapacity: 8,
      creditCost: 1,
      requiresEquipmentType: 'PILATES_REFORMER',
      difficulty: 'INTERMEDIATE',
      isActive: true,
    },
    {
      id: 'srv_dance_shuffle',
      disciplineId: 'disc_dance',
      code: 'SHUF-BEG',
      nameVi: 'Shuffle Velocity Groove',
      nameEn: 'Shuffle Velocity Groove',
      descriptionVi: 'Kỹ thuật Running Man, T-Step và tổ hợp nhạc điện tử.',
      descriptionEn: 'Structured footwork drills and high-energy choreo.',
      deliveryMode: 'GROUP_CLASS',
      durationMinutes: 60,
      cleaningBufferMinutes: 15,
      defaultCapacity: 20,
      creditCost: 1,
      difficulty: 'ALL_LEVELS',
      isActive: true,
    },
    {
      id: 'srv_pt_gym',
      disciplineId: 'disc_gym',
      code: 'PT-STR',
      nameVi: 'Huấn luyện Cá nhân 1-1 (Strength)',
      nameEn: '1-on-1 Strength Personal Training',
      descriptionVi: 'Buổi kèm riêng theo mục tiêu thể hình và sức mạnh.',
      descriptionEn: 'Private customized strength coaching appointment.',
      deliveryMode: 'APPOINTMENT',
      durationMinutes: 60,
      cleaningBufferMinutes: 15,
      defaultCapacity: 1,
      creditCost: 1,
      difficulty: 'ALL_LEVELS',
      isActive: true,
    },
    {
      id: 'srv_pt_pilates',
      disciplineId: 'disc_pilates_reformer',
      code: 'PT-PIL',
      nameVi: 'Huấn luyện Cá nhân 1-1 (Reformer)',
      nameEn: '1-on-1 Pilates Reformer PT',
      descriptionVi: 'Kèm riêng trên máy Reformer phục hồi và chỉnh tư thế.',
      descriptionEn: 'Private Reformer posture and rehabilitation session.',
      deliveryMode: 'APPOINTMENT',
      durationMinutes: 55,
      cleaningBufferMinutes: 15,
      defaultCapacity: 1,
      creditCost: 1,
      requiresEquipmentType: 'PILATES_REFORMER',
      difficulty: 'ALL_LEVELS',
      isActive: true,
    },
  ];

  // 3. Five Primary Training Areas (~850 m2)
  const areas: TrainingArea[] = [
    {
      id: 'area_gym',
      code: 'Z1-GYM',
      nameVi: 'Khu Gym & Sức mạnh',
      nameEn: 'Gym Zone',
      areaSqm: 320,
      capacity: 45,
      exclusiveForGroupClass: false,
      supportedDisciplineIds: ['disc_gym'],
      floorBounds: { x: 30, y: 80, w: 450, h: 220 },
      spatial3D: { x: -7.5, z: -4, w: 12, d: 9, color: '#F0F1F3' },
      descriptionVi: '320 m² sàn cao su tiêu chuẩn, 6 giàn rack thi đấu và đường chạy 20m.',
      descriptionEn: '320 sqm strength floor with 6 competition racks and turf sprint lane.',
      assetKey: 'gym',
    },
    {
      id: 'area_yoga',
      code: 'Z2-YOGA',
      nameVi: 'Studio Yoga',
      nameEn: 'Yoga Studio',
      areaSqm: 160,
      capacity: 20,
      exclusiveForGroupClass: true,
      supportedDisciplineIds: ['disc_yoga'],
      floorBounds: { x: 495, y: 80, w: 220, h: 220 },
      spatial3D: { x: 4, z: -5.5, w: 8, d: 6, color: '#F1EBF9' },
      descriptionVi: '160 m² sàn gỗ sồi cách âm, cửa kính đón nắng sáng tự nhiên.',
      descriptionEn: '160 sqm acoustic oak studio bathed in natural morning daylight.',
      assetKey: 'yoga',
    },
    {
      id: 'area_pilates',
      code: 'Z3-PIL',
      nameVi: 'Studio Pilates',
      nameEn: 'Pilates Studio',
      areaSqm: 140,
      capacity: 14,
      exclusiveForGroupClass: true,
      supportedDisciplineIds: ['disc_pilates_mat', 'disc_pilates_reformer'],
      floorBounds: { x: 30, y: 320, w: 560, h: 220 },
      spatial3D: { x: 4, z: 3, w: 8, d: 7, color: '#F2EEF5' },
      descriptionVi: '140 m² trang bị 8 máy Pilates Reformer đồng bộ và khu thảm chuyên biệt.',
      descriptionEn: '140 sqm studio housing 8 synchronized Pilates Reformers and mat bay.',
      assetKey: 'pilates',
    },
    {
      id: 'area_dance',
      code: 'Z4-DANCE',
      nameVi: 'Studio Shuffle Dance',
      nameEn: 'Dance Studio',
      areaSqm: 150,
      capacity: 22,
      exclusiveForGroupClass: true,
      supportedDisciplineIds: ['disc_dance'],
      floorBounds: { x: 730, y: 80, w: 240, h: 220 },
      spatial3D: { x: -8.5, z: 5, w: 8, d: 6.5, color: '#FCECE7' },
      descriptionVi: '150 m² sàn nhảy đàn hồi giảm chấn, tường gương toàn khổ và âm thanh Line-Array.',
      descriptionEn: '150 sqm sprung concrete floor, full-height mirrors, and studio acoustics.',
      assetKey: 'dance',
    },
    {
      id: 'area_pt',
      code: 'Z5-PT',
      nameVi: 'Khu Huấn luyện Cá nhân',
      nameEn: 'Personal Training Zone',
      areaSqm: 80,
      capacity: 6,
      exclusiveForGroupClass: false,
      supportedDisciplineIds: ['disc_gym', 'disc_yoga', 'disc_pilates_mat'],
      floorBounds: { x: 610, y: 320, w: 360, h: 220 },
      spatial3D: { x: -2.2, z: 5, w: 4, d: 6.5, color: '#EEF0F2' },
      descriptionVi: '80 m² riêng tư dành cho các buổi huấn luyện 1-1, đánh giá thể chất và phục hồi.',
      descriptionEn: '80 sqm dedicated bay for private coaching, assessment, and sled conditioning.',
      assetKey: 'facility',
    },
  ];

  // 4. Equipment (28 tracked items including 8 Pilates Reformers)
  const equipment: EquipmentItem[] = [];
  for (let i = 1; i <= 8; i++) {
    const isEighth = i === 8;
    const row = i <= 4 ? 0 : 1;
    const col = (i - 1) % 4;
    equipment.push({
      id: `eq_ref_0${i}`,
      code: `REF-0${i}`,
      nameVi: `Máy Pilates Reformer #0${i}`,
      nameEn: `Pilates Reformer #0${i}`,
      equipmentType: 'PILATES_REFORMER',
      areaId: 'area_pilates',
      technicalStatus: isEighth ? 'UNDER_MAINTENANCE' : 'OPERATIONAL',
      allocationStatus: isEighth ? 'AVAILABLE' : 'AVAILABLE',
      serialNumber: `KNTQ-PRF-2026-0${i}`,
      lastServicedAt: '2026-12-01T10:00:00+07:00',
      notes: isEighth
        ? 'Đang bảo trì thay dây lò xo kháng lực đỏ.'
        : 'Đạt chuẩn vận hành.',
      spatialPos: {
        x: 1.8 + col * 1.5,
        y: 0,
        z: 1.5 + row * 3.0,
        rotY: 0,
      },
    });
  }

  // Gym equipment
  for (let i = 1; i <= 10; i++) {
    equipment.push({
      id: `eq_gym_${String(i).padStart(2, '0')}`,
      code: i <= 6 ? `RACK-0${i}` : `CARDIO-0${i - 6}`,
      nameVi: i <= 6 ? `Giàn Squat Rack #0${i}` : `Máy chạy bộ Velocity #0${i - 6}`,
      nameEn: i <= 6 ? `Competition Rack #0${i}` : `Velocity Treadmill #0${i - 6}`,
      equipmentType: i <= 6 ? 'POWER_RACK' : 'TREADMILL',
      areaId: 'area_gym',
      technicalStatus: 'OPERATIONAL',
      allocationStatus: 'AVAILABLE',
      serialNumber: `KNTQ-GYM-2026-${String(i).padStart(2, '0')}`,
      lastServicedAt: '2026-11-20T09:00:00+07:00',
      spatialPos: {
        x: -11.5 + ((i - 1) % 5) * 2.1,
        y: 0,
        z: i <= 5 ? -6.5 : -2.0,
      },
    });
  }

  // Yoga, Dance, PT equipment
  for (let i = 1; i <= 4; i++) {
    equipment.push({
      id: `eq_yoga_0${i}`,
      code: `YOGA-ST-0${i}`,
      nameVi: `Cụm thảm & khối hỗ trợ Yoga #0${i}`,
      nameEn: `Yoga Mat & Prop Station #0${i}`,
      equipmentType: 'YOGA_STATION',
      areaId: 'area_yoga',
      technicalStatus: 'OPERATIONAL',
      allocationStatus: 'AVAILABLE',
      serialNumber: `KNTQ-YOG-0${i}`,
      lastServicedAt: '2026-12-05T08:00:00+07:00',
      spatialPos: { x: 1.5 + (i - 1) * 1.7, y: 0, z: -5.5 },
    });
  }
  for (let i = 1; i <= 2; i++) {
    equipment.push({
      id: `eq_dance_0${i}`,
      code: `SND-DNC-0${i}`,
      nameVi: `Hệ thống âm thanh Studio Dance #0${i}`,
      nameEn: `Dance Studio Acoustic Rig #0${i}`,
      equipmentType: 'AUDIO_RIG',
      areaId: 'area_dance',
      technicalStatus: 'OPERATIONAL',
      allocationStatus: 'AVAILABLE',
      serialNumber: `KNTQ-DNC-0${i}`,
      lastServicedAt: '2026-11-28T08:00:00+07:00',
      spatialPos: { x: -10.5 + (i - 1) * 4.0, y: 0, z: 3.2 },
    });
  }
  for (let i = 1; i <= 4; i++) {
    equipment.push({
      id: `eq_pt_0${i}`,
      code: `PT-RIG-0${i}`,
      nameVi: `Trạm PT Đa năng & Xe đẩy #0${i}`,
      nameEn: `PT Functional & Sled Rig #0${i}`,
      equipmentType: 'PT_STATION',
      areaId: 'area_pt',
      technicalStatus: 'OPERATIONAL',
      allocationStatus: 'AVAILABLE',
      serialNumber: `KNTQ-PT-0${i}`,
      lastServicedAt: '2026-12-02T08:00:00+07:00',
      spatialPos: { x: -3.2 + (i % 2) * 1.8, y: 0, z: 3.6 + Math.floor((i - 1) / 2) * 2.5 },
    });
  }

  // Maintenance order for REF-08
  const maintenanceOrders: MaintenanceWorkOrder[] = [
    {
      id: 'mwo_ref08',
      equipmentId: 'eq_ref_08',
      reportedByStaffId: 'stf_01',
      titleVi: 'Thay thế lò xo kháng lực đỏ & cân chỉnh ray trượt REF-08',
      titleEn: 'Replace red resistance spring & recalibrate carriage track on REF-08',
      description:
        'Phát hiện độ căng không đều ở lò xo tải trọng cao khi kiểm tra đầu tuần. Tạm khóa máy để thay linh kiện chính hãng.',
      status: 'IN_PROGRESS',
      createdAt: '2026-12-14T16:00:00+07:00',
      estimatedCompletionAt: '2026-12-16T18:00:00+07:00',
    },
  ];

  // 5. 18 Trainers & 9 Staff + UserAccounts
  const trainerSpecs: Array<{
    name: string;
    discs: string[];
    years: number;
    certs: string[];
    specVi: string[];
    specEn: string[];
  }> = [
    {
      name: 'Lê Bảo Ngọc',
      discs: ['disc_pilates_reformer', 'disc_pilates_mat', 'disc_yoga'],
      years: 8,
      certs: ['STOTT Pilates Certified', 'RYT-500'],
      specVi: ['Reformer Chỉnh hình', 'Vinyasa Phục hồi'],
      specEn: ['Precision Reformer', 'Restorative Vinyasa'],
    },
    {
      name: 'Phạm Quốc Hưng',
      discs: ['disc_gym', 'disc_pilates_mat'],
      years: 7,
      certs: ['NSCA-CSCS', 'FMS Level 2'],
      specVi: ['Sức mạnh Olympic', 'MetCon Hiệu suất'],
      specEn: ['Olympic Strength', 'MetCon Conditioning'],
    },
    {
      name: 'Trần Minh Thư',
      discs: ['disc_yoga', 'disc_pilates_mat'],
      years: 6,
      certs: ['RYT-500', 'Mobility Specialist'],
      specVi: ['Solar Vinyasa', 'Linh hoạt Khớp'],
      specEn: ['Solar Vinyasa', 'Joint Mobility'],
    },
    {
      name: 'Nguyễn Hoàng Nam',
      discs: ['disc_dance', 'disc_gym'],
      years: 5,
      certs: ['ACE Group Fitness', 'Urban Footwork'],
      specVi: ['Shuffle Velocity', 'Cardio Nhịp điệu'],
      specEn: ['Shuffle Velocity', 'Rhythm Cardio'],
    },
    {
      name: 'Võ Khánh Linh',
      discs: ['disc_pilates_reformer', 'disc_pilates_mat'],
      years: 6,
      certs: ['BASI Pilates Comprehensive'],
      specVi: ['Reformer Core', 'Phục hồi Cột sống'],
      specEn: ['Reformer Core', 'Spine Alignment'],
    },
    {
      name: 'Đặng Tuấn Kiệt',
      discs: ['disc_gym'],
      years: 9,
      certs: ['NASM-CPT', 'Precision Nutrition L1'],
      specVi: ['Hypertrophy', 'Athletic Conditioning'],
      specEn: ['Hypertrophy', 'Athletic Conditioning'],
    },
  ];

  const extraTrainerProfiles: Array<{
    bioVi: string;
    bioEn: string;
    certs: string[];
    specVi: string[];
    specEn: string[];
  }> = [
    {
      bioVi: 'Chuyên gia kiểm soát nhịp thở và chuỗi Vinyasa trị liệu, đồng hành cùng học viên xây nền tảng linh hoạt cột sống.',
      bioEn: 'Breathwork and therapeutic Vinyasa specialist building spinal resilience and fluid mobility.',
      certs: ['RYT-500 Yoga Alliance', 'Anatomy Trains'],
      specVi: ['Vinyasa Trị liệu', 'Cân bằng Hơi thở'],
      specEn: ['Therapeutic Vinyasa', 'Breath Mechanics'],
    },
    {
      bioVi: 'Huấn luyện viên sức mạnh chức năng và vận động đa khớp, giàu kinh nghiệm thiết kế giáo án tăng cơ bền vững.',
      bioEn: 'Functional strength coach specializing in multi-joint power and sustainable hypertrophy.',
      certs: ['NSCA-CSCS', 'TRX Suspension L2'],
      specVi: ['Sức mạnh Chức năng', 'Tăng cơ Khoa học'],
      specEn: ['Functional Strength', 'Hypertrophy'],
    },
    {
      bioVi: 'Tập trung chỉnh sửa tư thế văn phòng và siết cơ lõi sâu trên máy Pilates Reformer cho mọi cấp độ.',
      bioEn: 'Posture alignment and deep core Reformer specialist tailored for urban professionals.',
      certs: ['STOTT Pilates Level 2', 'Pre/Post-Natal Pilates'],
      specVi: ['Chỉnh tư thế Reformer', 'Cơ lõi Sâu'],
      specEn: ['Reformer Posture', 'Deep Core Control'],
    },
    {
      bioVi: 'Năng lượng bùng nổ với phong cách Shuffle Footwork kết hợp Cardio cường độ cao giúp đốt năng lượng hiệu quả.',
      bioEn: 'High-energy Shuffle Footwork and cardio rhythm instructor focused on stamina and musicality.',
      certs: ['ACE Group Fitness', 'Street Dance Pro'],
      specVi: ['Shuffle Footwork', 'Cardio Đốt mỡ'],
      specEn: ['Shuffle Footwork', 'High-Energy Cardio'],
    },
    {
      bioVi: 'Chuyên về Yin Yoga phục hồi hệ thần kinh và giải phóng căng cơ sâu sau các buổi tập sức mạnh cường độ cao.',
      bioEn: 'Restorative Yin Yoga and myofascial release specialist aiding post-strength athletic recovery.',
      certs: ['RYT-300 Yin & Restorative', 'FRC Mobility'],
      specVi: ['Yin Phục hồi', 'Giải phóng Cơ sâu'],
      specEn: ['Restorative Yin', 'Myofascial Mobility'],
    },
    {
      bioVi: 'Chuyên sâu cử tạ Olympic, cải thiện tốc độ bứt phá và khả năng kiểm soát tải trọng an toàn cho khớp gối.',
      bioEn: 'Olympic lifting and athletic speed coach prioritizing joint-safe progressive overload.',
      certs: ['USAW Level 1', 'NASM-PES'],
      specVi: ['Barbell Kỹ thuật', 'Sức bền Tốc độ'],
      specEn: ['Barbell Technique', 'Athletic Power'],
    },
    {
      bioVi: 'Kết hợp Pilates thảm cổ điển với bài tập ổn định khớp hông, phù hợp cho người mới bắt đầu xây nền tảng.',
      bioEn: 'Classical Mat Pilates coach focusing on hip stability and foundational movement control.',
      certs: ['Polestar Pilates Mat', 'NASM-CES'],
      specVi: ['Pilates Mat Nền tảng', 'Ổn định Khớp hông'],
      specEn: ['Classical Mat Pilates', 'Hip Stability'],
    },
    {
      bioVi: 'Chuyên gia HIIT Circuit và bài tập thể lực toàn thân tối ưu cho học viên bận rộn cần hiệu quả cao trong 50 phút.',
      bioEn: 'HIIT circuit and metabolic conditioning specialist designing efficient 50-minute athletic blocks.',
      certs: ['CrossFit L2', 'Kettlebell StrongFirst'],
      specVi: ['HIIT Metabolic', 'Kettlebell Power'],
      specEn: ['Metabolic HIIT', 'Kettlebell Conditioning'],
    },
    {
      bioVi: 'Định hướng kỹ thuật Pilates Reformer nâng cao, phát triển độ dẻo dai và sức mạnh kiểm soát toàn thân.',
      bioEn: 'Advanced Reformer choreography coach building full-body endurance and eccentric strength.',
      certs: ['BASI Pilates Graduate', 'Barre Intensity'],
      specVi: ['Reformer Nâng cao', 'Điêu khắc Hình thể'],
      specEn: ['Advanced Reformer', 'Sculpt & Tone'],
    },
    {
      bioVi: 'Huấn luyện viên Shuffle Groove & Choreography trẻ trung, giúp học viên tự tin làm chủ nhịp điệu ngay từ buổi đầu.',
      bioEn: 'Modern Shuffle Groove & choreography coach helping beginners master footwork rhythm fast.',
      certs: ['AFAA Group Exercise', 'Urban Choreography'],
      specVi: ['Shuffle Groove', 'Biên đạo Nhịp điệu'],
      specEn: ['Shuffle Groove', 'Rhythm Choreography'],
    },
    {
      bioVi: 'Chuyên thiết kế giáo án Hatha Yoga cân bằng thân-tâm và cải thiện biên độ vai lưng cho người làm việc văn phòng.',
      bioEn: 'Mindful Hatha Yoga coach restoring shoulder mobility and balanced postural strength.',
      certs: ['E-RYT 200', 'Yoga Therapy Cert'],
      specVi: ['Hatha Cân bằng', 'Mở vai & Cột sống'],
      specEn: ['Balanced Hatha', 'Shoulder & Spine'],
    },
    {
      bioVi: 'Chuyên về PT phục hồi vận động và rèn luyện thể lực nền tảng, theo sát chỉ số InBody và dinh dưỡng từng tuần.',
      bioEn: 'Corrective conditioning and PT coach tracking weekly InBody composition and nutrition milestones.',
      certs: ['NASM-CPT', 'Precision Nutrition L1'],
      specVi: ['PT Phục hồi Vận động', 'Tối ưu InBody'],
      specEn: ['Corrective PT', 'Body Recomposition'],
    },
  ];

  const featuredBiosVi = [
    '8 năm chuyên sâu Pilates Reformer trị liệu và phục hồi cột sống, chứng nhận quốc tế STOTT Pilates.',
    '7 năm huấn luyện sức mạnh Olympic & MetCon, chuyên tối ưu hiệu suất cơ bắp và an toàn khớp.',
    '6 năm dẫn dắt Solar Vinyasa & Mobility, kết hợp hơi thở sâu với kiểm soát linh hoạt đa khớp.',
    '5 năm đào tạo Shuffle Velocity & Cardio nhịp điệu, nổi bật với giáo án năng lượng cao và dễ tiếp cận.',
    '6 năm đào tạo BASI Pilates Reformer, chú trọng cân bằng cơ lõi sâu và chỉnh chuẩn tư thế hiện đại.',
    '9 năm huấn luyện Hypertrophy & dinh dưỡng thể thao, đồng hành nhiều học viên chuyển hóa hình thể rõ rệt.',
  ];
  const featuredBiosEn = [
    '8 years specializing in STOTT Pilates Reformer precision, spinal stability, and athletic rehabilitation.',
    '7 years coaching Olympic strength and MetCon conditioning with emphasis on progressive joint-safe loading.',
    '6 years teaching Solar Vinyasa and joint mobility, blending breath discipline with athletic flow.',
    '5 years leading Shuffle Velocity and rhythm cardio classes crafted for stamina and footwork mastery.',
    '6 years coaching BASI Reformer Core and posture alignment for modern high-performance lifestyles.',
    '9 years in hypertrophy training and Precision Nutrition coaching for measurable body recomposition.',
  ];

  const trainers: TrainerProfile[] = [];
  const trainerAvailabilities: TrainerAvailability[] = [];

  for (let i = 1; i <= 18; i++) {
    const preset = trainerSpecs[i - 1];
    const extra = extraTrainerProfiles[(i - 7 + extraTrainerProfiles.length) % extraTrainerProfiles.length];
    const generated = buildName(rng, i + 4);
    const fullName = preset ? preset.name : generated.name;
    const discPool = ['disc_gym', 'disc_yoga', 'disc_pilates_mat', 'disc_pilates_reformer', 'disc_dance'];
    const discs = preset
      ? preset.discs
      : [discPool[(i - 1) % discPool.length], discPool[i % discPool.length]];

    const trnId = `trn_${String(i).padStart(2, '0')}`;
    trainers.push({
      id: trnId,
      staffId: `stf_trn_${String(i).padStart(2, '0')}`,
      fullName,
      email: `trainer${i}@example.kinetiq.vn`,
      phone: `090${String(1000000 + i * 731).slice(0, 7)}`,
      bioVi: preset ? featuredBiosVi[i - 1] : extra.bioVi,
      bioEn: preset ? featuredBiosEn[i - 1] : extra.bioEn,
      yearsExperience: preset ? preset.years : 3 + (i % 6),
      qualifiedDisciplineIds: Array.from(new Set(discs)),
      certifications: preset ? preset.certs : extra.certs,
      specialtiesVi: preset ? preset.specVi : extra.specVi,
      specialtiesEn: preset ? preset.specEn : extra.specEn,
      avatarCode: `TRN-${String(i).padStart(2, '0')}`,
      ratingDemo: Number((4.7 + (i % 4) * 0.08).toFixed(2)),
      isFeatured: i <= 6,
    });

    // Weekly availability Mon-Sun 06:00 - 21:30
    for (let dow = 0; dow <= 6; dow++) {
      trainerAvailabilities.push({
        id: `tav_${trnId}_${dow}`,
        trainerId: trnId,
        dayOfWeek: dow,
        startHour: '06:00',
        endHour: '21:30',
        isAvailableForPT: true,
      });
    }
  }

  // 9 Operational & Admin Staff
  const staffRoles: Array<{
    id: string;
    accId: string;
    name: string;
    role: StaffMember['role'];
    email: string;
    deptVi: string;
    deptEn: string;
  }> = [
    { id: 'stf_01', accId: 'acc_manager', name: 'Nguyễn Minh Khoa', role: 'MANAGER', email: 'manager@kinetiq.demo', deptVi: 'Ban Quản lý Trung tâm', deptEn: 'Center Management' },
    { id: 'stf_02', accId: 'acc_reception', name: 'Trần Thảo Vy', role: 'RECEPTIONIST', email: 'reception@kinetiq.demo', deptVi: 'Lễ tân & Trải nghiệm', deptEn: 'Reception & Front Desk' },
    { id: 'stf_03', accId: 'acc_finance', name: 'Đặng Thu Hà', role: 'ACCOUNTANT', email: 'finance@kinetiq.demo', deptVi: 'Tài chính & Kế toán', deptEn: 'Finance & Accounting' },
    { id: 'stf_04', accId: 'acc_admin', name: 'Vũ Đức Anh', role: 'SYSTEM_ADMIN', email: 'admin@kinetiq.demo', deptVi: 'Quản trị Hệ thống', deptEn: 'System Administration' },
    { id: 'stf_05', accId: 'acc_rec2', name: 'Phan Minh Châu', role: 'RECEPTIONIST', email: 'reception2@example.kinetiq.vn', deptVi: 'Lễ tân & Trải nghiệm', deptEn: 'Reception & Front Desk' },
    { id: 'stf_06', accId: 'acc_rec3', name: 'Bùi Gia Hân', role: 'RECEPTIONIST', email: 'reception3@example.kinetiq.vn', deptVi: 'Tư vấn Hội viên', deptEn: 'Member Advisory' },
    { id: 'stf_07', accId: 'acc_fin2', name: 'Hoàng Nhật Linh', role: 'ACCOUNTANT', email: 'finance2@example.kinetiq.vn', deptVi: 'Tài chính & Đối soát', deptEn: 'Finance & Reconciliation' },
    { id: 'stf_08', accId: 'acc_mgr2', name: 'Lý Thành Đạt', role: 'MANAGER', email: 'ops@example.kinetiq.vn', deptVi: 'Vận hành Thiết bị', deptEn: 'Facility Operations' },
    { id: 'stf_09', accId: 'acc_adm2', name: 'Ngô Quốc Quân', role: 'SYSTEM_ADMIN', email: 'sys2@example.kinetiq.vn', deptVi: 'Hạ tầng Dữ liệu', deptEn: 'Data & Security' },
  ];

  const staff: StaffMember[] = staffRoles.map((s, idx) => ({
    id: s.id,
    accountId: s.accId,
    fullName: s.name,
    role: s.role,
    email: s.email,
    phone: `0918${String(100000 + idx * 1234).slice(0, 6)}`,
    departmentVi: s.deptVi,
    departmentEn: s.deptEn,
    status: 'ACTIVE',
    joinedAt: '2025-03-01T08:00:00+07:00',
  }));

  const accounts: UserAccount[] = [
    ...staffRoles.map((s) => ({
      id: s.accId,
      email: s.email,
      passwordDemo: 'KinetiqDemo#2026',
      role: s.role,
      displayName: s.name,
      staffId: s.id,
      status: 'ACTIVE' as const,
    })),
    {
      id: 'acc_trainer_01',
      email: 'trainer@kinetiq.demo',
      passwordDemo: 'KinetiqDemo#2026',
      role: 'TRAINER',
      displayName: trainers[0].fullName,
      staffId: trainers[0].staffId,
      trainerId: trainers[0].id,
      status: 'ACTIVE',
    },
    {
      id: 'acc_trainer_02',
      email: 'trainer2@kinetiq.demo',
      passwordDemo: 'KinetiqDemo#2026',
      role: 'TRAINER',
      displayName: trainers[1].fullName,
      staffId: trainers[1].staffId,
      trainerId: trainers[1].id,
      status: 'ACTIVE',
    },
    {
      id: 'acc_member_01',
      email: 'member@kinetiq.demo',
      passwordDemo: 'KinetiqDemo#2026',
      role: 'MEMBER',
      displayName: 'Hoàng Gia Linh',
      memberId: 'mem_001',
      status: 'ACTIVE',
    },
  ];

  // 6. Membership Plans with Versioned Snapshots
  const plans: MembershipPlan[] = [
    {
      id: 'plan_gym_essential',
      code: 'GYM-ESS-30',
      nameVi: 'Gym Essential',
      nameEn: 'Gym Essential',
      summaryVi: 'Tập Gym không giới hạn trong 30 ngày tại khu Gym Zone 320m².',
      summaryEn: '30 days of unlimited open-access Gym Zone training.',
      isFeatured: false,
      isActive: true,
      currentVersionId: 'pv_gym_v1',
      versions: [
        {
          id: 'pv_gym_v1',
          planId: 'plan_gym_essential',
          versionNumber: 1,
          priceVnd: 599000,
          durationDays: 30,
          entitlements: [
            {
              id: 'ent_gym_unlim',
              model: 'UNLIMITED',
              disciplineIds: ['disc_gym'],
              deliveryModes: ['OPEN_ACCESS'],
              totalCredits: null,
              labelVi: 'Không giới hạn Gym Open Access',
              labelEn: 'Unlimited Gym Open Access',
            },
          ],
          policy: policyWithAdvance('pol_gym_v1', 7),
          effectiveFrom: '2026-01-01T00:00:00+07:00',
          isCurrent: true,
          changeNote: 'Phiên bản chuẩn khai trương',
        },
      ],
    },
    {
      id: 'plan_yoga_flex',
      code: 'YOGA-FLX-12',
      nameVi: 'Yoga Flex 12',
      nameEn: 'Yoga Flex 12',
      summaryVi: '12 buổi lớp Yoga nhóm linh hoạt trong 45 ngày.',
      summaryEn: '12 Yoga group class sessions valid within 45 days.',
      isFeatured: false,
      isActive: true,
      currentVersionId: 'pv_yoga_v1',
      versions: [
        {
          id: 'pv_yoga_v1',
          planId: 'plan_yoga_flex',
          versionNumber: 1,
          priceVnd: 1200000,
          durationDays: 45,
          entitlements: [
            {
              id: 'ent_yoga_12',
              model: 'FIXED_CREDITS',
              disciplineIds: ['disc_yoga'],
              deliveryModes: ['GROUP_CLASS'],
              totalCredits: 12,
              labelVi: '12 lượt lớp Yoga nhóm',
              labelEn: '12 Yoga group class credits',
            },
          ],
          policy: policyWithAdvance('pol_yoga_v1', 10),
          effectiveFrom: '2026-01-01T00:00:00+07:00',
          isCurrent: true,
        },
      ],
    },
    {
      id: 'plan_pilates_8',
      code: 'PIL-REF-08',
      nameVi: 'Pilates Reformer 8',
      nameEn: 'Pilates Reformer 8',
      summaryVi: '8 buổi Pilates Reformer hoặc Mat trong 45 ngày trên hệ máy chuẩn.',
      summaryEn: '8 Pilates Reformer or Mat sessions within 45 days.',
      badgeText: 'POPULAR',
      badgeTextVi: 'Phổ biến nhất',
      badgeTextEn: 'Most Popular',
      isFeatured: true,
      isActive: true,
      currentVersionId: 'pv_pilates_v1',
      versions: [
        {
          id: 'pv_pilates_v1',
          planId: 'plan_pilates_8',
          versionNumber: 1,
          priceVnd: 2400000,
          durationDays: 45,
          entitlements: [
            {
              id: 'ent_pilates_8',
              model: 'FIXED_CREDITS',
              disciplineIds: ['disc_pilates_reformer', 'disc_pilates_mat'],
              deliveryModes: ['GROUP_CLASS'],
              totalCredits: 8,
              labelVi: '8 lượt Pilates Reformer / Mat',
              labelEn: '8 Pilates Reformer / Mat credits',
            },
          ],
          policy: policyWithAdvance('pol_pilates_v1', 14),
          effectiveFrom: '2026-01-01T00:00:00+07:00',
          isCurrent: true,
          changeNote: 'Gói 8 buổi gốc (v1)',
        },
      ],
    },
    {
      id: 'plan_dance_pass',
      code: 'DNC-PASS-10',
      nameVi: 'Dance Pass 10',
      nameEn: 'Dance Pass 10',
      summaryVi: '10 buổi Shuffle Dance năng lượng cao trong 45 ngày.',
      summaryEn: '10 high-energy Shuffle Dance classes within 45 days.',
      isFeatured: false,
      isActive: true,
      currentVersionId: 'pv_dance_v1',
      versions: [
        {
          id: 'pv_dance_v1',
          planId: 'plan_dance_pass',
          versionNumber: 1,
          priceVnd: 950000,
          durationDays: 45,
          entitlements: [
            {
              id: 'ent_dance_10',
              model: 'FIXED_CREDITS',
              disciplineIds: ['disc_dance'],
              deliveryModes: ['GROUP_CLASS'],
              totalCredits: 10,
              labelVi: '10 lượt lớp Shuffle Dance',
              labelEn: '10 Shuffle Dance credits',
            },
          ],
          policy: policyWithAdvance('pol_dance_v1', 7),
          effectiveFrom: '2026-01-01T00:00:00+07:00',
          isCurrent: true,
        },
      ],
    },
    {
      id: 'plan_all_access',
      code: 'ALL-ACC-30',
      nameVi: 'All Access',
      nameEn: 'All Access',
      summaryVi: 'Gym không giới hạn + 12 lượt dùng chung Yoga, Dance & Strength Class trong 30 ngày.',
      summaryEn: 'Unlimited Gym floor + 12 shared Yoga, Dance & Strength class credits for 30 days.',
      badgeText: 'SOLAR CHOICE',
      badgeTextVi: 'Lựa chọn Solar',
      badgeTextEn: 'Solar Choice',
      isFeatured: true,
      isActive: true,
      currentVersionId: 'pv_all_v1',
      versions: [
        {
          id: 'pv_all_v1',
          planId: 'plan_all_access',
          versionNumber: 1,
          priceVnd: 1799000,
          durationDays: 30,
          entitlements: [
            {
              id: 'ent_all_gym',
              model: 'UNLIMITED',
              disciplineIds: ['disc_gym'],
              deliveryModes: ['OPEN_ACCESS'],
              totalCredits: null,
              labelVi: 'Không giới hạn Gym Open Access',
              labelEn: 'Unlimited Gym Open Access',
            },
            {
              id: 'ent_all_shared',
              model: 'SHARED_CREDITS',
              disciplineIds: ['disc_yoga', 'disc_dance', 'disc_gym', 'disc_pilates_mat'],
              deliveryModes: ['GROUP_CLASS'],
              totalCredits: 12,
              labelVi: '12 lượt dùng chung Lớp Nhóm (Yoga / Dance / Mat)',
              labelEn: '12 shared Group Class credits (Yoga / Dance / Mat)',
            },
          ],
          policy: policyWithAdvance('pol_all_v1', 10),
          effectiveFrom: '2026-01-01T00:00:00+07:00',
          isCurrent: true,
        },
      ],
    },
    {
      id: 'plan_pt_10',
      code: 'PT-1ON1-10',
      nameVi: 'Personal Training 10',
      nameEn: 'Personal Training 10',
      summaryVi: '10 buổi huấn luyện cá nhân 1-1 cùng HLV chuyên biệt trong 60 ngày.',
      summaryEn: '10 private 1-on-1 Personal Training appointments within 60 days.',
      isFeatured: false,
      isActive: true,
      currentVersionId: 'pv_pt_v1',
      versions: [
        {
          id: 'pv_pt_v1',
          planId: 'plan_pt_10',
          versionNumber: 1,
          priceVnd: 4500000,
          durationDays: 60,
          entitlements: [
            {
              id: 'ent_pt_10',
              model: 'FIXED_CREDITS',
              disciplineIds: ['disc_gym', 'disc_yoga', 'disc_pilates_reformer', 'disc_pilates_mat'],
              deliveryModes: ['APPOINTMENT'],
              totalCredits: 10,
              labelVi: '10 buổi hẹn Huấn luyện Cá nhân 1-1',
              labelEn: '10 Personal Training appointments',
            },
          ],
          policy: policyWithAdvance('pol_pt_v1', 21),
          effectiveFrom: '2026-01-01T00:00:00+07:00',
          isCurrent: true,
        },
      ],
    },
    {
      id: 'plan_offpeak_morning',
      code: 'OFFPK-AM-30',
      nameVi: 'Off-Peak Morning 30',
      nameEn: 'Off-Peak Morning 30',
      summaryVi: 'Tập Gym không giới hạn + 8 lớp Yoga/Dance khung giờ sáng 06:00–16:00 trong 30 ngày.',
      summaryEn: 'Unlimited morning Gym + 8 Yoga/Dance sessions (06:00–16:00) for 30 days.',
      badgeText: 'MORNING VALUE',
      badgeTextVi: 'Ưu đãi Buổi sáng',
      badgeTextEn: 'Morning Value',
      isFeatured: false,
      isActive: true,
      currentVersionId: 'pv_offpeak_v1',
      versions: [
        {
          id: 'pv_offpeak_v1',
          planId: 'plan_offpeak_morning',
          versionNumber: 1,
          priceVnd: 990000,
          durationDays: 30,
          entitlements: [
            {
              id: 'ent_offpeak_gym',
              model: 'UNLIMITED',
              disciplineIds: ['disc_gym'],
              deliveryModes: ['OPEN_ACCESS'],
              totalCredits: null,
              accessWindow: { allowedStartHm: '06:00', allowedEndHm: '16:00' },
              labelVi: 'Gym Open Access khung 06:00–16:00',
              labelEn: 'Morning Gym Open Access (06:00–16:00)',
            },
            {
              id: 'ent_offpeak_group',
              model: 'SHARED_CREDITS',
              disciplineIds: ['disc_yoga', 'disc_dance'],
              deliveryModes: ['GROUP_CLASS'],
              totalCredits: 8,
              accessWindow: { allowedStartHm: '06:00', allowedEndHm: '16:00' },
              labelVi: '8 lượt lớp Yoga / Dance giờ thấp điểm',
              labelEn: '8 off-peak Yoga / Dance class credits',
            },
          ],
          policy: policyWithAdvance('pol_offpeak_v1', 7),
          effectiveFrom: '2026-01-01T00:00:00+07:00',
          isCurrent: true,
        },
      ],
    },
    {
      id: 'plan_pilates_pro_16',
      code: 'PIL-PRO-16',
      nameVi: 'Pilates Reformer Pro 16',
      nameEn: 'Pilates Reformer Pro 16',
      summaryVi: '16 buổi Pilates Reformer chuyên sâu + 2 buổi đánh giá tư thế cá nhân trong 60 ngày.',
      summaryEn: '16 intensive Pilates Reformer classes + 2 private posture assessments over 60 days.',
      badgeText: 'PRO STUDIO',
      badgeTextVi: 'Studio Chuyên sâu',
      badgeTextEn: 'Pro Studio',
      isFeatured: false,
      isActive: true,
      currentVersionId: 'pv_pil_pro_v1',
      versions: [
        {
          id: 'pv_pil_pro_v1',
          planId: 'plan_pilates_pro_16',
          versionNumber: 1,
          priceVnd: 4290000,
          durationDays: 60,
          entitlements: [
            {
              id: 'ent_pil_pro_16',
              model: 'FIXED_CREDITS',
              disciplineIds: ['disc_pilates_reformer', 'disc_pilates_mat'],
              deliveryModes: ['GROUP_CLASS'],
              totalCredits: 16,
              labelVi: '16 lượt Pilates Reformer / Mat',
              labelEn: '16 Pilates Reformer / Mat credits',
            },
            {
              id: 'ent_pil_pro_pt',
              model: 'FIXED_CREDITS',
              disciplineIds: ['disc_pilates_reformer'],
              deliveryModes: ['APPOINTMENT'],
              totalCredits: 2,
              labelVi: '2 buổi đánh giá tư thế 1-1 cùng HLV',
              labelEn: '2 private 1-on-1 posture assessments',
            },
          ],
          policy: policyWithAdvance('pol_pil_pro_v1', 14),
          effectiveFrom: '2026-01-01T00:00:00+07:00',
          isCurrent: true,
        },
      ],
    },
  ];

  // 7. Seed 600 Members
  const members: Member[] = [];
  const fixedDemoMembers: Array<Partial<Member> & { id: string; fullName: string; email: string }> = [
    {
      id: 'mem_001',
      memberCode: 'KNTQ-0001',
      fullName: 'Hoàng Gia Linh',
      phone: '0901234001',
      email: 'member@kinetiq.demo',
      gender: 'F',
      preferredDisciplineIds: ['disc_pilates_reformer', 'disc_yoga', 'disc_gym'],
      status: 'ACTIVE',
    },
    {
      id: 'mem_002',
      memberCode: 'KNTQ-0002',
      fullName: 'Trần Quang Minh',
      phone: '0901234002',
      email: 'minh.tran@example.kinetiq.vn',
      gender: 'M',
      preferredDisciplineIds: ['disc_pilates_reformer', 'disc_gym'],
      status: 'ACTIVE',
    },
    {
      id: 'mem_003',
      memberCode: 'KNTQ-0003',
      fullName: 'Phạm Ngọc Anh',
      phone: '0901234003',
      email: 'ngocanh.pham@example.kinetiq.vn',
      gender: 'F',
      preferredDisciplineIds: ['disc_pilates_reformer', 'disc_yoga'],
      status: 'ACTIVE',
    },
    {
      id: 'mem_004',
      memberCode: 'KNTQ-0004',
      fullName: 'Đỗ Minh Tuấn',
      phone: '0901234004',
      email: 'tuan.do@example.kinetiq.vn',
      gender: 'M',
      preferredDisciplineIds: ['disc_gym', 'disc_dance'],
      status: 'ACTIVE',
    },
    {
      id: 'mem_005',
      memberCode: 'KNTQ-0005',
      fullName: 'Vũ Khánh Chi',
      phone: '0901234005',
      email: 'chi.vu@example.kinetiq.vn',
      gender: 'F',
      preferredDisciplineIds: ['disc_pilates_reformer', 'disc_dance'],
      status: 'ACTIVE',
    },
  ];

  for (let i = 1; i <= 600; i++) {
    const preset = fixedDemoMembers[i - 1];
    const generated = buildName(rng, i);
    const id = `mem_${String(i).padStart(3, '0')}`;
    const code = `KNTQ-${String(i).padStart(4, '0')}`;
    const status = preset?.status ?? (i % 45 === 0 ? 'SUSPENDED' : 'ACTIVE');
    members.push({
      id,
      memberCode: code,
      fullName: preset?.fullName ?? generated.name,
      phone: preset?.phone ?? `09${String(10000000 + i * 1379).slice(0, 8)}`,
      email: preset?.email ?? `member${i}@example.kinetiq.vn`,
      gender: preset?.gender ?? generated.gender,
      dateOfBirth: `${1986 + (i % 16)}-${String(1 + (i % 12)).padStart(2, '0')}-${String(1 + (i % 27)).padStart(2, '0')}`,
      address: `Quận ${(i % 10) + 1}, TP. Hồ Chí Minh`,
      status,
      joinedAt: addDaysIso(nowIso, -(12 + (i % 240))),
      qrToken: `QR-${code}`,
      emergencyContact: `098${String(1000000 + i * 571).slice(0, 7)}`,
      preferredDisciplineIds: preset?.preferredDisciplineIds ?? [disciplines[i % disciplines.length].id],
      notes:
        i === 1
          ? [
              {
                id: 'note_001',
                authorStaffId: 'stf_02',
                content: 'Hội viên ưu tiên khung giờ Pilates chiều tối và buổi sáng cuối tuần.',
                createdAt: addDaysIso(nowIso, -5),
              },
            ]
          : [],
      version: 1,
    });
  }

  // 8. Memberships, CreditBuckets, Ledger, Orders, Invoices, Payments, Refunds
  const memberships: Membership[] = [];
  const creditBuckets: CreditBucket[] = [];
  const creditReservations: CreditReservation[] = [];
  const entitlementTransactions: EntitlementTransaction[] = [];
  const orders: Order[] = [];
  const invoices: Invoice[] = [];
  const payments: PaymentTransaction[] = [];
  const refunds: RefundTransaction[] = [];
  const refundApprovals: RefundApproval[] = [];

  function createPurchasedMembership(params: {
    indexTag: string;
    memberId: string;
    plan: MembershipPlan;
    startsAt: string;
    purchasedAt: string;
    status: Membership['status'];
    method: PaymentTransaction['method'];
    preConsumed?: number;
    expiredCredits?: number;
    expireAllRemaining?: boolean;
  }) {
    const pv = params.plan.versions[0];
    const endsAt = addDaysIso(params.startsAt, pv.durationDays);
    const msId = `ms_${params.indexTag}`;
    const ordId = `ord_${params.indexTag}`;
    const invId = `inv_${params.indexTag}`;
    const payId = `pay_${params.indexTag}`;

    orders.push({
      id: ordId,
      memberId: params.memberId,
      planId: params.plan.id,
      planVersionId: pv.id,
      amountVnd: pv.priceVnd,
      status: params.method === 'ONLINE_DEMO_FAIL' ? 'FAILED' : 'COMPLETED',
      createdByActorId: 'stf_02',
      createdAt: params.purchasedAt,
    });

    const isPaid = params.method !== 'ONLINE_DEMO_FAIL';
    const invSeq = String(invoices.length + 1).padStart(4, '0');
    invoices.push({
      id: invId,
      invoiceNumber: `INV-2026-${invSeq}`,
      orderId: ordId,
      memberId: params.memberId,
      amountVnd: pv.priceVnd,
      collectedAmountVnd: isPaid ? pv.priceVnd : 0,
      refundedAmountVnd: 0,
      status: isPaid ? 'PAID' : 'FAILED',
      issuedAt: params.purchasedAt,
      dueAt: addDaysIso(params.purchasedAt, 3),
      descriptionVi: `Đăng ký gói ${params.plan.nameVi}`,
      descriptionEn: `Membership purchase: ${params.plan.nameEn}`,
    });

    payments.push({
      id: payId,
      invoiceId: invId,
      orderId: ordId,
      memberId: params.memberId,
      method: params.method,
      amountVnd: pv.priceVnd,
      status: isPaid ? 'SUCCEEDED' : 'FAILED',
      failureReason: isPaid ? undefined : 'DEMO_GATEWAY_DECLINED',
      processedByActorId: 'stf_02',
      createdAt: params.purchasedAt,
    });

    memberships.push({
      id: msId,
      memberId: params.memberId,
      planId: params.plan.id,
      planVersionId: pv.id,
      planNameSnapshotVi: params.plan.nameVi,
      planNameSnapshotEn: params.plan.nameEn,
      pricePaidSnapshotVnd: pv.priceVnd,
      policySnapshot: pv.policy,
      status: params.status,
      purchasedAt: params.purchasedAt,
      startsAt: params.startsAt,
      endsAt,
      frozenAt: params.status === 'FROZEN' ? addDaysIso(params.startsAt, 5) : undefined,
      freezeDaysAccumulated: 0,
      orderId: ordId,
      version: 1,
    });

    if (!isPaid) return;

    pv.entitlements.forEach((ent, eIdx) => {
      const bId = `bkt_${params.indexTag}_${eIdx}`;
      const preConsumed = ent.totalCredits !== null ? Math.min(ent.totalCredits, params.preConsumed ?? 0) : 0;
      const expired =
        ent.totalCredits !== null
          ? params.expireAllRemaining
            ? ent.totalCredits - preConsumed
            : Math.min(ent.totalCredits - preConsumed, params.expiredCredits ?? 0)
          : 0;
      const avail = ent.totalCredits !== null ? ent.totalCredits - preConsumed - expired : null;

      const bucket: CreditBucket = {
        id: bId,
        membershipId: msId,
        memberId: params.memberId,
        entitlementId: ent.id,
        model: ent.model,
        disciplineIds: ent.disciplineIds,
        deliveryModes: ent.deliveryModes,
        initialCredits: ent.totalCredits,
        availableCredits: avail,
        reservedCredits: 0,
        consumedCredits: preConsumed,
        forfeitedCredits: 0,
        expiredCredits: expired,
        accessWindow: ent.accessWindow ? { ...ent.accessWindow } : undefined,
        validFrom: params.startsAt,
        validUntil: endsAt,
      };
      creditBuckets.push(bucket);

      if (ent.totalCredits !== null) {
        entitlementTransactions.push({
          id: `etx_iss_${params.indexTag}_${eIdx}`,
          bucketId: bId,
          membershipId: msId,
          memberId: params.memberId,
          type: 'ISSUE',
          amount: ent.totalCredits,
          actorId: 'stf_02',
          reason: `Cấp phát lượt ban đầu từ gói ${params.plan.nameVi}`,
          createdAt: params.purchasedAt,
        });
        if (preConsumed > 0) {
          entitlementTransactions.push({
            id: `etx_res_hist_${params.indexTag}_${eIdx}`,
            bucketId: bId,
            membershipId: msId,
            memberId: params.memberId,
            type: 'RESERVE',
            amount: preConsumed,
            actorId: params.memberId,
            reason: 'Giữ chỗ lịch tập trước đó',
            createdAt: addDaysIso(params.startsAt, 1),
          });
          entitlementTransactions.push({
            id: `etx_con_${params.indexTag}_${eIdx}`,
            bucketId: bId,
            membershipId: msId,
            memberId: params.memberId,
            type: 'CONSUME',
            amount: preConsumed,
            actorId: 'stf_trn_01',
            reason: 'Khấu trừ lượt sau khi tham gia buổi tập',
            createdAt: addDaysIso(params.startsAt, 2),
          });
        }
        if (expired > 0) {
          entitlementTransactions.push({
            id: `etx_exp_${params.indexTag}_${eIdx}`,
            bucketId: bId,
            membershipId: msId,
            memberId: params.memberId,
            type: 'EXPIRE',
            amount: expired,
            actorId: 'acc_admin',
            reason: 'Hết hạn thời gian sử dụng gói hội viên',
            createdAt: endsAt,
          });
        }
      }
    });
  }

  // Fixed hero demo memberships:
  // mem_001 (Hoàng Gia Linh): All Access ACTIVE + Pilates Reformer 8 ACTIVE (multi-membership!)
  createPurchasedMembership({
    indexTag: 'demo_m1_all',
    memberId: 'mem_001',
    plan: plans[4], // All Access
    startsAt: addDaysIso(nowIso, -8),
    purchasedAt: addDaysIso(nowIso, -8),
    status: 'ACTIVE',
    method: 'ONLINE_DEMO_SUCCESS',
    preConsumed: 2,
  });
  createPurchasedMembership({
    indexTag: 'demo_m1_pil',
    memberId: 'mem_001',
    plan: plans[2], // Pilates Reformer 8
    startsAt: addDaysIso(nowIso, -4),
    purchasedAt: addDaysIso(nowIso, -4),
    status: 'ACTIVE',
    method: 'BANK_TRANSFER',
    preConsumed: 1,
  });
  // mem_002 (Trần Quang Minh): EXPIRED Pilates membership for DEMO-09!
  createPurchasedMembership({
    indexTag: 'demo_m2_exp',
    memberId: 'mem_002',
    plan: plans[2],
    startsAt: addDaysIso(nowIso, -55),
    purchasedAt: addDaysIso(nowIso, -55),
    status: 'EXPIRED',
    method: 'CASH',
    preConsumed: 5,
    expiredCredits: 3,
  });
  // mem_003 (Phạm Ngọc Anh): ACTIVE Pilates Reformer 8 (for waitlist DEMO-06/07)
  createPurchasedMembership({
    indexTag: 'demo_m3_pil',
    memberId: 'mem_003',
    plan: plans[2],
    startsAt: addDaysIso(nowIso, -6),
    purchasedAt: addDaysIso(nowIso, -6),
    status: 'ACTIVE',
    method: 'ONLINE_DEMO_SUCCESS',
  });
  // mem_004 (Đỗ Minh Tuấn): ACTIVE All Access + Gym Essential
  createPurchasedMembership({
    indexTag: 'demo_m4_all',
    memberId: 'mem_004',
    plan: plans[4],
    startsAt: addDaysIso(nowIso, -10),
    purchasedAt: addDaysIso(nowIso, -10),
    status: 'ACTIVE',
    method: 'CASH',
  });
  // mem_005 (Vũ Khánh Chi): ACTIVE Pilates 8
  createPurchasedMembership({
    indexTag: 'demo_m5_pil',
    memberId: 'mem_005',
    plan: plans[2],
    startsAt: addDaysIso(nowIso, -3),
    purchasedAt: addDaysIso(nowIso, -3),
    status: 'ACTIVE',
    method: 'ONLINE_DEMO_SUCCESS',
  });

  // Seed realistic memberships for remaining members (mem_006 .. mem_600)
  for (let i = 6; i <= 600; i++) {
    const memberId = `mem_${String(i).padStart(3, '0')}`;
    const plan = plans[i % plans.length];
    let status: Membership['status'] = 'ACTIVE';
    let startOffset = -(i % 22);
    if (i % 19 === 0) {
      status = 'EXPIRED';
      startOffset = -65;
    } else if (i % 27 === 0) {
      status = 'FROZEN';
    } else if (i % 33 === 0) {
      status = 'SCHEDULED';
      startOffset = 4;
    }

    const method: PaymentTransaction['method'] =
      i % 41 === 0
        ? 'ONLINE_DEMO_FAIL'
        : i % 3 === 0
          ? 'CASH'
          : i % 2 === 0
            ? 'BANK_TRANSFER'
            : 'ONLINE_DEMO_SUCCESS';

    if (method === 'ONLINE_DEMO_FAIL') status = 'PENDING_PAYMENT';

    createPurchasedMembership({
      indexTag: `m${String(i).padStart(3, '0')}`,
      memberId,
      plan,
      startsAt: addDaysIso(nowIso, startOffset),
      purchasedAt: addDaysIso(nowIso, Math.min(startOffset, -1)),
      status,
      method,
      preConsumed: status === 'ACTIVE' ? (i % 3) : 0,
      expireAllRemaining: status === 'EXPIRED',
    });
  }

  // Add 2 realistic historical refunds so Finance & Dashboard reflect real refund figures
  const targetInv = invoices[10];
  const targetPay = payments[10];
  if (targetInv && targetPay && targetPay.status === 'SUCCEEDED') {
    const refAmount = Math.round(targetPay.amountVnd * 0.5);
    targetInv.refundedAmountVnd = refAmount;
    targetInv.status = 'PARTIALLY_REFUNDED';
    targetPay.status = 'PARTIALLY_REFUNDED';
    refundApprovals.push({
      id: 'rapp_001',
      refundId: 'ref_001',
      approvedByStaffId: 'stf_01',
      reason: 'Hỗ trợ hoàn 50% do hội viên chuyển công tác đột xuất',
      approvedAt: addDaysIso(nowIso, -2),
    });
    refunds.push({
      id: 'ref_001',
      paymentId: targetPay.id,
      invoiceId: targetInv.id,
      memberId: targetPay.memberId,
      amountVnd: refAmount,
      reason: 'Hỗ trợ hoàn 50% theo chính sách chuyển công tác',
      requestedByActorId: 'stf_03',
      approvalId: 'rapp_001',
      createdAt: addDaysIso(nowIso, -2),
    });
  }

  // 9. ScheduleSeries & 360+ Class Sessions across [-18 .. +12] days (12 slots/day, zero room/trainer overlap)
  const scheduleSeries: ScheduleSeries[] = [
    {
      id: 'ser_pil_morning',
      serviceId: 'srv_pilates_ref',
      disciplineId: 'disc_pilates_reformer',
      areaId: 'area_pilates',
      trainerId: 'trn_01',
      weekdays: [1, 2, 3, 4, 5, 6],
      startTimeLocal: '09:30',
      durationMinutes: 50,
      effectiveFrom: addDaysIso(nowIso, -20),
      effectiveUntil: addDaysIso(nowIso, 30),
      configuredCapacity: 8,
      status: 'ACTIVE',
    },
    {
      id: 'ser_yoga_dawn',
      serviceId: 'srv_yoga_vinyasa',
      disciplineId: 'disc_yoga',
      areaId: 'area_yoga',
      trainerId: 'trn_03',
      weekdays: [0, 1, 2, 3, 4, 5, 6],
      startTimeLocal: '07:00',
      durationMinutes: 60,
      effectiveFrom: addDaysIso(nowIso, -20),
      effectiveUntil: addDaysIso(nowIso, 30),
      configuredCapacity: 18,
      status: 'ACTIVE',
    },
  ];

  // Deterministic non-overlapping daily slot template (20 classes/day => 54 * 20 = 1,080 group sessions!)
  const dailySlots: Array<{
    time: string;
    serviceIdx: number;
    areaId: string;
    trainerIdx: number;
    cap: number;
    titleVi: string;
    titleEn: string;
  }> = [
    { time: '06:30', serviceIdx: 2, areaId: 'area_yoga', trainerIdx: 2, cap: 18, titleVi: 'Solar Vinyasa Sáng', titleEn: 'Morning Solar Vinyasa' },
    { time: '07:00', serviceIdx: 1, areaId: 'area_gym', trainerIdx: 1, cap: 16, titleVi: 'Strength & MetCon 07:00', titleEn: 'Strength & MetCon 07:00' },
    { time: '08:00', serviceIdx: 4, areaId: 'area_pilates', trainerIdx: 0, cap: 8, titleVi: 'Reformer Core Sáng', titleEn: 'Morning Reformer Core' },
    { time: '08:15', serviceIdx: 2, areaId: 'area_yoga', trainerIdx: 9, cap: 18, titleVi: 'Gentle Awakening Yoga', titleEn: 'Gentle Awakening Yoga' },
    { time: '09:00', serviceIdx: 1, areaId: 'area_gym', trainerIdx: 13, cap: 16, titleVi: 'Athletic HIIT Circuit', titleEn: 'Athletic HIIT Circuit' },
    { time: '09:30', serviceIdx: 4, areaId: 'area_pilates', trainerIdx: 4, cap: 8, titleVi: 'Reformer Precision 50', titleEn: 'Reformer Precision 50' },
    { time: '10:00', serviceIdx: 2, areaId: 'area_yoga', trainerIdx: 6, cap: 18, titleVi: 'Hatha & Cột sống', titleEn: 'Hatha Spine Mobility' },
    { time: '10:15', serviceIdx: 5, areaId: 'area_dance', trainerIdx: 16, cap: 20, titleVi: 'Shuffle Groove Cơ bản', titleEn: 'Morning Shuffle Groove' },
    { time: '12:00', serviceIdx: 3, areaId: 'area_pilates', trainerIdx: 8, cap: 14, titleVi: 'Express Pilates Mat', titleEn: 'Express Pilates Mat' },
    { time: '12:15', serviceIdx: 5, areaId: 'area_dance', trainerIdx: 3, cap: 20, titleVi: 'Shuffle Burn Trưa', titleEn: 'Midday Shuffle Burn' },
    { time: '14:00', serviceIdx: 1, areaId: 'area_gym', trainerIdx: 11, cap: 16, titleVi: 'Power Core & Mobility', titleEn: 'Power Core & Mobility' },
    { time: '16:15', serviceIdx: 2, areaId: 'area_yoga', trainerIdx: 12, cap: 18, titleVi: 'Yin & Phục hồi Chiều', titleEn: 'Afternoon Yin & Restore' },
    { time: '16:30', serviceIdx: 4, areaId: 'area_pilates', trainerIdx: 15, cap: 8, titleVi: 'Reformer Sculpt Chiều', titleEn: 'Afternoon Reformer Sculpt' },
    { time: '17:15', serviceIdx: 1, areaId: 'area_gym', trainerIdx: 14, cap: 16, titleVi: 'Functional Strength Lab', titleEn: 'Functional Strength Lab' },
    { time: '17:30', serviceIdx: 2, areaId: 'area_yoga', trainerIdx: 2, cap: 18, titleVi: 'Power Flow Chiều', titleEn: 'Evening Power Flow' },
    { time: '18:00', serviceIdx: 4, areaId: 'area_pilates', trainerIdx: 0, cap: 8, titleVi: 'Reformer Velocity 18:00', titleEn: 'Reformer Velocity 18:00' },
    { time: '18:30', serviceIdx: 5, areaId: 'area_dance', trainerIdx: 3, cap: 20, titleVi: 'Shuffle Velocity Groove', titleEn: 'Shuffle Velocity Groove' },
    { time: '19:15', serviceIdx: 1, areaId: 'area_gym', trainerIdx: 5, cap: 16, titleVi: 'Athletic Barbell Conditioning', titleEn: 'Athletic Barbell Conditioning' },
    { time: '19:30', serviceIdx: 4, areaId: 'area_pilates', trainerIdx: 4, cap: 8, titleVi: 'Reformer Tone & Stretch', titleEn: 'Reformer Tone & Stretch' },
    { time: '20:00', serviceIdx: 5, areaId: 'area_dance', trainerIdx: 17, cap: 20, titleVi: 'Dance Cardio Night', titleEn: 'Night Dance Cardio' },
  ];

  const sessions: ClassSession[] = [];
  const operationalReformers = equipment
    .filter((e) => e.equipmentType === 'PILATES_REFORMER' && e.technicalStatus === 'OPERATIONAL')
    .map((e) => e.id);

  let demo04SessionId = '';
  let demo13TrainerSessionId = '';
  let demo17OtherTrainerSessionId = '';

  for (let dayOffset = -18; dayOffset <= 35; dayOffset++) {
    const dayYmd = getVnDateKey(addDaysIso(nowIso, dayOffset));
    const isPastDay = dayOffset < 0;
    const dayTrainerBookings: Array<{ trainerId: string; startMs: number; endMs: number }> = [];

    dailySlots.forEach((slot, sIdx) => {
      const srv = services[slot.serviceIdx];
      const startTime = buildVnIso(dayYmd, slot.time);
      const endTime = addMinutesIso(startTime, srv.durationMinutes);
      const startMs = parseMs(startTime);
      const endMs = parseMs(endTime) + srv.cleaningBufferMinutes * 60_000;
      const isToday = dayOffset === 0;
      const isBeforeNowToday = isToday && startTime < nowIso;

      // Ensure unique session IDs and predictable flagship IDs on today (dayOffset === 0)
      let sesId = `ses_${dayYmd.replace(/-/g, '')}_${sIdx}`;
      const preferredTrainer = trainers[slot.trainerIdx % trainers.length];
      // Keep flagship trainers (trn_01..trn_04) on their deterministic flagship slots so DEMO scenarios & tests remain conflict-free;
      // rotate non-flagship slots (slot.trainerIdx >= 4) across trn_05..trn_18 so all 18/18 trainers have balanced schedules!
      const isFlagshipTrainerSlot = slot.trainerIdx < 4;
      const nonFlagshipQualified = trainers.filter(
        (t) =>
          t.qualifiedDisciplineIds.includes(srv.disciplineId) &&
          !['trn_01', 'trn_02', 'trn_03', 'trn_04'].includes(t.id),
      );
      const qualifiedForDisc =
        !isFlagshipTrainerSlot && nonFlagshipQualified.length > 0
          ? nonFlagshipQualified
          : trainers.filter((t) => t.qualifiedDisciplineIds.includes(srv.disciplineId));
      const isTrainerFree = (tid: string) =>
        !dayTrainerBookings.some((b) => b.trainerId === tid && startMs < b.endMs && b.startMs < endMs);

      let trainerId: string;
      if (isToday || isFlagshipTrainerSlot) {
        trainerId = preferredTrainer.qualifiedDisciplineIds.includes(srv.disciplineId)
          ? preferredTrainer.id
          : (qualifiedForDisc[slot.trainerIdx % qualifiedForDisc.length]?.id ?? preferredTrainer.id);
      } else {
        const startOffset = (slot.trainerIdx + Math.abs(dayOffset + 18) + sIdx) % Math.max(1, qualifiedForDisc.length);
        let picked = qualifiedForDisc[startOffset]?.id ?? preferredTrainer.id;
        for (let p = 0; p < qualifiedForDisc.length; p++) {
          const cand = qualifiedForDisc[(startOffset + p) % qualifiedForDisc.length];
          if (cand && isTrainerFree(cand.id)) {
            picked = cand.id;
            break;
          }
        }
        trainerId = picked;
      }
      dayTrainerBookings.push({ trainerId, startMs, endMs });

      // Flagship DEMO-04/05/06 session: Today 18:00 Pilates Reformer taught by trn_01 (7 machines operational, 6 bookings seeded)
      if (isToday && slot.time === '18:00' && srv.id === 'srv_pilates_ref') {
        sesId = 'ses_pilates_demo04';
        demo04SessionId = sesId;
      }
      // Flagship DEMO-13/14 session: Today 08:00 Pilates Reformer taught by trn_01 (started 08:00, within attendance window at 09:00)
      if (isToday && slot.time === '08:00' && srv.id === 'srv_pilates_ref') {
        sesId = 'ses_pilates_demo13';
        demo13TrainerSessionId = sesId;
      }
      // Flagship DEMO-17 session: Today 19:15 Gym taught by trn_06 (trn_01 is NOT assigned)
      if (isToday && slot.time === '19:15' && srv.id === 'srv_gym_metcon') {
        sesId = 'ses_gym_demo17';
        demo17OtherTrainerSessionId = sesId;
      }

      const status: ClassSession['status'] =
        isPastDay ? 'COMPLETED' : isBeforeNowToday && slot.time === '06:30' ? 'COMPLETED' : 'PUBLISHED';

      sessions.push({
        id: sesId,
        seriesId: slot.time === '07:00' && srv.id === 'srv_yoga_vinyasa' ? 'ser_yoga_dawn' : undefined,
        serviceId: srv.id,
        disciplineId: srv.disciplineId,
        deliveryMode: srv.deliveryMode,
        areaId: slot.areaId,
        trainerId,
        titleVi: slot.titleVi,
        titleEn: slot.titleEn,
        startTime,
        endTime,
        cleaningBufferMinutes: srv.cleaningBufferMinutes,
        configuredCapacity: slot.cap,
        allocatedEquipmentIds: srv.requiresEquipmentType === 'PILATES_REFORMER' ? [...operationalReformers] : [],
        status,
        isTrialEligible: sesId === 'ses_pilates_demo04' || slot.cap > 8 || sIdx % 2 === 0,
        version: 1,
      });
    });
  }

  // Add 1 active PT Appointment session tomorrow at 15:00 bound to a real active PT-10 member with a reconciled CONFIRMED booking
  const tomorrowYmd = getVnDateKey(addDaysIso(nowIso, 1));
  const ptHolderBucket = creditBuckets.find(
    (b) =>
      b.deliveryModes.includes('APPOINTMENT') &&
      (b.availableCredits ?? 0) > 0 &&
      memberships.some((m) => m.id === b.membershipId && m.status === 'ACTIVE'),
  );
  const ptHolderMember = ptHolderBucket
    ? members.find((m) => m.id === ptHolderBucket.memberId)
    : undefined;
  sessions.push({
    id: 'ses_pt_demo_01',
    serviceId: 'srv_pt_gym',
    disciplineId: 'disc_gym',
    deliveryMode: 'APPOINTMENT',
    areaId: 'area_pt',
    trainerId: 'trn_02',
    titleVi: `PT 1-1: ${ptHolderMember?.fullName ?? 'Hội viên PT'} × HLV Phạm Quốc Hưng`,
    titleEn: `1-on-1 PT: ${ptHolderMember?.fullName ?? 'PT Member'} × Pham Quoc Hung`,
    startTime: buildVnIso(tomorrowYmd, '15:00'),
    endTime: buildVnIso(tomorrowYmd, '16:00'),
    cleaningBufferMinutes: 15,
    configuredCapacity: 1,
    allocatedEquipmentIds: ['eq_pt_01'],
    status: 'PUBLISHED',
    isTrialEligible: false,
    version: 1,
  });

  // 10. Seed 1,080+ Historical and Upcoming Bookings reconciled with buckets
  const bookings: Booking[] = [];
  const attendanceRecords: AttendanceRecord[] = [];
  const waitlistEntries: WaitlistEntry[] = [];

  // Map member -> primary active bucket for seeding valid references
  const memberBucketMap = new Map<string, { membershipId: string; bucket: CreditBucket }>();
  for (const bkt of creditBuckets) {
    if (!memberBucketMap.has(bkt.memberId)) {
      memberBucketMap.set(bkt.memberId, { membershipId: bkt.membershipId, bucket: bkt });
    }
  }

  let bookingSeq = 1;
  const activeMembershipIds = new Set(memberships.filter((m) => m.status === 'ACTIVE').map((m) => m.id));
  const activeMemberIds = new Set(members.filter((m) => m.status === 'ACTIVE').map((m) => m.id));

  function findEligibleSeedBucket(
    memberId: string,
    disciplineId: string,
    deliveryMode: ClassSession['deliveryMode'],
  ): CreditBucket | undefined {
    return creditBuckets.find(
      (b) =>
        b.memberId === memberId &&
        activeMembershipIds.has(b.membershipId) &&
        b.disciplineIds.includes(disciplineId) &&
        b.deliveryModes.includes(deliveryMode) &&
        (b.model === 'UNLIMITED' || (b.availableCredits ?? 0) >= 1),
    );
  }

  function attachSeedReservation(
    bkt: CreditBucket,
    bookingId: string,
    memberId: string,
    bookedAt: string,
    settledStatus: Booking['status'],
  ): string | undefined {
    if (bkt.model === 'UNLIMITED' || (bkt.availableCredits ?? 0) < 1) return undefined;
    bkt.availableCredits = (bkt.availableCredits ?? 0) - 1;
    const cresId = `cres_seed_${bookingId}`;
    if (settledStatus === 'CONFIRMED') {
      bkt.reservedCredits += 1;
      creditReservations.push({
        id: cresId,
        bucketId: bkt.id,
        bookingId,
        memberId,
        amount: 1,
        status: 'RESERVED',
        createdAt: bookedAt,
        updatedAt: bookedAt,
      });
      entitlementTransactions.push({
        id: `etx_res_${bookingId}`,
        bucketId: bkt.id,
        membershipId: bkt.membershipId,
        memberId,
        type: 'RESERVE',
        amount: 1,
        bookingId,
        actorId: memberId,
        reason: 'Giữ chỗ lịch tập hiện hành',
        idempotencyKey: `reserve:${bookingId}`,
        createdAt: bookedAt,
      });
      return cresId;
    }
    return undefined;
  }

  // Seed DEMO-04 session (ses_pilates_demo04): exactly 6 confirmed bookings out of 7 operational machines!
  if (demo04SessionId) {
    const demo04MemberIds = ['mem_007', 'mem_010', 'mem_015', 'mem_018', 'mem_023', 'mem_026'];
    demo04MemberIds.forEach((mId, idx) => {
      const bkt =
        findEligibleSeedBucket(mId, 'disc_pilates_reformer', 'GROUP_CLASS') ??
        creditBuckets.find((b) => b.memberId === mId)!;
      const bId = `bkg_demo04_${idx + 1}`;
      const bookedAt = addDaysIso(nowIso, -1);
      const cresId = attachSeedReservation(bkt, bId, mId, bookedAt, 'CONFIRMED');
      bookings.push({
        id: bId,
        memberId: mId,
        sessionId: demo04SessionId,
        membershipId: bkt.membershipId,
        bucketId: bkt.id,
        creditReservationId: cresId,
        allocatedEquipmentId: operationalReformers[idx],
        status: 'CONFIRMED',
        bookedByActorId: mId,
        bookedAt,
        attendanceStatus: 'PENDING',
        version: 1,
      });
      bookingSeq++;
    });
  }

  // Seed DEMO-13/14 session (ses_pilates_demo13 at 08:00 today): 4 confirmed bookings with pending attendance (for trainer marking!)
  if (demo13TrainerSessionId) {
    const demo13Members = ['mem_001', 'mem_031', 'mem_005', 'mem_034'];
    demo13Members.forEach((mId, idx) => {
      const bkt =
        findEligibleSeedBucket(mId, 'disc_pilates_reformer', 'GROUP_CLASS') ??
        creditBuckets.find((b) => b.memberId === mId)!;
      const bId = `bkg_demo13_${idx + 1}`;
      const bookedAt = addDaysIso(nowIso, -1);
      const cresId = attachSeedReservation(bkt, bId, mId, bookedAt, 'CONFIRMED');
      bookings.push({
        id: bId,
        memberId: mId,
        sessionId: demo13TrainerSessionId,
        membershipId: bkt.membershipId,
        bucketId: bkt.id,
        creditReservationId: cresId,
        allocatedEquipmentId: operationalReformers[idx],
        status: 'CONFIRMED',
        bookedByActorId: mId,
        bookedAt,
        attendanceStatus: idx === 0 ? 'ARRIVED' : 'PENDING',
        version: 1,
      });
    });
  }

  // Reconcile ses_pt_demo_01 with a genuine CONFIRMED booking & credit reservation
  if (ptHolderBucket && ptHolderMember) {
    const ptBookId = 'bkg_pt_demo_01';
    const ptBookedAt = addDaysIso(nowIso, -1);
    const ptCresId = attachSeedReservation(ptHolderBucket, ptBookId, ptHolderMember.id, ptBookedAt, 'CONFIRMED');
    bookings.push({
      id: ptBookId,
      memberId: ptHolderMember.id,
      sessionId: 'ses_pt_demo_01',
      membershipId: ptHolderBucket.membershipId,
      bucketId: ptHolderBucket.id,
      creditReservationId: ptCresId,
      allocatedEquipmentId: 'eq_pt_01',
      status: 'CONFIRMED',
      bookedByActorId: ptHolderMember.id,
      bookedAt: ptBookedAt,
      attendanceStatus: 'PENDING',
      version: 1,
    });
  }

  // Seed remaining bookings across the 1,080 sessions (realistic fill rate on recent completed sessions, lean on far future)
  const nearWindowStartMs = parseMs(addDaysIso(nowIso, -6));
  const nearWindowEndMs = parseMs(addDaysIso(nowIso, 13));
  for (const ses of sessions) {
    if (ses.id === demo04SessionId || ses.id === demo13TrainerSessionId || ses.id === 'ses_pt_demo_01') continue;
    const isPast = ses.status === 'COMPLETED';
    const sesMs = parseMs(ses.startTime);
    const inNearWindow = sesMs >= nearWindowStartMs && sesMs <= nearWindowEndMs;
    const targetCount = isPast && inNearWindow
      ? Math.min(ses.configuredCapacity - 1, Math.max(4, Math.round(ses.configuredCapacity * 0.45)))
      : inNearWindow
        ? 3
        : 1;
    const sessionBookedMembers = new Set<string>();

    for (let k = 0; k < targetCount; k++) {
      let chosenMemberId = '';
      let chosenBucket: CreditBucket | undefined;
      for (let probe = 0; probe < 25; probe++) {
        const memberIndex = ((bookingSeq * 7 + k * 13 + probe * 17) % 580) + 15; // mem_015 .. mem_594
        const candidateId = `mem_${String(memberIndex).padStart(3, '0')}`;
        if (!activeMemberIds.has(candidateId)) continue;
        if (sessionBookedMembers.has(candidateId)) continue;
        const bkt = isPast
          ? memberBucketMap.get(candidateId)?.bucket
          : findEligibleSeedBucket(candidateId, ses.disciplineId, ses.deliveryMode);
        if (bkt) {
          chosenMemberId = candidateId;
          chosenBucket = bkt;
          break;
        }
      }
      if (!chosenBucket) continue;
      sessionBookedMembers.add(chosenMemberId);

      const bId = `bkg_seed_${bookingSeq++}`;
      let status: Booking['status'] = 'CONFIRMED';
      let attStatus: Booking['attendanceStatus'] = 'PENDING';

      if (isPast) {
        if (bookingSeq % 14 === 0) {
          status = 'NO_SHOW';
          attStatus = 'NO_SHOW';
        } else if (bookingSeq % 19 === 0) {
          status = 'CANCELLED_TIMELY';
          attStatus = 'PENDING';
        } else {
          status = 'ATTENDED';
          attStatus = 'PRESENT';
        }
      }

      const bookedAt = addDaysIso(ses.startTime, -2);
      const cresId =
        status === 'CONFIRMED'
          ? attachSeedReservation(chosenBucket, bId, chosenMemberId, bookedAt, 'CONFIRMED')
          : undefined;

      bookings.push({
        id: bId,
        memberId: chosenMemberId,
        sessionId: ses.id,
        membershipId: chosenBucket.membershipId,
        bucketId: chosenBucket.id,
        creditReservationId: cresId,
        allocatedEquipmentId:
          ses.allocatedEquipmentIds.length > 0
            ? ses.allocatedEquipmentIds[k % ses.allocatedEquipmentIds.length]
            : undefined,
        status,
        bookedByActorId: chosenMemberId,
        bookedAt,
        attendanceStatus: attStatus,
        attendanceMarkedAt: isPast && attStatus !== 'PENDING' ? ses.endTime : undefined,
        attendanceMarkedByStaffId: isPast && attStatus !== 'PENDING' ? 'stf_trn_01' : undefined,
        version: 1,
      });

      if (isPast && (attStatus === 'PRESENT' || attStatus === 'NO_SHOW')) {
        attendanceRecords.push({
          id: `att_${bId}`,
          bookingId: bId,
          sessionId: ses.id,
          memberId: chosenMemberId,
          trainerStaffId: ses.trainerId,
          status: attStatus,
          markedAt: ses.endTime,
        });
      }
    }
  }

  // Seed 2 realistic upcoming confirmed bookings for mem_001 (Hoàng Gia Linh) on All Access shared bucket
  // Keeps ses_pilates_demo04 and Pilates Reformer 8 balance untouched for backward-compatible tests.
  const m1YogaTarget = sessions.find(
    (s) =>
      s.disciplineId === 'disc_yoga' &&
      s.status === 'PUBLISHED' &&
      s.startTime === buildVnIso(tomorrowYmd, '06:30'),
  );
  const m1DanceTarget = sessions.find(
    (s) =>
      s.disciplineId === 'disc_dance' &&
      s.status === 'PUBLISHED' &&
      s.startTime === buildVnIso(getVnDateKey(addDaysIso(nowIso, 2)), '18:30'),
  );
  const m1SharedBucket = creditBuckets.find(
    (b) => b.memberId === 'mem_001' && b.membershipId === 'ms_demo_m1_all' && b.model === 'SHARED_CREDITS',
  );
  if (m1SharedBucket) {
    [m1YogaTarget, m1DanceTarget].forEach((targetSes, idx) => {
      if (!targetSes) return;
      const bId = `bkg_m1_upcoming_${idx + 1}`;
      const bookedAt = addMinutesIso(nowIso, -(120 - idx * 30));
      const cresId = attachSeedReservation(m1SharedBucket, bId, 'mem_001', bookedAt, 'CONFIRMED');
      bookings.push({
        id: bId,
        memberId: 'mem_001',
        sessionId: targetSes.id,
        membershipId: m1SharedBucket.membershipId,
        bucketId: m1SharedBucket.id,
        creditReservationId: cresId,
        status: 'CONFIRMED',
        bookedByActorId: 'mem_001',
        bookedAt,
        attendanceStatus: 'PENDING',
        version: 1,
      });
    });
  }

  // Ensure DEMO-17 session exists in variables (used for test scenarios)
  void demo17OtherTrainerSessionId;

  // 11. Facility Visits (live physical occupancy vs history)
  const visits: FacilityVisit[] = [
    {
      id: 'vis_live_01',
      memberId: 'mem_004',
      checkedInAt: addMinutesIso(nowIso, -42),
      checkedInByStaffId: 'stf_02',
      method: 'QR_SCAN',
      membershipIdUsed: 'ms_demo_m4_all',
      status: 'IN_FACILITY',
    },
    {
      id: 'vis_live_02',
      memberId: 'mem_008',
      checkedInAt: addMinutesIso(nowIso, -28),
      checkedInByStaffId: 'stf_02',
      method: 'RECEPTION_SEARCH',
      membershipIdUsed: memberships[7]?.id ?? 'ms_m008',
      status: 'IN_FACILITY',
    },
    {
      id: 'vis_live_03',
      memberId: 'mem_011',
      checkedInAt: addMinutesIso(nowIso, -15),
      checkedInByStaffId: 'stf_05',
      method: 'QR_SCAN',
      membershipIdUsed: memberships[10]?.id ?? 'ms_m011',
      status: 'IN_FACILITY',
    },
    {
      id: 'vis_past_01',
      memberId: 'mem_001',
      checkedInAt: addDaysIso(nowIso, -2),
      checkedOutAt: addMinutesIso(addDaysIso(nowIso, -2), 75),
      checkedInByStaffId: 'stf_02',
      method: 'QR_SCAN',
      membershipIdUsed: 'ms_demo_m1_all',
      status: 'CHECKED_OUT',
    },
  ];

  // 12. Prospective Trial Leads & Authoritative TrialAppointments
  const lead002TrialSession = sessions.find(
    (s) => s.disciplineId === 'disc_gym' && s.status === 'PUBLISHED' && s.startTime > nowIso && s.isTrialEligible,
  ) ?? sessions.find((s) => s.disciplineId === 'disc_gym' && s.status === 'PUBLISHED' && s.startTime > nowIso);

  const trialAppointments: TrialAppointment[] = lead002TrialSession
    ? [
        {
          id: 'trl_seed_002',
          leadId: 'lead_002',
          sessionId: lead002TrialSession.id,
          serviceId: lead002TrialSession.serviceId,
          disciplineId: lead002TrialSession.disciplineId,
          areaId: lead002TrialSession.areaId,
          trainerId: lead002TrialSession.trainerId,
          startTime: lead002TrialSession.startTime,
          endTime: lead002TrialSession.endTime,
          status: 'SCHEDULED',
          createdByActorId: 'acc_reception',
          createdAt: addDaysIso(nowIso, -1),
          updatedAt: addDaysIso(nowIso, -1),
        },
      ]
    : [];

  const leads: Lead[] = [
    {
      id: 'lead_001',
      fullName: 'Nguyễn Thảo My',
      phone: '0938112233',
      email: 'thaomy.nguyen@example.kinetiq.vn',
      interestedDisciplineId: 'disc_pilates_reformer',
      preferredTimeSlot: '18:00 - 20:00',
      message: 'Muốn trải nghiệm 1 buổi Pilates Reformer vào cuối tuần.',
      consentAccepted: true,
      status: 'NEW',
      source: 'WEBSITE_TRIAL',
      assignedStaffId: 'stf_02',
      createdAt: addMinutesIso(nowIso, -140),
      updatedAt: addMinutesIso(nowIso, -140),
      activities: [
        {
          id: 'lact_001',
          actorId: 'PUBLIC',
          note: 'Đăng ký trải nghiệm từ trang chủ KINETIQ.',
          toStatus: 'NEW',
          createdAt: addMinutesIso(nowIso, -140),
        },
      ],
    },
    {
      id: 'lead_002',
      fullName: 'Lê Minh Khang',
      phone: '0938445566',
      email: 'khang.le@example.kinetiq.vn',
      interestedDisciplineId: 'disc_gym',
      preferredTimeSlot: '07:00 - 09:00',
      consentAccepted: true,
      status: 'TRIAL_SCHEDULED',
      source: 'WALK_IN',
      trialSessionId: lead002TrialSession?.id,
      trialScheduledAt: lead002TrialSession?.startTime,
      trialAssignedTrainerId: lead002TrialSession?.trainerId,
      assignedStaffId: 'stf_02',
      createdAt: addDaysIso(nowIso, -2),
      updatedAt: addDaysIso(nowIso, -1),
      activities: [
        {
          id: 'lact_002',
          actorId: 'stf_02',
          note: 'Đã xếp lịch tập thử Strength sáng mai.',
          fromStatus: 'CONTACTED',
          toStatus: 'TRIAL_SCHEDULED',
          createdAt: addDaysIso(nowIso, -1),
        },
      ],
    },
    {
      id: 'lead_003',
      fullName: 'Trương Bảo Ngọc',
      phone: '0938778899',
      email: 'baongoc.truong@example.kinetiq.vn',
      interestedDisciplineId: 'disc_yoga',
      preferredTimeSlot: '17:30 - 19:00',
      consentAccepted: true,
      status: 'TRIAL_COMPLETED',
      source: 'WEBSITE_TRIAL',
      assignedStaffId: 'stf_06',
      createdAt: addDaysIso(nowIso, -4),
      updatedAt: addDaysIso(nowIso, -1),
      activities: [
        {
          id: 'lact_003',
          actorId: 'stf_06',
          note: 'Hoàn thành lớp Solar Vinyasa, quan tâm gói All Access.',
          fromStatus: 'TRIAL_SCHEDULED',
          toStatus: 'TRIAL_COMPLETED',
          createdAt: addDaysIso(nowIso, -1),
        },
      ],
    },
  ];

  // 13. Notifications & Audit Logs
  const notifications: NotificationItem[] = [
    {
      id: 'noti_001',
      recipientActorId: 'acc_member_01',
      category: 'BOOKING',
      titleVi: 'Nhắc lịch tập sáng nay',
      titleEn: 'Today Morning Session Reminder',
      bodyVi: 'Bạn có lịch Reformer Core Sáng lúc 08:00 tại Studio Pilates.',
      bodyEn: 'You are booked for Morning Reformer Core at 08:00 in Pilates Studio.',
      linkTo: '/member/bookings',
      isRead: false,
      createdAt: addMinutesIso(nowIso, -90),
    },
    {
      id: 'noti_002',
      recipientActorId: 'acc_manager',
      category: 'MAINTENANCE',
      titleVi: 'REF-08 đang bảo trì lò xo',
      titleEn: 'REF-08 Under Maintenance',
      bodyVi: 'Sức chứa hiệu dụng các lớp Pilates Reformer được tự động điều chỉnh thành 7/8 chỗ.',
      bodyEn: 'Effective Pilates Reformer capacity is automatically capped at 7/8 stations.',
      linkTo: '/management/maintenance',
      isRead: false,
      createdAt: addDaysIso(nowIso, -1),
    },
    {
      id: 'noti_003',
      recipientActorId: 'acc_reception',
      category: 'SYSTEM',
      titleVi: 'Khách hàng mới đăng ký tập thử',
      titleEn: 'New Trial Lead Registered',
      bodyVi: 'Nguyễn Thảo My quan tâm Pilates Reformer (18:00 - 20:00).',
      bodyEn: 'Nguyen Thao My requested a Pilates Reformer trial (18:00 - 20:00).',
      linkTo: '/reception/leads',
      isRead: false,
      createdAt: addMinutesIso(nowIso, -140),
    },
  ];

  const auditLogs: AuditLogEntry[] = [
    {
      id: 'aud_001',
      actorId: 'acc_manager',
      actorRole: 'MANAGER',
      action: 'EQUIPMENT_MAINTENANCE_OPENED',
      entityType: 'EquipmentItem',
      entityId: 'eq_ref_08',
      previousState: 'OPERATIONAL',
      newState: 'UNDER_MAINTENANCE',
      reason: 'Thay thế lò xo kháng lực đỏ định kỳ',
      timestamp: '2026-12-14T16:00:00+07:00',
    },
  ];

  const built = ensureEnterpriseWorkflowsHydrated(ensureMembershipIdentityHydrated({
    schemaVersion: CURRENT_SCHEMA_VERSION,
    seedRevision: CURRENT_SEED_REVISION,
    demoClockIso: nowIso,
    activeScenarioId: null,
    settings: {
      centerName: 'KINETIQ Flagship — Quận 1',
      addressVi: '88 Nguyễn Đình Chiểu, Phường Đa Kao, Quận 1, TP. Hồ Chí Minh',
      addressEn: '88 Nguyen Dinh Chieu, Da Kao Ward, District 1, Ho Chi Minh City',
      timezone: 'Asia/Ho_Chi_Minh',
      openHour: '06:00',
      closeHour: '22:00',
      cancellationDeadlineHours: 4,
      waitlistOfferDurationMinutes: 30,
      classArrivalOpenBeforeMinutes: 45,
      attendanceOpenBeforeMinutes: 15,
      noShowFinalizeAfterMinutes: 30,
      cleaningBufferDefaultMinutes: 15,
    },
    accounts,
    staff,
    trainers,
    trainerAvailabilities,
    trainerUnavailabilities: [],
    disciplines,
    services,
    areas,
    equipment,
    resourceAllocations: [],
    maintenanceOrders,
    maintenanceImpactCases: [],
    closures: [],
    plans,
    members,
    leads,
    memberships,
    creditBuckets,
    creditReservations,
    entitlementTransactions,
    freezeRequests: [],
    scheduleSeries,
    sessions,
    bookings,
    trialAppointments,
    bookingHolds: [],
    waitlistEntries,
    waitlistOffers: [],
    visits,
    zoneAccesses: [],
    attendanceRecords,
    orders,
    invoices,
    payments,
    refundApprovals,
    refunds,
    notifications,
    auditLogs,
    commandRecords: [],
  }));
  _cachedSeedTemplate = built;
  return structuredClone(_cachedSeedTemplate);
}
