import React, { useMemo, useRef, useState } from 'react';
import {
  Activity,
  Award,
  ChevronLeft,
  ChevronRight,
  Copy,
  CheckCircle2,
  CreditCard,
  ArrowRight,
  Printer,
  QrCode,
  Snowflake,
  Volume2,
} from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { MemberCardControlPanel } from '../../features/membership/MemberCardControlPanel';
import { AccountSecurityPage } from '../shared/AccountSecurityPage';
import {
  buildCashReceiptHtml,
  buildMemberContractHtml,
  buildVatInvoiceHtml,
  openPrintableHtmlDocument,
} from '../../shared/utils/printDocuments';
import { evaluateBookingEligibility } from '../../domains/bookings/specifications';
import { evaluateMemberIdentity } from '../../domains/membership/tierDomain';
import {
  checkScheduleConflicts,
  computeEffectiveSessionCapacity,
} from '../../domains/scheduling/conflicts';
import { KinetiqBusinessError } from '../../domains/shared/errors';
import {
  addHoursIso,
  addMinutesIso,
  buildVnIso,
  formatDisplayDate,
  formatDisplayDateTime,
  formatDisplayTime,
  formatVnd,
  getVnDateKey,
  intervalsOverlap,
  isWithinAccessWindow,
  parseMs,
} from '../../domains/shared/time';
import { serviceGateway } from '../../mocks/handlers/serviceGateway';
import { useCurrentAccount, useKinetiqStore, useLocale } from '../../shared/api/clientStore';
import { soundEngine } from '../../shared/audio/soundEngine';
import {
  formatDeliveryModes,
  formatDisciplineNames,
  formatEntitlementModel,
  formatEquipmentLabel,
  formatLedgerTxType,
  formatNotificationCategory,
  formatPaymentMethod,
  formatPlanVersionLabel,
} from '../../shared/i18n/displayFormatters';
import { translateStatus } from '../../shared/i18n/translations';
import {
  MembershipStandingBadge,
  MembershipStandingPanel,
  MembershipTierBadge,
} from '../../shared/ui/MembershipIdentityBadges';
import { FilterBar, PageHeader, SelectField } from '../../shared/ui/Controls';
import {
  Button,
  Dialog,
  EmptyState,
  ErrorState,
  Input,
  Pagination,
  SearchField,
  StatusBadge,
  Surface,
  useToastStore,
} from '../../shared/ui/Primitives';
import { SoundLocaleBar } from '../../shared/ui/SoundLocaleBar';

function useMemberContext() {
  const account = useCurrentAccount();
  const { db } = useKinetiqStore();
  const memberId = account?.memberId ?? 'mem_001';
  const member = db.members.find((m) => m.id === memberId) ?? db.members[0];
  return { account, member, memberId: member.id, db };
}

