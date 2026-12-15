import { BusinessErrorCode, Locale } from './types';

interface ErrorCopy {
  vi: string;
  en: string;
}

export const BUSINESS_ERROR_MESSAGES: Record<BusinessErrorCode, ErrorCopy> = {
  MEMBERSHIP_EXPIRED: {
    vi: 'Gói hội viên của bạn đã hết hạn tại thời điểm buổi tập diễn ra. Vui lòng gia hạn hoặc mua gói mới.',
    en: 'Your membership is expired at the session time. Please renew or purchase a new plan.',
  },
  MEMBERSHIP_FROZEN: {
    vi: 'Gói hội viên đang ở trạng thái bảo lưu. Hãy mở khóa gói trước khi đặt lịch hoặc check-in.',
    en: 'This membership is currently frozen. Please resume it before booking or checking in.',
  },
  DISCIPLINE_NOT_ALLOWED: {
    vi: 'Gói hội viên hiện tại không bao gồm bộ môn hoặc hình thức tập luyện này.',
    en: 'Your current membership plan does not cover this discipline or delivery mode.',
  },
  INSUFFICIENT_CREDITS: {
    vi: 'Số lượt tập khả dụng không đủ để giữ chỗ cho buổi tập này.',
    en: 'Insufficient available credits to reserve a spot for this session.',
  },
  MEMBER_SCHEDULE_CONFLICT: {
    vi: 'Hội viên đã có một lịch tập khác trùng thời gian với buổi tập này.',
    en: 'The member already has another confirmed booking overlapping this time interval.',
  },
  TRAINER_UNAVAILABLE: {
    vi: 'Huấn luyện viên bận lịch khác, không đủ chuyên môn bộ môn hoặc nằm ngoài khung giờ làm việc.',
    en: 'The trainer has an overlapping assignment, lacks qualification, or is outside working hours.',
  },
  RESOURCE_UNAVAILABLE: {
    vi: 'Phòng tập hoặc thiết bị yêu cầu đang bận, đã được giữ chỗ hoặc đang bảo trì trong khung giờ này.',
    en: 'The requested room or equipment is occupied, reserved, or under maintenance during this interval.',
  },
  SESSION_FULL: {
    vi: 'Lớp học đã hết chỗ khả dụng theo sức chứa phòng và thiết bị thực tế. Bạn có thể tham gia danh sách chờ.',
    en: 'This session has reached effective room and equipment capacity. You may join the waitlist.',
  },
  DUPLICATE_BOOKING: {
    vi: 'Hội viên đã đặt chỗ thành công cho buổi tập này trước đó.',
    en: 'The member already holds a confirmed booking for this session.',
  },
  OFFER_EXPIRED: {
    vi: 'Đề nghị giữ chỗ từ danh sách chờ đã quá hạn 30 phút và được chuyển cho người kế tiếp.',
    en: 'The 30-minute waitlist offer has expired and capacity has been released to the next member.',
  },
  DUPLICATE_CHECK_IN: {
    vi: 'Hội viên đang có lượt check-in hoạt động trong trung tâm và chưa check-out.',
    en: 'Member already has an active check-in visit inside the facility.',
  },
  PAYMENT_FAILED: {
    vi: 'Giao dịch thanh toán demo thất bại. Gói hội viên chưa được kích hoạt và chưa cấp lượt tập.',
    en: 'Demo payment failed. No membership was activated and no credits were issued.',
  },
  REFUND_NOT_ALLOWED: {
    vi: 'Số tiền hoàn vượt quá số tiền thực thu còn lại hoặc hóa đơn không đủ điều kiện hoàn tiền.',
    en: 'Refund exceeds remaining net collected amount or invoice is not eligible for refund.',
  },
  PERMISSION_DENIED: {
    vi: 'Tài khoản hiện tại không có quyền thực hiện thao tác hoặc truy cập dữ liệu này.',
    en: 'Your current role or scope does not have permission for this operation.',
  },
  STALE_VERSION: {
    vi: 'Dữ liệu đã được cập nhật bởi thao tác khác. Vui lòng tải lại trạng thái mới nhất.',
    en: 'Stale record version detected. Please refresh and retry.',
  },
  VALIDATION_ERROR: {
    vi: 'Thông tin nhập vào chưa hợp lệ. Vui lòng kiểm tra lại các trường bắt buộc.',
    en: 'Submitted data failed validation. Please verify required fields.',
  },
  ATTENDANCE_WINDOW_CLOSED: {
    vi: 'Chưa đến khung giờ điểm danh hợp lệ hoặc buổi tập đã chốt trạng thái vắng mặt.',
    en: 'Outside the configured attendance window for this session.',
  },
  DUPLICATE_CONTACT: {
    vi: 'Số điện thoại hoặc email này đã tồn tại trong danh sách khách hàng tiềm năng hoặc hội viên.',
    en: 'This phone number or email already matches an existing lead or member record.',
  },
  NOT_FOUND: {
    vi: 'Không tìm thấy bản ghi dữ liệu được yêu cầu.',
    en: 'Requested domain record could not be found.',
  },
};

export class KinetiqBusinessError extends Error {
  readonly code: BusinessErrorCode;
  readonly details?: Record<string, unknown>;

  constructor(
    code: BusinessErrorCode,
    customMessage?: string,
    details?: Record<string, unknown>,
  ) {
    super(customMessage ?? BUSINESS_ERROR_MESSAGES[code].vi);
    this.name = 'KinetiqBusinessError';
    this.code = code;
    this.details = details;
  }

  getLocalizedMessage(locale: Locale): string {
    return BUSINESS_ERROR_MESSAGES[this.code][locale] ?? this.message;
  }

  getLocalized(locale: Locale): string {
    return getErrorMessage(this, locale);
  }
}

export function getErrorMessage(err: unknown, locale: Locale): string {
  if (err instanceof KinetiqBusinessError) {
    return err.details && typeof err.details.overrideVi === 'string' && locale === 'vi'
      ? err.details.overrideVi
      : err.details && typeof err.details.overrideEn === 'string' && locale === 'en'
        ? err.details.overrideEn
        : err.getLocalizedMessage(locale);
  }
  if (err instanceof Error) return err.message;
  return locale === 'vi' ? 'Đã xảy ra lỗi không xác định.' : 'An unexpected error occurred.';
}
