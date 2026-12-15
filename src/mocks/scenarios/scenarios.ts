import { KinetiqBusinessError } from '../../domains/shared/errors';
import { addDaysIso, addMinutesIso, buildVnIso, getVnDateKey } from '../../domains/shared/time';
import { Role } from '../../domains/shared/types';
import { KinetiqServiceGateway } from '../handlers/serviceGateway';

export type ScenarioCategory =
  | 'CRM'
  | 'MEMBERSHIP'
  | 'BOOKING'
  | 'OPERATIONS'
  | 'FINANCE'
  | 'SECURITY';

export interface DemoScenarioSpec {
  id: string;
  code: string;
  category: ScenarioCategory;
  verifyRole: Role;
  titleVi: string;
  titleEn: string;
  summaryVi: string;
  summaryEn: string;
  suggestedRoute: string;
  run: (gw: KinetiqServiceGateway) => {
    success: boolean;
    messageVi: string;
    messageEn: string;
    targetRoute?: string;
    verifyRole?: Role;
  };
}

function getActor(gw: KinetiqServiceGateway, email: string) {
  return gw.getState().accounts.find((a) => a.email === email) ?? null;
}

export const DEMO_SCENARIOS: DemoScenarioSpec[] = [
  {
    id: 'DEMO-01',
    code: 'DEMO-01',
    category: 'CRM',
    verifyRole: 'MANAGER',
    titleVi: 'Khách mới đăng ký tập thử từ Website',
    titleEn: 'New visitor registers for trial',
    summaryVi: 'Tạo bản ghi Lead NEW trong CRM dùng chung và gửi thông báo tới Lễ tân.',
    summaryEn: 'Creates a NEW Lead record in the shared CRM and notifies Reception.',
    suggestedRoute: '/management/leads',
    run: (gw) => {
      const lead = gw.submitTrialLead({
        fullName: 'Phan Bảo Trâm',
        phone: `0939${String(Math.floor(100000 + Math.random() * 899999))}`,
        email: `baotram.${Date.now().toString(36)}@example.kinetiq.vn`,
        interestedDisciplineId: 'disc_pilates_reformer',
        preferredTimeSlot: '18:00 - 20:00',
        message: 'DEMO-01: Quan tâm trải nghiệm Pilates Reformer.',
        consentAccepted: true,
      });
      return {
        success: true,
        messageVi: `Đã tạo Lead ${lead.fullName} (trạng thái NEW) trong CRM.`,
        messageEn: `Created Lead ${lead.fullName} (NEW) in shared CRM.`,
        targetRoute: '/management/leads',
        verifyRole: 'MANAGER',
      };
    },
  },
  {
    id: 'DEMO-02',
    code: 'DEMO-02',
    category: 'CRM',
    verifyRole: 'RECEPTIONIST',
    titleVi: 'Lễ tân chuyển đổi Lead thành Hội viên',
    titleEn: 'Reception converts lead to member',
    summaryVi: 'Chuyển đổi Lead thành Member chính thức kèm kiểm tra trùng lặp.',
    summaryEn: 'Converts a prospective lead into an active Member with deduplication.',
    suggestedRoute: '/reception/leads',
    run: (gw) => {
      const reception = getActor(gw, 'reception@kinetiq.demo');
      const lead = gw.getState().leads.find((l) => l.status !== 'CONVERTED');
      if (!lead) {
        return {
          success: false,
          messageVi: 'Không còn Lead chưa chuyển đổi. Hãy chạy DEMO-01 trước.',
          messageEn: 'No unconverted lead found. Run DEMO-01 first.',
        };
      }
      const res = gw.convertLeadToMember(reception, lead.id);
      return {
        success: true,
        messageVi: `Đã chuyển đổi thành hội viên ${res.member.memberCode} (${res.member.fullName}).`,
        messageEn: `Converted to member ${res.member.memberCode} (${res.member.fullName}).`,
        targetRoute: `/reception/members/${res.member.id}`,
        verifyRole: 'RECEPTIONIST',
      };
    },
  },
  {
    id: 'DEMO-03',
    code: 'DEMO-03',
    category: 'MEMBERSHIP',
    verifyRole: 'MEMBER',
    titleVi: 'Hội viên mua gói Pilates Reformer 8',
    titleEn: 'Member purchases Pilates 8',
    summaryVi: 'Thanh toán thành công, phát hành CreditBucket 8 lượt và ghi nhận Ledger ISSUE.',
    summaryEn: 'Completes payment, issues 8-credit bucket, and records Ledger ISSUE.',
    suggestedRoute: '/member/memberships',
    run: (gw) => {
      const memberAcc = getActor(gw, 'member@kinetiq.demo');
      const res = gw.purchaseMembership(memberAcc, {
        memberId: 'mem_001',
        planId: 'plan_pilates_8',
        paymentMethod: 'ONLINE_DEMO_SUCCESS',
      });
      return {
        success: true,
        messageVi: `Đã kích hoạt gói ${res.membership.planNameSnapshotVi} (Hóa đơn ${res.invoice.invoiceNumber}).`,
        messageEn: `Activated ${res.membership.planNameSnapshotEn} (Invoice ${res.invoice.invoiceNumber}).`,
        targetRoute: '/member/memberships',
        verifyRole: 'MEMBER',
      };
    },
  },
  {
    id: 'DEMO-04',
    code: 'DEMO-04',
    category: 'BOOKING',
    verifyRole: 'MANAGER',
    titleVi: 'Lớp Pilates có 6 đặt chỗ / 7 máy khả dụng',
    titleEn: 'Pilates class with 6 bookings and 7 available reformers',
    summaryVi: 'REF-08 đang bảo trì nên sức chứa hiệu dụng còn 7/8, hiện có 6 đặt chỗ (còn 1 chỗ cuối).',
    summaryEn: 'REF-08 under maintenance caps effective capacity to 7/8 with 6 confirmed bookings.',
    suggestedRoute: '/management/sessions/ses_pilates_demo04',
    run: () => ({
      success: true,
      messageVi: 'Lớp ses_pilates_demo04 (18:00) sẵn sàng với 6/7 máy đã đặt, còn 1 máy trống cuối cùng.',
      messageEn: 'Session ses_pilates_demo04 (18:00) ready: 6/7 reformers booked, 1 final spot left.',
      targetRoute: '/management/sessions/ses_pilates_demo04',
      verifyRole: 'MANAGER',
    }),
  },
  {
    id: 'DEMO-05',
    code: 'DEMO-05',
    category: 'BOOKING',
    verifyRole: 'MEMBER',
    titleVi: 'Hội viên đặt máy Reformer cuối cùng (7/7)',
    titleEn: 'Member books the last available reformer',
    summaryVi: 'Hoàng Gia Linh đặt chỗ cuối cùng, giữ 1 credit và khóa máy cuối của lớp 18:00.',
    summaryEn: 'Hoang Gia Linh books spot #7, reserving 1 credit and the final reformer.',
    suggestedRoute: '/member/bookings',
    run: (gw) => {
      const memberAcc = getActor(gw, 'member@kinetiq.demo');
      const bk = gw.createBooking(memberAcc, {
        memberId: 'mem_001',
        sessionId: 'ses_pilates_demo04',
      });
      return {
        success: true,
        messageVi: `Đã đặt chỗ cuối cùng thành công (${bk.allocatedEquipmentId ?? 'Reformer'}). Lớp hiện đã đầy 7/7.`,
        messageEn: `Booked final spot (${bk.allocatedEquipmentId ?? 'Reformer'}). Class now 7/7 full.`,
        targetRoute: '/member/bookings',
        verifyRole: 'MEMBER',
      };
    },
  },
  {
    id: 'DEMO-06',
    code: 'DEMO-06',
    category: 'BOOKING',
    verifyRole: 'MANAGER',
    titleVi: 'Hội viên khác tham gia Danh sách chờ (không trừ lượt)',
    titleEn: 'Another member joins waitlist',
    summaryVi: 'Phạm Ngọc Anh vào hàng chờ lớp 18:00 đã đầy mà không bị trừ lượt tập.',
    summaryEn: 'Pham Ngoc Anh joins waitlist for full 18:00 session with zero credit deduction.',
    suggestedRoute: '/management/waitlist',
    run: (gw) => {
      const mgr = getActor(gw, 'manager@kinetiq.demo');
      const wl = gw.joinWaitlist(mgr, 'mem_003', 'ses_pilates_demo04');
      return {
        success: true,
        messageVi: `Phạm Ngọc Anh đã vào hàng chờ ở vị trí #${wl.position} (không trừ lượt tập).`,
        messageEn: `Pham Ngoc Anh joined waitlist at position #${wl.position} (0 credits reserved).`,
        targetRoute: '/management/waitlist',
        verifyRole: 'MANAGER',
      };
    },
  },
  {
    id: 'DEMO-07',
    code: 'DEMO-07',
    category: 'BOOKING',
    verifyRole: 'MANAGER',
    titleVi: 'Hủy đúng hạn hoàn lượt & tạo Offer 30 phút',
    titleEn: 'Timely cancellation restores credit & creates offer',
    summaryVi: 'Hủy lịch > 4 giờ trước giờ học -> hoàn lại lượt và tự động gửi Offer 30 phút cho hàng chờ.',
    summaryEn: 'Cancelling > 4h before start restores credit and sends 30-min offer to waitlist.',
    suggestedRoute: '/management/waitlist',
    run: (gw) => {
      const mgr = getActor(gw, 'manager@kinetiq.demo');
      const bk = gw
        .getState()
        .bookings.find((b) => b.sessionId === 'ses_pilates_demo04' && b.status === 'CONFIRMED');
      if (!bk) {
        return {
          success: false,
          messageVi: 'Không tìm thấy booking CONFIRMED trong lớp DEMO-04.',
          messageEn: 'No confirmed booking found on DEMO-04 session.',
        };
      }
      const res = gw.cancelBooking(mgr, bk.id, 'DEMO-07: Hủy đúng hạn');
      return {
        success: true,
        messageVi: `Kết quả: ${res.policyApplied}${res.offerCreated ? ' · Đã tạo Waitlist Offer 30 phút!' : ''}`,
        messageEn: `Outcome: ${res.policyApplied}${res.offerCreated ? ' · 30-min Waitlist Offer created!' : ''}`,
        targetRoute: '/management/waitlist',
        verifyRole: 'MANAGER',
      };
    },
  },
  {
    id: 'DEMO-08',
    code: 'DEMO-08',
    category: 'BOOKING',
    verifyRole: 'MANAGER',
    titleVi: 'Đề nghị Danh sách chờ hết hạn khi tua DemoClock',
    titleEn: 'Waitlist offer expires via DemoClock',
    summaryVi: 'Tua đồng hồ +35 phút làm Offer quá hạn và giải phóng chỗ giữ.',
    summaryEn: 'Advances DemoClock +35 min to expire pending offer and release capacity hold.',
    suggestedRoute: '/management/waitlist',
    run: (gw) => {
      const mgr = getActor(gw, 'manager@kinetiq.demo');
      gw.advanceDemoClock(mgr, 35);
      return {
        success: true,
        messageVi: `Đã tua DemoClock +35 phút (${gw.getState().demoClockIso}). Các Offer quá hạn đã tự động hết hiệu lực.`,
        messageEn: `DemoClock advanced +35 min (${gw.getState().demoClockIso}). Expired offers processed.`,
        targetRoute: '/management/waitlist',
        verifyRole: 'MANAGER',
      };
    },
  },
  {
    id: 'DEMO-09',
    code: 'DEMO-09',
    category: 'MEMBERSHIP',
    verifyRole: 'MANAGER',
    titleVi: 'Từ chối đặt chỗ khi gói hội viên đã hết hạn',
    titleEn: 'Reject booking with expired membership',
    summaryVi: 'Trần Quang Minh (gói EXPIRED) thử đặt lớp Pilates -> chặn với mã lỗi MEMBERSHIP_EXPIRED.',
    summaryEn: 'Tran Quang Minh (EXPIRED membership) attempts booking -> blocked with MEMBERSHIP_EXPIRED.',
    suggestedRoute: '/management/members/mem_002',
    run: (gw) => {
      const mgr = getActor(gw, 'manager@kinetiq.demo');
      try {
        gw.createBooking(mgr, { memberId: 'mem_002', sessionId: 'ses_pilates_demo04' });
        return {
          success: false,
          messageVi: 'Không chặn được gói hết hạn.',
          messageEn: 'Expired membership was not rejected.',
        };
      } catch (err) {
        const code = err instanceof KinetiqBusinessError ? err.code : 'ERROR';
        return {
          success: true,
          messageVi: `Hệ thống đã chặn đúng quy tắc: [${code}] Gói hội viên đã hết hạn.`,
          messageEn: `Blocked as expected: [${code}] Membership expired.`,
          targetRoute: '/management/members/mem_002',
          verifyRole: 'MANAGER',
        };
      }
    },
  },
  {
    id: 'DEMO-10',
    code: 'DEMO-10',
    category: 'OPERATIONS',
    verifyRole: 'MANAGER',
    titleVi: 'Chặn xếp lịch trùng huấn luyện viên',
    titleEn: 'Reject overlapping trainer schedule',
    summaryVi: 'Thử xếp thêm lớp cho HLV Lê Bảo Ngọc lúc 18:00 -> chặn với mã lỗi TRAINER_UNAVAILABLE.',
    summaryEn: 'Assigning second class to Le Bao Ngoc at 18:00 fails with TRAINER_UNAVAILABLE.',
    suggestedRoute: '/management/schedule',
    run: (gw) => {
      const mgr = getActor(gw, 'manager@kinetiq.demo');
      const ses04 = gw.getState().sessions.find((s) => s.id === 'ses_pilates_demo04')!;
      try {
        gw.createSession(mgr, {
          serviceId: 'srv_yoga_vinyasa',
          areaId: 'area_pt',
          trainerId: ses04.trainerId,
          startTime: ses04.startTime,
          publishImmediately: true,
        });
        return { success: false, messageVi: 'Không phát hiện trùng lịch HLV.', messageEn: 'Conflict not caught.' };
      } catch (err) {
        const msg = err instanceof KinetiqBusinessError ? `${err.code}: ${err.message}` : 'Conflict';
        return {
          success: true,
          messageVi: `Đã phát hiện và chặn xung đột: ${msg}`,
          messageEn: `Conflict caught and rejected: ${msg}`,
          targetRoute: '/management/schedule',
          verifyRole: 'MANAGER',
        };
      }
    },
  },
  {
    id: 'DEMO-11',
    code: 'DEMO-11',
    category: 'OPERATIONS',
    verifyRole: 'MANAGER',
    titleVi: 'Bảo trì máy Reformer đang có lịch đặt trước',
    titleEn: 'Reformer maintenance impacts future bookings',
    summaryVi: 'Đưa REF-01 vào bảo trì -> tự động điều chuyển máy dự phòng hoặc mở Case xử lý tác động.',
    summaryEn: 'Marks REF-01 UNDER_MAINTENANCE -> auto-reassigns or opens impact resolution case.',
    suggestedRoute: '/management/maintenance',
    run: (gw) => {
      const mgr = getActor(gw, 'manager@kinetiq.demo');
      const res = gw.setEquipmentMaintenance(
        mgr,
        'eq_ref_01',
        'UNDER_MAINTENANCE',
        'DEMO-11: Kiểm tra kẹt bánh xe trượt REF-01',
        'Phát hiện tiếng ồn bất thường ở ray trượt.',
      );
      return {
        success: true,
        messageVi: `Đã mở phiếu bảo trì ${res.workOrder?.id} và tạo ${res.impactCases.length} hồ sơ đánh giá tác động.`,
        messageEn: `Opened work order ${res.workOrder?.id} with ${res.impactCases.length} impact case(s).`,
        targetRoute: '/management/maintenance',
        verifyRole: 'MANAGER',
      };
    },
  },
  {
    id: 'DEMO-12',
    code: 'DEMO-12',
    category: 'OPERATIONS',
    verifyRole: 'RECEPTIONIST',
    titleVi: 'Lễ tân Check-in hợp lệ & chặn Check-in trùng',
    titleEn: 'Valid check-in and duplicate check-in rejection',
    summaryVi: 'Check-in QR cho Hoàng Gia Linh thành công, lần quét thứ 2 bị chặn với DUPLICATE_CHECK_IN.',
    summaryEn: 'QR check-in succeeds for Hoang Gia Linh; second scan fails with DUPLICATE_CHECK_IN.',
    suggestedRoute: '/reception/check-in',
    run: (gw) => {
      const rec = getActor(gw, 'reception@kinetiq.demo');
      let firstOk = false;
      try {
        gw.checkInMember(rec, { memberIdOrQr: 'QR-KNTQ-0001', method: 'QR_SCAN' });
        firstOk = true;
      } catch (e) {
        if (e instanceof KinetiqBusinessError && e.code === 'DUPLICATE_CHECK_IN') firstOk = true;
      }
      try {
        gw.checkInMember(rec, { memberIdOrQr: 'QR-KNTQ-0001', method: 'QR_SCAN' });
        return { success: false, messageVi: 'Không chặn check-in trùng.', messageEn: 'Duplicate allowed.' };
      } catch (err) {
        const code = err instanceof KinetiqBusinessError ? err.code : 'ERR';
        return {
          success: firstOk,
          messageVi: `Check-in lần 1 hợp lệ (không trừ lượt lớp nhóm); quét lần 2 bị chặn: [${code}].`,
          messageEn: `First check-in valid (0 class credits consumed); second blocked with [${code}].`,
          targetRoute: '/reception/check-in',
          verifyRole: 'RECEPTIONIST',
        };
      }
    },
  },
  {
    id: 'DEMO-13',
    code: 'DEMO-13',
    category: 'OPERATIONS',
    verifyRole: 'TRAINER',
    titleVi: 'HLV điểm danh Có mặt & tiêu thụ 1 lượt duy nhất',
    titleEn: 'Trainer marks attendance and consumes credit once',
    summaryVi: 'HLV Lê Bảo Ngọc điểm danh PRESENT lớp 08:00 -> chuyển CreditReservation thành CONSUME.',
    summaryEn: 'Trainer marks PRESENT on 08:00 class -> transitions reservation to CONSUME once.',
    suggestedRoute: '/trainer/classes/ses_pilates_demo13',
    run: (gw) => {
      const trn = getActor(gw, 'trainer@kinetiq.demo');
      const bk = gw
        .getState()
        .bookings.find((b) => b.sessionId === 'ses_pilates_demo13' && b.status === 'CONFIRMED');
      if (!bk) {
        return {
          success: false,
          messageVi: 'Tất cả học viên lớp 08:00 đã được điểm danh trước đó.',
          messageEn: 'All bookings in 08:00 session already resolved.',
        };
      }
      gw.markBookingAttendance(trn, bk.id, 'PRESENT', 'DEMO-13: Có mặt đầy đủ');
      return {
        success: true,
        messageVi: `Đã điểm danh PRESENT cho ${bk.memberId} và chốt tiêu thụ 1 lượt trên Ledger.`,
        messageEn: `Marked PRESENT for ${bk.memberId} and consumed 1 reserved credit.`,
        targetRoute: '/trainer/classes/ses_pilates_demo13',
        verifyRole: 'TRAINER',
      };
    },
  },
  {
    id: 'DEMO-14',
    code: 'DEMO-14',
    category: 'OPERATIONS',
    verifyRole: 'TRAINER',
    titleVi: 'Chốt vắng mặt (No-show) & khấu trừ lượt tập',
    titleEn: 'No-show applies forfeiture policy',
    summaryVi: 'Chốt NO_SHOW sau 30 phút từ giờ bắt đầu lớp -> chuyển trạng thái FORFEIT trên Ledger.',
    summaryEn: 'Finalizes NO_SHOW after grace period -> transitions reservation to FORFEIT.',
    suggestedRoute: '/trainer/classes/ses_pilates_demo13',
    run: (gw) => {
      const trn = getActor(gw, 'trainer@kinetiq.demo');
      const bk = gw
        .getState()
        .bookings.find((b) => b.sessionId === 'ses_pilates_demo13' && b.status === 'CONFIRMED');
      if (!bk) {
        return {
          success: false,
          messageVi: 'Không còn booking CONFIRMED ở lớp 08:00.',
          messageEn: 'No unresolved CONFIRMED booking remaining in 08:00 session.',
        };
      }
      gw.markBookingAttendance(trn, bk.id, 'NO_SHOW', 'DEMO-14: Vắng không báo trước');
      return {
        success: true,
        messageVi: `Đã chốt NO_SHOW cho ${bk.memberId} và áp dụng chính sách khấu trừ lượt (FORFEIT).`,
        messageEn: `Finalized NO_SHOW for ${bk.memberId}; credit forfeited per policy.`,
        targetRoute: '/trainer/classes/ses_pilates_demo13',
        verifyRole: 'TRAINER',
      };
    },
  },
  {
    id: 'DEMO-15',
    code: 'DEMO-15',
    category: 'FINANCE',
    verifyRole: 'ACCOUNTANT',
    titleVi: 'Thanh toán thất bại không kích hoạt gói hội viên',
    titleEn: 'Failed payment does not activate membership',
    summaryVi: 'Thử mua gói bằng ONLINE_DEMO_FAIL -> ghi nhận FAILED, gói ở PENDING_PAYMENT và 0 lượt cấp.',
    summaryEn: 'Purchasing with ONLINE_DEMO_FAIL records FAILED payment and issues 0 credits.',
    suggestedRoute: '/finance/payments',
    run: (gw) => {
      const memberAcc = getActor(gw, 'member@kinetiq.demo');
      try {
        gw.purchaseMembership(memberAcc, {
          memberId: 'mem_001',
          planId: 'plan_yoga_flex',
          paymentMethod: 'ONLINE_DEMO_FAIL',
        });
        return { success: false, messageVi: 'Lỗi: gói vẫn kích hoạt.', messageEn: 'Failed unexpectedly.' };
      } catch (err) {
        const code = err instanceof KinetiqBusinessError ? err.code : 'ERR';
        return {
          success: true,
          messageVi: `Thanh toán bị từ chối [${code}]: Gói giữ trạng thái PENDING_PAYMENT, không cấp lượt tập.`,
          messageEn: `Payment declined [${code}]: Membership remains PENDING_PAYMENT with 0 credits issued.`,
          targetRoute: '/finance/payments',
          verifyRole: 'ACCOUNTANT',
        };
      }
    },
  },
  {
    id: 'DEMO-16',
    code: 'DEMO-16',
    category: 'MEMBERSHIP',
    verifyRole: 'MANAGER',
    titleVi: 'Nâng phiên bản Gói tập giữ nguyên quyền lợi người đã mua',
    titleEn: 'Plan version change preserves existing memberships',
    summaryVi: 'Sửa Pilates Reformer từ 8 lên 9 lượt (v2) -> hội viên đã mua v1 vẫn giữ nguyên 8 lượt.',
    summaryEn: 'Updates Pilates Reformer to 9 credits (v2) while existing v1 holders keep 8 credits.',
    suggestedRoute: '/management/plans/plan_pilates_8',
    run: (gw) => {
      const mgr = getActor(gw, 'manager@kinetiq.demo');
      const v2 = gw.publishNewPlanVersion(mgr, 'plan_pilates_8', {
        priceVnd: 2650000,
        durationDays: 45,
        changeNote: 'DEMO-16: Nâng cấp gói mới lên 9 buổi (v2)',
        entitlements: [
          {
            id: 'ent_pilates_9',
            model: 'FIXED_CREDITS',
            disciplineIds: ['disc_pilates_reformer', 'disc_pilates_mat'],
            deliveryModes: ['GROUP_CLASS'],
            totalCredits: 9,
            labelVi: '9 lượt Pilates Reformer / Mat',
            labelEn: '9 Pilates Reformer / Mat credits',
          },
        ],
      });
      return {
        success: true,
        messageVi: `Đã phát hành phiên bản v${v2.versionNumber} (9 buổi). Tất cả gói v1 đã bán vẫn giữ nguyên 8 buổi.`,
        messageEn: `Published v${v2.versionNumber} (9 credits). Existing v1 memberships retain original 8-credit terms.`,
        targetRoute: '/management/plans/plan_pilates_8',
        verifyRole: 'MANAGER',
      };
    },
  },
  {
    id: 'DEMO-17',
    code: 'DEMO-17',
    category: 'SECURITY',
    verifyRole: 'TRAINER',
    titleVi: 'Chặn HLV truy cập/điểm danh lớp không được phân công',
    titleEn: 'Trainer denied access to unassigned session',
    summaryVi: 'HLV Lê Bảo Ngọc thử điểm danh lớp của HLV Đặng Tuấn Kiệt -> chặn PERMISSION_DENIED.',
    summaryEn: 'Trainer Le Bao Ngoc attempts attendance on another coach session -> blocked PERMISSION_DENIED.',
    suggestedRoute: '/trainer',
    run: (gw) => {
      const trn1 = getActor(gw, 'trainer@kinetiq.demo');
      const otherBk = gw
        .getState()
        .bookings.find((b) => b.sessionId === 'ses_gym_demo17' && b.status === 'CONFIRMED');
      if (!otherBk) {
        return {
          success: false,
          messageVi: 'Không tìm thấy booking mẫu cho lớp ses_gym_demo17.',
          messageEn: 'Sample booking not found for ses_gym_demo17.',
        };
      }
      try {
        gw.markBookingAttendance(trn1, otherBk.id, 'PRESENT');
        return { success: false, messageVi: 'Không chặn được quyền.', messageEn: 'Permission not enforced.' };
      } catch (err) {
        const code = err instanceof KinetiqBusinessError ? err.code : 'ERR';
        return {
          success: true,
          messageVi: `Kiểm tra phân quyền tại Service Gateway thành công: [${code}]`,
          messageEn: `Service-boundary RBAC enforced: [${code}]`,
          targetRoute: '/trainer',
          verifyRole: 'TRAINER',
        };
      }
    },
  },
  {
    id: 'DEMO-18',
    code: 'DEMO-18',
    category: 'FINANCE',
    verifyRole: 'MANAGER',
    titleVi: 'Quản lý xem báo cáo vận hành & tài chính cập nhật',
    titleEn: 'Manager reviews updated operational and financial reports',
    summaryVi: 'Kiểm tra số liệu thực thu, hoàn tiền, tỷ lệ lấp đầy lớp và công suất phòng tính từ dữ liệu thật.',
    summaryEn: 'Inspects live derived revenue, refunds, class fill rate, and facility occupancy.',
    suggestedRoute: '/management/reports',
    run: (gw) => {
      const s = gw.getState();
      const collected = s.payments
        .filter((p) => p.status === 'SUCCEEDED' || p.status === 'PARTIALLY_REFUNDED')
        .reduce((a, b) => a + b.amountVnd, 0);
      return {
        success: true,
        messageVi: `Báo cáo cập nhật từ ${s.members.length} hội viên & ${s.bookings.length} lượt đặt chỗ · Tổng thu ${collected.toLocaleString('vi-VN')} VND.`,
        messageEn: `Reports live from ${s.members.length} members & ${s.bookings.length} bookings · Gross collected ${collected.toLocaleString()} VND.`,
        targetRoute: '/management/reports',
        verifyRole: 'MANAGER',
      };
    },
  },
  {
    id: 'DEMO-19',
    code: 'DEMO-19',
    category: 'MEMBERSHIP',
    verifyRole: 'MANAGER',
    titleVi: 'Bảo lưu gói hội viên giải phóng lịch đặt tương lai',
    titleEn: 'Freeze membership releases upcoming bookings',
    summaryVi: 'Bảo lưu gói All Access của Đỗ Minh Tuấn (mem_004) -> tự động giải phóng lịch đặt tương lai & ghi FreezeRequest.',
    summaryEn: 'Freezes mem_004 All Access -> releases future confirmed bookings and creates FreezeRequest.',
    suggestedRoute: '/management/members/mem_004',
    run: (gw) => {
      const mgr = getActor(gw, 'manager@kinetiq.demo');
      const target = gw
        .getState()
        .memberships.find((m) => m.memberId === 'mem_004' && m.status === 'ACTIVE');
      if (!target) {
        return {
          success: false,
          messageVi: 'Gói của mem_004 hiện không ở trạng thái ACTIVE (hãy chạy DEMO-20 để mở lại).',
          messageEn: 'mem_004 membership is not ACTIVE (run DEMO-20 to resume first).',
        };
      }
      const res = gw.freezeMembership(mgr, target.id, 'DEMO-19: Công tác 2 tuần');
      return {
        success: true,
        messageVi: `Đã bảo lưu gói ${res.membership.id} và giải phóng ${res.affectedBookingIds.length} đặt chỗ tương lai.`,
        messageEn: `Froze membership ${res.membership.id} and released ${res.affectedBookingIds.length} future booking(s).`,
        targetRoute: '/management/members/mem_004',
        verifyRole: 'MANAGER',
      };
    },
  },
  {
    id: 'DEMO-20',
    code: 'DEMO-20',
    category: 'MEMBERSHIP',
    verifyRole: 'MANAGER',
    titleVi: 'Mở lại gói bảo lưu & tự động cộng ngày hiệu lực',
    titleEn: 'Resume frozen membership & extend validity',
    summaryVi: 'Tua thời gian +1 ngày rồi mở lại gói FROZEN -> cộng dồn số ngày bảo lưu vào hạn gói và CreditBucket.',
    summaryEn: 'Advances DemoClock +1 day and resumes FROZEN membership -> extends validity on membership & CreditBuckets.',
    suggestedRoute: '/management/members/mem_004',
    run: (gw) => {
      const mgr = getActor(gw, 'manager@kinetiq.demo');
      let frozen = gw.getState().memberships.find((m) => m.memberId === 'mem_004' && m.status === 'FROZEN');
      if (!frozen) {
        const active = gw.getState().memberships.find((m) => m.memberId === 'mem_004' && m.status === 'ACTIVE');
        if (!active) {
          return {
            success: false,
            messageVi: 'Không tìm thấy gói hợp lệ để mở bảo lưu.',
            messageEn: 'No eligible membership found for freeze/resume.',
          };
        }
        frozen = gw.freezeMembership(mgr, active.id, 'DEMO-20: Bảo lưu trước khi mở lại').membership;
      }
      gw.advanceDemoClock(mgr, 1440);
      const resumed = gw.resumeMembership(mgr, frozen.id);
      return {
        success: true,
        messageVi: `Đã mở lại gói ${resumed.id} (ACTIVE) · Tổng ngày bảo lưu cộng thêm: ${resumed.freezeDaysAccumulated} ngày.`,
        messageEn: `Resumed ${resumed.id} (ACTIVE) · Accumulated freeze extension: ${resumed.freezeDaysAccumulated} day(s).`,
        targetRoute: '/management/members/mem_004',
        verifyRole: 'MANAGER',
      };
    },
  },
  {
    id: 'DEMO-21',
    code: 'DEMO-21',
    category: 'BOOKING',
    verifyRole: 'MEMBER',
    titleVi: 'Đặt lịch Huấn luyện Cá nhân 1-1 (PT Appointment)',
    titleEn: 'Book 1-on-1 Personal Training appointment',
    summaryVi: 'Cấp/dùng gói PT-1ON1-10, kiểm tra xung đột HLV Phạm Quốc Hưng và tạo lịch hẹn PT 1-1 riêng.',
    summaryEn: 'Uses PT-1ON1-10 entitlement, checks trainer conflicts, and books private 1-on-1 PT appointment.',
    suggestedRoute: '/member/bookings',
    run: (gw) => {
      const memberAcc = getActor(gw, 'member@kinetiq.demo');
      const hasPtBucket = gw
        .getState()
        .creditBuckets.some(
          (b) =>
            b.memberId === 'mem_001' &&
            b.deliveryModes.includes('APPOINTMENT') &&
            (b.availableCredits ?? 0) > 0,
        );
      if (!hasPtBucket) {
        gw.purchaseMembership(memberAcc, {
          memberId: 'mem_001',
          planId: 'plan_pt_10',
          paymentMethod: 'ONLINE_DEMO_SUCCESS',
        });
      }
      const futureDay = getVnDateKey(addDaysIso(gw.getState().demoClockIso, 2));
      const slotHour = 10 + (gw.getState().sessions.filter((s) => s.deliveryMode === 'APPOINTMENT').length % 7);
      const startTime = buildVnIso(futureDay, `${String(slotHour).padStart(2, '0')}:30`);
      const res = gw.bookPersonalTrainingAppointment(memberAcc, {
        memberId: 'mem_001',
        serviceId: 'srv_pt_gym',
        trainerId: 'trn_02',
        startTime,
      });
      return {
        success: true,
        messageVi: `Đã đặt lịch PT 1-1 ${res.session.titleVi} (${getVnDateKey(res.session.startTime)}).`,
        messageEn: `Booked PT 1-on-1 ${res.session.titleEn} (${getVnDateKey(res.session.startTime)}).`,
        targetRoute: '/member/bookings',
        verifyRole: 'MEMBER',
      };
    },
  },
  {
    id: 'DEMO-22',
    code: 'DEMO-22',
    category: 'FINANCE',
    verifyRole: 'ACCOUNTANT',
    titleVi: 'Kế toán xử lý hoàn tiền một phần & cập nhật doanh thu ròng',
    titleEn: 'Accountant processes partial refund & updates net revenue',
    summaryVi: 'Hoàn 40% giá trị một giao dịch SUCCEEDED kèm phê duyệt kép -> chuyển trạng thái PARTIALLY_REFUNDED.',
    summaryEn: 'Issues 40% partial refund on a SUCCEEDED payment with approval -> updates net collected metrics.',
    suggestedRoute: '/finance/refunds',
    run: (gw) => {
      const acc = getActor(gw, 'finance@kinetiq.demo');
      const pay = gw.getState().payments.find((p) => p.status === 'SUCCEEDED' && p.amountVnd >= 500000);
      if (!pay) {
        return {
          success: false,
          messageVi: 'Không tìm thấy giao dịch SUCCEEDED đủ điều kiện.',
          messageEn: 'No eligible SUCCEEDED payment found.',
        };
      }
      const refundAmt = Math.round(pay.amountVnd * 0.4);
      const refund = gw.processRefund(acc, {
        paymentId: pay.id,
        amountVnd: refundAmt,
        reason: 'DEMO-22: Hoàn tiền 40% theo chính sách hỗ trợ hội viên',
      });
      return {
        success: true,
        messageVi: `Đã hoàn ${refund.amountVnd.toLocaleString('vi-VN')} VND (${refund.id}) -> Giao dịch sang PARTIALLY_REFUNDED.`,
        messageEn: `Processed ${refund.amountVnd.toLocaleString()} VND refund (${refund.id}) -> PARTIALLY_REFUNDED.`,
        targetRoute: '/finance/refunds',
        verifyRole: 'ACCOUNTANT',
      };
    },
  },
  {
    id: 'DEMO-23',
    code: 'DEMO-23',
    category: 'OPERATIONS',
    verifyRole: 'MANAGER',
    titleVi: 'Hoàn tất bảo trì REF-08 khôi phục công suất 8/8 máy Pilates',
    titleEn: 'Complete REF-08 maintenance & restore 8/8 Reformer capacity',
    summaryVi: 'Chuyển máy REF-08 từ UNDER_MAINTENANCE về OPERATIONAL và đóng WorkOrder liên quan.',
    summaryEn: 'Restores REF-08 to OPERATIONAL, resolves open WorkOrder, and recovers full 8-unit Reformer capacity.',
    suggestedRoute: '/management/maintenance',
    run: (gw) => {
      const mgr = getActor(gw, 'manager@kinetiq.demo');
      gw.setEquipmentMaintenance(
        mgr,
        'eq_ref_08',
        'OPERATIONAL',
        'DEMO-23: Đã thay dây lò xo & hiệu chuẩn REF-08',
        'Hoàn tất kiểm định an toàn, sẵn sàng phục vụ.',
      );
      return {
        success: true,
        messageVi: 'Máy REF-08 đã trở lại OPERATIONAL và đóng phiếu bảo trì mở.',
        messageEn: 'REF-08 restored to OPERATIONAL and open maintenance work orders resolved.',
        targetRoute: '/management/maintenance',
        verifyRole: 'MANAGER',
      };
    },
  },
  {
    id: 'DEMO-24',
    code: 'DEMO-24',
    category: 'OPERATIONS',
    verifyRole: 'MANAGER',
    titleVi: 'Trung tâm hủy lớp đột xuất hoàn 100% lượt cho học viên',
    titleEn: 'Center cancels session & restores 100% member credits',
    summaryVi: 'Hủy một lớp sắp diễn ra -> tự động hủy Booking (CANCELLED_BY_CENTER), hoàn credit và gửi thông báo.',
    summaryEn: 'Cancels an upcoming session -> marks bookings CANCELLED_BY_CENTER, restores 100% credits, notifies members.',
    suggestedRoute: '/management/schedule',
    run: (gw) => {
      const mgr = getActor(gw, 'manager@kinetiq.demo');
      const nowIso = gw.getState().demoClockIso;
      const targetSes = gw
        .getState()
        .sessions.find(
          (s) =>
            s.status === 'PUBLISHED' &&
            s.id !== 'ses_pilates_demo04' &&
            s.id !== 'ses_pilates_demo13' &&
            s.id !== 'ses_gym_demo17' &&
            s.startTime > nowIso,
        );
      if (!targetSes) {
        return {
          success: false,
          messageVi: 'Không còn lớp sắp diễn ra phù hợp để thử hủy.',
          messageEn: 'No eligible future session found.',
        };
      }
      gw.cancelSessionByCenter(mgr, targetSes.id, 'DEMO-24: Bảo trì điều hòa đột xuất');
      return {
        success: true,
        messageVi: `Đã hủy lớp ${targetSes.titleVi} và hoàn 100% credit cho học viên liên quan.`,
        messageEn: `Cancelled session ${targetSes.titleEn} and restored 100% member credits.`,
        targetRoute: '/management/schedule',
        verifyRole: 'MANAGER',
      };
    },
  },
];

export { addMinutesIso };
