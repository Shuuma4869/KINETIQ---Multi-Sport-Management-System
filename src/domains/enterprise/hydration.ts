import { addDaysIso, addMinutesIso, buildVnIso, getVnDateKey, parseMs } from '../shared/time';
import {
  AccountingPeriodClosing,
  BroadcastAnnouncementRecord,
  KinetiqDatabaseState,
  Lead,
  LeadStatus,
  LockerAssignment,
  MemberDossierRecord,
  OperatingExpenseRecord,
  ReceptionShiftHandover,
  SecurityAccessEvent,
  SystemGovernanceConfig,
  TrainerFitnessAssessment,
  TrialAppointment,
  VatInvoiceRecord,
} from '../shared/types';

const VN_SURNAMES = [
  'Nguyễn', 'Trần', 'Lê', 'Phạm', 'Hoàng', 'Huỳnh', 'Phan', 'Vũ', 'Võ', 'Đặng', 'Bùi', 'Đỗ', 'Hồ', 'Ngô', 'Dương', 'Lý',
];
const VN_MIDDLES = [
  'Minh', 'Gia', 'Ngọc', 'Thanh', 'Hoài', 'Đức', 'Quốc', 'Bảo', 'Anh', 'Thảo', 'Phương', 'Khánh', 'Hữu', 'Tuấn', 'Lan', 'Hải',
];
const VN_GIVEN = [
  'An', 'Bình', 'Châu', 'Dũng', 'Hà', 'Huy', 'Khang', 'Khôi', 'Linh', 'Long', 'Mai', 'My', 'Nam', 'Ngân', 'Nhung', 'Phong', 'Phúc', 'Quân', 'Quỳnh', 'Sơn', 'Tâm', 'Thư', 'Trang', 'Trinh', 'Tú', 'Uyên', 'Việt', 'Vy', 'Yến', 'Đạt',
];

const DISCIPLINE_CYCLE = [
  'disc_pilates_reformer',
  'disc_gym',
  'disc_yoga',
  'disc_dance',
  'disc_pilates_mat',
] as const;

const SOURCE_CYCLE: Lead['source'][] = ['WEBSITE_TRIAL', 'WALK_IN', 'PHONE', 'REFERRAL'];
const SLOT_CYCLE = ['06:30 - 08:00', '08:00 - 09:30', '10:00 - 11:30', '17:30 - 19:00', '18:00 - 20:00', '19:30 - 21:00'];

const CONSULTATION_MESSAGES = [
  'Quan tâm trải nghiệm cải thiện tư thế và sức bền vùng cơ lõi.',
  'Mong muốn được tư vấn lộ trình giảm mỡ kết hợp tập luyện cùng HLV cá nhân.',
  'Đã từng tập Yoga cơ bản, muốn thử lớp Vinyasa cường độ vừa tại trung tâm.',
  'Tìm lớp Pilates Reformer buổi tối sau giờ làm, cần hướng dẫn thiết bị ban đầu.',
  'Bạn bè giới thiệu, muốn đăng ký tập thử trước khi chọn gói tháng hoặc quý.',
  'Nhân viên văn phòng ngồi nhiều, ưu tiên bài tập giãn cơ và phục hồi cột sống.',
  'Muốn tham gia lớp Shuffle Dance cuối tuần để nâng cao thể lực tim mạch.',
  'Hỏi về ưu đãi đăng ký gói nhóm cùng đồng nghiệp công ty.',
  'Cần HLV đánh giá chỉ số InBody và xây dựng lịch tập 3 buổi/tuần.',
  'Quan tâm gói tập khung giờ sáng trước khi đi làm.',
];

function slugifyAscii(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '.')
    .replace(/^\.+|\.+$/g, '');
}

/**
 * Generates 47 deterministic CRM trial leads (lead_004..lead_050) + safe future TrialAppointments
 * while leaving lead_001..lead_003 and trl_seed_002 untouched for backward-compatible tests.
 */