// ===========================================================================
// 1. MEMBER HOME (/member)
// ===========================================================================
export const MemberHomePage: React.FC = () => {
  const locale = useLocale();
  const navigate = useNavigate();
  const { account, member, memberId, db } = useMemberContext();
  const pushToast = useToastStore((s) => s.push);

  const nowMs = parseMs(db.demoClockIso);
  const myMemberships = db.memberships.filter((m) => m.memberId === memberId && m.status === 'ACTIVE');
  const myBuckets = db.creditBuckets.filter((b) => b.memberId === memberId);

  const upcomingBookings = db.bookings
    .filter((b) => b.memberId === memberId && b.status === 'CONFIRMED')
    .map((b) => ({ booking: b, session: db.sessions.find((s) => s.id === b.sessionId) }))
    .filter((x) => x.session && parseMs(x.session.startTime) >= nowMs)
    .sort((a, b) => parseMs(a.session!.startTime) - parseMs(b.session!.startTime));

  const pendingOffers = db.waitlistOffers.filter(
    (o) => o.memberId === memberId && o.status === 'PENDING' && parseMs(o.expiresAt) > nowMs,
  );

  const memberIdentity = useMemo(() => evaluateMemberIdentity(db, memberId), [db, memberId]);
  const myAssessments = useMemo(
    () =>
      (db.fitnessAssessments ?? [])
        .filter((a) => a.memberId === memberId)
        .sort((a, b) => parseMs(b.recordedAt) - parseMs(a.recordedAt)),
    [db.fitnessAssessments, memberId],
  );
  const attendedCount = useMemo(
    () => db.bookings.filter((b) => b.memberId === memberId && b.status === 'ATTENDED').length,
    [db.bookings, memberId],
  );
  const latestInBody = myAssessments[0] ?? null;
  const prevInBody = myAssessments[1] ?? null;

  const totalRemainingFinite = myBuckets
    .filter((b) => b.model !== 'UNLIMITED' && myMemberships.some((ms) => ms.id === b.membershipId))
    .reduce((sum, b) => sum + (b.availableCredits ?? 0), 0);
  const unlimitedDisciplineIds = Array.from(
    new Set(
      myBuckets
        .filter((b) => b.model === 'UNLIMITED' && myMemberships.some((ms) => ms.id === b.membershipId))
        .flatMap((b) => b.disciplineIds),
    ),
  );
  const hasUnlimited = unlimitedDisciplineIds.length > 0;
  const unlimitedDisciplineText = formatDisciplineNames(db, unlimitedDisciplineIds, locale);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <p className="font-mono-tabular text-xs text-[#565B64]">
            {member.memberCode} · {translateStatus(member.status, locale)}
          </p>
          <h1 className="font-display font-extrabold text-2xl sm:text-3xl text-[#17181C]">
            {locale === 'vi' ? `Xin chào, ${member.fullName}` : `Welcome back, ${member.fullName}`}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button variant="outline" onClick={() => navigate('/member/check-in')}>
            <QrCode className="w-4 h-4" />
            <span>{locale === 'vi' ? 'Thẻ QR Check-in' : 'QR Pass'}</span>
          </Button>
          <Button variant="outline" onClick={() => navigate('/member/checkout')}>
            <CreditCard className="w-4 h-4" />
            <span>{locale === 'vi' ? 'Mua gói' : 'Checkout'}</span>
          </Button>
          <Button variant="solar" onClick={() => navigate('/member/explore')}>
            <span>{locale === 'vi' ? 'Đặt lịch lớp mới' : 'Book a class'}</span>
            <ArrowRight className="w-4 h-4" />
          </Button>
        </div>
      </div>

      <MembershipStandingPanel
        memberName={member.fullName}
        memberCode={member.memberCode}
        joinedAt={member.joinedAt}
        identity={memberIdentity}
        locale={locale}
        onInspectCard={() => navigate('/member/collection')}
      />

      {/* Pending Waitlist Offers Alert */}
      {pendingOffers.map((offer) => {
        const ses = db.sessions.find((s) => s.id === offer.sessionId);
        return (
          <div
            key={offer.id}
            className="p-4 rounded-[14px] bg-[#FFF7D6] border border-[#F5B700] flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          >
            <div>
              <p className="text-xs font-bold text-[#17181C]">
                {locale === 'vi'
                  ? `Có chỗ trống từ Danh sách chờ: ${ses?.titleVi}`
                  : `Waitlist Offer Open: ${ses?.titleEn}`}
              </p>
              <p className="text-xs text-[#686D76]">
                {locale === 'vi' ? 'Hạn xác nhận đến' : 'Expires at'}:{' '}
                <span className="font-mono-tabular font-semibold text-[#17181C]">
                  {formatDisplayDateTime(offer.expiresAt, locale)}
                </span>
              </p>
            </div>
            <Button
              variant="carbon"
              size="sm"
              onClick={() => {
                try {
                  serviceGateway.acceptWaitlistOffer(account, offer.id);
                  soundEngine.play('booking.confirmed');
                  pushToast({
                    kind: 'success',
                    title: locale === 'vi' ? 'Đã xác nhận giữ chỗ thành công!' : 'Offer accepted!',
                  });
                } catch (err) {
                  soundEngine.play('action.error');
                  pushToast({
                    kind: 'error',
                    title: err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err),
                  });
                }
              }}
            >
              {locale === 'vi' ? 'Xác nhận giữ chỗ ngay' : 'Accept Waitlist Spot'}
            </Button>
          </div>
        );
      })}

      {/* 3 Core Consumer Summary Panels */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <Surface className="p-5 space-y-2">
          <p className="text-xs font-medium text-[#686D76]">
            {locale === 'vi' ? 'Gói hội viên đang hoạt động' : 'Active Memberships'}
          </p>
          <p className="font-mono-tabular text-3xl font-extrabold text-[#17181C]">
            {myMemberships.length}
          </p>
          <p className="text-xs text-[#686D76]">
            {hasUnlimited
              ? locale === 'vi'
                ? `Bao gồm quyền tập tự do không giới hạn (${unlimitedDisciplineText})`
                : `Includes unlimited open access (${unlimitedDisciplineText})`
              : locale === 'vi'
                ? 'Xem chi tiết quyền lợi từng gói'
                : 'View active plan terms'}
          </p>
          <Link to="/member/memberships" className="text-xs font-semibold text-[#17181C] underline inline-block pt-1">
            {locale === 'vi' ? 'Quản lý gói tập' : 'Manage memberships'} →
          </Link>
        </Surface>

        <Surface className="p-5 space-y-2">
          <p className="text-xs font-medium text-[#686D76]">
            {locale === 'vi' ? 'Lượt tập giới hạn khả dụng' : 'Finite Credits Available'}
          </p>
          <p className="font-mono-tabular text-3xl font-extrabold text-[#17181C]">
            {totalRemainingFinite}
          </p>
          <p className="text-xs text-[#686D76]">
            {locale === 'vi'
              ? 'Áp dụng cho Pilates Reformer / PT 1-1'
              : 'Valid across Pilates Reformer / PT buckets'}
          </p>
          <Link to="/member/memberships" className="text-xs font-semibold text-[#17181C] underline inline-block pt-1">
            {locale === 'vi' ? 'Chi tiết số dư buổi tập' : 'View session credit balance'} →
          </Link>
        </Surface>

        <Surface className="p-5 space-y-2">
          <p className="text-xs font-medium text-[#686D76]">
            {locale === 'vi' ? 'Buổi tập đã giữ chỗ sắp tới' : 'Upcoming Confirmed Bookings'}
          </p>
          <p className="font-mono-tabular text-3xl font-extrabold text-[#17181C]">
            {upcomingBookings.length}
          </p>
          <p className="text-xs text-[#686D76]">
            {upcomingBookings[0]?.session
              ? `${formatDisplayDateTime(upcomingBookings[0].session.startTime, locale)} · ${
                  locale === 'vi'
                    ? upcomingBookings[0].session.titleVi
                    : upcomingBookings[0].session.titleEn
                }`
              : locale === 'vi'
                ? 'Chưa có lịch sắp tới'
                : 'No upcoming reservation'}
          </p>
          <Link to="/member/bookings" className="text-xs font-semibold text-[#17181C] underline inline-block pt-1">
            {locale === 'vi' ? 'Xem lịch của tôi' : 'View my schedule'} →
          </Link>
        </Surface>
      </div>

      {/* Upcoming Sessions Strip */}
      <Surface className="p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display font-bold text-lg text-[#17181C]">
            {locale === 'vi' ? 'Lịch tập sắp tới của bạn' : 'Your Upcoming Sessions'}
          </h2>
          <Link to="/member/explore" className="text-xs font-semibold text-[#17181C] hover:underline">
            {locale === 'vi' ? 'Tìm thêm lớp' : 'Explore classes'} →
          </Link>
        </div>

        {upcomingBookings.length === 0 ? (
          <EmptyState
            title={locale === 'vi' ? 'Bạn chưa đặt lớp tập nào sắp tới' : 'No upcoming booked sessions'}
            action={
              <Button variant="solar" size="sm" onClick={() => navigate('/member/explore')}>
                {locale === 'vi' ? 'Khám phá lịch lớp' : 'Explore schedule'}
              </Button>
            }
          />
        ) : (
          <div className="divide-y divide-[#E9EAEE]">
            {upcomingBookings.slice(0, 5).map(({ booking, session }) => {
              if (!session) return null;
              const area = db.areas.find((a) => a.id === session.areaId);
              return (
                <div key={booking.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-[#17181C]">
                      {locale === 'vi' ? session.titleVi : session.titleEn}
                    </p>
                    <p className="font-mono-tabular text-xs text-[#686D76]">
                      {formatDisplayDateTime(session.startTime, locale)} ·{' '}
                      {locale === 'vi' ? area?.nameVi : area?.nameEn}
                      {booking.allocatedEquipmentId ? ` · ${formatEquipmentLabel(db, booking.allocatedEquipmentId, locale)}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={booking.status} locale={locale} />
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => navigate(`/member/classes/${session.id}`)}
                    >
                      {locale === 'vi' ? 'Chi tiết' : 'Details'}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Surface>

      {/* Personal InBody Fitness Progress & Training Activity */}
      <Surface className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-[#9A6700]" />
            <h2 className="font-display font-bold text-lg text-[#17181C]">
              {locale === 'vi' ? 'Chỉ số InBody & Tiến độ Tập luyện' : 'InBody Progress & Training Activity'}
            </h2>
          </div>
          <span className="font-mono-tabular text-xs font-semibold px-2.5 py-0.5 rounded-full bg-[#F0F1F3] text-[#17181C]">
            {locale === 'vi' ? `${attendedCount} buổi đã hoàn thành` : `${attendedCount} attended`}
          </span>
        </div>

        {latestInBody ? (
          <div className="space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="p-3.5 rounded-[12px] bg-[#F8F7F4] border border-[#E5E3DD]">
                <p className="text-[#565B64]">{locale === 'vi' ? 'Cân nặng' : 'Weight'}</p>
                <p className="font-mono-tabular text-xl font-extrabold text-[#17181C] mt-0.5">
                  {latestInBody.weightKg} kg
                </p>
                {prevInBody && (
                  <p className="font-mono-tabular text-[11px] text-[#15803D]">
                    {latestInBody.weightKg - prevInBody.weightKg > 0 ? '+' : ''}
                    {(latestInBody.weightKg - prevInBody.weightKg).toFixed(1)} kg
                  </p>
                )}
              </div>
              <div className="p-3.5 rounded-[12px] bg-[#F8F7F4] border border-[#E5E3DD]">
                <p className="text-[#565B64]">{locale === 'vi' ? 'Tỷ lệ mỡ' : 'Body Fat'}</p>
                <p className="font-mono-tabular text-xl font-extrabold text-[#17181C] mt-0.5">
                  {latestInBody.bodyFatPercent}%
                </p>
                {prevInBody && (
                  <p className="font-mono-tabular text-[11px] text-[#15803D]">
                    {latestInBody.bodyFatPercent - prevInBody.bodyFatPercent > 0 ? '+' : ''}
                    {(latestInBody.bodyFatPercent - prevInBody.bodyFatPercent).toFixed(1)}%
                  </p>
                )}
              </div>
              <div className="p-3.5 rounded-[12px] bg-[#F8F7F4] border border-[#E5E3DD]">
                <p className="text-[#565B64]">{locale === 'vi' ? 'Khối lượng cơ' : 'Muscle Mass'}</p>
                <p className="font-mono-tabular text-xl font-extrabold text-[#17181C] mt-0.5">
                  {latestInBody.muscleMassKg} kg
                </p>
                {prevInBody && (
                  <p className="font-mono-tabular text-[11px] text-[#15803D]">
                    {latestInBody.muscleMassKg - prevInBody.muscleMassKg > 0 ? '+' : ''}
                    {(latestInBody.muscleMassKg - prevInBody.muscleMassKg).toFixed(1)} kg
                  </p>
                )}
              </div>
              <div className="p-3.5 rounded-[12px] bg-[#F8F7F4] border border-[#E5E3DD]">
                <p className="text-[#565B64]">BMI</p>
                <p className="font-mono-tabular text-xl font-extrabold text-[#17181C] mt-0.5">
                  {latestInBody.bmi ?? '—'}
                </p>
                <p className="font-mono-tabular text-[11px] text-[#565B64]">
                  {formatDisplayDate(latestInBody.recordedAt, locale)}
                </p>
              </div>
            </div>
            <div className="p-3.5 rounded-[12px] bg-[#FFF7D6]/50 border border-[#F5B700]/30 text-xs space-y-1">
              <p className="font-bold text-[#17181C]">
                {locale === 'vi' ? 'Mục tiêu & Lộ trình HLV:' : 'Coach Goal & Plan:'}{' '}
                <span className="font-medium">{latestInBody.goalVi}</span>
              </p>
              <p className="text-[#494D56]">{latestInBody.trainingPlanNote}</p>
            </div>
          </div>
        ) : (
          <p className="text-xs text-[#686D76]">
            {locale === 'vi'
              ? 'Chưa có lượt đo InBody nào. Hãy đặt lịch tư vấn cùng HLV để được đánh giá thể lực ban đầu.'
              : 'No InBody assessment logged yet. Book a coach check-in to record your baseline.'}
          </p>
        )}
      </Surface>
    </div>
  );
};

// ===========================================================================
// 2. MEMBER EXPLORE (/member/explore)
// ===========================================================================
export const MemberExplorePage: React.FC = () => {
  const locale = useLocale();
  const navigate = useNavigate();
  const { account, memberId, db } = useMemberContext();
  const pushToast = useToastStore((s) => s.push);
  const [discFilter, setDiscFilter] = useState('ALL');
  const [dayFilter, setDayFilter] = useState('ALL');
  const [timeSlotFilter, setTimeSlotFilter] = useState<'ALL' | 'MORNING' | 'MIDDAY' | 'EVENING'>('ALL');
  const [levelFilter, setLevelFilter] = useState('ALL');
  const [onlyAvailable, setOnlyAvailable] = useState(false);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(12);
  const dayStripRef = useRef<HTMLDivElement | null>(null);

  const nowMs = parseMs(db.demoClockIso);
  const upcomingGroupSessions = useMemo(
    () =>
      db.sessions.filter(
        (s) =>
          s.status === 'PUBLISHED' &&
          s.deliveryMode === 'GROUP_CLASS' &&
          parseMs(s.startTime) > nowMs,
      ),
    [db.sessions, nowMs],
  );

  const dayChips = useMemo(() => {
    const counts = new Map<string, number>();
    upcomingGroupSessions.forEach((s) => {
      const key = getVnDateKey(s.startTime);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    });
    const weekdaysVi = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
    const weekdaysEn = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    return Array.from(counts.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(0, 14)
      .map(([dateKey, count]) => {
        const d = new Date(`${dateKey}T12:00:00+07:00`);
        const wd = locale === 'vi' ? weekdaysVi[d.getDay()] : weekdaysEn[d.getDay()];
        return {
          dateKey,
          count,
          label: `${wd} ${dateKey.slice(5).split('-').reverse().join('/')}`,
        };
      });
  }, [upcomingGroupSessions, locale]);

  const sessions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return upcomingGroupSessions
      .filter((s) => {
        if (dayFilter !== 'ALL' && getVnDateKey(s.startTime) !== dayFilter) return false;
        if (discFilter !== 'ALL' && s.disciplineId !== discFilter) return false;
        if (timeSlotFilter !== 'ALL') {
          const hm = formatDisplayTime(s.startTime);
          const hour = Number(hm.slice(0, 2));
          if (timeSlotFilter === 'MORNING' && hour >= 11) return false;
          if (timeSlotFilter === 'MIDDAY' && (hour < 11 || hour >= 16)) return false;
          if (timeSlotFilter === 'EVENING' && hour < 16) return false;
        }
        if (levelFilter !== 'ALL') {
          const srv = db.services.find((sv) => sv.id === s.serviceId);
          if (srv?.difficulty !== levelFilter) return false;
        }
        if (onlyAvailable) {
          const cap = computeEffectiveSessionCapacity(db, s);
          if (cap.remainingSpots <= 0) return false;
        }
        if (!q) return true;
        const trainer = db.trainers.find((t) => t.id === s.trainerId);
        return (
          s.titleVi.toLowerCase().includes(q) ||
          s.titleEn.toLowerCase().includes(q) ||
          (trainer?.fullName.toLowerCase().includes(q) ?? false)
        );
      })
      .sort((a, b) => parseMs(a.startTime) - parseMs(b.startTime));
  }, [upcomingGroupSessions, db, dayFilter, discFilter, timeSlotFilter, levelFilter, onlyAvailable, search]);

  const totalPages = Math.max(1, Math.ceil(sessions.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paged = sessions.slice((safePage - 1) * pageSize, safePage * pageSize);

  const handleQuickBook = (sessionId: string) => {
    try {
      const bk = serviceGateway.createBooking(account, {
        memberId,
        sessionId,
      });
      soundEngine.play('booking.confirmed');
      pushToast({
        kind: 'success',
        title: locale === 'vi' ? 'Đặt chỗ thành công!' : 'Class booked!',
        detail: bk.allocatedEquipmentId ? formatEquipmentLabel(db, bk.allocatedEquipmentId, locale) : undefined,
      });
    } catch (err) {
      soundEngine.play('action.error');
      pushToast({
        kind: 'error',
        title: err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err),
      });
    }
  };

  const handleQuickWaitlist = (sessionId: string) => {
    try {
      const wl = serviceGateway.joinWaitlist(account, memberId, sessionId);
      soundEngine.play('action.success');
      pushToast({
        kind: 'success',
        title: locale === 'vi' ? `Đã vào danh sách chờ (#${wl.position})` : `Joined waitlist (#${wl.position})`,
      });
    } catch (err) {
      soundEngine.play('action.error');
      pushToast({
        kind: 'error',
        title: err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err),
      });
    }
  };

  const activeFilters =
    (search.trim() ? 1 : 0) +
    (discFilter !== 'ALL' ? 1 : 0) +
    (dayFilter !== 'ALL' ? 1 : 0) +
    (timeSlotFilter !== 'ALL' ? 1 : 0) +
    (levelFilter !== 'ALL' ? 1 : 0) +
    (onlyAvailable ? 1 : 0);

  return (
    <div className="space-y-6">
      <PageHeader
        overline={locale === 'vi' ? 'KHÁM PHÁ LỚP TẬP' : 'EXPLORE CLASSES'}
        title={locale === 'vi' ? 'Khám phá & Đặt lịch lớp nhóm' : 'Explore & Book Group Classes'}
        subtitle={
          locale === 'vi'
            ? `${upcomingGroupSessions.length} buổi tập mở đăng ký trong hơn 5 tuần tới — đặt chỗ 1 chạm trực tiếp.`
            : `${upcomingGroupSessions.length} published upcoming classes across 5+ weeks — 1-click booking.`
        }
      />

      {/* Scrollable 14-Day Strip Quick Filter with Left/Right Scroll Controls */}
      {dayChips.length > 0 && (
        <div className="relative flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => dayStripRef.current?.scrollBy({ left: -260, behavior: 'smooth' })}
            aria-label={locale === 'vi' ? 'Cuộn dải ngày sang trái' : 'Scroll dates left'}
            className="hidden sm:inline-flex w-8 h-9 shrink-0 items-center justify-center rounded-[10px] border border-[#E2E4E8] bg-white hover:bg-[#F0F1F3] text-[#565B64] hover:text-[#17181C] cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <div
            ref={dayStripRef}
            data-explore-day-strip="true"
            className="flex-1 flex items-center gap-2 overflow-x-auto no-scrollbar pb-1"
          >
          <button
            type="button"
            aria-pressed={dayFilter === 'ALL'}
            onClick={() => {
              setDayFilter('ALL');
              setPage(1);
            }}
            className={`h-9 px-3.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 border cursor-pointer transition-colors ${
              dayFilter === 'ALL'
                ? 'bg-[#17181C] text-white border-[#17181C]'
                : 'bg-white text-[#565B64] border-[#E5E3DD] hover:text-[#17181C]'
            }`}
          >
            {locale === 'vi' ? `Tất cả (${upcomingGroupSessions.length})` : `All (${upcomingGroupSessions.length})`}
          </button>
          {dayChips.map((dc) => {
            const active = dayFilter === dc.dateKey;
            return (
              <button
                key={dc.dateKey}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setDayFilter(dc.dateKey);
                  setPage(1);
                }}
                className={`h-9 px-3.5 rounded-full text-xs font-semibold font-mono-tabular whitespace-nowrap shrink-0 border cursor-pointer transition-colors inline-flex items-center gap-1.5 ${
                  active
                    ? 'bg-[#17181C] text-white border-[#17181C]'
                    : 'bg-white text-[#565B64] border-[#E5E3DD] hover:text-[#17181C]'
                }`}
              >
                <span>{dc.label}</span>
                <span
                  className={`px-1.5 py-0.2 rounded-full text-[10px] ${
                    active ? 'bg-[#FFD43B] text-[#17181C]' : 'bg-[#F2F1ED] text-[#565B64]'
                  }`}
                >
                  {dc.count}
                </span>
              </button>
            );
          })}
          </div>
          <button
            type="button"
            onClick={() => dayStripRef.current?.scrollBy({ left: 260, behavior: 'smooth' })}
            aria-label={locale === 'vi' ? 'Cuộn dải ngày sang phải' : 'Scroll dates right'}
            className="hidden sm:inline-flex w-8 h-9 shrink-0 items-center justify-center rounded-[10px] border border-[#E2E4E8] bg-white hover:bg-[#F0F1F3] text-[#565B64] hover:text-[#17181C] cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}

      <FilterBar
        activeFilterCount={activeFilters}
        onResetFilters={() => {
          setSearch('');
          setDiscFilter('ALL');
          setDayFilter('ALL');
          setTimeSlotFilter('ALL');
          setLevelFilter('ALL');
          setOnlyAvailable(false);
          setPage(1);
        }}
        resetLabel={locale === 'vi' ? 'Đặt lại' : 'Reset'}
        resultText={locale === 'vi' ? `${sessions.length} buổi mở` : `${sessions.length} classes`}
      >
        <SearchField
          value={search}
          onChange={(val) => {
            setSearch(val);
            setPage(1);
          }}
          placeholder={locale === 'vi' ? 'Tìm lớp hoặc HLV...' : 'Search class or coach...'}
          className="flex-1 min-w-[200px]"
        />
        <SelectField
          ariaLabel={locale === 'vi' ? 'Lọc theo bộ môn' : 'Filter by discipline'}
          value={discFilter}
          onChange={(val) => {
            setDiscFilter(val);
            setPage(1);
          }}
          className="w-full sm:w-48"
          options={[
            { value: 'ALL', label: locale === 'vi' ? 'Tất cả bộ môn' : 'All disciplines' },
            ...db.disciplines
              .filter((d) => d.supportedModes.includes('GROUP_CLASS'))
              .map((d) => ({
                value: d.id,
                label: locale === 'vi' ? d.nameVi : d.nameEn,
              })),
          ]}
        />
        <SelectField
          ariaLabel={locale === 'vi' ? 'Lọc khung giờ' : 'Filter time of day'}
          value={timeSlotFilter}
          onChange={(val) => {
            setTimeSlotFilter(val as 'ALL' | 'MORNING' | 'MIDDAY' | 'EVENING');
            setPage(1);
          }}
          className="w-full sm:w-40"
          options={[
            { value: 'ALL', label: locale === 'vi' ? 'Mọi khung giờ' : 'All times' },
            { value: 'MORNING', label: locale === 'vi' ? 'Buổi sáng (<11h)' : 'Morning (<11:00)' },
            { value: 'MIDDAY', label: locale === 'vi' ? 'Buổi trưa (11–16h)' : 'Midday (11–16)' },
            { value: 'EVENING', label: locale === 'vi' ? 'Chiều tối (≥16h)' : 'Evening (≥16:00)' },
          ]}
        />
        <SelectField
          ariaLabel={locale === 'vi' ? 'Lọc trình độ' : 'Filter level'}
          value={levelFilter}
          onChange={(val) => {
            setLevelFilter(val);
            setPage(1);
          }}
          className="w-full sm:w-40"
          options={[
            { value: 'ALL', label: locale === 'vi' ? 'Mọi cấp độ' : 'All levels' },
            { value: 'BEGINNER', label: locale === 'vi' ? 'Cơ bản' : 'Beginner' },
            { value: 'INTERMEDIATE', label: locale === 'vi' ? 'Trung cấp' : 'Intermediate' },
            { value: 'ALL_LEVELS', label: locale === 'vi' ? 'Mọi trình độ' : 'All levels fit' },
          ]}
        />
        <button
          type="button"
          aria-pressed={onlyAvailable}
          onClick={() => {
            setOnlyAvailable((v) => !v);
            setPage(1);
          }}
          className={`h-10 px-3.5 rounded-[10px] border text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
            onlyAvailable
              ? 'bg-[#17181C] text-[#FFD43B] border-[#17181C]'
              : 'bg-white text-[#494D56] border-[#D8DBE2] hover:bg-[#F7F8FA]'
          }`}
        >
          {locale === 'vi' ? 'Chỉ lớp còn chỗ' : 'Open spots only'}
        </button>
      </FilterBar>

      {paged.length === 0 ? (
        <EmptyState
          title={locale === 'vi' ? 'Không tìm thấy buổi tập phù hợp' : 'No matching classes'}
          description={locale === 'vi' ? 'Thử thay đổi bộ môn, khung giờ hoặc ngày tập.' : 'Try adjusting discipline, time, or day filter.'}
        />
      ) : (
        <Surface className="p-4 space-y-2">
          <div className="divide-y divide-[#E9EAEE]">
            {paged.map((ses) => {
              const trainer = db.trainers.find((t) => t.id === ses.trainerId);
              const area = db.areas.find((a) => a.id === ses.areaId);
              const srv = db.services.find((sv) => sv.id === ses.serviceId);
              const cap = computeEffectiveSessionCapacity(db, ses);
              const evalRes = serviceGateway.checkBookingEligibility(account, memberId, ses.id);
              const alreadyBooked = db.bookings.some(
                (b) => b.memberId === memberId && b.sessionId === ses.id && b.status === 'CONFIRMED',
              );
              const diffLabel =
                srv?.difficulty === 'BEGINNER'
                  ? locale === 'vi' ? 'Cơ bản' : 'Beginner'
                  : srv?.difficulty === 'INTERMEDIATE'
                    ? locale === 'vi' ? 'Trung cấp' : 'Intermediate'
                    : locale === 'vi' ? 'Mọi trình độ' : 'All levels';

              return (
                <div key={ses.id} className="py-4 first:pt-1 flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-mono-tabular text-[11px] text-[#686D76]">
                        {formatDisplayDate(ses.startTime, locale)} · {formatDisplayTime(ses.startTime)}–
                        {formatDisplayTime(ses.endTime)} · {locale === 'vi' ? area?.nameVi : area?.nameEn}
                      </p>
                      <span className="text-[10.5px] font-semibold px-2 py-0.5 rounded bg-[#F0F1F3] text-[#494D56]">
                        {diffLabel}
                      </span>
                    </div>
                    <p className="text-base font-bold text-[#17181C]">
                      {locale === 'vi' ? ses.titleVi : ses.titleEn}
                    </p>
                    <p className="text-xs text-[#686D76]">
                      {locale === 'vi' ? 'HLV:' : 'Coach:'} {trainer?.fullName}
                    </p>
                    {!alreadyBooked && !evalRes.eligible && evalRes.reasons[0] && (
                      <p className="text-xs text-[#B42318]">
                        {locale === 'vi' ? evalRes.reasons[0].messageVi : evalRes.reasons[0].messageEn}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between md:justify-end gap-3 shrink-0">
                    <div className="text-right">
                      <p className="font-mono-tabular text-sm font-bold text-[#17181C]">
                        {cap.confirmedBookings}/{cap.effectiveCapacity}
                      </p>
                      <p className="text-[11px] text-[#686D76]">
                        {cap.remainingSpots > 0
                          ? locale === 'vi'
                            ? `Còn ${cap.remainingSpots} chỗ`
                            : `${cap.remainingSpots} open`
                          : locale === 'vi'
                            ? 'Đã đầy'
                            : 'Full'}
                      </p>
                    </div>
                    {alreadyBooked ? (
                      <Button size="sm" variant="outline" onClick={() => navigate('/member/bookings')}>
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#15803D]" />
                        <span>{locale === 'vi' ? 'Đã đặt chỗ' : 'Booked'}</span>
                      </Button>
                    ) : evalRes.eligible ? (
                      <Button size="sm" variant="solar" onClick={() => handleQuickBook(ses.id)}>
                        {locale === 'vi' ? 'Đặt chỗ ngay' : 'Book now'}
                      </Button>
                    ) : evalRes.canJoinWaitlist ? (
                      <Button size="sm" variant="carbon" onClick={() => handleQuickWaitlist(ses.id)}>
                        {locale === 'vi' ? 'Vào hàng chờ' : 'Waitlist'}
                      </Button>
                    ) : null}
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => navigate(`/member/classes/${ses.id}`)}
                    >
                      {locale === 'vi' ? 'Chi tiết' : 'Details'}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
          <Pagination
            page={safePage}
            totalPages={totalPages}
            onPageChange={setPage}
            totalItems={sessions.length}
            pageSize={pageSize}
            onPageSizeChange={(sz) => {
              setPageSize(sz);
              setPage(1);
            }}
          />
        </Surface>
      )}
    </div>
  );
};

// ===========================================================================
// 3. MEMBER CLASS DETAIL & BOOKING (/member/classes/:id)
// ===========================================================================
export const MemberClassDetailPage: React.FC = () => {
  const { id } = useParams();
  const locale = useLocale();
  const navigate = useNavigate();
  const { account, memberId, db } = useMemberContext();
  const pushToast = useToastStore((s) => s.push);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [preferredMembershipId, setPreferredMembershipId] = useState<string>('');

  const session = db.sessions.find((s) => s.id === id);
  if (!session) {
    return (
      <EmptyState
        title={locale === 'vi' ? 'Không tìm thấy buổi tập' : 'Session not found'}
        action={<Button onClick={() => navigate('/member/explore')}>Back</Button>}
      />
    );
  }

  const trainer = db.trainers.find((t) => t.id === session.trainerId);
  const area = db.areas.find((a) => a.id === session.areaId);
  const cap = computeEffectiveSessionCapacity(db, session);
  const evalRes = serviceGateway.checkBookingEligibility(
    account,
    memberId,
    session.id,
    preferredMembershipId || undefined,
  );
  const myBooking = db.bookings.find(
    (b) => b.memberId === memberId && b.sessionId === session.id && b.status === 'CONFIRMED',
  );
  const effectiveCancelHours =
    (myBooking
      ? db.memberships.find((m) => m.id === myBooking.membershipId)?.policySnapshot.cancellationDeadlineHours
      : evalRes.selectedMembership?.policySnapshot.cancellationDeadlineHours) ??
    db.settings.cancellationDeadlineHours;
  const cutoffIso = addHoursIso(session.startTime, -effectiveCancelHours);

  const handleBook = () => {
    setErrMsg(null);
    try {
      const bk = serviceGateway.createBooking(account, {
        memberId,
        sessionId: session.id,
        preferredMembershipId: evalRes.selectedMembership?.id,
      });
      soundEngine.play('booking.confirmed');
      pushToast({
        kind: 'success',
        title: locale === 'vi' ? 'Đặt chỗ thành công!' : 'Reservation confirmed!',
        detail: bk.allocatedEquipmentId ? formatEquipmentLabel(db, bk.allocatedEquipmentId, locale) : undefined,
      });
    } catch (err) {
      soundEngine.play('action.error');
      setErrMsg(err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err));
    }
  };

  const handleWaitlist = () => {
    setErrMsg(null);
    try {
      const wl = serviceGateway.joinWaitlist(account, memberId, session.id);
      pushToast({
        kind: 'success',
        title: locale === 'vi' ? `Đã vào hàng chờ (#${wl.position})` : `Joined Waitlist (#${wl.position})`,
        detail: locale === 'vi' ? 'Không trừ lượt tập.' : 'Zero credits deducted.',
      });
    } catch (err) {
      setErrMsg(err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err));
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <Link to="/member/explore" className="text-xs font-semibold text-[#686D76] hover:text-[#17181C]">
        ← {locale === 'vi' ? 'Quay lại danh sách lớp' : 'Back to classes'}
      </Link>

      <Surface className="p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <p className="font-mono-tabular text-xs text-[#686D76]">
              {formatDisplayDate(session.startTime, locale)} · {formatDisplayTime(session.startTime)}–
              {formatDisplayTime(session.endTime)}
            </p>
            <h1 className="font-display font-extrabold text-2xl text-[#17181C]">
              {locale === 'vi' ? session.titleVi : session.titleEn}
            </h1>
            <p className="text-sm text-[#686D76]">
              {locale === 'vi' ? 'Khu vực:' : 'Zone:'} {locale === 'vi' ? area?.nameVi : area?.nameEn} · HLV:{' '}
              {trainer?.fullName}
            </p>
          </div>
          <div className="text-right">
            <p className="font-mono-tabular text-2xl font-extrabold text-[#17181C]">
              {cap.confirmedBookings}/{cap.effectiveCapacity}
            </p>
            <p className="text-xs text-[#686D76]">
              {cap.operationalEquipmentCount !== null
                ? locale === 'vi'
                  ? `Theo ${cap.operationalEquipmentCount} máy đang vận hành`
                  : `Capped by ${cap.operationalEquipmentCount} operational units`
                : locale === 'vi'
                  ? 'Sức chứa hiệu dụng'
                  : 'Effective capacity'}
            </p>
          </div>
        </div>

        {/* Eligibility & Entitlement Preview */}
        <div className="p-4 rounded-[12px] bg-[#F7F8FA] border border-[#E2E4E8] space-y-2 text-xs">
          <p className="font-semibold text-[#17181C]">
            {locale === 'vi' ? 'Xem trước quyền lợi & chính sách' : 'Entitlement & Policy Preview'}
          </p>
          {evalRes.selectedMembership && evalRes.selectedBucket ? (
            <p className="text-[#17181C]">
              {locale === 'vi' ? 'Sử dụng gói:' : 'Using membership:'}{' '}
              <span className="font-semibold">
                {locale === 'vi'
                  ? evalRes.selectedMembership.planNameSnapshotVi
                  : evalRes.selectedMembership.planNameSnapshotEn}
              </span>{' '}
              ·{' '}
              {evalRes.selectedBucket.model === 'UNLIMITED'
                ? locale === 'vi'
                  ? 'Không giới hạn lượt'
                  : 'Unlimited'
                : `${evalRes.selectedBucket.availableCredits} ${
                    locale === 'vi' ? 'lượt khả dụng (giữ 1 lượt khi đặt)' : 'credits left (reserves 1)'
                  }`}
            </p>
          ) : (
            <p className="text-[#B42318]">
              {locale === 'vi'
                ? 'Không tìm thấy gói hợp lệ cho buổi tập này.'
                : 'No eligible membership bucket found.'}
            </p>
          )}
          <p className="text-[#686D76]">
            {locale === 'vi'
              ? `Hạn chót hủy miễn phí (${db.settings.cancellationDeadlineHours}h trước giờ tập): `
              : `Free cancellation cutoff (${db.settings.cancellationDeadlineHours}h prior): `}
            <span className="font-mono-tabular text-[#17181C]">
              {formatDisplayDateTime(cutoffIso, locale)}
            </span>
          </p>
          {evalRes.eligiblePairs.length > 1 && (
            <div className="pt-2 border-t border-[#E2E4E8]">
              <SelectField
                label={locale === 'vi' ? 'Chọn gói hội viên áp dụng' : 'Select Membership Bucket'}
                value={evalRes.selectedMembership?.id ?? ''}
                onChange={setPreferredMembershipId}
                options={evalRes.eligiblePairs.map(({ membership, bucket }) => ({
                  value: membership.id,
                  label: `${locale === 'vi' ? membership.planNameSnapshotVi : membership.planNameSnapshotEn} (${
                    bucket.model === 'UNLIMITED'
                      ? 'Unlimited'
                      : `${bucket.availableCredits} ${locale === 'vi' ? 'lượt' : 'credits'}`
                  })`,
                }))}
              />
            </div>
          )}
        </div>

        {errMsg && <ErrorState message={errMsg} />}

        {evalRes.reasons.length > 0 && !evalRes.eligible && (
          <div className="p-3.5 rounded-[10px] bg-[#FFF7D6] border border-[#F5B700]/40 space-y-1 text-xs text-[#17181C]">
            {evalRes.reasons.map((r, i) => (
              <p key={i}>• {locale === 'vi' ? r.messageVi : r.messageEn}</p>
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3 pt-2">
          {myBooking ? (
            <Button
              variant="outline"
              onClick={() => navigate('/member/bookings')}
            >
              <CheckCircle2 className="w-4 h-4 text-[#15803D]" />
              <span>{locale === 'vi' ? 'Bạn đã giữ chỗ lớp này · Quản lý' : 'Confirmed · Manage booking'}</span>
            </Button>
          ) : evalRes.eligible ? (
            <Button variant="solar" onClick={handleBook}>
              {locale === 'vi' ? 'Xác nhận đặt chỗ ngay' : 'Confirm Reservation'}
            </Button>
          ) : evalRes.canJoinWaitlist ? (
            <Button variant="carbon" onClick={handleWaitlist}>
              {locale === 'vi' ? 'Tham gia Danh sách chờ (0 trừ lượt)' : 'Join Waitlist (0 credits)'}
            </Button>
          ) : (
            <Button variant="outline" onClick={() => navigate('/member/memberships')}>
              {locale === 'vi' ? 'Mua hoặc gia hạn gói' : 'Purchase / Upgrade Plan'}
            </Button>
          )}
        </div>
      </Surface>
    </div>
  );
};

// ===========================================================================
// 4. MEMBER BOOKINGS (/member/bookings)
// ===========================================================================
export const MemberBookingsPage: React.FC = () => {
  const locale = useLocale();
  const { account, memberId, db } = useMemberContext();
  const pushToast = useToastStore((s) => s.push);
  const [filter, setFilter] = useState<'UPCOMING' | 'HISTORY'>('UPCOMING');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [cancelTarget, setCancelTarget] = useState<{
    bookingId: string;
    title: string;
    willRestore: boolean;
  } | null>(null);
  const [rescheduleTarget, setRescheduleTarget] = useState<{
    bookingId: string;
    currentSessionId: string;
    membershipId: string;
    disciplineId: string;
    title: string;
    startTime: string;
    willRestore: boolean;
  } | null>(null);
  const [selectedTargetSessionId, setSelectedTargetSessionId] = useState<string>('');
  const pageSize = 10;

  const nowMs = parseMs(db.demoClockIso);
  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.bookings
      .filter((b) => b.memberId === memberId)
      .map((b) => ({ booking: b, session: db.sessions.find((s) => s.id === b.sessionId) }))
      .filter((x) => {
        if (!x.session) return false;
        const tabMatch =
          filter === 'UPCOMING'
            ? x.booking.status === 'CONFIRMED' && parseMs(x.session.startTime) >= nowMs
            : x.booking.status !== 'CONFIRMED' || parseMs(x.session.startTime) < nowMs;
        if (!tabMatch) return false;
        if (!q) return true;
        return (
          x.session.titleVi.toLowerCase().includes(q) ||
          x.session.titleEn.toLowerCase().includes(q) ||
          x.booking.status.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => parseMs(b.session!.startTime) - parseMs(a.session!.startTime));
  }, [db.bookings, db.sessions, memberId, filter, nowMs, search]);

  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paged = rows.slice((safePage - 1) * pageSize, safePage * pageSize);

  const handleCancel = (bookingId: string) => {
    try {
      const res = serviceGateway.cancelBooking(account, bookingId, 'Member self-cancel');
      setCancelTarget(null);
      pushToast({
        kind: res.policyApplied === 'TIMELY_RESTORED' ? 'success' : 'warning',
        title:
          res.policyApplied === 'TIMELY_RESTORED'
            ? locale === 'vi'
              ? 'Đã hủy đúng hạn & hoàn lượt tập'
              : 'Timely cancel — credit restored'
            : locale === 'vi'
              ? 'Đã hủy trễ hạn — khấu trừ 1 lượt'
              : 'Late cancel — credit forfeited',
      });
    } catch (err) {
      pushToast({
        kind: 'error',
        title: err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err),
      });
    }
  };

  const handleReschedule = () => {
    if (!rescheduleTarget || !selectedTargetSessionId) return;
    try {
      const res = serviceGateway.rescheduleBooking(account, {
        bookingId: rescheduleTarget.bookingId,
        targetSessionId: selectedTargetSessionId,
        reason: 'Member self-reschedule',
      });
      soundEngine.play('booking.rescheduled');
      setRescheduleTarget(null);
      setSelectedTargetSessionId('');
      pushToast({
        kind: 'success',
        title:
          locale === 'vi'
            ? `Đổi lịch thành công (${res.newBooking.id.slice(0, 12)})`
            : `Rescheduled successfully (${res.newBooking.id.slice(0, 12)})`,
      });
    } catch (err) {
      soundEngine.play('action.error');
      pushToast({
        kind: 'error',
        title: err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err),
      });
    }
  };

  const rescheduleCandidates = useMemo(() => {
    if (!rescheduleTarget) return [];
    const targetMs = db.memberships.find((m) => m.id === rescheduleTarget.membershipId);
    const targetCutoffHours =
      targetMs?.policySnapshot.cancellationDeadlineHours ?? db.settings.cancellationDeadlineHours;
    return db.sessions
      .filter(
        (s) =>
          s.status === 'PUBLISHED' &&
          s.deliveryMode === 'GROUP_CLASS' &&
          s.id !== rescheduleTarget.currentSessionId &&
          s.disciplineId === rescheduleTarget.disciplineId &&
          parseMs(s.startTime) > nowMs,
      )
      .sort((a, b) => parseMs(a.startTime) - parseMs(b.startTime))
      .slice(0, 14)
      .map((s) => {
        const evalRes = evaluateBookingEligibility(
          db,
          memberId,
          s.id,
          rescheduleTarget.membershipId,
        );
        const cap = computeEffectiveSessionCapacity(db, s);
        const trainer = db.trainers.find((t) => t.id === s.trainerId);
        const area = db.areas.find((a) => a.id === s.areaId);
        const targetCutoffOk =
          nowMs <= parseMs(addHoursIso(s.startTime, -targetCutoffHours));
        return {
          session: s,
          evalRes,
          cap,
          trainerName: trainer?.fullName ?? s.trainerId,
          areaName: area ? (locale === 'vi' ? area.nameVi : area.nameEn) : s.areaId,
          targetCutoffOk,
        };
      });
  }, [db, locale, memberId, nowMs, rescheduleTarget]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="kinetiq-page-title font-display font-extrabold text-[#17181C]">
          {locale === 'vi' ? 'Lịch đặt chỗ của tôi' : 'My Bookings'}
        </h1>
        <div className="flex flex-wrap items-center gap-2">
          <SearchField
            value={search}
            onChange={(val) => {
              setSearch(val);
              setPage(1);
            }}
            placeholder={locale === 'vi' ? 'Tìm lớp...' : 'Search session...'}
            className="w-48"
          />
          <div className="inline-flex p-1 bg-[#F0F1F3] rounded-[10px]">
            <button
              type="button"
              onClick={() => {
                setFilter('UPCOMING');
                setPage(1);
              }}
              className={`h-8 px-3 rounded-[7px] text-xs font-semibold cursor-pointer ${
                filter === 'UPCOMING' ? 'bg-white text-[#17181C]' : 'text-[#686D76]'
              }`}
            >
              {locale === 'vi' ? 'Sắp tới' : 'Upcoming'}
            </button>
            <button
              type="button"
              onClick={() => {
                setFilter('HISTORY');
                setPage(1);
              }}
              className={`h-8 px-3 rounded-[7px] text-xs font-semibold cursor-pointer ${
                filter === 'HISTORY' ? 'bg-white text-[#17181C]' : 'text-[#686D76]'
              }`}
            >
              {locale === 'vi' ? 'Lịch sử' : 'History'}
            </button>
          </div>
        </div>
      </div>

      {paged.length === 0 ? (
        <EmptyState
          title={locale === 'vi' ? 'Không có đặt chỗ trong mục này' : 'No bookings in this tab'}
          description={
            locale === 'vi'
              ? 'Khám phá lịch lớp nhóm đang mở để giữ máy Reformer, Yoga hoặc Shuffle Dance.'
              : 'Browse upcoming published classes to reserve your spot.'
          }
          action={
            <Link to="/member/explore">
              <Button variant="solar" size="sm">
                <span>{locale === 'vi' ? 'Khám phá lớp tập ngay' : 'Explore classes'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Button>
            </Link>
          }
        />
      ) : (
        <Surface className="p-4 space-y-2">
          <div className="divide-y divide-[#E9EAEE]">
            {paged.map(({ booking, session }) => {
              if (!session) return null;
              const bookedMs = db.memberships.find((m) => m.id === booking.membershipId);
              const cutoffHours = bookedMs?.policySnapshot.cancellationDeadlineHours ?? db.settings.cancellationDeadlineHours;
              const cutoffMs = parseMs(addHoursIso(session.startTime, -cutoffHours));
              const willRestore = nowMs <= cutoffMs;
              return (
                <div key={booking.id} className="py-4 first:pt-1 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <StatusBadge status={booking.status} locale={locale} />
                      <span className="font-mono-tabular text-[11px] text-[#686D76]">
                        {formatDisplayDateTime(session.startTime, locale)}
                      </span>
                    </div>
                    <p className="text-sm font-bold text-[#17181C]">
                      {locale === 'vi' ? session.titleVi : session.titleEn}
                    </p>
                    {booking.allocatedEquipmentId && (
                      <p className="text-xs text-[#686D76]">
                        {locale === 'vi' ? 'Thiết bị đã giữ chỗ:' : 'Assigned Station:'}{' '}
                        <strong className="text-[#17181C]">{formatEquipmentLabel(db, booking.allocatedEquipmentId, locale)}</strong>
                      </p>
                    )}
                  </div>

                  {booking.status === 'CONFIRMED' && parseMs(session.startTime) > nowMs && (
                    <div className="flex flex-col sm:items-end gap-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        {session.deliveryMode === 'GROUP_CLASS' && (
                          <Button
                            size="sm"
                            variant="carbon"
                            disabled={!willRestore}
                            onClick={() => {
                              setRescheduleTarget({
                                bookingId: booking.id,
                                currentSessionId: session.id,
                                membershipId: booking.membershipId,
                                disciplineId: session.disciplineId,
                                title: locale === 'vi' ? session.titleVi : session.titleEn,
                                startTime: session.startTime,
                                willRestore,
                              });
                              setSelectedTargetSessionId('');
                            }}
                          >
                            {locale === 'vi' ? 'Đổi lịch' : 'Reschedule'}
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            setCancelTarget({
                              bookingId: booking.id,
                              title: locale === 'vi' ? session.titleVi : session.titleEn,
                              willRestore,
                            })
                          }
                        >
                          {locale === 'vi' ? 'Hủy đặt chỗ' : 'Cancel booking'}
                        </Button>
                      </div>
                      <span className="text-[11px] text-[#686D76]">
                        {(() => {
                          const ms = db.memberships.find((m) => m.id === booking.membershipId);
                          const cutoffH =
                            ms?.policySnapshot.cancellationDeadlineHours ??
                            db.settings.cancellationDeadlineHours;
                          return willRestore
                            ? locale === 'vi'
                              ? `Trước hạn ${cutoffH}h · Đổi lịch hoặc hủy được hoàn 100% lượt`
                              : `Before ${cutoffH}h cutoff · Reschedule or full credit restore`
                            : locale === 'vi'
                              ? `Trong ${cutoffH}h cuối · Không thể đổi lịch / Hủy sẽ trừ lượt`
                              : `Within ${cutoffH}h cutoff · Reschedule locked / Cancel forfeits`;
                        })()}
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <Pagination
            page={safePage}
            totalPages={totalPages}
            onPageChange={setPage}
            totalItems={rows.length}
            pageSize={pageSize}
          />
        </Surface>
      )}

      <Dialog
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        title={locale === 'vi' ? 'Xác nhận hủy đặt chỗ' : 'Confirm Booking Cancellation'}
        subtitle={cancelTarget?.title}
      >
        <div className="space-y-4 text-xs">
          <div
            className={`p-3.5 rounded-[10px] border ${
              cancelTarget?.willRestore
                ? 'bg-[#E8F5EB] border-[#15803D]/25 text-[#15803D]'
                : 'bg-[#FDECE9] border-[#B42318]/25 text-[#B42318]'
            }`}
          >
            {cancelTarget?.willRestore
              ? locale === 'vi'
                ? `Hủy trước hạn ${db.settings.cancellationDeadlineHours} giờ: Hệ thống sẽ hoàn lại 100% lượt đã giữ về ví gói của bạn.`
                : `Before ${db.settings.cancellationDeadlineHours}h cutoff: 100% of your reserved credit will be restored.`
              : locale === 'vi'
                ? `Đã quá mốc ${db.settings.cancellationDeadlineHours} giờ trước giờ tập: Hủy muộn sẽ khấu trừ 1 lượt theo chính sách giữ chỗ.`
                : `Within ${db.settings.cancellationDeadlineHours}h cutoff: Late cancellation forfeits 1 reserved credit per policy.`}
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setCancelTarget(null)}>
              {locale === 'vi' ? 'Giữ lại lịch' : 'Keep Booking'}
            </Button>
            <Button
              variant={cancelTarget?.willRestore ? 'carbon' : 'danger'}
              onClick={() => cancelTarget && handleCancel(cancelTarget.bookingId)}
            >
              {locale === 'vi' ? 'Xác nhận hủy' : 'Confirm Cancel'}
            </Button>
          </div>
        </div>
      </Dialog>

      <Dialog
        open={Boolean(rescheduleTarget)}
        onClose={() => {
          setRescheduleTarget(null);
          setSelectedTargetSessionId('');
        }}
        title={locale === 'vi' ? 'Đổi buổi tập giữ nguyên quyền lợi' : 'Reschedule Session (Atomic Swap)'}
        subtitle={
          rescheduleTarget
            ? `${rescheduleTarget.title} · ${formatDisplayDateTime(rescheduleTarget.startTime, locale)}`
            : undefined
        }
        maxWidthClass="max-w-3xl"
      >
        {rescheduleTarget && (() => {
          const usedMembership = db.memberships.find((m) => m.id === rescheduleTarget.membershipId);
          const usedPlan = db.plans.find((p) => p.id === usedMembership?.planId);
          const usedBucket = db.creditBuckets.find((b) => b.membershipId === rescheduleTarget.membershipId);
          return (
            <div className="space-y-4 text-xs">
              <div className="rounded-[12px] bg-[#F7F8FA] border border-[#E9EAEE] p-3.5 grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <p className="text-[11px] text-[#686D76]">{locale === 'vi' ? 'Gói áp dụng' : 'Membership'}</p>
                  <p className="font-semibold text-[#17181C]">
                    {usedPlan ? (locale === 'vi' ? usedPlan.nameVi : usedPlan.nameEn) : rescheduleTarget.membershipId}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[#686D76]">{locale === 'vi' ? 'Lượt khả dụng hiện tại' : 'Remaining credits'}</p>
                  <p className="font-mono-tabular font-bold text-[#17181C]">
                    {usedBucket
                      ? usedBucket.model === 'UNLIMITED'
                        ? locale === 'vi'
                          ? 'Không giới hạn'
                          : 'Unlimited'
                        : `${usedBucket.availableCredits ?? 0} ${locale === 'vi' ? 'khả dụng' : 'available'} (+1 ${locale === 'vi' ? 'đang giữ' : 'reserved'})`
                      : '—'}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[#686D76]">{locale === 'vi' ? 'Tác động lượt tập' : 'Credit policy'}</p>
                  <p className="font-semibold text-[#15803D]">
                    {locale === 'vi'
                      ? 'Chuyển nguyên 1 lượt · không trừ thêm (nếu lỗi giữ nguyên buổi cũ)'
                      : 'Transfers 1 reserved credit · 0 net loss (rollback safe)'}
                  </p>
                </div>
              </div>

              {rescheduleCandidates.length === 0 ? (
                <EmptyState
                  title={locale === 'vi' ? 'Không có buổi cùng bộ môn phù hợp sắp tới' : 'No upcoming alternative sessions in this discipline'}
                />
              ) : (
                <div className="space-y-2 max-h-[360px] overflow-y-auto pr-1">
                  {rescheduleCandidates.map(({ session: s, evalRes, cap, trainerName, areaName }) => {
                    const isSelected = selectedTargetSessionId === s.id;
                    const canPick = evalRes.eligible || Boolean(evalRes.activeOfferId);
                    const failReason = !canPick
                      ? evalRes.reasons[0]?.[locale === 'vi' ? 'messageVi' : 'messageEn'] ??
                        (locale === 'vi' ? 'Không đủ điều kiện' : 'Ineligible')
                      : null;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        disabled={!canPick}
                        onClick={() => setSelectedTargetSessionId(s.id)}
                        className={`w-full text-left p-3.5 rounded-[12px] border transition-colors cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed ${
                          isSelected
                            ? 'bg-[#FFF7D6] border-[#F5B700] ring-2 ring-[#FFD43B]/50'
                            : 'bg-white border-[#E9EAEE] hover:border-[#C5CAD3]'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="font-bold text-sm text-[#17181C]">
                              {locale === 'vi' ? s.titleVi : s.titleEn}
                            </p>
                            <p className="font-mono-tabular text-[11px] text-[#4C5057] mt-0.5">
                              {formatDisplayDateTime(s.startTime, locale)} · {trainerName} · {areaName}
                            </p>
                          </div>
                          <div className="text-right font-mono-tabular">
                            <span
                              className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                                evalRes.remainingSpots > 0
                                  ? 'bg-[#E8F5EB] text-[#15803D]'
                                  : evalRes.activeOfferId
                                    ? 'bg-[#FFF7D6] text-[#B45309]'
                                    : 'bg-[#FDECE9] text-[#B42318]'
                              }`}
                            >
                              {evalRes.activeOfferId
                                ? locale === 'vi'
                                  ? 'Có Offer giữ chỗ'
                                  : 'Active Hold Offer'
                                : locale === 'vi'
                                  ? `Còn ${evalRes.remainingSpots}/${cap.effectiveCapacity} chỗ`
                                  : `${evalRes.remainingSpots}/${cap.effectiveCapacity} open`}
                            </span>
                            {cap.operationalEquipmentCount !== null && (
                              <p className="text-[10px] text-[#686D76] mt-0.5">
                                {locale === 'vi' ? 'Thiết bị khả dụng' : 'Operational gear'}:{' '}
                                {cap.operationalEquipmentCount}
                              </p>
                            )}
                          </div>
                        </div>
                        {failReason && (
                          <p className="text-[11px] text-[#B42318] mt-1.5 font-medium">{failReason}</p>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-[#E9EAEE]">
                <Button
                  variant="outline"
                  onClick={() => {
                    setRescheduleTarget(null);
                    setSelectedTargetSessionId('');
                  }}
                >
                  {locale === 'vi' ? 'Đóng' : 'Cancel'}
                </Button>
                <Button
                  variant="solar"
                  disabled={!selectedTargetSessionId}
                  onClick={handleReschedule}
                >
                  {locale === 'vi' ? 'Xác nhận đổi lịch' : 'Confirm Reschedule'}
                </Button>
              </div>
            </div>
          );
        })()}
      </Dialog>
    </div>
  );
};

// ===========================================================================
// 5. MEMBER WAITLIST (/member/waitlist)
// ===========================================================================
export const MemberWaitlistPage: React.FC = () => {
  const locale = useLocale();
  const { account, memberId, db } = useMemberContext();
  const pushToast = useToastStore((s) => s.push);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const pageSize = 8;

  const entries = db.waitlistEntries.filter(
    (w) => w.memberId === memberId && (statusFilter === 'ALL' || w.status === statusFilter),
  );
  const totalPages = Math.max(1, Math.ceil(entries.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paged = entries.slice((safePage - 1) * pageSize, safePage * pageSize);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display font-extrabold text-2xl text-[#17181C]">
          {locale === 'vi' ? 'Danh sách chờ (Waitlist)' : 'My Waitlist Entries'}
        </h1>
        <SelectField
          ariaLabel={locale === 'vi' ? 'Lọc trạng thái danh sách chờ' : 'Filter waitlist status'}
          value={statusFilter}
          onChange={(val) => {
            setStatusFilter(val);
            setPage(1);
          }}
          className="w-48"
          options={[
            { value: 'ALL', label: locale === 'vi' ? 'Tất cả trạng thái' : 'All statuses' },
            { value: 'WAITING', label: 'WAITING' },
            { value: 'OFFERED', label: 'OFFERED' },
            { value: 'ACCEPTED', label: 'ACCEPTED' },
            { value: 'EXPIRED', label: 'EXPIRED' },
            { value: 'LEFT', label: 'LEFT' },
          ]}
        />
      </div>

      {paged.length === 0 ? (
        <EmptyState
          title={locale === 'vi' ? 'Bạn chưa tham gia danh sách chờ nào' : 'No matching waitlist entries'}
          description={
            locale === 'vi'
              ? 'Khi lớp đầy, bạn có thể vào danh sách chờ mà không bị khấu trừ lượt tập.'
              : 'Join full sessions without credit deduction.'
          }
          action={
            <Link to="/member/explore">
              <Button variant="solar" size="sm">
                <span>{locale === 'vi' ? 'Xem lịch lớp mở' : 'Browse classes'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Button>
            </Link>
          }
        />
      ) : (
        <Surface className="p-4 space-y-2">
          <div className="divide-y divide-[#E9EAEE]">
            {paged.map((wl) => {
              const ses = db.sessions.find((s) => s.id === wl.sessionId);
              const offer = db.waitlistOffers.find(
                (o) => o.waitlistEntryId === wl.id && o.status === 'PENDING',
              );
              return (
                <div key={wl.id} className="py-4 first:pt-1 flex flex-wrap items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <StatusBadge status={wl.status} locale={locale} />
                      <span className="font-mono-tabular text-xs text-[#686D76]">
                        #{wl.position}
                      </span>
                    </div>
                    <p className="text-sm font-bold text-[#17181C]">
                      {ses ? (locale === 'vi' ? ses.titleVi : ses.titleEn) : wl.sessionId}
                    </p>
                    {offer && (
                      <p className="text-xs font-semibold text-[#A16207]">
                        {locale === 'vi' ? 'Đang có đề nghị giữ chỗ đến:' : 'Offer valid until:'}{' '}
                        <span className="font-mono-tabular">{formatDisplayDateTime(offer.expiresAt, locale)}</span>
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    {offer && (
                      <>
                        <Button
                          size="sm"
                          variant="solar"
                          onClick={() => {
                            try {
                              serviceGateway.acceptWaitlistOffer(account, offer.id);
                              soundEngine.play('booking.confirmed');
                              pushToast({
                                kind: 'success',
                                title: locale === 'vi' ? 'Đã xác nhận giữ chỗ!' : 'Spot confirmed!',
                              });
                            } catch (err) {
                              soundEngine.play('action.error');
                              pushToast({
                                kind: 'error',
                                title: err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err),
                              });
                            }
                          }}
                        >
                          {locale === 'vi' ? 'Nhận chỗ ngay' : 'Accept Offer'}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            try {
                              serviceGateway.rejectWaitlistOffer(account, offer.id);
                              pushToast({
                                kind: 'info',
                                title:
                                  locale === 'vi'
                                    ? 'Đã từ chối đề nghị — Chuyển suất cho người kế tiếp'
                                    : 'Offer declined — Next candidate evaluated',
                              });
                            } catch (err) {
                              pushToast({
                                kind: 'error',
                                title: err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err),
                              });
                            }
                          }}
                        >
                          {locale === 'vi' ? 'Từ chối' : 'Decline'}
                        </Button>
                      </>
                    )}
                    {wl.status === 'WAITING' && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => serviceGateway.leaveWaitlist(account, wl.id)}
                      >
                        {locale === 'vi' ? 'Rời hàng chờ' : 'Leave'}
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          <Pagination
            page={safePage}
            totalPages={totalPages}
            onPageChange={setPage}
            totalItems={entries.length}
            pageSize={pageSize}
          />
        </Surface>
      )}
    </div>
  );
};

// ===========================================================================
// 6. MEMBER PT APPOINTMENTS (/member/appointments)
// ===========================================================================
export const MemberAppointmentsPage: React.FC = () => {
  const locale = useLocale();
  const { account, memberId, db } = useMemberContext();
  const pushToast = useToastStore((s) => s.push);

  const ptServices = db.services.filter((s) => s.deliveryMode === 'APPOINTMENT');
  const [serviceId, setServiceId] = useState(ptServices[0]?.id ?? 'srv_pt_gym');
  const selectedSrv = ptServices.find((s) => s.id === serviceId) ?? ptServices[0];

  const eligibleTrainers = db.trainers.filter((t) =>
    t.qualifiedDisciplineIds.includes(selectedSrv?.disciplineId ?? 'disc_pt'),
  );
  const [trainerId, setTrainerId] = useState(eligibleTrainers[0]?.id ?? 'trn_02');
  const [dateStr, setDateStr] = useState(() => getVnDateKey(db.demoClockIso));
  const [timeStr, setTimeStr] = useState('15:00');
  const [preferredMembershipId, setPreferredMembershipId] = useState('');
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [cancelPtTarget, setCancelPtTarget] = useState<{
    bookingId: string;
    title: string;
    willRestore: boolean;
  } | null>(null);
  const nowMs = parseMs(db.demoClockIso);

  const selectedDisciplineId = selectedSrv?.disciplineId ?? 'disc_pt';
  const ptMemberships = db.memberships
    .filter((m) => m.memberId === memberId && (m.status === 'ACTIVE' || m.status === 'SCHEDULED'))
    .map((m) => ({
      membership: m,
      plan: db.plans.find((p) => p.id === m.planId),
      bucket: db.creditBuckets.find(
        (b) =>
          b.membershipId === m.id &&
          b.disciplineIds.includes(selectedDisciplineId) &&
          b.deliveryModes.includes('APPOINTMENT') &&
          (b.model === 'UNLIMITED' || (b.availableCredits ?? 0) > 0),
      ),
    }))
    .filter((x) => Boolean(x.bucket));

  const effectiveMembershipId =
    ptMemberships.find((x) => x.membership.id === preferredMembershipId)?.membership.id ??
    ptMemberships[0]?.membership.id ??
    '';

  const srvDuration = selectedSrv?.durationMinutes ?? 60;
  const srvCleaningBuffer = selectedSrv?.cleaningBufferMinutes ?? 15;
  const srvReqEquip = selectedSrv?.requiresEquipmentType;
  const srvAreaId = srvReqEquip === 'PILATES_REFORMER' ? 'area_pilates' : 'area_pt';

  const candidateHms = ['07:00', '08:30', '10:00', '13:30', '15:00', '16:30', '18:00', '19:30'];
  const selectedMb = ptMemberships.find((x) => x.membership.id === effectiveMembershipId);
  const ptSlots = candidateHms.map((hm) => {
    const startIso = buildVnIso(dateStr, hm);
    const endIso = addMinutesIso(startIso, srvDuration);
    if (parseMs(startIso) <= nowMs) {
      return {
        hm,
        available: false,
        reason: locale === 'vi' ? 'Đã qua khung giờ hiện tại' : 'Past current schedule time',
      };
    }
    const conflict = checkScheduleConflicts(db, {
      disciplineId: selectedDisciplineId,
      areaId: srvAreaId,
      trainerId,
      startTime: startIso,
      endTime: endIso,
      cleaningBufferMinutes: srvCleaningBuffer,
      configuredCapacity: 1,
      requiredEquipmentType: srvReqEquip,
    });
    if (conflict.hasConflict) {
      return {
        hm,
        available: false,
        reason: conflict.conflicts[0][locale === 'vi' ? 'messageVi' : 'messageEn'],
      };
    }
    const memberOverlap = db.bookings.some((b) => {
      if (b.memberId !== memberId || b.status !== 'CONFIRMED') return false;
      const other = db.sessions.find((s) => s.id === b.sessionId);
      return other ? intervalsOverlap(startIso, endIso, other.startTime, other.endTime) : false;
    });
    if (memberOverlap) {
      return {
        hm,
        available: false,
        reason: locale === 'vi' ? 'Trùng lịch tập khác của bạn' : 'Overlaps another booking',
      };
    }
    if (selectedMb?.bucket?.accessWindow && !isWithinAccessWindow(startIso, endIso, selectedMb.bucket.accessWindow)) {
      return {
        hm,
        available: false,
        reason: locale === 'vi' ? 'Ngoài khung giờ gói tập' : 'Outside plan access window',
      };
    }
    return { hm, available: true, reason: '' };
  });

  const myPtBookings = db.bookings
    .filter((b) => b.memberId === memberId)
    .map((b) => ({ booking: b, session: db.sessions.find((s) => s.id === b.sessionId) }))
    .filter((x) => x.session?.deliveryMode === 'APPOINTMENT');

  const handleCancelPt = (bookingId: string) => {
    try {
      const res = serviceGateway.cancelBooking(account, bookingId, 'Member cancelled PT appointment');
      setCancelPtTarget(null);
      pushToast({
        kind: res.policyApplied === 'TIMELY_RESTORED' ? 'success' : 'warning',
        title:
          res.policyApplied === 'TIMELY_RESTORED'
            ? locale === 'vi'
              ? 'Đã hủy lịch PT và hoàn lại 1 lượt'
              : 'PT appointment cancelled & 1 credit restored'
            : locale === 'vi'
              ? 'Đã hủy lịch PT trễ hạn (khấu trừ 1 lượt)'
              : 'Late PT cancellation (1 credit forfeited)',
      });
    } catch (err) {
      setCancelPtTarget(null);
      pushToast({
        kind: 'error',
        title: err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err),
      });
    }
  };

  const handleBookPt = (e: React.FormEvent) => {
    e.preventDefault();
    setErrMsg(null);
    try {
      const startTime = buildVnIso(dateStr, timeStr);
      serviceGateway.bookPersonalTrainingAppointment(account, {
        memberId,
        serviceId,
        trainerId,
        startTime,
        preferredMembershipId: effectiveMembershipId || undefined,
      });
      pushToast({
        kind: 'success',
        title: locale === 'vi' ? 'Đặt lịch PT 1-1 thành công!' : '1-on-1 PT appointment booked!',
      });
    } catch (err) {
      setErrMsg(err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err));
    }
  };

  return (
    <div className="space-y-6">
      <h1 className="kinetiq-page-title font-display font-extrabold text-[#17181C]">
        {locale === 'vi' ? 'Đặt lịch Huấn luyện viên cá nhân (1-1 PT)' : '1-on-1 Personal Training'}
      </h1>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <Surface className="lg:col-span-5 p-6 space-y-4">
          <h2 className="font-display font-bold text-base text-[#17181C]">
            {locale === 'vi' ? 'Đặt buổi tập 1-1 mới' : 'Schedule New 1-on-1 Session'}
          </h2>
          {errMsg && <ErrorState message={errMsg} />}
          <form onSubmit={handleBookPt} className="space-y-3.5">
            <SelectField
              label={locale === 'vi' ? 'Dịch vụ 1-1' : 'PT Service'}
              value={serviceId}
              onChange={(nextSrvId) => {
                setServiceId(nextSrvId);
                const nextSrv = ptServices.find((s) => s.id === nextSrvId);
                const nextEligible = db.trainers.filter((t) =>
                  t.qualifiedDisciplineIds.includes(nextSrv?.disciplineId ?? 'disc_pt'),
                );
                if (nextEligible.length > 0 && !nextEligible.some((t) => t.id === trainerId)) {
                  setTrainerId(nextEligible[0].id);
                }
              }}
              options={ptServices.map((s) => ({
                value: s.id,
                label: locale === 'vi' ? s.nameVi : s.nameEn,
              }))}
            />
            <SelectField
              label={locale === 'vi' ? 'Huấn luyện viên' : 'Coach'}
              value={trainerId}
              onChange={setTrainerId}
              options={eligibleTrainers.map((t) => ({
                value: t.id,
                label: t.fullName,
              }))}
            />
            <Input
              label={locale === 'vi' ? 'Ngày hẹn PT' : 'Appointment Date'}
              type="date"
              value={dateStr}
              onChange={(e) => setDateStr(e.target.value)}
            />
            {ptMemberships.length > 0 && (
              <SelectField
                label={locale === 'vi' ? 'Gói áp dụng' : 'Membership Entitlement'}
                value={effectiveMembershipId}
                onChange={setPreferredMembershipId}
                options={ptMemberships.map(({ membership, plan, bucket }) => ({
                  value: membership.id,
                  label: `${plan ? (locale === 'vi' ? plan.nameVi : plan.nameEn) : membership.id} (${
                    bucket?.model === 'UNLIMITED'
                      ? '∞'
                      : `${bucket?.availableCredits ?? 0} ${locale === 'vi' ? 'lượt' : 'credits'}`
                  })`,
                }))}
              />
            )}
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-[#4C5057]">
                {locale === 'vi' ? 'Khung giờ khả dụng (tính theo lịch HLV & phòng)' : 'Calculated Available Slots'}
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {ptSlots.map((slot) => {
                  const selected = timeStr === slot.hm;
                  return (
                    <button
                      key={slot.hm}
                      type="button"
                      disabled={!slot.available}
                      title={slot.reason || slot.hm}
                      onClick={() => setTimeStr(slot.hm)}
                      className={`px-2.5 py-2 rounded-[10px] border text-left transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                        selected
                          ? 'bg-[#17181C] text-white border-[#17181C]'
                          : slot.available
                            ? 'bg-white text-[#17181C] border-[#D8DBE2] hover:border-[#17181C]'
                            : 'bg-[#F7F8FA] text-[#8E939D] border-[#E9EAEE]'
                      }`}
                    >
                      <p className="font-mono-tabular text-xs font-bold">{slot.hm}</p>
                      <p className="text-[10px] truncate opacity-80">
                        {slot.available
                          ? locale === 'vi'
                            ? 'Trống'
                            : 'Open'
                          : slot.reason}
                      </p>
                    </button>
                  );
                })}
              </div>
              {(() => {
                const activeSlot = ptSlots.find((s) => s.hm === timeStr);
                if (activeSlot && !activeSlot.available) {
                  return (
                    <p className="text-[11px] text-[#B42318] font-medium">
                      {timeStr}: {activeSlot.reason}
                    </p>
                  );
                }
                return null;
              })()}
            </div>
            <Button
              type="submit"
              variant="solar"
              className="w-full"
              disabled={!ptSlots.some((s) => s.hm === timeStr && s.available)}
            >
              {locale === 'vi' ? 'Xác nhận lịch hẹn 1-1' : 'Confirm Appointment'}
            </Button>
          </form>
        </Surface>

        <Surface className="lg:col-span-7 p-6 space-y-4">
          <h2 className="font-display font-bold text-base text-[#17181C]">
            {locale === 'vi' ? 'Lịch hẹn 1-1 của bạn' : 'Your Scheduled 1-on-1 Sessions'}
          </h2>
          {myPtBookings.length === 0 ? (
            <EmptyState title={locale === 'vi' ? 'Chưa có lịch hẹn 1-1' : 'No PT appointments yet'} />
          ) : (
            <div className="divide-y divide-[#E9EAEE]">
              {myPtBookings.map(({ booking, session }) => {
                const canCancel =
                  booking.status === 'CONFIRMED' &&
                  session &&
                  parseMs(session.startTime) > nowMs;
                const ptMs = db.memberships.find((m) => m.id === booking.membershipId);
                const ptCutoffHours = ptMs?.policySnapshot.cancellationDeadlineHours ?? db.settings.cancellationDeadlineHours;
                const cutoffMs = session
                  ? parseMs(addHoursIso(session.startTime, -ptCutoffHours))
                  : 0;
                const willRestore = nowMs <= cutoffMs;
                return (
                  <div key={booking.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-[#17181C]">
                        {session ? (locale === 'vi' ? session.titleVi : session.titleEn) : booking.id}
                      </p>
                      <p className="font-mono-tabular text-xs text-[#686D76]">
                        {session ? formatDisplayDateTime(session.startTime, locale) : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge status={booking.status} locale={locale} />
                      {canCancel && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            setCancelPtTarget({
                              bookingId: booking.id,
                              title: session ? (locale === 'vi' ? session.titleVi : session.titleEn) : booking.id,
                              willRestore,
                            })
                          }
                        >
                          {locale === 'vi' ? 'Hủy lịch' : 'Cancel'}
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Surface>
      </div>

      <Dialog
        open={Boolean(cancelPtTarget)}
        onClose={() => setCancelPtTarget(null)}
        title={locale === 'vi' ? 'Xác nhận hủy lịch PT 1-1' : 'Confirm PT Cancellation'}
        subtitle={cancelPtTarget?.title}
      >
        <div className="space-y-4 text-xs">
          <div
            className={`p-3.5 rounded-[10px] border ${
              cancelPtTarget?.willRestore
                ? 'bg-[#E8F5EB] border-[#15803D]/25 text-[#15803D]'
                : 'bg-[#FDECE9] border-[#B42318]/25 text-[#B42318]'
            }`}
          >
            {cancelPtTarget?.willRestore
              ? locale === 'vi'
                ? `Hủy trước hạn ${db.settings.cancellationDeadlineHours} giờ: Hệ thống sẽ hoàn lại 100% lượt PT đã giữ về ví gói của bạn.`
                : `Before ${db.settings.cancellationDeadlineHours}h cutoff: 100% of your reserved PT credit will be restored.`
              : locale === 'vi'
                ? `Đã quá mốc ${db.settings.cancellationDeadlineHours} giờ trước giờ hẹn: Hủy muộn sẽ khấu trừ 1 lượt theo chính sách giữ chỗ.`
                : `Within ${db.settings.cancellationDeadlineHours}h cutoff: Late cancellation forfeits 1 reserved credit per policy.`}
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setCancelPtTarget(null)}>
              {locale === 'vi' ? 'Giữ lại lịch' : 'Keep Appointment'}
            </Button>
            <Button
              variant={cancelPtTarget?.willRestore ? 'carbon' : 'danger'}
              onClick={() => cancelPtTarget && handleCancelPt(cancelPtTarget.bookingId)}
            >
              {locale === 'vi' ? 'Xác nhận hủy' : 'Confirm Cancel'}
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
};

// ===========================================================================
// 7 & 8. MEMBERSHIPS & BUCKET LEDGER (/member/memberships & :id)
// ===========================================================================
export const MemberMembershipsPage: React.FC = () => {
  const locale = useLocale();
  const navigate = useNavigate();
  const { account, member, memberId, db } = useMemberContext();
  const pushToast = useToastStore((s) => s.push);
  const [selectedPlanId, setSelectedPlanId] = useState(db.plans[2]?.id ?? db.plans[0]?.id ?? 'plan_pilates_8');
  const [freezeTargetId, setFreezeTargetId] = useState<string | null>(null);
  const [freezeReason, setFreezeReason] = useState('');
  const [freezeErr, setFreezeErr] = useState<string | null>(null);

  const myMemberships = db.memberships.filter((m) => m.memberId === memberId);
  const selectedPlan = db.plans.find((p) => p.id === selectedPlanId) ?? db.plans[0];
  const selectedPv = selectedPlan
    ? selectedPlan.versions.find((v) => v.id === selectedPlan.currentVersionId) ?? selectedPlan.versions[0]
    : undefined;
  const dossier = (db.memberDossiers ?? []).find((d) => d.memberId === memberId);

  const handleConfirmFreeze = (e: React.FormEvent) => {
    e.preventDefault();
    if (!freezeTargetId) return;
    setFreezeErr(null);
    try {
      const res = serviceGateway.memberSelfFreezeMembership(account, freezeTargetId, freezeReason);
      soundEngine.play('ui.toggle');
      pushToast({
        kind: 'success',
        title: locale === 'vi' ? 'Đã bảo lưu gói hội viên' : 'Membership frozen',
        detail:
          res.affectedBookingIds.length > 0
            ? locale === 'vi'
              ? `Hoàn lượt cho ${res.affectedBookingIds.length} lịch đã hủy`
              : `Credits restored for ${res.affectedBookingIds.length} bookings`
            : undefined,
      });
      setFreezeTargetId(null);
      setFreezeReason('');
    } catch (err) {
      soundEngine.play('action.error');
      setFreezeErr(err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err));
    }
  };

  const handleResume = (membershipId: string) => {
    try {
      serviceGateway.memberSelfResumeMembership(account, membershipId);
      soundEngine.play('action.success');
      pushToast({
        kind: 'success',
        title: locale === 'vi' ? 'Đã mở lại gói hội viên thành công' : 'Membership resumed',
      });
    } catch (err) {
      soundEngine.play('action.error');
      pushToast({
        kind: 'error',
        title: err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err),
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display font-extrabold text-2xl text-[#17181C]">
          {locale === 'vi' ? 'Gói hội viên, Thẻ & Mua mới' : 'My Memberships, Card & Enrollment'}
        </h1>
        <Button size="sm" variant="outline" onClick={() => navigate('/member/collection')}>
          <Award className="w-3.5 h-3.5 text-[#9A6700]" />
          <span>{locale === 'vi' ? 'Mở Card Studio 3D' : 'Open 3D Card Studio'}</span>
        </Button>
      </div>

      {/* Member Self-Service Card Control Center */}
      <MemberCardControlPanel />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-4">
          {myMemberships.length === 0 ? (
            <EmptyState title={locale === 'vi' ? 'Bạn chưa có gói hội viên nào' : 'No memberships yet'} />
          ) : (
            myMemberships.map((ms) => {
              const buckets = db.creditBuckets.filter((b) => b.membershipId === ms.id);
              const canFreeze =
                ms.status === 'ACTIVE' &&
                ms.policySnapshot.allowFreeze &&
                db.governanceConfig?.featureFlags?.memberSelfFreeze !== false;
              const canResume = ms.status === 'FROZEN';
              return (
                <Surface key={ms.id} className="p-5 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <StatusBadge status={ms.status} locale={locale} />
                        <span className="text-[11px] font-medium text-[#686D76]">
                          {formatPlanVersionLabel(db, ms.planId, ms.planVersionId, locale)}
                        </span>
                      </div>
                      <h2 className="font-display font-bold text-lg text-[#17181C] mt-1">
                        {locale === 'vi' ? ms.planNameSnapshotVi : ms.planNameSnapshotEn}
                      </h2>
                      <p className="font-mono-tabular text-xs text-[#686D76]">
                        {formatDisplayDate(ms.startsAt, locale)} → {formatDisplayDate(ms.endsAt, locale)}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {canFreeze && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setFreezeErr(null);
                            setFreezeReason('');
                            setFreezeTargetId(ms.id);
                          }}
                        >
                          <Snowflake className="w-3.5 h-3.5" />
                          <span>{locale === 'vi' ? 'Bảo lưu' : 'Freeze'}</span>
                        </Button>
                      )}
                      {canResume && (
                        <Button size="sm" variant="solar" onClick={() => handleResume(ms.id)}>
                          {locale === 'vi' ? 'Mở lại gói' : 'Resume'}
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          openPrintableHtmlDocument(
                            `Hop-dong-${member.memberCode}`,
                            buildMemberContractHtml({
                              contractCode: dossier?.contractCode ?? `HD-${ms.id.toUpperCase()}`,
                              memberName: member.fullName,
                              memberCode: member.memberCode,
                              phone: member.phone,
                              email: member.email,
                              address: member.address,
                              idCardLast4: dossier?.idCardLast4,
                              planName: ms.planNameSnapshotVi,
                              period: `${formatDisplayDate(ms.startsAt, locale)} → ${formatDisplayDate(ms.endsAt, locale)}`,
                              pricePaidVnd: ms.pricePaidSnapshotVnd,
                              parqCompleted: dossier?.parqCompleted ?? false,
                              medicalNotes: dossier?.medicalNotes,
                            }),
                            db.governanceConfig,
                          )
                        }
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>{locale === 'vi' ? 'In HĐ' : 'Print'}</span>
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => navigate(`/member/memberships/${ms.id}`)}>
                        {locale === 'vi' ? 'Sổ cái lượt' : 'Ledger'}
                      </Button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-[#E9EAEE]">
                    {buckets.map((b) => (
                      <div key={b.id} className="p-3 rounded-[10px] bg-[#F7F8FA] border border-[#E2E4E8]">
                        <p className="text-[11px] font-medium text-[#686D76]">
                          {formatEntitlementModel(b.model, locale)} · {formatDisciplineNames(db, b.disciplineIds, locale)}
                        </p>
                        <p className="font-mono-tabular text-lg font-bold text-[#17181C] mt-0.5">
                          {b.model === 'UNLIMITED'
                            ? locale === 'vi'
                              ? 'Không giới hạn'
                              : 'Unlimited'
                            : locale === 'vi'
                              ? `${b.availableCredits} / ${b.initialCredits} lượt`
                              : `${b.availableCredits} / ${b.initialCredits}`}
                        </p>
                        {b.model !== 'UNLIMITED' && (
                          <p className="text-[11px] text-[#686D76] mt-0.5">
                            {locale === 'vi'
                              ? `Đang giữ chỗ: ${b.reservedCredits} · Đã sử dụng: ${b.consumedCredits}`
                              : `Reserved: ${b.reservedCredits} · Used: ${b.consumedCredits}`}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </Surface>
              );
            })
          )}
        </div>

        {/* Dedicated Checkout Launch Card */}
        <Surface className="lg:col-span-5 p-6 space-y-4">
          <div className="flex items-center gap-2">
            <CreditCard className="w-4 h-4 text-[#17181C]" />
            <h2 className="font-display font-bold text-base text-[#17181C]">
              {locale === 'vi' ? 'Đăng ký gói tập mới' : 'Enroll in a New Plan'}
            </h2>
          </div>

          <SelectField
            label={locale === 'vi' ? 'Chọn gói muốn thanh toán' : 'Select Plan'}
            value={selectedPlanId}
            onChange={setSelectedPlanId}
            options={db.plans.filter((p) => p.isActive).map((p) => {
              const pv = p.versions.find((v) => v.id === p.currentVersionId) ?? p.versions[0];
              return {
                value: p.id,
                label: `${locale === 'vi' ? p.nameVi : p.nameEn} — ${formatVnd(pv.priceVnd, locale)} (v${pv.versionNumber})`,
              };
            })}
          />

          {selectedPv && (
            <div className="p-4 rounded-[12px] bg-[#F7F8FA] border border-[#E2E4E8] space-y-2 text-xs">
              <div className="flex items-baseline justify-between">
                <span className="text-[#686D76]">{locale === 'vi' ? 'Tổng giá trị (đã gồm VAT)' : 'Total incl. VAT'}</span>
                <span className="font-mono-tabular text-lg font-extrabold text-[#17181C]">
                  {formatVnd(selectedPv.priceVnd, locale)}
                </span>
              </div>
              <p className="text-[#686D76]">
                {locale === 'vi' ? 'Thời hạn:' : 'Duration:'}{' '}
                <strong className="text-[#17181C] font-mono-tabular">{selectedPv.durationDays} ngày</strong> ·{' '}
                {locale === 'vi' ? 'Hạn hủy:' : 'Cutoff:'}{' '}
                <strong className="text-[#17181C] font-mono-tabular">{selectedPv.policy.cancellationDeadlineHours}h</strong>
              </p>
              <div className="pt-1 space-y-1">
                {selectedPv.entitlements.map((ent) => (
                  <p key={ent.id} className="text-[#17181C]">
                    • {locale === 'vi' ? ent.labelVi : ent.labelEn}
                  </p>
                ))}
              </div>
            </div>
          )}

          <Button
            variant="solar"
            className="w-full"
            onClick={() => {
              soundEngine.play('checkout.open');
              navigate(`/member/checkout?plan=${selectedPlanId}`);
            }}
          >
            <span>{locale === 'vi' ? 'Mở Cổng Thanh Toán →' : 'Proceed to Checkout Gateway →'}</span>
          </Button>
          <p className="text-[11px] text-[#686D76]">
            {locale === 'vi'
              ? 'Hỗ trợ VietQR 24/7, Thẻ Visa/VNPAY + OTP và xác nhận biên lai tự động.'
              : 'Supports VietQR bank transfer, Visa/VNPAY with 3DS OTP, and instant wallet credit issuance.'}
          </p>
        </Surface>
      </div>

      {/* Self-Freeze Dialog */}
      <Dialog
        open={Boolean(freezeTargetId)}
        onClose={() => setFreezeTargetId(null)}
        title={locale === 'vi' ? 'Xác nhận bảo lưu gói hội viên' : 'Confirm Membership Freeze'}
        subtitle={
          locale === 'vi'
            ? 'Các lịch đặt sắp tới thuộc gói này sẽ được hủy tự động và hoàn trả lượt tập.'
            : 'Upcoming bookings under this contract will cancel automatically and restore credits.'
        }
      >
        <form onSubmit={handleConfirmFreeze} className="space-y-4 text-xs">
          {freezeErr && <ErrorState message={freezeErr} />}
          <Input
            label={locale === 'vi' ? 'Lý do bảo lưu (bắt buộc)' : 'Freeze reason (required)'}
            value={freezeReason}
            onChange={(e) => setFreezeReason(e.target.value)}
            placeholder="Ví dụ: Đi công tác 2 tuần, chấn thương nhẹ..."
            required
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setFreezeTargetId(null)}>
              {locale === 'vi' ? 'Đóng' : 'Cancel'}
            </Button>
            <Button type="submit" variant="carbon">
              {locale === 'vi' ? 'Xác nhận bảo lưu' : 'Confirm Freeze'}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
};

export const MemberMembershipDetailPage: React.FC = () => {
  const { id } = useParams();
  const locale = useLocale();
  const { db } = useMemberContext();

  const ms = db.memberships.find((m) => m.id === id);
  if (!ms) return <EmptyState title="Membership not found" />;

  const buckets = db.creditBuckets.filter((b) => b.membershipId === ms.id);
  const txs = db.entitlementTransactions.filter((t) => t.membershipId === ms.id);

  return (
    <div className="space-y-6">
      <Link to="/member/memberships" className="text-xs font-semibold text-[#686D76] hover:text-[#17181C]">
        ← {locale === 'vi' ? 'Quay lại danh sách gói' : 'Back to memberships'}
      </Link>

      <Surface className="p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <StatusBadge status={ms.status} locale={locale} />
            <h1 className="font-display font-extrabold text-2xl text-[#17181C] mt-1">
              {locale === 'vi' ? ms.planNameSnapshotVi : ms.planNameSnapshotEn}
            </h1>
            <p className="text-xs text-[#686D76]">
              {formatPlanVersionLabel(db, ms.planId, ms.planVersionId, locale)} ·{' '}
              {locale === 'vi' ? 'Đã thanh toán:' : 'Paid:'}{' '}
              <strong className="font-mono-tabular text-[#17181C]">{formatVnd(ms.pricePaidSnapshotVnd, locale)}</strong>
            </p>
          </div>
          <div className="text-xs text-[#686D76]">
            {locale === 'vi'
              ? `Hủy trước: ${ms.policySnapshot.cancellationDeadlineHours} giờ · Bảo lưu tối đa: ${ms.policySnapshot.maxFreezeDays} ngày`
              : `Cancel cutoff: ${ms.policySnapshot.cancellationDeadlineHours}h · Max freeze: ${ms.policySnapshot.maxFreezeDays} days`}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {buckets.map((b) => (
            <div key={b.id} className="p-4 rounded-[12px] bg-[#F7F8FA] border border-[#E2E4E8] space-y-1.5">
              <p className="text-xs font-bold text-[#17181C]">
                {formatEntitlementModel(b.model, locale)}
              </p>
              <p className="text-xs text-[#686D76]">
                {formatDisciplineNames(db, b.disciplineIds, locale)} ({formatDeliveryModes(b.deliveryModes, locale)})
              </p>
              {b.model === 'UNLIMITED' ? (
                <p className="text-sm font-bold text-[#15803D]">
                  {locale === 'vi' ? 'Quyền truy cập không giới hạn' : 'Unlimited Access'}
                </p>
              ) : (
                <p className="text-xs text-[#17181C] font-mono-tabular">
                  {locale === 'vi'
                    ? `Cấp ban đầu: ${b.initialCredits} · Còn lại: ${b.availableCredits} · Giữ chỗ: ${b.reservedCredits} · Đã dùng: ${b.consumedCredits} · Khấu trừ: ${b.forfeitedCredits} · Hết hạn: ${b.expiredCredits}`
                    : `Issued: ${b.initialCredits} · Available: ${b.availableCredits} · Reserved: ${b.reservedCredits} · Used: ${b.consumedCredits} · Forfeited: ${b.forfeitedCredits} · Expired: ${b.expiredCredits}`}
                </p>
              )}
            </div>
          ))}
        </div>
      </Surface>

      <Surface className="p-5 space-y-3">
        <h2 className="font-display font-bold text-base text-[#17181C]">
          {locale === 'vi' ? 'Lịch sử biến động lượt tập' : 'Credit Usage History'}
        </h2>
        {txs.length === 0 ? (
          <p className="text-xs text-[#686D76]">
            {locale === 'vi' ? 'Chưa có biến động lượt.' : 'No ledger mutations recorded.'}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E2E4E8] text-[#686D76]">
                <tr>
                  <th className="py-2 pr-3">{locale === 'vi' ? 'Thời gian' : 'Time'}</th>
                  <th className="py-2 pr-3">{locale === 'vi' ? 'Loại giao dịch' : 'Transaction'}</th>
                  <th className="py-2 pr-3">{locale === 'vi' ? 'Số lượt' : 'Credits'}</th>
                  <th className="py-2">{locale === 'vi' ? 'Ghi chú' : 'Details'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E9EAEE]">
                {txs.map((tx) => (
                  <tr key={tx.id}>
                    <td className="py-2 pr-3 font-mono-tabular">{formatDisplayDateTime(tx.createdAt, locale)}</td>
                    <td className="py-2 pr-3 font-semibold text-[#17181C]">{formatLedgerTxType(tx.type, locale)}</td>
                    <td className="py-2 pr-3 font-mono-tabular font-bold">{tx.amount}</td>
                    <td className="py-2 text-[#686D76]">{tx.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Surface>
    </div>
  );
};

// ===========================================================================
// 9. MEMBER PAYMENTS (/member/payments)
// ===========================================================================
export const MemberPaymentsPage: React.FC = () => {
  const locale = useLocale();
  const navigate = useNavigate();
  const { member, memberId, db } = useMemberContext();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const pageSize = 8;

  const invoices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.invoices
      .filter((i) => {
        if (i.memberId !== memberId) return false;
        if (statusFilter !== 'ALL' && i.status !== statusFilter) return false;
        if (!q) return true;
        return (
          i.invoiceNumber.toLowerCase().includes(q) ||
          i.descriptionVi.toLowerCase().includes(q) ||
          i.descriptionEn.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => parseMs(b.issuedAt) - parseMs(a.issuedAt));
  }, [db.invoices, memberId, search, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(invoices.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paged = invoices.slice((safePage - 1) * pageSize, safePage * pageSize);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display font-extrabold text-2xl text-[#17181C]">
          {locale === 'vi' ? 'Hóa đơn & Lịch sử thanh toán' : 'Invoices & Payments'}
        </h1>
        <Button variant="solar" size="sm" onClick={() => navigate('/member/checkout')}>
          {locale === 'vi' ? '+ Thanh toán gói mới' : '+ New Checkout'}
        </Button>
      </div>

      <div className="flex flex-wrap gap-2">
        <SearchField
          value={search}
          onChange={(val) => {
            setSearch(val);
            setPage(1);
          }}
          placeholder={locale === 'vi' ? 'Tìm mã hóa đơn, tên gói...' : 'Search invoice #, plan...'}
          className="w-60"
        />
        <SelectField
          ariaLabel={locale === 'vi' ? 'Lọc trạng thái hóa đơn' : 'Filter invoice status'}
          value={statusFilter}
          onChange={(v) => {
            setStatusFilter(v);
            setPage(1);
          }}
          className="w-48"
          options={[
            { value: 'ALL', label: locale === 'vi' ? 'Tất cả trạng thái' : 'All statuses' },
            { value: 'PAID', label: translateStatus('PAID', locale) },
            { value: 'UNPAID', label: translateStatus('UNPAID', locale) },
            { value: 'FAILED', label: translateStatus('FAILED', locale) },
            { value: 'PARTIALLY_REFUNDED', label: translateStatus('PARTIALLY_REFUNDED', locale) },
            { value: 'REFUNDED', label: translateStatus('REFUNDED', locale) },
            { value: 'VOID', label: translateStatus('VOID', locale) },
          ]}
        />
      </div>

      {paged.length === 0 ? (
        <EmptyState title={locale === 'vi' ? 'Không có hóa đơn phù hợp' : 'No matching invoices'} />
      ) : (
        <Surface className="p-4 space-y-2">
          <div className="divide-y divide-[#E9EAEE]">
            {paged.map((inv) => {
              const linkedPay = db.payments.find(
                (p) => p.invoiceId === inv.id && p.status !== 'FAILED',
              );
              const linkedVat = (db.vatInvoices ?? []).find(
                (v) => v.invoiceId === inv.id && v.status === 'ISSUED',
              );
              return (
                <div key={inv.id} className="py-4 first:pt-1 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono-tabular text-xs font-bold text-[#17181C]">
                        {inv.invoiceNumber}
                      </span>
                      <StatusBadge status={inv.status} locale={locale} />
                    </div>
                    <p className="text-sm font-medium text-[#17181C] mt-0.5">
                      {locale === 'vi' ? inv.descriptionVi : inv.descriptionEn}
                    </p>
                    <p className="font-mono-tabular text-xs text-[#686D76]">
                      {formatDisplayDateTime(inv.issuedAt, locale)}
                      {linkedPay ? ` · ${formatPaymentMethod(linkedPay.method, locale)}` : ''}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="text-right font-mono-tabular">
                      <p className="text-sm font-bold text-[#17181C]">{formatVnd(inv.amountVnd, locale)}</p>
                      {inv.refundedAmountVnd > 0 && (
                        <p className="text-xs text-[#B42318]">
                          -{formatVnd(inv.refundedAmountVnd, locale)} {locale === 'vi' ? 'đã hoàn' : 'refunded'}
                        </p>
                      )}
                    </div>
                    {(inv.status === 'PAID' || inv.status === 'PARTIALLY_REFUNDED' || inv.status === 'REFUNDED') && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            openPrintableHtmlDocument(
                              `Bien-lai-${inv.invoiceNumber}`,
                              buildCashReceiptHtml({
                                voucherNo: `PT-${inv.invoiceNumber}`,
                                issuedAt: formatDisplayDateTime(linkedPay?.createdAt ?? inv.issuedAt, 'vi'),
                                payerName: member.fullName,
                                memberCode: member.memberCode,
                                reason: inv.descriptionVi,
                                methodLabel: formatPaymentMethod(linkedPay?.method ?? 'ONLINE_DEMO_SUCCESS', 'vi'),
                                amountVnd: inv.collectedAmountVnd > 0 ? inv.collectedAmountVnd : inv.amountVnd,
                                cashierName: 'Hệ thống thanh toán KINETIQ',
                              }),
                              db.governanceConfig,
                            )
                          }
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>{locale === 'vi' ? 'Biên lai 01-TT' : 'Receipt'}</span>
                        </Button>
                        {linkedVat && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() =>
                              openPrintableHtmlDocument(
                                `HD-GTGT-${linkedVat.vatInvoiceNumber}`,
                                buildVatInvoiceHtml({
                                  serial: linkedVat.serial,
                                  invoiceNo: linkedVat.vatInvoiceNumber,
                                  issuedAt: formatDisplayDate(linkedVat.issuedAt, 'vi'),
                                  buyerCompany: linkedVat.buyerCompanyName,
                                  taxCode: linkedVat.taxCode,
                                  buyerAddress: linkedVat.buyerAddress,
                                  buyerEmail: linkedVat.buyerEmail,
                                  description: inv.descriptionVi,
                                  preTaxAmountVnd: linkedVat.preTaxAmountVnd,
                                  vatRatePercent: linkedVat.vatRatePercent,
                                  vatAmountVnd: linkedVat.vatAmountVnd,
                                  totalAmountVnd: linkedVat.totalAmountVnd,
                                }),
                                db.governanceConfig,
                              )
                            }
                          >
                            <Printer className="w-3.5 h-3.5" />
                            <span>{locale === 'vi' ? 'HĐ GTGT' : 'VAT'}</span>
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          <Pagination
            page={safePage}
            totalPages={totalPages}
            onPageChange={setPage}
            totalItems={invoices.length}
            pageSize={pageSize}
          />
        </Surface>
      )}
    </div>
  );
};

// ===========================================================================
// 10. MEMBER QR CHECK-IN PASS (/member/check-in)
// ===========================================================================
function buildDeterministicQrModules(token: string): boolean[][] {
  const N = 21;
  const grid: boolean[][] = Array.from({ length: N }, () => Array(N).fill(false));
  const reserved: boolean[][] = Array.from({ length: N }, () => Array(N).fill(false));

  const placeFinder = (row: number, col: number) => {
    for (let r = -1; r <= 7; r += 1) {
      for (let c = -1; c <= 7; c += 1) {
        const rr = row + r;
        const cc = col + c;
        if (rr < 0 || rr >= N || cc < 0 || cc >= N) continue;
        reserved[rr][cc] = true;
        if (r >= 0 && r <= 6 && c >= 0 && c <= 6) {
          const onOuter = r === 0 || r === 6 || c === 0 || c === 6;
          const onInner = r >= 2 && r <= 4 && c >= 2 && c <= 4;
          grid[rr][cc] = onOuter || onInner;
        } else {
          grid[rr][cc] = false;
        }
      }
    }
  };

  placeFinder(0, 0);
  placeFinder(0, N - 7);
  placeFinder(N - 7, 0);

  for (let i = 8; i < N - 8; i += 1) {
    reserved[6][i] = true;
    grid[6][i] = i % 2 === 0;
    reserved[i][6] = true;
    grid[i][6] = i % 2 === 0;
  }

  let seed = 2166136261;
  for (let i = 0; i < token.length; i += 1) {
    seed ^= token.charCodeAt(i);
    seed = Math.imul(seed, 16777619);
  }

  for (let r = 0; r < N; r += 1) {
    for (let c = 0; c < N; c += 1) {
      if (reserved[r][c]) continue;
      seed ^= (r * 31 + c * 17) & 0xff;
      seed = Math.imul(seed, 16777619);
      grid[r][c] = ((seed >>> 0) % 100) < 52;
    }
  }
  return grid;
}

export const MemberCheckInPassPage: React.FC = () => {
  const locale = useLocale();
  const navigate = useNavigate();
  const { member, memberId, db } = useMemberContext();
  const pushToast = useToastStore((s) => s.push);

  const memberIdentity = useMemo(() => evaluateMemberIdentity(db, memberId), [db, memberId]);
  const qrModules = useMemo(() => buildDeterministicQrModules(member.qrToken), [member.qrToken]);

  const activeVisit = db.visits.find((v) => v.memberId === memberId && v.status === 'IN_FACILITY');
  const activeZone = db.zoneAccesses.find((z) => z.memberId === memberId && z.status !== 'EXITED');
  const activeZoneArea = activeZone ? db.areas.find((a) => a.id === activeZone.areaId) : null;
  const recentVisits = db.visits.filter((v) => v.memberId === memberId).slice(0, 8);

  const handleCopyToken = async () => {
    try {
      await navigator.clipboard.writeText(member.qrToken);
      soundEngine.play('action.success');
      pushToast({
        kind: 'success',
        title: locale === 'vi' ? 'Đã sao chép mã QR' : 'QR token copied',
        detail: member.qrToken,
      });
    } catch {
      pushToast({
        kind: 'info',
        title: member.qrToken,
        detail: locale === 'vi' ? 'Sao chép thủ công mã ở trên để kiểm tra tại quầy.' : 'Copy token manually for front-desk check-in.',
      });
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        overline={locale === 'vi' ? 'ĐỊNH DANH CỔNG RA VÀO' : 'ACCESS CREDENTIAL'}
        title={locale === 'vi' ? 'Thẻ QR Check-in Hội viên' : 'Digital QR Membership Pass'}
        subtitle={
          locale === 'vi'
            ? 'Xuất trình mã QR hoặc thẻ kim loại định danh tại quầy Lễ tân để check-in không trừ lượt lớp nhóm.'
            : 'Present this QR pass or metallic card serial at Reception for facility entry without consuming class credits.'
        }
        actions={
          <Button variant="carbon" size="sm" onClick={() => navigate('/member/collection')}>
            <Award className="w-4 h-4 text-[#FFD43B]" />
            <span>{locale === 'vi' ? 'Mở Card Studio 360°' : 'Open 360° Card Studio'}</span>
          </Button>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Dark Carbon Contrast High-Density QR Pass */}
        <div className="lg:col-span-7 rounded-[22px] bg-[#14161B] text-white p-6 sm:p-8 border border-[#282C36] shadow-xl space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-2">
              <p className="font-mono-tabular text-[11px] uppercase tracking-[0.18em] text-[#FFD43B]">
                KINETIQ ACCESS PASS
              </p>
              <h2 className="font-display font-extrabold text-2xl sm:text-3xl">{member.fullName}</h2>
              <div className="flex flex-wrap items-center gap-2">
                <MembershipTierBadge tierCode={memberIdentity.effectiveTier?.code ?? null} locale={locale} />
                <MembershipStandingBadge standing={memberIdentity.standing} locale={locale} />
              </div>
            </div>
            <span
              className={`px-3 py-1 rounded-full text-xs font-mono-tabular font-bold shrink-0 ${
                activeVisit ? 'bg-[#FFD43B] text-[#17181C]' : 'bg-[#252832] text-[#E5E7EB]'
              }`}
            >
              {activeVisit
                ? locale === 'vi'
                  ? 'ĐANG TRONG TRUNG TÂM'
                  : 'IN FACILITY'
                : locale === 'vi'
                  ? 'SẴN SÀNG CHECK-IN'
                  : 'READY'}
            </span>
          </div>

          <div className="bg-white rounded-[16px] p-5 sm:p-6 flex flex-col sm:flex-row items-center gap-6 text-[#17181C]">
            {/* High-density 21x21 Deterministic QR Matrix SVG */}
            <svg
              viewBox="-1 -1 23 23"
              data-qr-matrix="21x21"
              className="w-40 h-40 sm:w-44 sm:h-44 shrink-0 rounded-[8px] border border-[#E5E3DD] bg-white p-1.5"
              role="img"
              aria-label={`QR ${member.qrToken}`}
            >
              <rect x="-1" y="-1" width="23" height="23" fill="#FFFFFF" />
              {qrModules.map((row, r) =>
                row.map((on, c) =>
                  on ? <rect key={`${r}-${c}`} x={c} y={r} width={0.96} height={0.96} rx={0.12} fill="#14161B" /> : null,
                ),
              )}
              <rect x="8.6" y="8.6" width="3.8" height="3.8" rx="0.6" fill="#FFFFFF" />
              <rect x="9.1" y="9.1" width="2.8" height="2.8" rx="0.4" fill="#FFD43B" />
            </svg>

            <div className="space-y-3 text-center sm:text-left min-w-0 flex-1">
              <div>
                <p className="text-xs font-medium text-[#565B64]">
                  {locale === 'vi' ? 'Mã định danh quét tại quầy Lễ tân' : 'Front-Desk Verification Token'}
                </p>
                <p className="font-mono-tabular text-2xl font-extrabold tracking-tight text-[#17181C] mt-0.5 break-all">
                  {member.qrToken}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                <Button size="sm" variant="outline" onClick={handleCopyToken}>
                  <Copy className="w-3.5 h-3.5" />
                  <span>{locale === 'vi' ? 'Sao chép mã QR' : 'Copy QR Token'}</span>
                </Button>
                <span className="font-mono-tabular text-[11px] text-[#565B64] px-2.5 py-1 rounded bg-[#F2F1ED]">
                  {member.memberCode}
                </span>
              </div>
              <p className="text-xs text-[#565B64] leading-relaxed">
                {locale === 'vi'
                  ? 'Xuất trình mã QR tại quầy Lễ tân khi đến trung tâm. Check-in vào cổng ghi nhận hiện diện và không tự động trừ lượt lớp nhóm.'
                  : 'Note: Deterministic simulated access token for front-desk verification. Facility entry never deducts group class credits.'}
              </p>
            </div>
          </div>
        </div>

        {/* Right Status & History Column */}
        <div className="lg:col-span-5 space-y-5">
          <Surface className="p-5 space-y-3">
            <h3 className="font-display font-bold text-sm text-[#17181C]">
              {locale === 'vi' ? 'Trạng thái hiện diện thực tế' : 'Live Facility Presence'}
            </h3>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-[10px] bg-[#F8F7F4] border border-[#E5E3DD]">
                <p className="text-[#565B64]">{locale === 'vi' ? 'Cổng chính' : 'Main Gate'}</p>
                <p className="font-bold text-[#17181C] mt-0.5">
                  {activeVisit ? (locale === 'vi' ? 'Đã check-in' : 'Checked In') : locale === 'vi' ? 'Chưa vào' : 'Outside'}
                </p>
              </div>
              <div className="p-3 rounded-[10px] bg-[#F8F7F4] border border-[#E5E3DD]">
                <p className="text-[#565B64]">{locale === 'vi' ? 'Phân khu' : 'Active Zone'}</p>
                <p className="font-bold text-[#17181C] mt-0.5 truncate">
                  {activeZoneArea ? (locale === 'vi' ? activeZoneArea.nameVi : activeZoneArea.nameEn) : '—'}
                </p>
              </div>
            </div>
            {memberIdentity.activeCard && (
              <div className="pt-2 border-t border-[#ECEAE4] flex items-center justify-between text-xs">
                <span className="text-[#565B64]">{locale === 'vi' ? 'Serial thẻ 3D:' : '3D Card Serial:'}</span>
                <span className="font-mono-tabular font-bold text-[#17181C]">
                  {memberIdentity.activeCard.cardNumber}
                </span>
              </div>
            )}
          </Surface>

          <Surface className="p-5 space-y-3">
            <h3 className="font-display font-bold text-sm text-[#17181C]">
              {locale === 'vi' ? 'Lịch sử ra/vào gần đây' : 'Recent Facility Visits'}
            </h3>
            {recentVisits.length === 0 ? (
              <EmptyState
                title={locale === 'vi' ? 'Chưa có lượt check-in' : 'No visits yet'}
                description={locale === 'vi' ? 'Các lần quét QR tại quầy Lễ tân sẽ hiển thị tại đây.' : 'Your front-desk check-ins will appear here.'}
              />
            ) : (
              <div className="divide-y divide-[#ECEAE4]">
                {recentVisits.map((v) => (
                  <div key={v.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono-tabular text-[#17181C]">
                      {formatDisplayDateTime(v.checkedInAt, locale)}
                    </span>
                    <StatusBadge status={v.status} locale={locale} />
                  </div>
                ))}
              </div>
            )}
          </Surface>
        </div>
      </div>
    </div>
  );
};

// ===========================================================================
// 11, 12, 13. NOTIFICATIONS, PROFILE & SETTINGS
// ===========================================================================
export const MemberNotificationsPage: React.FC = () => {
  const locale = useLocale();
  const navigate = useNavigate();
  const { account, db } = useMemberContext();
  const [readFilter, setReadFilter] = useState<'ALL' | 'UNREAD'>('ALL');
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const list = db.notifications.filter(
    (n) =>
      (n.recipientActorId === account?.id || n.recipientActorId === 'ALL') &&
      (readFilter === 'ALL' || !n.isRead),
  );
  const totalPages = Math.max(1, Math.ceil(list.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paged = list.slice((safePage - 1) * pageSize, safePage * pageSize);

  return (
    <div className="max-w-5xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display font-extrabold text-2xl text-[#17181C]">
          {locale === 'vi' ? 'Thông báo của bạn' : 'Notifications'}
        </h1>
        <div className="flex items-center gap-2">
          <SelectField
            ariaLabel={locale === 'vi' ? 'Lọc thông báo' : 'Filter notifications'}
            value={readFilter}
            onChange={(v) => {
              setReadFilter(v as 'ALL' | 'UNREAD');
              setPage(1);
            }}
            className="w-40"
            options={[
              { value: 'ALL', label: locale === 'vi' ? 'Tất cả' : 'All' },
              { value: 'UNREAD', label: locale === 'vi' ? 'Chưa đọc' : 'Unread' },
            ]}
          />
          <Button
            size="sm"
            variant="outline"
            onClick={() => serviceGateway.markAllNotificationsRead(account)}
          >
            {locale === 'vi' ? 'Đánh dấu đã đọc hết' : 'Mark all read'}
          </Button>
        </div>
      </div>
      <Surface className="p-4 space-y-2">
        {paged.length === 0 ? (
          <div className="p-6 text-sm text-[#686D76]">
            {locale === 'vi' ? 'Chưa có thông báo mới.' : 'No notifications yet.'}
          </div>
        ) : (
          <div className="divide-y divide-[#E9EAEE]">
            {paged.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => {
                  serviceGateway.markNotificationRead(account, n.id);
                  if (n.linkTo && n.linkTo.startsWith('/member')) {
                    navigate(n.linkTo);
                  }
                }}
                className={`w-full text-left py-4 px-3 cursor-pointer rounded-[8px] transition-colors hover:bg-[#F7F8FA] ${!n.isRead ? 'bg-[#FFF7D6]/40' : ''}`}
              >
                <div className="flex items-center justify-between text-[11px] font-mono-tabular text-[#565B64]">
                  <span>{formatNotificationCategory(n.category, locale)}</span>
                  <span>{formatDisplayDateTime(n.createdAt, locale)}</span>
                </div>
                <p className="text-sm font-semibold text-[#17181C] mt-1">
                  {locale === 'vi' ? n.titleVi : n.titleEn}
                </p>
                <p className="text-xs text-[#565B64] mt-0.5">
                  {locale === 'vi' ? n.bodyVi : n.bodyEn}
                </p>
              </button>
            ))}
          </div>
        )}
        <Pagination
          page={safePage}
          totalPages={totalPages}
          onPageChange={setPage}
          totalItems={list.length}
          pageSize={pageSize}
        />
      </Surface>
    </div>
  );
};

export const MemberProfilePage: React.FC = () => {
  const locale = useLocale();
  return (
    <AccountSecurityPage
      extraFooter={
        <div className="pt-1">
          <Link to="/member/settings" className="text-xs font-semibold text-[#17181C] underline">
            {locale === 'vi' ? 'Cài đặt ngôn ngữ & âm thanh' : 'Language & Sound Preferences'} →
          </Link>
        </div>
      }
    />
  );
};

export const MemberSettingsPage: React.FC = () => {
  const locale = useLocale();
  const [vol, setVol] = useState(soundEngine.getPrefs().volume);

  return (
    <div className="max-w-4xl space-y-6">
      <h1 className="font-display font-extrabold text-2xl text-[#17181C]">
        {locale === 'vi' ? 'Cài đặt trải nghiệm & Âm thanh' : 'Portal Preferences & Audio'}
      </h1>
      <Surface className="p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-[#17181C]">
              {locale === 'vi' ? 'Ngôn ngữ & Âm thanh phản hồi' : 'Language & Tactile Sound'}
            </p>
            <p className="text-xs text-[#565B64]">
              {locale === 'vi'
                ? 'Chuyển đổi nhanh Tiếng Việt / English và âm thanh tác vụ Web Audio khuếch đại rõ nét.'
                : 'Toggle Vietnamese / English copy and amplified Web Audio task cues.'}
            </p>
          </div>
          <SoundLocaleBar />
        </div>

        <div className="space-y-2 pt-3 border-t border-[#E9EAEE]">
          <div className="flex items-center justify-between">
            <label htmlFor="member-sound-volume" className="text-xs font-medium text-[#17181C]">
              {locale === 'vi' ? 'Âm lượng hiệu ứng' : 'Feedback Volume'}:{' '}
              <span className="font-mono-tabular font-bold">{Math.round(vol * 100)}%</span>
            </label>
            <Button size="sm" variant="solar" onClick={() => soundEngine.playTestSequence()}>
              <Volume2 className="w-3.5 h-3.5" />
              <span>{locale === 'vi' ? 'Phát chuỗi âm thanh mẫu' : 'Play Sound Test'}</span>
            </Button>
          </div>
          <input
            id="member-sound-volume"
            aria-label={locale === 'vi' ? 'Âm lượng hiệu ứng' : 'Feedback Volume'}
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={vol}
            onChange={(e) => {
              const v = Number(e.target.value);
              setVol(v);
              soundEngine.setVolume(v);
            }}
            onMouseUp={() => soundEngine.play('action.success')}
            onTouchEnd={() => soundEngine.play('action.success')}
            className="w-full accent-[#17181C]"
          />
        </div>

        <div className="pt-3 border-t border-[#E9EAEE] space-y-2">
          <p className="text-xs font-semibold text-[#17181C]">
            {locale === 'vi' ? 'Kiểm tra từng âm thanh nghiệp vụ:' : 'Preview Individual Operational Cues:'}
          </p>
          <div className="flex flex-wrap gap-2">
            {(
              [
                ['ui.tap', 'Tap'],
                ['booking.confirmed', 'Booking OK'],
                ['checkout.open', 'Checkout'],
                ['payment.success', 'Payment OK'],
                ['scanner.valid', 'QR Valid'],
                ['action.error', 'Alert / Error'],
              ] as const
            ).map(([cue, label]) => (
              <Button key={cue} size="sm" variant="outline" silent onClick={() => soundEngine.play(cue)}>
                {label}
              </Button>
            ))}
          </div>
        </div>
      </Surface>
    </div>
  );
};
