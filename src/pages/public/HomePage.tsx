import React, { useMemo, useState } from 'react';
import { ArrowRight, ChevronDown, Clock, MapPin, ShieldCheck } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { computeEffectiveSessionCapacity } from '../../domains/scheduling/conflicts';
import { formatDisplayDate, formatDisplayTime, formatVnd, parseMs } from '../../domains/shared/time';
import { TrialForm } from '../../features/trial-registration/TrialForm';
import { useCurrentAccount, useKinetiqStore, useLocale } from '../../shared/api/clientStore';
import { LiveClockBadge } from '../../shared/ui/LiveClockBadge';
import { MediaFrame } from '../../shared/ui/MediaFrame';
import { Button, StatusBadge } from '../../shared/ui/Primitives';
import { TrainerAvatar } from '../../shared/ui/TrainerAvatar';

export const HomePage: React.FC = () => {
  const locale = useLocale();
  const currentAccount = useCurrentAccount();
  const { db } = useKinetiqStore();
  const navigate = useNavigate();

  const [selectedDiscSlug, setSelectedDiscSlug] = useState<string>(db.disciplines[0]?.id ?? 'disc_gym');
  const [classFilterDisc, setClassFilterDisc] = useState<string>('ALL');
  const [selectedZoneId, setSelectedZoneId] = useState<string>(db.areas[0]?.id ?? 'area_gym');
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);

  const activeDiscipline = db.disciplines.find((d) => d.id === selectedDiscSlug) ?? db.disciplines[0];
  const activeZone = db.areas.find((a) => a.id === selectedZoneId) ?? db.areas[0];

  const upcomingSessions = useMemo(() => {
    const nowMs = parseMs(db.demoClockIso);
    return db.sessions
      .filter((s) => {
        if (s.status !== 'PUBLISHED' || s.deliveryMode !== 'GROUP_CLASS') return false;
        if (parseMs(s.startTime) <= nowMs) return false;
        if (classFilterDisc !== 'ALL' && s.disciplineId !== classFilterDisc) return false;
        return true;
      })
      .sort((a, b) => parseMs(a.startTime) - parseMs(b.startTime))
      .slice(0, 6);
  }, [db.sessions, db.demoClockIso, classFilterDisc]);

  const operationalReformers = db.equipment.filter(
    (e) => e.equipmentType === 'PILATES_REFORMER' && e.technicalStatus === 'OPERATIONAL',
  ).length;
  const totalReformers = db.equipment.filter((e) => e.equipmentType === 'PILATES_REFORMER').length;

  const faqs = [
    {
      qVi: 'Chính sách hủy lớp và hoàn lượt hoạt động như thế nào?',
      qEn: 'How do class cancellation deadlines and credit restoration work?',
      aVi: `Hội viên hủy chỗ trước giờ bắt đầu tối thiểu ${db.settings.cancellationDeadlineHours} giờ được hoàn lại toàn bộ lượt đặt trước. Hủy trễ hơn mốc ${db.settings.cancellationDeadlineHours} giờ sẽ áp dụng khấu trừ 1 lượt theo quy định giữ chỗ công bằng.`,
      aEn: `Cancellations made at least ${db.settings.cancellationDeadlineHours} hours prior to start automatically restore your reserved credit. Late cancellations within ${db.settings.cancellationDeadlineHours} hours forfeit 1 credit.`,
    },
    {
      qVi: 'Danh sách chờ (Waitlist) có trừ lượt tập khi đăng ký không?',
      qEn: 'Does joining the waitlist deduct a training credit immediately?',
      aVi: `Không. Tham gia hàng chờ không khấu trừ lượt. Khi có học viên hủy lịch, hệ thống gửi đề nghị giữ chỗ trong ${db.settings.waitlistOfferDurationMinutes} phút để bạn xác nhận.`,
      aEn: `No. Joining a waitlist consumes zero credits. When a spot opens, an offer holds the seat for ${db.settings.waitlistOfferDurationMinutes} minutes for you to confirm.`,
    },
    {
      qVi: 'Tại sao lớp Pilates Reformer có lúc hiển thị tối đa 7/8 chỗ?',
      qEn: 'Why does Pilates Reformer occasionally show 7/8 effective capacity?',
      aVi: 'Sức chứa lớp Reformer được tính trực tiếp từ số máy đang đạt trạng thái Vận hành tốt trong khung giờ đó. Khi một máy bảo trì, hệ thống tự động khóa ghế thứ 8 để không bao giờ nhận quá số máy thực tế.',
      aEn: 'Reformer capacity is dynamically computed from operational machines in that time window. If one unit is under maintenance, effective capacity automatically caps at 7.',
    },
    {
      qVi: 'Check-in tại quầy lễ tân có tự động trừ lượt lớp nhóm không?',
      qEn: 'Does reception facility check-in deduct a group class credit?',
      aVi: 'Không. Check-in cổng xác nhận quyền vào khu tập luyện và ghi nhận hiện diện vật lý. Lượt lớp nhóm chỉ được tiêu thụ một lần duy nhất khi Huấn luyện viên điểm danh Có mặt.',
      aEn: 'No. Facility check-in validates building entry and occupancy only. Group class credits are consumed exactly once when the trainer marks Present.',
    },
  ];

  const onboardingSteps = [
    { num: '01', vi: 'Khám phá bộ môn', en: 'Explore Disciplines', descVi: 'Xem 5 bộ môn & lịch lớp thực tế', descEn: 'Inspect 5 disciplines & live timetable' },
    { num: '02', vi: 'Đăng ký tập thử', en: 'Register Trial', descVi: 'Gửi yêu cầu vào CRM lễ tân', descEn: 'Create a real CRM lead in seconds' },
    { num: '03', vi: 'Chọn gói hội viên', en: 'Select Plan', descVi: 'Khóa quyền lợi theo phiên bản gói', descEn: 'Lock immutable plan version terms' },
    { num: '04', vi: 'Đặt lịch & Giữ máy', en: 'Book & Reserve', descVi: 'Giữ chỗ lớp & máy Reformer', descEn: 'Atomic seat, machine & credit hold' },
    { num: '05', vi: 'Check-in QR', en: 'QR Check-In', descVi: 'Quét mã tại quầy lễ tân', descEn: 'Fast front-desk entry validation' },
    { num: '06', vi: 'Tập luyện & Điểm danh', en: 'Train & Attend', descVi: 'HLV xác nhận có mặt chuẩn xác', descEn: 'Trainer confirmation consumes credit once' },
  ];

  return (
    <div className="bg-[#F7F8FA]">
      {/* SECTION 02 — ASYMMETRIC EDITORIAL HERO */}
      <section className="bg-white border-b border-[#E2E4E8]">
        <div className="kinetiq-container-editorial py-12 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-10 xl:gap-14 items-stretch">
          <div className="lg:col-span-5 flex flex-col justify-between gap-8">
            <div className="space-y-6">
              <div className="inline-flex items-center gap-2 text-xs sm:text-sm font-mono-tabular text-[#686D76]">
                <span className="w-2.5 h-2.5 bg-[#FFD43B] inline-block" aria-hidden="true" />
                <span>SOLAR VELOCITY EDITION</span>
                <span aria-hidden="true">·</span>
                <span>{locale === 'vi' ? 'QUẬN 1, TP.HCM' : 'DISTRICT 1, HCMC'}</span>
              </div>

              <h1 className="font-display font-extrabold kinetiq-hero-headline text-[#17181C]">
                {locale === 'vi' ? (
                  <>
                    Chuyển động.
                    <br />
                    Không giới hạn.
                  </>
                ) : (
                  <>
                    Built to move.
                    <br />
                    Every discipline.
                  </>
                )}
              </h1>

              <p className="text-base sm:text-lg xl:text-[19px] text-[#686D76] max-w-xl leading-relaxed">
                {locale === 'vi'
                  ? 'Một hệ sinh thái tập luyện đa bộ môn kết nối Gym sức mạnh, Yoga, Pilates Reformer 8 máy, Shuffle Dance và Huấn luyện cá nhân 1-1.'
                  : 'One integrated athletic ecosystem uniting Strength, Yoga, 8-station Pilates Reformer, Shuffle Dance, and 1-on-1 Personal Training.'}
              </p>

              <div className="flex flex-wrap items-center gap-3.5 pt-2">
                <Button variant="solar" size="lg" onClick={() => navigate('/trial')}>
                  {locale === 'vi' ? 'Đăng ký tập thử miễn phí' : 'Book a Free Trial'}
                  <ArrowRight className="w-4 h-4" />
                </Button>
                <Button variant="outline" size="lg" onClick={() => navigate('/timetable')}>
                  {locale === 'vi' ? 'Xem lịch lớp hôm nay' : "View Today's Timetable"}
                </Button>
              </div>
            </div>

            {/* Quiet structural metrics strip */}
            <div className="pt-6 border-t border-[#E9EAEE] grid grid-cols-3 gap-6">
              <div>
                <p className="font-mono-tabular text-2xl sm:text-3xl font-bold text-[#17181C]">1.180 m²</p>
                <p className="text-xs sm:text-sm text-[#686D76] mt-0.5">
                  {locale === 'vi' ? '5 phân khu kiến trúc' : '5 architectural zones'}
                </p>
              </div>
              <div>
                <p className="font-mono-tabular text-2xl sm:text-3xl font-bold text-[#17181C]">
                  {totalReformers} {locale === 'vi' ? 'máy' : 'units'}
                </p>
                <p className="text-xs sm:text-sm text-[#686D76] mt-0.5">
                  {locale === 'vi' ? 'Pilates Reformer gỗ sồi' : 'Oak Pilates Reformers'}
                </p>
              </div>
              <div>
                <p className="font-mono-tabular text-2xl sm:text-3xl font-bold text-[#17181C]">
                  {db.trainers.length}
                </p>
                <p className="text-xs sm:text-sm text-[#686D76] mt-0.5">
                  {locale === 'vi' ? 'Huấn luyện viên' : 'Certified coaches'}
                </p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 min-h-[360px] lg:min-h-[580px] xl:min-h-[640px] rounded-[20px] overflow-hidden border border-[#E2E4E8]">
            <MediaFrame
              assetKey="hero"
              locale={locale}
              priority
              className="w-full h-full min-h-[360px] lg:min-h-[580px] xl:min-h-[640px]"
            />
          </div>
        </div>
      </section>

      {/* SECTION 03 — BRAND INTRODUCTION (SELECTIVE DARK CARBON CONTRAST BAND) */}
      <section className="bg-[#17181C] text-white border-b border-[#25272C]">
        <div className="kinetiq-container-editorial py-16 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-7 space-y-4">
            <p className="font-mono-tabular text-xs uppercase tracking-widest text-[#FFD43B]">
              {locale === 'vi' ? '01. Triết lý KINETIQ' : '01. The KINETIQ Architecture'}
            </p>
            <h2 className="font-display font-bold text-3xl sm:text-4xl leading-tight tracking-[-0.02em]">
              {locale === 'vi'
                ? 'Một thẻ hội viên. Năm bộ môn chuyên sâu. Dữ liệu vận hành đồng bộ thời gian thực.'
                : 'One membership ecosystem. Five focused disciplines. Synchronized operational precision.'}
            </h2>
          </div>
          <div className="lg:col-span-5 space-y-4 text-sm text-[#C4C8D0] leading-relaxed">
            <p>
              {locale === 'vi'
                ? 'Không còn cảnh tách rời giữa tập Gym truyền thống và các studio chuyên biệt. KINETIQ kết hợp quyền tập tự do, lớp nhóm giới hạn theo thiết bị và lịch hẹn PT cá nhân trong cùng một trải nghiệm.'
                : 'No more fragmented memberships between strength floors and boutique studios. KINETIQ unifies open-access gym entry, equipment-capped group classes, and private coaching.'}
            </p>
            <Link
              to="/about"
              className="inline-flex items-center gap-2 text-sm font-semibold text-[#FFD43B] hover:underline"
            >
              {locale === 'vi' ? 'Tìm hiểu mô hình trung tâm' : 'Explore our center model'}
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </section>

      {/* SECTION 04 — INTERACTIVE DISCIPLINE DISCOVERY */}
      <section className="kinetiq-container-editorial py-16 space-y-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <p className="font-mono-tabular text-xs uppercase tracking-widest text-[#686D76]">
              {locale === 'vi' ? '02. Khám phá bộ môn' : '02. Discipline Explorer'}
            </p>
            <h2 className="font-display font-bold text-3xl sm:text-4xl tracking-[-0.02em] text-[#17181C] mt-1">
              {locale === 'vi' ? 'Chuyển động theo nhịp độ của riêng bạn' : 'Disciplines engineered for performance'}
            </h2>
          </div>
          <Link to="/disciplines" className="text-sm font-semibold text-[#17181C] hover:underline inline-flex items-center gap-1.5">
            {locale === 'vi' ? 'Tất cả bộ môn' : 'View all disciplines'}
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        {/* Interactive Discipline Selector Tabs */}
        <div className="flex flex-wrap gap-2">
          {db.disciplines.map((d) => {
            const active = d.id === activeDiscipline.id;
            return (
              <button
                key={d.id}
                type="button"
                onClick={() => setSelectedDiscSlug(d.id)}
                className={`px-4 h-10 rounded-[10px] text-sm font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-2 ${
                  active
                    ? 'bg-[#17181C] text-white border-[#17181C]'
                    : 'bg-white text-[#17181C] border-[#E2E4E8] hover:bg-[#F0F1F3]'
                }`}
              >
                <span
                  className="w-2.5 h-2.5 rounded-xs shrink-0"
                  style={{ backgroundColor: d.colorHex }}
                  aria-hidden="true"
                />
                {locale === 'vi' ? d.nameVi : d.nameEn}
              </button>
            );
          })}
        </div>

        {/* Asymmetric Discipline Detail Panel */}
        <div className="bg-white border border-[#E2E4E8] rounded-[16px] overflow-hidden grid grid-cols-1 lg:grid-cols-12">
          <div className="lg:col-span-7 min-h-[300px] lg:min-h-[420px]">
            <MediaFrame assetKey={activeDiscipline.assetKey} locale={locale} className="w-full h-full min-h-[300px]" />
          </div>
          <div className="lg:col-span-5 p-6 sm:p-8 flex flex-col justify-between gap-6">
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-xs font-mono-tabular text-[#686D76]">
                <span>
                  {activeDiscipline.supportedModes
                    .map((m) =>
                      m === 'OPEN_ACCESS'
                        ? locale === 'vi'
                          ? 'Tập tự do'
                          : 'Open Floor'
                        : m === 'GROUP_CLASS'
                          ? locale === 'vi'
                            ? 'Lớp nhóm'
                            : 'Group Studio'
                          : locale === 'vi'
                            ? 'HLV 1-1'
                            : 'Private Coaching',
                    )
                    .join(' · ')}
                </span>
              </div>
              <h3 className="font-display font-bold text-2xl sm:text-3xl text-[#17181C]">
                {locale === 'vi' ? activeDiscipline.nameVi : activeDiscipline.nameEn}
              </h3>
              <p className="text-sm font-medium text-[#17181C]">
                {locale === 'vi' ? activeDiscipline.taglineVi : activeDiscipline.taglineEn}
              </p>
              <p className="text-sm text-[#686D76] leading-relaxed">
                {locale === 'vi' ? activeDiscipline.descriptionVi : activeDiscipline.descriptionEn}
              </p>
            </div>

            <div className="pt-4 border-t border-[#E9EAEE] flex flex-wrap items-center gap-3">
              <Button
                variant="solar"
                onClick={() => navigate(`/disciplines/${activeDiscipline.slug}`)}
              >
                {locale === 'vi' ? 'Chi tiết bộ môn & Lịch lớp' : 'Discipline Details & Classes'}
                <ArrowRight className="w-4 h-4" />
              </Button>
              <Button variant="outline" onClick={() => navigate('/trial')}>
                {locale === 'vi' ? 'Đăng ký tập thử' : 'Try for Free'}
              </Button>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 05 — TRAINING FORMATS (3 DELIVERY MODES) */}
      <section className="bg-white border-y border-[#E2E4E8]">
        <div className="kinetiq-container-editorial py-14">
          <div className="mb-8">
            <p className="font-mono-tabular text-xs uppercase tracking-widest text-[#686D76]">
              {locale === 'vi' ? '03. Hình thức cung cấp dịch vụ' : '03. Service Delivery Architecture'}
            </p>
            <h2 className="font-display font-bold text-2xl sm:text-3xl text-[#17181C] mt-1">
              {locale === 'vi' ? 'Ba cơ chế tập luyện linh hoạt' : 'Three structured training modes'}
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[#E9EAEE] border border-[#E2E4E8] rounded-[14px]">
            <div className="p-6 space-y-2.5">
              <p className="font-mono-tabular text-xs uppercase text-[#686D76]">
                {locale === 'vi' ? '01 · Tự do linh hoạt' : '01 · Open Access'}
              </p>
              <h3 className="text-lg font-bold text-[#17181C]">
                {locale === 'vi' ? 'Tập luyện tự do không giới hạn' : 'Open-Access Strength Floor'}
              </h3>
              <p className="text-sm text-[#686D76] leading-relaxed">
                {locale === 'vi'
                  ? `Check-in QR bất kỳ khung giờ mở cửa ${db.settings.openHour}–${db.settings.closeHour} để sử dụng toàn bộ khu Gym sức mạnh mà không cần giữ chỗ trước.`
                  : `QR entry anytime between ${db.settings.openHour}–${db.settings.closeHour} across our strength and conditioning floor without pre-booking.`}
              </p>
            </div>

            <div className="p-6 space-y-2.5">
              <p className="font-mono-tabular text-xs uppercase text-[#686D76]">
                {locale === 'vi' ? '02 · Lớp nhóm studio' : '02 · Studio Classes'}
              </p>
              <h3 className="text-lg font-bold text-[#17181C]">
                {locale === 'vi' ? 'Lớp nhóm giới hạn sức chứa' : 'Capacity-Controlled Group Classes'}
              </h3>
              <p className="text-sm text-[#686D76] leading-relaxed">
                {locale === 'vi'
                  ? `Các lớp Yoga, Pilates Mat, Pilates Reformer và Shuffle Dance mỗi ngày với danh sách chờ giữ chỗ tự động ${db.settings.waitlistOfferDurationMinutes} phút.`
                  : `Daily Yoga, Pilates Mat, Reformer, and Shuffle Dance classes with automated ${db.settings.waitlistOfferDurationMinutes}-min waitlist offers.`}
              </p>
            </div>

            <div className="p-6 space-y-2.5">
              <p className="font-mono-tabular text-xs uppercase text-[#686D76]">
                {locale === 'vi' ? '03 · Cá nhân hóa 1-1' : '03 · Private Coaching'}
              </p>
              <h3 className="text-lg font-bold text-[#17181C]">
                {locale === 'vi' ? 'Huấn luyện cá nhân 1-1 (PT)' : '1-on-1 Personal Appointments'}
              </h3>
              <p className="text-sm text-[#686D76] leading-relaxed">
                {locale === 'vi'
                  ? 'Đặt lịch riêng theo khung giờ trống thực tế của Huấn luyện viên cho Gym, Yoga hoặc Pilates Reformer phục hồi.'
                  : 'Book private sessions matched directly against real trainer availability across Strength, Yoga, or Reformer.'}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 06 — LIVE UPCOMING CLASSES (SHARED STORE) */}
      <section className="kinetiq-container-editorial py-16 space-y-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <p className="font-mono-tabular text-xs uppercase tracking-widest text-[#686D76]">
                {locale === 'vi' ? '04. Lịch lớp trực tiếp từ hệ thống' : '04. Live Shared Timetable'}
              </p>
              <LiveClockBadge locale={locale} compact />
            </div>
            <h2 className="font-display font-bold text-2xl sm:text-3xl text-[#17181C] mt-1">
              {locale === 'vi' ? 'Các lớp sắp diễn ra' : 'Upcoming sessions'}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setClassFilterDisc('ALL')}
              className={`px-3 h-8 rounded-[8px] text-xs font-medium cursor-pointer border ${
                classFilterDisc === 'ALL'
                  ? 'bg-[#17181C] text-white border-[#17181C]'
                  : 'bg-white text-[#686D76] border-[#E2E4E8]'
              }`}
            >
              {locale === 'vi' ? 'Tất cả' : 'All'}
            </button>
            {db.disciplines
              .filter((d) => d.supportedModes.includes('GROUP_CLASS'))
              .map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => setClassFilterDisc(d.id)}
                  className={`px-3 h-8 rounded-[8px] text-xs font-medium cursor-pointer border ${
                    classFilterDisc === d.id
                      ? 'bg-[#17181C] text-white border-[#17181C]'
                      : 'bg-white text-[#686D76] border-[#E2E4E8]'
                  }`}
                >
                  {locale === 'vi' ? d.nameVi : d.nameEn}
                </button>
              ))}
          </div>
        </div>

        <div className="bg-white border border-[#E2E4E8] rounded-[14px] divide-y divide-[#E9EAEE]">
          {upcomingSessions.map((ses) => {
            const disc = db.disciplines.find((d) => d.id === ses.disciplineId);
            const trainer = db.trainers.find((t) => t.id === ses.trainerId);
            const area = db.areas.find((a) => a.id === ses.areaId);
            const cap = computeEffectiveSessionCapacity(db, ses);

            return (
              <div
                key={ses.id}
                className="p-4 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-[#F7F8FA] transition-colors"
              >
                <div className="flex items-start sm:items-center gap-4 min-w-0">
                  <div className="w-16 shrink-0">
                    <p className="font-mono-tabular text-sm font-bold text-[#17181C]">
                      {formatDisplayTime(ses.startTime)}
                    </p>
                    <p className="font-mono-tabular text-[11px] text-[#686D76]">
                      {formatDisplayDate(ses.startTime, locale)}
                    </p>
                  </div>
                  <div
                    className="w-1 h-10 rounded-full shrink-0"
                    style={{ backgroundColor: disc?.colorHex ?? '#FFD43B' }}
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#17181C] truncate">
                      {locale === 'vi' ? ses.titleVi : ses.titleEn}
                    </p>
                    <p className="text-xs text-[#686D76] truncate">
                      {locale === 'vi' ? disc?.nameVi : disc?.nameEn}
                      {' · '}
                      {trainer?.fullName}
                      {' · '}
                      {locale === 'vi' ? area?.nameVi : area?.nameEn}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                  <div className="text-right">
                    <p className="font-mono-tabular text-xs font-semibold text-[#17181C]">
                      {cap.confirmedBookings}/{cap.effectiveCapacity}{' '}
                      {locale === 'vi' ? 'chỗ' : 'booked'}
                    </p>
                    <p className="text-[11px] text-[#686D76]">
                      {cap.remainingSpots > 0
                        ? locale === 'vi'
                          ? `Còn ${cap.remainingSpots} suất`
                          : `${cap.remainingSpots} open`
                        : locale === 'vi'
                          ? 'Hết chỗ (Có Waitlist)'
                          : 'Full (Waitlist open)'}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant={cap.remainingSpots > 0 ? 'solar' : 'outline'}
                    onClick={() =>
                      navigate(
                        currentAccount?.role === 'MEMBER'
                          ? `/member/classes/${ses.id}`
                          : currentAccount?.role === 'MANAGER'
                            ? `/management/sessions/${ses.id}`
                            : currentAccount?.role === 'TRAINER'
                              ? `/trainer/classes/${ses.id}`
                              : `/login?next=${encodeURIComponent(`/member/classes/${ses.id}`)}`,
                      )
                    }
                  >
                    {cap.remainingSpots > 0
                      ? locale === 'vi'
                        ? 'Đặt chỗ'
                        : 'Book'
                      : locale === 'vi'
                        ? 'Xem lớp'
                        : 'Inspect'}
                  </Button>
                </div>
              </div>
            );
          })}
        </div>

        <div className="flex justify-end">
          <Button variant="outline" onClick={() => navigate('/timetable')}>
            {locale === 'vi' ? 'Mở toàn bộ Lịch tập tuần' : 'Open Full Weekly Timetable'}
            <ArrowRight className="w-4 h-4" />
          </Button>
        </div>
      </section>

      {/* SECTION 07 & 08 — FACILITY ARCHITECTURE & EQUIPMENT SHOWCASE */}
      <section className="bg-white border-y border-[#E2E4E8]">
        <div className="kinetiq-container-editorial py-16 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-6 space-y-5">
            <p className="font-mono-tabular text-xs uppercase tracking-widest text-[#565B64]">
              {locale === 'vi'
                ? `05. Kiến trúc 1.180 m² (${db.areas.reduce((s, a) => s + a.areaSqm, 0)} m² sàn tập + 330 m² Lounge, Locker & Sauna)`
                : `05. 1,180 m² Architecture (${db.areas.reduce((s, a) => s + a.areaSqm, 0)} m² Studios + 330 m² Lounge & Spa)`}
            </p>
            <h2 className="font-display font-bold text-3xl tracking-[-0.02em] text-[#17181C]">
              {locale === 'vi' ? '5 phân khu liên thông trên mô hình không gian 3D/2D' : '5 dedicated zones linked to live spatial telemetry'}
            </h2>
            <p className="text-sm text-[#686D76] leading-relaxed">
              {locale === 'vi'
                ? `Mỗi thiết bị đều có mã định danh đồng bộ giữa bản đồ 3D/2D, lịch dạy và bảo trì. Hiện tại ${operationalReformers}/${totalReformers} máy Pilates Reformer đang sẵn sàng vận hành.`
                : `Every machine carries a stable ID synced between our 3D/2D map, scheduler, and maintenance desk. Currently ${operationalReformers}/${totalReformers} Pilates Reformers are operational.`}
            </p>

            <div className="space-y-2">
              {db.areas.map((zone) => {
                const selected = zone.id === activeZone.id;
                return (
                  <button
                    key={zone.id}
                    type="button"
                    onClick={() => setSelectedZoneId(zone.id)}
                    className={`w-full text-left px-4 py-3 rounded-[10px] border transition-colors flex items-center justify-between gap-4 cursor-pointer ${
                      selected
                        ? 'bg-[#17181C] text-white border-[#17181C]'
                        : 'bg-[#F7F8FA] text-[#17181C] border-[#E2E4E8] hover:bg-[#F0F1F3]'
                    }`}
                  >
                    <div>
                      <p className="text-sm font-semibold">
                        {locale === 'vi' ? zone.nameVi : zone.nameEn}
                      </p>
                      <p className={`text-xs ${selected ? 'text-[#C4C8D0]' : 'text-[#686D76]'}`}>
                        {locale === 'vi' ? zone.descriptionVi : zone.descriptionEn}
                      </p>
                    </div>
                    <span className="font-mono-tabular text-xs shrink-0">
                      {zone.areaSqm} m²
                    </span>
                  </button>
                );
              })}
            </div>

            <Button variant="solar" onClick={() => navigate('/facility')}>
              {locale === 'vi' ? 'Mở mô hình không gian 3D / 2D tương tác' : 'Launch Interactive 3D / 2D Facility Tour'}
              <ArrowRight className="w-4 h-4" />
            </Button>
          </div>

          <div className="lg:col-span-6 space-y-4">
            <div className="rounded-[16px] overflow-hidden border border-[#E2E4E8] aspect-16/10">
              <MediaFrame assetKey={activeZone.assetKey} locale={locale} className="w-full h-full" />
            </div>
            <div className="rounded-[14px] border border-[#E2E4E8] p-4 bg-[#F7F8FA] flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <MapPin className="w-4 h-4 text-[#17181C]" />
                <div>
                  <p className="text-xs font-bold text-[#17181C]">
                    {activeZone.code} · {locale === 'vi' ? activeZone.nameVi : activeZone.nameEn}
                  </p>
                  <p className="text-xs text-[#686D76]">
                    {locale === 'vi' ? `Sức chứa tối đa: ${activeZone.capacity} người` : `Max capacity: ${activeZone.capacity} athletes`}
                  </p>
                </div>
              </div>
              <StatusBadge status="OPERATIONAL" locale={locale} />
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 09 — TRAINER SHOWCASE */}
      <section className="kinetiq-container-editorial py-16 space-y-6">
        <div className="flex items-end justify-between gap-4">
          <div>
            <p className="font-mono-tabular text-xs uppercase tracking-widest text-[#686D76]">
              {locale === 'vi' ? '06. Đội ngũ Huấn luyện viên' : '06. Coaching Roster'}
            </p>
            <h2 className="font-display font-bold text-2xl sm:text-3xl text-[#17181C] mt-1">
              {locale === 'vi' ? 'Chuyên môn được chứng nhận theo từng bộ môn' : 'Certified specialists across every discipline'}
            </h2>
          </div>
          <Link to="/trainers" className="text-sm font-semibold text-[#17181C] hover:underline inline-flex items-center gap-1.5">
            {locale === 'vi' ? `Xem cả ${db.trainers.length} HLV` : `All ${db.trainers.length} coaches`}
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {db.trainers.filter((t) => t.isFeatured).map((tr) => {
            const firstDisc = db.disciplines.find((d) => tr.qualifiedDisciplineIds.includes(d.id));
            return (
              <Link
                key={tr.id}
                to={`/trainers/${tr.id}`}
                className="bg-white border border-[#E2E4E8] rounded-[14px] p-5 hover:border-[#17181C] transition-colors flex flex-col justify-between gap-4"
              >
                <div className="flex items-start gap-3.5">
                  <TrainerAvatar
                    fullName={tr.fullName}
                    avatarCode={tr.avatarCode}
                    accentHex={firstDisc?.colorHex ?? '#FFD43B'}
                    size="md"
                  />
                  <div className="min-w-0">
                    <h3 className="text-base font-bold text-[#17181C] truncate">{tr.fullName}</h3>
                    <p className="text-xs text-[#686D76]">
                      {tr.yearsExperience} {locale === 'vi' ? 'năm kinh nghiệm' : 'yrs exp'} · {tr.certifications.join(', ')}
                    </p>
                  </div>
                </div>
                <p className="text-xs text-[#686D76] leading-relaxed line-clamp-2">
                  {locale === 'vi' ? tr.bioVi : tr.bioEn}
                </p>
                <p className="text-xs font-medium text-[#17181C]">
                  {(locale === 'vi' ? tr.specialtiesVi : tr.specialtiesEn).join(' · ')}
                </p>
              </Link>
            );
          })}
        </div>
      </section>

      {/* SECTION 10 — MEMBERSHIP PLAN COMPARISON (SHARED LIVE CATALOG) */}
      <section className="bg-white border-y border-[#E2E4E8]">
        <div className="kinetiq-container-editorial py-16 space-y-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div>
              <p className="font-mono-tabular text-xs uppercase tracking-widest text-[#686D76]">
                {locale === 'vi' ? '07. Bảng giá & Quyền lợi' : '07. Membership Pricing & Benefits'}
              </p>
              <h2 className="font-display font-bold text-2xl sm:text-3xl text-[#17181C] mt-1">
                {locale === 'vi' ? 'Gói hội viên minh bạch theo đúng nhịp độ tập luyện của bạn' : 'Transparent plans built around every training rhythm'}
              </h2>
            </div>
            <Link to="/membership-plans" className="text-sm font-semibold text-[#17181C] hover:underline">
              {locale === 'vi' ? 'So sánh chi tiết điều kiện hủy & bảo lưu' : 'Compare freeze & cancellation terms'}
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {db.plans.filter((p) => p.isActive).map((plan) => {
              const currentV =
                plan.versions.find((v) => v.id === plan.currentVersionId) ?? plan.versions[0];
              const featured = plan.isFeatured;
              return (
                <div
                  key={plan.id}
                  className={`rounded-[16px] p-5 border flex flex-col justify-between gap-5 ${
                    featured
                      ? 'bg-[#17181C] text-white border-[#17181C]'
                      : 'bg-[#F7F8FA] text-[#17181C] border-[#E2E4E8]'
                  }`}
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2 text-[11px] font-mono-tabular">
                      <span className={featured ? 'text-[#FFD43B]' : 'text-[#686D76]'}>
                        {plan.code}
                      </span>
                      <span>
                        {currentV.durationDays} {locale === 'vi' ? 'ngày' : 'days'}
                      </span>
                    </div>
                    <h3 className="font-display font-bold text-lg">
                      {locale === 'vi' ? plan.nameVi : plan.nameEn}
                    </h3>
                    <p className={`text-xl font-extrabold font-mono-tabular ${featured ? 'text-[#FFD43B]' : 'text-[#17181C]'}`}>
                      {formatVnd(currentV.priceVnd, locale)}
                    </p>
                    <p className={`text-xs leading-relaxed ${featured ? 'text-[#C4C8D0]' : 'text-[#686D76]'}`}>
                      {locale === 'vi' ? plan.summaryVi : plan.summaryEn}
                    </p>
                    <ul className={`pt-3 border-t space-y-1.5 text-[11px] ${featured ? 'border-[#25272C] text-[#E2E4E8]' : 'border-[#E2E4E8] text-[#17181C]'}`}>
                      {currentV.entitlements.map((ent) => (
                        <li key={ent.id}>• {locale === 'vi' ? ent.labelVi : ent.labelEn}</li>
                      ))}
                      <li>
                        • {locale === 'vi'
                          ? `Hủy miễn phí trước ${currentV.policy.cancellationDeadlineHours} giờ · Bảo lưu tối đa ${currentV.policy.maxFreezeDays} ngày`
                          : `Free cancel ≥${currentV.policy.cancellationDeadlineHours}h · Up to ${currentV.policy.maxFreezeDays} days freeze`}
                      </li>
                    </ul>
                  </div>

                  <Button
                    variant={featured ? 'solar' : 'carbon'}
                    size="sm"
                    onClick={() =>
                      navigate(
                        currentAccount?.role === 'MEMBER'
                          ? `/member/checkout?plan=${plan.id}`
                          : currentAccount?.role === 'RECEPTIONIST'
                            ? '/reception/sales'
                            : currentAccount?.role === 'MANAGER'
                              ? `/management/plans/${plan.id}`
                              : `/login?next=${encodeURIComponent(`/member/checkout?plan=${plan.id}`)}`,
                      )
                    }
                    className="w-full"
                  >
                    {locale === 'vi' ? 'Đăng ký & Thanh toán' : 'Checkout Plan'}
                  </Button>
                </div>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-mono-tabular text-xs font-bold uppercase tracking-wider text-[#9A6700]">
                CORE · PRO · ELITE · APEX
              </span>
              <span className="text-xs text-[#686D76]">
                {locale === 'vi'
                  ? 'Mỗi gói hội viên kích hoạt tương ứng một hạng thẻ kim loại 3D & đặc quyền đặt lịch sớm.'
                  : 'Every active plan unlocks a precision 3D metal card tier & advance booking privileges.'}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <Button variant="solar" onClick={() => navigate('/membership-collection')}>
                {locale === 'vi' ? 'Khám phá Bộ sưu tập Thẻ 3D →' : 'Explore 3D Metal Card Tiers →'}
              </Button>
              <Button variant="outline" onClick={() => navigate('/membership-plans')}>
                {locale === 'vi' ? `So sánh cả ${db.plans.length} gói hội viên →` : `Compare all ${db.plans.length} plans →`}
              </Button>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 11 & 12 — CUSTOMER JOURNEY + ILLUSTRATIVE COMMUNITY NOTES */}
      <section className="kinetiq-container-editorial py-16 space-y-12">
        <div className="space-y-6">
          <div>
            <p className="font-mono-tabular text-xs uppercase tracking-widest text-[#686D76]">
              {locale === 'vi' ? '08. Hành trình Hội viên khép kín' : '08. End-to-End Member Journey'}
            </p>
            <h2 className="font-display font-bold text-2xl sm:text-3xl text-[#17181C] mt-1">
              {locale === 'vi' ? 'Từ khách ghé thăm đến buổi tập được xác nhận' : 'From first discovery to verified attendance'}
            </h2>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
            {onboardingSteps.map((st) => (
              <div key={st.num} className="bg-white border border-[#E2E4E8] rounded-[12px] p-4 space-y-1.5">
                <p className="font-mono-tabular text-xs font-bold text-[#A16207]">{st.num}</p>
                <p className="text-sm font-bold text-[#17181C]">
                  {locale === 'vi' ? st.vi : st.en}
                </p>
                <p className="text-xs text-[#686D76]">{locale === 'vi' ? st.descVi : st.descEn}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Community Voices */}
        <div className="bg-white border border-[#E2E4E8] rounded-[16px] p-6 sm:p-8 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-bold text-[#17181C]">
              {locale === 'vi' ? 'Góc nhìn trải nghiệm tại KINETIQ' : 'Member & Coach Perspectives'}
            </h3>
            <span className="font-mono-tabular text-[11px] text-[#686D76]">
              {locale === 'vi'
                ? 'Cộng đồng KINETIQ Flagship — Quận 1'
                : 'KINETIQ Flagship Community — District 1'}
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-2">
            {[
              {
                name: 'Hoàng Gia Linh',
                contextVi: 'Hội viên All Access & Pilates Reformer',
                contextEn: 'All Access & Pilates Reformer Member',
                quoteVi:
                  `Trước khi bấm đặt lịch, tôi luôn thấy rõ buổi tập sẽ dùng lượt từ gói nào và mốc hủy hoàn lượt trước ${db.settings.cancellationDeadlineHours} giờ.`,
                quoteEn:
                  `Before confirming a spot, I always see which membership covers it and the exact ${db.settings.cancellationDeadlineHours}-hour free cancellation window.`,
              },
              {
                name: 'Lê Bảo Ngọc',
                contextVi: 'HLV Pilates Reformer & Yoga',
                contextEn: 'Lead Pilates Reformer & Yoga Coach',
                quoteVi:
                  'Sức chứa lớp tự động giới hạn theo đúng số máy sẵn sàng hoạt động giúp buổi tập luôn chuẩn xác và không bao giờ thiếu thiết bị.',
                quoteEn:
                  'Automatic capacity capping matched to operational equipment guarantees every registered member gets a dedicated station.',
              },
              {
                name: 'Trần Thảo Vy',
                contextVi: 'Điều phối viên Lễ tân',
                contextEn: 'Front-Desk Concierge Lead',
                quoteVi:
                  'Quầy lễ tân xử lý check-in QR, hẹn buổi tập thử và đăng ký gói mới liền mạch cho hội viên ngay khi bước vào sảnh.',
                quoteEn:
                  'The reception desk handles QR check-ins, trial scheduling, and new memberships seamlessly in one flow.',
              },
            ].map((item) => (
              <div key={item.name} className="space-y-2 border-t border-[#E9EAEE] pt-3">
                <p className="text-xs text-[#686D76] leading-relaxed">
                  “{locale === 'vi' ? item.quoteVi : item.quoteEn}”
                </p>
                <p className="text-xs font-semibold text-[#17181C]">{item.name}</p>
                <p className="text-[11px] text-[#565B64]">
                  {locale === 'vi' ? item.contextVi : item.contextEn}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* SECTION 13 & 14 — FAQ + FREE TRIAL REGISTRATION */}
      <section className="bg-white border-t border-[#E2E4E8]">
        <div className="kinetiq-container-editorial py-16 grid grid-cols-1 lg:grid-cols-12 gap-10">
          <div className="lg:col-span-6 space-y-5">
            <p className="font-mono-tabular text-xs uppercase tracking-widest text-[#686D76]">
              {locale === 'vi' ? '09. Câu hỏi thường gặp' : '09. Operational FAQ'}
            </p>
            <h2 className="font-display font-bold text-2xl sm:text-3xl text-[#17181C]">
              {locale === 'vi' ? 'Quy tắc đặt chỗ & chính sách minh bạch' : 'Transparent booking & policy rules'}
            </h2>
            <div className="divide-y divide-[#E9EAEE] border-y border-[#E9EAEE]">
              {faqs.map((faq, idx) => {
                const open = openFaqIdx === idx;
                return (
                  <div key={idx} className="py-4">
                    <button
                      type="button"
                      aria-expanded={open}
                      onClick={() => setOpenFaqIdx(open ? null : idx)}
                      className="w-full flex items-center justify-between gap-4 text-left text-sm font-semibold text-[#17181C] cursor-pointer"
                    >
                      <span>{locale === 'vi' ? faq.qVi : faq.qEn}</span>
                      <ChevronDown className={`w-4 h-4 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
                    </button>
                    {open && (
                      <p className="text-sm text-[#686D76] mt-2 leading-relaxed">
                        {locale === 'vi' ? faq.aVi : faq.aEn}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <div className="flex items-center gap-2 text-xs text-[#686D76]">
                <ShieldCheck className="w-4 h-4 text-[#15803D]" />
                <span>
                  {locale === 'vi'
                    ? 'Yêu cầu tập thử được tiếp nhận trực tiếp bởi Quầy Lễ tân KINETIQ và xác nhận trong 30 phút.'
                    : 'Trial requests are routed directly to KINETIQ Concierge with a 30-minute callback SLA.'}
                </span>
              </div>
              <div className="flex items-center gap-4 text-xs font-semibold">
                <Link to="/faq" className="text-[#17181C] hover:underline">
                  {locale === 'vi' ? 'Xem đủ 13 FAQ →' : 'All 13 FAQs →'}
                </Link>
                <Link to="/policies" className="text-[#17181C] hover:underline">
                  {locale === 'vi' ? 'Chính sách & SLA →' : 'Policies & SLA →'}
                </Link>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-bold text-2xl text-[#17181C]">
                {locale === 'vi' ? 'Đăng ký trải nghiệm miễn phí' : 'Register for a Free Trial'}
              </h2>
              <span className="inline-flex items-center gap-1 text-xs font-mono-tabular text-[#686D76]">
                <Clock className="w-3.5 h-3.5" /> {db.settings.openHour}–{db.settings.closeHour}
              </span>
            </div>
            <TrialForm />
          </div>
        </div>
      </section>
    </div>
  );
};