export function generateAdditionalSeedLeadsAndTrials(state: KinetiqDatabaseState): {
  leads: Lead[];
  trialAppointments: TrialAppointment[];
} {
  const existingLeadIds = new Set(state.leads.map((l) => l.id));
  const nowIso = state.demoClockIso;
  const nowMs = parseMs(nowIso);
  const baseDateKey = getVnDateKey(nowIso);

  // Target total across 50 leads (including existing lead_001=NEW, lead_002=TRIAL_SCHEDULED, lead_003=TRIAL_COMPLETED):
  // NEW: 10 (9 added), CONTACTED: 9 (9 added), TRIAL_SCHEDULED: 12 (11 added),
  // TRIAL_COMPLETED: 9 (8 added), CONVERTED: 6 (6 added), NOT_INTERESTED: 2 (2 added), CLOSED: 2 (2 added)
  const statusPlan: LeadStatus[] = [
    ...Array<LeadStatus>(9).fill('NEW'),
    ...Array<LeadStatus>(9).fill('CONTACTED'),
    ...Array<LeadStatus>(11).fill('TRIAL_SCHEDULED'),
    ...Array<LeadStatus>(8).fill('TRIAL_COMPLETED'),
    ...Array<LeadStatus>(6).fill('CONVERTED'),
    ...Array<LeadStatus>(2).fill('NOT_INTERESTED'),
    ...Array<LeadStatus>(2).fill('CLOSED'),
  ];

  const addedLeads: Lead[] = [];
  const addedTrials: TrialAppointment[] = [];

  // Track which sessions already hold trial appointments so we don't crowd test sessions
  const usedSessionCounts = new Map<string, number>();
  for (const t of state.trialAppointments ?? []) {
    if (t.sessionId && (t.status === 'SCHEDULED' || t.status === 'ARRIVED')) {
      usedSessionCounts.set(t.sessionId, (usedSessionCounts.get(t.sessionId) ?? 0) + 1);
    }
  }

  for (let idx = 0; idx < statusPlan.length; idx++) {
    const seq = idx + 4; // 004 .. 050
    const leadId = `lead_${String(seq).padStart(3, '0')}`;
    if (existingLeadIds.has(leadId)) continue;

    const status = statusPlan[idx];
    const surname = VN_SURNAMES[(seq * 3 + 1) % VN_SURNAMES.length];
    const middle = VN_MIDDLES[(seq * 5 + 2) % VN_MIDDLES.length];
    const given = VN_GIVEN[(seq * 7 + 3) % VN_GIVEN.length];
    const fullName = `${surname} ${middle} ${given}`;
    const email = `${slugifyAscii(given)}.${slugifyAscii(surname)}${seq}@example.kinetiq.vn`;
    const phone = `0939${String(100000 + seq * 1373).slice(0, 6)}`;
    const discId = DISCIPLINE_CYCLE[seq % DISCIPLINE_CYCLE.length];
    const source = SOURCE_CYCLE[(seq + 1) % SOURCE_CYCLE.length];
    const preferredTimeSlot = SLOT_CYCLE[seq % SLOT_CYCLE.length];
    const createdAt = addDaysIso(nowIso, -((seq % 14) + 1));
    const assignedStaffId = seq % 2 === 0 ? 'stf_02' : 'stf_05';
    const message = CONSULTATION_MESSAGES[seq % CONSULTATION_MESSAGES.length];

    let trialSessionId: string | undefined;
    let trialScheduledAt: string | undefined;
    let trialAssignedTrainerId: string | undefined;
    let convertedMemberId: string | undefined;

    const activities: Lead['activities'] = [
      {
        id: `lact_seed_${String(seq).padStart(3, '0')}_a`,
        actorId: source === 'WEBSITE_TRIAL' ? 'PUBLIC' : assignedStaffId,
        note:
          source === 'WEBSITE_TRIAL'
            ? 'Khách gửi yêu cầu trải nghiệm từ trang đăng ký trực tuyến.'
            : source === 'WALK_IN'
              ? 'Khách ghé trực tiếp quầy Lễ tân Quận 1 để tìm hiểu lớp học.'
              : source === 'PHONE'
                ? 'Khách gọi hotline hỏi lịch tập thử và biểu phí gói hội viên.'
                : 'Khách được hội viên hiện hữu giới thiệu đến trung tâm.',
        toStatus: 'NEW',
        createdAt,
      },
    ];

    if (status === 'CONTACTED' || status === 'TRIAL_SCHEDULED' || status === 'TRIAL_COMPLETED' || status === 'CONVERTED' || status === 'NOT_INTERESTED' || status === 'CLOSED') {
      activities.push({
        id: `lact_seed_${String(seq).padStart(3, '0')}_b`,
        actorId: assignedStaffId,
        note: 'Đã liên hệ tư vấn bộ môn, thời khóa biểu và chính sách giữ chỗ.',
        fromStatus: 'NEW',
        toStatus: 'CONTACTED',
        createdAt: addMinutesIso(createdAt, 180),
      });
    }

    if (status === 'TRIAL_SCHEDULED') {
      // Pick safe sessions >= +24h ahead with ample capacity (>=3 open spots) to protect test suites
      const candidateSession = state.sessions.find((s) => {
        if (s.status !== 'PUBLISHED' || !s.isTrialEligible) return false;
        if (s.disciplineId !== discId) return false;
        if (parseMs(s.startTime) < nowMs + 24 * 3_600_000) return false;
        const booked = state.bookings.filter(
          (b) => b.sessionId === s.id && (b.status === 'CONFIRMED' || b.status === 'ATTENDED'),
        ).length;
        const trialUsed = usedSessionCounts.get(s.id) ?? 0;
        const maxEq = s.allocatedEquipmentIds.length > 0 ? s.allocatedEquipmentIds.length : s.configuredCapacity;
        const effCap = Math.min(s.configuredCapacity, maxEq);
        return effCap - booked - trialUsed >= 3;
      });

      const trainer =
        (candidateSession && state.trainers.find((t) => t.id === candidateSession.trainerId)) ||
        state.trainers.find((t) => t.qualifiedDisciplineIds.includes(discId)) ||
        state.trainers[0];

      if (candidateSession) {
        usedSessionCounts.set(candidateSession.id, (usedSessionCounts.get(candidateSession.id) ?? 0) + 1);
        trialSessionId = candidateSession.id;
        trialScheduledAt = candidateSession.startTime;
        trialAssignedTrainerId = candidateSession.trainerId;

        const usedEq = new Set([
          ...state.bookings
            .filter((b) => b.sessionId === candidateSession.id && b.allocatedEquipmentId && (b.status === 'CONFIRMED' || b.status === 'ATTENDED'))
            .map((b) => b.allocatedEquipmentId!),
          ...state.trialAppointments
            .filter((t) => t.sessionId === candidateSession.id && t.allocatedEquipmentId && (t.status === 'SCHEDULED' || t.status === 'ARRIVED'))
            .map((t) => t.allocatedEquipmentId!),
          ...addedTrials
            .filter((t) => t.sessionId === candidateSession.id && t.allocatedEquipmentId)
            .map((t) => t.allocatedEquipmentId!),
        ]);
        const freeEqId = candidateSession.allocatedEquipmentIds.find((eqId) => {
          if (usedEq.has(eqId)) return false;
          const eq = state.equipment.find((e) => e.id === eqId);
          return eq?.technicalStatus === 'OPERATIONAL';
        });

        addedTrials.push({
          id: `trl_seed_${String(seq).padStart(3, '0')}`,
          leadId,
          sessionId: candidateSession.id,
          serviceId: candidateSession.serviceId,
          disciplineId: candidateSession.disciplineId,
          areaId: candidateSession.areaId,
          trainerId: candidateSession.trainerId,
          allocatedEquipmentId: candidateSession.disciplineId === 'disc_pilates_reformer' ? freeEqId : undefined,
          startTime: candidateSession.startTime,
          endTime: candidateSession.endTime,
          status: 'SCHEDULED',
          createdByActorId: assignedStaffId === 'stf_02' ? 'acc_reception' : 'acc_manager',
          createdAt: addMinutesIso(createdAt, 300),
          updatedAt: addMinutesIso(createdAt, 300),
        });
      } else {
        // Standalone 1-on-1 trial consultation slot (zero impact on group class capacity)
        const targetDayKey = getVnDateKey(addDaysIso(nowIso, 2 + (seq % 5)));
        const hourStr = seq % 2 === 0 ? '10:00' : '15:00';
        const endHourStr = seq % 2 === 0 ? '11:00' : '16:00';
        const startTime = buildVnIso(targetDayKey, hourStr);
        const endTime = buildVnIso(targetDayKey, endHourStr);
        const area = state.areas.find((a) => a.supportedDisciplineIds.includes(discId)) ?? state.areas[0];
        const service = state.services.find((sv) => sv.disciplineId === discId) ?? state.services[0];

        trialScheduledAt = startTime;
        trialAssignedTrainerId = trainer?.id;

        addedTrials.push({
          id: `trl_seed_${String(seq).padStart(3, '0')}`,
          leadId,
          serviceId: service.id,
          disciplineId: discId,
          areaId: area.id,
          trainerId: trainer?.id,
          startTime,
          endTime,
          status: 'SCHEDULED',
          createdByActorId: 'acc_reception',
          createdAt: addMinutesIso(createdAt, 300),
          updatedAt: addMinutesIso(createdAt, 300),
        });
      }

      activities.push({
        id: `lact_seed_${String(seq).padStart(3, '0')}_c`,
        actorId: assignedStaffId,
        note: 'Đã đặt lịch hẹn tập thử thành công và xác nhận với khách hàng.',
        fromStatus: 'CONTACTED',
        toStatus: 'TRIAL_SCHEDULED',
        createdAt: addMinutesIso(createdAt, 300),
      });
    }

    if (status === 'TRIAL_COMPLETED' || status === 'CONVERTED') {
      const pastDayKey = getVnDateKey(addDaysIso(nowIso, -(1 + (seq % 4))));
      const startTime = buildVnIso(pastDayKey, '18:00');
      const endTime = buildVnIso(pastDayKey, '19:00');
      const area = state.areas.find((a) => a.supportedDisciplineIds.includes(discId)) ?? state.areas[0];
      const service = state.services.find((sv) => sv.disciplineId === discId) ?? state.services[0];
      const trainer = state.trainers.find((t) => t.qualifiedDisciplineIds.includes(discId)) ?? state.trainers[0];

      trialScheduledAt = startTime;
      trialAssignedTrainerId = trainer?.id;

      addedTrials.push({
        id: `trl_seed_${String(seq).padStart(3, '0')}`,
        leadId,
        serviceId: service.id,
        disciplineId: discId,
        areaId: area.id,
        trainerId: trainer?.id,
        startTime,
        endTime,
        status: 'COMPLETED',
        arrivedAt: startTime,
        completedAt: endTime,
        createdByActorId: 'acc_reception',
        createdAt: addDaysIso(startTime, -1),
        updatedAt: endTime,
      });

      activities.push({
        id: `lact_seed_${String(seq).padStart(3, '0')}_c`,
        actorId: assignedStaffId,
        note: 'Hoàn tất buổi tập thử; đang gửi báo giá gói hội viên phù hợp.',
        fromStatus: 'TRIAL_SCHEDULED',
        toStatus: 'TRIAL_COMPLETED',
        createdAt: endTime,
      });
    }

    if (status === 'CONVERTED') {
      const memberRef = state.members[14 + (seq % 6)];
      convertedMemberId = memberRef?.id;
      activities.push({
        id: `lact_seed_${String(seq).padStart(3, '0')}_d`,
        actorId: assignedStaffId,
        note: `Đã chuyển đổi thành hội viên chính thức${memberRef ? ` (${memberRef.memberCode})` : ''}.`,
        fromStatus: 'TRIAL_COMPLETED',
        toStatus: 'CONVERTED',
        createdAt: addMinutesIso(nowIso, -((seq % 3) * 180 + 60)),
      });
    }

    if (status === 'NOT_INTERESTED') {
      activities.push({
        id: `lact_seed_${String(seq).padStart(3, '0')}_c`,
        actorId: assignedStaffId,
        note: 'Khách báo lịch công tác bận trong tháng này, hẹn gọi lại đầu tháng sau.',
        fromStatus: 'CONTACTED',
        toStatus: 'NOT_INTERESTED',
        createdAt: addMinutesIso(createdAt, 600),
      });
    }

    if (status === 'CLOSED') {
      activities.push({
        id: `lact_seed_${String(seq).padStart(3, '0')}_c`,
        actorId: assignedStaffId,
        note: 'Đã đóng hồ sơ sau 3 lần liên hệ không có phản hồi.',
        fromStatus: 'CONTACTED',
        toStatus: 'CLOSED',
        createdAt: addMinutesIso(createdAt, 1440),
      });
    }

    addedLeads.push({
      id: leadId,
      fullName,
      phone,
      email,
      interestedDisciplineId: discId,
      preferredTimeSlot,
      message,
      consentAccepted: true,
      status,
      source,
      trialSessionId,
      trialScheduledAt,
      trialAssignedTrainerId,
      convertedMemberId,
      assignedStaffId,
      createdAt,
      updatedAt: activities[activities.length - 1]?.createdAt ?? buildVnIso(baseDateKey, '09:00'),
      activities,
    });
  }

  return { leads: addedLeads, trialAppointments: addedTrials };
}

/**
 * Hydrates enterprise workflow collections idempotently on both fresh seed and persisted v1 snapshots.
 */
export function ensureEnterpriseWorkflowsHydrated(state: KinetiqDatabaseState): KinetiqDatabaseState {
  const nowIso = state.demoClockIso;
  const todayKey = getVnDateKey(nowIso);
  const yesterdayKey = getVnDateKey(addDaysIso(nowIso, -1));
  const twoDaysAgoKey = getVnDateKey(addDaysIso(nowIso, -2));

  // 1. Expand CRM leads to 50 profiles if not yet expanded
  let leads = state.leads;
  let trialAppointments = state.trialAppointments ?? [];
  if (!state.leads.some((l) => l.id === 'lead_004') && state.leads.length < 50) {
    const gen = generateAdditionalSeedLeadsAndTrials(state);
    leads = [...state.leads, ...gen.leads];
    trialAppointments = [...trialAppointments, ...gen.trialAppointments];
  }

  // 2. Reception Shift Handovers
  let shiftHandovers: ReceptionShiftHandover[] = state.shiftHandovers ?? [];
  if (shiftHandovers.length === 0) {
    const cashOn = (day: string) =>
      state.payments
        .filter((p) => p.status !== 'FAILED' && p.method === 'CASH' && getVnDateKey(p.createdAt) === day)
        .reduce((s, p) => s + p.amountVnd, 0);
    const bankOn = (day: string) =>
      state.payments
        .filter((p) => p.status !== 'FAILED' && p.method === 'BANK_TRANSFER' && getVnDateKey(p.createdAt) === day)
        .reduce((s, p) => s + p.amountVnd, 0);
    const onlineOn = (day: string) =>
      state.payments
        .filter((p) => p.status !== 'FAILED' && p.method === 'ONLINE_DEMO_SUCCESS' && getVnDateKey(p.createdAt) === day)
        .reduce((s, p) => s + p.amountVnd, 0);

    const c2 = cashOn(twoDaysAgoKey);
    const c1 = cashOn(yesterdayKey);
    shiftHandovers = [
      {
        id: 'sh_seed_01',
        shiftDate: twoDaysAgoKey,
        shiftSlot: 'EVENING',
        handedByActorId: 'acc_reception',
        handedByName: 'Trần Thảo Vy',
        receivedByName: 'Nguyễn Minh Khoa (Quản lý)',
        openingCashVnd: 2_000_000,
        systemCashCollectedVnd: c2,
        actualCashCountedVnd: 2_000_000 + c2,
        varianceVnd: 0,
        bankTransferTotalVnd: bankOn(twoDaysAgoKey),
        onlineTotalVnd: onlineOn(twoDaysAgoKey),
        activeLockersCount: 0,
        notes: 'Khóa ca cuối ngày ổn định, tiền mặt khớp sổ quỹ 100%.',
        status: 'MATCHED',
        createdAt: buildVnIso(twoDaysAgoKey, '22:05'),
      },
      {
        id: 'sh_seed_02',
        shiftDate: yesterdayKey,
        shiftSlot: 'MORNING',
        handedByActorId: 'acc_reception',
        handedByName: 'Trần Thảo Vy',
        receivedByName: 'Lê Ngọc Hân (Lễ tân ca chiều)',
        openingCashVnd: 2_000_000,
        systemCashCollectedVnd: c1,
        actualCashCountedVnd: 2_000_000 + c1,
        varianceVnd: 0,
        bankTransferTotalVnd: bankOn(yesterdayKey),
        onlineTotalVnd: onlineOn(yesterdayKey),
        activeLockersCount: 2,
        notes: 'Bàn giao đủ 40 chìa khóa tủ đồ và tiền lẻ thối khách.',
        status: 'MATCHED',
        createdAt: buildVnIso(yesterdayKey, '14:00'),
      },
      {
        id: 'sh_seed_03',
        shiftDate: todayKey,
        shiftSlot: 'MORNING',
        handedByActorId: 'acc_reception',
        handedByName: 'Trần Thảo Vy',
        receivedByName: 'Lễ tân ca chiều',
        openingCashVnd: 2_000_000,
        systemCashCollectedVnd: cashOn(todayKey),
        actualCashCountedVnd: 2_000_000 + cashOn(todayKey),
        varianceVnd: 0,
        bankTransferTotalVnd: bankOn(todayKey),
        onlineTotalVnd: onlineOn(todayKey),
        activeLockersCount: 3,
        notes: 'Đang mở cửa đón khách bình thường, 3 tủ đồ đang sử dụng.',
        status: 'HANDED_OVER',
        createdAt: addMinutesIso(nowIso, -60),
      },
    ];
  }

  // 3. Member Dossiers (Contracts, PAR-Q, CCCD, Physical Card) across ALL 600 members
  let memberDossiers: MemberDossierRecord[] = state.memberDossiers ?? [];
  if (memberDossiers.length < state.members.length) {
    const existingByMember = new Map(memberDossiers.map((d) => [d.memberId, d]));
    memberDossiers = state.members.map((m, idx) => {
      const existing = existingByMember.get(m.id);
      if (existing) return existing;
      const mod = idx % 20;
      const signed = mod < 18; // ~90% signed contracts
      const parq = mod < 17;   // ~85% completed PAR-Q
      const idVerified = mod < 19;
      return {
        id: `dos_${m.id}`,
        memberId: m.id,
        contractCode: `HD-KNTQ-2026-${String(idx + 1).padStart(4, '0')}`,
        contractSigned: signed,
        contractSignedAt: signed ? m.joinedAt : undefined,
        idCardVerified: idVerified,
        idCardLast4: idVerified ? String(1000 + ((idx * 791 + 423) % 8999)) : undefined,
        parqCompleted: parq,
        parqSignedAt: parq ? m.joinedAt : undefined,
        medicalNotes:
          idx === 0
            ? 'Sức khỏe tốt, không tiền sử chấn thương khớp.'
            : idx === 3
              ? 'Lưu ý nhẹ vùng thắt lưng khi tập tạ nặng.'
              : idx === 7
                ? 'Hồi phục sau chấn thương dây chằng gối trái (2025).'
                : idx % 37 === 11
                  ? 'Huyết áp thấp nhẹ buổi sáng — khởi động kỹ 10 phút đầu buổi.'
                  : undefined,
        physicalCardIssued: mod < 14,
        updatedByActorId: 'acc_reception',
        updatedAt: m.joinedAt,
      };
    });
  }

  // 4. Locker Assignments linked to active IN_FACILITY visits
  let lockerAssignments: LockerAssignment[] = state.lockerAssignments ?? [];
  if (lockerAssignments.length === 0) {
    const activeVisits = state.visits.filter((v) => v.status === 'IN_FACILITY').slice(0, 3);
    const seedCodes = ['L-04', 'L-11', 'L-18'];
    lockerAssignments = activeVisits.map((v, i) => ({
      id: `lck_seed_${i + 1}`,
      lockerCode: seedCodes[i] ?? `L-${String(i + 1).padStart(2, '0')}`,
      memberId: v.memberId,
      visitId: v.id,
      towelsIssued: i === 0 ? 2 : 1,
      status: 'IN_USE',
      assignedByActorId: 'acc_reception',
      assignedAt: v.checkedInAt,
    }));
  }

  // 5. Corporate VAT E-Invoices linked to real paid invoices (18 enterprise records)
  let vatInvoices: VatInvoiceRecord[] = state.vatInvoices ?? [];
  if (vatInvoices.length === 0) {
    const paidSample = state.invoices
      .filter((inv) => inv.status === 'PAID' || inv.status === 'PARTIALLY_REFUNDED')
      .slice(0, 18);
    const sampleCompanies = [
      { name: 'Công ty Cổ phần Công nghệ Ánh Dương', mst: '0314567891', addr: '123 Nguyễn Huệ, Quận 1, TP. HCM', email: 'ketoan@anhduongtech.vn' },
      { name: 'Công ty TNHH Tư vấn Kiến trúc Lam Sơn', mst: '0316723409', addr: '45 Pasteur, Quận 1, TP. HCM', email: 'finance@lamsonarch.vn' },
      { name: 'Công ty Cổ phần Truyền thông NovaPulse', mst: '0317890123', addr: '215 Hai Bà Trưng, Quận 3, TP. HCM', email: 'ap@novapulse.vn' },
      { name: 'Văn phòng Luật Quốc tế Đại Việt', mst: '0312349876', addr: '10 Tôn Đức Thắng, Quận 1, TP. HCM', email: 'billing@daivietlaw.vn' },
      { name: 'Công ty TNHH Thương mại Việt Nam Xanh', mst: '0319001122', addr: '72 Lê Thánh Tôn, Quận 1, TP. HCM', email: 'tax@vietnamxanh.vn' },
      { name: 'Công ty Cổ phần Đầu tư Tài chính Phương Nam', mst: '0315556677', addr: '99 Nguyễn Thị Minh Khai, Quận 1, TP. HCM', email: 'kt@phuongnamcapital.vn' },
    ];
    const serialPrefix = state.governanceConfig?.vatInvoiceSerialPrefix || '1C26TKN';
    vatInvoices = paidSample.map((inv, idx) => {
      const comp = sampleCompanies[idx % sampleCompanies.length];
      const rate: 8 | 10 = idx % 3 === 0 ? 10 : 8;
      const total = Math.max(0, (inv.collectedAmountVnd > 0 ? inv.collectedAmountVnd : inv.amountVnd) - inv.refundedAmountVnd);
      const preTax = Math.round(total / (1 + rate / 100));
      const vatAmt = total - preTax;
      return {
        id: `vat_seed_${idx + 1}`,
        invoiceId: inv.id,
        serial: serialPrefix,
        vatInvoiceNumber: String(101 + idx).padStart(7, '0'),
        buyerCompanyName: comp.name,
        taxCode: comp.mst,
        buyerAddress: comp.addr,
        buyerEmail: comp.email,
        vatRatePercent: rate,
        preTaxAmountVnd: preTax,
        vatAmountVnd: vatAmt,
        totalAmountVnd: total,
        status: 'ISSUED',
        issuedByActorId: 'acc_finance',
        issuedAt: inv.issuedAt,
      };
    });
  }

  // 6. Accounting Period Closings
  let accountingClosings: AccountingPeriodClosing[] = state.accountingClosings ?? [];
  if (accountingClosings.length === 0) {
    const buildClosing = (id: string, label: string, fromKey: string, toKey: string, note: string): AccountingPeriodClosing => {
      const scopedPays = state.payments.filter((p) => {
        if (p.status === 'FAILED') return false;
        const k = getVnDateKey(p.createdAt);
        return k >= fromKey && k <= toKey;
      });
      const cash = scopedPays.filter((p) => p.method === 'CASH').reduce((s, p) => s + p.amountVnd, 0);
      const bank = scopedPays.filter((p) => p.method === 'BANK_TRANSFER').reduce((s, p) => s + p.amountVnd, 0);
      const online = scopedPays.filter((p) => p.method === 'ONLINE_DEMO_SUCCESS').reduce((s, p) => s + p.amountVnd, 0);
      const refunded = state.refunds
        .filter((r) => {
          const k = getVnDateKey(r.createdAt);
          return k >= fromKey && k <= toKey;
        })
        .reduce((s, r) => s + r.amountVnd, 0);
      const paidExp = (state.operatingExpenses ?? [])
        .filter((e) => e.status === 'PAID' && e.expenseDate >= fromKey && e.expenseDate <= toKey)
        .reduce((s, e) => s + e.amountVnd, 0);
      const netCol = Math.max(0, cash + bank + online - refunded);
      return {
        id,
        periodLabel: label,
        dateFrom: fromKey,
        dateTo: toKey,
        cashCollectedVnd: cash,
        bankTransferCollectedVnd: bank,
        onlineCollectedVnd: online,
        refundedTotalVnd: refunded,
        netCollectedVnd: netCol,
        totalExpensesVnd: paidExp,
        netCashMovementVnd: netCol - paidExp,
        transactionCount: scopedPays.length,
        note,
        closedByActorId: 'acc_finance',
        closedAt: buildVnIso(toKey, '22:30'),
      };
    };
    const dayMinus10 = getVnDateKey(addDaysIso(nowIso, -10));
    const dayMinus4 = getVnDateKey(addDaysIso(nowIso, -4));
    const dayMinus3 = getVnDateKey(addDaysIso(nowIso, -3));
    accountingClosings = [
      buildClosing('cls_seed_01', `Đối soát Tuần (${dayMinus10} → ${dayMinus4})`, dayMinus10, dayMinus4, 'Khớp sổ quỹ tiền mặt S07-DN và sao kê MB Bank S08-DN.'),
      buildClosing('cls_seed_02', `Đối soát Ngày (${dayMinus3} → ${yesterdayKey})`, dayMinus3, yesterdayKey, 'Đã hoàn tất đối chiếu giao dịch cổng điện tử và phiếu hoàn tiền.'),
    ];
  }

  // 7. Trainer Fitness Assessments (InBody)
  let fitnessAssessments: TrainerFitnessAssessment[] = state.fitnessAssessments ?? [];
  if (fitnessAssessments.length === 0) {
    const samples: Array<{
      memberIdx: number;
      trainerId: string;
      weight: number;
      height: number;
      fat: number;
      muscle: number;
      visceral: number;
      goal: string;
      injury?: string;
      plan: string;
      daysAgo: number;
    }> = [
      { memberIdx: 0, trainerId: 'trn_01', weight: 54.5, height: 164, fat: 21.8, muscle: 23.4, visceral: 4, goal: 'Siết cơ lõi và tăng sức bền Reformer Pilates', plan: '3 buổi Reformer/tuần + 1 buổi Yoga giãn cơ.', daysAgo: 21 },
      { memberIdx: 0, trainerId: 'trn_01', weight: 53.8, height: 164, fat: 20.6, muscle: 23.9, visceral: 3, goal: 'Nâng cấp kiểm soát nhịp thở và độ dẻo dai cột sống', plan: 'Chuyển sang mức lò xo xanh dương + bài tập thăng bằng.', daysAgo: 3 },
      { memberIdx: 1, trainerId: 'trn_02', weight: 74.2, height: 176, fat: 18.4, muscle: 34.8, visceral: 7, goal: 'Tăng sức mạnh Compound (Squat / Deadlift)', plan: 'Upper/Lower 4 buổi/tuần, theo dõi nạp protein 140g/ngày.', daysAgo: 5 },
      { memberIdx: 2, trainerId: 'trn_03', weight: 58.0, height: 168, fat: 22.9, muscle: 24.5, visceral: 5, goal: 'Cải thiện biên độ khớp vai và giữ dáng thẳng', plan: 'Vinyasa buổi sáng kết hợp 15 phút mobility khớp hông.', daysAgo: 7 },
      { memberIdx: 3, trainerId: 'trn_02', weight: 69.5, height: 172, fat: 19.7, muscle: 32.1, visceral: 6, goal: 'Giảm mỡ vùng bụng dưới, bảo vệ thắt lưng', injury: 'Hạn chế gập lưng dưới với tạ nặng', plan: 'Ưu tiên Front Squat, Bulgarian Split Squat và Core Isometric.', daysAgo: 6 },
      { memberIdx: 4, trainerId: 'trn_04', weight: 51.2, height: 160, fat: 23.1, muscle: 21.8, visceral: 4, goal: 'Nâng sức bền tim mạch qua Shuffle Dance', plan: '2 lớp Shuffle Dance + 1 buổi Pilates Mat tăng sức mạnh cổ chân.', daysAgo: 9 },
      { memberIdx: 7, trainerId: 'trn_02', weight: 78.4, height: 178, fat: 21.0, muscle: 36.2, visceral: 8, goal: 'Phục hồi biên độ gối trái sau chấn thương', injury: 'Theo dõi khớp gối trái khi nhảy tiếp đất', plan: 'Bài tập đẳng trường Quad/Glute trước khi vào tải vừa.', daysAgo: 4 },
      { memberIdx: 10, trainerId: 'trn_01', weight: 56.8, height: 165, fat: 22.4, muscle: 24.1, visceral: 4, goal: 'Săn chắc vai tay và cải thiện tư thế ngồi văn phòng', plan: 'Pilates Reformer 2 buổi/tuần + kéo giãn ngực cuối buổi.', daysAgo: 2 },
    ];
    fitnessAssessments = samples
      .filter((s) => state.members[s.memberIdx])
      .map((s, idx) => {
        const mem = state.members[s.memberIdx];
        const bmi = Number((s.weight / ((s.height / 100) ** 2)).toFixed(1));
        return {
          id: `fit_seed_${idx + 1}`,
          memberId: mem.id,
          trainerId: state.trainers.some((t) => t.id === s.trainerId) ? s.trainerId : state.trainers[0]?.id ?? 'trn_01',
          recordedAt: addDaysIso(nowIso, -s.daysAgo - idx),
          weightKg: s.weight,
          heightCm: s.height,
          bmi,
          bodyFatPercent: s.fat,
          muscleMassKg: s.muscle,
          visceralFatLevel: s.visceral,
          goalVi: s.goal,
          injuryPrecautions: s.injury,
          trainingPlanNote: s.plan,
          createdByActorId: 'acc_trainer_01',
        };
      });
  }

  // 8. Operating Expenses & Payment Vouchers (Mẫu 02-TT)
  let operatingExpenses: OperatingExpenseRecord[] = state.operatingExpenses ?? [];
  if (operatingExpenses.length === 0) {
    const samples: Array<{
      num: string;
      daysAgo: number;
      category: OperatingExpenseRecord['category'];
      method: 'CASH' | 'BANK_TRANSFER';
      vendor: string;
      desc: string;
      amount: number;
      status: OperatingExpenseRecord['status'];
    }> = [
      { num: 'PC-2026-0001', daysAgo: 14, category: 'RENT', method: 'BANK_TRANSFER', vendor: 'CT TNHH Bất động sản Trung tâm Q1', desc: 'Tiền thuê mặt bằng Flagship 88 Nguyễn Đình Chiểu (kỳ T12/2026)', amount: 185_000_000, status: 'PAID' },
      { num: 'PC-2026-0002', daysAgo: 11, category: 'UTILITIES', method: 'BANK_TRANSFER', vendor: 'EVN TP. Hồ Chí Minh & Sawaco', desc: 'Chi phí điện lực hệ thống HVAC, chiếu sáng studio & nước sinh hoạt', amount: 28_400_000, status: 'PAID' },
      { num: 'PC-2026-0003', daysAgo: 9, category: 'EQUIPMENT_MAINTENANCE', method: 'BANK_TRANSFER', vendor: 'Balanced Body Technical VN', desc: 'Bảo dưỡng định kỳ & bộ lò xo kháng lực thay thế máy Reformer REF-08', amount: 14_500_000, status: 'PAID' },
      { num: 'PC-2026-0004', daysAgo: 7, category: 'SUPPLIES', method: 'CASH', vendor: 'Cung ứng Vật tư Sạch Sài Gòn', desc: 'Khăn tập cotton, dung dịch vệ sinh thảm hữu cơ & vật tư quầy bar', amount: 8_600_000, status: 'PAID' },
      { num: 'PC-2026-0005', daysAgo: 5, category: 'MARKETING', method: 'BANK_TRANSFER', vendor: 'Meta / Google Ads Partner VN', desc: 'Ngân sách truyền thông chiến dịch trải nghiệm Pilates & All Access', amount: 34_000_000, status: 'PAID' },
      { num: 'PC-2026-0006', daysAgo: 3, category: 'PAYROLL_COMMISSION', method: 'BANK_TRANSFER', vendor: 'Bảng lương & Hoa hồng HLV KINETIQ', desc: 'Tạm ứng chi trả phụ cấp & hoa hồng giảng dạy đợt 1 tháng 12/2026', amount: 96_000_000, status: 'PAID' },
      { num: 'PC-2026-0007', daysAgo: 1, category: 'SUPPLIES', method: 'CASH', vendor: 'Nhà cung cấp nước tinh khiết & trà thảo mộc', desc: 'Nhập lô nước điện giải và trà phục vụ hội viên sảnh lounge', amount: 4_800_000, status: 'APPROVED' },
      { num: 'PC-2026-0008', daysAgo: 0, category: 'OTHER', method: 'BANK_TRANSFER', vendor: 'Công ty Dịch vụ Bảo vệ & Vệ sinh 24/7', desc: 'Phí dịch vụ vệ sinh chuyên sâu & kiểm tra PCCC định kỳ quý IV', amount: 16_200_000, status: 'PENDING_APPROVAL' },
    ];
    operatingExpenses = samples.map((s, idx) => {
      const ts = addDaysIso(nowIso, -s.daysAgo);
      return {
        id: `exp_seed_${idx + 1}`,
        voucherNumber: s.num,
        expenseDate: getVnDateKey(ts),
        category: s.category,
        paymentMethod: s.method,
        vendorName: s.vendor,
        description: s.desc,
        amountVnd: s.amount,
        status: s.status,
        createdByActorId: 'acc_finance',
        approvedByActorId: s.status !== 'PENDING_APPROVAL' ? 'acc_manager' : undefined,
        approvedAt: s.status !== 'PENDING_APPROVAL' ? ts : undefined,
        paidAt: s.status === 'PAID' ? ts : undefined,
        createdAt: ts,
      };
    });
  }

  // 9. Enterprise System Governance Config (deep-merged so legacy partial snapshots inherit all feature flags)
  const defaultFeatureFlags = {
    selfRegistration: true,
    memberCardSelfService: true,
    cardStudio3D: true,
    guestPasses: true,
    memberSelfFreeze: true,
    trialLeadPortal: true,
  };
  const defaultGovernanceConfig: SystemGovernanceConfig = {
    legalEntityName: 'CÔNG TY TNHH THỂ THAO & SỨC KHỎE KINETIQ VIỆT NAM',
    taxCode: '0318945612',
    legalAddressVi: '88 Nguyễn Đình Chiểu, Phường Đa Kao, Quận 1, TP. Hồ Chí Minh',
    bankAccountName: 'CT TNHH THE THAO KINETIQ VIET NAM',
    bankAccountNumber: '8888 6868 9999',
    bankName: 'MB Bank — CN Sài Gòn',
    vatInvoiceSerialPrefix: '1C26TKN',
    passwordMinLength: 8,
    passwordRequireUppercase: true,
    passwordRequireNumber: true,
    passwordRequireSpecial: true,
    maxFailedLoginAttempts: 5,
    sessionTimeoutMinutes: 120,
    maintenanceModeEnabled: false,
    maintenanceBannerVi: 'Hệ thống đang hoạt động bình thường trên tất cả phân khu.',
    featureFlags: defaultFeatureFlags,
    updatedAt: nowIso,
    updatedByActorId: 'acc_admin',
  };
  const governanceConfig: SystemGovernanceConfig = state.governanceConfig
    ? {
        ...defaultGovernanceConfig,
        ...state.governanceConfig,
        featureFlags: {
          ...defaultFeatureFlags,
          ...(state.governanceConfig.featureFlags ?? {}),
        },
      }
    : defaultGovernanceConfig;

  // 10. Initial Security Events & Broadcast History
  const securityEvents: SecurityAccessEvent[] = state.securityEvents ?? [
    {
      id: 'sec_seed_01',
      actorId: 'acc_admin',
      actorEmail: 'admin@kinetiq.demo',
      actorRole: 'SYSTEM_ADMIN',
      eventType: 'GOVERNANCE_UPDATED',
      summaryVi: 'Khởi tạo chính sách bảo mật mật khẩu chuẩn doanh nghiệp (tối thiểu 8 ký tự, khóa sau 5 lần sai).',
      createdAt: addDaysIso(nowIso, -5),
    },
    {
      id: 'sec_seed_02',
      actorId: 'acc_finance',
      actorEmail: 'finance@kinetiq.demo',
      actorRole: 'ACCOUNTANT',
      eventType: 'LOGIN_SUCCESS',
      summaryVi: 'Đăng nhập thành công vào phân hệ Tài chính — Kế toán.',
      createdAt: addMinutesIso(nowIso, -180),
    },
    {
      id: 'sec_seed_03',
      actorId: 'acc_manager',
      actorEmail: 'manager@kinetiq.demo',
      actorRole: 'MANAGER',
      eventType: 'LOGIN_SUCCESS',
      summaryVi: 'Đăng nhập thành công vào Trung tâm Điều hành Quản lý.',
      createdAt: addMinutesIso(nowIso, -120),
    },
  ];

  const broadcastHistory: BroadcastAnnouncementRecord[] = state.broadcastHistory ?? [
    {
      id: 'brd_seed_01',
      targetScope: 'ALL_STAFF',
      category: 'SYSTEM',
      titleVi: 'Lịch bảo dưỡng thiết bị Reformer định kỳ',
      titleEn: 'Routine Reformer Equipment Maintenance',
      bodyVi: 'Máy REF-08 đang thay lò xo kháng lực; Lễ tân & HLV lưu ý sức chứa hiệu dụng hiện tại là 7/8 chỗ.',
      bodyEn: 'REF-08 is undergoing spring replacement; effective class capacity is temporarily 7/8.',
      recipientCount: 11,
      sentByActorId: 'acc_admin',
      sentAt: addDaysIso(nowIso, -1),
    },
  ];

  // Mirror seeded broadcast announcement into staff notifications idempotently
  const notifications = [...state.notifications];
  const seedBroadcast = broadcastHistory.find((b) => b.id === 'brd_seed_01');
  if (seedBroadcast) {
    const staffAccIds = state.accounts.filter((a) => a.role !== 'MEMBER').map((a) => a.id);
    for (const accId of staffAccIds) {
      const nid = `ntf_brd_seed_01_${accId}`;
      if (!notifications.some((n) => n.id === nid)) {
        notifications.push({
          id: nid,
          recipientActorId: accId,
          category: 'SYSTEM',
          titleVi: seedBroadcast.titleVi,
          titleEn: seedBroadcast.titleEn,
          bodyVi: seedBroadcast.bodyVi,
          bodyEn: seedBroadcast.bodyEn,
          isRead: false,
          linkTo: '/management/facility',
          createdAt: seedBroadcast.sentAt,
        });
      }
    }
  }

  return {
    ...state,
    notifications,
    leads,
    trialAppointments,
    shiftHandovers,
    memberDossiers,
    lockerAssignments,
    vatInvoices,
    accountingClosings,
    fitnessAssessments,
    operatingExpenses,
    governanceConfig,
    securityEvents,
    broadcastHistory,
  };
}
